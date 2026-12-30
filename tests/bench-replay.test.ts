import { expect, test } from 'bun:test';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { again, byTask, learn, noNames, otherwise, recorder, type Kept, type Said } from '../bench/board/replay.ts';

const said = (n: number, name: string, input: Record<string, unknown>, answer: unknown, error = false): Said => ({ n, task: null, name, input, error, answer: typeof answer === 'string' ? answer : JSON.stringify(answer) });

const OLD = { post: '11111111-1111-4111-8111-111111111111', board: 'a'.repeat(32), version: '0123456789-f3204d11', origin: 'http://localhost:4790' };
const NEW = { post: '22222222-2222-4222-8222-222222222222', board: 'b'.repeat(32), version: '9876543210-f3204d11', origin: 'http://localhost:5000' };
const addressOf = ({ origin, board }: typeof OLD) => `${origin}/media/${board}.html`;

/** What one run of it was answered, by what the server called things. */
const run = (at: typeof OLD): Said[] => [
  said(1, 'attach', { code: '{"board":1,"items":[{"id":"a"}]}' }, { markdown: `:::widget {src="${addressOf(at)}"}\n:::` }),
  said(2, 'write', { post: at.post, markdown: `图\n\n:::widget {src="${addressOf(at)}"}\n:::` }, { changed: true, version: at.version }),
  said(3, 'read', { post: at.post, widget: addressOf(at) }, { board: 1, id: at.board, items: [{ id: 'a' }] }),
  said(4, 'write', { post: at.post, version: at.version, board: { items: [{ id: 'b', text: 'a' }] } }, { changed: true, address: addressOf(at) }),
];

test('each call is of the task of its post, and one that names no post of the task that used what it gave', () => {
  const [other, ...rest] = byTask([said(0, 'read', { guide: 'widget' }, 'How a widget is written'), ...run(OLD), { n: 5, outside: 'PUT /v1/posts' }], { flow: OLD.post }, {});
  expect(other).toMatchObject({ task: null });
  expect(rest.map((one: Kept) => ('task' in one ? one.task : one.outside))).toEqual(['flow', 'flow', 'flow', 'flow', 'PUT /v1/posts']);
});

test('a post is known by its title in whatever case and marks it is named', () => {
  const calls = ['Order Flow', ' order  flow', '《Order Flow》', 'Another'].map((post, n) => said(n, 'write', { post }, { changed: true }));
  expect(byTask(calls, { flow: OLD.post }, { flow: 'Order Flow' }).map((one: Kept) => ('task' in one ? one.task : null))).toEqual(['flow', 'flow', 'flow', null]);
});

test('numbers in the words of a board or a text are not taken for what a server named', async () => {
  const words = (date: string) => [
    said(1, 'read', { widget: 'a' }, { board: 1, id: OLD.board, items: [{ id: 'a', kind: 'rect', text: `As of ${date}` }] }),
    said(2, 'read', { post: OLD.post }, { markdown: `Due ${date}, commit ${date === '20260101' ? '3f2a9b1c' : '4e1d8a0b'}` }),
    said(3, 'read', { widget: 'b' }, { items: [{ id: 'b', kind: 'rect', text: date === '20260101' ? '3f2a9b1c' : '4e1d8a0b' }] }),
    said(4, 'write', { board: { items: [{ id: 'a', text: 'As of 20260101, 3f2a9b1c' }] } }, { changed: true }),
  ];
  const now = words('20260102');
  const asked: Record<string, unknown>[] = [];
  const made = await again([words('20260101')[0]!, ...words('20260101').slice(2)], new Map(), async (_name, input) => [now[0]!, now[2]!, now[3]!][asked.push(input) - 1]!);
  expect(made.differed.map((one) => one.n)).toEqual([1, 3]);
  expect(asked.at(-1)).toEqual(words('20260101')[3]!.input);
  const known = new Map<string, string>();
  learn(known, words('20260101')[1]!.answer, JSON.stringify({ markdown: 'Due 20260102, commit 3f2a9b1c' }));
  expect([...known]).toEqual([]);
});

test('what a later call of a task used is of that task, however many calls lie between', () => {
  const chain = [
    said(1, 'attach', { code: 'a' }, { address: addressOf(OLD) }),
    said(2, 'attach', { from: addressOf(OLD), code: 'b' }, { address: addressOf(NEW) }),
    said(3, 'write', { post: OLD.post, markdown: addressOf(NEW) }, { changed: true }),
  ];
  expect(byTask(chain, { flow: OLD.post }, {}).map((one: Kept) => ('task' in one ? one.task : null))).toEqual(['flow', 'flow', 'flow']);
});

test('made again, the calls name what the fresh server names, and an agent’s own names are left as they are', async () => {
  const answers = run(NEW);
  const asked: Record<string, unknown>[] = [];
  const known = new Map([[OLD.origin, NEW.origin], [OLD.post, NEW.post]]);
  const made = await again(run(OLD), known, async (_name, input) => answers[asked.push(input) - 1]!);
  expect(asked).toEqual(answers.map((one) => one.input));
  expect(made.differed).toEqual([]);
});

test('a call that is answered otherwise now is told of, and so is one that does nothing now though it is no error', async () => {
  const known = new Map([[OLD.origin, NEW.origin], [OLD.post, NEW.post]]);
  const now = run(NEW);
  now[1] = said(2, 'write', {}, 'Nothing was written yet. The owner has changed the conventions.');
  now[2] = said(3, 'read', {}, { board: 1, id: NEW.board, items: [{ id: 'z' }] });
  now[3] = said(4, 'write', {}, 'Item "b": there is no such kind.', true);
  let at = 0;
  const made = await again(run(OLD), known, async () => now[at++]!);
  expect(made.differed.map((one) => [one.n, one.how])).toEqual([[2, 'refused now'], [3, 'another answer'], [4, 'refused now']]);
  // `a` is the agent's own name for an item, and stays in what is asked after.
  expect(made.said[3]!.input.board).toEqual({ items: [{ id: 'b', text: 'a' }] });
});

test('when the server says it was is nothing to tell of, and a time somebody wrote is', () => {
  const now = (answer: unknown, then: unknown) => otherwise(new Map(), { error: false, answer: JSON.stringify(answer) }, { error: false, answer: JSON.stringify(then) });
  const [one, two] = ['2026-01-01T10:00:00.000Z', '2026-01-02T10:00:00.000Z'];
  const times = (at: string) => ({ updated_at: at, scheduled: { at }, comments: [{ at, replies: [] }], agents: [{ createdAt: at }] });
  expect(now(times(one), times(two))).toBeNull();
  expect(now({ items: [{ id: 'a', kind: 'rect', text: one }] }, { items: [{ id: 'a', kind: 'rect', text: two }] })).toBe('another answer');
  expect(now({ updated_at: one, markdown: `Due ${one}` }, { updated_at: two, markdown: `Due ${two}` })).toBe('another answer');
});

test('a call that could not be passed on is written down, as one that no tool did', async () => {
  // A port that was just given back: nothing listens there.
  const gone = Bun.serve({ port: 0, fetch: () => new Response() });
  const at = `http://localhost:${gone.port}`;
  await gone.stop(true);
  const kept: Kept[] = [];
  const proxy = recorder(0, at, (entry) => { kept.push(entry); });
  try {
    const response = await fetch(`http://localhost:${proxy.port}/mcp`, { method: 'POST', body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'write', arguments: {} } }) });
    expect(response.status).toBe(502);
    expect(kept).toEqual([{ n: 1, outside: expect.stringContaining('write was not answered') }]);
  } finally {
    await proxy.stop(true);
  }
});

test('a folder that holds a run is not served into again', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'ink-bench-'));
  try {
    writeFileSync(join(dir, 'run.json'), '{}');
    writeFileSync(join(dir, 'calls.jsonl'), 'kept\n');
    const free = Bun.serve({ port: 0, fetch: () => new Response() });
    const { port } = free;
    await free.stop(true);
    const served = Bun.spawn([process.execPath, 'bench/board/bench.ts', 'serve', '--port', String(port), '--out', dir], { cwd: join(import.meta.dir, '..'), stdout: 'ignore', stderr: 'pipe', timeout: 30_000 });
    expect(await new Response(served.stderr).text()).toContain('holds a run already');
    expect(await served.exited).not.toBe(0);
    expect(readFileSync(join(dir, 'calls.jsonl'), 'utf8')).toBe('kept\n');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}, 40_000);

test('a version that happens to be all numbers is still what the server names now', async () => {
  const read = (version: string) => said(1, 'read', { post: OLD.post }, { version });
  const written = said(2, 'write', { post: OLD.post, version: '0123456789' }, { changed: true });
  const asked: Record<string, unknown>[] = [];
  await again([read('0123456789'), written], new Map(), async (_name, input) => [read('9876543210-12345678'), written][asked.push(input) - 1]!);
  expect(asked[1]!.version).toBe('9876543210-12345678');
});

test('a name the agent made up is left as it is, though it looks like one of the server’s', async () => {
  const [mine, other] = ['aaaaaaaa-1111-4111-8111-111111111111', 'bbbbbbbb-2222-4222-8222-222222222222'];
  const items = (id: string) => ({ board: 1, items: [{ id, kind: 'rect' }] });
  const calls = [
    said(1, 'write', { board: items(mine) }, { changed: true }),
    said(2, 'read', { widget: 'a' }, items(mine)),
    said(3, 'write', { board: items(mine) }, { changed: true }),
  ];
  const now = [calls[0]!, said(2, 'read', {}, items(other)), calls[2]!];
  const asked: Record<string, unknown>[] = [];
  const made = await again(calls, new Map(), async (_name, input) => now[asked.push(input) - 1]!);
  expect(made.differed.map((one) => one.n)).toEqual([2]);
  expect(asked[2]).toEqual(calls[2]!.input);
  // Also where it said the name in the first round, and the answer is of the second.
  const [known, names] = [new Map<string, string>(), noNames()];
  asked.length = 0;
  const ask = async (_name: string, input: Record<string, unknown>) => now[asked.push(input) - 1]!;
  await again(calls.slice(0, 1), known, ask, names);
  expect((await again(calls.slice(1), known, ask, names)).differed.map((one) => one.n)).toEqual([2]);
  expect(asked[2]).toEqual(calls[2]!.input);
});

test('an attachment is of the task that used its address, whatever its title looks like', () => {
  const chain = [
    said(1, 'attach', { code: 'a', title: 'deadbeef' }, { address: addressOf(OLD), markdown: `:::widget {src="${addressOf(OLD)}" title="deadbeef"}\n:::` }),
    said(2, 'write', { post: NEW.post, markdown: 'deadbeef' }, { changed: true }),
    said(3, 'write', { post: OLD.post, markdown: addressOf(OLD) }, { changed: true }),
  ];
  expect(byTask(chain, { a: OLD.post, b: NEW.post }, {}).map((one: Kept) => ('task' in one ? one.task : null))).toEqual(['a', 'b', 'a']);
});
