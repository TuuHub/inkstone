// What an agent is told about a board it cannot see, and what it is refused.

import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { boardNotes, checkChange, checkedCode, standing } from '../src/place/notes.ts';
import { boardFrom } from '../src/board.ts';
import { Place } from '../../../tests/fakes.ts';

const board = (items: object[]) => boardFrom(JSON.stringify({ board: 1, items }));
const rect = (id: string, x: number, y: number, more: object = {}) => ({ id, kind: 'box', x, y, text: id, ...more });
const line = (id: string, from: string, to: string, more: object = {}) => ({ id, kind: 'line', from, to, ...more });
const notes = (items: object[]) => boardNotes(board(items));

test('two things on one another are said, and one put wholly on another is meant', () => {
  expect(notes([rect('甲', 0, 440), rect('乙', 40, 460)])).toEqual(['"乙" lies on "甲" and hides part of it: move one of them.']);
  expect(notes([rect('a', 0, 0, { w: 400, h: 200, text: '' }), { id: 't', kind: 'tag', x: 20, y: 20, text: 'On it' }])).toEqual([]);
  expect(notes([rect('a', 0, 0), rect('b', 0, 140), line('l', 'a', 'b', { text: 'next' })])).toEqual([]);
});

test('a thing that its words make taller than its box is found on what stands below', () => {
  const cards = ['待办', ...Array.from({ length: 10 }, (_, at) => `第 ${at} 张卡`)].join('\n');
  const [said, ...more] = notes([{ id: 'todo', kind: 'kanban', x: 0, y: 72, text: cards }, { id: 'tl', kind: 'timeline', x: 0, y: 400, text: '周一 | 选题' }]);
  expect(more).toEqual([]);
  expect(said).toMatch(/^"todo" grows to about \d{3} high for its words and runs into "tl": put "tl" at y \d{3} or lower\.$/u);
  // As long as it keeps to its box, nothing is said.
  expect(notes([{ id: 'todo', kind: 'kanban', x: 0, y: 72, text: '待办\n一张' }, { id: 'tl', kind: 'timeline', x: 0, y: 400, text: '周一 | 选题' }])).toEqual([]);
  expect(notes([{ id: 'f', kind: 'frame', x: 0, y: 0, w: 300, h: 120 }, rect('long', 20, 20, { text: '很长的话'.repeat(20) })])[0]).toContain('grows past the foot of its frame "f"');
});

test('lines that lie on each other, words with no room, rows with no number and a formula that does not parse are said', () => {
  expect(notes([rect('a', 0, 0), rect('b', 400, 0), line('one', 'a', 'b'), line('two', 'a', 'b')])[0]).toContain('Lines "one" and "two"');
  // Going there and back is set apart by the drawing.
  expect(notes([rect('a', 0, 0), rect('b', 400, 0), line('one', 'a', 'b'), line('two', 'b', 'a')])).toEqual([]);
  expect(notes([rect('a', 0, 0), rect('b', 190, 0), line('l', 'a', 'b', { text: '修改后再提交' })])[0]).toContain('The words of line "l" need about');
  expect(notes([{ id: 'c', kind: 'chart', x: 0, y: 0, text: 'Q3: 2.4万\nQ4 目标 30000' }])).toEqual(['"c": no number can be read in the row "Q4 目标 30000", which shows "—": write "label: number", or a number in each cell.']);
  expect(notes([{ id: 'f', kind: 'formula', x: 0, y: 0, text: '\\frac{a}{b' }])[0]).toContain('does not parse');
  expect(notes([rect('a', 0, 0), rect('b', 1400, 0)])[0]).toContain('The board is 1560 wide');
  expect(notes(Array.from({ length: 30 }, (_, at) => rect(`n${at}`, 0, 0))).at(-1)).toMatch(/^And \d+ more like these\.$/u);
});

// What agents drew in the benchmark, which the server took without a word while the page showed one thing on another.
test('a number that wraps, a list and a switch are as tall to the notes as they are drawn', () => {
  const stats = notes([
    { id: 'spent', kind: 'stat', x: 352, y: 124, w: 94, text: '3280 元\n本月支出' },
    { id: 'last', kind: 'list', x: 352, y: 224, w: 196, h: 128, text: '最近三笔\n午饭 32 元\n地铁 6 元\n超市 158.5 元' },
  ]);
  expect(stats).toEqual(['"spent" grows to about 118 high for its words and runs into "last": put "last" at y 266 or lower.']);
  const list = notes([
    { id: 'last', kind: 'list', x: 344, y: 292, w: 212, h: 132, text: '最近三笔\n午饭\u300032 元\n地铁\u30006 元\n超市\u3000158.5 元' },
    { id: 'add', kind: 'button', x: 344, y: 436, w: 212, h: 40, text: '＋ 记一笔' },
  ]);
  expect(list).toEqual(['"last" grows to about 164 high for its words and runs into "add": put "add" at y 480 or lower.']);
  const switched = notes([
    { id: 'warn', kind: 'switch', x: 692, y: 256, w: 196, h: 32, text: '超支提醒' },
    { id: 'export', kind: 'button', x: 692, y: 288, w: 94, text: '导出账单' },
  ]);
  expect(switched).toEqual(['"warn" grows to about 44 high for its words and runs into "export": put "export" at y 324 or lower.']);
});

// tests/browser/board-layout.browser.ts holds this to what is drawn.
test('words of one line printed over those of another are said, where the drawing has no other place for them', () => {
  const printed = expect.stringContaining('The words of lines "go" and "back" are printed over each other: let them leave by sides of their own ("fromSide", "toSide")');
  // Level with each other, a line each way, and a wall close above and below.
  const walled = (gap: number) => [
    rect('a', 0, 0, { w: 100, h: 40 }), rect('b', 100 + gap, 0, { w: 100, h: 40 }),
    rect('up', 40, -64, { w: 120 + gap, h: 60, text: '' }), rect('down', 40, 44, { w: 120 + gap, h: 60, text: '' }),
    line('go', 'a', 'b', { text: '收到' }), line('back', 'b', 'a', { text: '收到' }),
  ];
  expect(notes(walled(80))).toEqual([printed]);
  // With more of a way between, the words of one go along it, clear of the other's.
  expect(notes(walled(200))).toEqual([]);
  // Where there is room beside, the drawing moves them there, and there is nothing to say.
  expect(notes([
    rect('pay', 404, 660, { w: 132, h: 64, text: '支付服务' }),
    { id: 'db', kind: 'cylinder', x: 736, y: 608, w: 132, h: 92, text: 'MySQL' },
    rect('wx', 736, 736, { w: 132, h: 60, text: '微信支付' }),
    line('c3', 'pay', 'db', { fromSide: 'right', toSide: 'left', text: '✕ 连接池耗尽' }),
    line('c4', 'pay', 'wx', { fromSide: 'right', toSide: 'left', text: '调用' }),
  ])).toEqual([]);
  expect(notes([{ id: 'a', kind: 'tag', x: 0, y: 0, text: 'a' }, { id: 'b', kind: 'tag', x: 400, y: 0, text: 'b' }, line('go', 'a', 'b', { text: '发出' }), line('back', 'b', 'a', { text: '收到' })])).toEqual([]);
});

test('a picture of several code points is measured as one for its height too', () => {
  const high = (text: string) => standing({ id: 'c', kind: 'box', x: 0, y: 0, w: 160, h: 0, text }).h;
  // A family of seven code points is one picture on the page, and so is one with a tone of skin.
  expect(high('👨‍👩‍👧‍👦'.repeat(6))).toBe(high('😀'.repeat(6)));
  expect(high('👍🏽❤️'.repeat(3))).toBe(high('😀'.repeat(6)));
});

test('a field that nothing is made of is refused by its name', () => {
  expect(() => checkChange({ items: [{ id: 'a', txt: 'no' }] }, JSON.stringify({ board: 1, items: [rect('a', 0, 0)] }))).toThrow('Item "a" has no "txt". It has: id, kind, x, y, w, h, text, tone, fill, stroke,');
  expect(() => checkChange({ items: [{ id: 'l', x: 4 }] }, JSON.stringify({ board: 1, items: [rect('a', 0, 0), line('l', 'a', 'a')] }))).toThrow('Line "l" has no "x"');
  expect(() => checkedCode('{"board":1,"items":[{"id":"a","kind":"box","x":0,"y":0,"label":"no","colour":"red"}]}')).toThrow('Item "a" has no "label", "colour"');
  expect(() => checkedCode('{"board":1,"itms":[],"items":[]}')).toThrow('A board has no "itms"');
  expect(checkChange({ items: [{ id: 'nope', gone: true }] }, JSON.stringify({ board: 1, items: [] }))).toEqual(['There was no item "nope" to take away.']);
});

test('every field that is kept of a line is one an agent may give', () => {
  const ends = [rect('a', 0, 0), rect('b', 400, 0)];
  const all = line('l', 'a', 'b', { fromSide: 'right', toSide: 'left', text: 'back', tone: 'red', head: false, dashed: true });
  const kept = board([...ends, all]).items.at(-1)!;
  expect(Object.keys(kept).toSorted()).toEqual(Object.keys(all).toSorted());
  expect(checkChange({ items: [kept] }, JSON.stringify({ board: 1, items: ends }))).toEqual([]);
  expect(() => checkedCode(JSON.stringify({ board: 1, items: [...ends, all] }))).not.toThrow();
});

test('a board that does not say it is one is told so, and one that says it late is taken', () => {
  expect(() => checkedCode('{"items":[]}')).toThrow('"board":1 is missing');
  expect(checkedCode('```json\n{"items":[],"board":1}\n```')).toBe('{"board":1,"items":[]}');
  expect(checkedCode('Here it is:\n\n```json\n{"items":[],"board":1}\n```\n\nIt has nothing on it yet.')).toBe('{"board":1,"items":[]}');
  // Whatever else is in the answer, and however long.
  expect(checkedCode('```json\n{"board":1,"items":[]}\n```\n\nIts settings:\n\n```json\n{"theme":"dark","language":"en","width":1200}\n```')).toBe('{"board":1,"items":[]}');
  expect(checkedCode('export default () => <p/>')).toBe('export default () => <p/>');
});

// --- Over MCP ---------------------------------------------------------------------------------------

const at = new Place();
let key = '';
beforeAll(async () => {
  writeFileSync(join(at.folder, 'index.html'), '<title></title>');
  mkdirSync(join(at.folder, 'parts'), { recursive: true });
  writeFileSync(join(at.folder, 'parts/board.js'), '/* board */');
  await at.start();
  const answer = await fetch(`${at.origin}/api/agents`, { method: 'POST', headers: { origin: at.origin, cookie: at.cookie }, body: JSON.stringify({ name: 'Draws', may: 'write' }) });
  ({ key } = await answer.json() as { key: string });
});
afterAll(() => at.stop());
const tool = async (name: string, args: object) => {
  const answer = await fetch(`${at.origin}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }) });
  const { result: { content: [{ text }], isError } } = await answer.json() as { result: { content: [{ text: string }]; isError?: boolean } };
  return (isError ? { error: text } : JSON.parse(text)) as Record<string, any>;
};

test('whoever attaches or writes a board is told what will look wrong on it', async () => {
  const code = JSON.stringify({ board: 1, items: [rect('甲', 0, 440), rect('乙', 40, 460)] });
  const made = await tool('attach', { code, title: 'Plan' });
  expect(made.notes).toEqual(['"乙" lies on "甲" and hides part of it: move one of them.']);
  const { id } = await tool('write', { title: 'Noted', markdown: made.markdown });
  const moved = await tool('write', { post: id, why: 'Apart', board: { items: [{ id: '乙', x: 400 }] } });
  expect([moved.changed, moved.notes]).toEqual([true, undefined]);
  const back = await tool('write', { post: id, why: 'Back', board: { items: [{ id: '乙', x: 40 }, { id: 'ghost', gone: true }] } });
  expect(back.notes).toEqual(['There was no item "ghost" to take away.', '"乙" lies on "甲" and hides part of it: move one of them.']);
  expect((await tool('write', { post: id, why: 'Typo', board: { items: [{ id: '乙', txt: 'no' }] } })).error).toContain('has no "txt"');
  // A wrong id is no reason to begin a new post.
  const lost = (await tool('write', { post: id, why: 'Lost', board: { id: 'nope', items: [{ id: '乙', x: 1 }] } })).error;
  expect(lost).toContain('There is no board "nope" here. The boards here: ');
  expect(lost).not.toContain('new one');
});

test('an agent finds boards among the tools, and how one is drawn', async () => {
  const answer = await fetch(`${at.origin}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }) });
  const { result: { tools } } = await answer.json() as { result: { tools: { name: string; description: string; inputSchema: { properties: Record<string, { description?: string }> } }[] } };
  const attach = tools.find(({ name }) => name === 'attach')!;
  expect(attach.description).toContain('whiteboard');
  expect(attach.inputSchema.properties.code!.description).toContain('{"board":1,"items":[{id,kind,x,y,text}]}');
});
