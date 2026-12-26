import { afterAll, beforeEach, expect, test } from 'bun:test';

import { behindOf, marksOf, translate } from '../src/index.ts';

let says: string[] = [];
let heard: { role: string; content: string }[][] = [];
const service = Bun.serve({ port: 0, fetch: async (request) => {
  heard.push((await request.json() as { messages: typeof heard[number] }).messages);
  const content = says.shift();
  return content === undefined ? new Response(null, { status: 400 }) : Response.json({ choices: [{ message: { content } }] });
} });
beforeEach(() => { says = []; heard = []; });
afterAll(() => service.stop(true));

const model = { maker: 'custom', address: service.url.origin, model: 'm' } as const;
const order = { from: 'en', into: 'zh', title: 'Rain', text: 'One\n\nTwo' };
const answer = (title: string, text: string) => JSON.stringify({ title, text });

test('a post is translated, by the rules of the house', async () => {
  says = [answer(' 雨\n', '一\n\n二')];
  expect(await translate(model, { ...order, rules: 'Say 你, not 您' })).toEqual({ title: '雨', text: '一\n\n二' });
  expect(heard[0]![0]!.content).toContain('Say 你, not 您');
  expect(heard[0]![1]!.content).toContain('from en into zh');
});

test('what is wrong with an answer goes back once', async () => {
  const wrong = ({ text }: { text: string }) => (text.includes('\n\n') ? null : 'A block is missing');
  says = [answer('雨', '一'), answer('雨', '一\n\n二')];
  expect((await translate(model, { ...order, wrong }))?.text).toBe('一\n\n二');
  expect(heard[1]!.at(-1)!.content).toContain('A block is missing');
  says = ['I cannot do that.', '{"title":"雨","text":"一'];
  expect(await translate(model, order)).toBeNull();
  await expect(translate(model, order)).rejects.toThrow();
});

test('one that has fallen behind is told what changed', async () => {
  const marks = marksOf('Rain', ['One', 'Two', 'Three']);
  expect(behindOf(marks, 'Rain', ['One', 'Two', 'Three'])).toBeNull();
  expect(behindOf(undefined, 'Rain', ['One'])).toBeNull();
  expect(behindOf(marks, 'Rain', ['Two', 'One', 'Three'])).toEqual({ title: false, changed: [], gone: 0, moved: true });
  const now = ['One', 'Two and more'];
  const behind = behindOf(marks, 'Rainy', now)!;
  expect(behind).toEqual({ title: true, changed: [1], gone: 2, moved: false });
  says = [answer('多雨', '一\n\n二又')];
  await translate(model, { ...order, text: now.join('\n\n'), now: { title: '雨', text: '一\n\n二', changed: behind.changed.map((at) => now[at]!), gone: true } });
  expect(heard[0]![1]!.content).toContain('New or changed in the original:\n\nTwo and more');
});
