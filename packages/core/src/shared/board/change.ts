// A board as an agent reads and changes it: each thing by its id, in a few words.
// What is not spoken of stays exactly as it was.

import { boxOf, centerOf, linear, middleOf, ownBox } from './geometry.ts';
import { fit, FONTS, inner, newNumber, outer, routed, sizeOf, stamped, wrap } from './layout.ts';
import { type Element, LIMITS, type Scene } from './scene.ts';

export interface Described {
  id: string;
  type: string;
  text?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  from?: string;
  to?: string;
  stroke?: string;
  fill?: string;
  frame?: string;
}
export interface Setting { id: string; text?: string; x?: number; y?: number; width?: number; height?: number; stroke?: string; fill?: string }
export interface Addition extends Omit<Setting, 'id'> { type: 'rectangle' | 'ellipse' | 'diamond' | 'text' | 'arrow'; id?: string; from?: string; to?: string }
export interface Changes { remove?: string[]; add?: Addition[]; set?: Setting[] }

/** Changes that cannot be made. What it says is for whoever asked. */
export class BadChange extends Error {}

const INK = '#1e1e1e';
const SHAPES = ['rectangle', 'ellipse', 'diamond'];
const HOLDS_TEXT = [...SHAPES, 'arrow'];
const JOINABLE = [...SHAPES, 'text', 'image', 'frame', 'iframe', 'embeddable'];
const COLOUR = /^(#([\da-f]{3}){1,2}|#[\da-f]{8}|[a-z]+)$/iu;

/** The label of each thing that has one, by the id of the thing. */
const labelsOf = (elements: Element[]) => {
  const byId = new Map(elements.map((e) => [e.id, e]));
  return new Map(elements.filter((e) => e.type === 'text' && byId.has(e.containerId ?? '')).map((e) => [e.containerId!, e]));
};

export function describeScene(scene: Scene): Described[] {
  const elements = scene.elements.filter((e) => !e.isDeleted);
  const labels = labelsOf(elements);
  const hidden = new Set([...labels.values()].map((label) => label.id));
  return elements.filter((e) => !hidden.has(e.id)).map((e) => {
    const [left, top, right, bottom] = ownBox(e);
    const said = e.type === 'text' ? e : labels.get(e.id);
    const text = said ? said.originalText ?? said.text : e.name;
    const [from, to] = [e.startBinding?.elementId, e.endBinding?.elementId];
    return {
      id: e.id,
      type: e.type,
      ...(text ? { text } : {}),
      x: Math.round(left),
      y: Math.round(top),
      width: Math.round(right - left),
      height: Math.round(bottom - top),
      ...(from ? { from } : {}),
      ...(to ? { to } : {}),
      ...(e.strokeColor && e.strokeColor !== INK ? { stroke: e.strokeColor } : {}),
      ...(e.backgroundColor && e.backgroundColor !== 'transparent' ? { fill: e.backgroundColor } : {}),
      ...(e.frameId ? { frame: e.frameId } : {}),
    };
  });
}

const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
/** The next of Excalidraw's indices, which keep the order of what is on a board. */
export function indexAfter(key: string | null): string {
  if (!key) return 'a0';
  const head = key.charCodeAt(0);
  // An index of another kind is made longer, which also puts it further on.
  if (head < 97 || head >= 122) return `${key}V`;
  const digits = key.slice(1, head - 95).split('');
  for (let i = digits.length - 1; i >= 0; i--) {
    const next = DIGITS[DIGITS.indexOf(digits[i]!) + 1];
    digits[i] = next ?? '0';
    if (next) return key[0] + digits.join('');
  }
  return String.fromCharCode(head + 1) + '0'.repeat(digits.length + 1);
}

function checked(said: Partial<Addition>, what: string) {
  for (const key of ['x', 'y', 'width', 'height'] as const) {
    const n = said[key];
    if (n !== undefined && !(typeof n === 'number' && Math.abs(n) <= 1e6 && (key === 'x' || key === 'y' || n >= 1))) throw new BadChange(`${what}: ${key} is out of range. It is a number, without quotes${key === 'x' || key === 'y' ? '' : ', and at least 1'}.`);
  }
  for (const key of ['stroke', 'fill'] as const) {
    if (said[key] !== undefined && !(typeof said[key] === 'string' && COLOUR.test(said[key]))) throw new BadChange(`${what}: ${key} is no colour. Give it as #rrggbb, a name or "transparent".`);
  }
  if (said.text !== undefined && typeof said.text !== 'string') throw new BadChange(`${what}: text is words in quotes.`);
  if (said.text !== undefined && said.text.length > 5000) throw new BadChange(`${what}: the text is too long. 5000 characters at most.`);
}

const SET = ['id', 'text', 'x', 'y', 'width', 'height', 'stroke', 'fill'];
/** What comes from outside need not be what its type says. What is not understood is not passed over. */
function shaped({ remove = [], add = [], set = [] }: Changes) {
  if (!Array.isArray(remove) || !remove.every((id) => typeof id === 'string')) throw new BadChange('remove is a list of ids.');
  for (const [name, list] of [['remove', remove], ['set', set]] as const) if (Array.isArray(list) && list.length > LIMITS.elements) throw new BadChange(`${name} is too long. ${LIMITS.elements} at most.`);
  for (const [name, list, takes] of [['add', add, [...SET, 'type', 'from', 'to']], ['set', set, SET]] as const) {
    if (!Array.isArray(list) || !list.every((one) => typeof one === 'object' && one !== null && !Array.isArray(one))) throw new BadChange(`${name} is a list, with an object for each thing.`);
    for (const one of list as object[]) {
      const strange = Object.keys(one).find((key) => !takes.includes(key));
      if (strange) throw new BadChange(`${name} knows nothing called "${strange}". It takes: ${takes.join(', ')}.`);
      for (const key of ['id', 'from', 'to'] as const) if (key in one && typeof (one as Partial<Addition>)[key] !== 'string') throw new BadChange(`${name}: ${key} is an id, in quotes.`);
      if (name === 'set' && !('id' in one)) throw new BadChange('Each thing in set needs the id of what it changes.');
    }
  }
}

export function changeScene(scene: Scene, changes: Changes, now = Date.now()): { scene: Scene; added: string[] } {
  shaped(changes);
  const { remove = [], add = [], set = [] } = changes;
  const before = new Map(scene.elements.filter((e) => !e.isDeleted).map((e) => [e.id, e]));
  if (before.size + add.length > LIMITS.elements) throw new BadChange(`A board holds at most ${LIMITS.elements} things.`);
  const all = new Map(before);
  const get = (id: string) => all.get(id)!;
  // Noted as they come, so that a large board is not looked through for every change.
  const tags = new Map([...labelsOf([...before.values()])].map(([box, label]) => [box, label.id]));
  const put = (e: Element) => {
    all.set(e.id, e);
    if (e.type === 'text' && e.containerId) tags.set(e.containerId, e.id);
  };
  const labelOf = (id: string) => {
    const tag = all.get(tags.get(id) ?? '');
    return tag?.containerId === id ? tag : undefined;
  };
  /** Ids of labels stand for the thing they are on. */
  const holder = (id: string) => (all.has(get(id)?.containerId ?? '') ? get(id).containerId! : id);

  const coming = new Set(add.map((one) => one.id));
  const going = new Set(remove);
  const unknown = [
    ...remove.filter((id) => !before.has(id)),
    ...[...set.map((one) => one.id), ...add.flatMap((one) => (one.type === 'arrow' ? [one.from, one.to] : []))]
      .filter((id) => id !== undefined && !coming.has(id) && (!before.has(id) || going.has(id))),
  ];
  if (unknown.length) throw new BadChange(`No element with id ${[...new Set(unknown)].join(', ')}. Read the board for the ids there are.`);

  // Taking away.
  const gone = new Set<string>();
  const drop = (id: string) => { all.delete(id); gone.add(id); };
  for (const id of remove) {
    const label = labelOf(id);
    if (label) drop(label.id);
    drop(id);
  }
  /** Nothing is to point at what is gone. */
  const forget = () => {
    for (const e of all.values()) {
      const bound = e.boundElements?.filter((one) => !gone.has(one.id));
      const lost = {
        ...(bound && bound.length !== e.boundElements!.length ? { boundElements: bound } : {}),
        ...(gone.has(e.startBinding?.elementId ?? '') ? { startBinding: null } : {}),
        ...(gone.has(e.endBinding?.elementId ?? '') ? { endBinding: null } : {}),
        ...(gone.has(e.frameId ?? '') ? { frameId: null } : {}),
      };
      if (Object.keys(lost).length) put({ ...e, ...lost });
    }
  };
  forget();

  // Adding. New ones look like what is there already.
  const there = [...before.values()];
  const fontFamily = there.findLast((e) => e.type === 'text' && FONTS[e.fontFamily!])?.fontFamily ?? 2;
  const lineHeight = FONTS[fontFamily]![4];
  const roughness = there.findLast((e) => e.type !== 'frame' && e.type !== 'text')?.roughness ?? 0;
  // A box with words on it, as against a lane or a backdrop, and the arrow drawn last: what a new one takes after.
  const labelled = labelsOf(there);
  const boxes = there.filter((e) => SHAPES.includes(e.type) && labelled.has(e.id) && e.strokeColor !== 'transparent');
  const boxLike = (type: string) => boxes.findLast((e) => e.type === type) ?? boxes.at(-1);
  const arrowLike = there.findLast((e) => e.type === 'arrow');
  const fontSize = labelled.get(boxes.at(-1)?.id ?? '')?.fontSize ?? there.findLast((e) => e.type === 'text')?.fontSize ?? 20;
  let index = there.reduce<string | null>((most, e) => (e.index && (!most || e.index > most) ? e.index : most), null);
  const rounded = (type: string) => (type === 'rectangle' ? { type: 3 } : type === 'diamond' || type === 'arrow' ? { type: 2 } : null);
  const made = (type: string, id: string, more: Partial<Element>): Element => {
    index = indexAfter(index);
    return {
      id, type, x: 0, y: 0, width: 0, height: 0, angle: 0, strokeColor: INK, backgroundColor: 'transparent', fillStyle: 'solid',
      strokeWidth: (arrowLike ?? boxes.at(-1))?.strokeWidth ?? 2, strokeStyle: 'solid', roughness, opacity: 100, groupIds: [], frameId: null, index,
      roundness: rounded(type),
      seed: newNumber(), version: 1, versionNonce: newNumber(), isDeleted: false, boundElements: [], updated: now, link: null, locked: false,
      ...more,
    };
  };
  const newId = () => [...crypto.getRandomValues(new Uint8Array(20))].map((n) => DIGITS[n % 62]).join('');
  const words = (text: string, containerId: string | null, more: Partial<Element>) => ({
    text, originalText: text, fontSize, fontFamily, lineHeight, containerId, autoResize: true,
    textAlign: containerId ? 'center' : 'left', verticalAlign: containerId ? 'middle' : 'top', ...more,
  });
  const relabel = (box: Element, label: Element) => {
    const done = fit(box, label);
    put(done.box);
    put(done.label);
  };
  /** Gives a thing a label. */
  const label = (box: Element, text: string, ink = box.strokeColor) => {
    const id = newId();
    // In the frame and the group of what it is on.
    const one = made('text', id, words(text, box.id, { strokeColor: ink, frameId: box.frameId ?? null, groupIds: box.groupIds ?? [] }));
    relabel({ ...box, boundElements: [...(box.boundElements ?? []), { type: 'text', id }] }, one);
  };

  const added: string[] = [];
  // Arrows last, so that they can join what is added with them.
  for (const one of add.toSorted((a, b) => Number(a.type === 'arrow') - Number(b.type === 'arrow'))) {
    const id = one.id ?? newId();
    const what = `Adding ${one.type} ${one.id ?? ''}`.trim();
    checked(one, what);
    if (all.has(id)) throw new BadChange(`${what}: there is already an element with the id ${id}.`);
    const look = { ...(one.stroke ? { strokeColor: one.stroke } : {}), ...(one.fill ? { backgroundColor: one.fill } : {}) };
    const [x, y] = [one.x ?? 0, one.y ?? 0];
    added.push(id);
    // One that was taken away and is made anew is not gone.
    gone.delete(id);
    if (one.type === 'arrow') {
      if (!one.from || !one.to) throw new BadChange(`${what}: an arrow needs "from" and "to".`);
      const [from, to] = [holder(one.from), holder(one.to)];
      if (from === to) throw new BadChange(`${what}: an arrow joins two different elements.`);
      for (const end of [from, to]) if (!JOINABLE.includes(get(end)?.type)) throw new BadChange(`${what}: no arrow can join ${end}.`);
      const [a, b] = [centerOf(get(from)), centerOf(get(to))];
      const arrow = routed(made('arrow', id, {
        ...look, x: a[0], y: a[1], points: [[0, 0], [b[0] - a[0], b[1] - a[1]]], lastCommittedPoint: null, elbowed: false,
        startBinding: { elementId: from, focus: 0, gap: 5 }, endBinding: { elementId: to, focus: 0, gap: 5 },
        startArrowhead: null, endArrowhead: arrowLike?.endArrowhead ?? 'arrow', ...(arrowLike && !one.stroke ? { strokeColor: arrowLike.strokeColor } : {}),
      }), all);
      put(arrow);
      for (const end of [from, to]) put({ ...get(end), boundElements: [...(get(end).boundElements ?? []), { type: 'arrow', id }] });
      if (one.text) label(arrow, one.text);
    } else if (one.type === 'text') {
      if (!one.text) throw new BadChange(`${what}: a text needs "text".`);
      const text = one.width ? wrap(one.text, one.width, fontSize) : one.text;
      const size = sizeOf(text, fontSize, lineHeight);
      put(made('text', id, words(text, null, { ...look, x, y, ...size, ...(one.width ? { width: one.width, autoResize: false } : {}), originalText: one.text })));
    } else if (SHAPES.includes(one.type)) {
      // As large as what it says asks for, unless a size is given.
      const wide = one.text ? sizeOf(wrap(one.text, 260, fontSize), fontSize, lineHeight) : { width: 0, height: 0 };
      const like = boxLike(one.type);
      const width = one.width ?? Math.max(like?.width ?? 160, outer(one.type, wide.width));
      const high = one.text ? sizeOf(wrap(one.text, inner(one.type, width), fontSize), fontSize, lineHeight).height : 0;
      const least = like?.type === one.type ? like.height : one.type === 'rectangle' ? 70 : 100;
      const taken = like ? { strokeColor: like.strokeColor, backgroundColor: like.backgroundColor, roundness: like.type === one.type ? like.roundness : rounded(one.type) } : {};
      const box = made(one.type, id, { ...taken, ...look, x, y, width, height: one.height ?? Math.max(least, outer(one.type, high)) });
      put(box);
      // Words in the colour of the words on the others, unless a colour was asked for.
      if (one.text) label(box, one.text, one.stroke ?? labelled.get(like?.id ?? '')?.strokeColor);
    } else throw new BadChange(`${what}: only rectangle, ellipse, diamond, text and arrow can be added.`);
  }

  // Changing.
  const shift = (e: Element, dx: number, dy: number) => put({ ...e, x: e.x + dx, y: e.y + dy });
  for (const said of set) {
    const id = holder(said.id);
    const what = `Changing ${said.id}`;
    checked(said, what);
    let e = get(id);
    if (!e) throw new BadChange(`No element with id ${said.id}.`);
    const old = e.strokeColor;
    e = { ...e, ...(said.stroke !== undefined ? { strokeColor: said.stroke } : {}), ...(said.fill !== undefined ? { backgroundColor: said.fill } : {}) };
    put(e);
    const tag = labelOf(id);
    if (tag && said.stroke !== undefined && tag.strokeColor === old) put({ ...tag, strokeColor: said.stroke });

    const [left, top, right, bottom] = ownBox(e);
    const [dx, dy] = [said.x === undefined ? 0 : said.x - Math.round(left), said.y === undefined ? 0 : said.y - Math.round(top)];
    const resized = (said.width !== undefined && said.width !== Math.round(right - left)) || (said.height !== undefined && said.height !== Math.round(bottom - top));
    if ((dx || dy || resized) && (e.startBinding || e.endBinding)) throw new BadChange(`${what}: it is held by what it joins. Move that instead.`);
    if (dx || dy) {
      shift(e, dx, dy);
      // A label goes with its box, and what is in a frame with the frame.
      const along = e.type === 'frame' ? [...all.values()].filter((one) => one.frameId === id) : [];
      // A label in a frame is found both ways, and is moved once.
      const too = new Set([...along, ...[id, ...along.map((a) => a.id)].flatMap((box) => labelOf(box) ?? [])].map((one) => one.id));
      for (const one of too) shift(get(one), dx, dy);
      e = get(id);
    }
    if (resized) {
      if (e.type === 'text') {
        if (said.height !== undefined) throw new BadChange(`${what}: the height of a text follows from what it says.`);
        const text = wrap(e.originalText ?? e.text!, said.width!, e.fontSize ?? 20);
        put({ ...e, text, height: sizeOf(text, e.fontSize ?? 20, e.lineHeight ?? lineHeight).height, width: said.width!, autoResize: false });
      } else {
        const width = said.width ?? e.width;
        const height = said.height ?? e.height;
        if (e.points) {
          const [across, down] = [said.width === undefined ? 1 : said.width / (right - left || 1), said.height === undefined ? 1 : said.height / (bottom - top || 1)];
          const points = e.points.map(([px, py]): [number, number] => [px * across, py * down]);
          const [l, t, r, b] = boxOf(points);
          // The left and the top of what is seen stay.
          put({ ...e, points, x: e.x + (left - e.x) * (1 - across), y: e.y + (top - e.y) * (1 - down), width: r - l, height: b - t });
        } else put({ ...e, width, height });
        const tagged = labelOf(id);
        if (tagged) relabel(get(id), tagged);
      }
      e = get(id);
    }

    if (said.text === undefined) continue;
    if (e.type === 'text') {
      if (!said.text) { drop(id); forget(); continue; }
      if (said.text === (e.originalText ?? e.text)) continue;
      const fontSize = e.fontSize ?? 20;
      const text = e.autoResize === false ? wrap(said.text, e.width, fontSize) : said.text;
      const size = sizeOf(text, fontSize, e.lineHeight ?? lineHeight);
      const width = e.autoResize === false ? e.width : size.width;
      // The side it is aligned to stays where it is.
      const x = e.x + (e.width - width) * (e.textAlign === 'center' ? 0.5 : e.textAlign === 'right' ? 1 : 0);
      put({ ...e, text, originalText: said.text, x, width, height: size.height });
    } else if (HOLDS_TEXT.includes(e.type)) {
      const tagged = labelOf(id);
      if (!said.text) {
        if (tagged) { drop(tagged.id); forget(); }
      } else if (!tagged) label(e, said.text);
      else if (said.text !== (tagged.originalText ?? tagged.text)) relabel(e, { ...tagged, originalText: said.text });
    } else if (e.type === 'frame') put({ ...e, name: said.text || null });
    else throw new BadChange(`${what}: a ${e.type} holds no text.`);
  }

  // Arrows go after what they join, and their labels after them.
  const moved = (id: string | undefined) => {
    const [was, is] = [before.get(id ?? ''), all.get(id ?? '')];
    return !!is && (!was || ['x', 'y', 'width', 'height', 'angle'].some((key) => was[key] !== is[key]));
  };
  for (const e of all.values()) {
    if (!linear(e)) continue;
    const reshaped = moved(e.id);
    if (moved(e.startBinding?.elementId) || moved(e.endBinding?.elementId)) put(routed(e, all));
    else if (!reshaped) continue;
    const tag = labelOf(e.id);
    if (!tag) continue;
    const [x, y] = middleOf(get(e.id));
    put({ ...tag, x: x - tag.width / 2, y: y - tag.height / 2 });
  }

  const elements = [...all.values()].map((e) => {
    const was = before.get(e.id);
    return !was || e === was || JSON.stringify(e) === JSON.stringify(was) ? was ?? e : stamped(e, was.version ?? 1, now);
  });
  return { scene: { ...scene, elements }, added };
}
