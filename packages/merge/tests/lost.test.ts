import { expect, test } from 'bun:test';
import * as Y from 'yjs';

import { changeIn, compact, lostIn, lostOnArrival, overruledBy, takenByBoth, takesAway, thrownOutOf } from '../src/yjs.ts';
import { line, words, write } from './hands.ts';

interface Side { doc: Y.Doc; before: Uint8Array; update: Uint8Array }
/** Two copies of one text, and what each did since. */
function apart(one: (doc: Y.Doc) => void, other: (doc: Y.Doc) => void) {
  const start = new Y.Doc();
  write(start, 'first');
  write(start, 'second');
  return [one, other].map((change) => {
    const doc = new Y.Doc();
    Y.applyUpdate(doc, Y.encodeStateAsUpdate(start));
    const before = Y.encodeStateVector(doc);
    change(doc);
    return { doc, before: Y.encodeStateAsUpdate(start), update: Y.encodeStateAsUpdate(doc, before) };
  }) as [Side, Side];
}
const more = (doc: Y.Doc) => line(doc, 0).insert(5, ' and more');
const drop = (doc: Y.Doc) => doc.getXmlFragment('default').delete(0, 1);
const bring = (doc: Y.Doc, update: Uint8Array) => overruledBy(doc, [update], () => Y.applyUpdate(doc, update));

test('two taking out some of the same letters, and each taking out their own', () => {
  const [whole, part] = apart((doc) => line(doc, 0).delete(1, 3), (doc) => line(doc, 0).delete(2, 1));
  expect(takenByBoth(whole.update, part.update)).toBe(true);
  expect(takenByBoth(part.update, whole.update)).toBe(true);
  const [one, next] = apart((doc) => line(doc, 0).delete(1, 2), (doc) => line(doc, 0).delete(3, 1));
  expect(takenByBoth(one.update, next.update)).toBe(false);
  expect(takenByBoth(next.update, one.update)).toBe(false);
});

test('a paragraph thrown out by one who did not see what was written in it is told of', () => {
  const [writer, dropper] = apart(more, drop);
  expect(takesAway(writer.update)).toBe(false);
  expect(takesAway(dropper.update)).toBe(true);
  expect(bring(writer.doc, dropper.update)).toEqual({ gone: true, own: true, unborn: false, late: [] });
  expect(bring(dropper.doc, writer.update)).toEqual({ gone: false, own: false, unborn: true, late: [] });
  expect(words(writer.doc)).toBe(words(dropper.doc));
});

test('nor is what came before the paragraph did, and was dead by the time it had', () => {
  const [writer, dropper] = apart((doc) => write(doc, 'third'), () => undefined);
  const parted = Y.encodeStateVector(writer.doc);
  line(writer.doc, 2).insert(5, ' and more');
  const more = Y.encodeStateAsUpdate(writer.doc, parted);
  const taker = new Y.Doc();
  for (const update of [writer.before, writer.update]) Y.applyUpdate(taker, update);
  taker.getXmlFragment('default').delete(2, 1);
  expect(bring(dropper.doc, more)).toEqual({ gone: false, own: false, unborn: false, late: [] });
  const rest = Y.encodeStateAsUpdate(taker, Y.encodeStateVector(dropper.doc));
  const { late, ...found } = bring(dropper.doc, rest);
  expect(found).toEqual({ gone: false, own: false, unborn: false });
  expect(lostIn([writer.before, ...late, rest]).map((state) => { const doc = new Y.Doc(); Y.applyUpdate(doc, state); return words(doc); })).toEqual(['first|second| and more']);
  // Taken back by whoever wrote it before it got anywhere.
  const other = new Y.Doc();
  Y.applyUpdate(other, writer.before);
  const again = Y.encodeStateVector(writer.doc);
  line(writer.doc, 2).delete(5, 9);
  for (const update of [more, Y.encodeStateAsUpdate(writer.doc, again)]) Y.applyUpdate(other, update);
  expect(bring(other, rest)).toEqual({ gone: false, own: false, unborn: false, late: [] });
});

test('one thrown out by somebody who had read it is not', () => {
  const [writer] = apart(more, () => undefined);
  const reader = new Y.Doc();
  Y.applyUpdate(reader, Y.encodeStateAsUpdate(writer.doc));
  const before = Y.encodeStateVector(reader);
  drop(reader);
  expect(bring(writer.doc, Y.encodeStateAsUpdate(reader, before))).toEqual({ gone: false, own: false, unborn: false, late: [] });
});

test('letters put into one paragraph from both sides are nobody\'s loss', () => {
  const [one, other] = apart(more, (doc) => line(doc, 0).insert(0, 'the '));
  expect(bring(one.doc, other.update)).toEqual({ gone: false, own: false, unborn: false, late: [] });
  expect(words(one.doc)).toBe('the first and more|second');
});

test('of changes that lie side by side, how the text stood before one took the other out is found again', () => {
  const [writer, dropper] = apart(more, drop);
  const whole = Y.encodeStateAsUpdate(writer.doc);
  const states = lostIn([dropper.update, whole]);
  expect(states.map((state) => { const doc = new Y.Doc(); Y.applyUpdate(doc, state); return words(doc); })).toEqual(['first and more|second']);
  const small = new Y.Doc();
  Y.applyUpdate(small, compact([whole, dropper.update]));
  expect(words(small)).toBe('second');
});

test('also when the words came in a change that took something away itself', () => {
  // Enter in the middle of a line: its second half goes into a new paragraph.
  const split = (doc: Y.Doc) => doc.transact(() => { line(doc, 0).delete(3, 2); line(doc, 0).insert(3, ' unseen'); });
  const [writer, dropper] = apart(split, drop);
  for (const order of [[writer.update, dropper.update], [dropper.update, writer.update]]) {
    const states = lostIn([writer.before, ...order]);
    expect(states.some((state) => { const doc = new Y.Doc(); Y.applyUpdate(doc, state); return words(doc).includes('unseen'); })).toBe(true);
  }
});

test('and when what they stood in was cleared away before they came', () => {
  const [writer, dropper] = apart(more, drop);
  // Folded, the text on the disk no longer knows what stood in the paragraph.
  const folded = compact([Y.encodeStateAsUpdate(dropper.doc)]);
  const states = lostIn([folded, writer.update]);
  expect(states.map((state) => { const doc = new Y.Doc(); Y.applyUpdate(doc, state); return words(doc); })).toEqual(['second| and more']);
  // What its own writer took back is nobody's loss.
  const before = Y.encodeStateVector(writer.doc);
  line(writer.doc, 0).delete(5, 9);
  expect(lostIn([folded, writer.update, Y.encodeStateAsUpdate(writer.doc, before)])).toEqual([]);
});

test('what was dead on arrival is found by the one it came to, whoever else says that it was thrown out', () => {
  const said = (states: Uint8Array[]) => states.map((state) => { const doc = new Y.Doc(); Y.applyUpdate(doc, state); return words(doc); });
  const [writer, dropper] = apart(more, drop);
  bring(dropper.doc, writer.update);
  // Nobody else knows that the paragraph is gone.
  expect(lostIn([writer.before, writer.update])).toEqual([]);
  expect(said(lostOnArrival(dropper.doc, [writer.update], [writer.before]))).toEqual(['first and more|second']);
  // Taken after the words came, the whole text names them among all that was thrown out.
  const whole = Y.encodeStateAsUpdate(dropper.doc);
  expect(lostIn([writer.before, writer.update, whole])).toEqual([]);
  expect(said(lostOnArrival(dropper.doc, [writer.update], [writer.before, whole]))).toEqual(['first and more|second']);
  // Without the paragraph the words are all there is left.
  expect(said(lostOnArrival(dropper.doc, [writer.update], [whole]))).toEqual(['second| and more']);
  // What its own writer took back is nobody's loss.
  const before = Y.encodeStateVector(writer.doc);
  line(writer.doc, 0).delete(5, 9);
  expect(lostOnArrival(dropper.doc, [writer.update, Y.encodeStateAsUpdate(writer.doc, before)], [writer.before])).toEqual([]);
});

test('and when what they stand on is not among what was put by', () => {
  const [writer, dropper] = apart((doc) => line(doc, 0).insert(5, ' and more'), drop);
  bring(dropper.doc, writer.update);
  const before = Y.encodeStateVector(writer.doc);
  line(writer.doc, 0).insert(9, ' the last');
  const last = Y.encodeStateAsUpdate(writer.doc, before);
  expect(bring(dropper.doc, last).unborn).toBe(true);
  // The change before that one is still on its way to the disk.
  expect(lostIn([writer.before, last])).toEqual([]);
  const states = lostOnArrival(dropper.doc, [last], [writer.before]);
  expect(states.map((state) => { const doc = new Y.Doc(); Y.applyUpdate(doc, state); return words(doc); })).toEqual(['second| the last']);
});

test('a change says what it took out itself, and nothing of what was gone before', () => {
  const [writer, dropper] = apart((doc) => line(doc, 0).insert(5, ' and more'), drop);
  bring(dropper.doc, writer.update);
  const before = Y.encodeStateVector(dropper.doc);
  const change = changeIn(dropper.doc, () => { write(dropper.doc, 'third'); line(dropper.doc, 1).delete(0, 2); })!;
  expect(changeIn(dropper.doc, () => undefined)).toBeNull();
  const { doc } = writer;
  expect(overruledBy(doc, [dropper.update, change], () => { for (const update of [dropper.update, change]) Y.applyUpdate(doc, update); }).own).toBe(true);
  expect(words(doc)).toBe('second|ird');
  // The other way, it looks as if the one who wrote these words had been read.
  const [again] = apart((there) => line(there, 0).insert(5, ' and more'), drop);
  Y.applyUpdate(again.doc, writer.update);
  expect(overruledBy(again.doc, [Y.encodeStateAsUpdate(dropper.doc, before)], () => Y.applyUpdate(again.doc, Y.encodeStateAsUpdate(dropper.doc, before))).own).toBe(false);
});

test('what a side still has of what was thrown out here is told of, and what went along with something else is not', () => {
  /** What a side says that has put these by one after another, without looking at what they come to. */
  const answers = (doc: Y.Doc, ...updates: Uint8Array[]) => thrownOutOf(doc, Y.diffUpdate(Y.mergeUpdates(updates), Y.encodeStateVector(doc)));
  const [one, other] = apart(drop, more);
  expect(answers(one.doc, one.before)).toBe(true);
  expect(answers(one.doc, one.before, one.update)).toBe(false);
  expect(answers(other.doc, one.before)).toBe(false);
  // Nobody said of these letters that they are gone. What they were written into is.
  bring(one.doc, other.update);
  expect(answers(one.doc, one.before, one.update, other.update)).toBe(false);
  expect(answers(one.doc, one.before, other.update)).toBe(true);
  // Part of a line only, before and after another part that both know of.
  const text = line(other.doc, 1);
  const first = changeIn(other.doc, () => text.delete(2, 1))!;
  const second = changeIn(other.doc, () => text.delete(0, 1))!;
  const third = changeIn(other.doc, () => text.delete(2, 1))!;
  expect(answers(other.doc, other.before, other.update, first, second, third)).toBe(false);
  for (const some of [[first, second], [first, third], [second, third]]) expect(answers(other.doc, other.before, other.update, ...some)).toBe(true);
  // Of two who say something else of the same, one gives way, and neither took it out.
  const [left, right] = apart(...['h1', 'h2'].map((name) => (doc: Y.Doc) => (doc.getXmlFragment('default').get(0) as Y.XmlElement).setAttribute('is', name)) as [(doc: Y.Doc) => void, (doc: Y.Doc) => void]);
  for (const { doc } of [left, right]) {
    for (const { update } of [left, right]) Y.applyUpdate(doc, update);
    expect(answers(doc, left.before, left.update, right.update)).toBe(false);
  }
});
