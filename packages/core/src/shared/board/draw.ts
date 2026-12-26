// A scene drawn as SVG without a browser, always clean: what Excalidraw makes of
// it at no roughness. Nothing of the scene goes into the picture unescaped.

import { add, along, type Box, boxOf, centerOf, curvesOf, linear, long, middleOf, ownBox, type Point, seenBox, sub, times, turned } from './geometry.ts';
import { FONTS, widthOf } from './layout.ts';
import { type Element, type Scene, type SceneFile, writeScene } from './scene.ts';

const PADDING = 10;
const num = (n: unknown) => (Number.isFinite(n) ? String(Math.round((n as number) * 100) / 100) : '0');
const at = ([x, y]: Point) => `${num(x)} ${num(y)}`;
// XML knows no control characters and no halves of a pair.
const escaped = (s: string) => s.replace(/[^\t\n\r\x20-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '').replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const COLOUR = /^(#[\da-f]{3,8}|[a-z]+|(rgb|hsl)a?\([\d\s.,%/-]+\))$/iu;
const colour = (said: unknown, otherwise: string) => (typeof said === 'string' && COLOUR.test(said) ? (said === 'transparent' ? 'none' : said) : otherwise);
const radius = (size: number, e: Element) => {
  if (!e.roundness) return 0;
  const fixed = e.roundness.value ?? 32;
  return e.roundness.type === 3 && size > fixed * 4 ? fixed : size * 0.25;
};

/** What is shared by the whole picture: patterns, clips and the like. */
interface Page { defs: string[]; count: number; files: Record<string, SceneFile>; paper: string; images: Map<string, string> }
const defined = (page: Page, make: (id: string) => string) => {
  const id = `d${page.count++}`;
  page.defs.push(make(id));
  return id;
};

function fillOf(e: Element, page: Page): string {
  const fill = colour(e.backgroundColor, 'none');
  if (fill === 'none' || !['hachure', 'cross-hatch', 'zigzag'].includes(e.fillStyle ?? '')) return fill;
  const width = e.strokeWidth ?? 2;
  const gap = Math.max(width * 4, 2);
  // A grid for cross-hatch, turned as rough.js turns its lines.
  const across = e.fillStyle === 'cross-hatch' ? `M0 ${num(gap / 2)}H${num(gap)}` : '';
  return `url(#${defined(page, (id) => `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${num(gap)}" height="${num(gap)}" patternTransform="rotate(41)"><path d="M${num(gap / 2)} 0V${num(gap)}${across}" stroke="${fill}" stroke-width="${num(width / 2)}"/></pattern>`)})`;
}

function strokeOf(e: Element, dashes = true): string {
  const width = e.strokeWidth ?? 2;
  const dash = e.strokeStyle === 'dashed' ? [8, 8 + width] : e.strokeStyle === 'dotted' ? [1.5, 6 + width] : null;
  return `stroke="${colour(e.strokeColor, '#1e1e1e')}" stroke-width="${num(dash ? width + 0.5 : width)}" stroke-linecap="round"${dash && dashes ? ` stroke-dasharray="${dash.join(' ')}"` : ''}`;
}

/** The outline of a box-like shape, from its own corner. */
function shapePath(e: Element): string {
  const [w, h] = [e.width, e.height];
  if (e.type === 'ellipse') {
    const [a, b] = [num(Math.abs(w) / 2), num(Math.abs(h) / 2)];
    return `M0 ${num(h / 2)}A${a} ${b} 0 1 1 ${num(w)} ${num(h / 2)}A${a} ${b} 0 1 1 0 ${num(h / 2)}Z`;
  }
  if (e.type === 'diamond') {
    const top: Point = [Math.floor(w / 2) + 1, 0];
    const right: Point = [w, Math.floor(h / 2) + 1];
    const bottom: Point = [top[0], h];
    const left: Point = [0, right[1]];
    if (!e.roundness) return `M${at(top)}L${at(right)}L${at(bottom)}L${at(left)}Z`;
    const rx = radius(Math.abs(top[0] - left[0]), e);
    const ry = radius(Math.abs(right[1] - top[1]), e);
    const corner = (p: Point, from: Point, to: Point) => `L${at(add(p, from))}C${at(p)} ${at(p)} ${at(add(p, to))}`;
    return `M${at(add(top, [rx, ry]))}${corner(right, [-rx, -ry], [-rx, ry])}${corner(bottom, [rx, -ry], [-rx, -ry])}${corner(left, [rx, ry], [rx, -ry])}${corner(top, [-rx, ry], [rx, ry])}Z`;
  }
  const r = radius(Math.min(Math.abs(w), Math.abs(h)), e);
  if (!r) return `M0 0H${num(w)}V${num(h)}H0Z`;
  return `M${num(r)} 0H${num(w - r)}Q${num(w)} 0 ${num(w)} ${num(r)}V${num(h - r)}Q${num(w)} ${num(h)} ${num(w - r)} ${num(h)}H${num(r)}Q0 ${num(h)} 0 ${num(h - r)}V${num(r)}Q0 0 ${num(r)} 0Z`;
}

function linePath(e: Element): string {
  const points: Point[] = e.points ?? [];
  if (points.length < 2) return '';
  if (e.elbowed) {
    // Corners rounded off.
    const corners = points.slice(1, -1).map((p, i) => {
      const [before, after] = [points[i]!, points[i + 2]!];
      const r = Math.min(16, long(sub(after, p)) / 2, long(sub(before, p)) / 2);
      const off = (to: Point) => add(p, times(sub(to, p), r / (long(sub(to, p)) || 1)));
      return `L${at(off(before))}Q${at(p)} ${at(off(after))}`;
    });
    return `M${at(points[0]!)}${corners.join('')}L${at(points.at(-1)!)}`;
  }
  if (!e.roundness) return `M${points.map(at).join('L')}`;
  return `M${at(points[0]!)}${curvesOf(e).map(([, a, b, c]) => `C${at(a)} ${at(b)} ${at(c)}`).join('')}`;
}

function arrowhead(e: Element, end: boolean, page: Page): string {
  const kind = end ? (e.endArrowhead === undefined && e.type === 'arrow' ? 'arrow' : e.endArrowhead) : e.startArrowhead;
  const points: Point[] = e.points ?? [];
  if (!kind || points.length < 2) return '';
  const curve = curvesOf(e).at(end ? -1 : 0)!;
  const tip = end ? curve[3] : curve[0];
  const back = sub(tip, along(curve, 0.7));
  const way = times(back, 1 / (long(back) || 1));
  const size = kind === 'arrow' ? 25 : kind.startsWith('diamond') ? 12 : kind.startsWith('crowfoot') ? 20 : 15;
  const segment = long(end ? sub(points.at(-1)!, points.at(-2)!) : sub(points[1]!, points[0]!));
  const length = Math.min(size, segment * (kind.startsWith('diamond') ? 0.25 : 0.5));
  const tail = sub(tip, times(way, length));
  const degrees = kind === 'bar' ? 90 : kind === 'arrow' ? 20 : 25;
  const wing = (sign: number) => turned(tail, tip, (sign * degrees * Math.PI) / 180);
  const ink = colour(e.strokeColor, '#1e1e1e');
  const solid = `fill="${kind.endsWith('outline') ? page.paper : ink}" ${strokeOf(e, false)}`;
  if (kind === 'dot' || kind.startsWith('circle')) return `<circle cx="${num(tip[0])}" cy="${num(tip[1])}" r="${num(Math.max(0, length + (e.strokeWidth ?? 2) - 2) / 2)}" ${solid}/>`;
  if (kind.startsWith('triangle')) return `<path d="M${at(tip)}L${at(wing(-1))}L${at(wing(1))}Z" ${solid}/>`;
  if (kind.startsWith('diamond')) return `<path d="M${at(tip)}L${at(wing(-1))}L${at(sub(tip, times(way, length * 2)))}L${at(wing(1))}Z" ${solid}/>`;
  // Crow's feet open towards the shape; the others point at it.
  const many = kind.startsWith('crowfoot_many') || kind === 'crowfoot_one_or_many';
  const open = (sign: number) => turned(tip, tail, (sign * degrees * Math.PI) / 180);
  const one = `M${at(wing(-1))}L${at(wing(1))}`;
  const d = kind === 'crowfoot_one' ? one : many ? `M${at(open(-1))}L${at(tail)}L${at(open(1))}${kind === 'crowfoot_one_or_many' ? one : ''}` : `M${at(wing(-1))}L${at(tip)}L${at(wing(1))}`;
  return `<path d="${d}" fill="none" ${strokeOf(e, e.strokeStyle === 'dotted')}/>`;
}

/** What was drawn by hand: round strokes from point to point, as wide as the pen was pressed there. */
function freehand(e: Element): string {
  const size = (e.strokeWidth ?? 2) * 4.25;
  let pressure = 0.5;
  let last: Point | null = null;
  const dots = (e.points ?? []).map((raw, i) => {
    const p: Point = last ? add(last, times(sub(raw, last), 0.575)) : raw;
    if (e.simulatePressure === false) pressure = e.pressures?.[i] ?? 0.5;
    else if (last) {
      // Faster is thinner.
      const speed = Math.min(1, long(sub(p, last)) / size);
      pressure = Math.min(1, pressure + (1 - speed - pressure) * speed * 0.275);
    }
    last = p;
    return { p, r: Math.max(0.5, size * Math.sin(((0.5 - 0.6 * (0.5 - pressure)) * Math.PI) / 2)) };
  });
  if (dots.length === 1) dots.push(dots[0]!);
  // Each piece is closed and wound the same way, so that together they are one shape.
  return dots.slice(1).map(({ p, r }, i) => {
    const from = dots[i]!;
    const d = sub(p, from.p);
    const n: Point = long(d) ? times([-d[1], d[0]], 1 / long(d)) : [0, 1];
    const [a, b] = [times(n, from.r), times(n, r)];
    return `M${at(add(from.p, a))}L${at(add(p, b))}A${num(r)} ${num(r)} 0 0 0 ${at(sub(p, b))}L${at(sub(from.p, a))}A${num(from.r)} ${num(from.r)} 0 0 0 ${at(add(from.p, a))}Z`;
  }).join('');
}

function textOf(e: Element): string {
  const fontSize = e.fontSize ?? 20;
  const [name, units, ascender, descender, standard] = FONTS[e.fontFamily ?? 2] ?? FONTS[2]!;
  const line = fontSize * (e.lineHeight ?? standard);
  const baseline = (line - (fontSize / units) * (ascender - descender)) / 2 + (fontSize / units) * ascender;
  const family = `${name}, ${e.fontFamily === 5 ? 'Xiaolai, ' : ''}Segoe UI Emoji${e.fontFamily === 2 ? '' : e.fontFamily === 3 || e.fontFamily === 8 ? ', monospace' : ', sans-serif'}`;
  const text = String(e.text ?? '');
  const rtl = /^[^A-Za-z\u00c0-\u024f]*[\u0591-\u07ff\ufb1d-\ufdfd\ufe70-\ufefc]/u.test(text);
  const [x, anchor] = e.textAlign === 'center' ? [e.width / 2, 'middle'] : e.textAlign === 'right' ? [e.width, rtl ? 'start' : 'end'] : [0, rtl ? 'end' : 'start'];
  const lines = text.replace(/\r\n?/g, '\n').split('\n')
    .map((one, i) => `<text x="${num(x)}" y="${num(i * line + baseline)}">${escaped(one)}</text>`);
  return `<g font-family="${family}" font-size="${num(fontSize)}px" fill="${colour(e.strokeColor, '#1e1e1e')}" text-anchor="${anchor}" style="white-space: pre;"${rtl ? ' direction="rtl"' : ''}>${lines.join('')}</g>`;
}

const DATA = /^data:image\/(png|jpeg|gif|webp|avif|bmp|x-icon|svg\+xml)[;,]/u;

function imageOf(e: Element, page: Page): string {
  const file = Object.hasOwn(page.files, e.fileId ?? '') ? page.files[e.fileId!] : undefined;
  if (!file || !DATA.test(file.dataURL)) return '';
  let id = page.images.get(e.fileId!);
  if (!id) {
    id = defined(page, (one) => `<symbol id="${one}"><image href="${escaped(file.dataURL)}" width="100%" height="100%" preserveAspectRatio="none"/></symbol>`);
    page.images.set(e.fileId!, id);
  }
  const [w, h] = [Math.abs(e.width), Math.abs(e.height)];
  const ref = (x: number, y: number, width: number, height: number) => `<use href="#${id}" x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}"/>`;
  let out = ref(0, 0, w, h);
  const crop = e.crop;
  if (crop && crop.width > 0 && crop.height > 0) {
    const [across, down] = [w / crop.width, h / crop.height];
    out = `<svg width="${num(w)}" height="${num(h)}">${ref(-crop.x * across, -crop.y * down, crop.naturalWidth * across, crop.naturalHeight * down)}</svg>`;
  }
  const [sx, sy] = e.scale ?? [1, 1];
  if (sx === -1 || sy === -1) out = `<g transform="translate(${num(sx === -1 ? w : 0)} ${num(sy === -1 ? h : 0)}) scale(${sx === -1 ? -1 : 1} ${sy === -1 ? -1 : 1})">${out}</g>`;
  const r = radius(Math.min(w, h), e);
  if (!r) return out;
  const clip = defined(page, (one) => `<clipPath id="${one}"><rect width="${num(w)}" height="${num(h)}" rx="${num(r)}"/></clipPath>`);
  return `<g clip-path="url(#${clip})">${out}</g>`;
}

const framed = (e: Element) => e.type === 'frame' || e.type === 'magicframe';

const placed = (e: Element) => {
  const center = sub(centerOf(e), [e.x, e.y]);
  return `translate(${num(e.x)} ${num(e.y)})${e.angle ? ` rotate(${num((e.angle * 180) / Math.PI)} ${at(center)})` : ''}`;
};

/** One element in its place. An arrow's label makes a gap in it. */
function drawn(e: Element, label: Element | undefined, opacity: number, page: Page): string {
  const alpha = opacity * ((e.opacity ?? 100) / 100);
  const seen = alpha < 1 ? ` stroke-opacity="${num(alpha)}" fill-opacity="${num(alpha)}"${e.type === 'image' ? ` opacity="${num(alpha)}"` : ''}` : '';
  let inside = '';
  if (framed(e)) {
    const name = e.name ?? 'Frame';
    return `<rect transform="${placed(e)}" width="${num(e.width)}" height="${num(e.height)}" rx="8" fill="none" stroke="#bbb" stroke-width="2"/>`
      + `<g transform="translate(${num(e.x)} ${num(e.y - 20.5)})"><text y="12.53" font-family="Helvetica, Segoe UI Emoji" font-size="14px" fill="#999999" style="white-space: pre;">${escaped(name)}</text></g>`;
  }
  if (e.type === 'text') inside = textOf(e);
  else if (e.type === 'image') inside = imageOf(e, page);
  else if (e.type === 'freedraw') {
    const points: Point[] = e.points ?? [];
    const closed = points.length > 2 && long(sub(points.at(-1)!, points[0]!)) <= 8 && colour(e.backgroundColor, 'none') !== 'none';
    inside = `${closed ? `<path d="M${points.map(at).join('L')}Z" fill="${fillOf(e, page)}"/>` : ''}<path d="${freehand(e)}" fill="${colour(e.strokeColor, '#1e1e1e')}"/>`;
  } else if (linear(e)) {
    const points: Point[] = e.points ?? [];
    const loop = e.type === 'line' && points.length > 2 && long(sub(points.at(-1)!, points[0]!)) <= 8;
    inside = `<path d="${linePath(e)}" fill="${loop ? fillOf(e, page) : 'none'}" fill-rule="evenodd" ${strokeOf(e)}/>${arrowhead(e, false, page)}${arrowhead(e, true, page)}`;
  } else if (['rectangle', 'ellipse', 'diamond', 'iframe', 'embeddable'].includes(e.type)) {
    inside = `<path d="${shapePath(e)}" fill="${fillOf(e, page)}" ${strokeOf(e)}/>`;
  }
  let out = `<g transform="${placed(e)}"${seen}>${inside}</g>`;
  if (label && linear(e)) {
    const [x, y] = middleOf(e);
    const [left, top, right, bottom] = seenBox(e);
    const all = `x="${num(left - 100 - label.width)}" y="${num(top - 100 - label.height)}" width="${num(right - left + 200 + label.width * 2)}" height="${num(bottom - top + 200 + label.height * 2)}"`;
    const mask = defined(page, (id) => `<mask id="${id}" maskUnits="userSpaceOnUse" ${all}><rect ${all} fill="#fff"/><rect x="${num(x - label.width / 2)}" y="${num(y - label.height / 2)}" width="${num(label.width)}" height="${num(label.height)}" fill="#000"/></mask>`);
    out = `<g mask="url(#${mask})">${out}</g>`;
  }
  return out;
}

/** The picture alone, without the scene. */
export function pictureOf(scene: Scene): string {
  const elements = scene.elements.filter((e) => !e.isDeleted);
  const byId = new Map(elements.map((e) => [e.id, e]));
  const labels = new Map<string, Element>();
  for (const e of elements) if (e.type === 'text' && e.containerId && byId.has(e.containerId)) labels.set(e.containerId, e);
  const frameOf = (e: Element) => {
    const frame = byId.get(e.frameId ?? '');
    return frame && framed(frame) ? frame : undefined;
  };
  const paper = colour(scene.appState.viewBackgroundColor, '#ffffff');
  const page: Page = { defs: [], count: 0, files: scene.files, paper, images: new Map() };
  const boxes: Box[] = [];
  const clips = new Map<string, string>();
  let body = '';
  for (const e of elements) {
    if (e.type === 'text' && e.containerId && byId.has(e.containerId)) continue;
    const frame = frameOf(e);
    let label = labels.get(e.id);
    // An arrow's label goes where the arrow is, whatever it says about itself.
    if (label && linear(e)) {
      const [x, y] = middleOf(e);
      label = { ...label, x: x - label.width / 2, y: y - label.height / 2, angle: 0 };
    }
    const opacity = (frame?.opacity ?? 100) / 100;
    let out = drawn(e, label, opacity, page) + (label ? drawn(label, undefined, opacity, page) : '');
    if (frame) {
      let clip = clips.get(frame.id);
      if (!clip) {
        clip = defined(page, (id) => `<clipPath id="${id}"><rect transform="${placed(frame)}" width="${num(frame.width)}" height="${num(frame.height)}" rx="8"/></clipPath>`);
        clips.set(frame.id, clip);
      }
      out = `<g clip-path="url(#${clip})">${out}</g>`;
    } else {
      // What is in a frame is cut to it, and does not count for the size.
      boxes.push(seenBox(e), ...(label ? [seenBox(label)] : []));
      if (framed(e)) boxes.push([e.x, e.y - 20.5, e.x + widthOf(e.name ?? 'Frame', 14), ownBox(e)[1]]);
    }
    body += out;
  }
  const [left, top, right, bottom] = boxOf(boxes.flatMap(([a, b, c, d]): Point[] => [[a, b], [c, d]]));
  const [width, height] = [num(right - left + PADDING * 2), num(bottom - top + PADDING * 2)];
  const background = paper === 'none' ? '' : `<rect width="${width}" height="${height}" fill="${paper}"/>`;
  return `<svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}">`
    + `<defs>${page.defs.join('')}</defs>${background}<g transform="translate(${num(PADDING - left)} ${num(PADDING - top)})">${body}</g></svg>`;
}

/** The picture of a board, with the scene inside to change it again. */
export const drawScene = (scene: Scene): Promise<string> => writeScene(pictureOf(scene), scene);
