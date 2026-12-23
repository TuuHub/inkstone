// One text, two that write in it without hearing of each other, and what it
// reads like once they do.

import { expect, test } from 'bun:test';
import * as Y from 'yjs';

import { overruledBy, reconcile } from '../src/yjs.ts';
import { add, all, drop, joinUp, line, part, swap, turn, words, write, type Hand } from './hands.ts';
import { meeting } from './meetings.ts';

const at = (doc: Y.Doc, vector?: Uint8Array) => Y.encodeStateAsUpdate(doc, vector);
const from = (...updates: Uint8Array[]) => { const doc = new Y.Doc(); for (const update of updates) Y.applyUpdate(doc, update); return doc; };

function both(lines: string[], mine: Hand, theirs: Hand, stands: 'mine' | 'theirs' = 'mine') {
  const start = new Y.Doc();
  for (const said of lines) write(start, said);
  const [here, there] = [from(at(start)), from(at(start))];
  mine(here);
  theirs(there);
  // A browser forgets what a letter was that is taken out. The server has all that came to it.
  const [before, server] = [at(here), Y.mergeUpdates([at(start), at(there, Y.encodeStateVector(start))])];
  // As the browser does it: what the server has comes in first, and what it lacks goes out.
  Y.applyUpdate(here, server);
  const came = at(here, Y.encodeStateVector(there));
  const met = reconcile(before, server, came, stands);
  const after = from(server, came, ...(met.change ? [met.change] : []));
  // Whoever wrote it takes the change too, and has the same.
  if (met.change) Y.applyUpdate(here, met.change);
  expect(words(here)).toBe(words(after));
  return { text: words(after), beside: met.wished ? words(from(met.wished)) : null, left: met.left };
}
const clean = { beside: null, left: false };

test('what each did to another part of a line stands', () => {
  expect(both(['Boil the water. Cut the onions.'], swap('Boil', 'Heat'), swap('onions', 'leeks'))).toEqual({ text: 'Heat the water. Cut the leeks.', ...clean });
  expect(both(['先烧水，再切葱。'], swap('烧', '煮'), add('切', '好'))).toEqual({ text: '先煮水，再切好葱。', ...clean });
  // One after the other at the end of a line: two sentences.
  expect(both(['先烧水。'], add('。', '水要多。'), add('。', '锅要大。')).text).toMatch(/^先烧水。(水要多。锅要大。|锅要大。水要多。)$/u);
  expect(both(['One.', 'Two.'], add('One.', ' More.'), swap('Two', 'Three', 1))).toEqual({ text: 'One. More.|Three.', ...clean });
});

test('the same words written over by both: one stands whole, the other is beside it', () => {
  const lines = ['下班到家，先烧一锅水。水开之前，够把葱切好。'];
  const [mine, theirs] = [swap('先烧一锅水', '第一件事是烧水'), swap('先烧一锅水', '把最大的锅放上去')];
  expect(both(lines, mine, theirs)).toEqual({ text: '下班到家，第一件事是烧水。水开之前，够把葱切好。', beside: '下班到家，把最大的锅放上去。水开之前，够把葱切好。', left: false });
  expect(both(lines, mine, theirs, 'theirs')).toEqual({ text: '下班到家，把最大的锅放上去。水开之前，够把葱切好。', beside: '下班到家，第一件事是烧水。水开之前，够把葱切好。', left: false });
  expect(both(['I cook noodles.'], swap('noodles', 'rice'), swap('noodles', 'soup'))).toEqual({ text: 'I cook rice.', beside: 'I cook soup.', left: false });
  // Half a word is no word.
  expect(both(['I cook it.'], add('cook', 'ed'), add('cook', 'ing'))).toEqual({ text: 'I cooked it.', beside: 'I cooking it.', left: false });
  // The rest of what each did to that line is not touched by it.
  expect(both(['One two three four five.'], all(swap('two', '2'), swap('five', '5')), all(swap('two', 'zwei'), swap('four', 'vier')))).toEqual({ text: 'One 2 three vier 5.', beside: 'One zwei three vier 5.', left: false });
});

test('one changes a word in what the other wrote anew', () => {
  const [whole, word] = [swap('先烧一锅水', '第一件事是烧水'), swap('一', '两')];
  expect(both(['先烧一锅水。'], whole, word)).toEqual({ text: '第一件事是烧水。', beside: '先烧两锅水。', left: false });
  expect(both(['先烧一锅水。'], word, whole)).toEqual({ text: '先烧两锅水。', beside: '第一件事是烧水。', left: false });
  expect(both(['先烧一锅水。'], whole, word, 'theirs')).toEqual({ text: '先烧两锅水。', beside: '第一件事是烧水。', left: false });
});

test('the same slip mended by both is mended once', () => {
  expect(both(['I cook teh noodles.'], swap('teh', 'the'), swap('teh', 'the'))).toEqual({ text: 'I cook the noodles.', ...clean });
  expect(both(['先烧一锅水。'], add('烧', '开'), add('烧', '开'))).toEqual({ text: '先烧开一锅水。', ...clean });
});

test('taking out words the other one changed: they are still somewhere', () => {
  // Whoever changed them comes later, so they stand, and nothing is lost that could wait beside them.
  expect(both(['One. Two. Three.'], swap('Two', 'Zwei'), swap(' Two.', ''))).toEqual({ text: 'One. Zwei. Three.', ...clean });
  expect(both(['One. Two. Three.'], swap(' Two.', ''), swap('Two', 'Zwei'))).toEqual({ text: 'One. Three.', beside: 'One. Zwei. Three.', left: false });
});

test('a line parted while the other writes in it', () => {
  const lines = ['先烧一锅水。再把葱切好。'];
  for (const word of [swap('切', '剁'), add('把', '一把'), add('切好', '一点')]) {
    const parted = both(lines, part('再'), word).text;
    expect(both(lines, word, part('再'))).toEqual({ text: parted, ...clean });
    expect(parted).toStartWith('先烧一锅水。|再');
  }
  expect(both(lines, swap('切', '剁'), part('再'))).toEqual({ text: '先烧一锅水。|再把葱剁好。', ...clean });
  // At the end of it, which is the end of the second one now, and in the first.
  expect(both(lines, all(add('切好。', '放一边。'), swap('一锅', '半锅')), part('再'))).toEqual({ text: '先烧半锅水。|再把葱切好。放一边。', ...clean });
});

test('a line made into something else while the other writes in it', () => {
  const lines = ['开头', '先烧一锅水', '最后'];
  expect(both(lines, turn('heading', 1), swap('一锅', '半锅', 1))).toEqual({ text: '开头|先烧半锅水|最后', ...clean });
  expect(both(lines, swap('一锅', '半锅', 1), turn('heading', 1))).toEqual({ text: '开头|先烧半锅水|最后', ...clean });
  expect(both(lines, add('水', '，要多', 1), turn('heading', 1))).toEqual({ text: '开头|先烧一锅水，要多|最后', ...clean });
  expect(both(lines, add('', '记得', 1), turn('heading', 1))).toEqual({ text: '开头|记得先烧一锅水|最后', ...clean });
  // Two letters are enough when they are all there is.
  expect(both(lines, add('开头', '第一段'), turn('heading'))).toEqual({ text: '开头第一段|先烧一锅水|最后', ...clean });
});

test('two lines joined while the other writes in the second', () => {
  const lines = ['先烧一锅水。', '再把葱切好。'];
  expect(both(lines, swap('切', '剁', 1), joinUp(1))).toEqual({ text: '先烧一锅水。再把葱剁好。', ...clean });
  expect(both(lines, joinUp(1), all(swap('切', '剁', 1), add('。', '放一边。', 1)))).toEqual({ text: '先烧一锅水。再把葱剁好。放一边。', ...clean });
});

test('a letter taken out of a line that is parted or turned meanwhile stays out', () => {
  expect(both(['先烧一大锅水。', '别的'], swap('大', ''), turn('heading'))).toEqual({ text: '先烧一锅水。|别的', ...clean });
  expect(both(['Cook the best noodles. Eat them all.'], part('Eat'), swap('them ', 'it '))).toEqual({ text: 'Cook the best noodles. |Eat it all.', ...clean });
  expect(both(['先烧一锅水'], turn('heading'), swap('水', '汤'))).toEqual({ text: '先烧一锅汤', ...clean });
  // What whoever turned it wrote on is theirs, whatever was once typed there and taken back.
  const typo: Hand = all(add('水', '啊'), swap('啊', ''));
  expect(both(['先烧一锅水'], all(typo, swap('先', '先去')), all(typo, turn('heading'), add('水', '吧')))).toEqual({ text: '先去烧一锅水吧', ...clean });
});

test('a new word that happens to be made of letters the other took out is still new', () => {
  expect(both(['It is in the pot.'], swap('It is in', 'Leave it in'), all(swap('It is in', 'Itn'), turn('heading')), 'theirs')).toEqual({ text: 'Itn the pot.', beside: 'Leave it in the pot.', left: false });
});

test('a line thrown out while the other writes in it is said to have no place', () => {
  expect(both(['One.', 'Two.'], drop(1), add('Two.', ' And a half.', 1))).toEqual({ text: 'One.', beside: null, left: true });
  expect(both(['One.', 'Two.'], add('Two.', ' And a half.', 1), drop(1))).toEqual({ text: 'One.', beside: null, left: true });
  expect(both(['One.', 'Two.'], drop(1), swap('One', '1'))).toEqual({ text: '1.', ...clean });
});

test('a line that one read and threw out, before word came of what the other had gone on with in it', () => {
  // The state from before is noted once, when the two first hear of each other. What is written until the server has it all is sent along.
  const start = new Y.Doc();
  write(start, 'One.');
  const [here, there] = [from(at(start)), from(at(start))];
  add('One.', ' Mine.')(here);
  write(there, 'Two.');
  const before = at(here);
  Y.applyUpdate(here, at(there));
  drop(1)(here);
  const came = at(here, Y.encodeStateVector(there));
  // Only what was read is taken out for good.
  expect(reconcile(before, at(there), came, 'mine')).toMatchObject({ left: false });
  add('Two.', ' And a half.', 1)(there);
  expect(reconcile(before, at(there), came, 'mine')).toMatchObject({ left: true });
  expect(reconcile(before, at(there), came, 'theirs')).toMatchObject({ left: true });
});

test('what the two take on top names nothing but what it takes out itself', () => {
  const start = new Y.Doc();
  for (const said of ['One two three.', 'Four.']) write(start, said);
  const [here, there] = [from(at(start)), from(at(start))];
  all(swap('two', '2'), drop(1))(here);
  all(swap('two', 'zwei'), add('Four.', ' Five.', 1))(there);
  const { change } = reconcile(at(here), at(there), at(here, Y.encodeStateVector(there)), 'mine');
  const after = from(at(there));
  // Or whoever wrote in the line that is gone would take it for something that had been read.
  expect(overruledBy(after, [at(here), change!], () => { Y.applyUpdate(after, Y.mergeUpdates([at(here), change!])); }).gone).toBe(true);
});

test('marks stay on the words they were on', () => {
  const bold: Hand = (doc) => line(doc, 0).format(7, 7, { bold: {} });
  const start: Hand = (doc) => { write(doc, 'I cook noodles.'); };
  const doc = new Y.Doc();
  start(doc);
  bold(doc);
  const [here, there] = [from(at(doc)), from(at(doc))];
  swap('noodles', 'rice')(here);
  add('nood', '-', 0)(there);
  const met = reconcile(at(here), at(there), at(here, Y.encodeStateVector(there)), 'theirs');
  const after = from(at(there), at(here), met.change!);
  const letters = (doc: Y.Doc) => (line(doc, 0).toDelta() as { insert: string; attributes?: object }[]).flatMap(({ insert, attributes }) => [...insert].map((letter) => [letter, Object.keys(attributes ?? {}).join()]));
  expect(letters(after)).toEqual(letters(there));
});

test('said twice, it is done once', () => {
  const start = new Y.Doc();
  write(start, '先烧一锅水。');
  const [here, there] = [from(at(start)), from(at(start))];
  swap('先烧一锅水', '第一件事是烧水')(here);
  swap('先烧一锅水', '把最大的锅放上去')(there);
  const [mine, server] = [at(here), at(there)];
  const first = reconcile(mine, server, mine, 'mine');
  const now = at(from(server, mine, first.change!));
  // The answer never came: it is sent again, by the same tab or by the one next to it.
  expect(reconcile(mine, now, mine, 'mine')).toEqual({ change: null, wished: null, left: false });
  Y.applyUpdate(here, server);
  expect(reconcile(at(here), now, at(here), 'mine')).toEqual({ change: null, wished: null, left: false });
});

test('the text may be under another name', () => {
  const start = new Y.Doc();
  const text = new Y.XmlText('Boil the water.');
  const paragraph = new Y.XmlElement('paragraph');
  paragraph.insert(0, [text]);
  start.getXmlFragment('prosemirror').push([paragraph]);
  const [here, there] = [from(at(start)), from(at(start))];
  const first = (doc: Y.Doc) => (doc.getXmlFragment('prosemirror').get(0) as Y.XmlElement).get(0) as Y.XmlText;
  first(here).applyDelta([{ delete: 4 }, { insert: 'Heat' }]);
  first(there).applyDelta([{ delete: 4 }, { insert: 'Cook' }]);
  const { change } = reconcile(at(here), at(there), at(here), 'theirs', { field: 'prosemirror' });
  expect(first(from(at(there), at(here), change!)).toString()).toBe('Cook the water.');
  expect(reconcile(at(here), at(there), at(here), 'theirs').change).toBeNull();
});

// More of them: `bun tests/meetings.ts <from> <to>`.
test('whatever two write apart, at random, is in the text or beside it, and in whole words', () => {
  for (let seed = 1; seed <= 2_000; seed += 1) expect(meeting(seed)).toBeNull();
}, 30_000);
