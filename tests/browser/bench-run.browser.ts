// A run of the drawing benchmark (bench/board) from end to end, with a script
// for the agent: one batch is served, drawn, asked for more, collected, scored,
// made again and scored once more.

import { expect, test } from '@playwright/test';
import { execFile, spawn } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { join } from 'node:path';
import { promisify } from 'node:util';

import practice from '../../bench/board/practice.json' with { type: 'json' };

const ROOT = join(import.meta.dirname, '../..');
const BENCH = 'bench/board/bench.ts';
/** The first task of the set, which one batch in as many as there are tasks has alone. */
const TASK = practice[0]!;
const bench = (...args: string[]) => promisify(execFile)('bun', [BENCH, ...args], { cwd: ROOT });

const freePort = () => new Promise<number>((done) => {
  const taken = createServer().listen(0, () => {
    const { port } = taken.address() as { port: number };
    taken.close(() => done(port));
  });
});

/** One tool of the server, as an agent with this brief calls it. */
async function tool(brief: string, name: string, input: Record<string, unknown>): Promise<string> {
  const response = await fetch(/^MCP: (.+)$/mu.exec(brief)![1]!, {
    method: 'POST',
    headers: { authorization: /^Authorization: (.+)$/mu.exec(brief)![1]!, 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: input } }),
  });
  const { result } = await response.json() as { result: { content: { text: string }[]; isError?: boolean } };
  const answer = result.content[0]!.text;
  const agreed = /conventions_version: "(\w+)"/u.exec(answer)?.[1];
  if (agreed && input.conventions_version === undefined) return tool(brief, name, { ...input, conventions_version: agreed });
  expect(result.isError ?? false, answer).toBe(false);
  return answer;
}

/** A box for each word, one under the other, and a line for each link. */
function items(words: (string | string[])[], links: string[][], all: string[], from: number): object[] {
  const id = (word: string) => `n${all.findIndex((one) => one.includes(word))}`;
  return [
    ...words.map((word, at) => ({ id: `n${from + at}`, kind: 'rect', x: 0, y: (from + at) * 120, w: 240, text: [word].flat()[0] })),
    ...links.map(([a, b]) => ({ id: `${id(a!)}-${id(b!)}`, kind: 'line', from: id(a!), to: id(b!) })),
  ];
}

interface Report { runs: { dir: string; task: string; found: Record<string, string[] | null> }[] }

test.describe('a run of the drawing benchmark', () => {
  test.skip(({ browserName }) => browserName !== 'chromium', 'the scorer draws in Chromium whatever BROWSER says, so the run in Chromium holds it');

  test('only the follow-ups that were given are scored', async () => {
    const [given, other] = practice.filter((task) => task.then);
    const run = test.info().outputPath('given');
    mkdirSync(join(run, 'boards'), { recursive: true });
    const posts = { [given!.id]: 'a', [other!.id]: 'b' };
    writeFileSync(join(run, 'run.json'), JSON.stringify({ origin: '', key: '', posts, followed: 0, followedUp: [given!.id] }));
    // A picture of a board that is there no more would be taken for what was scored.
    const shot = join(run, 'shots', `${given!.id}.png`);
    mkdirSync(join(run, 'shots'));
    writeFileSync(shot, 'of before');
    await bench('score', run);
    expect(existsSync(shot)).toBe(false);
    const { runs } = JSON.parse(readFileSync(join(run, 'report.json'), 'utf8')) as Report;
    expect(runs.map((one) => one.task).toSorted()).toEqual([given!.id, `${given!.id}+then`, other!.id].toSorted());
  });

  test('a batch is served, asked for more once it is drawn, scored in both, and replayed the same', async () => {
    const [run, again] = [test.info().outputPath('run'), test.info().outputPath('again')];
    const port = await freePort();
    const server = spawn('bun', [BENCH, 'serve', '--port', String(port), '--out', run, '--set', 'practice', '--batch', `1/${practice.length}`], { cwd: ROOT });
    const ended = new Promise((done) => server.on('exit', done));
    try {
      let said = '';
      for (const stream of [server.stdout, server.stderr]) stream.on('data', (more) => { said += more; });
      await expect.poll(() => said, { timeout: 30_000 }).toContain('Ready.');

      const brief = readFileSync(join(run, 'brief.md'), 'utf8');
      const posts = [...brief.matchAll(/^## 帖子 (.+)$/gmu)].map((one) => one[1]!);
      expect(posts).toHaveLength(1);
      expect(brief).toContain(TASK.ask);
      expect(brief).not.toContain(TASK.then!.ask);
      // Nothing is drawn yet, so there is nothing to ask more of.
      await expect(bench('then', run)).rejects.toThrow('Nothing is drawn yet');
      expect(existsSync(join(run, 'then.md'))).toBe(false);

      const post = posts[0]!;
      const words = [...TASK.words, ...TASK.then!.words].map((word) => [word].flat()[0]!);
      const first = items(TASK.words, TASK.links!, words, 0);
      // What the bench read itself does not count as read by the agent.
      await expect(tool(brief, 'write', { post, markdown: '图', why: '画图' })).rejects.toThrow('You have not read this text yet');
      await tool(brief, 'read', { post });
      const { markdown } = JSON.parse(await tool(brief, 'attach', { code: JSON.stringify({ board: 1, items: first }), title: TASK.title })) as { markdown: string };
      await tool(brief, 'write', { post, markdown: `图\n\n${markdown}\n`, why: '画图' });

      await bench('then', run);
      const more = readFileSync(join(run, 'then.md'), 'utf8');
      expect(more).toContain(`## 帖子 ${post}\n\n${TASK.then!.ask}`);
      await tool(more, 'write', { post, board: { items: items(TASK.then!.words, TASK.then!.links!, words, TASK.words.length) }, why: '改图' });
      await expect(bench('then', run)).rejects.toThrow('given already');

      await bench('collect', run);
      await bench('replay', run, '--out', again);
      await bench('score', run, again);
      const { runs } = JSON.parse(readFileSync(join(run, 'report.json'), 'utf8')) as Report;
      const of = (dir: string) => runs.filter((one) => one.dir === dir).map(({ task, found }) => ({ task, found }));
      expect(of(run).map((one) => one.task)).toEqual([TASK.id, `${TASK.id}+then`]);
      for (const { found } of of(run)) expect([found.board, found.words, found.links]).toEqual([[], [], []]);
      expect(of(again)).toEqual(of(run));
      // The first drawing was kept as it was before more was asked, and so again in the replay.
      for (const dir of [run, again]) {
        const kept = readFileSync(join(dir, 'first', `${TASK.id}.json`), 'utf8');
        expect(kept).not.toContain(TASK.then!.words[0] as string);
        expect(readFileSync(join(dir, 'boards', `${TASK.id}.json`), 'utf8')).toContain(TASK.then!.words[0] as string);
      }
    } finally {
      server.kill('SIGINT');
      await ended;
    }
  });
});
