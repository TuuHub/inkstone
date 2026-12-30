// The letters a text needs, as Typst reads them. They lie on a server in
// slices of a few hundred; here those with a letter of the text in them are put
// together into one.

type Tables = Map<string, Uint8Array<ArrayBuffer>>;
function tablesOf(font: Uint8Array<ArrayBuffer>): Tables {
  const view = viewOf(font);
  return new Map(Array.from({ length: view.getUint16(4) }, (_, index) => {
    const at = 12 + index * 16;
    const from = view.getUint32(at + 8);
    return [String.fromCharCode(...font.subarray(at, at + 4)), font.slice(from, from + view.getUint32(at + 12))] as const;
  }));
}

function built(flavour: number, tables: Tables): Uint8Array<ArrayBuffer> {
  const all = [...tables].sort(([a], [b]) => (a < b ? -1 : 1));
  const start = 12 + all.length * 16;
  const out = new Uint8Array(all.reduce((sum, [, { length }]) => sum + ((length + 3) & ~3), start));
  const view = new DataView(out.buffer);
  const power = Math.floor(Math.log2(all.length));
  view.setUint32(0, flavour);
  view.setUint16(4, all.length);
  view.setUint16(6, 2 ** power * 16);
  view.setUint16(8, power);
  view.setUint16(10, all.length * 16 - 2 ** power * 16);
  let at = start;
  for (const [index, [name, bytes]] of all.entries()) {
    const row = 12 + index * 16;
    for (let letter = 0; letter < 4; letter += 1) out[row + letter] = name.charCodeAt(letter);
    out.set(bytes, at);
    let sum = 0;
    for (let word = at; word < at + bytes.length; word += 4) sum = (sum + view.getUint32(word)) >>> 0;
    view.setUint32(row + 4, sum);
    view.setUint32(row + 8, at);
    view.setUint32(row + 12, bytes.length);
    at += (bytes.length + 3) & ~3;
  }
  return out;
}

// --- Several slices as one -----------------------------------------------------------

const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

/** Which letter is which shape. */
function* mapped(cmap: DataView): Generator<[number, number]> {
  const tables = Array.from({ length: cmap.getUint16(2) }, (_, index) => cmap.getUint32(8 + index * 8));
  const at = tables.find((from) => cmap.getUint16(from) === 12) ?? tables.find((from) => cmap.getUint16(from) === 4);
  if (at === undefined) return;
  if (cmap.getUint16(at) === 12) {
    for (let group = 0; group < cmap.getUint32(at + 12); group += 1) {
      const [from, to, shape] = [0, 4, 8].map((more) => cmap.getUint32(at + 16 + group * 12 + more)) as [number, number, number];
      for (let letter = from; letter <= to; letter += 1) yield [letter, shape + letter - from];
    }
    return;
  }
  const count = cmap.getUint16(at + 6) / 2;
  for (let index = 0; index < count; index += 1) {
    const end = cmap.getUint16(at + 14 + index * 2);
    const start = cmap.getUint16(at + 16 + (count + index) * 2);
    const delta = cmap.getUint16(at + 16 + (count * 2 + index) * 2);
    const place = at + 16 + (count * 3 + index) * 2;
    const far = cmap.getUint16(place);
    for (let letter = start; letter <= end && letter !== 0xFFFF; letter += 1) {
      const raw = far ? cmap.getUint16(place + far + (letter - start) * 2) : letter;
      const shape = far && !raw ? 0 : (raw + delta) & 0xFFFF;
      if (shape) yield [letter, shape];
    }
  }
}

/** A shape made of others names them by number, and here they get new ones. */
function moved(shape: Uint8Array<ArrayBuffer>, by: number): Uint8Array<ArrayBuffer> {
  const view = viewOf(shape);
  if (shape.length < 10 || view.getInt16(0) >= 0) return shape;
  for (let at = 10, flags = 0x20; flags & 0x20;) {
    flags = view.getUint16(at);
    view.setUint16(at + 2, view.getUint16(at + 2) + by);
    at += 4 + (flags & 1 ? 4 : 2) + (flags & 8 ? 2 : flags & 0x40 ? 4 : flags & 0x80 ? 8 : 0);
  }
  return shape;
}

/**
 * Typst takes one font for each face, so slices of the same have to be one.
 * How letters move closer to each other is lost, which Chinese has no need of.
 */
export function together(slices: Uint8Array<ArrayBuffer>[]): Uint8Array<ArrayBuffer> {
  if (slices.length === 1) return slices[0]!;
  const fonts = slices.map(tablesOf);
  const letters = new Map<number, number>();
  const shapes: Uint8Array<ArrayBuffer>[] = [];
  const sides: [number, number][] = [];
  const most = new Uint8Array(fonts[0]!.get('maxp')!);
  for (const font of fonts) {
    const [head, maxp, hhea, hmtx, loca] = ['head', 'maxp', 'hhea', 'hmtx', 'loca'].map((name) => viewOf(font.get(name)!)) as [DataView, DataView, DataView, DataView, DataView];
    const glyf = font.get('glyf')!;
    const by = shapes.length;
    const count = maxp.getUint16(4);
    const wides = hhea.getUint16(34);
    const long = head.getInt16(50) === 1;
    const place = (index: number) => (long ? loca.getUint32(index * 4) : loca.getUint16(index * 2) * 2);
    for (let index = 0; index < count; index += 1) {
      shapes.push(moved(glyf.slice(place(index), place(index + 1)), by));
      const last = Math.min(index, wides - 1);
      sides.push([hmtx.getUint16(last * 4), index < wides ? hmtx.getInt16(index * 4 + 2) : hmtx.getInt16(wides * 4 + (index - wides) * 2)]);
    }
    for (const [letter, shape] of mapped(viewOf(font.get('cmap')!))) if (!letters.has(letter)) letters.set(letter, by + shape);
    // As much room as the one of them that needs the most.
    const all = viewOf(most);
    for (let at = 6; at < most.length; at += 2) all.setUint16(at, Math.max(all.getUint16(at), maxp.getUint16(at)));
  }

  const loca = new Uint8Array((shapes.length + 1) * 4);
  const glyf = new Uint8Array(shapes.reduce((sum, { length }) => sum + ((length + 3) & ~3), 0));
  let at = 0;
  for (const [index, shape] of shapes.entries()) {
    viewOf(loca).setUint32(index * 4, at);
    glyf.set(shape, at);
    at += (shape.length + 3) & ~3;
  }
  viewOf(loca).setUint32(shapes.length * 4, at);
  const hmtx = new Uint8Array(sides.length * 4);
  for (const [index, [wide, left]] of sides.entries()) { viewOf(hmtx).setUint16(index * 4, wide); viewOf(hmtx).setInt16(index * 4 + 2, left); }
  const cmap = new Uint8Array(12 + 16 + letters.size * 12);
  const map = viewOf(cmap);
  map.setUint16(2, 1); map.setUint16(4, 3); map.setUint16(6, 10); map.setUint32(8, 12);
  map.setUint16(12, 12); map.setUint32(16, 16 + letters.size * 12); map.setUint32(24, letters.size);
  for (const [index, [letter, shape]] of [...letters].sort(([a], [b]) => a - b).entries()) { map.setUint32(28 + index * 12, letter); map.setUint32(32 + index * 12, letter); map.setUint32(36 + index * 12, shape); }

  const [first] = fonts;
  const kept: Tables = new Map(['head', 'hhea', 'OS/2', 'name'].map((name) => [name, first!.get(name)!]));
  viewOf(kept.get('head')!).setInt16(50, 1);
  // What the whole of it added up to.
  viewOf(kept.get('head')!).setUint32(8, 0);
  viewOf(kept.get('hhea')!).setUint16(34, sides.length);
  viewOf(most).setUint16(4, shapes.length);
  const post = first!.get('post')!.slice(0, 32);
  // The shapes have no names.
  viewOf(post).setUint32(0, 0x00030000);
  for (const [name, bytes] of Object.entries({ maxp: most, loca, glyf, hmtx, cmap, post })) kept.set(name, bytes);
  return built(0x00010000, kept);
}

/** Those of `needs` that no font has a shape for. A style sheet may name letters its file does not hold, so only the font tells. */
export function unshaped(needs: string, fonts: Uint8Array<ArrayBuffer>[]): string {
  const there = new Set(fonts.flatMap((font) => Array.from(mapped(viewOf(tablesOf(font).get('cmap')!)), ([letter]) => letter)));
  const has = (letter: string) => there.has(letter.codePointAt(0)!);
  // One that is not there as it is may be put together of its parts.
  return [...needs].filter((letter) => !has(letter) && ![...letter.normalize('NFD')].every(has)).join('');
}

// --- Which ones ------------------------------------------------------------------------

/** What a file is called, and which of the `cuts` it has. */
export type Slice = [file: string, cut: number];
export type Cut = '400' | '700' | '400i' | '700i';
/** What lies where. `at`: where its files are, from the list itself. */
export interface Letters { at: string; /** Letters: from, to, from, to. */ cuts: number[][]; engine: string; painter: string; unpacker: string; faces: Record<string, Partial<Record<Cut, Slice[]>>> }
/** Slices that are to be one font. */
export interface Font { files: string[] }

const lettersOf = (text: string) => new Set([...text].map((letter) => letter.codePointAt(0)!).filter((letter) => letter > 32));
const parts = (text: string, ...what: RegExp[]) => what.flatMap((one) => [...text.matchAll(one)].map(([found]) => found)).join('');

/** Which can stand for which, the best first. */
const ALIKE = [['Inter', 'Source Serif 4', 'Geist Mono'], ['Noto Sans SC', 'Noto Serif SC', 'LXGW WenKai']];
/** The source with faces that are there, where it names one that is not. */
export const dressed = ({ faces }: Pick<Letters, 'faces'>, main: string): string => main.replace(/^#(?:set|show)\b.*$/gmu, (line) => line.replace(/"([^"]+)"/gu, (said, name: string) => {
  const other = faces[name] ? undefined : ALIKE.find((all) => all.includes(name))?.find((one) => faces[one]);
  return other ? `"${other}"` : said;
}));

/** Words Typst writes by itself, which are nowhere in the source: over a list of contents, before a number, and the numbers. */
const BY_ITSELF: Record<string, [contents: string, places: string]> = { zh: ['目录目錄', '图圖表式小节節代码程式'], ja: ['目次', '図表式節リスト'] };
function byItself(main: string): { plain: string; bold: string } {
  const [contents, places] = BY_ITSELF[main.match(/^#set text\(.*\blang: "(\w+)"/mu)?.[1] ?? ''] ?? ['', ''];
  const numbers = main.includes('numbering("一"') ? '一二三四五六七八九十' : '';
  return { plain: (/#(?:figure|ref)\(/u.test(main) ? places : '') + numbers, bold: (/^#outline\(/mu.test(main) ? contents : '') + numbers };
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const named = (said: string) => said.replace(/&(?:#x([\da-f]+)|#(\d+)|(amp|lt|gt|quot|apos));/giu, (all, hex?: string, number?: string, name?: string) => {
  const code = hex ? Number.parseInt(hex, 16) : Number(number);
  return name ? ENTITIES[name.toLowerCase()]! : code <= 0x10FFFF ? String.fromCodePoint(code) : all;
});
interface Tag { name: string; closing: boolean; empty: boolean; said: Map<string, string> }
/** What a tag is made of, each read from where it stands. */
const NAME = /[^\s/>!?]*/uy;
const BETWEEN = /[\s/]*/uy;
const ATTRIBUTE = /[^\s/>=]*/uy;
const BLANK = /\s*/uy;
const BARE = /[^\s>]*/uy;
/**
 * An SVG piece by piece: words, or a tag. Anybody may have written it, so each
 * letter is read once, and what begins and never ends is the end of it.
 */
function* pieces(svg: string): Generator<string | Tag> {
  let at = 0;
  const run = (what: RegExp) => { what.lastIndex = at; const [found] = what.exec(svg)!; at += found.length; return found; };
  while (at < svg.length) {
    const open = svg.indexOf('<', at);
    if (open !== at) {
      const to = open < 0 ? svg.length : open;
      yield named(svg.slice(at, to));
      at = to;
      continue;
    }
    // A comment, or words kept as they stand.
    const [from, till] = [['<!--', '-->'], ['<![CDATA[', ']]>']].find(([begun]) => svg.startsWith(begun!, at)) ?? [];
    if (from) {
      const end = svg.indexOf(till!, at + from.length);
      if (end < 0) return;
      if (till === ']]>') yield svg.slice(at + from.length, end);
      at = end + till!.length;
      continue;
    }
    const closing = svg[at + 1] === '/';
    at += closing ? 2 : 1;
    const name = run(NAME);
    const said = new Map<string, string>();
    // A quoted word may have a `>` in it.
    while (name) {
      run(BETWEEN);
      if (at >= svg.length) return;
      if (svg[at] === '>') break;
      const attribute = run(ATTRIBUTE);
      run(BLANK);
      if (svg[at] !== '=') continue;
      at += 1;
      run(BLANK);
      const quote = svg[at];
      if (quote !== '"' && quote !== "'") { said.set(attribute, run(BARE)); continue; }
      const end = svg.indexOf(quote, at + 1);
      if (end < 0) return;
      said.set(attribute, named(svg.slice(at + 1, end)));
      at = end + 1;
    }
    const end = svg.indexOf('>', at);
    if (end < 0) return;
    if (name) yield { name, closing, empty: svg[end - 1] === '/', said };
    at = end + 1;
  }
}

/** What `url(#…)` points at, in a tag or a style sheet. */
const pointed = (said: string) => Array.from(said.matchAll(/url\(\s*["']?#([^\s"'()]+)/gu), ([, id]) => id!);
/** Whether a tag takes what is in it from view. What its `style` says goes before what else it says. */
function hides(said: Map<string, string>, restyled: boolean): boolean {
  // A style sheet may show what the tag alone would hide.
  let display = restyled ? undefined : said.get('display');
  for (const one of said.get('style')?.split(';') ?? []) {
    const [name, value] = one.split(':');
    if (name!.trim() === 'display') display = value;
  }
  return display?.trim().startsWith('none') ?? false;
}

/**
 * What an SVG draws of its `<text>`. Typst sets that with the fonts of the page,
 * so they need its letters too.
 */
function writtenIn(svg: string): string {
  const restyled = /<(?:[\w-]+:)?style/u.test(svg) && svg.includes('display');
  // The picture in parts that are shown or not as one. Each lists what is shown where it is: parts by number, or by id.
  const shows: (number | string)[][] = [[]];
  const ids = new Map<string, number>();
  const written: [part: number, words: string][] = [];
  const top = { part: 0, text: false, about: false, style: false };
  const open = [top];
  for (const piece of pieces(svg)) {
    const here = open.at(-1)!;
    if (typeof piece === 'string') {
      // What a picture says about itself is not drawn.
      if (here.text && !here.about) written.push([here.part, piece]);
      if (here.style) for (const id of pointed(piece)) shows[0]!.push(id);
      continue;
    }
    if (piece.closing) {
      if (open.length > 1) open.pop();
      continue;
    }
    const { said } = piece;
    const tag = piece.name.slice(piece.name.indexOf(':') + 1);
    // What is defined, or taken from view, is drawn only where something points at it.
    const away = tag === 'defs' || hides(said, restyled);
    const id = said.get('id');
    let { part } = here;
    if (away || id !== undefined) {
      part = shows.push([]) - 1;
      if (!away) {
        shows[here.part]!.push(part);
        if (!ids.has(id!)) ids.set(id!, part);
      }
    }
    for (const [name, value] of said) {
      if ((name === 'href' || name === 'xlink:href') && value.startsWith('#')) shows[part]!.push(value.slice(1));
      else for (const at of pointed(value)) shows[part]!.push(at);
    }
    if (!piece.empty) open.push({ part, text: here.text || tag === 'text', about: here.about || tag === 'title' || tag === 'desc' || tag === 'metadata', style: tag === 'style' });
  }
  const shown = new Set([0]);
  for (const part of shown) {
    for (const next of shows[part]!) {
      const found = typeof next === 'number' ? next : ids.get(next);
      if (found !== undefined) shown.add(found);
    }
  }
  return written.filter(([part]) => shown.has(part)).map(([, words]) => words).join('');
}
const BOLD = /font-weight\s*[=:]\s*(?:["']\s*)?(?:bold|[6-9]00)/u;
/** All that is said of `font` at one place, gone through once. */
const FONT = /(?<![\w-])font\s*:([^;"'{}<>]*)/gu;
const HEAVY = /(?<![\w.-])(?:bold(?:er)?|[6-9]00)(?![\w.%-])/u;
/** Said by itself, or among the other words of `font`. */
const isBold = (svg: string): boolean => BOLD.test(svg) || Array.from(svg.matchAll(FONT)).some(([, said]) => HEAVY.test(said!));

/** The faces that are named in the source, as far as it and the SVG pictures on its pages need them. `needs`: letters that have to have a shape. `lacks`: those no face claims. */
export function wanted({ faces, cuts }: Pick<Letters, 'faces' | 'cuts'>, main: string, svgs: string[] = []): { fonts: Font[]; needs: string; lacks: string } {
  const named = main.match(/#set text\(font: \((?:\(name: )?"([^"]+)"(?:, covers: "[^"]+"\))?, "([^"]+)"/u);
  const [latin, far] = [named?.[1] ?? 'Inter', named?.[2] ?? 'Noto Sans SC'];
  const fonts: Font[] = [];
  const holds = ([, cut]: Slice, letter: number) => { const letters = cuts[cut]!; for (let at = 0; at < letters.length; at += 2) if (letter >= letters[at]! && letter <= letters[at + 1]!) return true; return false; };
  const has = (name: string, letter: number) => faces[name]?.['400']?.some((slice) => holds(slice, letter));
  // Formulas have letters of their own.
  const text = main.replace(/(?<!\\)\$[^$]*\$/gu, '');
  const written = svgs.map(writtenIn);
  const drawn = written.join('');
  const all = lettersOf(text + drawn);
  // What Latin letters have is left to them, but for the marks both have.
  const others = (text: string) => [...lettersOf(text)].filter((letter) => letter > 0x7F && (letter >= 0x2000 || !has(latin, letter)));
  // One Latin slice alone keeps how its letters go together. Of several that are the same face Typst would take one, and that need not be the one with a to z.
  const apart = (name: string, styles: Cut[], letters: Iterable<number>) => {
    const list = [...letters];
    for (const style of styles) {
      const files = (faces[name]?.[style] ?? []).filter((slice) => list.some((letter) => holds(slice, letter))).map(([file]) => file);
      if (files.length) fonts.push({ files });
    }
  };
  const joined = (name: string, cut: Cut, letters: number[]) => {
    const files = (faces[name]?.[cut] ?? []).filter((slice) => letters.some((letter) => holds(slice, letter))).map(([file]) => file);
    if (files.length) fonts.push({ files });
  };
  const heavy = parts(main, /^=+ .*$/gmu, /\*(?:\\.|[^*\\\n])+\*/gu, /#strong\[(?:\\.|[^\]\\])*\]/gu, /table\.header\(.*$/gmu, /weight: "bold"\)\[.*$/gmu, /^#set heading\(numbering: \(\.\.at\)[\s\S]*?^\}\)/gmu);
  apart(latin, latin === 'Geist Mono' ? ['400', '700'] : ['400', '700', '400i', '700i'], all);
  const more = byItself(main);
  joined(far, '400', others(main + more.plain + drawn));
  joined(far, '700', others(heavy + more.bold + written.filter((_, index) => isBold(svgs[index]!)).join('')));
  if (far !== 'LXGW WenKai') joined('LXGW WenKai', '400', others(parts(main, /_(?:\\.|[^_\\\n])+_/gu, /#emph\[(?:\\.|[^\]\\])*\]/gu)));
  const code = parts(main, /(`+)[\s\S]+?\1/gu, /#?raw\(.*$/gmu);
  if (code && latin !== 'Geist Mono') apart('Geist Mono', ['400', '700'], lettersOf(code));
  // It has the letters of code, and what the others have not.
  if (far !== 'Noto Sans SC') joined('Noto Sans SC', '400', [...others(code), ...others(main + drawn).filter((letter) => !has(latin, letter) && !has(far, letter))]);
  if (/(?<!\\)\$/u.test(main)) apart('STIX Two Math', ['400'], [0x61]);
  const only = (letters: Iterable<number>, what: RegExp) => [...letters].map((letter) => String.fromCodePoint(letter)).filter((letter) => what.test(letter));
  // Emoji in the text become pictures. Those in an SVG do not.
  const needs = [...only(all, /\p{L}/u), ...only(lettersOf(drawn), /[\p{Extended_Pictographic}\p{Regional_Indicator}]/u)];
  const lacks = needs.filter((letter) => ![latin, far, 'Noto Sans SC'].some((name) => has(name, letter.codePointAt(0)!))).join('');
  return { fonts, needs: needs.join(''), lacks };
}
