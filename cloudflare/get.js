// Brings the newest Inkstone here, ready to run, into the folder `app`.
//
// INKSTONE_VERSION says which: 1 is the newest 1.x, and 1.2.0 stays with that one or goes back to it.
// On Cloudflare it is a variable of the build.

import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const HOME = 'https://github.com/TuuHub/inkstone';
const here = (name) => fileURLToPath(new URL(name, import.meta.url));

/** Which of two comes first, as `isNewer` in the app has it: 1.0.0-beta, 1.0.0-beta.1, 1.0.0, and numbers count as numbers and come before words. */
function order(a, b) {
  const read = (version) => /^(\d+)\.(\d+)\.(\d+)(?:-(.+))?$/u.exec(version);
  const [one, two] = [read(a), read(b)];
  const step = [1, 2, 3].map((at) => Number(one[at]) - Number(two[at])).find(Boolean);
  if (step) return step;
  // 1.0.0 comes after 1.0.0-beta.4.
  if (!one[4] || !two[4]) return Number(Boolean(two[4])) - Number(Boolean(one[4]));
  const [ones, twos] = [one[4].split('.'), two[4].split('.')];
  for (let at = 0; at < Math.max(ones.length, twos.length); at += 1) {
    const [x, y] = [ones[at], twos[at]];
    if (x === y) continue;
    if (x === undefined || y === undefined) return x === undefined ? -1 : 1;
    const [isNumber, isOther] = [/^\d+$/u.test(x), /^\d+$/u.test(y)];
    if (isNumber && isOther) return Number(x) - Number(y);
    if (isNumber !== isOther) return isNumber ? -1 : 1;
    return x < y ? -1 : 1;
  }
  return 0;
}

/** Those that `wanted` means, the newest first. One on trial is only taken by its whole name, or while there is no other. */
export function fitting(versions, wanted) {
  const all = versions.filter((version) => version === wanted || version.startsWith(`${wanted}.`)).sort((a, b) => order(b, a));
  const done = all.filter((version) => version === wanted || !version.includes('-'));
  return done.length ? done : all;
}

/** The first of them that has its files, what GitHub answered for it, and the newer ones that have none. */
export async function first(versions, ask = fetch) {
  const passed = [];
  for (const version of versions) {
    const answer = await ask(`${HOME}/releases/download/v${version}/inkstone-cloudflare.tgz`);
    // It has its tag some minutes before it has its files.
    if (answer.status === 404) { passed.push(version); continue; }
    if (!answer.ok) throw new Error(`GitHub answers ${answer.status} for Inkstone ${version}. Try again later.`);
    return { version, answer, passed };
  }
  return { version: null, answer: null, passed };
}

async function get(wanted) {
  const tags = execFileSync('git', ['ls-remote', '--tags', '--refs', HOME], { encoding: 'utf8' });
  const versions = fitting([...tags.matchAll(/refs\/tags\/v(\d+\.\d+\.\d+(?:-[\w.-]+)?)$/gmu)].map(([, version]) => version), wanted);
  const { version, answer, passed } = await first(versions);
  if (!version) throw new Error(`There is no Inkstone ${wanted} for Cloudflare.`);
  if (passed.length) console.warn(`Passed over Inkstone ${passed.join(', ')}: no files for Cloudflare yet. Build again later to have it.`);
  rmSync(here('app'), { recursive: true, force: true });
  mkdirSync(here('app'));
  execFileSync('tar', ['-xz', '-C', here('app')], { input: Buffer.from(await answer.arrayBuffer()) });
  return version;
}

/**
 * What is yours, and over it what this version needs. Of what both have, yours
 * stays where the version does not hang on it: what is observed, and objects
 * bound under other names. `dropped` names the rest of yours that gave way.
 */
export function settled(yours, its, wanted) {
  const bound = its.durable_objects?.bindings ?? [];
  const mine = yours.durable_objects?.bindings ?? [];
  const more = mine.filter(({ name }) => !bound.some((one) => one.name === name));
  const config = { ...yours, ...its, $schema: undefined };
  if (yours.observability) config.observability = yours.observability;
  if (more.length) config.durable_objects = { ...its.durable_objects, bindings: [...bound, ...more] };
  // So that the app speaks only of versions that building again would bring.
  config.vars = { ...yours.vars, ...its.vars, INKSTONE_VERSION: wanted };
  // `main` differs in every one of yours: it says where this put the version.
  const same = (one, other) => JSON.stringify(one) === JSON.stringify(other);
  const dropped = Object.keys(yours).filter((key) => !['$schema', 'main', 'observability', 'durable_objects', 'vars'].includes(key) && key in its && !same(yours[key], its[key]));
  if (mine.some((one) => bound.some((other) => other.name === one.name && !same(one, other)))) dropped.push('durable_objects');
  return { config, dropped };
}

function settle(wanted) {
  // A file with comments is no JSON, but it is JavaScript.
  const yours = new Function(`return (${readFileSync(here('wrangler.jsonc'), 'utf8')}\n)`)();
  const its = JSON.parse(readFileSync(here('app/wrangler.json'), 'utf8'));
  const { config, dropped } = settled(yours, its, wanted);
  if (dropped.length) console.warn(`This version brings its own ${dropped.join(', ')}. What wrangler.jsonc says there was not taken.`);
  writeFileSync(here('app/wrangler.json'), `${JSON.stringify(config, null, 2)}\n`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const wanted = (process.env.INKSTONE_VERSION || '1').replace(/^v/u, '');
  const version = await get(wanted);
  settle(wanted);
  console.log(`Inkstone ${version} is ready to deploy.`);
}
