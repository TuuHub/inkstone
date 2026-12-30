// A picture in SVG taken apart into things of a board: each box, outline and
// word by itself, to be moved, coloured and rewritten. Whoever reads the SVG
// hands its tags in, so that this needs no page: a server has a parser of its
// own, and a browser too.

import { Path } from '@antv/x6/es/geometry/index.js';

import { gradientOf, isColour, looksFrom, type Looks } from './looks.ts';
import { lengthOf } from './routes.ts';
import { BoardError, itemFrom, OUTLINE, type Node } from './board.ts';

export interface Tag { name: string; at: Record<string, string>; inside: (Tag | string)[] }
type Matrix = readonly [number, number, number, number, number, number];
const STILL: Matrix = [1, 0, 0, 1, 0, 0];
const times = ([a, b, c, d, e, f]: Matrix, [g, h, i, j, k, l]: Matrix): Matrix => [a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f];
const put = ([a, b, c, d, e, f]: Matrix, x: number, y: number): [number, number] => [a * x + c * y + e, b * x + d * y + f];
const numbers = (said = '') => (said.match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/giu) ?? []).map(Number);

function matrixOf(said = ''): Matrix {
  let out = STILL;
  for (const [, name, inside] of said.matchAll(/(?<!\w)(\w+)\s*\(([^()]*)\)/gu)) {
    const [a = 0, b, c, d = 0, e = 0, f = 0] = numbers(inside);
    const turn = (a * Math.PI) / 180;
    const next: Matrix | null = name === 'matrix' ? [a, b ?? 0, c ?? 0, d, e, f] : name === 'translate' ? [1, 0, 0, 1, a, b ?? 0] : name === 'scale' ? [a, 0, 0, b ?? a, 0, 0]
      : name === 'rotate' ? times(times([1, 0, 0, 1, b ?? 0, c ?? 0], [Math.cos(turn), Math.sin(turn), -Math.sin(turn), Math.cos(turn), 0, 0]), [1, 0, 0, 1, -(b ?? 0), -(c ?? 0)])
        : name === 'skewX' ? [1, 0, Math.tan(turn), 1, 0, 0] : name === 'skewY' ? [1, Math.tan(turn), 0, 1, 0, 0] : null;
    if (next) out = times(out, next);
  }
  return out;
}
/** What a window at (x, y) this large makes of what it shows: `[vx, vy, vw, vh]`, held as `said` (preserveAspectRatio). */
function shown([vx = 0, vy = 0, vw = 1, vh = 1]: number[], x: number, y: number, wide: number, tall: number, said = ''): Matrix {
  const [sx, sy] = [wide / vw, tall / vh];
  const [kx, ky] = /\bnone\b/u.test(said) ? [sx, sy] : Array<number>(2).fill((/\bslice\b/u.test(said) ? Math.max : Math.min)(sx, sy)) as [number, number];
  const lies = (part: string | undefined) => (part === 'Min' ? 0 : part === 'Max' ? 1 : 0.5);
  const [, atX, atY] = /x(Min|Mid|Max)Y(Min|Mid|Max)/u.exec(said) ?? [];
  return [kx, 0, 0, ky, x + (wide - vw * kx) * lies(atX) - vx * kx, y + (tall - vh * ky) * lies(atY) - vy * ky];
}
/** How a matrix turns and sizes, where it does nothing else. */
function plainly([a, b, c, d]: Matrix): { sx: number; sy: number; turn: number } | null {
  const sx = Math.hypot(a, b);
  const sy = sx ? (a * d - b * c) / sx : 0;
  return sx > 0 && sy > 0 && Math.abs(a * c + b * d) < 1e-3 * sx * sy ? { sx, sy, turn: Math.round((Math.atan2(b, a) * 180) / Math.PI * 10) / 10 } : null;
}

/** What goes from a tag to those in it, and `opacity`, which is said of all of them together. */
const HANDED = ['fill', 'stroke', 'stroke-width', 'stroke-dasharray', 'fill-opacity', 'stroke-opacity', 'font-size', 'font-weight', 'font-family', 'text-anchor', 'dominant-baseline', 'color', 'visibility', 'marker-end', 'marker-start', 'letter-spacing'];
type Style = Record<string, string>;
const declared = (said = ''): Style => Object.fromEntries(said.split(';').flatMap((one) => { const at = one.indexOf(':'); return at < 0 ? [] : [[one.slice(0, at).trim().toLowerCase(), one.slice(at + 1).replace(/!important/iu, '').trim()]]; }));

const words = (tag: Tag): string => tag.inside.map((one) => (typeof one === 'string' ? one : words(one))).join('');
const round = (value: number) => Math.round(value * 100) / 100;

/** The most things one picture is taken apart into. */
export const MOST_TAGS = 1500;
/** Of these looks, those that a thing on a board can have. */
const sayable = (looks: Looks): Looks => Object.assign({}, ...Object.entries(looks).map(([name, value]) => { try { return looksFrom({ [name]: value }, (what) => { throw new BoardError(what); }); } catch { return {}; } })) as Looks;

/**
 * The most work one picture is given, in letters looked at, and what a tag costs
 * beside its letters. A `use` draws again what it names: a small picture whose
 * copies name one another would else be drawn a million times.
 */
const MOST_WORK = 5_000_000;
const EACH = 100;
const SPENT = new Error('spent');
/** A rule for an id is stronger than one for a class, and that than one for a tag. */
const strength = (name: string) => (name.startsWith('#') ? 2 : name.startsWith('.') ? 1 : 0);
/** How large letters are that stand among letters of the size `around`. */
function lettersOf(said: string | undefined, around: number): number {
  if (said === undefined) return around;
  const many = Number.parseFloat(said) || 0;
  return /rem\s*$/u.test(said) ? many * 16 : /em\s*$/u.test(said) ? many * around : /%\s*$/u.test(said) ? (many / 100) * around : many;
}

/** As wide as a board is good to read in a text (board/src/place/notes.ts). */
const WIDE = 900;

/** `prefix`: what the names of those begin with that have none. `x`, `y`, `w`: where it is to stand, and how wide. */
export function fromSvg(root: Tag, { prefix = 'svg', x = 0, y = 0, w, taken = new Set<string>() }: { prefix?: string; x?: number; y?: number; w?: number; taken?: ReadonlySet<string> } = {}): { items: Node[]; notes: string[] } {
  const items: Node[] = [];
  const left = new Set<string>();
  const ids = new Set(taken);
  const byId = new Map<string, Tag>();
  const rules: [name: string, said: Style, size: number][] = [];
  (function look(tag: Tag): void {
    if (tag.at.id) byId.set(tag.at.id, tag);
    if (tag.name === 'style') {
      // Cut at the braces, not searched for: a long run without them would be gone through once from each of its letters.
      for (const block of words(tag).replace(/\/\*[\s\S]*?(?:\*\/|$)/gu, '').split('}').slice(0, -1)) {
        const open = block.lastIndexOf('{');
        if (open < 0) continue;
        const said = declared(block.slice(open + 1));
        const size = 1 + Object.keys(said).length;
        // By a tag, a class or an id alone, which is how a picture is written.
        for (const name of block.slice(block.lastIndexOf('{', open - 1) + 1, open).split(',').map((one) => one.trim())) if (/^[.#]?[\w-]+$/u.test(name)) rules.push([name, said, size]);
      }
    }
    for (const one of tag.inside) if (typeof one !== 'string') look(one);
  })(root);
  rules.sort(([a], [b]) => strength(a) - strength(b));
  const ruled = rules.reduce((sum, [, , size]) => sum + size, 0);
  let work = 0;
  /** How large the window is that what is gone through now is seen in. */
  let port: [number, number] = [0, 0];
  const spend = (much: number) => { work += much; if (work > MOST_WORK) throw SPENT; };
  const named = (said?: string): string => {
    const clean = said?.slice(0, 60).replace(/[^\p{L}\p{N}_-]/gu, '-');
    let id = clean && !ids.has(clean) && !(clean in {}) ? clean : '';
    for (let at = items.length + 1; !id || ids.has(id); at += 1) id = `${prefix}-${at}`;
    ids.add(id);
    return id;
  };

  const own = (tag: Tag, handed: Style): Style => {
    spend(EACH + ruled);
    const about = new Set([tag.name, ...(tag.at.class ?? '').split(/\s+/u).map((one) => `.${one}`), ...(tag.at.id ? [`#${tag.at.id}`] : [])]);
    const out: Style = { ...Object.fromEntries(HANDED.flatMap((name) => (handed[name] === undefined ? [] : [[name, handed[name]!]]))), ...tag.at, ...Object.assign({}, ...rules.filter(([name]) => about.has(name)).map(([, said]) => said)) as Style, ...declared(tag.at.style) };
    // What is said of it and what stands in it is gone through each time it is drawn, so also what was handed down.
    // Letters that are said against those around them are worked out here, and handed down as that.
    const letters = out['font-size'];
    if (letters !== undefined && letters !== handed['font-size']) {
      // Read through as often as it is drawn, however little comes of it.
      spend(letters.length);
      out['font-size'] = String(lettersOf(letters, Number.parseFloat(handed['font-size'] ?? '') || 16));
    }
    spend(Object.values(out).reduce((sum, value) => sum + value.length + 1, 0) + tag.inside.reduce((sum, one) => sum + (typeof one === 'string' ? one.length : 1), 0));
    return out;
  };
  /** A paint as a thing says it: with how much of it is seen, and a gradient in one line. */
  const paint = (said: string | undefined, share: string | undefined, style: Style, without: string): string => {
    if (said === undefined) return without;
    const link = /^url\(\s*["']?#([^"')\s]+)["']?\s*\)/u.exec(said)?.[1];
    if (link) {
      const tag = byId.get(link);
      const next = tag && byId.get((tag.at.href ?? tag.at['xlink:href'] ?? '').slice(1));
      const stops = [tag, next].flatMap((one) => one?.inside.filter((inner): inner is Tag => typeof inner !== 'string' && inner.name === 'stop') ?? []).map((stop) => {
        const is = own(stop, {});
        const at = is.offset ?? '0';
        const colour = is['stop-color'] ?? '#000';
        const seen = Number(is['stop-opacity'] ?? 1) * Number(share ?? 1);
        return `${seen < 1 ? `color-mix(in srgb, ${colour} ${round(seen * 100)}%, transparent)` : colour} ${round(at.endsWith('%') ? Number.parseFloat(at) : Number(at) * 100)}%`;
      });
      if (!tag || !/^(?:linear|radial)Gradient$/iu.test(tag.name) || stops.length < 2) { left.add(tag?.name ?? 'url()'); return stops[0]?.replace(/ [\d.]+%$/u, '') ?? without; }
      const part = (name: string, other: number) => { const value = tag.at[name]; return value === undefined ? other : value.endsWith('%') ? Number.parseFloat(value) / 100 : Number(value); };
      const angle = Math.round((Math.atan2(part('y2', 0) - part('y1', 0), part('x2', 1) - part('x1', 0)) * 180) / Math.PI + 90);
      const gradient = /^linear/iu.test(tag.name) ? `linear-gradient(${(angle + 360) % 360}deg, ${stops.join(', ')})` : `radial-gradient(circle closest-side, ${stops.join(', ')})`;
      return gradientOf(gradient) ? gradient : without;
    }
    const colour = said === 'currentColor' || said === 'currentcolor' ? style.color ?? 'var(--ink)' : said;
    if (colour === 'none' || colour === 'transparent') return 'none';
    if (!isColour(colour)) return without;
    const seen = Number(share ?? 1);
    return seen < 1 ? `color-mix(in srgb, ${colour} ${round(seen * 100)}%, transparent)` : colour;
  };

  const add = (node: Omit<Node, 'id'>, id: string | undefined, looks: Looks) => {
    if (items.length >= MOST_TAGS) { left.add(`everything after ${MOST_TAGS} of them`); return; }
    const item = { id: named(id), ...node, x: round(node.x), y: round(node.y), w: round(Math.max(1, node.w)), h: round(Math.max(1, node.h)), ...sayable(looks) };
    // What a browser passes over is no reason to refuse the rest of the picture.
    try { items.push(itemFrom(item) as Node); } catch { left.add('a shape that is out of bounds'); }
  };
  const traced = (d: string, matrix: Matrix, id: string | undefined, looks: Looks): [number, number][] => {
    const said = Path.parse(d).serialize();
    if (!said || /NaN|undefined/u.test(said)) return [];
    // What comes back is of straight lines and curves alone, all of them from the corner of the picture.
    const points: [number, number][] = [];
    const moved = [...said.matchAll(/([MLCZ])([^MLCZ]*)/giu)].map(([, letter, rest]) => {
      const all = numbers(rest);
      const pairs = Array.from({ length: all.length / 2 }, (_, at) => put(matrix, all[at * 2]!, all[at * 2 + 1]!));
      points.push(...pairs);
      return { letter: letter!, pairs };
    });
    if (!points.length) return [];
    const box = Path.parse(moved.map(({ letter, pairs }) => `${letter} ${pairs.flat().join(' ')}`).join(' ')).bbox() ?? { x: points[0]![0], y: points[0]![1], width: 0, height: 0 };
    // A line that lies level has no height: it gets as much as can be taken hold of.
    const [wide, high] = [Math.max(1, box.width), Math.max(1, box.height)];
    const short = moved.map(({ letter, pairs }) => `${letter}${pairs.map(([px, py]) => `${round(px - box.x)} ${round(py - box.y)}`).join(' ')}`).join('');
    if (short.length > OUTLINE) { left.add('an outline of too many points'); return []; }
    add({ kind: 'path', x: box.x, y: box.y, w: wide, h: high, d: short, view: [round(wide), round(high)] }, id, looks);
    return points;
  };

  const outline = (...shape: Parameters<typeof traced>): [number, number][] => {
    // A letter of an outline is many times the work of any other.
    spend(4 * shape[0].length);
    // Numbers past the largest there is throw, and one such outline is no reason to lose the rest.
    try { return traced(...shape); } catch { left.add('a path that cannot be read'); return []; }
  };

  const several = root.inside.filter((one) => typeof one !== 'string' && !/^(?:defs|style|title|desc)$/iu.test(one.name)).length > 1;
  function walk(tag: Tag, handed: Style, matrix: Matrix, seen: number, group: string | undefined, deep: number): void {
    spend(EACH);
    if (deep > 40 || /^(?:defs|style|title|desc|metadata|symbol|clipPath|mask|marker|linearGradient|radialGradient|filter|pattern|script)$/iu.test(tag.name)) return;
    const style = own(tag, handed);
    if (style.display === 'none' || style.visibility === 'hidden') return;
    if (style['clip-path'] && style['clip-path'] !== 'none') left.add('clip-path');
    if (style.mask && style.mask !== 'none') left.add('mask');
    const now = times(matrix, matrixOf(style.transform ?? tag.at.transform));
    const opacity = seen * Number(style.opacity ?? 1);
    if (opacity <= 0) return;
    const how = plainly(now);
    const size = how ? Math.sqrt(how.sx * how.sy) : Math.sqrt(Math.abs(now[0] * now[3] - now[1] * now[2]));
    const of = (name: string, other = 0) => (style[name] === undefined ? other : Number.parseFloat(style[name]) || 0);
    const stroke = paint(style.stroke, style['stroke-opacity'], style, 'none');
    const fill = paint(style.fill, style['fill-opacity'], style, 'var(--ink)');
    const more: Looks = { ...(opacity < 1 ? { opacity: round(opacity) } : {}), ...(group ? { group } : {}), ...(style.filter && style.filter !== 'none' ? { shadow: '0 2 8 rgb(0 0 0 / 0.2)' } : {}) };
    const edge: Looks = stroke === 'none' ? {} : { stroke, strokeWidth: round(of('stroke-width', 1) * size), ...(/\d/u.test(style['stroke-dasharray'] ?? '') ? { strokeDash: numbers(style['stroke-dasharray']).slice(0, 8).map((one) => round(Math.abs(one) * size)).join(' ') } : {}) };
    /** A box in the picture, as large as it is, turned about its middle. False where it leans, which no box does. */
    const boxed = (kind: string, bx: number, by: number, bw: number, bh: number, looks: Looks): boolean => {
      if (!how) return false;
      // The edge of a box lies in it, and that of a picture on it.
      const wide = edge.strokeWidth ?? 0;
      const [cx, cy] = put(now, bx + bw / 2, by + bh / 2);
      const [nw, nh] = [bw * how.sx + wide, bh * how.sy + wide];
      // A box has an edge unless it is told that it has none.
      add({ kind, x: cx - nw / 2, y: cy - nh / 2, w: nw, h: nh }, tag.at.id, { fill, ...(stroke === 'none' ? { stroke } : edge), ...looks, ...(how.turn ? { rotate: how.turn } : {}), ...more });
      return true;
    };
    const drawn = (d: string) => {
      // Said to have no edge: a path that says nothing of it is given one where it is drawn.
      const points = outline(d, now, tag.at.id, { fill, ...(fill === 'none' ? { stroke } : {}), ...edge, ...more });
      // The head of an arrow is another drawing at the end of a line: here it is one of its own.
      for (const [name, tip, before] of [['marker-end', points.at(-1), points.findLast((one) => { const end = points.at(-1)!; return Math.hypot(one[0] - end[0], one[1] - end[1]) > 0.5; })], ['marker-start', points[0], points.find((one) => Math.hypot(one[0] - points[0]![0], one[1] - points[0]![1]) > 0.5)]] as const) {
        if (!tip || !before || !style[name]?.startsWith('url')) continue;
        const long = Math.max(10, 6 * (edge.strokeWidth ?? 1));
        const turn = Math.atan2(tip[1] - before[1], tip[0] - before[0]);
        const at = (back: number, aside: number) => `${round(tip[0] - Math.cos(turn) * back - Math.sin(turn) * aside)} ${round(tip[1] - Math.sin(turn) * back + Math.cos(turn) * aside)}`;
        outline(`M ${at(0, 0)} L ${at(long, long / 2.4)} L ${at(long, -long / 2.4)} Z`, STILL, undefined, { fill: stroke === 'none' ? 'var(--ink)' : stroke, ...more });
      }
    };

    switch (tag.name) {
      case 'rect': {
        const [bx, by, bw, bh] = [of('x'), of('y'), of('width'), of('height')];
        if (!bw || !bh) return;
        const corner = Math.min(of('rx', of('ry')), bw / 2, bh / 2) * size;
        if (!boxed('box', bx, by, bw, bh, { radius: corner ? round(corner + (edge.strokeWidth ?? 0) / 2) : 0 })) drawn(`M ${bx} ${by} h ${bw} v ${bh} h ${-bw} Z`);
        return;
      }
      case 'circle': case 'ellipse': {
        const [rx, ry] = tag.name === 'circle' ? [of('r'), of('r')] : [of('rx'), of('ry')];
        if (rx && ry && !boxed('oval', of('cx') - rx, of('cy') - ry, rx * 2, ry * 2, {})) drawn(`M ${of('cx') - rx} ${of('cy')} a ${rx} ${ry} 0 1 0 ${rx * 2} 0 a ${rx} ${ry} 0 1 0 ${-rx * 2} 0 Z`);
        return;
      }
      case 'line': drawn(`M ${of('x1')} ${of('y1')} L ${of('x2')} ${of('y2')}`); return;
      case 'polyline': case 'polygon': {
        const all = numbers(tag.at.points);
        if (all.length > 3) drawn(`M ${all.slice(0, 2).join(' ')} L ${all.slice(2, all.length - (all.length % 2)).join(' ')}${tag.name === 'polygon' ? ' Z' : ''}`);
        return;
      }
      case 'path': if (tag.at.d) drawn(tag.at.d); return;
      case 'image': {
        const text = tag.at.href ?? tag.at['xlink:href'] ?? '';
        if (/^data:/iu.test(text)) { left.add('a picture inside the picture'); return; }
        const [cx, cy] = put(now, of('x') + of('width') / 2, of('y') + of('height') / 2);
        const [bw, bh] = [of('width') * (how?.sx ?? size), of('height') * (how?.sy ?? size)];
        if (text && bw && bh) add({ kind: 'image', x: cx - bw / 2, y: cy - bh / 2, w: bw, h: bh, text }, tag.at.id, { ...(how?.turn ? { rotate: how.turn } : {}), ...more });
        return;
      }
      case 'text': {
        const letters = of('font-size', 16);
        // Each piece that says where it stands is one of its own, and what goes on after it belongs to it.
        const lines: { said: string; x: number; y: number; style: Style }[] = [];
        let [tx, ty] = [of('x'), of('y')];
        (function read(one: Tag, is: Style, first: boolean): void {
          const shift = (name: string, em: number) => (is[name] === undefined ? 0 : /em$/u.test(is[name]) ? Number.parseFloat(is[name]) * em : Number.parseFloat(is[name]) || 0);
          const stands = first || one.at.x !== undefined || one.at.y !== undefined || one.at.dy !== undefined;
          if (!first && one.at.x !== undefined) tx = Number.parseFloat(one.at.x) || 0;
          if (!first && one.at.y !== undefined) ty = Number.parseFloat(one.at.y) || 0;
          tx += shift('dx', Number(is['font-size']));
          ty += shift('dy', Number(is['font-size']));
          if (stands) lines.push({ said: '', x: tx, y: ty, style: is });
          for (const inner of one.inside) { if (typeof inner === 'string') lines.at(-1)!.said += inner; else if (inner.name === 'tspan') { const its = own(inner, is); if (inner.at.x === undefined && inner.at.y === undefined && inner.at.dy === undefined && ['fill', 'font-size', 'font-weight', 'font-family'].some((name) => its[name] !== is[name])) left.add('words styled within a line'); read(inner, its, false); } }
        })(tag, { ...style, 'font-size': String(letters) }, true);
        const several = lines.filter(({ said }) => said.trim()).length > 1;
        for (const line of lines) {
          const said = line.said.replace(/\s+/gu, ' ').trim();
          if (!said) continue;
          const em = Number(line.style['font-size']) * size;
          const face = (line.style['font-family'] ?? '').toLowerCase();
          const weight = { bold: 700, bolder: 700, normal: 400, lighter: 300 }[line.style['font-weight'] ?? 'normal'] ?? (Number(line.style['font-weight']) || 400);
          const wide = Math.max(4, lengthOf(said, em, em * (face.includes('mono') ? 0.6 : 0.54)));
          const align = { middle: 'center', end: 'right' }[line.style['text-anchor'] ?? 'start'] as 'center' | 'right' | undefined;
          const base = line.style['dominant-baseline'] ?? line.style['alignment-baseline'] ?? '';
          // From the line the letters stand on to the top of a line 1.2 high.
          const up = /middle|central/u.test(base) ? 0.6 * em : /hanging|text-before|top/u.test(base) ? 0.16 * em : 0.96 * em;
          const [px, py] = put(now, line.x, line.y);
          const turn = ((how?.turn ?? 0) * Math.PI) / 180;
          // Its middle, from where it stands, turned with it.
          const [mx, my] = [align === 'center' ? 0 : align === 'right' ? -wide / 2 : wide / 2, 0.6 * em - up];
          const [cx, cy] = [px + mx * Math.cos(turn) - my * Math.sin(turn), py + mx * Math.sin(turn) + my * Math.cos(turn)];
          const inside = paint(line.style.fill, line.style['fill-opacity'], line.style, 'var(--ink)');
          // Words with nothing inside them are seen by their edge, or not at all.
          const colour = inside === 'none' ? paint(line.style.stroke, line.style['stroke-opacity'], line.style, 'none') : inside;
          if (colour === 'none') continue;
          add({ kind: 'text', x: cx - wide / 2, y: cy - 0.6 * em, w: wide, h: 1.2 * em, text: said }, several ? undefined : tag.at.id, {
            fontSize: round(em), fontWeight: weight, wrap: false, ...(gradientOf(colour) ? {} : { color: colour }), ...(align ? { align } : {}),
            ...(/mono|courier|consolas|menlo/u.test(face) ? { font: 'mono' } : /(?<!sans-)serif|georgia|times|song/u.test(face) ? { font: 'serif' } : {}), ...(how?.turn ? { rotate: how.turn } : {}), ...more,
          });
        }
        return;
      }
      case 'use': {
        const to = byId.get((tag.at.href ?? tag.at['xlink:href'] ?? '').slice(1));
        if (!to) return;
        const at = times(now, [1, 0, 0, 1, of('x'), of('y')]);
        const { id: _, ...rest } = to.at;
        // A symbol is a window of its own, as large as whoever uses it says. Nothing else is sized by that.
        const size = Object.fromEntries((to.name === 'symbol' || to.name === 'svg' ? ['width', 'height'] : []).flatMap((name) => (tag.at[name] === undefined ? [] : [[name, tag.at[name]!]])));
        walk({ name: to.name === 'symbol' ? 'svg' : to.name, at: { ...rest, ...size }, inside: to.inside }, style, at, opacity, group ?? `${prefix}-use-${items.length + 1}`, deep + 1);
        return;
      }
      case 'g': case 'a': case 'svg': case 'switch': {
        let [inner, window] = [now, port];
        // One within another shows its own picture in its own place. The outermost has been placed already.
        if (tag.name === 'svg' && deep > 0) {
          const long = (said: string | undefined, whole: number) => (said === undefined ? whole : said.endsWith('%') ? (Number.parseFloat(said) / 100) * whole : Number.parseFloat(said) || 0);
          const [bw, bh] = [long(tag.at.width, port[0]), long(tag.at.height, port[1])];
          const held = numbers(tag.at.viewBox ?? tag.at.viewbox);
          if (bw <= 0 || bh <= 0) return;
          window = held.length === 4 ? [held[2]!, held[3]!] : [bw, bh];
          inner = times(now, held.length === 4 ? shown(held, of('x'), of('y'), bw, bh, tag.at.preserveAspectRatio) : [1, 0, 0, 1, of('x'), of('y')]);
        }
        const tags = tag.inside.filter((one): one is Tag => typeof one !== 'string');
        // What is held together is held in the hand together: the outermost, but not the one that holds all of the picture.
        const holds = tag.name === 'g' && !group && tags.length > 1 && (deep > 1 || several);
        const own = holds ? (tag.at.id ?? `${prefix}-group-${items.length + 1}`).slice(0, 80) : group;
        const around = port;
        port = window;
        for (const one of tags) walk(one, style, inner, opacity, own, deep + 1);
        port = around;
        return;
      }
      case 'foreignobject': case 'foreignObject': left.add('foreignObject'); return;
      default: left.add(tag.name.slice(0, 30));
    }
  }

  const view = numbers(root.at.viewBox ?? root.at.viewbox);
  const [vx = 0, vy = 0, vw = Number.parseFloat(root.at.width ?? '') || 300, vh = Number.parseFloat(root.at.height ?? '') || 150] = view;
  const wide = w ?? Math.min(WIDE, root.at.width?.endsWith('%') ? vw : Number.parseFloat(root.at.width ?? '') || vw);
  // Where its window has another shape than what it shows, it stands in it as a browser puts it.
  const [across, high] = [root.at.width, root.at.height].map((said) => /^\s*(\d*\.?\d+)\s*([a-z]*)\s*$/iu.exec(said ?? ''));
  const tall = view.length && across && high && across[2] === high[2] && Number(across[1]) ? (wide * Number(high[1])) / Number(across[1]) : (wide * vh) / vw;
  port = [vw, vh];
  try {
    walk({ ...root, at: Object.fromEntries(Object.entries(root.at).filter(([name]) => name !== 'width' && name !== 'height' && name !== 'x' && name !== 'y')) }, {}, shown([vx, vy, vw, vh], x, y, wide, tall, root.at.preserveAspectRatio), 1, undefined, 0);
  } catch (error) {
    if (error !== SPENT) throw error;
    left.add('what is drawn over and over');
  }
  return { items, notes: left.size ? [`Of the SVG this is left out or drawn plainer: ${[...left].slice(0, 8).join(', ')}.`] : [] };
}
