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
//     bun run test:models --changed   those of what is other than on main
//     bun run test:models --list      what each of them is about, and which files it has shown it watches
//     bun run test:models --part=2/4  the second of four parts of about the same size
//     bun run test:models --kept=build/models  without those that passed before, with all they are
//                                     made of as it is now. That is remembered in this folder.
//
// `*.mistakes.ts` has the mistakes. LemmaScript, Dafny and F* come by themselves: see
// model/tools.sh. The others need nothing but `bun install`.

import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { cpus, tmpdir } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const HERE = 'tests/model';
const RUNS = Number(process.env.RUNS ?? 100);
const LIMIT_MS = 5 * 60_000;
/** These take longest, and wait for a real clock or a real disk: their journeys are made in several places at once. */
const LONG = /^(?:sync|upload)\.tear\.ts/u;
const SPLIT = 4;
/** Tear always goes the same ways for the same number. The weekly run gives another one each time. */
const SEED = Number(process.env.SEED ?? 1);
/** How often a model is gone through, and from which number: each place goes ways of its own, or all would go the same. */
export const waysOf = (model: string): { runs: number; seed: number }[] => {
  const places = LONG.test(model) ? SPLIT : 1;
  return Array.from({ length: places }, (_, at) => ({ runs: Math.ceil(RUNS / places), seed: SEED + at }));
};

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

function run(model: string, root: string, tear = ['--runs', String(RUNS)]): Promise<Answer> {
  const file = join(HERE, model);
  const bin = (name: string) => join(ROOT, 'node_modules/.bin', name);
  if (model.endsWith('.tla.ts')) return call([bin('tla'), file, '-noGenerateSpecTE'], root);
  if (model.endsWith('.tear.ts')) return call([bin('tear'), 'test', file, ...tear], root);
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

/** What is wrong, or null. What is known has to turn up each time, so it goes the same ways always. */
async function check(model: string, known?: Known, { runs, seed } = { runs: RUNS, seed: 1 }): Promise<string | null> {
  const { code, said } = await run(model, ROOT, ['--runs', String(runs), '--seed', String(seed)]);
  const skipped = SKIPPED.exec(said)?.[0];
  if (skipped) return skipped;
  if (!known) return code === 0 ? null : said;
  if (code === 0) return `This is mended. Take it out of \`known\`: ${known.why}`;
  return near(said, known.finds) ? null : `fails, but not by ${known.finds}\n${said}`;
}

async function plant({ model, file, finds, ...edit }: Mistake): Promise<string | null> {
  const copy = mkdtempSync(join(tmpdir(), 'models-'));
  try {
    for (const part of ['packages', 'src', 'cloudflare', HERE, 'tests/models.ts', 'tests/fakes.ts', 'tests/r2.ts', 'tests/edge.ts', 'wrangler.jsonc', 'package.json', 'tsconfig.json']) {
      cpSync(join(ROOT, part), join(copy, part), { recursive: true, filter: (from) => !from.includes('node_modules') });
    }
    symlinkSync(join(ROOT, 'node_modules'), join(copy, 'node_modules'));
    change(copy, file, edit);
    // That it is found is enough. The shortest way there is for somebody who has to mend it.
    const { said } = await run(model, copy, ['--runs', String(RUNS), '--no-shrink']);
    return near(said, finds) ? null : `nobody noticed by ${finds}\n${said}`;
  } catch (error) { return String(error); } finally { rmSync(copy, { recursive: true, force: true }); }
}

/** Whatever is named by where it lies: what is imported, also for its types, a worker, a file that is read. */
const NAMED = /(['"`])((?:\.{1,2}|#[\w-]+)\/[^'"`\s$]+)\1/gu;
/** And from the root, which only the models do. */
const FROM_ROOT = /\b(?:packages|src|cloudflare|tests)\/[\w./-]+\.\w+/gu;
/** What counts for all of them. The packages of others are in the lockfile. */
const ALWAYS = ['bun.lock', 'package.json', 'tsconfig.json', 'wrangler.jsonc', 'tests/models.ts', `${HERE}/tools.sh`];

/** All that a model is made of, by where it lies: what it names, what that names, and so on. */
export function madeOf(model: string, more: string[] = []): string[] {
  const { imports } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { imports: Record<string, string> };
  const isFile = (path: string) => statSync(path, { throwIfNoEntry: false })?.isFile() ?? false;
  const seen = new Set<string>();
  const take = (path: string): void => {
    if (seen.has(path)) return;
    seen.add(path);
    if (!/\.(?:[cm]?[jt]sx?)$/u.test(path)) return;
    const code = readFileSync(path, 'utf8');
    if (dirname(path) === join(ROOT, HERE)) for (const [name] of code.matchAll(FROM_ROOT)) if (isFile(join(ROOT, name))) take(join(ROOT, name));
    for (const [, , name] of code.matchAll(NAMED)) {
      const alias = imports[`${name!.split('/')[0]}/*`];
      const to = alias ? join(ROOT, dirname(alias), name!.slice(name!.indexOf('/') + 1)) : resolve(dirname(path), name!);
      if (isFile(to)) take(to);
    }
  };
  // Those of F* may open each other.
  const beside = model.endsWith('.fst') ? readdirSync(join(ROOT, HERE)).filter((file) => file.endsWith('.fst')).map((file) => join(HERE, file)) : [];
  for (const path of [join(HERE, model), ...beside, ...more, ...ALWAYS]) take(join(ROOT, path));
  return [...seen].map((path) => relative(ROOT, path)).sort();
}

/** What is other here than on main, also what is not committed. */
function changed(): Set<string> {
  const git = (...what: string[]) => Bun.spawnSync(['git', ...what], { cwd: ROOT }).stdout.toString().split('\n').filter(Boolean);
  const [from = 'HEAD'] = git('merge-base', 'origin/main', 'HEAD');
  return new Set([...git('diff', '--name-only', from), ...git('ls-files', '--others', '--exclude-standard')]);
}
/** What a model says of itself: the first lines, as far as what it covers. */
const aboutOf = (model: string): string => readFileSync(join(ROOT, HERE, model), 'utf8').replace(/^\s*(?:\/\*\*|\(\*)?\s*\n?/u, '').split('\n').map((line) => line.replace(/^\s*(?:\/\/|\*|\(\*)\s?/u, '')).join('\n').split(/\n\s*\n|\nimport |\nexport /u)[0]!.replace(/\s+/gu, ' ').trim();

/** What has passed, by what it was made of: an empty file for each. */
class Kept {
  private static readonly DAYS = 14;
  private readonly hashes = new Map<string, string>();
  constructor(private readonly folder: string) {
    mkdirSync(folder, { recursive: true });
    for (const name of readdirSync(folder)) if (Date.now() - statSync(join(folder, name)).mtimeMs > Kept.DAYS * 86_400_000) rmSync(join(folder, name));
  }
  private hashOf(path: string): string {
    const hash = this.hashes.get(path) ?? new Bun.CryptoHasher('sha256').update(readFileSync(join(ROOT, path))).digest('hex');
    this.hashes.set(path, hash);
    return hash;
  }
  private at = ({ name, model, mistake }: Job) => join(this.folder, new Bun.CryptoHasher('sha256')
    .update(JSON.stringify([name, RUNS, SEED, Bun.version, mistake, madeOf(model, mistake && [mistake.file]).map((path) => [path, this.hashOf(path)])])).digest('hex'));
  has(job: Job): boolean {
    const at = this.at(job);
    if (!existsSync(at)) return false;
    utimesSync(at, new Date(), new Date());
    return true;
  }
  add(job: Job): void { writeFileSync(this.at(job), ''); }
}

interface Job { name: string; model: string; mistake?: Mistake; start(): Promise<string | null> }

if (import.meta.main) {
  const only = process.argv.slice(2).find((word) => !word.startsWith('--')) ?? '';
  const [part = 1, of = 1] = process.argv.find((word) => word.startsWith('--part='))?.slice(7).split('/').map(Number) ?? [];
  if (!(part >= 1 && part <= of)) throw new Error('There is no such part');
  const folder = process.argv.find((word) => word.startsWith('--kept='))?.slice(7);
  const kept = folder ? new Kept(resolve(ROOT, folder)) : null;
  const files = readdirSync(join(ROOT, HERE)).sort();
  const lists = await Promise.all(files.filter((file) => file.endsWith('.mistakes.ts')).map(async (file) => (await import(join(ROOT, HERE, file)) as { default: Mistakes }).default));
  const mistakes = lists.flatMap((list) => list.mistakes);
  const known = new Map(lists.flatMap((list) => list.known ?? []).map((one) => [one.model, one]));
  const named = files.filter((file) => /\.(?:(?:tla|tear|proof|exhaust|fuzz)\.ts|fst)$/u.test(file) && file.includes(only));
  /** The files a model is about: those it has found a mistake in, and those it names itself. */
  const watched = (model: string) => new Set([join(HERE, model), ...mistakes.filter((mistake) => mistake.model === model).map(({ file }) => file)]);
  if (process.argv.includes('--list')) {
    for (const model of named) console.log(`${model}\n  ${aboutOf(model)}\n  Watches: ${[...watched(model)].slice(1).join(', ') || 'only itself, a model of the code and not the code'}\n`);
    process.exit(0);
  }
  const other = process.argv.includes('--changed') ? changed() : null;
  const models = other ? named.filter((model) => [...watched(model)].some((file) => other.has(file))) : named;
  if (other && !models.length) { console.log('No model watches anything that has changed'); process.exit(0); }
  const all = models.flatMap((model): Job[] => {
    const mine = mistakes.filter((mistake) => mistake.model === model);
    const why = known.get(model);
    const ways = why ? [undefined] : waysOf(model);
    return [
      ...ways.map((way, at) => ({ name: `${model}${why ? ` (known: ${why.why})` : ''}${ways.length > 1 ? ` ${at + 1}/${ways.length}` : ''}`, model, start: () => check(model, why, way) })),
      // One that fails already has shown that it can.
      ...(mine.length || why ? [] : [{ name: `${model} without a mistake`, model, start: () => Promise.resolve('Nothing shows that it can fail.') }]),
      ...mine.map((mistake) => ({ name: `${model} finds ${mistake.finds}`, model, mistake, start: () => plant(mistake) })),
    ];
  })
    // What takes minutes goes first, and to each part as much of it. As the last one it would have the machine to itself.
    .sort((a, b) => Number(LONG.test(b.name)) - Number(LONG.test(a.name)))
    // There and back: what passes comes before its mistake, and takes longer.
    .filter((_, index) => { const at = index % (of * 2); return Math.min(at, of * 2 - 1 - at) === part - 1; });
  const jobs = all.filter((job) => !kept?.has(job));
  if (kept) console.log(`${all.length - jobs.length} of ${all.length} passed before, and nothing they are made of has changed`);
  let isGood = all.length > 0;
  const work = async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      const began = performance.now();
      const problem = await job.start();
      if (problem === null) kept?.add(job); else isGood = false;
      console.log(`${problem === null ? 'ok  ' : 'FAIL'}  ${job.name}  ${((performance.now() - began) / 1000).toFixed(1)}s${problem === null ? '' : `\n${problem}`}`);
    }
  };
  await Promise.all(Array.from({ length: Math.max(2, cpus().length) }, work));
  process.exitCode = isGood ? 0 : 1;
}
