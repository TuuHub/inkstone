// What Word and Google Docs put on the clipboard, read into blocks.

import { afterAll, beforeAll, expect, test } from 'bun:test';
import { getSchema } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { JSDOM } from 'jsdom';

import { bareNodes } from '#core/shared/text/nodes.ts';

const window = new JSDOM('').window;
const globals = ['DOMParser', 'Node', 'NodeFilter', 'Element', 'document'] as const;
const before = new Map(globals.map((name) => [name, (globalThis as Record<string, unknown>)[name]]));
beforeAll(() => { for (const name of globals) (globalThis as Record<string, unknown>)[name] = window[name as keyof typeof window]; });
afterAll(() => { for (const [name, value] of before) (globalThis as Record<string, unknown>)[name] = value; });

const { readHtml } = await import('../src/client/outside/text.ts');
const { picturesOfRtf, takePasted } = await import('../src/client/outside/office.ts');
const schema = getSchema(bareNodes([]));

/** Lists as `*` and `3.`, a step in for each level. */
const lines = (node: ProseMirrorNode, depth = 0): string[] => node.children.flatMap((child, index) => {
  if (child.type.name === 'bulletList' || child.type.name === 'orderedList') return lines(child, depth);
  if (child.type.name !== 'listItem') return [`${child.type.name} ${child.textContent}`];
  const sign = node.type.name === 'bulletList' ? '*' : `${Number(node.attrs.start) + index}.`;
  return [`${'  '.repeat(depth)}${sign} ${child.child(0).textContent}`, ...child.children.slice(1).flatMap((inner) => lines(inner, depth + 1))];
});
const read = (html: string) => lines(readHtml(html, schema, {}).node);

const word = (level: number, sign: string, words: string, list = 0, tag = 'p') =>
  `<${tag} class=MsoListParagraph style='text-indent:-18.0pt;mso-list:l${list} level${level} lfo1'><![if !supportLists]><span style='mso-list:Ignore'>${sign}<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp; </span></span><![endif]>${words}<o:p></o:p></${tag}>\n`;

test('lists of Word are lists, one in the other', () => {
  expect(read(`<p class=MsoNormal>Buy:</p>${word(1, '·', 'Apples')}${word(2, 'o', 'Green')}${word(3, '§', 'Small')}${word(1, '·', '<b>Pears</b>')}<p class=MsoNormal><o:p>&nbsp;</o:p></p><p class=MsoNormal>Done</p>`))
    .toEqual(['paragraph Buy:', '* Apples', '  * Green', '    * Small', '* Pears', 'paragraph Done']);
  expect(read(`${word(1, '3.', 'Third')}${word(2, 'a)', 'Aside')}${word(2, 'b)', 'Another')}${word(1, '4.', 'Fourth')}${word(1, '·', 'A sign')}`))
    .toEqual(['3. Third', '  1. Aside', '  2. Another', '4. Fourth', '* A sign']);
  // One that begins further in, and words between two lists.
  expect(read(`${word(2, '一、', '里面')}${word(1, '1、', '外面')}<p class=MsoNormal>Between</p>${word(1, '2、', '后面')}`)).toEqual(['1. 里面', '2. 外面', 'paragraph Between', '2. 后面']);
  expect(read(word(1, '1.2', 'Weather', 0, 'h2'))).toEqual(['heading 1.2 Weather']);
});

test('Word on the web gives a list for every line', () => {
  const line = (level: number, words: string, tag = 'ul', at = 1) => `<div class="ListContainerWrapper SCXW1"><${tag}><li data-aria-level="${level}" data-aria-posinset="${at}"><p class="Paragraph"><span class="TextRun">${words}</span><span class="EOP">&nbsp;</span></p></li></${tag}></div>`;
  expect(read(line(1, 'Apples') + line(2, 'Green') + line(1, 'Pears') + line(1, 'First', 'ol') + line(1, 'Second', 'ol', 2)).map((one) => one.trimEnd())).toEqual(['* Apples', '  * Green', '* Pears', '1. First', '2. Second']);
});

test('notes of Word have no line left above them, and Google Docs no empty ones', () => {
  expect(read(`<p class=MsoNormal>x<a style='mso-footnote-id:ftn1' href="#_ftn1" name="_ftnref1">[1]</a></p><div style='mso-element:footnote-list'><br clear=all><hr size=1><div style='mso-element:footnote' id=ftn1><p class=MsoFootnoteText><a href="#_ftnref1" name="_ftn1">[1]</a> One</p></div></div>`)).toEqual(['paragraph x[^1]', 'paragraph [^1]: One']);
  expect(read('<b style="font-weight:normal" id="docs-internal-guid-1"><p>One</p><br><ul><li><p>Two</p></li></ul></b><br class="Apple-interchange-newline">')).toEqual(['paragraph One', '* Two']);
});

test('what is set in a typewriter\'s letters is code', () => {
  const marked = (html: string) => { const said: string[] = []; readHtml(html, schema, {}).node.descendants((node) => { if (node.marks.some(({ type }) => type.name === 'code')) said.push(node.text!); }); return said; };
  const docs = (font: string) => `<b style="font-weight:normal" id="docs-internal-guid-1"><p><span style="font-family:Arial">Run </span><span style="font-size:11pt;font-family:${font}">bun dev</span></p></b>`;
  for (const font of ["'Courier New',monospace", "'Roboto Mono',monospace", 'Consolas']) expect(marked(docs(font))).toEqual(['bun dev']);
  expect(marked(docs('Georgia'))).toEqual([]);
  expect(marked(`<p class=MsoNormal>Run <span lang=EN style='font-family:"Courier New"'>bun dev</span></p>${word(1, 'o', 'No code')}`)).toEqual(['bun dev']);
});

test('pictures come from beside the words, or not at all', async () => {
  const hex = 'ffd8ffe000104a464946'.repeat(2);
  const pict = (kind: string, data: string) => String.raw`{\*\shppict{\pict{\*\picprop{\sp{\sn a}{\sv 75}}}\picw10\pich10` + `\\${kind}\\bliptag12{\\*\\blipuid 0123456789abcdef0123456789abcdef}${data.slice(0, 12)}\n${data.slice(12)}}}` + String.raw`{\nonshppict{\pict\wmetafile8 0100}}`;
  const [jpeg, none] = picturesOfRtf(String.raw`{\rtf1 Words ${pict('jpegblip', hex)} and ${pict('emfblip', '0100090000030000')}}`);
  expect([jpeg!.type, new Uint8Array(await jpeg!.arrayBuffer()).toHex(), none]).toEqual(['image/jpeg', hex, null]);

  const paste = (html: string, rtf = '') => {
    const page = new DOMParser().parseFromString(html, 'text/html');
    const taken: string[] = [];
    takePasted(page.body, rtf, (picture) => { taken.push(picture.type); return `local:${taken.length}`; });
    return [[...page.querySelectorAll('img')].map((image) => image.getAttribute('src')), taken];
  };
  const there = '<img src="file:///C:/a.jpg">';
  expect(paste(`${there}<img src="https://a.b/c.png">`, `{${pict('jpegblip', hex)}}`)).toEqual([['local:1', 'https://a.b/c.png'], ['image/jpeg']]);
  // Two there and one beside them: which is it?
  expect(paste(there + there, `{${pict('jpegblip', hex)}}`)).toEqual([[], []]);
  expect(paste('<img src="data:image/png;base64,iVBORw0KGgo=">')).toEqual([['local:1'], ['image/png']]);
  // The real one of this is elsewhere.
  expect(paste('<img src="data:image/gif;base64,R0lGOD" data-src="https://a.b/d.png">')[1]).toEqual([]);
});

test('much of it is no slower than it is long', () => {
  const began = performance.now();
  expect(picturesOfRtf(`{\\shppict${'\\'.repeat(200_000)}\\pngblip ${'89504e47'.repeat(200_000)}}`)).toHaveLength(1);
  expect(read(Array.from({ length: 300 }, (_, at) => word(1 + at % 3, '·', `Line ${at}`)).join(''))).toHaveLength(300);
  expect(performance.now() - began).toBeLessThan(4000);
});
