import { expect, test } from 'bun:test';
import * as Y from 'yjs';

import { changeIn, compact, lostIn, lostOnArrival, overruledBy, takesAway, thrownOutOf } from '../src/yjs.ts';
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

/** Two copies of one map, each of which then says something else under the same name. */
function twice(name: string, one: unknown, other: unknown) {
  const [mine, theirs] = apart((doc) => doc.getMap('things').set(name, one), (doc) => doc.getMap('things').set(name, other));
  return [bring(mine.doc, theirs.update), bring(theirs.doc, mine.update)];
}

test('two who move one thing at once lose no words to one another', () => {
  const none = { gone: false, own: false, unborn: false, late: [] };
  for (const [one, other] of [[10, 20], [true, false], [[1, 2], [3, 4]]]) expect(twice('a', one, other)).toEqual([none, none]);
});

test('a number said of what another threw out meanwhile is a loss', () => {
  const start = new Y.Doc();
  start.getMap('things').set('a', new Y.Map([['x', 1]]));
  const [mine, theirs] = [new Y.Doc(), new Y.Doc()].map((doc) => { Y.applyUpdate(doc, Y.encodeStateAsUpdate(start)); return doc; }) as [Y.Doc, Y.Doc];
  const seen = Y.encodeStateVector(start);
  (mine.getMap('things').get('a') as Y.Map<number>).set('x', 2);
  theirs.getMap('things').delete('a');
  const [moved, dropped] = [mine, theirs].map((doc) => Y.encodeStateAsUpdate(doc, seen)) as [Uint8Array, Uint8Array];
  expect(bring(mine, dropped)).toMatchObject({ gone: true, own: true });
  expect(bring(theirs, moved)).toMatchObject({ unborn: true });
});

test('words that two put under one name at once are a loss, and so are two levels of one heading', () => {
  const lost = (all: ReturnType<typeof twice>) => all.some(({ gone }) => gone) && all.some(({ unborn }) => unborn);
  expect(lost(twice('a', 'mine', 'theirs'))).toBe(true);
  const level = (to: number) => (doc: Y.Doc) => (doc.getXmlFragment('default').get(0) as Y.XmlElement).setAttribute('level', to as never);
  const [mine, theirs] = apart(level(2), level(3));
  expect(lost([bring(mine.doc, theirs.update), bring(theirs.doc, mine.update)])).toBe(true);
});

test('two who say the same under one name at once lose nothing', () => {
  // As where two who have one board open put the same picture of it into the text at once.
  const none = { gone: false, own: false, unborn: false, late: [] };
  expect(twice('a', 'same', 'same')).toEqual([none, none]);
  // A number too large for JSON is one that Yjs keeps too.
  expect(twice('a', { id: 1n }, { id: 1n })).toEqual([none, none]);
  for (const other of [2n, '1n', 'n1']) expect(twice('a', { id: 1n }, { id: other })).not.toEqual([none, none]);
  const src = (to: string) => (doc: Y.Doc) => (doc.getXmlFragment('default').get(0) as Y.XmlElement).setAttribute('src', to);
  const [mine, theirs] = apart(src('/media/a.html'), src('/media/a.html'));
  expect([bring(mine.doc, theirs.update), bring(theirs.doc, mine.update)]).toEqual([none, none]);
});

test('of a writer who has written very much, only what a change can have to do with is looked at', () => {
  const doc = new Y.Doc();
  const map = doc.getMap('things');
  for (let step = 0; step < 4000; step += 1) doc.transact(() => { map.set('a', step); map.set('b', step); });
  const mine = new Y.Doc();
  Y.applyUpdate(mine, Y.encodeStateAsUpdate(doc));
  // As a browser sends it: only what was done, not all that was ever thrown out.
  const done: Uint8Array[] = [];
  mine.on('update', (update: Uint8Array) => done.push(update));
  mine.getMap('things').set('c', 'new');
  mine.getMap('things').set('a', 'mine');
  map.set('a', 'theirs');
  let looks = 0;
  const all = (doc.store as unknown as { clients: Map<number, unknown[]> }).clients;
  for (const [client, structs] of all) all.set(client, new Proxy(structs, { get: (of, name, self) => { if (typeof name === 'string' && /^\d+$/u.test(name)) looks += 1; return Reflect.get(of, name, self); } }));
  bring(doc, Y.mergeUpdates(done));
  expect(all.get(doc.clientID)!.length).toBeGreaterThan(7000);
  expect(looks).toBeLessThan(500);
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

test('nor is a thing moved, or said the same, a loss to the one who finds it dead on arrival', () => {
  // Whichever of the two gives way was dead on arrival where it came to.
  for (const [one, other] of [[[1, 2], [3, 4]], ['same', 'same']]) {
    const [mine, theirs] = apart((doc) => doc.getMap('things').set('a', one), (doc) => doc.getMap('things').set('a', other));
    for (const [here, came] of [[mine, theirs], [theirs, mine]] as const) {
      bring(here.doc, came.update);
      expect(lostOnArrival(here.doc, [came.update], [came.before])).toEqual([]);
    }
  }
});

test('words written on a thing of a board that was taken away here are found when they come', () => {
  const start = new Y.Doc();
  start.getMap('things').set('a', new Y.Text('milk'));
  const before = Y.encodeStateAsUpdate(start);
  const [writer, dropper] = [new Y.Doc(), new Y.Doc()];
  for (const doc of [writer, dropper]) Y.applyUpdate(doc, before);
  const since = Y.encodeStateVector(writer);
  (writer.getMap('things').get('a') as Y.Text).insert(4, ' and bread');
  const update = Y.encodeStateAsUpdate(writer, since);
  dropper.getMap('things').delete('a');
  const taken = Y.encodeStateAsUpdate(dropper);
  expect(bring(dropper, update).unborn).toBe(true);
  const read = (states: Uint8Array[]) => states.map((state) => { const doc = new Y.Doc(); Y.applyUpdate(doc, state); return doc; });
  // Where it came to, the thing is put by as it was, with the words on it.
  expect(read(lostOnArrival(dropper, [update], [before])).map((doc) => String(doc.getMap('things').get('a')))).toEqual(['milk and bread']);
  // From what the server has on the disk, only the words are left, and go into the text.
  expect(read(lostIn([taken, update])).map(words)).toEqual([' and bread']);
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
