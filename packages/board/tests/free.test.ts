import { expect, test } from 'bun:test';

import { gradientOf, isColour } from '../src/looks.ts';
import { partHtml } from './drawn.ts';
import { boardFrom, isFree, type Node } from '../src/board.ts';

const item = (more: object) => boardFrom(JSON.stringify({ board: 1, items: [{ id: 'a', kind: 'box', x: 0, y: 0, ...more }] })).items[0] as Node;

test('a colour is any CSS has, and nothing that asks for something or ends the style it stands in', () => {
  for (const fine of ['#fff', '#12345678', 'tomato', 'none', 'rgb(1 2 3 / 0.5)', 'rgba(1,2,3,.5)', 'hsl(200deg 50% 50%)', 'oklch(0.7 0.1 200)', 'var(--blue)', 'color-mix(in srgb, #fff 40%, transparent)', 'color-mix(in srgb, var(--blue) 40%, transparent)', 'color-mix(in srgb, rgb(1, 2, 3) 40%, transparent)']) expect([fine, isColour(fine)]).toEqual([fine, true]);
  for (const bad of ['url(https://a.b/c)', 'red;position:fixed', '#fff"', 'red}', 'image-set(x)', 'rgb(1 2 3', 'rgb(url(//a.b))', '<b>', '', 'expression(1)', 'var(--a;b)']) expect([bad, isColour(bad)]).toEqual([bad, false]);
  expect(gradientOf('linear-gradient(90deg, #fff, rgb(0, 0, 0) 80%)')).toEqual({ type: 'linear', angle: 90, stops: [{ colour: '#fff', at: 0 }, { colour: 'rgb(0, 0, 0)', at: 80 }] });
  for (const bad of ['linear-gradient(#fff)', 'linear-gradient(url(x), #fff)', 'conic-gradient(#fff, #000)', 'linear-gradient(#fff, #000); color: red']) expect([bad, gradientOf(bad)]).toEqual([bad, null]);
});

test('how a thing looks is kept, and what cannot be is refused by name', () => {
  const looks = { fill: '#fff', stroke: 'none', strokeWidth: 2, strokeDash: '6 4', radius: 8, opacity: 0.5, shadow: '0 4 16 rgb(0 0 0 / 0.2)', rotate: 30, color: 'red', fontSize: 20, fontWeight: 700, font: 'mono', align: 'right', wrap: false, group: 'g' };
  expect(item(looks)).toMatchObject(looks);
  for (const bad of [{ fill: 'url(x)' }, { opacity: 2 }, { rotate: '30' }, { shadow: '0 4 16 url(x)' }, { font: 'Comic Sans' }, { strokeDash: 'a' }, { kind: 'path' }, { kind: 'path', d: 'M0 0"/><script>' }, { kind: 'path', d: 'M0 0L1 1', view: [0, 1] }]) {
    expect(() => item(bad)).toThrow(Object.keys(bad).at(-1) === 'kind' ? '"d"' : `"${Object.keys(bad).at(-1)}"`);
  }
  // What `d` was drawn at is known also once it is sized.
  expect(item({ kind: 'path', d: 'M0 0L10 10', w: 10, h: 10 }).view).toEqual([10, 10]);
});

test('an outline is drawn with its colours, stretched to its box, and one of neither can still be seen', () => {
  const html = partHtml(item({ kind: 'path', d: 'M0 0L10 10', w: 40, h: 20, view: [10, 10], fill: 'linear-gradient(0deg, #f00, #00f)', stroke: '#111' }));
  expect(html).toContain('viewBox="0 0 10 10"');
  expect(html).toContain('<stop offset="0%" style="stop-color:#f00"/>');
  expect(html).toMatch(/fill:url\(#(ink-g\w+)\);stroke:#111/u);
  expect(partHtml(item({ kind: 'path', d: 'M0 0L10 10' }))).toContain('stroke:var(--ink)');
});

test('nothing that is said of how a thing looks becomes a tag, also where it was never looked at', () => {
  const bad = '"><img src=x onerror=alert(1)>';
  const said = { kind: 'path', d: bad, w: bad, h: bad, view: [bad, bad], fill: bad, stroke: bad, strokeWidth: bad, strokeDash: bad, shadow: `0 0 0 ${bad}`, color: bad, opacity: bad, tone: bad, radius: bad, rotate: bad } as unknown as Node;
  for (const kind of ['path', 'box', 'oval', 'text', 'card', 'table', 'chart', 'steps', 'callout', 'note', 'code', 'formula', 'class']) expect(partHtml({ ...said, kind, text: bad })).not.toContain('<img');
});

test('a box is a bare shape until it says something, which it then has room for', () => {
  for (const kind of ['box', 'oval']) {
    expect([isFree(item({ kind })), isFree(item({ kind, text: 'a' })), isFree(item({ kind, text: 'a', wrap: false })), isFree(item({ kind, text: 'a', group: 'g' }))]).toEqual([true, false, true, true]);
    expect(partHtml(item({ kind }))).not.toContain('<p>');
  }
});

test('a stop that says no place lies between those around it that do, as CSS has it', () => {
  const places = (said: string) => gradientOf(said)!.stops.map(({ at }) => at);
  expect(places('linear-gradient(90deg, red 60%, blue, green 80%)')).toEqual([60, 70, 80]);
  expect(places('linear-gradient(red, blue, tan 40%, pink, gold, red)')).toEqual([0, 20, 40, 60, 80, 100]);
});

test('one gradient in two tones is two gradients', () => {
  const id = (tone: string) => /<linearGradient id="([^"]+)"/u.exec(partHtml(item({ kind: 'path', d: 'M0 0L10 10', fill: 'linear-gradient(0deg, var(--hue), #fff)', tone })))![1];
  expect(id('red')).not.toBe(id('blue'));
});
