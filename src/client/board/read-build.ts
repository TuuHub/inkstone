// From what was seen to things on a board: what is joined to what, which words belong where,
// and what moves together. All of it from where things are, as a person would tell.

import { area, away, boxOf, centre, contains, crossing, distance, halfway, inside, nearest, thin, toOutline, toSegment, union } from './read-geometry.ts';
import type { Box, Pt, Shape } from './read-geometry.ts';
import type { Head, LineMark, Look, Mark, PictureMark, ShapeMark, TextLine, TextMark } from './read-marks.ts';
import type { Kept, Skeleton } from './read.ts';

/** Helvetica, which the board has without fetching a letter. */
const FONT = 2;
const LINE_HEIGHT = 1.15;
/** How near the end of a line has to be to a shape to hold on to it. */
const REACH = 12;

/** Something that holds words and lines: a shape, or the room around one the board does not have. */
interface Node {
  id: string;
  at: number;
  shape: Shape;
  box: Box;
  /** What is seen of it: one shape, or the parts of a form the board does not have. */
  drawn: (ShapeMark | LineMark)[];
  /** Such a form takes hold of words and arrows through a box nobody sees. */
  proxy: boolean;
  parent: Node | null;
  /** Has other things with a place of their own in it, as a lane or a frame has. */
  frame: boolean;
  words: TextMark[];
  held: number;
  groups: string[];
}
interface Line {
  id: string;
  mark: LineMark;
  start: Node | null;
  end: Node | null;
  words: TextMark[];
  /** Where on the line its words were. */
  wordsAt?: Pt;
  groups: string[];
  parent: Node | null;
}
interface Loose { mark: TextMark | PictureMark; parent: Node | null; groups: string[] }

const pale = (colour: string) => !colour || /^#f[a-f]f[a-f]f[a-f]/.test(colour);

/** Width of words in the letters of the board. */
function measure() {
  const pen = document.createElement('canvas').getContext('2d')!;
  return (text: string, size: number) => {
    pen.font = `${size}px Helvetica, Segoe UI Emoji`;
    return pen.measureText(text).width;
  };
}

/** A small triangle or two short strokes at the end of a line are its arrowhead. */
function heads(marks: Mark[]): Mark[] {
  const lines = marks.filter((m): m is LineMark => m.kind === 'line' && !m.closed);
  const used = new Set<Mark>();
  for (const mark of marks) {
    if (mark.kind !== 'line' || Math.max(mark.box.w, mark.box.h) > 24) continue;
    const corners = mark.closed ? thin([...mark.points, mark.points[0]!], 0.5).slice(0, -1) : mark.points;
    if (corners.length !== 3 && !(mark.closed && corners.length === 4)) continue;
    const size = Math.max(mark.box.w, mark.box.h);
    let best: { line: LineMark; atEnd: boolean; far: number } | null = null;
    for (const line of lines) {
      if (line === mark || Math.max(line.box.w, line.box.h) <= size * 1.5) continue;
      for (const atEnd of [false, true]) {
        const end = atEnd ? line.points.at(-1)! : line.points[0]!;
        if (atEnd ? line.end : line.start) continue;
        const far = mark.closed ? away(end, mark.box) : distance(end, corners[1]!);
        if (far <= (mark.closed ? size * 0.6 : 3.5) && (!best || far < best.far)) best = { line, atEnd, far };
      }
    }
    if (!best) continue;
    const { line, atEnd } = best;
    const i = atEnd ? line.points.length - 1 : 0;
    if (mark.closed) {
      const before = line.points[atEnd ? i - 1 : 1]!;
      const tip = corners.reduce((a, b) => (distance(b, before) > distance(a, before) ? b : a));
      line.points[i] = tip;
    }
    const head: Head = !mark.closed ? 'arrow' : mark.look.fill && !pale(mark.look.fill) ? 'triangle' : 'triangle_outline';
    if (atEnd) line.end = head;
    else line.start = head;
    line.box = boxOf(line.points);
    used.add(mark);
  }
  return marks.filter((m) => !used.has(m));
}

/** A line broken in two near its middle: at a space, or between letters that need none. */
function halved(text: string): [string, string] | null {
  const places = [...text.matchAll(/ |(?<=[⺀-鿿])(?![，。、；：！？）])|(?<![（])(?=[⺀-鿿])/g)].map((m) => m.index);
  const at = places.filter((i) => i > 1 && i < text.length - 1).sort((a, b) => Math.abs(a - text.length / 2) - Math.abs(b - text.length / 2))[0];
  return at === undefined ? null : [text.slice(0, at).trim(), text.slice(at).trim()];
}

/** Where the board puts the words of a line: on its middle point. */
function spot(points: Pt[]): Pt {
  if (points.length % 2) return points[points.length >> 1]!;
  const i = points.length / 2;
  return { x: (points[i - 1]!.x + points[i]!.x) / 2, y: (points[i - 1]!.y + points[i]!.y) / 2 };
}

/**
 * The board has no say in where on a line its words are, only the middle point. Points that change
 * nothing about the line make the middle one the place where the words were.
 */
function wordsInTheMiddle(points: Pt[], at: Pt): Pt[] {
  if (distance(spot(points), at) < 24 && points.length % 2 === 0) return points;
  const { piece, on } = nearest(points, at);
  const before = points.slice(0, piece + 1);
  const after = points.slice(piece + 1);
  const between = (from: Pt, to: Pt, n: number) => Array.from({ length: n }, (_, i) => ({ x: from.x + ((to.x - from.x) * (i + 1)) / (n + 1), y: from.y + ((to.y - from.y) * (i + 1)) / (n + 1) }));
  const short = after.length - before.length;
  return [...before, ...between(before.at(-1)!, on, Math.max(0, short)), on, ...between(on, after[0]!, Math.max(0, -short)), ...after];
}

export function build(seen: Mark[], canvas: Box, lost: Set<string>): { elements: Skeleton[]; files: Record<string, Kept> } {
  const prefix = `svg-${Math.random().toString(36).slice(2, 8)}`;
  let count = 0;
  const id = (kind: string) => `${prefix}-${kind}${++count}`;
  const width = measure();
  let marks = heads(seen.sort((a, b) => a.at - b.at));

  // What is behind all of it: white goes, a colour stays where it is and is not in the way.
  const behind = marks.filter((m): m is ShapeMark => m.kind === 'shape' && m.shape === 'rectangle' && !m.look.stroke
    && m.box.w >= canvas.w * 0.96 && m.box.h >= canvas.h * 0.96);
  marks = marks.filter((m) => !behind.includes(m as ShapeMark));

  // A white patch under the words on a line is there to interrupt it, which the board does by itself.
  marks = marks.filter((m) => {
    if (m.kind !== 'shape' || m.look.stroke || !pale(m.look.fill) || m.box.h > 48) return true;
    const room = { x: m.box.x - 2, y: m.box.y - 2, w: m.box.w + 4, h: m.box.h + 4 };
    const written = marks.some((t) => t.kind === 'text' && contains(room, t.box, 3));
    const crossed = marks.some((l) => l.kind === 'line' && !l.closed && l.points.slice(1).some((b, i) => toSegment(centre(m.box), l.points[i]!, b) < m.box.h / 2 + 2));
    return !(written && crossed);
  });

  const nodes: Node[] = [];
  const lines: Line[] = [];
  const loose: Loose[] = [];
  for (const mark of marks) {
    const node = (shape: Shape, proxy: boolean, of: ShapeMark | LineMark) =>
      nodes.push({ id: id('s'), at: mark.at, shape, box: mark.box, drawn: [of], proxy, parent: null, frame: false, words: [], held: 0, groups: [] });
    if (mark.kind === 'shape') node(mark.shape, false, mark);
    else if (mark.kind === 'line') {
      if (mark.closed && mark.box.w >= 40 && mark.box.h >= 24) node('rectangle', true, mark);
      else lines.push({ id: id('l'), mark, start: null, end: null, words: [], groups: [], parent: null });
    } else loose.push({ mark, parent: null, groups: [] });
  }

  // A drum and its like: a body with an ellipse of the same width on its end is one thing.
  for (const body of [...nodes]) {
    if (body.shape !== 'rectangle' || !nodes.includes(body)) continue;
    const { box } = body;
    const lids = nodes.filter((lid) => lid !== body && lid.shape === 'ellipse' && !lid.proxy
      && Math.abs(lid.box.x - box.x) < 2 && Math.abs(lid.box.w - box.w) < 2 && lid.box.h < box.h * 0.8
      && (Math.abs(centre(lid.box).y - box.y) < 4 || Math.abs(centre(lid.box).y - box.y - box.h) < 4));
    if (!lids.length) continue;
    body.proxy = true;
    body.box = union([box, ...lids.map((lid) => lid.box)]);
    body.drawn.push(...lids.flatMap((lid) => lid.drawn));
    for (const lid of lids) nodes.splice(nodes.indexOf(lid), 1);
  }

  const smallest = (fits: (n: Node) => boolean) => nodes.filter(fits).sort((a, b) => area(a.box) - area(b.box))[0] ?? null;
  for (const node of nodes) {
    node.parent = smallest((other) => other !== node && contains(other.box, node.box, 1.5)
      && (area(other.box) > area(node.box) * 1.05 || (area(other.box) >= area(node.box) && other.at < node.at)));
  }

  // Lines take hold of the shapes their ends touch.
  for (const line of lines) {
    const { points, closed } = line.mark;
    if (closed) continue;
    const touched = (end: Pt, next: Pt): Node | null => {
      let best: { node: Node; score: number } | null = null;
      for (const node of nodes) {
        if (node.box.w < 14 || node.box.h < 14) continue;
        const far = toOutline(end, node.shape, node.box);
        // A line drawn within a shape, as a divider is, does not hold on to it.
        if (points.every((p) => toOutline(p, node.shape, node.box) < 2)) continue;
        const deep = far < -REACH && toOutline(next, node.shape, node.box) > 0 && area(node.box) < canvas.w * canvas.h * 0.08;
        if (far > REACH || (far < -REACH && !deep)) continue;
        // A line that runs right through a box and ends just past it is not joined to it.
        const long = distance(end, next);
        const back = Math.min(1, (far + 4) / (long || 1));
        if (far > 1 && inside({ x: end.x + (next.x - end.x) * back, y: end.y + (next.y - end.y) * back }, node.shape, node.box)) continue;
        const score = Math.abs(deep ? REACH : far) + area(node.box) / (canvas.w * canvas.h);
        if (!best || score < best.score) best = { node, score };
      }
      return best?.node ?? null;
    };
    line.start = touched(points[0]!, points[1]!);
    line.end = touched(points.at(-1)!, points.at(-2)!);
    if (line.start && line.start === line.end && points.length < 3) line.start = line.end = null;
    // Drawn from centre to centre under the boxes: it ends where it comes out of them.
    for (const [node, i, j] of [[line.start, 0, 1], [line.end, points.length - 1, points.length - 2]] as const) {
      if (node && toOutline(points[i]!, node.shape, node.box) < -4 && toOutline(points[j]!, node.shape, node.box) > 0) {
        const out = crossing(points[i]!, points[j]!, node.shape, node.box);
        const long = distance(out, points[j]!);
        points[i] = long > 2 ? { x: out.x + (points[j]!.x - out.x) / long, y: out.y + (points[j]!.y - out.y) / long } : out;
      }
    }
    line.mark.box = boxOf(points);
    if (line.start) line.start.held++;
    if (line.end) line.end.held++;
  }

  // A frame is a shape with things in it that are themselves boxes to take hold of.
  const written = (node: Node) => loose.some(({ mark }) => mark.kind === 'text' && contains(node.box, mark.box, 2));
  for (const node of nodes) {
    const parent = node.parent;
    if (!parent || node.box.w >= parent.box.w * 0.9 || node.box.h >= parent.box.h * 0.9) continue;
    if (node.held > 0 ? node.box.w >= 24 && node.box.h >= 16 : node.box.w >= 60 && node.box.h >= 32 && written(node) && area(parent.box) > area(node.box) * 2) parent.frame = true;
  }
  for (const node of nodes) if (node.frame) for (let up = node.parent; up; up = up.parent) up.frame = true;

  for (const item of loose) {
    const middle = centre(item.mark.box);
    item.parent = smallest((n) => away(middle, n.box) === 0 && toOutline(middle, n.shape, n.box) <= 1 && area(n.box) > area(item.mark.box) * 0.7);
  }
  for (const line of lines) line.parent = smallest((n) => line.mark.points.every((p) => toOutline(p, n.shape, n.box) <= 1.5));

  // Whose words are these?
  const free: Loose[] = [];
  const headings: { item: Loose; node: Node }[] = [];
  for (const item of loose) {
    const { mark, parent } = item;
    if (mark.kind !== 'text') { free.push(item); continue; }
    if (parent && !parent.frame) { parent.words.push(mark); continue; }
    const size = mark.lines[0]!.size;
    const heading = parent && (mark.box.y - parent.box.y < size * 1.6 || (mark.box.x - parent.box.x < size * 2 && mark.box.w < parent.box.w * 0.25));
    let best: { line: Line; score: number; on: Pt } | null = null;
    if (!mark.angle) for (const line of lines) {
      const { points, closed } = line.mark;
      if (closed || (!line.mark.start && !line.mark.end && !(line.start && line.end))) continue;
      // The place on the line beside the words, which has to be somewhere along its middle.
      const near = nearest(points, centre(mark.box));
      const on = near.share > 0.2 && near.share < 0.8 ? near.on : halfway(points);
      const far = Math.min(away(on, mark.box), away(spot(points), mark.box));
      const score = far + Math.abs(near.share - 0.5) * 4;
      if (far <= Math.max(10, size * 1.3) && (!best || score < best.score)) best = { line, score, on };
    }
    if (best) {
      best.line.words.push(mark);
      best.line.wordsAt = best.on;
    }
    else if (heading) headings.push({ item, node: parent });
    else free.push(item);
  }

  const groupOf = (members: { groups: string[] }[]) => {
    const group = id('g');
    for (const member of members) member.groups.push(group);
  };

  interface Label { text: string; fontSize: number; strokeColor: string; textAlign: 'left' | 'center' | 'right'; verticalAlign: 'top' | 'middle' | 'bottom'; opacity: number }
  /** The words of a shape as its own, or nothing when that would move them or make it grow. */
  function labelOf(node: Node): Label | null {
    const all = node.words.flatMap(({ lines: of }) => of).sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x);
    if (!all.length || node.words.some(({ angle }) => angle)) return null;
    // Pieces on one row become one line, unless they stand apart as columns do.
    const rows: TextLine[] = [];
    for (const next of all) {
      const row = rows.at(-1);
      if (row && Math.abs(centre(row.box).y - centre(next.box).y) < row.size * 0.6) {
        const [left, right] = row.box.x <= next.box.x ? [row, next] : [next, row];
        const gap = right.box.x - left.box.x - left.box.w;
        if (gap > row.size) return null;
        rows[rows.length - 1] = { ...left, text: `${left.text}${gap > row.size * 0.15 ? ' ' : ''}${right.text}`, box: union([left.box, right.box]) };
      } else {
        if (row && centre(next.box).y - centre(row.box).y > Math.max(row.size, next.size) * 2.4) return null;
        rows.push(next);
      }
    }
    const sizes = rows.map(({ size }) => size);
    if (Math.max(...sizes) > Math.min(...sizes) * 1.6) return null;
    const block = union(rows.map(({ box }) => box));
    const { box, shape } = node;
    const [dx, dy] = [centre(block).x - centre(box).x, centre(block).y - centre(box).y];
    const round = shape !== 'rectangle' || node.proxy;
    const textAlign: Label['textAlign'] | null = Math.abs(dx) <= Math.max(6, box.w * 0.08) ? 'center'
      : !round && block.x - box.x <= 20 ? 'left' : !round && box.x + box.w - block.x - block.w <= 20 ? 'right' : null;
    const verticalAlign: Label['verticalAlign'] | null = Math.abs(dy) <= Math.max(7, box.h * (node.proxy ? 0.25 : 0.17)) ? 'middle'
      : !round && block.y - box.y <= 16 ? 'top' : !round && box.y + box.h - block.y - block.h <= 16 ? 'bottom' : null;
    if (!textAlign || !verticalAlign) return null;
    // Words beside a picture or a mark in the same box stay beside it.
    const inTheWay = [...free.filter((f) => f.parent === node).map(({ mark }) => mark.box), ...nodes.filter((n) => n.parent === node).map((n) => n.box)];
    if (inTheWay.some((other) => other.x < block.x + block.w && block.x < other.x + other.w && other.y < block.y + block.h && block.y < other.y + other.h)) return null;
    // The room the board gives the words of each shape, so that it has no reason to enlarge it.
    const roomW = shape === 'ellipse' ? Math.round((box.w / 2) * Math.SQRT2) - 10 : shape === 'diamond' ? Math.round(box.w / 2) - 10 : box.w - 10;
    const roomH = shape === 'ellipse' ? Math.round((box.h / 2) * Math.SQRT2) - 10 : shape === 'diamond' ? Math.round(box.h / 2) - 10 : box.h - 10;
    const wanted = sizes.reduce((sum, size, i) => sum + size * rows[i]!.text.length, 0) / rows.reduce((sum, row) => sum + row.text.length, 0);
    const fit = (texts: string[]) => Math.min(1, (roomW - 0.5) / Math.max(...texts.map((text) => width(text, wanted))), roomH / (texts.length * wanted * LINE_HEIGHT));
    let texts = rows.map(({ text }) => text);
    let fits = fit(texts);
    // A diamond or a round has little room across. Two lines may then be far more readable than one.
    if (fits < 0.85 && texts.length === 1) {
      const halves = halved(texts[0]!);
      if (halves && fit(halves) > fits + 0.08) [texts, fits] = [halves, fit(halves)];
    }
    // A diamond has little room, and small letters in it are still better than words that stay behind.
    if (!(fits >= (shape === 'rectangle' ? 0.72 : 0.64))) return null;
    const fontSize = fits === 1 ? Math.round(wanted * 10) / 10 : Math.floor(wanted * fits * 2) / 2;
    // One colour for all: that of the largest letters, which is the name of the thing.
    const { color, opacity } = rows.reduce((a, b) => (b.size > a.size ? b : a));
    return { text: texts.join('\n'), fontSize, textAlign, verticalAlign, strokeColor: color, opacity };
  }

  const labels = new Map<Node, Label>();
  for (const node of nodes) {
    if (node.frame) continue;
    const label = labelOf(node);
    if (label) labels.set(node, label);
    else for (const mark of node.words) free.push({ mark, parent: node, groups: [] });
  }

  // What moves together. Smallest first, as the board lists the innermost group first.
  const within = (node: Node): { groups: string[] }[] => [
    ...free.filter((f) => f.parent === node),
    // Lines that hold on to something are left to do so.
    ...lines.filter((l) => l.parent === node && !l.start && !l.end),
    ...nodes.filter((n) => n.parent === node).flatMap((n) => [n, ...within(n)]),
  ];
  for (const node of [...nodes].sort((a, b) => area(a.box) - area(b.box))) {
    if (node.frame) {
      const own = headings.filter((h) => h.node === node).map(({ item }) => item);
      if (own.length) groupOf([node, ...own]);
      continue;
    }
    const members = within(node);
    // A badge on the edge of a box goes where the box goes.
    const badges = nodes.filter((n) => n !== node && !n.parent && !n.held && Math.max(n.box.w, n.box.h) <= 40 && area(n.box) < area(node.box) / 6 && away(centre(n.box), node.box) < 3);
    const worn = badges.flatMap((n) => [n, ...within(n)]);
    // Dashed lines hanging from a box, as in a sequence diagram, hang from it still.
    const hanging = lines.filter((l) => (l.start === node) !== (l.end === node) && !(l.start && l.end) && !l.mark.start && !l.mark.end && l.mark.look.dash !== 'solid' && l.mark.box.w < 4 && l.mark.box.h > node.box.h);
    for (const line of hanging) line.start = line.end = null;
    if (members.length || worn.length || hanging.length || node.proxy) groupOf([node, ...members, ...worn, ...hanging]);
  }
  // A heading kept in place in a frame that could not be grouped is free text.
  free.push(...headings.map(({ item }) => item));

  // Small drawings made of several strokes, such as a figure with its name, are one thing.
  const clusters = new Map<number, { groups: string[]; box: Box; busy: boolean }[]>();
  const belongs = (path: number[], item: { groups: string[] }, box: Box, busy: boolean) => {
    for (const g of path) (clusters.get(g) ?? clusters.set(g, []).get(g)!).push({ groups: item.groups, box, busy });
  };
  for (const node of nodes) belongs(node.drawn[0]!.within, node, node.box, node.held > 0 || labels.has(node));
  for (const line of lines) belongs(line.mark.within, line, line.mark.box, !!(line.start || line.end || line.mark.start || line.mark.end));
  for (const item of free) belongs(item.mark.within, item, item.mark.box, false);
  for (const [, members] of [...clusters].sort(([a], [b]) => b - a)) {
    const all = union(members.map(({ box }) => box));
    const shared = members[0]!.groups.some((g) => members.every(({ groups }) => groups.includes(g)));
    if (members.length > 1 && !shared && Math.max(all.w, all.h) <= 140 && members.every(({ busy }) => !busy)) groupOf(members);
  }

  // Now as the board wants them, in the order they were drawn.
  const out: { at: number; element: object }[] = [];
  const files: Record<string, Kept> = {};
  const style = (look: Look) => ({
    strokeColor: look.stroke || 'transparent', backgroundColor: look.fill || 'transparent', fillStyle: 'solid' as const,
    strokeWidth: look.stroke ? Math.max(1, Math.round(look.width * 2) / 2) : 1, strokeStyle: look.dash, roughness: 0, opacity: look.opacity,
  });
  const points = (all: Pt[]) => {
    const [first, box] = [all[0]!, boxOf(all)];
    return { x: first.x, y: first.y, width: box.w, height: box.h, points: all.map((p) => [p.x - first.x, p.y - first.y]) };
  };

  for (const mark of behind) {
    if (!pale(mark.look.fill)) out.push({ at: -1, element: { type: 'rectangle', id: id('bg'), ...mark.box, width: mark.box.w, height: mark.box.h, ...style(mark.look), locked: true } });
  }

  for (const node of nodes) {
    const { box, drawn, groups } = node;
    const mark = drawn[0]!;
    const label = labels.get(node);
    const holder = {
      type: node.shape, id: node.id, x: box.x, y: box.y, width: box.w, height: box.h, groupIds: groups,
      ...(label ? { label: { ...label, fontFamily: FONT, groupIds: groups } } : {}),
    };
    const rounded = (part: ShapeMark) => (part.round && part.shape !== 'ellipse' ? (part.shape === 'diamond' ? { type: 2 } : { type: 3, value: Math.round(part.round) }) : null);
    if (!node.proxy) {
      const part = mark as ShapeMark;
      out.push({ at: part.at, element: { ...holder, angle: part.angle, ...style(part.look), roundness: rounded(part) } });
      continue;
    }
    // The parts as they are, and on them a box that nobody sees for words and arrows.
    if (label || node.held) out.push({ at: Math.max(...drawn.map((part) => part.at)) + 0.0001, element: { ...holder, strokeColor: 'transparent', backgroundColor: 'transparent', roughness: 0 } });
    for (const part of drawn) {
      out.push({ at: part.at, element: part.kind === 'line'
        ? { type: 'line', id: id('o'), ...points(part.points), ...style(part.look), groupIds: groups, ...(part.curved ? { roundness: { type: 2 } } : {}) }
        : { type: part.shape, id: id('o'), x: part.box.x, y: part.box.y, width: part.box.w, height: part.box.h, angle: part.angle, ...style(part.look), roundness: rounded(part), groupIds: groups } });
    }
  }

  for (const line of lines) {
    const { mark, start, end, groups } = line;
    const arrow = !mark.closed && !!(mark.start || mark.end || start || end);
    let label: Label & { fontFamily: number; groupIds: string[] } | null = null;
    if (line.words.length) {
      const rows = line.words.flatMap(({ lines: of }) => of).sort((a, b) => a.box.y - b.box.y);
      const block = union(rows.map(({ box }) => box));
      const size = Math.round(rows[0]!.size * 10) / 10;
      const wide = Math.max(...rows.map(({ text }) => width(text, size)));
      const box = mark.box;
      const near = nearest(mark.points, line.wordsAt!);
      const [a, b] = [mark.points[near.piece]!, mark.points[near.piece + 1]!];
      const flat = Math.abs(b.x - a.x) >= Math.abs(b.y - a.y);
      // The SVG export of the board loses a straight line with words and no head (its mask has no width).
      const lostThere = !mark.start && !mark.end && (box.w < 2 || box.h < 2);
      // As wide as the board lets the words of a line be, and with some line left to see beside them.
      // Words far wider than a loop would hide it, as beside a call to itself.
      const hides = !flat && box.w > 2 && wide > box.w * 1.5;
      const room = arrow && !lostThere && !hides && wide <= Math.max(box.w * 0.7, size * 11) - 1
        && (flat ? Math.abs(b.x - a.x) >= wide + 16 : Math.abs(b.y - a.y) >= block.h + 14);
      if (room) label = { text: rows.map(({ text }) => text).join('\n'), fontSize: size, strokeColor: rows[0]!.color, textAlign: 'center', verticalAlign: 'middle', opacity: rows[0]!.opacity, fontFamily: FONT, groupIds: groups };
      else free.push(...line.words.map((word) => ({ mark: word, parent: null, groups: [] })));
    }
    // Right angles all the way, held at both ends: the board finds the way anew when a box is moved.
    let path = mark.points;
    const square = path.slice(1).every((p, i) => Math.abs(p.x - path[i]!.x) < 1.5 || Math.abs(p.y - path[i]!.y) < 1.5);
    const elbowed = arrow && !!start && !!end && start !== end && square && !mark.curved;
    if (elbowed) {
      path = path.map((p) => ({ ...p }));
      for (let i = 1; i < path.length; i++) {
        const [a, b] = [path[i - 1]!, path[i]!];
        if (Math.abs(a.x - b.x) < 1.5) b.x = a.x;
        else b.y = a.y;
      }
    }
    if (elbowed) {
      // An end right on an outline has the board guess which side it is on, and go a long way round.
      for (const [node, i, j] of [[start!, 0, 1], [end!, path.length - 1, path.length - 2]] as const) {
        const [p, q] = [path[i]!, path[j]!];
        const far = toOutline(p, node.shape, node.box);
        const long = distance(p, q);
        if (far < 1 && long > 3) path[i] = { x: p.x + ((q.x - p.x) / long) * (1 - far), y: p.y + ((q.y - p.y) / long) * (1 - far) };
      }
    }
    if (label && path.length > 2) path = wordsInTheMiddle(path, line.wordsAt!);
    out.push({ at: mark.at, element: {
      type: arrow ? 'arrow' : 'line', id: line.id, ...points(path), ...style(mark.look), backgroundColor: mark.closed ? mark.look.fill || 'transparent' : 'transparent', groupIds: groups,
      ...(mark.curved ? { roundness: { type: 2 } } : {}),
      ...(arrow ? { startArrowhead: mark.start, endArrowhead: mark.end, ...(start ? { start: { id: start.id } } : {}), ...(end ? { end: { id: end.id } } : {}) } : {}),
      ...(elbowed ? { elbowed: true, roundness: null } : {}),
      ...(label ? { label } : {}),
    } });
  }

  for (const { mark, groups } of free) {
    if (mark.kind === 'picture') {
      const fileId = id('f');
      files[fileId] = { id: fileId, mimeType: mark.mimeType, dataURL: mark.dataURL, created: Date.now() };
      out.push({ at: mark.at, element: { type: 'image', id: id('i'), fileId, status: 'saved', x: mark.box.x, y: mark.box.y, width: mark.box.w, height: mark.box.h, angle: mark.angle, groupIds: groups } });
      continue;
    }
    // Lines of one size and colour stay one text, as far apart as they were.
    const parts: TextLine[][] = [];
    for (const line of mark.lines) {
      const part = parts.at(-1);
      const before = part?.at(-1);
      const gap = before ? centre(line.box).y - centre(before.box).y : 0;
      const step = part && part.length > 1 ? centre(part[1]!.box).y - centre(part[0]!.box).y : gap;
      if (before && before.size === line.size && before.color === line.color && gap > line.size * 0.8 && gap < line.size * 2.5 && Math.abs(gap - step) < 2) part!.push(line);
      else parts.push([line]);
    }
    parts.forEach((part, i) => {
      const { size, color, opacity } = part[0]!;
      const box = union(part.map((line) => line.box));
      const lineHeight = part.length > 1 ? (centre(part[1]!.box).y - centre(part[0]!.box).y) / size : LINE_HEIGHT;
      const textAlign = mark.angle || mark.anchor === 'middle' ? 'center' : mark.anchor === 'end' ? 'right' : 'left';
      out.push({ at: mark.at + i / 1000, element: {
        type: 'text', id: id('t'), text: part.map(({ text }) => text).join('\n'), fontSize: Math.round(size * 10) / 10, fontFamily: FONT, lineHeight,
        x: textAlign === 'center' ? box.x + box.w / 2 : textAlign === 'right' ? box.x + box.w : box.x,
        y: box.y + box.h / 2 - (part.length * size * lineHeight) / 2,
        textAlign, strokeColor: color, opacity, angle: mark.angle, groupIds: groups, roughness: 0,
      } });
    });
  }

  if (marks.length && !out.length) lost.add('drawing');
  // The few things the types of the converter do not name are taken by it all the same.
  return { elements: out.sort((a, b) => a.at - b.at).map(({ element }) => element as Skeleton), files };
}
