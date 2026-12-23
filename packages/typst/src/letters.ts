// The letters a text needs, as Typst reads them. They lie on a server in
// slices of a few hundred, packed for the web; here those with a letter of the
// text in them are unpacked and put together into one.

const inflated = async (bytes: Uint8Array<ArrayBuffer>, form: CompressionFormat): Promise<Uint8Array<ArrayBuffer>> =>
  new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream(form))).bytes();

/** A WOFF file as the font that is in it. */
export async function sfnt(woff: Uint8Array<ArrayBuffer>): Promise<Uint8Array<ArrayBuffer>> {
  const tables = await tablesOf(woff);
  return built(new DataView(woff.buffer, woff.byteOffset).getUint32(4), tables);
}

type Tables = Map<string, Uint8Array<ArrayBuffer>>;
async function tablesOf(woff: Uint8Array<ArrayBuffer>): Promise<Tables> {
  const view = new DataView(woff.buffer, woff.byteOffset, woff.byteLength);
  return new Map(await Promise.all(Array.from({ length: view.getUint16(12) }, async (_, index) => {
    const at = 44 + index * 20;
    const [from, packed, whole] = [view.getUint32(at + 4), view.getUint32(at + 8), view.getUint32(at + 12)];
    const bytes = woff.slice(from, from + packed);
    return [String.fromCharCode(...woff.subarray(at, at + 4)), packed < whole ? await inflated(bytes, 'deflate') : bytes] as const;
  })));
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
export async function together(slices: Uint8Array<ArrayBuffer>[]): Promise<Uint8Array<ArrayBuffer>> {
  const fonts = await Promise.all(slices.map(tablesOf));
  if (fonts.length === 1) return built(0x00010000, fonts[0]!);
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

// --- Which ones ------------------------------------------------------------------------

/** What a file is called, and which of the `cuts` it has. */
export type Slice = [file: string, cut: number];
export type Cut = '400' | '700' | '400i' | '700i';
/** What lies where. `at`: where its files are, from the list itself. */
export interface Letters { at: string; /** Letters: from, to, from, to. */ cuts: number[][]; engine: string; painter: string; faces: Record<string, Partial<Record<Cut, Slice[]>>> }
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

/** The faces that are named in the source, as far as it needs them. `lacks`: letters that none has. */
export function wanted({ faces, cuts }: Pick<Letters, 'faces' | 'cuts'>, main: string): { fonts: Font[]; lacks: string } {
  const named = main.match(/#set text\(font: \((?:\(name: )?"([^"]+)"(?:, covers: "[^"]+"\))?, "([^"]+)"/u);
  const [latin, far] = [named?.[1] ?? 'Inter', named?.[2] ?? 'Noto Sans SC'];
  const fonts: Font[] = [];
  const holds = ([, cut]: Slice, letter: number) => { const letters = cuts[cut]!; for (let at = 0; at < letters.length; at += 2) if (letter >= letters[at]! && letter <= letters[at + 1]!) return true; return false; };
  const has = (name: string, letter: number) => faces[name]?.['400']?.some((slice) => holds(slice, letter));
  // Formulas have letters of their own.
  const text = main.replace(/(?<!\\)\$[^$]*\$/gu, '');
  const all = lettersOf(text);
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
  joined(far, '400', others(main + more.plain));
  joined(far, '700', others(heavy + more.bold));
  if (far !== 'LXGW WenKai') joined('LXGW WenKai', '400', others(parts(main, /_(?:\\.|[^_\\\n])+_/gu, /#emph\[(?:\\.|[^\]\\])*\]/gu)));
  const code = parts(main, /(`+)[\s\S]+?\1/gu, /#?raw\(.*$/gmu);
  if (code && latin !== 'Geist Mono') apart('Geist Mono', ['400', '700'], lettersOf(code));
  // It has the letters of code, and what the others have not.
  if (far !== 'Noto Sans SC') joined('Noto Sans SC', '400', [...others(code), ...others(main).filter((letter) => !has(latin, letter) && !has(far, letter))]);
  if (/(?<!\\)\$/u.test(main)) apart('STIX Two Math', ['400'], [0x61]);
  const lacks = [...all].filter((letter) => ![latin, far, 'Noto Sans SC'].some((name) => has(name, letter))).map((letter) => String.fromCodePoint(letter)).filter((letter) => /\p{L}/u.test(letter)).join('');
  return { fonts, lacks };
}
