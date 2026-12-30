import { expect, test } from 'bun:test';

import { SHAPES, shapesAbout, SHAPES_CSS } from '../src/kinds/shapes.ts';
import { partHtml } from './drawn.ts';
import { GROUPS, INSET, SIZES } from '../src/board.ts';

const KINDS = Object.keys(SHAPES) as (keyof typeof SHAPES)[];
const words = (html: string) => /<p>(.*)<\/p>/su.exec(html)?.[1];

test('every shape there is has its drawing, and agents are told of it with its size', () => {
  expect<string[]>(KINDS.toSorted()).toEqual([...GROUPS.shapes.filter((kind) => kind !== 'frame' && kind !== 'path'), 'note'].toSorted());
  for (const kind of KINDS) expect(shapesAbout(true)).toContain(`${kind} ${SIZES[kind].join('x')}`);
  expect(shapesAbout(true)).toContain('path 120x80');
});

test('a shape shows all of its words, line by line, and none of them as HTML', () => {
  for (const kind of KINDS) {
    const html = partHtml({ kind, text: '<img src=x onerror=alert(1)> & "q"\n\n用户登录' });
    expect(words(html)).toBe('&lt;img src=x onerror=alert(1)&gt; &amp; &quot;q&quot;<br><br>用户登录');
    expect(html).not.toMatch(/<img|<script|<a[\s>]|href=|src="/iu);
    // With nothing said there is the shape and no word of our own.
    expect(words(partHtml({ kind }))).toBeUndefined();
  }
});

test('what is drawn is for the eye alone, and every rule stays on the board', () => {
  for (const kind of KINDS) for (const [drawn] of partHtml({ kind }).matchAll(/<svg[^>]*>/gu)) expect(drawn).toContain('aria-hidden="true"');
  for (const rule of SHAPES_CSS.join('').split('}').filter(Boolean)) expect(rule.startsWith('.inkboard ')).toBe(true);
});

test('the sides of the one that leans are where its lines take hold', () => {
  // The middle of a slanted side lies half as far in as the side leans.
  expect(SHAPES_CSS.join('\n')).toContain(`.ink-parallelogram{--end:${INSET.parallelogram! * 2}px;`);
});
