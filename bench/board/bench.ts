// How reliably an agent draws on a board through the MCP tools. After `bun run build`:
//
//   bun bench/board/bench.ts serve --port 4790 --out /tmp/run1    a demo with a post for each task; stays up
//       Give the agent /tmp/run1/brief.md and nothing else.
//       --set small|hard|scenes|all: the small tasks (without it), the large ones,
//       large boards that mix kinds of content, or every one
//   bun bench/board/bench.ts collect /tmp/run1                    while it is still up, keeps each board
//   bun bench/board/bench.ts score /tmp/run1 /tmp/run2 …          no server, no model. Draws and measures
//
// `score` prints how many runs passed each check and each task, over all folders,
// and writes report.json into the first and shots/<task>.png into each. It needs
// Playwright's Chromium, or `CHROMIUM=/path/to/chrome`.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';

import { isBoard } from '#widgets/board.ts';
import { CHECKS, openScorer, type Found, type Task } from './score.ts';
import tasks from './tasks.json';

const ROOT = join(import.meta.dir, '../..');
const TASKS = tasks as unknown as Task[];
/** What `serve` leaves for `collect`. */
interface Run { origin: string; key: string; posts: Record<string, string> }

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

/** One tool of the server, by MCP. Gives the text it answers with. */
async function call({ origin, key }: Pick<Run, 'origin' | 'key'>, name: string, input: Record<string, unknown>): Promise<string> {
  const response = await fetch(`${origin}/mcp`, {
    method: 'POST',
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: input } }),
  });
  const { result, error } = await response.json() as { result?: { content: { text: string }[]; isError?: boolean }; error?: unknown };
  const text = result?.content[0]?.text;
  // The owner's conventions for writing are sent first, to be agreed to.
  const agreed = /conventions_version: "(\w+)"/u.exec(text ?? '')?.[1];
  if (agreed && input.conventions_version === undefined) return call({ origin, key }, name, { ...input, conventions_version: agreed });
  if (text === undefined || result!.isError) throw new Error(`${name}: ${text ?? JSON.stringify(error)}`);
  return text;
}

const SETS = ['small', 'hard', 'scenes', 'all'] as const;
type TaskSet = (typeof SETS)[number];
/** The tasks a run was served with: what was not asked is not collected or scored. */
const tasksOf = (dir: string) => {
  const { posts } = JSON.parse(readFileSync(join(dir, 'run.json'), 'utf8')) as Run;
  return TASKS.filter((task) => posts[task.id]);
};

async function serve(port: number, out: string, set: TaskSet): Promise<void> {
  if (!existsSync(join(ROOT, 'dist/parts/board.js'))) throw new Error('There is no build. bun run build');
  const origin = `http://localhost:${port}`;
  const answers = () => fetch(origin).then(() => true, () => false);
  if (await answers()) throw new Error(`Something answers at ${origin} already`);
  mkdirSync(out, { recursive: true });
  const server = Bun.spawn([process.execPath, 'demo/serve.ts'], { cwd: ROOT, env: { ...process.env, DATA_DIR: join(out, 'data'), PORT: String(port), ORIGIN: origin }, stdio: ['ignore', 'inherit', 'inherit'] });
  const stop = () => { server.kill(); process.exit(0); };
  process.on('SIGINT', stop).on('SIGTERM', stop);
  process.on('exit', () => server.kill());
  while (!await answers()) {
    if (server.exitCode !== null) throw new Error('The server did not start');
    await Bun.sleep(200);
  }

  const ask = async (path: string, body: unknown, cookie = '') => {
    const response = await fetch(origin + path, { method: 'POST', headers: { origin, cookie, 'content-type': 'application/json' }, body: JSON.stringify(body) });
    if (!response.ok) throw new Error(`${path}: ${response.status} ${await response.text()}`);
    return response;
  };
  const came = await ask('/api/demo', { site: 'Inkstone', name: 'Ada', avatar: '', lang: 'zh' });
  const cookie = came.headers.getSetCookie().map((one) => one.split(';')[0]).join('; ');
  const keyFor = async (name: string) => (await (await ask('/api/agents', { name, may: 'write' }, cookie)).json() as { key: string }).key;
  // The posts are set up under another name than the agent's, so that it does not find its own hand on them.
  const setup = { origin, key: await keyFor('备稿') };

  const posts: Record<string, string> = {};
  const served = TASKS.filter((task) => set === 'all' || (task.set ?? 'small') === set);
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

  const run: Run = { origin, key: await keyFor('Claude'), posts };
  writeFileSync(join(out, 'run.json'), json(run));
  writeFileSync(join(out, 'brief.md'), [
    `MCP: ${origin}/mcp`,
    `Authorization: Bearer ${run.key}`,
    '下面每一段是一篇帖子，和要在那篇帖子里做的事。',
    ...served.map((task) => `## 帖子 ${posts[task.id]}\n\n${task.ask}`),
  ].join('\n\n') + '\n');
  console.log(`\nReady. The brief is ${join(out, 'brief.md')}. Ctrl-C stops the server.`);
  await server.exited;
}

async function collect(out: string): Promise<void> {
  const run = JSON.parse(readFileSync(join(out, 'run.json'), 'utf8')) as Run;
  mkdirSync(join(out, 'boards'), { recursive: true });
  for (const task of tasksOf(out)) {
    const post = run.posts[task.id]!;
    const { markdown } = JSON.parse(await call(run, 'read', { post })) as { markdown: string };
    const boards = new Map<string, unknown>();
    for (const [, widget] of markdown.matchAll(/:::widget \{[^\n]*?src="([^"]+)"/gu)) {
      // What is no board is refused, or comes as its own code.
      const code = await call(run, 'read', { post, widget }).catch((error: Error) => { console.warn(`${task.id}: ${error.message}`); return ''; });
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
    }
  } finally {
    await scorer.close();
  }

  const checks = Object.fromEntries(CHECKS.map((check) => [check, { passed: runs.filter(({ found }) => found[check]?.length === 0).length, runs: runs.length }]));
  const byTask = Object.fromEntries(TASKS.flatMap((task) => {
    const its = runs.filter((run) => run.task === task.id);
    return its.length ? [[task.id, { passed: its.filter((run) => run.passed).length, runs: its.length }]] : [];
  }));
  console.log('Runs clean, by check (one without a board is clean in none)');
  for (const [check, { passed, runs: all }] of Object.entries(checks)) console.log(`  ${check.padEnd(14)}${passed}/${all}`);
  console.log('Runs passed, by task, and what was wrong in the others');
  for (const [task, { passed, runs: all }] of Object.entries(byTask)) {
    const wrong = CHECKS.filter((check) => runs.some((run) => run.task === task && run.found[check]?.length));
    console.log(`  ${task.padEnd(20)}${passed}/${all}${wrong.length ? `  ${wrong.join(', ')}` : ''}`);
  }
  console.log(`Passed: ${runs.filter((run) => run.passed).length}/${runs.length}`);
  const report = join(folders[0]!, 'report.json');
  writeFileSync(report, json({ checks, tasks: byTask, runs }));
  console.log(report);
}

const { positionals: [command, ...rest], values } = parseArgs({ allowPositionals: true, options: { port: { type: 'string' }, out: { type: 'string' }, set: { type: 'string', default: 'small' } } });
const set = SETS.find((one) => one === values.set);
if (command === 'serve' && Number(values.port) && values.out && set) await serve(Number(values.port), resolve(values.out), set);
else if (command === 'collect' && rest.length === 1) await collect(resolve(rest[0]!));
else if (command === 'score' && rest.length) await score(rest.map((dir) => resolve(dir)));
else {
  console.error('serve --port P --out DIR [--set small|hard|scenes|all] | collect DIR | score DIR...');
  process.exit(1);
}
