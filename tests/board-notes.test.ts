// What an agent is told about a board it cannot see, and what it is refused.

import { afterAll, beforeAll, expect, test } from 'bun:test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

import { boardNotes, checkChange, checkedCode } from '#core/server/board-notes.ts';
import { boardFrom } from '#widgets/board.ts';
import { Place } from './fakes.ts';

const board = (items: object[]) => boardFrom(JSON.stringify({ board: 1, items }));
const rect = (id: string, x: number, y: number, more: object = {}) => ({ id, kind: 'rect', x, y, text: id, ...more });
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
  expect(notes([{ id: 'c', kind: 'bars', x: 0, y: 0, text: 'Q3: 2.4万\nQ4 目标 30000' }])).toEqual(['"c": no number can be read in the row "Q4 目标 30000", which shows "—": write "label: number".']);
  expect(notes([{ id: 'f', kind: 'formula', x: 0, y: 0, text: '\\frac{a}{b' }])[0]).toContain('does not parse');
  expect(notes([rect('a', 0, 0), rect('b', 1400, 0)])[0]).toContain('The board is 1560 wide');
  expect(notes(Array.from({ length: 30 }, (_, at) => rect(`n${at}`, 0, 0))).at(-1)).toMatch(/^And \d+ more like these\.$/u);
});

test('a field that nothing is made of is refused by its name', () => {
  expect(() => checkChange({ items: [{ id: 'a', txt: 'no' }] }, JSON.stringify({ board: 1, items: [rect('a', 0, 0)] }))).toThrow('Item "a" has no "txt". It has: id, kind, x, y, w, h, text, tone, gone.');
  expect(() => checkChange({ items: [{ id: 'l', x: 4 }] }, JSON.stringify({ board: 1, items: [rect('a', 0, 0), line('l', 'a', 'a')] }))).toThrow('Line "l" has no "x"');
  expect(() => checkedCode('{"board":1,"items":[{"id":"a","kind":"rect","x":0,"y":0,"label":"no","color":"red"}]}')).toThrow('Item "a" has no "label", "color"');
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
