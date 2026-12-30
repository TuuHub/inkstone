// How reliably an agent draws on a board through the MCP tools. After `bun run build`:
//
//   bun bench/board/bench.ts serve --port 4790 --out /tmp/run1    a demo with a post for each task; stays up
//       Give the agent /tmp/run1/brief.md and nothing else. Every tool call it makes is kept in calls.jsonl.
//       --set small|hard|scenes|practice|unseen|all: the small tasks (without it), the large ones,
//       large boards that mix kinds of content, many kinds of picture in two parts (sets.ts), or every
//       task of the first three
//       --batch k/n: the kth of n shares of the set, so that n agents have one each, with a --port and --out of its own
//   bun bench/board/bench.ts then /tmp/run1                       once the agent is done, while it is still up, where
//       tasks ask for more after the first drawing: keeps each first drawing, and writes then.md. Give the agent that.
//   bun bench/board/bench.ts collect /tmp/run1                    while it is still up, keeps each board
//   bun bench/board/bench.ts score /tmp/run1 /tmp/run2 …          no server, no model. Draws and measures
//   bun bench/board/bench.ts replay /tmp/run1 --out /tmp/again1   the same calls on a demo of the build there is now,
//       collected, without a model. What that cannot measure: replay.ts. Then score /tmp/again1.
//
// `score` prints how many runs passed each check and each task, over all folders,
// and writes report.json into the first and shots/<task>.png into each. It needs
// Playwright's Chromium, or `CHROMIUM=/path/to/chrome`.

import { existsSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';

import { isBoard } from '#widgets/board.ts';
import { again, answerOf, byTask, calls, lines, noNames, recorder, type Answer, type Differed, type Kept, type Known, type Said } from './replay.ts';
import { CHECKS, followUp, openScorer, type Found, type Task, type Then } from './score.ts';
import { batch, inSet, SETS, TASKS } from './sets.ts';

const ROOT = join(import.meta.dir, '../..');
/**
 * What `serve` leaves for the others. `server`: the demo itself, behind what writes the calls down.
 * `own`: the key of the bench itself. What it reads is not read by the agent, who has to before it writes over a text.
 * `followed`: the follow-ups were given, after the call of this number. `followedUp`: those of these tasks.
 */
interface Run { origin: string; server?: string; key: string; own?: string; posts: Record<string, string>; asked?: Record<string, string>; followed?: number; followedUp?: string[] }

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
const runOf = (dir: string) => JSON.parse(readFileSync(join(dir, 'run.json'), 'utf8')) as Run;
/** A task that is asked otherwise than when a run was made of it is another task. */
const asked = ({ ask, seed, then }: Task) => Bun.hash(JSON.stringify(then ? [ask, seed, then.ask] : [ask, seed])).toString(16);

/** One tool of the server, by MCP. `failed`: the server gave no answer of a tool at all. */
async function tool({ origin, key }: Pick<Run, 'origin' | 'key'>, name: string, input: Record<string, unknown>): Promise<Answer & { failed: boolean }> {
  const response = await fetch(`${origin}/mcp`, {
    method: 'POST',
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: input } }),
  });
  const reply = await response.json() as Parameters<typeof answerOf>[0];
  return { ...answerOf(reply), failed: !response.ok || Boolean(reply.error) };
}

/** A tool said no, which is an answer. Anything else that goes wrong is not. */
class Refused extends Error {}


/** The same, for what the bench does itself: gives the text, and agrees to what it is asked to. */
async function call(at: Pick<Run, 'origin' | 'key'>, name: string, input: Record<string, unknown>): Promise<string> {
  const { error, failed, answer } = await tool(at, name, input);
  if (failed) throw new Error(`${name}: ${answer}`);
  // The owner's conventions for writing are sent first, to be agreed to.
  const agreed = /conventions_version: "(\w+)"/u.exec(answer)?.[1];
  if (agreed && input.conventions_version === undefined) return call(at, name, { ...input, conventions_version: agreed });
  if (error) throw new Refused(`${name}: ${answer}`);
  return answer;
}

/** The tasks a run was served with: what was not asked is not collected or scored. */
const tasksOf = (dir: string) => {
  const { posts } = runOf(dir);
  return TASKS.filter((task) => posts[task.id]);
};

/** A port nothing listens on. */
function freePort(): number {
  const taken = Bun.serve({ port: 0, fetch: () => new Response() });
  const { port } = taken;
  void taken.stop(true);
  return port!;
}

/** A fresh demo that is reached at `origin`, listening on `port`, with a post for each task. */
async function demo(out: string, served: Task[], port: number, origin = `http://localhost:${port}`): Promise<{ run: Run; server: Bun.Subprocess }> {
  if (!existsSync(join(ROOT, 'dist/parts/board.js'))) throw new Error('There is no build. bun run build');
  const at = `http://localhost:${port}`;
  const answers = () => fetch(at).then(() => true, () => false);
  if (await answers()) throw new Error(`Something answers at ${at} already`);
  mkdirSync(out, { recursive: true });
  const server = Bun.spawn([process.execPath, 'demo/serve.ts'], { cwd: ROOT, env: { ...process.env, DATA_DIR: join(out, 'data'), PORT: String(port), ORIGIN: origin }, stdio: ['ignore', 'inherit', 'inherit'] });
  process.on('exit', () => server.kill());
  while (!await answers()) {
    if (server.exitCode !== null) throw new Error('The server did not start');
    await Bun.sleep(200);
  }

  const ask = async (path: string, body: unknown, cookie = '') => {
    const response = await fetch(at + path, { method: 'POST', headers: { origin, cookie, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (!response.ok) throw new Error(`${path}: ${response.status} ${await response.text()}`);
    return response;
  };
  const came = await ask('/api/demo', { site: 'Inkstone', name: 'Ada', avatar: '', lang: 'zh' });
  const cookie = came.headers.getSetCookie().map((one) => one.split(';')[0]).join('; ');
  const keyFor = async (name: string) => (await (await ask('/api/agents', { name, may: 'write' }, cookie)).json() as { key: string }).key;
  // The posts are set up under another name than the agent's, so that it does not find its own hand on them.
  const setup = { origin: at, key: await keyFor('备稿') };

  const posts: Record<string, string> = {};
  for (const task of served) {
    const why = '备稿';
    const intro = '图放在这篇里。';
    const { id } = JSON.parse(await call(setup, 'write', { title: task.title, markdown: intro, why })) as { id: string };
    if (task.seed) {
      const { markdown } = JSON.parse(await call(setup, 'attach', { code: JSON.stringify({ board: 1, id: task.id, items: task.seed }), title: task.title })) as { markdown: string };
      await call(setup, 'write', { post: id, markdown: `${intro}\n\n${markdown}\n`, why });
    }
    posts[task.id] = id;
  }

  const run: Run = { origin, server: at, key: await keyFor('Claude'), own: setup.key, posts, asked: Object.fromEntries(served.map((task) => [task.id, asked(task)])) };
  writeFileSync(join(out, 'run.json'), json(run));
  return { run, server };
}

/** What an agent is given: where to go, and what is asked of each post. */
const brief = ({ origin, key, posts }: Run, head: string, all: [Task, string][]) => [
  `MCP: ${origin}/mcp`,
  `Authorization: Bearer ${key}`,
  head,
  ...all.map(([task, ask]) => `## 帖子 ${posts[task.id]}\n\n${ask}`),
].join('\n\n') + '\n';

async function serve(port: number, out: string, served: Task[]): Promise<void> {
  const origin = `http://localhost:${port}`;
  if (await fetch(origin).then(() => true, () => false)) throw new Error(`Something answers at ${origin} already`);
  // What was drawn and kept there is all that is left of a run.
  if (existsSync(join(out, 'run.json'))) throw new Error(`${out} holds a run already`);
  const { run, server } = await demo(out, served, freePort(), origin);
  const kept = join(out, 'calls.jsonl');
  const titles = Object.fromEntries(served.map((task) => [task.id, task.title]));
  const all: Kept[] = [];
  writeFileSync(kept, '');
  // Written whole each time: which task an `attach` was of shows only with the call after it.
  const proxy = recorder(port, run.server!, (entry) => {
    all.push(entry);
    writeFileSync(kept, lines(byTask(all.toSorted((a, b) => a.n - b.n), run.posts, titles)));
  });
  const stop = () => { server.kill(); process.exit(0); };
  process.on('SIGINT', stop).on('SIGTERM', stop);
  writeFileSync(join(out, 'brief.md'), brief(run, '下面每一段是一篇帖子，和要在那篇帖子里做的事。', served.map((task) => [task, task.ask])));
  console.log(`\nReady. The brief is ${join(out, 'brief.md')}. Ctrl-C stops the server.`);
  await server.exited;
  await proxy.stop(true);
}

async function replay(of: string, out: string): Promise<void> {
  const file = join(of, 'calls.jsonl');
  if (!existsSync(file)) throw new Error(`${of} has no calls.jsonl: it was served before calls were kept`);
  const all = calls(readFileSync(file, 'utf8'));
  const recorded = runOf(of);
  const served = tasksOf(of);
  const gone = Object.keys(recorded.posts).filter((id) => !served.some((task) => task.id === id));
  if (gone.length) throw new Error(`These tasks are no more: ${gone.join(', ')}`);
  const reworded = served.filter((task) => recorded.asked && recorded.asked[task.id] !== asked(task)).map((task) => task.id);
  if (reworded.length) console.warn(`Asked otherwise since the run was made, so what it did may not answer it: ${reworded.join(', ')}`);
  const real = (dir: string) => (existsSync(dir) ? realpathSync(dir) : resolve(dir));
  const down = relative(real(out), real(of));
  if (!isAbsolute(down) && down.split(sep)[0] !== '..') throw new Error(`A replay is kept in another folder than its run, and ${out} holds the run`);
  // Only what a replay made is thrown away.
  if (existsSync(join(out, 'replay.json'))) rmSync(out, { recursive: true });
  else if (existsSync(join(out, 'run.json'))) throw new Error(`${out} holds a run already`);

  const { run, server } = await demo(out, served, freePort());
  try {
    const known: Known = new Map([[recorded.origin, run.origin], ...served.map((task) => [recorded.posts[task.id]!, run.posts[task.id]!] as const)]);
    const said = all.filter((one): one is Said => 'name' in one);
    const ask = (name: string, input: Record<string, unknown>) => tool(run, name, input);
    const { followed } = recorded;
    const names = noNames();
    const made = await again(said.filter((one) => followed === undefined || one.n <= followed), known, ask, names);
    // The first drawings are kept where they were then: between the two rounds of calls.
    if (followed !== undefined) {
      // Those that were asked then, whatever is drawn this time.
      give(out, (await keepFirst(out)).due.filter((task) => wasAsked(of, task.id)), followed);
      const more = await again(said.filter((one) => one.n > followed), known, ask, names);
      made.said.push(...more.said);
      made.differed.push(...more.differed);
    }
    writeFileSync(join(out, 'calls.jsonl'), lines(made.said));
    const outside = all.flatMap((one) => ('outside' in one ? [one.outside] : []));
    writeFileSync(join(out, 'replay.json'), json({ of, calls: said.length, differed: made.differed, outside, reworded }));
    await collect(out);
    console.log(`\n${said.length} calls made again, ${made.differed.length} answered otherwise`);
    for (const { n, task, name, how, was, now } of made.differed) console.log(`  #${n} ${name}${task ? ` (${task})` : ''}: ${how}\n      then ${JSON.stringify(was)}\n      now  ${JSON.stringify(now)}`);
    if (outside.length) console.warn(`Not made again, as no tool did them: ${outside.join(', ')}`);
    console.log(refused(made.differed));
    console.log(`Then: bun bench/board/bench.ts score ${out}`);
  } finally {
    server.kill();
    await server.exited;
  }
}

/** Where a call was refused that was taken before, the board is not the one the agent would have made. */
const refused = (differed: Differed[]) => {
  const tasks = [...new Set(differed.filter((one) => one.how === 'refused now').map((one) => one.task ?? 'no one task'))];
  return tasks.length ? `Calls are refused now that were taken then, so these say nothing of how it draws: ${tasks.join(', ')}` : '';
};

/** Keeps the boards of these tasks as they are now: `boards` at the end, `first` before the follow-ups. */
async function collect(out: string, into: 'boards' | 'first' = 'boards', tasks = tasksOf(out)): Promise<void> {
  const { server, origin, key, own, posts } = runOf(out);
  // Past what writes the calls down: these are not the agent's.
  const at = { origin: server ?? origin, key: own ?? key };
  // Written once all are read: a run that lost a board on the way is not to be scored as if it had none.
  const kept: [string, unknown[]][] = [];
  for (const task of tasks) {
    const post = posts[task.id]!;
    const { markdown } = JSON.parse(await call(at, 'read', { post })) as { markdown: string };
    const boards = new Map<string, unknown>();
    for (const [, widget] of markdown.matchAll(/:::widget \{[^\n]*?src="([^"]+)"/gu)) {
      // What is no board is refused, or comes as its own code.
      const code = await call(at, 'read', { post, widget }).catch((error: Error) => {
        if (!(error instanceof Refused)) throw error;
        console.warn(`${task.id}: ${error.message}`);
        return '';
      });
      if (!isBoard(code)) continue;
      const board = JSON.parse(code) as { id?: string };
      boards.set(board.id ?? widget!, board);
    }
    kept.push([task.id, [...boards.values()]]);
    console.log(`${task.id}: ${boards.size} board${boards.size === 1 ? '' : 's'}`);
  }
  mkdirSync(join(out, into), { recursive: true });
  for (const [task, boards] of kept) writeFileSync(join(out, into, `${task}.json`), json(boards));
}

/** The boards that were kept of a task, each as its code. */
function boardsOf(dir: string, from: 'boards' | 'first', task: string): string[] {
  const file = join(dir, from, `${task}.json`);
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as unknown[]).map((board) => JSON.stringify(board)) : [];
}

/** Whether the follow-up of this task was among those given. A run from before they were written down has it in what was drawn then. */
const wasAsked = (dir: string, task: string) => runOf(dir).followedUp?.includes(task) ?? boardsOf(dir, 'first', task).length > 0;

const followsUp = (task: Task): task is Task & { then: Then } => Boolean(task.then);

/** Keeps the boards as they are before more is asked. Gives the tasks that ask for more, and those of them that are drawn. */
async function keepFirst(out: string): Promise<{ due: (Task & { then: Then })[]; drawn: (Task & { then: Then })[] }> {
  const due = tasksOf(out).filter(followsUp);
  await collect(out, 'first', due);
  return { due, drawn: due.filter((task) => boardsOf(out, 'first', task.id).length) };
}

/** Writes what is asked next of these, and that it was given after the call of this number. */
function give(out: string, drawn: (Task & { then: Then })[], after: number): void {
  const run = runOf(out);
  writeFileSync(join(out, 'then.md'), brief(run, '下面每一段是一篇帖子，和对那篇帖子里已经画好的图的下一个要求。', drawn.map((task) => [task, task.then.ask])));
  writeFileSync(join(out, 'run.json'), json({ ...run, followed: after, followedUp: drawn.map((task) => task.id) }));
}

/** The follow-ups are given once, and only when the first drawings are done: whoever runs this says that they are. */
async function then(out: string): Promise<void> {
  if (runOf(out).followed !== undefined) throw new Error('The follow-ups were given already');
  const { due, drawn } = await keepFirst(out);
  if (!due.length) return console.log('No task of this run asks for more');
  if (!drawn.length) throw new Error('Nothing is drawn yet where more is to be asked');
  const kept = join(out, 'calls.jsonl');
  give(out, drawn, existsSync(kept) ? calls(readFileSync(kept, 'utf8')).at(-1)?.n ?? 0 : 0);
  const undrawn = due.filter((task) => !drawn.includes(task)).map((task) => task.id);
  if (undrawn.length) console.warn(`Without a first drawing, so not asked for more: ${undrawn.join(', ')}`);
  console.log(`Ready. What is asked next is ${join(out, 'then.md')}`);
}

/** A follow-up is a run of its own, of a task by this name. */
const after = (id: string) => `${id}+then`;

async function score(folders: string[]): Promise<void> {
  const scorer = await openScorer();
  const runs: { dir: string; task: string; passed: boolean; found: Found }[] = [];
  try {
    for (const dir of folders) {
      if (!existsSync(join(dir, 'boards'))) throw new Error(`${dir} has no boards. collect it first`);
      mkdirSync(join(dir, 'shots'), { recursive: true });
      const measure = async (name: string, task: Task, from: 'boards' | 'first') => {
        const { found, png } = await scorer.score(task, boardsOf(dir, from, task.id));
        const shot = join(dir, 'shots', `${name}.png`);
        // Without a board there is no picture, and one from before would be taken for it.
        if (png) writeFileSync(shot, png);
        else rmSync(shot, { force: true });
        runs.push({ dir, task: name, passed: CHECKS.every((check) => found[check]?.length === 0), found });
      };
      const followed = runOf(dir).followed !== undefined;
      for (const task of tasksOf(dir)) {
        // The first drawing as it was then, and what was made of it on the board as it is.
        await measure(task.id, task, followed && task.then ? 'first' : 'boards');
        if (followed && followsUp(task) && wasAsked(dir, task.id)) await measure(after(task.id), followUp(task), 'boards');
      }
      const owed = followed ? 0 : tasksOf(dir).filter(followsUp).length;
      if (owed) console.warn(`${dir}: what ${owed} of its tasks ask next was never given, and is not scored`);
      if (existsSync(join(dir, 'replay.json'))) {
        const warning = refused((JSON.parse(readFileSync(join(dir, 'replay.json'), 'utf8')) as { differed: Differed[] }).differed);
        if (warning) console.warn(`${dir}: ${warning}`);
      }
    }
  } finally {
    await scorer.close();
  }

  const checks = Object.fromEntries(CHECKS.map((check) => [check, { passed: runs.filter(({ found }) => found[check]?.length === 0).length, runs: runs.length }]));
  const perTask = Object.fromEntries(TASKS.flatMap(({ id }) => [id, after(id)]).flatMap((id) => {
    const its = runs.filter((run) => run.task === id);
    return its.length ? [[id, { passed: its.filter((run) => run.passed).length, runs: its.length }]] : [];
  }));
  console.log('Runs clean, by check (one without a board is clean in none)');
  for (const [check, { passed, runs: all }] of Object.entries(checks)) console.log(`  ${check.padEnd(14)}${passed}/${all}`);
  console.log('Runs passed, by task, and what was wrong in the others');
  const widest = Math.max(20, ...Object.keys(perTask).map((task) => task.length + 1));
  for (const [task, { passed, runs: all }] of Object.entries(perTask)) {
    const wrong = CHECKS.filter((check) => runs.some((run) => run.task === task && run.found[check]?.length));
    console.log(`  ${task.padEnd(widest)}${passed}/${all}${wrong.length ? `  ${wrong.join(', ')}` : ''}`);
  }
  const later = runs.filter((run) => run.task.endsWith(after('')));
  if (later.length) console.log(`Passed, of them follow-ups: ${later.filter((run) => run.passed).length}/${later.length}`);
  console.log(`Passed: ${runs.filter((run) => run.passed).length}/${runs.length}`);
  const report = join(folders[0]!, 'report.json');
  writeFileSync(report, json({ checks, tasks: perTask, runs }));
  console.log(report);
}

const { positionals: [command, ...rest], values } = parseArgs({ allowPositionals: true, options: { port: { type: 'string' }, out: { type: 'string' }, set: { type: 'string', default: 'small' }, batch: { type: 'string', default: '1/1' } } });
const set = SETS.find((one) => one === values.set);
const served = set && batch(inSet(set), values.batch);
if (command === 'serve' && Number(values.port) && values.out && served) await serve(Number(values.port), resolve(values.out), served);
else if (command === 'then' && rest.length === 1) await then(resolve(rest[0]!));
else if (command === 'collect' && rest.length === 1) await collect(resolve(rest[0]!));
else if (command === 'score' && rest.length) await score(rest.map((dir) => resolve(dir)));
else if (command === 'replay' && rest.length === 1) await replay(resolve(rest[0]!), resolve(values.out ?? `${resolve(rest[0]!)}-replay`));
else {
  console.error(`serve --port P --out DIR [--set ${SETS.join('|')}] [--batch k/n] | then DIR | collect DIR | score DIR... | replay DIR [--out DIR]`);
  process.exit(1);
}
