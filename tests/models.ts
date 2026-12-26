// Runs what is in tests/model, and then shows that each can fail: a mistake is made
// in a copy, and has to be found, by the name of the rule that it breaks.
//
//   *.tla.ts    tla-ts visits every state of a model, within its bounds.
//   *.tear.ts   Tear takes the code itself on many journeys, and shortens the ones that fail.
//   *.proof.ts  LemmaScript and Dafny prove a rule of the code itself, for all there is to give it.
//   *.exhaust.ts, *.fuzz.ts  ask the code itself of all there is to give it, or of very much.
//   *.fst       F* proves one of a function that is written down again there. A test in
//               `tests` holds that against the code.
//
//     bun run test:models             all of them
//     bun run test:models schedule    those with this in their name
//     bun run test:models --part=2/4  the second of four parts of about the same size
//
// `*.mistakes.ts` has the mistakes. LemmaScript, Dafny and F* come by themselves: see
// model/tools.sh. The others need nothing but `bun install`.

import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { cpus, tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const HERE = 'tests/model';
const RUNS = process.env.RUNS ?? '100';
const LIMIT_MS = 5 * 60_000;
const LONG = /^sync\.tear\.ts/u;

/** What is there, once, and what is put in its place. */
export interface Edit { right: string; wrong: string }
export interface Mistake extends Edit { model: string; file: string; /** What has to be in the answer: the name of the rule. */ finds: string }
/** What is wrong in the code today. The model fails by that name, and says so once it does not any more. */
export interface Known { model: string; finds: string; why: string }
export interface Mistakes { mistakes: Mistake[]; known?: Known[] }
/** `edits`: what is said of the code, as `//@` lines, and the types LemmaScript cannot read. Nothing it does is changed. `lemmas`: Dafny, put after what is made of it. */
export interface Proof { from: string; edits: Edit[]; lemmas?: string }

interface Answer { code: number; said: string }

async function call(command: string[], cwd: string): Promise<Answer> {
  let child;
  try { child = Bun.spawn(command, { cwd, stdout: 'pipe', stderr: 'pipe', timeout: LIMIT_MS }); } catch { return { code: 127, said: `${command[0]} is not here. See ${HERE}/tools.sh.` }; }
  const [out, errors, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited]);
  return { code: child.signalCode ? 124 : code, said: out + errors };
}

function change(root: string, file: string, { right, wrong }: Edit): void {
  const path = join(root, file);
  const code = readFileSync(path, 'utf8');
  if (code.split(right).length !== 2) throw new Error(`${file} does not have this once: ${right}`);
  // A function, or `$` in it would mean something.
  writeFileSync(path, code.replace(right, () => wrong));
}

/** A proof that takes something for granted is none. */
const GRANTED = /\bassume\b|\{:axiom\}|\{:verify false\}|\badmit\b|\/\/@ (?:havoc|autohavoc|assume)|--lax|\bmagic\b/u;

async function prove(model: string, root: string): Promise<Answer> {
  // By its address in the copy: a mistake may be in the proof itself.
  const { default: { from, edits, lemmas = '' } } = await import(join(root, HERE, model)) as { default: Proof };
  const granted = GRANTED.exec(lemmas + edits.map(({ wrong }) => wrong).join('\n'));
  if (granted) return { code: 1, said: `takes something for granted: ${granted[0]}` };
  const place = mkdtempSync(join(tmpdir(), 'proof-'));
  try {
    mkdirSync(join(place, dirname(from)), { recursive: true });
    cpSync(join(root, from), join(place, from));
    for (const edit of edits) change(place, from, edit);
    symlinkSync(join(ROOT, 'node_modules'), join(place, 'node_modules'));
    const made = await call(['lsc', 'gen', '--backend=dafny', from], place);
    if (made.code) return made;
    const dafny = join(place, from.replace(/\.ts$/u, '.dfy'));
    writeFileSync(dafny, `${readFileSync(dafny, 'utf8')}\n${lemmas}\n`);
    return await call(['dafny', 'verify', '--cores', '2', '--verification-time-limit', '60', dafny], place);
  } finally { rmSync(place, { recursive: true, force: true }); }
}

function run(model: string, root: string): Promise<Answer> {
  const file = join(HERE, model);
  const bin = (name: string) => join(ROOT, 'node_modules/.bin', name);
  if (model.endsWith('.tla.ts')) return call([bin('tla'), file, '-noGenerateSpecTE'], root);
  if (model.endsWith('.tear.ts')) return call([bin('tear'), 'test', file, '--runs', RUNS], root);
  if (model.endsWith('.proof.ts')) return prove(model, root);
  if (/\.(?:exhaust|fuzz)\.ts$/u.test(model)) return call(['bun', file], root);
  const granted = GRANTED.exec(readFileSync(join(root, file), 'utf8'));
  return granted ? Promise.resolve({ code: 1, said: `takes something for granted: ${granted[0]}` }) : call(['fstar.exe', '--z3rlimit', '60', basename(file)], join(root, HERE));
}

/** Something that was found, and not a tool that broke. */
const FOUND = /Invariant \w+ is violated|[Tt]emporal propert|failed: assert:|could not be proved|Assertion failed|not satisfied|Failed to verify|\* Error 19|[1-9]\d* (?:wrong|rules broken|ways out)/u;
/** tla-ts passes over what it cannot check, and still succeeds. */
const SKIPPED = /^tla-ts calls no .*$/mu;

/** Dafny says where and not what. The name of what fails is on a line near it. */
const near = (said: string, finds: string) => FOUND.test(said) && said.includes(finds);

/** What is wrong, or null. */
async function check(model: string, known?: Known): Promise<string | null> {
  const { code, said } = await run(model, ROOT);
  const skipped = SKIPPED.exec(said)?.[0];
  if (skipped) return skipped;
  if (!known) return code === 0 ? null : said;
  if (code === 0) return `This is mended. Take it out of \`known\`: ${known.why}`;
  return near(said, known.finds) ? null : `fails, but not by ${known.finds}\n${said}`;
}

async function plant({ model, file, finds, ...edit }: Mistake): Promise<string | null> {
  const copy = mkdtempSync(join(tmpdir(), 'models-'));
  try {
    for (const part of ['packages', 'src', 'cloudflare', HERE, 'tests/models.ts', 'tests/fakes.ts', 'tests/r2.ts', 'tests/edge.ts', 'wrangler.jsonc', 'tests/authenticator.ts', 'package.json', 'tsconfig.json']) {
      cpSync(join(ROOT, part), join(copy, part), { recursive: true, filter: (from) => !from.includes('node_modules') });
    }
    symlinkSync(join(ROOT, 'node_modules'), join(copy, 'node_modules'));
    change(copy, file, edit);
    const { said } = await run(model, copy);
    return near(said, finds) ? null : `nobody noticed by ${finds}\n${said}`;
  } catch (error) { return String(error); } finally { rmSync(copy, { recursive: true, force: true }); }
}

if (import.meta.main) {
  const only = process.argv.slice(2).find((word) => !word.startsWith('--')) ?? '';
  const [part = 1, of = 1] = process.argv.find((word) => word.startsWith('--part='))?.slice(7).split('/').map(Number) ?? [];
  if (!(part >= 1 && part <= of)) throw new Error('There is no such part');
  const files = readdirSync(join(ROOT, HERE)).sort();
  const lists = await Promise.all(files.filter((file) => file.endsWith('.mistakes.ts')).map(async (file) => (await import(join(ROOT, HERE, file)) as { default: Mistakes }).default));
  const mistakes = lists.flatMap((list) => list.mistakes);
  const known = new Map(lists.flatMap((list) => list.known ?? []).map((one) => [one.model, one]));
  const models = files.filter((file) => /\.(?:(?:tla|tear|proof|exhaust|fuzz)\.ts|fst)$/u.test(file) && file.includes(only));
  const jobs = models.flatMap((model) => {
    const mine = mistakes.filter((mistake) => mistake.model === model);
    const why = known.get(model);
    return [
      { name: why ? `${model} (known: ${why.why})` : model, start: () => check(model, why) },
      // One that fails already has shown that it can.
      ...(mine.length || why ? [] : [{ name: `${model} without a mistake`, start: () => Promise.resolve('Nothing shows that it can fail.') }]),
      ...mine.map((mistake) => ({ name: `${model} finds ${mistake.finds}`, start: () => plant(mistake) })),
    ];
  }).filter((_, index) => index % of === part - 1)
    // What takes minutes goes first. As the last one it would have the machine to itself.
    .sort((a, b) => Number(LONG.test(b.name)) - Number(LONG.test(a.name)));
  let isGood = jobs.length > 0;
  const work = async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      const began = performance.now();
      const problem = await job.start();
      if (problem !== null) isGood = false;
      console.log(`${problem === null ? 'ok  ' : 'FAIL'}  ${job.name}  ${((performance.now() - began) / 1000).toFixed(1)}s${problem === null ? '' : `\n${problem}`}`);
    }
  };
  await Promise.all(Array.from({ length: Math.max(2, Math.floor(cpus().length / 2)) }, work));
  process.exitCode = isGood ? 0 : 1;
}
