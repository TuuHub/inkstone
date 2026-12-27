// How reliably an agent draws on a board through the MCP tools. After `bun run build`:
//
//   bun bench/board/bench.ts serve --port 4790 --out /tmp/run1    a demo with a post for each task; stays up
//       Give the agent /tmp/run1/brief.md and nothing else. Every tool call it makes is kept in calls.jsonl.
//       --set small|hard|scenes|all: the small tasks (without it), the large ones,
//       large boards that mix kinds of content, or every one
//   bun bench/board/bench.ts collect /tmp/run1                    while it is still up, keeps each board
//   bun bench/board/bench.ts score /tmp/run1 /tmp/run2 …          no server, no model. Draws and measures
//   bun bench/board/bench.ts replay /tmp/run1 --out /tmp/again1   the same calls on a demo of the build there is now,
//       collected, without a model. What that cannot measure: replay.ts. Then score /tmp/again1.
//
// `score` prints how many runs passed each check and each task, over all folders,
// and writes report.json into the first and shots/<task>.png into each. It needs
// Playwright's Chromium, or `CHROMIUM=/path/to/chrome`.

import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { isBoard } from '#widgets/board.ts';
import { again, answerOf, byTask, calls, lines, recorder, type Answer, type Differed, type Kept, type Known, type Said } from './replay.ts';
import { CHECKS, openScorer, type Found, type Task } from './score.ts';
import tasks from './tasks.json';

const ROOT = join(import.meta.dir, '../..');
const TASKS = tasks as unknown as Task[];
/** What `serve` leaves for `collect` and `replay`. `server`: the demo itself, behind what writes the calls down. */
interface Run { origin: string; server?: string; key: string; posts: Record<string, string>; asked?: Record<string, string> }

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
const runOf = (dir: string) => JSON.parse(readFileSync(join(dir, 'run.json'), 'utf8')) as Run;
/** A task that is asked otherwise than when a run was made of it is another task. */
const asked = ({ ask, seed }: Task) => Bun.hash(JSON.stringify([ask, seed])).toString(16);

/** One tool of the server, by MCP. */
async function tool({ origin, key }: Pick<Run, 'origin' | 'key'>, name: string, input: Record<string, unknown>): Promise<Answer> {
  const response = await fetch(`${origin}/mcp`, {
    method: 'POST',
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: input } }),
  });
  return answerOf(await response.json() as Parameters<typeof answerOf>[0]);
}

/** The same, for what the bench does itself: gives the text, and agrees to what it is asked to. */
async function call(at: Pick<Run, 'origin' | 'key'>, name: string, input: Record<string, unknown>): Promise<string> {
  const { error, answer } = await tool(at, name, input);
  // The owner's conventions for writing are sent first, to be agreed to.
  const agreed = /conventions_version: "(\w+)"/u.exec(answer)?.[1];
  if (agreed && input.conventions_version === undefined) return call(at, name, { ...input, conventions_version: agreed });
  if (error) throw new Error(`${name}: ${answer}`);
  return answer;
}

const SETS = ['small', 'hard', 'scenes', 'all'] as const;
type TaskSet = (typeof SETS)[number];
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

  const run: Run = { origin, server: at, key: await keyFor('Claude'), posts, asked: Object.fromEntries(served.map((task) => [task.id, asked(task)])) };
  writeFileSync(join(out, 'run.json'), json(run));
  return { run, server };
}

async function serve(port: number, out: string, set: TaskSet): Promise<void> {
  const origin = `http://localhost:${port}`;
  if (await fetch(origin).then(() => true, () => false)) throw new Error(`Something answers at ${origin} already`);
  const served = TASKS.filter((task) => set === 'all' || (task.set ?? 'small') === set);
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
  writeFileSync(join(out, 'brief.md'), [
    `MCP: ${origin}/mcp`,
    `Authorization: Bearer ${run.key}`,
    '下面每一段是一篇帖子，和要在那篇帖子里做的事。',
    ...served.map((task) => `## 帖子 ${run.posts[task.id]}\n\n${task.ask}`),
  ].join('\n\n') + '\n');
  console.log(`\nReady. The brief is ${join(out, 'brief.md')}. Ctrl-C stops the server.`);
  await server.exited;
  await proxy.stop(true);
}

async function replay(of: string, out: string): Promise<void> {
  const file = join(of, 'calls.jsonl');
  if (!existsSync(file)) throw new Error(`${of} has no calls.jsonl: it was served before calls were kept`);
  const all = calls(readFileSync(file, 'utf8'));
  const then = runOf(of);
  const served = tasksOf(of);
  const gone = Object.keys(then.posts).filter((id) => !served.some((task) => task.id === id));
  if (gone.length) throw new Error(`These tasks are no more: ${gone.join(', ')}`);
  const reworded = served.filter((task) => then.asked && then.asked[task.id] !== asked(task)).map((task) => task.id);
  if (reworded.length) console.warn(`Asked otherwise since the run was made, so what it did may not answer it: ${reworded.join(', ')}`);
  if (out === of) throw new Error('A replay is kept in another folder than its run');
  // Only what a replay made is thrown away.
  if (existsSync(join(out, 'replay.json'))) rmSync(out, { recursive: true });
  else if (existsSync(join(out, 'run.json'))) throw new Error(`${out} holds a run already`);

  const { run, server } = await demo(out, served, freePort());
  try {
    const known: Known = new Map([[then.origin, run.origin], ...served.map((task) => [then.posts[task.id]!, run.posts[task.id]!] as const)]);
    const said = all.filter((one): one is Said => 'name' in one);
    const made = await again(said, known, (name, input) => tool(run, name, input));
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

async function collect(out: string): Promise<void> {
  const { server, origin, key, posts } = runOf(out);
  // Past what writes the calls down: these are not the agent's.
  const at = { origin: server ?? origin, key };
  mkdirSync(join(out, 'boards'), { recursive: true });
  for (const task of tasksOf(out)) {
    const post = posts[task.id]!;
    const { markdown } = JSON.parse(await call(at, 'read', { post })) as { markdown: string };
    const boards = new Map<string, unknown>();
    for (const [, widget] of markdown.matchAll(/:::widget \{[^\n]*?src="([^"]+)"/gu)) {
      // What is no board is refused, or comes as its own code.
      const code = await call(at, 'read', { post, widget }).catch((error: Error) => { console.warn(`${task.id}: ${error.message}`); return ''; });
      if (!isBoard(code)) continue;
      const board = JSON.parse(code) as { id?: string };
      boards.set(board.id ?? widget!, board);
    }
    writeFileSync(join(out, 'boards', `${task.id}.json`), json([...boards.values()]));
    console.log(`${task.id}: ${boards.size} board${boards.size === 1 ? '' : 's'}`);
  }
}

async function score(folders: string[]): Promise<void> {
  const scorer = await openScorer();
  const runs: { dir: string; task: string; passed: boolean; found: Found }[] = [];
  try {
    for (const dir of folders) {
      if (!existsSync(join(dir, 'boards'))) throw new Error(`${dir} has no boards. collect it first`);
      mkdirSync(join(dir, 'shots'), { recursive: true });
      for (const task of tasksOf(dir)) {
        const file = join(dir, 'boards', `${task.id}.json`);
        const codes = existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as unknown[]).map((board) => JSON.stringify(board)) : [];
        const { found, png } = await scorer.score(task, codes);
        if (png) writeFileSync(join(dir, 'shots', `${task.id}.png`), png);
        runs.push({ dir, task: task.id, passed: CHECKS.every((check) => found[check]?.length === 0), found });
      }
      if (existsSync(join(dir, 'replay.json'))) {
        const warning = refused((JSON.parse(readFileSync(join(dir, 'replay.json'), 'utf8')) as { differed: Differed[] }).differed);
        if (warning) console.warn(`${dir}: ${warning}`);
      }
    }
  } finally {
    await scorer.close();
  }

  const checks = Object.fromEntries(CHECKS.map((check) => [check, { passed: runs.filter(({ found }) => found[check]?.length === 0).length, runs: runs.length }]));
  const perTask = Object.fromEntries(TASKS.flatMap((task) => {
    const its = runs.filter((run) => run.task === task.id);
    return its.length ? [[task.id, { passed: its.filter((run) => run.passed).length, runs: its.length }]] : [];
  }));
  console.log('Runs clean, by check (one without a board is clean in none)');
  for (const [check, { passed, runs: all }] of Object.entries(checks)) console.log(`  ${check.padEnd(14)}${passed}/${all}`);
  console.log('Runs passed, by task, and what was wrong in the others');
  for (const [task, { passed, runs: all }] of Object.entries(perTask)) {
    const wrong = CHECKS.filter((check) => runs.some((run) => run.task === task && run.found[check]?.length));
    console.log(`  ${task.padEnd(20)}${passed}/${all}${wrong.length ? `  ${wrong.join(', ')}` : ''}`);
  }
  console.log(`Passed: ${runs.filter((run) => run.passed).length}/${runs.length}`);
  const report = join(folders[0]!, 'report.json');
  writeFileSync(report, json({ checks, tasks: perTask, runs }));
  console.log(report);
}

const { positionals: [command, ...rest], values } = parseArgs({ allowPositionals: true, options: { port: { type: 'string' }, out: { type: 'string' }, set: { type: 'string', default: 'small' } } });
const set = SETS.find((one) => one === values.set);
if (command === 'serve' && Number(values.port) && values.out && set) await serve(Number(values.port), resolve(values.out), set);
else if (command === 'collect' && rest.length === 1) await collect(resolve(rest[0]!));
else if (command === 'score' && rest.length) await score(rest.map((dir) => resolve(dir)));
else if (command === 'replay' && rest.length === 1) await replay(resolve(rest[0]!), resolve(values.out ?? `${resolve(rest[0]!)}-replay`));
else {
  console.error('serve --port P --out DIR [--set small|hard|scenes|all] | collect DIR | score DIR... | replay DIR [--out DIR]');
  process.exit(1);
}
