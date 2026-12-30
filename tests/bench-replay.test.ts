import { expect, test } from 'bun:test';

import { again, byTask, learn, type Kept, type Said } from '../bench/board/replay.ts';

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
