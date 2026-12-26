// Two have changed one board: whoever had it open, who is saving now ("mine"),
// and somebody else in the meantime ("theirs"). "base" is what both began with.
// Thing by thing, a side that left one alone yields to the side that did not.

import { centerOf, linear, middleOf } from './geometry.ts';
import { fit, routed, stamped } from './layout.ts';
import type { Element, Scene } from './scene.ts';

const same = (a: unknown, b: unknown): boolean => {
  if (a === b || (a ?? null) === (b ?? null)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  return Object.keys({ ...a, ...b }).every((key) => same((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]));
};

/** Said of every change, and nothing in itself. */
const COUNTS = ['version', 'versionNonce', 'updated', 'index'];
const without = (e: Element, keys: string[]) => Object.fromEntries(Object.entries(e).filter(([key]) => !keys.includes(key)));

/** What an element says of itself, leaving out what follows from something else being moved. */
function own(e: Element) {
  const drop = [...COUNTS, 'boundElements'];
  if (e.containerId) return without(e, [...drop, 'x', 'y', 'width', 'height', 'angle', 'text']);
  const { startBinding: start, endBinding: end } = e;
  if (!start && !end) return without(e, drop);
  // The ends of a held arrow follow what holds them. A bend between them was put there.
  const bends = e.elbowed ? [] : (e.points ?? []).slice(1, -1).map(([x, y]) => [Math.round(e.x + x), Math.round(e.y + y)]);
  return { ...without(e, [...drop, 'x', 'y', 'width', 'height', 'angle', 'points']), bends, startBinding: start?.elementId, endBinding: end?.elementId };
}

/** Excalidraw counts a version up with each change. */
const changed = (was: Element | undefined, is: Element | undefined) => (!was || !is ? was !== is
  : (was.version !== is.version || was.versionNonce !== is.versionNonce) && !same(without(was, COUNTS), without(is, COUNTS)));
const meant = (was: Element, is: Element) => !same(own(was), own(is));

const shapeOf = (e: Element | undefined) => e && [e.x, e.y, e.width, e.height, e.angle ?? 0].join(' ');
const byIds = (elements: Element[]) => new Map(elements.filter((e) => !e.isDeleted).map((e) => [e.id, e]));

/** In the order of whoever changed the order, with what only the other has after what it came after. */
function ordered(base: Map<string, Element>, mine: Map<string, Element>, theirs: Map<string, Element>, stays: (id: string) => boolean): string[] {
  const kept = (of: Map<string, Element>, within: Map<string, Element>) => [...of.keys()].filter((id) => within.has(id)).join(' ');
  const reordered = kept(mine, base) !== kept(base, mine);
  const [first, second] = reordered ? [mine, theirs] : [theirs, mine];
  const order = [...first.keys()].filter(stays);
  let after = -1;
  for (const id of second.keys()) {
    if (!stays(id)) continue;
    const at = order.indexOf(id);
    if (at >= 0) after = at;
    else {
      // Above what the first one added at the same place.
      let to = after + 1;
      while (to < order.length && !second.has(order[to]!)) to++;
      order.splice(to, 0, id);
      after = to;
    }
  }
  return order;
}

export function mergeElements(base: Element[], mine: Element[], theirs: Element[]): Element[] {
  const [b, m, t] = [byIds(base), byIds(mine), byIds(theirs)];
  const picked = new Map<string, Element>();
  /** Which side each one was taken from, to tell what it was drawn against. */
  const side = new Map<string, Map<string, Element>>();
  for (const id of new Set([...m.keys(), ...t.keys()])) {
    const [was, ours, other] = [b.get(id), m.get(id), t.get(id)];
    const both = changed(was, ours) && changed(was, other);
    const takeTheirs = !changed(was, ours) || (both && !!was && !!ours && !!other && !meant(was, ours) && meant(was, other));
    let element = takeTheirs ? other : ours;
    if (!element) continue;
    // Further on than either, so that a board that is open takes it.
    if (both && other && ours) element = stamped(element, Math.max(ours.version ?? 1, other.version ?? 1));
    picked.set(id, element);
    side.set(id, takeTheirs ? t : m);
  }

  const elements = ordered(b, m, t, (id) => picked.has(id)).map((id) => picked.get(id)!);
  const all = new Map(elements.map((e) => [e.id, e]));
  const get = (id: string | null | undefined) => all.get(id ?? '');
  const put = (e: Element) => all.set(e.id, e);

  // Nothing is to point at what did not stay, and a thing has one label.
  const labels = new Map<string, Element>();
  for (const e of elements) {
    if (e.type !== 'text' || !e.containerId) continue;
    const box = get(e.containerId);
    const first = labels.get(e.containerId);
    const listed = (of: Map<string, Element>) => !!of.get(e.containerId!)?.boundElements?.some((one) => one.id === e.id);
    if (!box) put({ ...e, containerId: null });
    else if (!first) labels.set(e.containerId, e);
    else {
      // Both gave it one: mine stays on it, and the other stands below.
      const [on, off] = listed(m) ? [e, first] : [first, e];
      labels.set(e.containerId, on);
      put({ ...off, containerId: null, textAlign: 'left', verticalAlign: 'top', x: box.x, y: box.y + box.height + 8, angle: 0 });
    }
  }
  for (const e of all.values()) {
    const lost = {
      ...(e.startBinding && !get(e.startBinding.elementId) ? { startBinding: null } : {}),
      ...(e.endBinding && !get(e.endBinding.elementId) ? { endBinding: null } : {}),
      ...(e.frameId && !get(e.frameId) ? { frameId: null } : {}),
    };
    if (Object.keys(lost).length) put({ ...e, ...lost });
  }

  /** Whether what it goes with is not as it was where this one was taken from. */
  const apart = (e: Element, from: string | null | undefined) => !!get(from) && shapeOf(get(from)) !== shapeOf(side.get(e.id)!.get(from!));
  // A label goes with its box, which may have to grow for it.
  for (const { id, containerId } of labels.values()) {
    const label = get(id)!;
    const box = get(containerId)!;
    if (linear(box)) continue;
    const was = side.get(id)!.get(box.id);
    if (side.get(id) === side.get(box.id) || (was && shapeOf(was) === shapeOf(box))) continue;
    if (was && was.width === box.width && was.height === box.height) {
      const [[x, y], [fromX, fromY]] = [centerOf(box), centerOf(was)];
      put({ ...label, x: label.x + x - fromX, y: label.y + y - fromY, angle: box.angle ?? 0 });
    } else {
      const done = fit(box, label);
      put(done.box);
      put(done.label);
    }
  }
  for (const e of elements) {
    if (!linear(e)) continue;
    if (apart(e, e.startBinding?.elementId) || apart(e, e.endBinding?.elementId)) put(routed(get(e.id)!, all));
    const label = labels.get(e.id);
    if (!label) continue;
    const arrow = get(e.id)!;
    if (side.get(label.id) === side.get(e.id) && arrow === picked.get(e.id)) continue;
    const [x, y] = middleOf(arrow);
    put({ ...get(label.id)!, x: x - label.width / 2, y: y - label.height / 2 });
  }

  // Each thing names what is on it and what is joined to it.
  const on = new Map<string, { id: string; type: string }[]>();
  for (const e of all.values()) {
    for (const [at, type] of [[e.containerId, 'text'], [e.startBinding?.elementId, 'arrow'], [e.endBinding?.elementId, 'arrow']] as const) {
      if (at && !on.get(at)?.some((one) => one.id === e.id)) on.set(at, [...(on.get(at) ?? []), { id: e.id, type }]);
    }
  }
  for (const e of all.values()) {
    const due = on.get(e.id) ?? [];
    const had = e.boundElements ?? [];
    const bound = [...had.filter((one) => due.some((d) => d.id === one.id)), ...due.filter((d) => !had.some((one) => one.id === d.id))];
    if (!same(bound.map((one) => one.id), had.map((one) => one.id))) put({ ...e, boundElements: bound });
  }

  // An index out of order is left for Excalidraw to give anew.
  let last = '';
  return elements.map(({ id }) => {
    let e = all.get(id)!;
    const was = picked.get(id)!;
    if (e !== was) e = stamped(e, was.version ?? 1);
    if (e.index && e.index > last) last = e.index;
    else if (e.index) e = { ...e, index: null };
    return e;
  });
}

export function mergeScenes(base: Scene, mine: Scene, theirs: Scene): Scene {
  const elements = mergeElements(base.elements, mine.elements, theirs.elements);
  const used = new Set(elements.map((e) => e.fileId));
  const keys = Object.keys({ ...theirs.appState, ...mine.appState });
  return {
    ...theirs,
    elements,
    files: Object.fromEntries(Object.entries({ ...base.files, ...theirs.files, ...mine.files }).filter(([id]) => used.has(id))),
    appState: Object.fromEntries(keys.map((key) => [key, same(base.appState[key], mine.appState[key]) ? theirs.appState[key] : mine.appState[key]])),
  };
}
