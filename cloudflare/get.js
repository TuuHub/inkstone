// Brings the newest Inkstone here, ready to run, into the folder `app`.
//
// INKSTONE_VERSION says which: 1 is the newest 1.x, and 1.2.0 stays with that one or goes back to it.
// On Cloudflare it is a variable of the build.

import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const HOME = 'https://github.com/TuuHub/inkstone';
const here = (name) => fileURLToPath(new URL(name, import.meta.url));

/** Those that `wanted` means, the newest first. One on trial is only taken by its whole name, or while there is no other. */
export function fitting(versions, wanted) {
  const parts = (version) => version.split(/[-.]/u).map((part) => (/^\d+$/u.test(part) ? Number(part) : part));
  const newer = (a, b) => {
    const [one, two] = [parts(a), parts(b)];
    for (let at = 0; at < Math.max(one.length, two.length); at += 1) {
      if (one[at] === two[at]) continue;
      // 1.0.0 comes after 1.0.0-beta.4.
      if (one[at] === undefined || two[at] === undefined) return one[at] === undefined ? -1 : 1;
      return one[at] > two[at] ? -1 : 1;
    }
    return 0;
  };
  const all = versions.filter((version) => version === wanted || version.startsWith(`${wanted}.`)).sort(newer);
  const done = all.filter((version) => version === wanted || !version.includes('-'));
  return done.length ? done : all;
}

async function get() {
  const wanted = (process.env.INKSTONE_VERSION || '1').replace(/^v/u, '');
  const tags = execFileSync('git', ['ls-remote', '--tags', '--refs', HOME], { encoding: 'utf8' });
  const versions = fitting([...tags.matchAll(/refs\/tags\/v(\d+\.\d+\.\d+\S*)$/gmu)].map(([, version]) => version), wanted);
  for (const version of versions) {
    const answer = await fetch(`${HOME}/releases/download/v${version}/inkstone-cloudflare.tgz`);
    // It has its tag some minutes before it has its files.
    if (answer.status === 404) continue;
    if (!answer.ok) throw new Error(`GitHub answers ${answer.status} for Inkstone ${version}. Try again later.`);
    rmSync(here('app'), { recursive: true, force: true });
    mkdirSync(here('app'));
    execFileSync('tar', ['-xz', '-C', here('app')], { input: Buffer.from(await answer.arrayBuffer()) });
    return version;
  }
  throw new Error(`There is no Inkstone ${wanted} for Cloudflare.`);
}

/** What is yours, and over it what this version needs. */
function settle() {
  // A file with comments is no JSON, but it is JavaScript.
  const yours = new Function(`return (${readFileSync(here('wrangler.jsonc'), 'utf8')}\n)`)();
  const its = JSON.parse(readFileSync(here('app/wrangler.json'), 'utf8'));
  writeFileSync(here('app/wrangler.json'), `${JSON.stringify({ ...yours, ...its, $schema: undefined }, null, 2)}\n`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const version = await get();
  settle();
  console.log(`Inkstone ${version} is ready to deploy.`);
}
