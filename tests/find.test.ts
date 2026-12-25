import { expect, test } from 'bun:test';
import { getSchema } from '@tiptap/core';
import { EditorState, TextSelection, type Transaction } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';

import { Find, foundIn, goBy, lookFor, placesOf, replaceAll, replaceOne, selectedWords } from '../src/client/editor/find.ts';
import { bareNodes } from '#core/shared/text/nodes.ts';

const schema = getSchema(bareNodes([]));
const bold = [{ type: 'bold' }];
const text = (words: string, marks?: object[]) => ({ type: 'text', text: words, ...(marks ? { marks } : {}) });
const line = (...content: object[]) => ({ type: 'paragraph', content });

/** As much of an editor as this needs. */
function open(...content: object[]) {
  const doc = schema.nodeFromJSON({ type: 'doc', content });
  const plugins = Find.config.addProseMirrorPlugins!.call({} as never);
  const view = {
    state: EditorState.create({ doc, plugins }),
    steps: 0,
    dispatch(tr: Transaction) { if (tr.docChanged) view.steps += 1; view.state = view.state.apply(tr); },
  };
  return view as typeof view & EditorView;
}
const said = (view: EditorView) => { const lines: string[] = []; view.state.doc.descendants((node) => { if (node.isTextblock) lines.push(node.textContent); }); return lines; };

test('words are found across bold and links, whatever their case', () => {
  const view = open(line(text('The Ra'), text('in', bold), text(' comes. rain, RAIN')), line(text('雨天，下雨')));
  expect(placesOf(view.state.doc, 'rain').map(({ from, to }) => view.state.doc.textBetween(from, to))).toEqual(['Rain', 'rain', 'RAIN']);
  expect(placesOf(view.state.doc, '雨')).toHaveLength(2);
  expect(placesOf(view.state.doc, '')).toEqual([]);
});

test('they are found in captions, tables, boxes and code, and not across two lines', () => {
  const view = open(
    { type: 'figure', attrs: { src: '/a.jpg' }, content: [text('rain')] },
    { type: 'callout', content: [text('rain')] },
    { type: 'codeBlock', content: [text('let rain = 1;\nrain')] },
    { type: 'table', content: [{ type: 'tableRow', content: [{ type: 'tableCell', content: [line(text('rain'))] }] }] },
    line(text('ra'), { type: 'hardBreak' }, text('in')), line(text('ra')), line(text('in')),
  );
  const places = placesOf(view.state.doc, 'rain');
  expect(places).toHaveLength(5);
  for (const { from, to } of places) expect(view.state.doc.textBetween(from, to)).toBe('rain');
});

test('a letter that grows in lower case moves nothing', () => {
  const view = open(line(text('İİ rain')));
  const [place] = placesOf(view.state.doc, 'RAIN');
  expect(view.state.doc.textBetween(place!.from, place!.to)).toBe('rain');
});

test('all are changed in one step, and look as they did', () => {
  const view = open(line(text('rain and '), text('rain', bold), text(' and ra'), text('in', bold)), line(text('rain')));
  lookFor(view, 'rain', 0);
  expect(replaceAll(view, 'a rainbow')).toBe(4);
  expect(view.steps).toBe(1);
  expect(said(view)).toEqual(['a rainbow and a rainbow and a rainbow', 'a rainbow']);
  const marks: string[] = [];
  view.state.doc.firstChild!.forEach((node) => { if (node.marks.length) marks.push(node.text!); });
  expect(marks).toEqual(['a rainbow']);
});

test('one is changed at a time, and what was put in is not found again', () => {
  const view = open(line(text('rain rain rain')));
  lookFor(view, 'rain', 0);
  replaceOne(view, 'rainrain');
  replaceOne(view, 'x');
  expect(said(view)).toEqual(['rainrain x rain']);
  replaceOne(view, '');
  expect(said(view)).toEqual(['rainrain x ']);
});

test('the one that is looked at stays when somebody writes above it', () => {
  const view = open(line(text('rain')), line(text('rain')), line(text('rain')));
  lookFor(view, 'rain', 0);
  goBy(view, 1);
  expect(foundIn(view.state).at).toBe(1);
  view.dispatch(view.state.tr.insertText('rain, ', 1));
  expect(foundIn(view.state)).toMatchObject({ at: 2 });
  goBy(view, 1);
  goBy(view, 1);
  expect(foundIn(view.state).at).toBe(0);
  goBy(view, -1);
  expect(foundIn(view.state).at).toBe(3);
});

test('what is selected is looked for as long as it is on one line', () => {
  const view = open(line(text('The rain')), line(text('comes')));
  const pick = (from: number, to: number) => view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, from, to)));
  pick(5, 9);
  expect(selectedWords(view.state)).toBe('rain');
  pick(5, 13);
  expect(selectedWords(view.state)).toBe('');
});

test('the other way of writing Chinese is found, and is left alone where both are there', () => {
  const view = open(line(text('後來，皇后')), line(text('后来')));
  lookFor(view, '后来', 0);
  expect(foundIn(view.state).places).toHaveLength(2);
  lookFor(view, '后', 0);
  expect(foundIn(view.state).places).toHaveLength(3);
  expect(replaceAll(view, '候')).toBe(2);
  expect(said(view)).toEqual(['後來，皇候', '候来']);
  lookFor(view, '后来', 0);
  expect(replaceAll(view, '然后')).toBe(1);
  expect(said(view)).toEqual(['然后，皇候', '候来']);
});
