// What an agent hands over as an SVG it wrote.

import { expect, test } from 'bun:test';

import { drawingFrom } from '#core/server/drawing.ts';

const NS = 'xmlns="http://www.w3.org/2000/svg"';

test('a drawing is taken as it is, and given what a browser needs to show it', () => {
  const inner = '<defs><marker id="a"><path d="M0 0L8 4L0 8z"/></marker></defs><!-- R & D --><rect x="1" y=\'2\' width="9" height="9"/><text>A &lt; B &amp; C &#38; <![CDATA[<d> & e]]></text>';
  const whole = `<?xml version="1.0"?>\n<svg ${NS} viewBox="0 0 40 20">${inner}</svg>`;
  expect(drawingFrom(`\n${whole}\n`)).toEqual({ svg: whole });
  expect(drawingFrom(`<svg viewBox="0 0 40 20">${inner}</svg>`)).toEqual({ svg: `<svg ${NS} viewBox="0 0 40 20">${inner}</svg>` });
  expect(drawingFrom('<svg/>')).toEqual({ svg: `<svg ${NS}/>` });
});

test('what a browser could not show is refused, with what is wrong', () => {
  for (const [given, said] of [
    ['', 'from <svg to </svg>'],
    ['https://a.example/b.svg', 'outside <svg>'],
    ['graph TD; A-->B', 'outside <svg>'],
    ['<html><body/></html>', 'one <svg>'],
    ['<svg></svg><svg></svg>', 'one <svg>'],
    ['Here it is: <svg></svg>', 'outside <svg>'],
    ['<svg><g></svg>', '</svg> closes <g>'],
    ['<svg><rect></rect>', '<svg> is not closed'],
    ['<svg><text>R&D</text></svg>', '&amp;'],
    ['<svg><text>a&nbsp;b</text></svg>', '&amp;'],
    ['<svg><a href="?a=1&b=2"/></svg>', '&amp;'],
    ['<svg><text>1 < 2</text></svg>', '&lt;'],
    ['<svg><rect width=9 /></svg>', 'in quotes'],
    ['<svg><rect x="1" x="2"/></svg>', 'twice'],
  ] as const) expect([given, (drawingFrom(given) as { wrong?: string }).wrong]).toEqual([given, expect.stringContaining(said)]);
});
