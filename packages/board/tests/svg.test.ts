// A picture in SVG that an agent gives a board becomes things of the board,
// where they stood, in the colours they had.

import { expect, test } from 'bun:test';

import { checkedCode } from '../src/place/notes.ts';
import { placedCode } from '../src/place/place.ts';
import { boardFrom, type Node } from '../src/board.ts';

function made(inside: string, more: object = {}, head = 'viewBox="0 0 400 300"') {
  const { code, notes } = placedCode(JSON.stringify({ board: 1, svg: `<svg xmlns="http://www.w3.org/2000/svg" ${head}>${inside}</svg>`, ...more }), null);
  return { items: boardFrom(checkedCode(code)).items as Node[], notes };
}
const box = ({ x, y, w, h }: Node) => [x, y, w, h];

test('shapes keep their place, their size and their colours, however they were moved there', () => {
  const { items, notes } = made(`<style>.a{fill:#0f0} #b{stroke:#00f;stroke-width:4}</style>
    <rect id="a" class="a" x="10" y="20" width="100" height="50" rx="8"/>
    <g transform="translate(100 100) scale(2)" fill="red" opacity=".5"><circle id="b" r="20"/></g>
    <rect id="turned" transform="rotate(90 50 50)" x="40" y="20" width="20" height="60"/>
    <polygon id="roof" points="0,0 40,0 20,-30" transform="translate(200 200)" fill="none" stroke="#111"/>`);
  const of = (id: string) => items.find((one) => one.id === id)!;
  expect([of('a').kind, ...box(of('a')), of('a').fill, of('a').radius]).toEqual(['box', 10, 20, 100, 50, '#0f0', 8]);
  // One that says no corner has none, though a box by itself is a little round.
  expect(of('turned').radius).toBe(0);
  // The edge lies on the outline in a picture, and within a box: it is as much larger.
  expect([of('b').kind, ...box(of('b')), of('b').fill, of('b').stroke, of('b').strokeWidth, of('b').opacity]).toEqual(['oval', 56, 56, 88, 88, 'red', '#00f', 8, 0.5]);
  expect([...box(of('turned')), of('turned').rotate]).toEqual([40, 20, 20, 60, 90]);
  expect([of('roof').kind, ...box(of('roof')), of('roof').fill]).toEqual(['path', 200, 170, 40, 30, 'none']);
  expect(notes).toEqual([]);
});

test('words are words, each line by itself, from the side they were written from', () => {
  const { items } = made('<text id="t" x="200" y="50" text-anchor="middle" font-size="20" font-weight="bold">Hello</text><text x="10" y="80">one<tspan x="10" dy="20" fill="#777">two</tspan></text>');
  const [hello, one, two] = items as [Node, Node, Node];
  expect(hello).toMatchObject({ kind: 'text', text: 'Hello', fontSize: 20, fontWeight: 700, align: 'center', wrap: false });
  expect(hello.x + hello.w / 2).toBeCloseTo(200, 0);
  expect([one.text, two.text, two.color, Math.round(two.y - one.y)]).toEqual(['one', 'two', '#777', 20]);
});

test('gradients, copies and arrowheads come along, groups are named, and what is left out is said', () => {
  const { items, notes } = made(`<defs><linearGradient id="g" x2="0" y2="1"><stop offset="0" stop-color="#f00"/><stop offset="100%" stop-color="#00f" stop-opacity=".5"/></linearGradient><g id="tree"><path d="M0 0L10 20H-10Z"/><rect y="20" width="2" height="5"/></g><marker id="m"><path d="M0 0L9 5L0 9"/></marker></defs>
    <rect width="400" height="300" fill="url(#g)" clip-path="url(#c)"/><g id="wood"><use href="#tree" x="50" y="50"/><use href="#tree" x="90" y="50"/></g><line x1="0" y1="10" x2="100" y2="10" stroke="#111" marker-end="url(#m)"/>`);
  expect(items[0]!.fill).toBe('linear-gradient(180deg, #f00 0%, color-mix(in srgb, #00f 50%, transparent) 100%)');
  expect(items.filter((one) => one.group === 'wood')).toHaveLength(4);
  expect(items.filter((one) => one.kind === 'path')).toHaveLength(4);
  expect(notes.join()).toContain('clip-path');
});

test('it goes under what is on the board, takes no name that is there, and nothing in it runs', () => {
  const was = JSON.stringify({ board: 1, items: [{ id: 'a', kind: 'card', x: 0, y: 0, w: 240, h: 94, text: 'A' }] });
  const { code } = placedCode(JSON.stringify({ board: 1, svg: '<svg viewBox="0 0 10 10"><script>alert(1)</script><rect id="a" width="10" height="10" fill="url(javascript:x)" onclick="x()"/></svg>' }), was);
  const [item] = (JSON.parse(code) as { items: Node[] }).items;
  expect(item!.id).not.toBe('a');
  expect(item!.y).toBeGreaterThan(94);
  expect(code).not.toMatch(/script|onclick|url\(/u);
  expect(() => made('')).toThrow('Nothing in this SVG');
  expect(() => placedCode(JSON.stringify({ board: 1, svg: 'a house' }), null)).toThrow('one <svg>');
});

test('a size that no browser takes is passed over, and the rest of the picture is taken', () => {
  const { items } = made('<text x="5" y="20" font-size="-1">one</text><rect width="10" height="10" fill="red"/>');
  expect(items.map(({ kind }) => kind)).toEqual(['text', 'box']);
});

/** Far longer than any of these takes, and far shorter than what they took when each was gone through again and again. */
const SOON = 2000;

test('a small picture holds nothing up, however it is put together', () => {
  // Each draws the one before twice.
  const twice = `<g id="a0"><rect width="1" height="1"/></g>${Array.from({ length: 19 }, (_, at) => `<g id="a${at + 1}"><use href="#a${at}"/><use href="#a${at}"/></g>`).join('')}`;
  const rect = '<rect width="10" height="10"/>';
  const heavy = {
    'copies of copies': twice,
    'copies of one that names itself': `<g id="a"><use href="#a"/><use href="#a"/></g>${rect}`,
    'a style without braces': `<style>${'a'.repeat(200_000)}</style>${rect}`,
    'comments that are never closed': `<style>${'/*'.repeat(200_000)}</style>${rect}`,
    'one rule for very many names': `<style>${'a,'.repeat(20_000)}a{${Array.from({ length: 5000 }, (_, at) => `p${at}:1`).join(';')}}</style>${rect}`,
    'a turn that is one long word': `<rect width="10" height="10" transform="${'a'.repeat(200_000)}"/>`,
    'turns that are never closed': `<rect width="10" height="10" transform="${'a('.repeat(100_000)}"/>`,
    'a paint that is never closed': `<rect width="10" height="10" fill="url(#a${' '.repeat(200_000)}"/>`,
    'a long inherited dash': `<g stroke="red" stroke-dasharray="${'1 '.repeat(100_000)}">${rect.repeat(2000)}</g>`,
    'many in a group of many': `<g>${rect}${rect}</g>`.repeat(5000),
  };
  for (const [name, inside] of Object.entries(heavy)) {
    const began = performance.now();
    try { made(inside); } catch (error) { expect(String(error)).toContain('Nothing in this SVG'); }
    expect([name, performance.now() - began < SOON]).toEqual([name, true]);
  }
  expect(made(`${rect}${twice}`).notes.join()).toContain('drawn over and over');
});

test('a path that cannot be read is passed over, and the rest of the picture is taken', () => {
  const { items, notes } = made('<path d="M0 0 L1e999 1"/><rect width="10" height="10"/>');
  expect(items.map(({ kind }) => kind)).toEqual(['box']);
  expect(notes.join()).toContain('a path that cannot be read');
});

test('a rule for an id is stronger than one for a class, and that than one for a tag, in whatever order', () => {
  for (const css of ['#r{fill:red}.c{fill:green}rect{fill:blue}', 'rect{fill:blue}.c{fill:green}#r{fill:red}']) {
    const { items } = made(`<style>${css}</style><rect id="r" class="c" width="10" height="10"/><rect id="s" class="c" width="10" height="10"/><rect id="t" width="10" height="10"/>`);
    expect(items.map(({ fill }) => fill)).toEqual(['red', 'green', 'blue']);
  }
});

test('a piece of words has the letters it says, and else those around it', () => {
  const { items } = made('<text font-size="10">small<tspan x="0" y="80" font-size="30" font-weight="bold" font-family="monospace">large</tspan><tspan x="0" y="120" font-size="2em">twice</tspan></text>');
  expect((items as (Node & { font?: string })[]).map(({ fontSize, fontWeight, font }) => [fontSize, fontWeight, font])).toEqual([[10, 400, undefined], [30, 700, 'mono'], [20, 400, undefined]]);
});

test('a picture whose window is of another shape than what it shows stands in it as a browser puts it', () => {
  const at = (more: string) => box(made('<rect width="100" height="100"/>', {}, `viewBox="0 0 100 100" ${more}`).items[0]!);
  expect(at('width="100" height="50"')).toEqual([25, 0, 50, 50]);
  expect(at('width="100" height="50" preserveAspectRatio="xMaxYMid meet"')).toEqual([50, 0, 50, 50]);
  expect(at('width="100" height="50" preserveAspectRatio="none"')).toEqual([0, 0, 100, 50]);
  expect(at('width="100%" height="50"')).toEqual([0, 0, 100, 100]);
  expect(at('width="100"')).toEqual([0, 0, 100, 100]);
});

test('a picture nested without end is refused in words', () => {
  for (const tag of ['<g>', '<a>', '<tspan>']) expect(() => made(`<rect width="1" height="1"/>${tag.repeat(10_000)}`)).toThrow('nested too deep');
  expect(made(`${'<g>'.repeat(30)}<rect width="1" height="1"/>${'</g>'.repeat(30)}`).items).toHaveLength(1);
});

test('letters said against those around them are as large as that comes to', () => {
  const { items } = made('<g font-size="10"><text x="0" y="40" font-size="2em">A</text><g font-size="300%"><text x="0" y="90">B</text></g></g><text x="0" y="200" font-size="2rem">C</text>');
  expect(items.map((one) => [one.text, one.fontSize])).toEqual([['A', 20], ['B', 30], ['C', 32]]);
});

test('a gradient is seen through as much as what it fills', () => {
  const { items } = made('<linearGradient id="g"><stop offset="0" stop-color="#f00"/><stop offset="1" stop-color="#00f" stop-opacity=".5"/></linearGradient><rect width="10" height="10" fill="url(#g)" fill-opacity=".5"/>');
  expect(items[0]!.fill).toBe('linear-gradient(90deg, color-mix(in srgb, #f00 50%, transparent) 0%, color-mix(in srgb, #00f 25%, transparent) 100%)');
});

test('what a picture paints nothing of is not seen on the board either', () => {
  const { items } = made('<text x="0" y="40" fill="none">hidden</text><text x="0" y="60" fill="transparent">too</text><text x="0" y="90" fill="none" stroke="#f00">edged</text><path d="M0 0L100 100" fill="none" stroke="none"/>');
  expect(items.map((one) => [one.text ?? one.kind, one.color ?? one.stroke])).toEqual([['edged', '#f00'], ['path', 'none']]);
});

test('words styled within a line are said to be drawn plainer', () => {
  const { items, notes } = made('<text x="0" y="40">A<tspan fill="red" font-size="30">B</tspan>C</text>');
  expect(items.map((one) => one.text)).toEqual(['ABC']);
  expect(notes.join()).toContain('words styled within a line');
});

test('a picture within the picture, and a symbol that is used, show what they hold in their own place and size', () => {
  const square = '<rect width="10" height="10" fill="red"/>';
  expect(made(`<svg x="100" y="50" width="40" height="40" viewBox="0 0 10 10">${square}</svg>`).items.map(box)).toEqual([[100, 50, 40, 40]]);
  // What is said in hundredths is of the window around it, and not of the whole.
  expect(made(`<svg width="20" height="20" viewBox="0 0 20 20"><svg width="100%" height="100%" viewBox="0 0 10 10">${square}</svg></svg><svg width="50%" height="50%" viewBox="0 0 10 10" preserveAspectRatio="none">${square}</svg>`).items.map(box)).toEqual([[0, 0, 20, 20], [0, 0, 200, 150]]);
  expect(made(`<svg x="100" y="50">${square}</svg>`).items.map(box)).toEqual([[100, 50, 10, 10]]);
  expect(made(`<symbol id="s" viewBox="0 0 10 10">${square}</symbol><use href="#s" x="100" y="50" width="40" height="40"/>`).items.map(box)).toEqual([[100, 50, 40, 40]]);
  expect(made(`<defs><g id="g">${square}</g></defs><use href="#g" x="100" y="50" width="40" height="40"/>`).items.map(box)).toEqual([[100, 50, 10, 10]]);
  expect(made('<defs><rect id="r" width="10" height="10"/></defs><use href="#r" x="100" y="50" width="40" height="40"/>').items.map(box)).toEqual([[100, 50, 10, 10]]);
});

test('a size of letters said at great length is paid for each time it is read', () => {
  const long = `${' '.repeat(300_000)}2em`;
  const { notes } = made(`<defs><g id="g" font-size="${long}"><rect width="1" height="1"/></g></defs>${'<use href="#g"/>'.repeat(3000)}`);
  expect(notes.join()).toContain('drawn over and over');
}, 5000);
