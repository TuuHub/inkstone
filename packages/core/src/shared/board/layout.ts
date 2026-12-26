// What has to move along when something else does: a label with its box, and an
// arrow with the shapes it joins. No text is measured here, only guessed.

import { add, boxOf, centerOf, middleOf, outline, type Point, sub, turned } from './geometry.ts';
import type { Element } from './scene.ts';

const random = () => crypto.getRandomValues(new Uint32Array(1))[0]! >>> 1;
export const newNumber = random;
/** Said to be another one than it was, which is how Excalidraw tells which of two to keep. */
export const stamped = (element: Element, version: number, now = Date.now()): Element => ({ ...element, version: version + 1, versionNonce: random(), updated: now });

/** Excalidraw's fonts by number: name, units in an em, ascender, descender, line height. */
export const FONTS: Record<number, [string, number, number, number, number]> = {
  1: ['Virgil', 1000, 886, -374, 1.25], 2: ['Helvetica', 2048, 1577, -471, 1.15], 3: ['Cascadia', 2048, 1900, -480, 1.2],
  5: ['Excalifont', 1000, 886, -374, 1.25], 6: ['Nunito', 1000, 1011, -353, 1.35], 7: ['Lilita One', 1000, 923, -220, 1.15],
  8: ['Comic Shanns', 1000, 750, -250, 1.25], 9: ['Liberation Sans', 2048, 1854, -434, 1.15],
};

// Characters that take a whole em: Chinese, Japanese, Korean, full width forms and emoji.
const WIDE = /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6\u{1f300}-\u{1faff}\u{20000}-\u{3fffd}]/u;
const ems = (char: string) => (WIDE.test(char) ? 1 : 'MWmw@%'.includes(char) ? 0.85 : 0.6);
const emsOf = (text: string, from = 0) => [...text].reduce((sum, char) => sum + ems(char), from);
export const widthOf = (line: string, fontSize: number) => emsOf(line) * fontSize;
/** The widest of many, which may be more than `Math.max` can be handed at once. */
const widest = (lines: string[], fontSize: number) => lines.reduce((most, line) => Math.max(most, widthOf(line, fontSize)), 0);

/** What may not be broken: a word, or one wide character. */
const words = (line: string) => line.match(new RegExp(`${WIDE.source}|\\s+|(?:(?!${WIDE.source})\\S)+`, 'gu')) ?? [];

export function wrap(text: string, most: number, fontSize: number): string {
  return text.split('\n').flatMap((line) => {
    if (widthOf(line, fontSize) <= most) return [line];
    const lines = [''];
    // In ems, with and without the space at its end. Counted on as the line grows:
    // measuring all of it for each word takes seconds for a long text.
    let [all, solid] = [0, 0];
    for (const word of words(line)) {
      const space = !word.trim();
      const grown = emsOf(word, all);
      if ((space ? solid : grown) * fontSize <= most) {
        lines[lines.length - 1] += word;
        all = grown;
        if (!space) solid = all;
      } else if (space) continue;
      else if (widthOf(word, fontSize) <= most) {
        lines.push(word);
        all = solid = emsOf(word);
      }
      // A word longer than a line is broken where the line ends.
      else for (const char of word) {
        if (lines.at(-1) && (all + ems(char)) * fontSize > most) {
          lines.push(char);
          all = ems(char);
        } else {
          lines[lines.length - 1] += char;
          all += ems(char);
        }
        solid = all;
      }
    }
    return lines.filter(Boolean).map((one) => one.trimEnd());
  }).join('\n');
}

export function sizeOf(text: string, fontSize: number, lineHeight: number): { width: number; height: number } {
  const lines = text.split('\n');
  return { width: Math.ceil(widest(lines, fontSize)), height: lines.length * fontSize * lineHeight };
}

/** Room for a label inside a shape of this width or height, and the other way round, as Excalidraw has it. */
export const inner = (type: string, outer: number) => (type === 'ellipse' ? Math.round((outer / 2) * Math.SQRT2) : type === 'diamond' ? Math.round(outer / 2) : outer) - 10;
export const outer = (type: string, room: number) => Math.ceil(type === 'ellipse' ? (room + 10) * Math.SQRT2 + 1 : type === 'diamond' ? (room + 10) * 2 + 1 : room + 10);

/** A label wrapped and put where it belongs. A box too small for it is made larger. */
export function fit(box: Element, label: Element): { box: Element; label: Element } {
  const fontSize = label.fontSize ?? 20;
  const lineHeight = label.lineHeight ?? 1.15;
  const said = label.originalText ?? label.text ?? '';
  if (box.type === 'arrow') {
    const text = wrap(said, Math.max(box.width * 0.7, fontSize * 11), fontSize);
    const size = sizeOf(text, fontSize, lineHeight);
    const [x, y] = middleOf(box);
    return { box, label: { ...label, ...size, text, x: x - size.width / 2, y: y - size.height / 2, angle: 0 } };
  }
  let { width, height } = box;
  const longest = Math.min(widest(said.split('\n').flatMap(words), fontSize), 360);
  if (longest > inner(box.type, width)) width = outer(box.type, longest);
  const text = wrap(said, inner(box.type, width), fontSize);
  const size = sizeOf(text, fontSize, lineHeight);
  if (size.height > inner(box.type, height)) height = outer(box.type, size.height);
  const grown = width === box.width && height === box.height ? box : { ...box, width, height };
  // Where the room begins: further in for a round or a pointed shape.
  const inset = box.type === 'ellipse' ? (1 - Math.SQRT2 / 2) / 2 : box.type === 'diamond' ? 0.25 : 0;
  const place = (align: string | undefined, from: number, span: number, room: number, taken: number) =>
    from + span * inset + 5 + (align === 'left' || align === 'top' ? 0 : align === 'right' || align === 'bottom' ? room - taken : (room - taken) / 2);
  return {
    box: grown,
    label: {
      ...label, ...size, text,
      x: place(label.textAlign, box.x, width, inner(box.type, width), size.width),
      y: place(label.verticalAlign, box.y, height, inner(box.type, height), size.height),
      angle: box.angle ?? 0,
    },
  };
}

/** Right angles from one shape to another, leaving each by the side that faces the other. */
function elbow(from: Point, to: Point, start: Element | undefined, end: Element | undefined) {
  const [a, b] = [start ? centerOf(start) : from, end ? centerOf(end) : to];
  const [dx, dy] = sub(b, a);
  const flat = Math.abs(dx) / ((start?.width ?? 0) + (end?.width ?? 0) || 1) >= Math.abs(dy) / ((start?.height ?? 0) + (end?.height ?? 0) || 1);
  const side = (shape: Element, sign: number, gap: number): Point => {
    const [x, y] = centerOf(shape);
    return flat ? [x + sign * (shape.width / 2 + gap), y] : [x, y + sign * (shape.height / 2 + gap)];
  };
  const way = Math.sign(flat ? dx : dy) || 1;
  const p = start ? side(start, way, 5) : from;
  const q = end ? side(end, -way, 5) : to;
  const [mx, my] = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
  const points: Point[] = Math.abs(flat ? p[1] - q[1] : p[0] - q[0]) < 1 ? [p, q] : flat ? [p, [mx, p[1]], [mx, q[1]], q] : [p, [p[0], my], [q[0], my], q];
  // Excalidraw takes no share of exactly a half.
  const share = (n: number) => (Math.abs(n - 0.5) < 1e-4 ? 0.5001 : n);
  const fixed = (shape: Element, sign: number): [number, number] => {
    const [x, y] = side(shape, sign, 0);
    return [share((x - shape.x) / (shape.width || 1)), share((y - shape.y) / (shape.height || 1))];
  };
  return { points, start: start && fixed(start, way), end: end && fixed(end, -way) };
}

/** An arrow drawn anew between the borders of what it joins. Points between its ends stay where they are. */
export function routed(arrow: Element, byId: Map<string, Element>): Element {
  const start = byId.get(arrow.startBinding?.elementId ?? '');
  const end = byId.get(arrow.endBinding?.elementId ?? '');
  if ((!start && !end) || !arrow.points || arrow.points.length < 2) return arrow;
  const around = centerOf(arrow);
  let points = arrow.points.map((p) => turned(add([arrow.x, arrow.y], p), around, arrow.angle ?? 0));
  const last = points.length - 1;
  let fixed: ReturnType<typeof elbow> | null = null;
  if (arrow.elbowed) {
    fixed = elbow(points[0]!, points[last]!, start, end);
    points = fixed.points;
  } else {
    const first = points.length > 2 ? points[1]! : end ? centerOf(end) : points[last]!;
    const before = points.length > 2 ? points[last - 1]! : start ? centerOf(start) : points[0]!;
    if (start) points[0] = outline(start, first, arrow.startBinding?.gap ?? 5);
    if (end) points[last] = outline(end, before, arrow.endBinding?.gap ?? 5);
  }
  const [x, y] = points[0]!;
  const [left, top, right, bottom] = boxOf(points);
  // Aimed at the middle of its shape, which is what a focus of 0 says.
  const binding = (was: Element['startBinding'], at: [number, number] | undefined) => (was ? { ...was, focus: 0, ...(at ? { fixedPoint: at } : {}) } : null);
  return {
    ...arrow, x, y, angle: 0,
    width: right - left,
    height: bottom - top,
    points: points.map((p) => sub(p, [x, y])),
    startBinding: binding(arrow.startBinding, fixed?.start),
    endBinding: binding(arrow.endBinding, fixed?.end),
    ...(arrow.elbowed ? { fixedSegments: null, startIsSpecial: null, endIsSpecial: null } : {}),
  };
}
