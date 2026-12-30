import { expect, test } from 'bun:test';
import * as Y from 'yjs';

import { changeIn, compact, lostIn, lostOnArrival, overruledBy, takesAway, thrownOutOf } from '../src/yjs.ts';
import { ahead, namedIn, without } from '../src/lost.ts';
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

const read = (state: Uint8Array) => { const doc = new Y.Doc(); Y.applyUpdate(doc, state); return doc; };
/** A copy that writes under this number. */
const copyOf = (state: Uint8Array, client: number) => { const doc = read(state); doc.clientID = client; return doc; };
/** Numbers as an update has them. */
const numbers = (...all: number[]) => Uint8Array.from(all.flatMap((number) => { const bytes = []; let rest = number; for (; rest > 127; rest = Math.floor(rest / 128)) bytes.push((rest % 128) + 128); return [...bytes, rest]; }));
/** A change that takes out and does nothing else, in whatever order and pieces it says so. */
const naming = (client: number, ...spans: [clock: number, len: number][]) => numbers(0, 1, client, spans.length, ...spans.flat());

test('of some spans the rest is what nothing else covers', () => {
  const spans: { clock: number; len: number }[] = [];
  for (let clock = 0; clock < 6; clock += 1) for (let len = 1; clock + len <= 6; len += 1) spans.push({ clock, len });
  const covered = ({ clock, len }: { clock: number; len: number }) => Array.from({ length: len }, (_, step) => clock + step);
  for (const span of spans) for (const one of spans) for (const other of spans) {
    const rest = without([span], [one, other]);
    const known = new Set([...covered(one), ...covered(other)]);
    expect(rest.every(({ len }) => len > 0)).toBe(true);
    expect(rest.flatMap(covered)).toEqual(covered(span).filter((at) => !known.has(at)));
  }
  expect(without([{ clock: 2, len: 3 }], [{ clock: 4, len: Infinity }])).toEqual([{ clock: 2, len: 2 }]);
  expect(without([{ clock: 2, len: 3 }])).toEqual([{ clock: 2, len: 3 }]);
});

test('a letter is named from the first that was taken out to the last, and no further', () => {
  const named = namedIn([naming(7, [2, 3], [9, 1])]);
  expect([1, 2, 4, 5, 8, 9, 10].filter((clock) => named({ client: 7, clock }))).toEqual([2, 4, 9]);
  expect(named({ client: 8, clock: 2 })).toBe(false);
  // Where the words themselves are gone from a change, it says so without another word.
  const doc = copyOf(new Uint8Array([0, 0]), 7);
  write(doc, 'first');
  doc.getXmlFragment('default').delete(0, 1);
  const { structs, ds } = Y.decodeUpdate(Y.encodeStateAsUpdate(doc));
  const long = [...ds.clients.values()].flat().length;
  expect([structs.length > 0, long]).toEqual([true, 1]);
  const whole = Y.encodeStateAsUpdate(doc);
  const bare = new Uint8Array([...whole.subarray(0, -numbers(1, 7, 1, 0, Y.getState(doc.store, 7)).length), 0]);
  expect(Y.decodeUpdate(bare).ds.clients.size).toBe(0);
  expect([0, Y.getState(doc.store, 7) - 1, Y.getState(doc.store, 7)].map((clock) => namedIn([bare])({ client: 7, clock }))).toEqual([true, true, false]);
});

test('blanks and marks thrown out unseen are no loss, and a picture or what a block is set to is', () => {
  const none = { gone: false, own: false, unborn: false, late: [] };
  const lost = { gone: true, own: true, unborn: false, late: [] };
  for (const [what, found] of [
    [(doc: Y.Doc) => line(doc, 0).insert(5, '  '), none],
    [(doc: Y.Doc) => line(doc, 0).format(0, 5, { bold: true }), none],
    [(doc: Y.Doc) => line(doc, 0).insertEmbed(5, { picture: 'rain' }), lost],
    [(doc: Y.Doc) => (doc.getXmlFragment('default').get(0) as Y.XmlElement).setAttribute('is', 'h1'), lost],
    // Words just before and just after the blanks, where nothing was thrown out.
    [(doc: Y.Doc) => { line(doc, 1).insert(0, 'My '); line(doc, 0).insert(5, ' '); line(doc, 1).insert(0, 'Oh '); line(doc, 1).insert(1, 'h'); }, none],
  ] as const) {
    const [writer, dropper] = apart(what, drop);
    expect(bring(writer.doc, dropper.update)).toEqual(found);
    // And so for what comes too late.
    const [late, before] = apart(what, drop);
    expect(bring(before.doc, late.update)).toEqual({ gone: false, own: false, unborn: found.gone, late: [] });
  }
});

test('what somebody else wrote is gone, and nobody here is told that it was theirs', () => {
  const [writer, dropper] = apart(more, drop);
  const third = read(writer.before);
  Y.applyUpdate(third, writer.update);
  expect(bring(third, dropper.update)).toEqual({ gone: true, own: false, unborn: false, late: [] });
});

test('nobody goes on listening once a change is in', () => {
  const doc = new Y.Doc();
  const listens = () => [...(doc as unknown as { _observers: Map<string, unknown> })._observers.keys()];
  const before = listens();
  overruledBy(doc, [], () => write(doc, 'first'));
  changeIn(doc, () => write(doc, 'second'));
  expect(() => overruledBy(doc, [], () => { throw new Error('No'); })).toThrow('No');
  expect(listens()).toEqual(before);
});

test('a text is ahead of whoever lacks a word of it, and of nobody who has more', () => {
  const doc = copyOf(new Uint8Array([0, 0]), 7);
  expect(ahead(doc, Y.encodeStateVector(new Y.Doc()))).toBe(false);
  write(doc, 'first');
  const then = Y.encodeStateVector(doc);
  expect(ahead(doc, Y.encodeStateVector(new Y.Doc()))).toBe(true);
  expect(ahead(doc, then)).toBe(false);
  const other = copyOf(Y.encodeStateAsUpdate(doc), 8);
  write(other, 'second');
  expect(ahead(doc, Y.encodeStateVector(other))).toBe(false);
  expect(ahead(other, then)).toBe(true);
  const earlier = read(Y.encodeStateAsUpdate(doc));
  write(doc, 'third');
  expect(ahead(doc, then)).toBe(true);
  expect(ahead(earlier, Y.encodeStateVector(doc))).toBe(false);
  expect(ahead(read(Y.encodeStateAsUpdate(other)), Y.encodeStateVector(doc))).toBe(true);
});

test('a side may say what it threw out in any order, and in one piece or in several', () => {
  const doc = copyOf(new Uint8Array([0, 0]), 7);
  const text = write(doc, 'abcdef');
  const [first] = [...(doc.store as unknown as { clients: Map<number, Y.Item[]> }).clients.get(7)!].filter(({ content }) => content instanceof Y.ContentString);
  const at = first!.id.clock;
  // Taken out one after another, from the end, with one that stays between.
  text.delete(4, 2);
  text.delete(1, 2);
  expect(thrownOutOf(doc, naming(7, [at + 4, 2], [at + 1, 2]))).toBe(false);
  expect(thrownOutOf(doc, naming(7, [at + 1, 2], [at + 4, 2]))).toBe(false);
  expect(thrownOutOf(doc, naming(7, [at + 1, 5]))).toBe(false);
  expect(thrownOutOf(doc, naming(7, [at + 1, 1], [at + 2, 1], [at + 4, 2]))).toBe(false);
  expect(thrownOutOf(doc, naming(7, [at + 1, 2], [at + 4, 1]))).toBe(true);
  expect(thrownOutOf(doc, naming(7, [at + 2, 1], [at + 4, 2]))).toBe(true);
  expect(thrownOutOf(doc, naming(8, [at + 1, 5]))).toBe(true);
});

test('what is found does not depend on the numbers that writers and letters go by', () => {
  for (const client of [1, 127, 128, 16_383, 16_384, 2 ** 31]) for (const long of [120, 126, 127, 128, 129, 16_384]) {
    const start = copyOf(new Uint8Array([0, 0]), client);
    write(start, 'x'.repeat(long));
    write(start, 'second');
    const before = Y.encodeStateAsUpdate(start);
    const writer = copyOf(before, client + 1);
    const dropper = copyOf(before, client + 2);
    line(writer, 0).insert(1, ' unseen ');
    // It writes and takes out in one.
    const change = changeIn(dropper, () => dropper.transact(() => { write(dropper, 'third'); drop(dropper); }))!;
    const came = Y.encodeStateAsUpdate(writer, Y.encodeStateVector(start));
    expect(lostIn([before, change, came]).map((state) => words(read(state)))).toEqual([`x unseen ${'x'.repeat(long - 1)}|second|third`]);
    bring(dropper, came);
    expect(lostOnArrival(dropper, [came], [before]).map((state) => words(read(state)))).toEqual([`x unseen ${'x'.repeat(long - 1)}|second|third`]);
  }
});

test('words with no place left are one paragraph at the end, and blanks alone are none', () => {
  const [writer, dropper] = apart((doc) => { line(doc, 0).insert(5, ' and'); line(doc, 0).insert(0, 'more '); }, drop);
  const folded = compact([Y.encodeStateAsUpdate(dropper.doc)]);
  const [state] = lostIn([folded, writer.update]);
  const all = read(state!).getXmlFragment('default').toArray() as Y.XmlElement[];
  expect(all.map((block) => [block.nodeName, block.length])).toEqual([['paragraph', 1], ['paragraph', 1]]);
  expect(words(read(state!))).toBe('second| andmore ');
  const [blank, gone] = apart((doc) => line(doc, 0).insert(5, '  '), drop);
  expect(lostIn([compact([Y.encodeStateAsUpdate(gone.doc)]), blank.update])).toEqual([]);
});

test('a change that says its numbers in another way than Yjs is not cut in the wrong place', () => {
  const doc = copyOf(new Uint8Array([0, 0]), 7);
  write(doc, 'first');
  // The same as `naming(7, [0, 1])`, with longer ways to say 1.
  const odd = Uint8Array.from([0, 1, 7, 1, 0, 0x81, 0x80, 0x80, 0x80, 0]);
  expect(Y.decodeUpdate(odd).ds.clients.get(7)).toMatchObject([{ clock: 0, len: 1 }]);
  expect(() => lostIn([Y.encodeStateAsUpdate(doc), odd])).toThrow('An update that ends otherwise than thought');
});
