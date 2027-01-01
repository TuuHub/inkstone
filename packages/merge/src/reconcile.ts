// Two that wrote in one text apart, as when one of them had no line. Letters
// alone, brought together, all survive and may make a sentence that nobody
// wrote. Here each spot that both changed is one's or the other's, whole, and
// the other way of saying it is given back to be laid beside. What only moved,
// as when a paragraph is parted or becomes a heading, takes along what the
// other one did in it meanwhile.
//
// Every letter has a name of its own that both sides know it by, so what both
// had is what neither put in. Only what moved has to be found out: there the
// same letters were put in anew somewhere else.

import * as Y from 'yjs';

import { align } from './align.ts';
import { changeIn, namedIn } from './lost.ts';
import { contains, LETTER } from './words.ts';

type Side = 'mine' | 'theirs';
type Marks = Record<string, unknown>;
interface Letter { char: string; marks: Marks }
/** One letter in a line, as each side has it, and as it stands when all of it is thrown together. */
interface Unit {
  mine: Letter | null;
  theirs: Letter | null;
  now: Letter | null;
  id: Y.ID;
  index: number;
  /** Both had it before they parted. */
  base: boolean;
  /** Both know of it and neither has it any more. When it went is not said. */
  dead: boolean;
  /** What a dead one was, as far as that is still known. */
  was: string | null;
  /** Theirs, and taken out on this side by somebody who had seen it. */
  seen: boolean;
}
interface Line { /** Null when it is gone. */ text: Y.XmlText | null; units: Unit[]; /** Both know of it. */ both: boolean }
interface Place { line: Line; unit: Unit }
/** A letter both had, and where each has it by now. */
interface Old { unit: Unit; char: string; at: Record<Side, Place | null> }
/** A letter one of them put in, before the old one of that number. */
interface Fresh { gap: number; side: Side; place: Place }
/** A line as both had it, with what became of it on either side, wherever that is. */
interface Strand { line: Line; old: Old[]; fresh: Fresh[]; /** Where something was taken out by both, and one of them moved it as well. */ vague: Set<number> }
/** A stretch of what both had that one side made into something else. */
interface Spot { from: number; to: number; put: Fresh[]; side: Side }

/** What to do at each place of a line, before it is done. */
interface Work { out: Set<number>; put: Map<number, Letter[]>; mark: Map<number, Marks> }

export interface Reconciled {
  /** Goes on top of what came. */
  change: Uint8Array | null;
  /** The text with what gave way in place of what stands, when that says something else. */
  wished: Uint8Array | null;
  /** When authors are known, one alternative state per author, changing just their spots. */
  alternatives?: Map<string, Uint8Array>;
  /** Something written has no place in either. */
  left: boolean;
}

const SIDES = ['mine', 'theirs'] as const;
const sameMarks = (a: Marks = {}, b: Marks = {}) => JSON.stringify(a) === JSON.stringify(b);
const other = (side: Side): Side => (side === 'mine' ? 'theirs' : 'mine');
const nameOf = ({ client, clock }: Y.ID) => `${client}:${clock}`;

// --- Reading ---------------------------------------------------------------------------------

function docOf(updates: Uint8Array[], gc = true): Y.Doc {
  const doc = new Y.Doc({ gc });
  for (const update of updates) Y.applyUpdate(doc, update);
  return doc;
}

/** Every line there is, by its name. */
function linesOf(doc: Y.Doc, field: string): Map<string, Y.XmlText> {
  const all = new Map<string, Y.XmlText>();
  const walk = (box: Y.XmlFragment) => {
    for (const child of box.toArray()) {
      if (child instanceof Y.XmlText) all.set(nameOf(child._item!.id), child);
      else if (child instanceof Y.XmlElement) walk(child);
    }
  };
  walk(doc.getXmlFragment(field));
  return all;
}

/** The names of all lines that were taken out, in a document that throws nothing away. */
const goneFrom = (doc: Y.Doc): string[] => [...doc.store.clients.values()].flat()
  .flatMap((item) => (item instanceof Y.Item && item.deleted && item.content instanceof Y.ContentType && item.content.type instanceof Y.XmlText ? [nameOf(item.id)] : []));

/** A line that was taken out, in a document that throws nothing away. */
function goneLine(doc: Y.Doc, name: string): Y.XmlText | null {
  const [client, clock] = name.split(':').map(Number) as [number, number];
  if (clock >= Y.getState(doc.store, client)) return null;
  const item = Y.getItem(doc.store, Y.createID(client, clock)) as Y.Item | Y.GC;
  return item instanceof Y.Item && item.content instanceof Y.ContentType && item.content.type instanceof Y.XmlText ? item.content.type : null;
}

interface Read { order: { id: Y.ID; was: string | null }[]; there: Map<string, Letter> }
/** The letters of a line with the marks on them, and the names of all there ever were. Null when something else than letters is in it. */
function lettersOf(text: Y.XmlText): Read | null {
  const order: Read['order'] = [];
  const there: Read['there'] = new Map();
  let marks: Marks = {};
  for (let item = text._start; item; item = item.right) {
    const { content, id: { client, clock } } = item;
    if (content instanceof Y.ContentFormat) {
      if (item.deleted) continue;
      const { [content.key]: _, ...rest } = marks;
      marks = content.value === null ? rest : { ...rest, [content.key]: content.value };
    } else if (!item.deleted && !(content instanceof Y.ContentString)) return null;
    else {
      const said = content instanceof Y.ContentString ? content.str : null;
      for (let index = 0; index < item.length; index += 1) {
        const id = Y.createID(client, clock + index);
        order.push({ id, was: said?.[index] ?? null });
        if (!item.deleted) there.set(nameOf(id), { char: said![index]!, marks });
      }
    }
  }
  return { order, there };
}

// --- What moved ------------------------------------------------------------------------------

/** Fewer letters in a row than this may be found anywhere by chance, unless they are all there is. */
const FEW = 4;
/** So many of them are no chance, even where most of what was around them is another. A sign counts for two. */
const MANY = 12;
const MOST = 4_000_000;
const SIGN = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
/** Part of a word in a script that has spaces between them. */
const wordy = (char = '') => /[\p{L}\p{N}\p{M}'’_]/u.test(char) && !SIGN.test(char);
const weight = (chars: string[]) => chars.reduce((sum, char) => sum + (SIGN.test(char) ? 2 : 1), 0);

/**
 * Where each of these letters stands there, as far as they are the same stretch
 * and not just alike. `spare`: how many there are before each of them, and
 * behind the last, that the other one took out. `tail`: all there was up to the
 * end of a line.
 */
function sameStretch(chars: string[], there: string[], spare: number[], tail: boolean): (number | null)[] | null {
  if (!there.length || there.length * chars.length > MOST) return null;
  const kept = align(chars, there);
  // A few that would do as well right before the next ones belong there.
  for (let to = kept.length - 1; to > 0;) {
    let from = to - 1;
    while (from > 0 && kept[from] !== null && kept[from - 1] === kept[from]! - 1) from -= 1;
    const at = kept[to]! - (to - from);
    if (kept[to] !== null && kept[from] !== null && at > kept[from]! && chars.slice(from, to).every((char, index) => there[at + index] === char)) for (let index = from; index < to; index += 1) kept[index] = at + index - from;
    to = from;
  }
  const all = !kept.includes(null) && weight(chars) >= FEW && spare.every((count, index) => (kept[index] ?? there.length) - (index ? kept[index - 1]! + 1 : 0) <= count) ? kept : null;
  if (chars.length === there.length && !kept.includes(null)) return kept;
  const apart = (all: string[], at: number) => !wordy(all[at - 1]) || !wordy(all[at]);
  if (chars.length < FEW) {
    if (all) return all;
    const at = tail ? there.findIndex((_, from) => chars.every((char, index) => there[from + index] === char) && apart(there, from) && apart(there, from + chars.length)) : -1;
    return at < 0 || !chars.join('').trim() ? null : chars.map((_, index) => at + index);
  }
  const rows: { from: number; to: number; at: number }[] = [];
  const few: typeof rows = [];
  for (let from = 0; from < kept.length; from += 1) {
    if (kept[from] === null) continue;
    let to = from + 1;
    while (to < kept.length && kept[to] === kept[to - 1]! + 1) to += 1;
    (to - from >= FEW ? rows : few).push({ from, to, at: kept[from]! });
    from = to - 1;
  }
  if (!rows.length) return all;
  // Whole words, since any two have a letter or two alike.
  const clean = (index: number, at: number) => apart(chars, index) && apart(there, at);
  for (const row of rows) {
    while (row.from < row.to && !clean(row.from, row.at)) { row.from += 1; row.at += 1; }
    while (row.from < row.to && !clean(row.to, row.at + row.to - row.from)) row.to -= 1;
  }
  const whole = rows.filter((row) => row.from < row.to);
  // And as far as they go, whatever was found alike beside them.
  for (const [index, row] of whole.entries()) {
    const [last, next] = [whole[index - 1], whole[index + 1]];
    let [from, at] = [row.from, row.at];
    while (from > (last?.to ?? 0) && at > (last ? last.at + last.to - last.from : 0) && chars[from - 1] === there[at - 1]) { from -= 1; at -= 1; if (clean(from, at)) Object.assign(row, { from, at }); }
    let end = row.at + row.to - row.from;
    let to = row.to;
    while (to < (next?.from ?? chars.length) && end < (next?.at ?? there.length) && chars[to] === there[end]) { to += 1; end += 1; if (clean(to, end)) row.to = to; }
  }
  if (!whole.length) return all;
  const put = (these: typeof rows) => {
    const found: (number | null)[] = chars.map(() => null);
    for (const { from, to, at } of these) for (let index = from; index < to; index += 1) found[index] = at + index - from;
    return found;
  };
  if (whole.reduce((sum, { from, to }) => sum + to - from, 0) < chars.length * 0.6) {
    const longest = whole.reduce((one, row) => (row.to - row.from > one.to - one.from ? row : one));
    return weight(chars.slice(longest.from, longest.to)) >= MANY ? put([longest]) : all;
  }
  // Whole words between them, not half of one that is like half of another.
  const between = few.filter(({ from, to, at }) => {
    const [before, after] = [whole.findLast((row) => row.from <= from), whole.find((row) => row.from > from)];
    return before && after && from >= before.to && to <= after.from && at >= before.at + before.to - before.from && at + to - from <= after.at
      && [apart(chars, from), apart(chars, to), apart(there, at), apart(there, at + to - from)].every(Boolean);
  });
  return put([...whole, ...between]);
}

type Search = (line: Line, stretch: { unit: Unit; char: string }[], tail: boolean) => Map<Unit, Place>;
/** Finds where a side has what it took out of a line, when it put the same letters in somewhere else. */
function searchFor(lines: Line[], side: Side): Search {
  const taken = new Set<Unit>();
  const homes = lines.filter((line) => line.units.some((unit) => !unit.base && unit[side]));
  const search: Search = (line, stretch, tail) => {
    const chars = stretch.map(({ char }) => char);
    const spare = [...stretch, null].map((one, index) => {
      const from = stretch[index - 1]?.unit.index ?? stretch[0]!.unit.index - 1;
      let count = 0;
      if (one && index) for (let at = from + 1; at < one.unit.index; at += 1) count += Number(line.units[at]!.dead);
      else for (let at = index ? from + 1 : from; line.units[at]?.dead; at += index ? 1 : -1) count += 1;
      return count;
    });
    let best: { home: Line; fresh: Unit[]; kept: (number | null)[] } | null = null;
    let most = 0;
    for (const home of homes) {
      if (home === line) continue;
      const fresh = home.units.filter((unit) => !unit.base && unit[side] && !taken.has(unit));
      const kept = sameStretch(chars, fresh.map((unit) => unit[side]!.char), spare, tail);
      const count = kept?.filter((at) => at !== null).length ?? 0;
      if (count > most) { most = count; best = { home, fresh, kept: kept! }; }
    }
    if (!best) return new Map();
    const { home, fresh, kept } = best;
    const found = new Map(kept.flatMap((at, index) => (at === null ? [] : [[stretch[index]!.unit, { line: home, unit: fresh[at]! }] as const])));
    for (const { unit } of found.values()) taken.add(unit);
    const [first, last] = [kept.findIndex((at) => at !== null), kept.findLastIndex((at) => at !== null) + 1];
    return new Map([...found, ...(first > 0 ? search(line, stretch.slice(0, first), false) : []), ...(last < stretch.length ? search(line, stretch.slice(last), tail) : [])]);
  };
  return homes.length ? search : () => new Map();
}

/** Notes where a side has what it took out of a line. */
function findMoved(lines: Line[], olds: Map<Unit, Old>, side: Side, search: Search): void {
  for (const line of lines) {
    const base = line.units.flatMap((unit) => olds.get(unit) ?? []);
    for (let from = 0; from < base.length; from += 1) {
      let to = from;
      while (to < base.length && !base[to]!.at[side]) to += 1;
      if (to > from) for (const [unit, place] of search(line, base.slice(from, to), to === base.length)) Object.assign(olds.get(unit)!.at, { [side]: place }, place.unit.seen ? { mine: null } : {});
      from = to;
    }
  }
}

/** What both moved, as when both parted a line at one place, is gone where it was and there twice. */
function findTwice(lines: Line[], olds: Map<Unit, Old>, searches: Record<Side, Search>): void {
  for (const line of lines) {
    let stretch: { unit: Unit; char: string }[] = [];
    const close = (tail: boolean) => {
      const [mine, theirs] = stretch.length ? SIDES.map((side) => searches[side](line, stretch, tail)) as [Map<Unit, Place>, Map<Unit, Place>] : [new Map<Unit, Place>(), new Map<Unit, Place>()];
      if (mine.size && theirs.size) for (const { unit, char } of stretch) if (mine.has(unit) || theirs.has(unit)) olds.set(unit, { unit, char, at: { mine: mine.get(unit) ?? null, theirs: theirs.get(unit) ?? null } });
      stretch = [];
    };
    for (const unit of line.units) if (olds.has(unit)) close(false); else if (unit.dead && unit.was !== null) stretch.push({ unit, char: unit.was });
    close(true);
  }
}

/**
 * A letter one side took out of what the other moved is gone from both. Where
 * it is known what it was, and it was put in at the new place in one stroke
 * with those around it, it is one more that both had.
 */
function remember(line: Line, olds: Map<Unit, Old>, side: Side): void {
  const next = (one: Unit, two: Unit) => one.id.client === two.id.client && one.id.clock + 1 === two.id.clock;
  let before: Place | null = null;
  let gap: Unit[] = [];
  const close = (after: Place | null) => {
    const dead = gap.filter((unit) => unit.dead && unit.was !== null);
    const home = before?.line ?? after?.line;
    if (!dead.length || !home || (before && after && before.line !== after.line)) return;
    let [first, last] = [before ? before.unit.index + 1 : after!.unit.index, after ? after.unit.index - 1 : before!.unit.index];
    const { units } = home;
    if (!before) while (first > 0 && next(units[first - 1]!, units[first]!)) first -= 1;
    // Behind the last one it may as well have been written on with.
    if (!after) { if (!gap.some((unit) => unit[other(side)])) return; while (last + 1 < units.length && next(units[last]!, units[last + 1]!)) last += 1; }
    const put = units.slice(first, last + 1);
    const stroke = [...(before ? [before.unit] : []), ...put, ...(after ? [after.unit] : [])];
    if (!put.length || stroke.some((unit, index) => index > 0 && !next(stroke[index - 1]!, unit)) || put.some((unit) => !unit[side] || unit.base)) return;
    const [chars, there] = [put.map((unit) => unit[side]!.char), dead.map(({ was }) => was!)];
    const row = there.findIndex((_, from) => chars.every((char, index) => there[from + index] === char));
    const which = row < 0 ? align(chars, there) : chars.map((_, index) => row + index);
    // A word made of bits of others is a new one.
    if (which.some((at, index) => at === null || (index > 0 && wordy(chars[index - 1]) && wordy(chars[index]) && at !== which[index - 1]! + 1))) return;
    for (const [index, unit] of put.entries()) {
      const lost = dead[which[index]!]!;
      olds.set(lost, { unit: lost, char: lost.was!, at: { mine: null, theirs: null, [side]: { line: home, unit } } });
    }
  };
  for (const unit of line.units) {
    const old = olds.get(unit);
    if (!old) { gap.push(unit); continue; }
    const at = old.at[side];
    const moved = at && at.line !== line ? at : null;
    if (moved || before) close(moved);
    before = moved;
    gap = [];
  }
  if (before) close(null);
}

// --- What became of each line ------------------------------------------------------------------

/** Every line as both had it, with what each of them did about it. */
function strandsOf(lines: Line[]): Strand[] {
  const olds = new Map<Unit, Old>();
  for (const line of lines) for (const unit of line.units) if (unit.base) olds.set(unit, { unit, char: (unit.mine ?? unit.theirs)!.char, at: { mine: unit.mine && { line, unit }, theirs: unit.theirs && { line, unit } } });
  // Theirs first: what came here from there may have been written in, or moved again.
  const searches = { mine: searchFor(lines, 'mine'), theirs: searchFor(lines, 'theirs') };
  for (const side of ['theirs', 'mine'] as const) {
    findMoved(lines, olds, side, searches[side]);
    for (const line of lines) remember(line, olds, side);
  }
  findTwice(lines, olds, searches);
  const strands = new Map<Line, Strand>(lines.map((line) => [line, { line, old: line.units.flatMap((unit) => olds.get(unit) ?? []), fresh: [], vague: new Set() }]));
  /** Which of the old ones stands at a new place. */
  const moved = new Map<Unit, { strand: Strand; number: number }>();
  for (const strand of strands.values()) for (const [number, { at }] of strand.old.entries()) for (const side of SIDES) if (at[side] && at[side].line !== strand.line) moved.set(at[side].unit, { strand, number });

  for (const strand of strands.values()) {
    const { line } = strand;
    let number = 0;
    for (const [index, unit] of line.units.entries()) {
      if (olds.has(unit)) { number += 1; continue; }
      if (unit.dead) {
        if (SIDES.some((side) => [strand.old[number - 1], strand.old[number]].some((old) => old?.at[side] && old.at[side].line !== line))) strand.vague.add(number);
        continue;
      }
      if (moved.has(unit) || unit.seen) continue;
      const side = unit.mine ? 'mine' : 'theirs';
      // Written into or beside something that moved here, it belongs to that.
      const near = (step: -1 | 1) => { let at = index + step; while (line.units[at] && !moved.has(line.units[at]!) && !line.units[at]!.base) at += step; return moved.get(line.units[at]!); };
      const [left, right] = [near(-1), near(1)];
      const open = ({ strand: { old }, number: at }: { strand: Strand; number: number }, step: -1 | 1) => old[at + step] !== undefined && old[at + step]!.at[side] === null;
      const home = left && right && left.strand === right.strand && left.number < right.number ? { strand: left.strand, gap: left.number + 1 }
        : left && (!line.both || open(left, 1)) ? { strand: left.strand, gap: left.number + 1 }
          : right && (!line.both || open(right, -1)) ? { strand: right.strand, gap: right.number }
            : { strand, gap: number };
      home.strand.fresh.push({ gap: home.gap, side, place: { line, unit } });
    }
  }
  for (const { fresh } of strands.values()) fresh.sort((a, b) => a.gap - b.gap);
  return [...strands.values()];
}

// --- What each side did ------------------------------------------------------------------

const said = (fresh: Fresh | undefined) => fresh?.place.unit[fresh.side]!.char;

/** How a stretch reads on one side, letter by letter. */
function reads({ old }: Strand, { from, to, put }: Spot, side: Side): string {
  let all = '';
  for (let at = from; at <= to; at += 1) {
    for (const fresh of put) if (fresh.gap === at && fresh.side === side) all += said(fresh);
    if (at < to && old[at]!.at[side]) all += old[at]!.char;
  }
  return all;
}

/** From one stretch both kept to the next. Whole words, and a letter that happens to match between two changes counts to them. */
function spotsOf({ old, fresh }: Strand, side: Side): Spot[] {
  const found: Spot[] = [];
  let open: Spot | null = null;
  const own = fresh.filter((one) => one.side === side);
  let next = 0;
  for (let at = 0; at <= old.length; at += 1) {
    const put: Fresh[] = [];
    while (own[next]?.gap === at) put.push(own[next++]!);
    const gone = at < old.length && !old[at]!.at[side];
    if ((put.length || gone) && !open) found.push(open = { from: at, to: at, put: [], side });
    open?.put.push(...put);
    if (gone) open!.to = at + 1; else open = null;
  }
  const base = old.map(({ char }) => char);
  const joined: Spot[] = [];
  for (const spot of found) {
    const [begins, ends] = [said(spot.put[0]), said(spot.put.at(-1))];
    if (wordy(base[spot.from - 1]) && (wordy(begins ?? base[spot.to]) || wordy(base[spot.from]))) while (wordy(base[spot.from - 1])) spot.from -= 1;
    if (wordy(base[spot.to]) && (wordy(ends ?? base[spot.from - 1]) || wordy(base[spot.to - 1]))) while (wordy(base[spot.to])) spot.to += 1;
    const last = joined.at(-1);
    const between = last ? base.slice(last.to, spot.from).join('') : '';
    if (last && (spot.from <= last.to || (between.length <= 4 && (between.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[\p{L}\p{N}]+/gu)?.length ?? 0) <= 1))) {
      last.to = Math.max(last.to, spot.to);
      last.put.push(...spot.put);
    } else joined.push(spot);
  }
  return joined;
}

/** Whether both cannot stand: one spot, or two that would run into each other. */
function meets(strand: Strand, a: Spot, b: Spot): boolean {
  if (a.from < b.to && b.from < a.to) return true;
  if ([...strand.vague].some((gap) => [a, b].every(({ put }) => put.some((fresh) => fresh.gap === gap)))) return true;
  const char = (at: number) => strand.old[at]?.char ?? '';
  const runs = (left: Spot, right: Spot) => left.to === right.from
    && LETTER.test(reads(strand, left, left.side).slice(-1) || char(left.from - 1)) && LETTER.test(reads(strand, right, right.side).slice(0, 1) || char(right.to));
  return runs(a, b) || runs(b, a);
}

/** The spots of both sides that belong together because they cannot be told apart. */
function knots(strand: Strand, spots: Spot[]): Spot[][] {
  const groups: Spot[][] = [];
  for (const spot of spots) {
    const near = groups.filter((group) => group.some((one) => one.side !== spot.side && meets(strand, one, spot)));
    for (const group of near) groups.splice(groups.indexOf(group), 1);
    groups.push([...near.flat(), spot]);
  }
  return groups.filter((group) => group.length > 1);
}

// --- Bringing them together ---------------------------------------------------------------------

/** A stretch that is one's, whole. */
interface Whole { from: number; to: number; put: Set<Fresh>; side: Side }

/**
 * Has a line read as it should, at the place it has by now: both sides' changes,
 * and where they cannot both stand, those of whoever `wholes` says. False when
 * there is no such place for something.
 */
function layOut({ line, old, fresh }: Strand, wholes: Whole[], stands: Side, workOn: (line: Line) => Work): boolean {
  // Of two copies one is enough. Letters stay with those before them.
  const anchors: (Place | null)[] = [];
  // Who moved what stands before it. What they took out on the way goes there too, if it stays.
  let mover: Side | null = null;
  for (const { unit, at } of old) {
    const moved = [at[stands], at[other(stands)]].filter((place): place is Place => place !== null && place.line !== line && place.line.text !== null)
      .sort((a, b) => Number(b.unit.now !== null) - Number(a.unit.now !== null));
    const last = anchors.findLast((place) => place !== null)?.line;
    const anchor = moved.find((place) => place.line === last) ?? moved[0];
    if (anchor) mover = anchor === at.mine ? 'mine' : 'theirs';
    else if (mover && at[mover]) mover = null;
    anchors.push(anchor ?? (line.text && !mover ? { line, unit } : null));
  }
  const after = (at: number) => anchors.slice(at).find((place) => place !== null) ?? null;

  let fits = true;
  let cursor: Place | null = null;
  const out = ({ line: where, unit }: Place) => { if (unit.now) workOn(where).out.add(unit.index); };
  const mark = ({ line: where, unit }: Place, marks: Marks) => {
    if (!sameMarks(marks, unit.now!.marks)) workOn(where).mark.set(unit.index, { ...Object.fromEntries(Object.keys(unit.now!.marks).map((name) => [name, null])), ...marks });
  };
  const put = (letter: Letter, at: number, place: Place | null = null) => {
    const next = after(at);
    const [where, index] = place ? [place.line, place.unit.index] : cursor ? [cursor.line, cursor.unit.index + 1] : next ? [next.line, next.unit.index] : [line, line.units.length];
    if (!where.text) { if (letter.char.trim()) fits = false; return; }
    const { put: all } = workOn(where);
    all.set(index, [...(all.get(index) ?? []), letter]);
  };

  /** What was put in at one place: one side's and then the other's, what ends a word before what begins one. */
  const inOrder = (at: number): Fresh[] => {
    const here = fresh.filter(({ gap }) => gap === at);
    const sides = SIDES.map((side) => here.filter((one) => one.side === side)).filter((own) => own.length);
    if (sides.length < 2) return here;
    const rank = (own: Fresh[]) => Number(wordy(said(own.at(-1))) && wordy(old[at]?.char)) - Number(wordy(said(own[0])) && wordy(old[at - 1]?.char));
    const [one, two] = sides as [Fresh[], Fresh[]];
    const order = rank(one) - rank(two) || (one[0]!.place.line === two[0]!.place.line ? one[0]!.place.unit.index - two[0]!.place.unit.index : 0);
    return order > 0 ? [...two, ...one] : [...one, ...two];
  };
  for (let at = 0; at <= old.length; at += 1) {
    for (const one of inOrder(at)) {
      const { place, side } = one;
      const whole = wholes.find((spot) => spot.put.has(one));
      const next = after(at);
      const here: boolean = place.unit.now !== null && ((!cursor && !next) || (place.line === cursor?.line && place.unit.index > cursor.unit.index) || (place.line === next?.line && place.line !== cursor?.line));
      if (whole && whole.side !== side) out(place);
      else if (here) { if (whole) mark(place, place.unit[side]!.marks); cursor = place; } else { out(place); put(place.unit[side]!, at); }
    }
    if (at === old.length) break;
    const { at: places, unit } = old[at]!;
    const whole = wholes.find(({ from, to }) => at >= from && at < to);
    const remains = whole ? places[whole.side] !== null : places.mine !== null && places.theirs !== null;
    const anchor = anchors[at]!;
    for (const place of [{ line, unit }, places.mine, places.theirs]) if (place && place.unit !== anchor?.unit) out(place);
    const [first, second] = [places[whole?.side ?? stands], places[other(whole?.side ?? stands)]];
    const marks = (whole || !second || !first ? first ?? second : null)?.unit[first ? whole?.side ?? stands : other(whole?.side ?? stands)]?.marks
      // What only moved keeps what either of them marked in it.
      ?? { ...second?.unit[other(stands)]!.marks, ...first?.unit[stands]!.marks };
    if (remains && !anchor?.unit.now) put({ char: old[at]!.char, marks }, at, anchor);
    else if (!remains && anchor) out(anchor);
    // What was around it may have gone with what the other one took out.
    else if (remains && (whole || first!.unit !== second!.unit)) mark(anchor!, marks);
    if (anchor) cursor = anchor;
  }
  return fits;
}

/** Does the work on a line, in as few steps as it takes. */
function carryOut(text: Y.XmlText, units: Unit[], { out, put, mark }: Work): void {
  const steps: { retain?: number; delete?: number; insert?: string; attributes?: Marks }[] = [];
  const step = (kind: 'retain' | 'delete', attributes?: Marks) => {
    const last = steps.at(-1);
    if (last?.[kind] && sameMarks(last.attributes, attributes)) last[kind] += 1;
    else steps.push({ [kind]: 1, ...(attributes ? { attributes } : {}) });
  };
  for (let index = 0; index <= units.length; index += 1) {
    for (const { char, marks } of put.get(index) ?? []) {
      const last = steps.at(-1);
      if (last?.insert !== undefined && sameMarks(last.attributes, marks)) last.insert += char;
      else steps.push({ insert: char, attributes: { ...marks } });
    }
    if (units[index]?.now) step(out.has(index) ? 'delete' : 'retain', out.has(index) ? undefined : mark.get(index));
  }
  while (steps.at(-1)?.retain && !steps.at(-1)!.attributes) steps.pop();
  if (steps.length) text.applyDelta(steps);
}

/** As Tiptap calls them, or ProseMirror. */
const LISTS = /^(?:bullet_?list|ordered_?list|task_?list|list_?item|task_?item|blockquote)$/iu;
/** Takes out a block that nothing is left of, and the list it was all of. */
function clear(text: Y.XmlText): void {
  let block = text.parent;
  if (!(block instanceof Y.XmlElement) || block.length > 1) return;
  while (block.parent instanceof Y.XmlElement && LISTS.test(block.parent.nodeName) && block.parent.length === 1) block = block.parent;
  const box = block.parent as Y.XmlFragment | null;
  if (box && !(box instanceof Y.XmlElement && !LISTS.test(box.nodeName)) && box.length > 1) box.delete(box.toArray().indexOf(block as Y.XmlElement), 1);
}

/**
 * Brings together what two made of one text apart.
 * `mine`, `theirs`: the text as each side had it, whole, before they heard of each other.
 * `came`: all that theirs lacks, as it is sent. It may hold what was written since.
 * `stands`: whose words stand where both rewrote the same ones.
 * `field`: the name of the fragment the text is in.
 */
export function reconcile(mine: Uint8Array, theirs: Uint8Array, came: Uint8Array, stands: Side, { field = 'default', choose }: {
  field?: string;
  choose?: (letters: Y.ID[]) => { side: Side; by: string };
} = {}): Reconciled {
  // Mine as well, since what came has forgotten what was written in a line that is gone.
  const docs = [docOf([mine]), docOf([theirs]), docOf([theirs, mine, came], false)] as const;
  const [a, b, c] = docs;
  const done = (found: Reconciled) => { for (const doc of docs) doc.destroy(); return found; };
  // Something before it has not come yet.
  if (c.store.pendingStructs) return done({ change: null, wished: null, left: false });
  const [knownA, knownB] = [a, b].map((doc) => Y.decodeStateVector(Y.encodeStateVector(doc))) as [Map<number, number>, Map<number, number>];
  const knows = (known: Map<number, number>, { client, clock }: Y.ID) => clock < (known.get(client) ?? 0);
  const [linesA, linesB, linesC] = [linesOf(a, field), linesOf(b, field), linesOf(c, field)];
  const named = namedIn([mine, came]);

  const lines = new Map<string, Line>();
  for (const name of new Set([...linesC.keys(), ...linesA.keys(), ...linesB.keys(), ...goneFrom(c)])) {
    const [textA, textB, textC] = [linesA.get(name), linesB.get(name), linesC.get(name) ?? goneLine(c, name)];
    const [inA, inB, inC] = [textA, textB, textC].map((text) => (text ? lettersOf(text) : undefined));
    if (inA === null || inB === null || inC === null) continue;
    const units: Unit[] = [];
    const [client, clock] = name.split(':').map(Number) as [number, number];
    const [ofA, ofB] = [knownA, knownB].map((known) => knows(known, { client, clock }));
    let previous: Unit | undefined;
    for (const { id, was } of (inC ?? inA ?? inB)!.order) {
      const key = nameOf(id);
      const [first, second, now] = [inA?.there.get(key) ?? null, inB?.there.get(key) ?? null, inC?.there.get(key) ?? null];
      const [atA, atB] = [knows(knownA, id), knows(knownB, id)];
      // Written or taken out here since: mine as well.
      // Only letters typed after the snapshot can continue the other writer's new word.
      // The Yjs origin can be a deleted letter between the two visible ones.
      const follows = !atA && !atB && now && previous?.theirs && !previous.mine && !previous.base;
      const theirsHere = follows ? now : second;
      const my = follows ? null : !atA && !atB ? now : first && !now && (second || (!atB && (linesC.has(name) || textB || !ofB))) ? null : first;
      const dead = !my && !theirsHere;
      if (!dead || (atA && atB)) units.push({ id, index: units.length, mine: my, theirs: theirsHere, now, base: atA && atB && !dead, dead, was, seen: !atA && !now && second !== null && !(ofA && !textA) && named(id) });
      if (now) previous = units.at(-1);
    }
    lines.set(name, { text: linesC.get(name) ?? null, units, both: ofA! && ofB! });
  }

  const right = new Map<Line, Work>();
  const workOn = (all: Map<Line, Work>) => (line: Line) => { if (!all.has(line)) all.set(line, { out: new Set(), put: new Map(), mark: new Map() }); return all.get(line)!; };
  let left = false;
  const authors = new Set<string>();
  const plans: { strand: Strand; won: Whole[]; lost: Map<Whole, string> }[] = [];
  for (const strand of strandsOf([...lines.values()])) {
    const won: Whole[] = [];
    const lost = new Map<Whole, string>();
    for (const knot of knots(strand, [...spotsOf(strand, 'mine'), ...spotsOf(strand, 'theirs')])) {
      const all = { from: Math.min(...knot.map(({ from }) => from)), to: Math.max(...knot.map(({ to }) => to)), put: knot.flatMap(({ put }) => put) };
      const { side, by } = choose?.(all.put.filter((one) => one.side === 'theirs').map((one) => one.place.unit.id)) ?? { side: stands, by: '' };
      const says = reads(strand, { ...all, side }, side);
      const gives = reads(strand, { ...all, side: other(side) }, other(side));
      const whole = { ...all, put: new Set(all.put), side };
      won.push(whole);
      if (!contains(says, gives)) {
        lost.set(whole, by);
        authors.add(by);
      }
    }
    if (!layOut(strand, won, stands, workOn(right))) left = true;
    plans.push({ strand, won, lost });
  }

  const carry = (all: Map<Line, Work>): Uint8Array | null => {
    const doc = docOf([theirs, came]);
    const texts = linesOf(doc, field);
    const change = changeIn(doc, () => doc.transact(() => {
      for (const [name, line] of lines) {
        const work = line.text && all.get(line);
        if (!work) continue;
        carryOut(texts.get(name)!, line.units, work);
        if (!line.both && work.out.size && !texts.get(name)!.length) clear(texts.get(name)!);
      }
    }));
    const whole = all === right ? change : Y.encodeStateAsUpdate(doc);
    doc.destroy();
    return whole;
  };
  const alternatives = new Map<string, Uint8Array>();
  for (const author of authors) {
    const wished = new Map<Line, Work>();
    for (const { strand, won, lost } of plans) {
      const choices = won.map((whole) => lost.get(whole) === author ? { ...whole, side: other(whole.side) } : whole);
      if (!layOut(strand, choices, stands, workOn(wished))) left = true;
    }
    alternatives.set(author, carry(wished)!);
  }
  return done({ change: carry(right), wished: alternatives.get('') ?? null, ...(choose ? { alternatives } : {}), left });
}
