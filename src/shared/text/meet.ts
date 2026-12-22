// Two that wrote in one text apart, as when one of them had no line. Letters
// alone, brought together, all survive and may make a sentence that nobody
// wrote. Here each spot that both changed is one's or the other's, whole, and
// the other way of saying it is given back to be laid beside. What only moved,
// as when a paragraph is parted or becomes a heading, takes along what the
// other one did in it meanwhile.
//
// Every letter has a name of its own that both sides know it by, so there is
// no guessing which is which: what both had is what neither put in.

import * as Y from 'yjs';

import { holds, LETTER, stays } from '../merge.ts';

type Side = 'mine' | 'theirs';
type Marks = Record<string, unknown>;
interface Letter { char: string; marks: Marks }
/** One letter, and where it stands: null for a side where it does not. */
interface Unit {
  id: Y.ID;
  mine: Letter | null;
  theirs: Letter | null;
  now: Letter | null;
  /** Both had it before they parted. */
  base: boolean;
  /** Both know of it and neither has it any more. When it went, and what it was, is not said. */
  dead: boolean;
  /** What it was after all: see `remember`. */
  was?: Letter;
}
interface Line { text: Y.XmlText | null; units: Unit[]; /** The letters both had. */ base: Unit[] }
/** A stretch of what both had that one side made into something else. */
interface Spot { from: number; to: number; put: Unit[]; side: Side }

/** What to do at each place of a line, before it is done. */
interface Work { out: Set<number>; put: Map<number, Letter[]>; mark: Map<number, Marks> }

export interface Met {
  /** Goes on top of what came. */
  change: Uint8Array | null;
  /** The text with what gave way in place of what stands, when that says something else. */
  wished: Uint8Array | null;
  /** Something written has no place in either. */
  left: boolean;
}

const FIELD = 'default';
const sameMarks = (a: Marks = {}, b: Marks = {}) => JSON.stringify(a) === JSON.stringify(b);
const other = (side: Side): Side => (side === 'mine' ? 'theirs' : 'mine');
const idOf = ({ client, clock }: Y.ID) => `${client}:${clock}`;

function docOf(...updates: Uint8Array[]): Y.Doc {
  const doc = new Y.Doc();
  for (const update of updates) Y.applyUpdate(doc, update);
  return doc;
}

/** Every line there is, by its name. */
function linesOf(doc: Y.Doc): Map<string, Y.XmlText> {
  const all = new Map<string, Y.XmlText>();
  const walk = (box: Y.XmlFragment) => {
    for (const child of box.toArray()) {
      if (child instanceof Y.XmlText) all.set(idOf(child._item!.id), child);
      else if (child instanceof Y.XmlElement) walk(child);
    }
  };
  walk(doc.getXmlFragment(FIELD));
  return all;
}

/** The letters of a line with the marks on them, and the names of all there ever were. Null when something else than letters is in it. */
function lettersOf(text: Y.XmlText): { order: Y.ID[]; there: Map<string, Letter> } | null {
  const order: Y.ID[] = [];
  const there = new Map<string, Letter>();
  let marks: Marks = {};
  for (let item = text._start; item; item = item.right) {
    const { content, id: { client, clock } } = item;
    if (!item.deleted && content instanceof Y.ContentFormat) {
      const { [content.key]: _, ...rest } = marks;
      marks = content.value === null ? rest : { ...rest, [content.key]: content.value };
    } else if (!item.deleted && !(content instanceof Y.ContentString)) return null;
    else {
      for (let index = 0; index < item.length; index += 1) {
        const id = Y.createID(client, clock + index);
        order.push(id);
        if (!item.deleted) there.set(idOf(id), { char: (content as Y.ContentString).str[index]!, marks });
      }
    }
  }
  return { order, there };
}

// --- What each side did ------------------------------------------------------------------

/** Part of a word in a script that has spaces between them. */
const wordy = (char = '') => /[\p{L}\p{N}\p{M}'’_]/u.test(char) && !/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(char);
const charOf = (unit: Unit | undefined) => (unit?.mine ?? unit?.theirs ?? unit?.was)?.char;

/** What stands at a spot, or stood there. */
const insideOf = (line: Line, { from, to, put }: Spot): Unit[] => { const all = new Set([...line.base.slice(from, to), ...put]); return line.units.filter((unit) => all.has(unit)); };
/** How a spot reads on one side. */
const reads = (line: Line, spot: Spot, side = spot.side): string => insideOf(line, spot).map((unit) => unit[side]?.char ?? '').join('');

/** From one stretch both kept to the next. Whole words, and a letter that happens to match between two changes counts to them. */
function spotsOf(line: Line, side: Side): Spot[] {
  const found: Spot[] = [];
  let at = 0;
  let open: Spot | null = null;
  for (const unit of line.units) {
    if (unit.base ? unit[side] === null : unit[side] !== null) {
      if (!open) found.push(open = { from: at, to: at, put: [], side });
      if (unit.base) open.to = at + 1; else open.put.push(unit);
    } else if (unit.base) open = null;
    if (unit.base) at += 1;
  }
  const base = line.base.map(charOf);
  const joined: Spot[] = [];
  for (const spot of found) {
    const [begins, ends] = [spot.put[0]?.[side]?.char, spot.put.at(-1)?.[side]?.char];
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
function meets(line: Line, a: Spot, b: Spot): boolean {
  if (a.from < b.to && b.from < a.to) return true;
  const runs = (left: Spot, right: Spot) => left.to === right.from
    && LETTER.test(reads(line, left).slice(-1) || (charOf(line.base[left.from - 1]) ?? '')) && LETTER.test(reads(line, right).slice(0, 1) || (charOf(line.base[right.to]) ?? ''));
  return runs(a, b) || runs(b, a);
}

/** The spots of both sides that belong together because they cannot be told apart. */
function knots(line: Line, spots: Spot[]): Spot[][] {
  const groups: Spot[][] = [];
  for (const spot of spots) {
    const near = groups.filter((group) => group.some((one) => one.side !== spot.side && meets(line, one, spot)));
    for (const group of near) groups.splice(groups.indexOf(group), 1);
    groups.push([...near.flat(), spot]);
  }
  return groups.filter((group) => group.length > 1);
}

// --- What moved ------------------------------------------------------------------------------

/** A stretch one side took out here and put in somewhere else, letter for letter. */
interface Move { from: number; to: number; side: Side; home: Line; /** What was put in there. */ fresh: number[]; /** Where each letter of it stands there, as far as it does. */ at: (number | null)[] }

/** Less than this may be found anywhere by chance, unless it is all there is. */
const FEW = 4;
const MOST = 4_000_000;

function movesOf(line: Line, lines: Iterable<Line>, side: Side): Move[] {
  const found: Move[] = [];
  for (let from = 0; from < line.base.length; from += 1) {
    if (line.base[from]![side]) continue;
    let to = from;
    while (to < line.base.length && !line.base[to]![side]) to += 1;
    const chars = line.base.slice(from, to).map((unit) => charOf(unit)!);
    const dead = line.units.filter((unit) => unit.dead).length;
    let best: Move | null = null;
    let most = 0;
    for (const home of lines) {
      if (home === line || !home.text) continue;
      // What this side put in there, and the other one has never seen.
      const fresh = home.units.flatMap((unit, index) => (!unit.base && unit[side] && unit.now ? [index] : []));
      const there = fresh.map((index) => home.units[index]![side]!.char);
      if (!there.length || there.length * chars.length > MOST) continue;
      const kept = stays(chars, there);
      const count = kept.filter((at) => at !== null).length;
      const whole = count === chars.length && there.length <= count + dead;
      if (count <= most || count < chars.length * 0.6 || (!whole && chars.length < FEW)) continue;
      most = count;
      best = { from, to, side, home, fresh, at: kept.map((at) => (at === null ? null : fresh[at]!)) };
    }
    if (best) found.push(best);
    from = to;
  }
  return found;
}

/**
 * A letter one side took out of what the other moved is gone from both, and
 * neither says what it was. It still stands where it was moved to, though:
 * there it was put in with those around it in one stroke.
 */
function remember(line: Line, lines: Iterable<Line>, side: Side): void {
  for (const { from, to, home, fresh, at } of movesOf(line, lines, side)) {
    const idAt = (place: number) => home.units[fresh[place]!]?.id;
    const next = (one: Y.ID | undefined, two: Y.ID | undefined) => Boolean(one && two && one.client === two.client && one.clock + 1 === two.clock);
    for (let index = from; index <= to; index += 1) {
      const [before, after] = [index > from ? at[index - from - 1]! : null, index < to ? at[index - from]! : null];
      if ((index > from && before === null) || (index < to && after === null)) continue;
      let [first, last] = [before === null ? fresh.indexOf(after!) : fresh.indexOf(before) + 1, after === null ? fresh.indexOf(before!) : fresh.indexOf(after) - 1];
      if (before === null) while (next(idAt(first - 1), idAt(first))) first -= 1;
      if (after === null) while (next(idAt(last), idAt(last + 1))) last += 1;
      let one = true;
      for (let place = first; place <= last + 1; place += 1) if ((place > first || before !== null) && (place <= last || after !== null)) one &&= next(idAt(place - 1), idAt(place));
      const count = last - first + 1;
      if (count < 1 || !one) continue;
      const begin = index > 0 ? line.units.indexOf(line.base[index - 1]!) + 1 : 0;
      const end = index < line.base.length ? line.units.indexOf(line.base[index]!) : line.units.length;
      const gap = line.units.slice(begin, end);
      // Behind the last one it may as well have been written on with.
      if (after === null && !gap.some((unit) => unit[other(side)])) continue;
      const gone = gap.filter(({ dead }) => dead);
      if (gone.length >= count) for (let step = 0; step < count; step += 1) Object.assign(gone[step]!, { dead: false, base: true, was: home.units[fresh[first + step]!]![side] });
    }
  }
  line.base = line.units.filter(({ base }) => base);
}

/** Whether what the other side did is about what moved. */
const goesAlong = (line: Line, { from, to }: Move, spot: Spot) =>
  (spot.from < spot.to ? spot.from >= from && spot.to <= to : (spot.from > from && spot.from <= to) || (spot.from === 0 && from === 0 && !line.text));

// --- Bringing them together ---------------------------------------------------------------------

const newWork = (): Work => ({ out: new Set(), put: new Map(), mark: new Map() });
const putIn = (work: Work, at: number, letters: Letter[]) => { work.put.set(at, [...(work.put.get(at) ?? []), ...letters]); };

/** Has a spot read as `side` has it. */
function settle(line: Line, spot: Spot, side: Side, work: Work): void {
  for (const unit of insideOf(line, spot)) {
    const index = line.units.indexOf(unit);
    if (unit[side] && !unit.now) putIn(work, index, [unit[side]]);
    else if (!unit[side] && unit.now) work.out.add(index);
    // The marks around it may have gone with what the other one took out.
    else if (unit[side] && unit.now && !sameMarks(unit[side].marks, unit.now.marks)) work.mark.set(index, { ...Object.fromEntries(Object.keys(unit.now.marks).map((name) => [name, null])), ...unit[side].marks });
  }
}

/** Does at its new place what the other side did at the old one. False when that has changed there as well. */
function follow(line: Line, move: Move, spot: Spot, work: Work): boolean {
  const at = (index: number) => (index >= move.from && index < move.to ? move.at[index - move.from]! : null);
  const { side } = spot;
  const places = Array.from({ length: spot.to - spot.from }, (_, index) => at(spot.from + index));
  if (places.some((place, index) => place === null || (index > 0 && place !== places[index - 1]! + 1))) return false;
  const before = at(spot.from - 1);
  let next = places[0] ?? (before !== null ? before + 1 : at(spot.from));
  if (next === null) return false;
  for (const unit of insideOf(line, spot)) {
    if (!unit.base) putIn(work, next, [unit[side]!]);
    else {
      if (!unit[side]) work.out.add(next);
      next += 1;
    }
  }
  return true;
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

/**
 * Brings together what `mine` and `theirs` made of one text apart. `came` is
 * all that theirs lacks, as it is sent, and may hold what was written since.
 */
export function meet(mine: Uint8Array, theirs: Uint8Array, came: Uint8Array, stands: Side): Met {
  const nothing: Met = { change: null, wished: null, left: false };
  const [a, b, c] = [docOf(mine), docOf(theirs), docOf(theirs, came)];
  const [knownA, knownB] = [Y.decodeStateVector(Y.encodeStateVector(a)), Y.decodeStateVector(Y.encodeStateVector(b))];
  // Something before it has not come yet.
  if (c.store.pendingStructs) return nothing;
  const knows = (known: Map<number, number>, { client, clock }: Y.ID) => clock < (known.get(client) ?? 0);
  const [linesA, linesB, linesC] = [linesOf(a), linesOf(b), linesOf(c)];

  const lines = new Map<string, Line>();
  for (const name of new Set([...linesC.keys(), ...linesA.keys(), ...linesB.keys()])) {
    const [inA, inB, inC] = [linesA, linesB, linesC].map((all) => (all.has(name) ? lettersOf(all.get(name)!) : undefined));
    if (inA === null || inB === null || inC === null) continue;
    const units: Unit[] = [];
    for (const id of (inC ?? inA ?? inB)!.order) {
      const key = idOf(id);
      const [first, second, now] = [inA?.there.get(key) ?? null, inB?.there.get(key) ?? null, inC?.there.get(key) ?? null];
      const [atA, atB] = [knows(knownA, id), knows(knownB, id)];
      // Written or taken out here since: mine as well.
      const my = !atA && !atB ? now : first && !now && inC && (second || !atB) ? null : first;
      const dead = !my && !second;
      if (!dead || (atA && atB)) units.push({ id, mine: my, theirs: second, now, base: atA && atB && !dead, dead });
    }
    lines.set(name, { text: linesC.get(name) ?? null, units, base: units.filter(({ base }) => base) });
  }

  const [right, wished] = [new Map<Line, Work>(), new Map<Line, Work>()];
  const workOn = (all: Map<Line, Work>, line: Line) => { if (!all.has(line)) all.set(line, newWork()); return all.get(line)!; };
  let left = false;
  let wishes = false;
  for (const line of lines.values()) for (const side of ['mine', 'theirs'] as const) remember(line, lines.values(), side);
  for (const line of lines.values()) {
    const spots = { mine: spotsOf(line, 'mine'), theirs: spotsOf(line, 'theirs') };
    if (!spots.mine.length || !spots.theirs.length) continue;
    const moves = { mine: movesOf(line, lines.values(), 'mine'), theirs: movesOf(line, lines.values(), 'theirs') };
    const gone = new Set<Spot>();
    for (const side of ['mine', 'theirs'] as const) {
      for (const spot of spots[other(side)]) {
        const move = moves[side].find((one) => goesAlong(line, one, spot));
        if (!move) {
          // Thrown out there with all that was around it.
          if (!line.text && spot.put.some((unit) => unit[spot.side]!.char.trim())) left = true;
          continue;
        }
        gone.add(spot);
        for (const all of [right, wished]) {
          if (!follow(line, move, spot, workOn(all, move.home))) left = true;
          // It is no longer about anything here.
          for (const [index, unit] of line.units.entries()) if (unit.now && spot.put.includes(unit)) workOn(all, line).out.add(index);
        }
      }
    }
    if (!line.text) continue;
    for (const knot of knots(line, [...spots.mine, ...spots.theirs].filter((spot) => !gone.has(spot)))) {
      // What stands somewhere else by now must not come back here.
      const moved = knot.find((spot) => moves[spot.side].some(({ from, to }) => spot.from < to && from < spot.to))?.side;
      const side = moved ?? stands;
      const spot: Spot = { from: Math.min(...knot.map(({ from }) => from)), to: Math.max(...knot.map(({ to }) => to)), put: knot.flatMap(({ put }) => put), side };
      const lost = !holds(reads(line, spot), reads(line, spot, other(side)));
      settle(line, spot, side, workOn(right, line));
      settle(line, spot, lost && !moved ? other(side) : side, workOn(wished, line));
      if (lost && moved) left = true;
      else if (lost) wishes = true;
    }
  }

  const carry = (all: Map<Line, Work>): Uint8Array | null => {
    const doc = docOf(theirs, came);
    const before = Y.encodeStateVector(doc);
    const texts = linesOf(doc);
    let changed = false;
    doc.on('update', () => { changed = true; });
    doc.transact(() => { for (const [name, line] of lines) if (line.text && all.has(line)) carryOut(texts.get(name)!, line.units, all.get(line)!); });
    const update = changed ? (all === wished ? Y.encodeStateAsUpdate(doc) : Y.encodeStateAsUpdate(doc, before)) : null;
    doc.destroy();
    return update;
  };
  const met = { change: carry(right), wished: wishes ? carry(wished) : null, left };
  for (const doc of [a, b, c]) doc.destroy();
  return met;
}
