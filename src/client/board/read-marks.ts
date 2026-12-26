// What a laid out drawing is made of: shapes, lines, words and pictures, each where the browser put it.

import { areaWithin, boxOf, distance, thin } from './read-geometry.ts';
import type { Box, Pt, Shape } from './read-geometry.ts';
import type { Stage } from './read-stage.ts';

export type Head = 'arrow' | 'triangle' | 'triangle_outline' | 'circle' | 'circle_outline' | 'diamond' | 'diamond_outline' | 'bar';

export interface Look {
  /** Empty when there is none. */
  stroke: string;
  fill: string;
  width: number;
  dash: 'solid' | 'dashed' | 'dotted';
  /** 0 to 100. */
  opacity: number;
}

interface Common {
  /** Place in the order of drawing. */
  at: number;
  box: Box;
  /** The `g` elements it is in, outermost first. */
  within: number[];
}
/** `round`: the radius of its corners, nothing when they are sharp. */
export interface ShapeMark extends Common { kind: 'shape'; shape: Shape; angle: number; round: number; look: Look }
export interface LineMark extends Common { kind: 'line'; points: Pt[]; closed: boolean; curved: boolean; look: Look; start: Head | null; end: Head | null }
export interface TextLine { text: string; box: Box; size: number; color: string; opacity: number }
export interface TextMark extends Common { kind: 'text'; lines: TextLine[]; anchor: 'start' | 'middle' | 'end'; angle: number }
export interface PictureMark extends Common { kind: 'picture'; mimeType: 'image/svg+xml' | 'image/png' | 'image/jpeg' | 'image/webp'; dataURL: string; angle: number }
export type Mark = ShapeMark | LineMark | TextMark | PictureMark;

const SVG = 'http://www.w3.org/2000/svg';
const UNSEEN = new Set(['defs', 'symbol', 'style', 'marker', 'linearGradient', 'radialGradient', 'pattern', 'clipPath', 'mask', 'filter', 'title', 'desc']);

/** Any colour a browser knows, as `#rrggbb` or `#rrggbbaa`; empty when nothing shows. */
function colours() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const pen = canvas.getContext('2d', { willReadFrequently: true })!;
  const known = new Map<string, [number, number, number, number]>();
  return (css: string, faded = 1): string => {
    if (!css || css === 'none' || css === 'transparent') return '';
    let found = known.get(css);
    if (!found) {
      pen.clearRect(0, 0, 1, 1);
      pen.fillStyle = 'rgba(0,0,0,0)';
      pen.fillStyle = css;
      pen.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = pen.getImageData(0, 0, 1, 1).data as unknown as [number, number, number, number];
      known.set(css, found = [r, g, b, a / 255]);
    }
    const [r, g, b, a] = found;
    const alpha = Math.round(a * faded * 255);
    if (alpha < 3) return '';
    return `#${[r, g, b, ...(alpha < 252 ? [alpha] : [])].map((n) => n.toString(16).padStart(2, '0')).join('')}`;
  };
}

interface Segment { to: Pt; curve: string | null; control?: Pt }
interface Sub { from: Pt; segments: Segment[]; closed: boolean }

/** Path data as absolute pieces: straight ones, and curves that the browser is asked about. */
function parsePath(d: string): Sub[] {
  const tokens = d.match(/[a-df-z]|[-+]?(?:\d*\.\d+|\d+\.?)(?:e[-+]?\d+)?/gi) ?? [];
  const subs: Sub[] = [];
  let i = 0;
  let command = '';
  let now: Pt = { x: 0, y: 0 };
  let sub: Sub | null = null;
  let mirror: Pt | null = null;
  let last = '';
  const more = () => i < tokens.length && !/^[a-z]$/i.test(tokens[i]!);
  const number = () => Number(tokens[i++]);
  // The two flags of an arc may be written without anything between them.
  const flag = () => {
    const token = tokens[i]!;
    if (token.length > 1 && /^[01]/.test(token)) { tokens[i] = token.slice(1); return Number(token[0]); }
    i++;
    return Number(token);
  };
  while (i < tokens.length) {
    if (!more()) command = tokens[i++]!;
    else if (command.toUpperCase() === 'M') command = command === 'm' ? 'l' : 'L';
    const kind = command.toUpperCase();
    const relative = command !== kind;
    const point = (): Pt => {
      const x = number();
      const y = number();
      return relative ? { x: now.x + x, y: now.y + y } : { x, y };
    };
    const push = (segment: Segment) => {
      if (!sub) subs.push(sub = { from: now, segments: [], closed: false });
      sub.segments.push(segment);
      now = segment.to;
    };
    if (kind === 'Z') {
      if (sub) { sub.closed = true; now = sub.from; }
      sub = null;
      last = kind;
      if (more()) i++;
      continue;
    }
    if (!more()) break;
    if (kind === 'M') {
      now = point();
      sub = null;
      subs.push(sub = { from: now, segments: [], closed: false });
    } else if (kind === 'L') push({ to: point(), curve: null });
    else if (kind === 'H') { const x = number(); push({ to: { x: relative ? now.x + x : x, y: now.y }, curve: null }); }
    else if (kind === 'V') { const y = number(); push({ to: { x: now.x, y: relative ? now.y + y : y }, curve: null }); }
    else if (kind === 'C' || kind === 'S') {
      const first: Pt = kind === 'C' ? point() : /[CS]/.test(last) && mirror ? { x: 2 * now.x - mirror.x, y: 2 * now.y - mirror.y } : now;
      const second = point();
      const to = point();
      push({ to, curve: `M${now.x} ${now.y}C${first.x} ${first.y} ${second.x} ${second.y} ${to.x} ${to.y}` });
      mirror = second;
    } else if (kind === 'Q' || kind === 'T') {
      const control: Pt = kind === 'Q' ? point() : /[QT]/.test(last) && mirror ? { x: 2 * now.x - mirror.x, y: 2 * now.y - mirror.y } : now;
      const to = point();
      push({ to, control, curve: `M${now.x} ${now.y}Q${control.x} ${control.y} ${to.x} ${to.y}` });
      mirror = control;
    } else if (kind === 'A') {
      const [rx, ry, turn, large, sweep] = [number(), number(), number(), flag(), flag()];
      const to = point();
      push({ to, curve: `M${now.x} ${now.y}A${rx} ${ry} ${turn} ${large} ${sweep} ${to.x} ${to.y}` });
    } else break;
    last = kind;
  }
  return subs.filter(({ segments }) => segments.length);
}

/** Points at equal steps along a line, one for every 40 or so of it. */
function evenly(points: Pt[]): Pt[] {
  const lengths = points.slice(1).map((p, i) => distance(p, points[i]!));
  const long = lengths.reduce((a, b) => a + b, 0);
  const steps = Math.max(4, Math.min(7, Math.round(long / 40)));
  const out = [points[0]!];
  let [i, done] = [0, 0];
  for (let step = 1; step < steps; step++) {
    const goal = (long * step) / steps;
    while (i < lengths.length - 1 && done + lengths[i]! < goal) done += lengths[i++]!;
    const [a, b] = [points[i]!, points[i + 1]!];
    const t = lengths[i] ? (goal - done) / lengths[i]! : 0;
    out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
  }
  return [...out, points.at(-1)!];
}

/** A rounded corner between two straight pieces is a corner, not a curve. */
function squared(sub: Sub): Sub {
  const segments: Segment[] = [];
  let from = sub.from;
  for (let i = 0; i < sub.segments.length; i++) {
    const piece = sub.segments[i]!;
    const before = segments.at(-1);
    const after = sub.segments[i + 1];
    const start = from;
    from = piece.to;
    if (piece.curve && before && !before.curve && after && !after.curve && distance(start, piece.to) <= 36) {
      const a = segments.at(-2)?.to ?? sub.from;
      const [dx, dy, ex, ey] = [start.x - a.x, start.y - a.y, after.to.x - piece.to.x, after.to.y - piece.to.y];
      const cross = dx * ey - dy * ex;
      if (Math.abs(cross) > 1e-3) {
        const t = ((piece.to.x - start.x) * ey - (piece.to.y - start.y) * ex) / cross;
        before.to = { x: start.x + dx * t, y: start.y + dy * t };
        continue;
      }
    }
    segments.push({ ...piece });
  }
  return { ...sub, segments };
}

export function lookAt({ svg, view, says }: Stage, lost: Set<string>): { marks: Mark[]; canvas: Box } {
  const inner = view as Window & typeof globalThis;
  const doc = svg.ownerDocument;
  const colour = colours();
  const marks: Mark[] = [];
  const rect = svg.getBoundingClientRect();
  // Units of the board: pixels of the drawing in the size it is shown in, from its own corner.
  const origin = new inner.DOMMatrix([1, 0, 0, 1, -rect.left, -rect.top]);
  const matrixOf = (el: SVGGraphicsElement) => el.getScreenCTM() ?? svg.getScreenCTM()!;
  const through = (m: DOMMatrix, x: number, y: number): Pt => ({ x: m.a * x + m.c * y + m.e, y: m.b * x + m.d * y + m.f });
  const scaleOf = (m: DOMMatrix) => Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) || 1;
  const styleOf = (el: Element) => view.getComputedStyle(el);
  const byUrl = (value: string) => {
    const id = /url\(\s*["']?[^"'#)]*#([^"')]+)["']?\s*\)/.exec(value)?.[1];
    return id ? doc.getElementById(id) : null;
  };
  const probe = doc.createElementNS(SVG, 'path');

  /** A gradient or a pattern as the one colour closest to it. */
  function paint(value: string, faded: number): string {
    if (!value.startsWith('url(')) return colour(value, faded);
    const server = byUrl(value);
    if (server?.localName.endsWith('Gradient')) {
      lost.add('gradient');
      let from: Element | null = server;
      for (let i = 0; from && !from.querySelector('stop') && i < 4; i++) from = byUrl(`url(${from.getAttribute('href') ?? ''})`);
      const stops = [...from?.querySelectorAll('stop') ?? []].map((stop) => colour(styleOf(stop).stopColor, parseFloat(styleOf(stop).stopOpacity || '1')) || '#ffffff00');
      if (!stops.length) return colour(value.split(')')[1] ?? '', faded);
      const mixed = [0, 1, 2, 3].map((i) => Math.round(stops.reduce((sum, hex) => sum + parseInt(hex.slice(1 + i * 2, 3 + i * 2) || 'ff', 16), 0) / stops.length));
      return colour(`rgb(${mixed[0]} ${mixed[1]} ${mixed[2]} / ${mixed[3]! / 255})`, faded);
    }
    lost.add('pattern');
    const first = server?.querySelector('rect,circle,path');
    return first ? colour(styleOf(first).fill, faded) : '';
  }

  function lookOf(el: SVGGraphicsElement, style: CSSStyleDeclaration, opacity: number, scale: number): Look {
    const width = parseFloat(style.strokeWidth) * scale || 0;
    const stroke = width > 0 ? paint(style.stroke, parseFloat(style.strokeOpacity || '1')) : '';
    const dashes = style.strokeDasharray === 'none' ? [] : style.strokeDasharray.split(/[\s,]+/).map(parseFloat);
    const dash = !dashes.some((n) => n > 0) ? 'solid' : dashes[0]! * scale <= Math.max(2.5, width * 1.5) ? 'dotted' : 'dashed';
    const fill = el.localName === 'line' ? '' : paint(style.fill, parseFloat(style.fillOpacity || '1'));
    return { stroke, fill, width, dash, opacity: Math.round(opacity * 100) };
  }

  /** The end of a line as its marker draws it, and how far the tip reaches past the end. */
  function headOf(value: string, width: number): { head: Head; reach: number } | null {
    const marker = byUrl(value);
    if (marker?.localName !== 'marker') return null;
    const drawn = marker.querySelector<SVGGeometryElement>('path,polygon,polyline,circle,ellipse,rect,line');
    if (!drawn) return null;
    const style = styleOf(drawn);
    const filled = style.fill !== 'none' && !/rgba\(.*, 0\)/.test(style.fill) && !/^(#fff|white|rgb\(255, 255, 255\))/.test(style.fill);
    let head: Head;
    const name = drawn.localName;
    if (name === 'circle' || name === 'ellipse') head = filled ? 'circle' : 'circle_outline';
    else if (name === 'line') head = 'bar';
    else {
      const sub = name === 'path' ? parsePath(drawn.getAttribute('d') ?? '')[0] : undefined;
      const points = sub ? [sub.from, ...sub.segments.map(({ to }) => to)] : (drawn.getAttribute('points') ?? '').trim().split(/[\s,]+/).reduce<Pt[]>((all, n, i, list) => (i % 2 ? all : [...all, { x: Number(n), y: Number(list[i + 1]) }]), []);
      const closed = sub ? sub.closed : name !== 'polyline';
      if (points.length > 1 && distance(points[0]!, points.at(-1)!) < 0.01) points.pop();
      if (name === 'rect') head = 'diamond';
      else if (points.length === 2) head = 'bar';
      else if (points.length === 4 && thin([...points, points[0]!], 0.1).length === 5 && Math.abs(points[0]!.y - points[2]!.y) < 0.5) head = filled ? 'diamond' : 'diamond_outline';
      else if (!closed && !filled) head = 'arrow';
      // A barbed or filled head is a triangle.
      else head = filled ? 'triangle' : 'triangle_outline';
    }
    // How far what is drawn lies past the point that is put on the end of the line.
    const box = drawn.getBBox?.() ?? { x: 0, width: 0 };
    const viewBox = (marker.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number);
    const zoom = viewBox.length === 4 ? Math.min(Number(marker.getAttribute('markerWidth') ?? 3) / viewBox[2]!, Number(marker.getAttribute('markerHeight') ?? 3) / viewBox[3]!) : 1;
    const unit = marker.getAttribute('markerUnits') === 'userSpaceOnUse' ? 1 : width;
    const reach = (box.x + box.width - (parseFloat(marker.getAttribute('refX') ?? '0') || 0)) * zoom * unit;
    return { head, reach: Number.isFinite(reach) ? Math.max(0, Math.min(reach, 24)) : 0 };
  }

  function pictureOf(el: SVGGraphicsElement, at: number, within: number[]) {
    const bbox = el.getBBox();
    const pad = (parseFloat(styleOf(el).strokeWidth) || 0) / 2 + 1;
    const [x, y, w, h] = [bbox.x - pad, bbox.y - pad, bbox.width + 2 * pad, bbox.height + 2 * pad];
    const m = origin.multiply(matrixOf(el));
    const box = boxOf([through(m, x, y), through(m, x + w, y), through(m, x + w, y + h), through(m, x, y + h)]);
    // Styles go along on each element, as there are no classes where it is going.
    const copy = el.cloneNode(true) as SVGGraphicsElement;
    const from = [el, ...el.querySelectorAll('*')];
    const to = [copy, ...copy.querySelectorAll('*')];
    from.forEach((source, i) => {
      const style = styleOf(source);
      for (const name of ['fill', 'fill-opacity', 'fill-rule', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-linecap', 'stroke-linejoin', 'stroke-dasharray', 'opacity', 'font-size', 'font-family', 'font-weight', 'text-anchor', 'dominant-baseline']) {
        (to[i] as SVGElement).style.setProperty(name, style.getPropertyValue(name));
      }
      to[i]!.removeAttribute('class');
    });
    copy.removeAttribute('transform');
    const sheet = doc.createElementNS(SVG, 'svg');
    sheet.setAttribute('viewBox', '0 0 ' + `${box.w} ${box.h}`);
    sheet.setAttribute('width', String(box.w));
    sheet.setAttribute('height', String(box.h));
    const group = doc.createElementNS(SVG, 'g');
    group.setAttribute('transform', `matrix(${m.a} ${m.b} ${m.c} ${m.d} ${m.e - box.x} ${m.f - box.y})`);
    group.append(copy);
    for (const shared of svg.querySelectorAll('linearGradient,radialGradient,pattern,clipPath,mask,filter,marker,path[id]')) {
      if (!el.contains(shared)) sheet.append(shared.cloneNode(true));
    }
    sheet.append(group);
    const text = new XMLSerializer().serializeToString(sheet);
    const bytes = new TextEncoder().encode(text);
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    marks.push({ kind: 'picture', at, within, box, angle: 0, mimeType: 'image/svg+xml', dataURL: `data:image/svg+xml;base64,${btoa(binary)}` });
  }

  /** A closed outline that is one of the three shapes of the board. */
  function shapeOf(points: Pt[], curved: boolean): { shape: Shape; round: number } | null {
    const box = boxOf(points);
    if (box.w < 3 || box.h < 3) return null;
    const off = 1 + Math.min(box.w, box.h) * 0.02;
    const onEdge = (p: Pt) => Math.min(p.x - box.x, box.x + box.w - p.x, p.y - box.y, box.y + box.h - p.y) <= off;
    const covered = areaWithin(points) / (box.w * box.h);
    if (curved) {
      const round = points.every((p) => Math.abs(Math.hypot((p.x - box.x - box.w / 2) / (box.w / 2), (p.y - box.y - box.h / 2) / (box.h / 2)) - 1) < 0.04);
      if (round) return { shape: 'ellipse', round: 0 };
      const r = Math.min(box.w, box.h) / 2;
      const nearCorner = (p: Pt) => Math.min(p.x - box.x, box.x + box.w - p.x) <= r && Math.min(p.y - box.y, box.y + box.h - p.y) <= r;
      if (!(covered > 0.84 && points.every((p) => onEdge(p) || nearCorner(p)))) return null;
      // A rounded corner bends as far across as down. The foot of a drum does not.
      for (const left of [true, false]) {
        for (const top of [true, false]) {
          let [across, down] = [0, 0];
          for (const p of points) {
            const dx = left ? p.x - box.x : box.x + box.w - p.x;
            const dy = top ? p.y - box.y : box.y + box.h - p.y;
            if (dx > off && dy > off && dx <= box.w / 2 && dy <= box.h / 2) [across, down] = [Math.max(across, dx), Math.max(down, dy)];
          }
          if (Math.max(across, down) > Math.min(across, down) * 1.6 + 3) return null;
        }
      }
      // A rounded corner takes 0.215 of the square of its radius from the area.
      return { shape: 'rectangle', round: Math.sqrt(Math.max(0, 1 - covered) * box.w * box.h / 0.858) };
    }
    const vertices = thin([...points, points[0]!], 0.5).slice(0, -1);
    if (vertices.length !== 4 && vertices.length !== 5) return null;
    if (covered > 0.97 && vertices.every((p) => onEdge(p))) return { shape: 'rectangle', round: 0 };
    const c = { x: box.x + box.w / 2, y: box.y + box.h / 2 };
    const middle = (p: Pt) => (Math.abs(p.x - c.x) <= box.w * 0.05 && onEdge(p)) || (Math.abs(p.y - c.y) <= box.h * 0.05 && onEdge(p));
    return Math.abs(covered - 0.5) < 0.05 && vertices.every(middle) ? { shape: 'diamond', round: 0 } : null;
  }

  function outline(el: SVGGraphicsElement, style: CSSStyleDeclaration, opacity: number, at: number, within: number[]) {
    const m = origin.multiply(matrixOf(el));
    const look = lookOf(el, style, opacity, scaleOf(m));
    if (!look.stroke && !look.fill) return;
    const name = el.localName;
    if (name === 'rect' || name === 'circle' || name === 'ellipse') {
      const { x, y, width, height } = el.getBBox();
      if (!width || !height) return;
      const [sx, sy] = [Math.hypot(m.a, m.b), Math.hypot(m.c, m.d)];
      const shape: Shape = name === 'rect' ? 'rectangle' : 'ellipse';
      if (Math.abs(m.a * m.c + m.b * m.d) < sx * sy * 0.02) {
        const c = through(m, x + width / 2, y + height / 2);
        let [w, h, angle] = [width * sx, height * sy, Math.atan2(m.b, m.a)];
        // Half a turn looks the same, and a quarter turn is the sides swapped.
        angle = ((angle % Math.PI) + Math.PI) % Math.PI;
        if (Math.abs(angle - Math.PI / 2) < 0.01) [w, h, angle] = [h, w, 0];
        if (angle < 0.01 || angle > Math.PI - 0.01) angle = 0;
        const radius = name === 'rect' ? parseFloat(style.getPropertyValue('rx')) || parseFloat(style.getPropertyValue('ry')) || parseFloat(el.getAttribute('ry') ?? '') || 0 : 0;
        const round = radius * Math.min(sx, sy);
        marks.push({ kind: 'shape', shape, round, angle, look, at, within, box: { x: c.x - w / 2, y: c.y - h / 2, w, h } });
        return;
      }
    }
    let d = el.getAttribute('d') ?? '';
    if (name === 'line') {
      const { x1, y1, x2, y2 } = el as SVGLineElement;
      d = `M${x1.baseVal.value} ${y1.baseVal.value}L${x2.baseVal.value} ${y2.baseVal.value}`;
    }
    if (name === 'polyline' || name === 'polygon') {
      const list = (el.getAttribute('points') ?? '').trim().split(/(?:[\s,]+|(?<=\d)(?=-))/);
      if (list.length < 4) return;
      d = `M${list.slice(0, list.length - (list.length % 2)).join(' ')}${name === 'polygon' ? 'Z' : ''}`;
    }
    if (name === 'rect' || name === 'circle' || name === 'ellipse') {
      const { x, y, width, height } = el.getBBox();
      d = name === 'rect' ? `M${x} ${y}h${width}v${height}h${-width}Z` : `M${x} ${y + height / 2}a${width / 2} ${height / 2} 0 1 0 ${width} 0a${width / 2} ${height / 2} 0 1 0 ${-width} 0Z`;
    }
    const subs = parsePath(d);
    // Many parts in a small place are an icon: as lines they would fall apart.
    const size = el.getBBox();
    if (subs.length > 3 && Math.max(size.width, size.height) * scaleOf(m) <= 96) { pictureOf(el, at, within); return; }
    const heads = { start: headOf(style.markerStart, look.width), end: headOf(style.markerEnd, look.width) };
    subs.forEach((raw, index) => {
      const sub = squared(raw);
      const points = [through(m, sub.from.x, sub.from.y)];
      let curved = false;
      let from = sub.from;
      for (const { to, curve } of sub.segments) {
        if (curve) {
          curved = true;
          probe.setAttribute('d', curve);
          const long = probe.getTotalLength();
          const steps = Math.max(6, Math.min(64, Math.ceil((long * scaleOf(m)) / 6)));
          for (let i = 1; i < steps; i++) {
            const p = probe.getPointAtLength((long * i) / steps);
            points.push(through(m, p.x, p.y));
          }
        }
        points.push(through(m, to.x, to.y));
        from = to;
      }
      const meets = distance(points[0]!, through(m, from.x, from.y)) < 1;
      // Filled and not an arrow, it is seen as closed: the side of a drum, a tab, a wedge.
      const size = boxOf(points);
      const filled = !!look.fill && !heads.start && !heads.end && size.w >= 16 && size.h >= 16 && areaWithin(points) > size.w * size.h * 0.2;
      const closed = sub.closed || filled || (meets && points.length > 3);
      if (closed && !meets) points.push(points[0]!);
      const box = boxOf(points);
      // Open and without a line, it is not seen.
      if ((box.w < 0.5 && box.h < 0.5) || (!closed && !look.stroke)) return;
      if (closed) {
        const found = shapeOf(points, curved);
        if (found) { marks.push({ kind: 'shape', ...found, angle: 0, look, at: at + index / 1000, within, box }); return; }
      }
      // A curve with few points can still be taken hold of; the board rounds it again between them.
      const bent = !closed && curved && thin(points, 2).length > 2;
      const kept = bent ? evenly(points) : thin(points, 0.6);
      const start = !closed && index === 0 ? heads.start : null;
      const end = !closed && index === subs.length - 1 ? heads.end : null;
      const reach = (from: number, to: number, by: number) => {
        const [a, b] = [kept[from]!, kept[to]!];
        const long = distance(a, b);
        if (long && by) kept[to] = { x: b.x + ((b.x - a.x) / long) * by, y: b.y + ((b.y - a.y) / long) * by };
      };
      if (end) reach(kept.length - 2, kept.length - 1, end.reach);
      if (start) reach(1, 0, start.reach);
      marks.push({ kind: 'line', points: kept, closed, curved: bent, look: closed ? look : { ...look, fill: '' }, start: start?.head ?? null, end: end?.head ?? null, at: at + index / 1000, within, box: boxOf(kept) });
    });
  }

  /** Words letter by letter, as only that says where each line of them is. */
  function words(el: SVGTextElement, opacity: number, at: number, within: number[]) {
    if (el.querySelector('textPath')) { lost.add('text-path'); pictureOf(el, at, within); return; }
    const m = origin.multiply(matrixOf(el));
    const scale = scaleOf(m);
    const letters: { letter: string; owner: Element }[] = [];
    const walk = (node: Node) => {
      if (node instanceof inner.Text) for (let i = 0; i < node.data.length; i++) letters.push({ letter: node.data[i]!, owner: node.parentElement! });
      else node.childNodes.forEach(walk);
    };
    walk(el);
    const count = Math.min(letters.length, el.getNumberOfChars());
    interface Run { text: string; left: number; right: number; top: number; bottom: number; owners: Map<Element, number>; size: number }
    const runs: Run[] = [];
    let run: Run | null = null;
    let turned = 0;
    for (let i = 0; i < count; i++) {
      const { letter, owner } = letters[i]!;
      const { x, y, width, height } = el.getExtentOfChar(i);
      const size = parseFloat(styleOf(owner).fontSize);
      turned = el.getRotationOfChar(i) || turned;
      const same: boolean = !!run && Math.abs((y + height / 2) - (run.top + run.bottom) / 2) < run.size * 0.6 && x > run.right - run.size && x - run.right < run.size * 0.7;
      if (!run || !same) runs.push(run = { text: letter, left: x, right: x + width, top: y, bottom: y + height, owners: new Map(), size });
      else {
        // Room left between letters without a space in the source is still a space to whoever reads.
        if (x - run.right > run.size * 0.25 && letter !== ' ' && !run.text.endsWith(' ')) run.text += ' ';
        run.text += letter;
        run.right = Math.max(run.right, x + width);
        run.top = Math.min(run.top, y);
        run.bottom = Math.max(run.bottom, y + height);
      }
      if (letter !== ' ') run.owners.set(owner, (run.owners.get(owner) ?? 0) + 1);
    }
    const angle = Math.atan2(m.b, m.a) + (turned * Math.PI) / 180;
    const lines = runs.flatMap((found): TextLine[] => {
      const text = found.text.trim();
      // One colour for a line: that of most of its letters.
      const style = styleOf([...found.owners].sort((a, b) => b[1] - a[1])[0]?.[0] ?? el);
      const color = paint(style.fill, parseFloat(style.fillOpacity || '1'));
      if (!text || !color) return [];
      if ([...found.owners.keys()].some((owner) => Number(styleOf(owner).fontWeight) >= 600)) lost.add('bold');
      if (style.fontStyle === 'italic') lost.add('italic');
      const c = through(m, (found.left + found.right) / 2, (found.top + found.bottom) / 2);
      const [w, h] = [(found.right - found.left) * Math.hypot(m.a, m.b), (found.bottom - found.top) * Math.hypot(m.c, m.d)];
      return [{ text, color, size: parseFloat(style.fontSize) * scale, opacity: Math.round(opacity * 100), box: { x: c.x - w / 2, y: c.y - h / 2, w, h } }];
    });
    if (!lines.length) return;
    const anchor = styleOf(el).textAnchor as TextMark['anchor'];
    const box = boxOf(lines.flatMap(({ box: b }) => [{ x: b.x, y: b.y }, { x: b.x + b.w, y: b.y + b.h }]));
    marks.push({ kind: 'text', lines, anchor, angle: Math.abs(angle) < 0.01 ? 0 : angle, at, within, box });
  }

  /** Words that were HTML, centred where their box was. */
  function said(el: SVGGraphicsElement, at: number, within: number[]) {
    const text = says.get(el.getAttribute('data-says')!)?.split('\n') ?? [];
    const m = origin.multiply(matrixOf(el));
    const { x, y, width, height } = el.getBBox();
    const c = through(m, x + width / 2, y + height / 2);
    const size = 14 * scaleOf(m);
    // HTML wraps at the edge of its box, so these words do too.
    const room = width * scaleOf(m) - 24;
    const wide = (line: string) => [...line].reduce((sum, c) => sum + (/[⺀-鿿＀-￯]/.test(c) ? 1 : 0.55) * size, 0);
    const wrapped = text.filter(Boolean).flatMap((line) => {
      const out = [''];
      for (const word of line.match(/[⺀-鿿＀-￯]|[^\s⺀-鿿＀-￯]+\s*|\s+/g) ?? []) {
        if (out.at(-1) && wide(out.at(-1)! + word) > room && !/^[，。、；：！？）]/.test(word)) out.push(word);
        else out[out.length - 1] += word;
      }
      return out;
    });
    // A paragraph reads from the left, a name stands in the middle.
    const paragraph = wrapped.length > text.filter(Boolean).length;
    const lines = wrapped.map((line, i, all): TextLine => {
      const w = wide(line);
      return { text: line, color: '#1f2329', size, opacity: 100, box: { x: paragraph ? c.x - room / 2 : c.x - w / 2, y: c.y + (i - all.length / 2) * size * 1.2, w, h: size * 1.2 } };
    });
    if (lines.length) marks.push({ kind: 'text', lines, anchor: paragraph ? 'start' : 'middle', angle: 0, at, within, box: boxOf(lines.flatMap(({ box: b }) => [{ x: b.x, y: b.y }, { x: b.x + b.w, y: b.y + b.h }])) });
  }

  let order = 0;
  let groups = 0;
  function walk(el: Element, opacity: number, within: number[]) {
    for (const child of el.children) {
      if (UNSEEN.has(child.localName)) continue;
      const style = styleOf(child);
      if (style.display === 'none') continue;
      const faded = opacity * parseFloat(style.opacity || '1');
      if (faded < 0.02) continue;
      if (style.filter !== 'none') lost.add('filter');
      if (style.clipPath !== 'none') lost.add('clip');
      if ((style.maskImage || 'none') !== 'none') lost.add('mask');
      const graphic = child as SVGGraphicsElement;
      if (child.localName === 'g' || child.localName === 'a' || child.localName === 'svg' || child.localName === 'switch') {
        walk(child, faded, [...within, ++groups]);
        continue;
      }
      if (style.visibility === 'hidden') continue;
      const at = ++order;
      if (child.hasAttribute('data-says')) said(graphic, at, within);
      else if (child.localName === 'text') words(child as SVGTextElement, faded, at, within);
      else if (child.localName === 'image') {
        const href = child.getAttribute('href');
        const mimeType = /^data:(image\/(?:png|jpeg|webp|svg\+xml))/i.exec(href ?? '')?.[1]?.toLowerCase() as PictureMark['mimeType'] | undefined;
        const { x, y, width, height } = graphic.getBBox();
        if (!href || !mimeType || !width || !height) { lost.add('image'); continue; }
        const m = origin.multiply(matrixOf(graphic));
        const c = through(m, x + width / 2, y + height / 2);
        const [w, h] = [width * Math.hypot(m.a, m.b), height * Math.hypot(m.c, m.d)];
        marks.push({ kind: 'picture', mimeType, dataURL: href, angle: Math.atan2(m.b, m.a), at, within, box: { x: c.x - w / 2, y: c.y - h / 2, w, h } });
      } else outline(graphic, style, faded, at, within);
    }
  }
  svg.append(probe);
  probe.style.display = 'none';
  walk(svg, parseFloat(styleOf(svg).opacity || '1'), []);
  const canvas = { x: 0, y: 0, w: rect.width, h: rect.height };
  // A colour behind the whole drawing that is set on the `svg` itself.
  const behind = colour(styleOf(svg).backgroundColor);
  if (behind && !/^#f[c-f]f[c-f]f[c-f]$/.test(behind)) marks.unshift({ kind: 'shape', shape: 'rectangle', round: 0, angle: 0, at: 0, within: [], box: canvas, look: { fill: behind, stroke: '', width: 0, dash: 'solid', opacity: 100 } });
  return { marks, canvas };
}
