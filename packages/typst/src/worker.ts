// Typst, away from the page, so that writing never waits for it. It keeps the
// pages it made last, draws them, and says them as a PDF.

import startEngine, { TypstCompilerBuilder, TypstFontResolverBuilder, type TypstCompiler } from '@myriaddreamin/typst-ts-web-compiler';
import startPainter, { RenderPageImageOptions, TypstRendererBuilder, type RenderSession, type TypstRenderer } from '@myriaddreamin/typst-ts-renderer';

import { dressed, together, unshaped, wanted, type Letters } from './letters.ts';
import type { unpack } from './unpack.ts';
import type { Source } from './write.ts';

/** The first it is told: where its list of letters is. */
export interface Home { list: string }
export type Asked = { id: number } & ({ ask: 'lay'; text: Source } | { ask: 'draw'; page: number; scale: number } | { ask: 'pdf'; text: Source });
export interface Laid { /** In points. */ pages: { w: number; h: number }[]; /** Letters it has no shapes for. */ lacks: string }
export interface Made { pdf: Uint8Array<ArrayBuffer>; lacks: string }
export type Answer = { id: number } & ({ laid: Laid } | { drawn: ImageBitmap | null } | Made | { failed: string });
/** Only a page can draw an SVG, so the worker has it done there. */
export interface Drawing { svg: Uint8Array<ArrayBuffer>; number: number }
export interface Drawn { number: number; bitmap: ImageBitmap | null }

/** Typst asks for a few small functions as text, which the page's rules forbid, and rightly. These are all of them. */
const SAID: Record<string, (path?: string) => unknown> = { 'return this': () => globalThis, 'return path': (path) => path, 'return true': () => true };
const told = (given: string[]) => SAID[given.at(-1)!.trim()] ?? (() => { throw new Error(given.at(-1)); });
globalThis.Function = new Proxy(Function, { construct: (_, given: string[]) => told(given), apply: (_, _this, given: string[]) => told(given) });

const MAIN = '/main.typ';
/** Wider ones only make the file large: a page is 21 cm, and this is 300 dots to the inch of it. */
const MOST = 2400;
const LARGE = 1_500_000;

const kept = <T>(make: (name: string) => Promise<T>) => {
  const all = new Map<string, Promise<T>>();
  return (name: string) => {
    let one = all.get(name);
    // What did not come may come the next time.
    if (!one) { one = make(name); all.set(name, one); one.catch(() => all.delete(name)); }
    return one;
  };
};
const got = async (address: string): Promise<Response> => { const answer = await fetch(address); if (!answer.ok) throw new Error(`${answer.status} ${address}`); return answer; };
const once = <T>(make: () => Promise<T>) => { const all = kept(make); return () => all(''); };
let list = '';
const letters = once(async () => (await got(list)).json() as Promise<Letters>);
const placed = async (name: string) => new URL(`${(await letters()).at}${name}`, list).href;
const file = async (name: string) => got(await placed(name));
const slice = kept(async (name) => (await file(name)).bytes());
/** Some servers say of a packed file that it is packed, and then the browser has unpacked it already. */
const unpacked = async (name: string): Promise<Response> => {
  const bytes = await (await file(name)).bytes();
  const whole = bytes[0] === 0x1F && bytes[1] === 0x8B ? new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')) : bytes;
  return new Response(whole, { headers: { 'Content-Type': 'application/wasm' } });
};
const engine = once(async (): Promise<TypstCompiler> => {
  await startEngine({ module_or_path: await unpacked((await letters()).engine) });
  const builder = new TypstCompilerBuilder();
  builder.set_dummy_access_model();
  return builder.build();
});
const painter = once(async (): Promise<TypstRenderer> => {
  await startPainter({ module_or_path: await unpacked((await letters()).painter) });
  return new TypstRendererBuilder().build();
});

// --- Letters -----------------------------------------------------------------------------

/** Bundlers are to leave it where it lies. */
const unpacker = once(async () => (await import(/* webpackIgnore: true */ /* turbopackIgnore: true */ /* @vite-ignore */ await placed((await letters()).unpacker)) as { unpack: typeof unpack }).unpack);
const font = kept(async (files) => together(await Promise.all(files.split('|').map(async (name) => { const [open, packed] = await Promise.all([unpacker(), slice(name)]); return open(packed); }))));
let worn = '';
async function dress(typst: TypstCompiler, main: string, svgs: string[]): Promise<string> {
  const { fonts, needs, lacks } = wanted(await letters(), main, svgs);
  const now = fonts.map(({ files }) => files.join('|'));
  const shapes = await Promise.all(now.map(font));
  if (now.join() !== worn) {
    const builder = new TypstFontResolverBuilder();
    for (const bytes of shapes) builder.add_raw_font(bytes);
    typst.set_fonts(await builder.build());
    worn = now.join();
  }
  return [...new Set([...lacks, ...unshaped(needs, shapes)])].join('');
}

// --- Pictures ----------------------------------------------------------------------------

interface Picture { ending: string; bytes: Uint8Array<ArrayBuffer> }
const NOTHING: Picture = { ending: 'svg', bytes: new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#f1f0ed"/></svg>') };
function kindOf(bytes: Uint8Array): string | null {
  const start = String.fromCharCode(...bytes.subarray(0, 64));
  return start.startsWith('\x89PNG') ? 'png' : start.startsWith('\xFF\xD8\xFF') ? 'jpg' : start.startsWith('GIF8') ? 'gif' : start.startsWith('RIFF') && start.slice(8, 12) === 'WEBP' ? 'webp' : /^\s*(?:<\?xml|<!--|<svg)/u.test(start) ? 'svg' : null;
}
const picture = kept(async (address): Promise<Picture> => {
  const bytes = address.startsWith('data:') ? new TextEncoder().encode(decodeURIComponent(address.slice(address.indexOf(',') + 1))) : await (await got(address)).bytes();
  const ending = kindOf(bytes);
  if (ending === 'svg' || (ending && bytes.length < LARGE)) return { ending, bytes };
  const drawn = await createImageBitmap(new Blob([bytes]));
  const by = Math.min(1, MOST / Math.max(drawn.width, drawn.height));
  if (by === 1 && (ending === 'jpg' || ending === 'webp')) return { ending, bytes };
  const canvas = new OffscreenCanvas(Math.round(drawn.width * by), Math.round(drawn.height * by));
  canvas.getContext('2d')!.drawImage(drawn, 0, 0, canvas.width, canvas.height);
  drawn.close();
  const clear = ending === 'png' || ending === 'gif' || !ending;
  return { ending: clear ? 'png' : 'jpg', bytes: await (await canvas.convertToBlob(clear ? { type: 'image/png' } : { type: 'image/jpeg', quality: 0.88 })).bytes() };
});

/** As the reader's own machine has it: a font with all of them in colour is 10 MB. */
const emoji = kept(async (sign): Promise<Uint8Array<ArrayBuffer>> => {
  const canvas = new OffscreenCanvas(160, 160);
  const pen = canvas.getContext('2d')!;
  pen.font = '128px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
  pen.textAlign = 'center';
  pen.textBaseline = 'middle';
  pen.fillText(sign, 80, 88, 156);
  return (await canvas.convertToBlob({ type: 'image/png' })).bytes();
});

// --- Pages --------------------------------------------------------------------------------

const held = new Set<string>();
/** Puts everything where Typst looks for it. */
async function ready(typst: TypstCompiler, { main: said, pictures }: Source): Promise<string> {
  const main = dressed(await letters(), said);
  let source = main;
  const put = (path: string, bytes: Uint8Array) => { if (!held.has(path)) { typst.map_shadow(path, bytes); held.add(path); } };
  const signs = [...new Set(main.match(/\p{RGI_Emoji}/gv) ?? [])];
  const svgs: string[] = [];
  const pictured = Promise.all(Object.entries(pictures).map(async ([name, address]) => {
    const { ending, bytes } = await picture(address).catch((error: unknown) => { console.warn('picture', address, error); return NOTHING; });
    const path = `/pictures/${key(address)}.${bytes === NOTHING.bytes ? 'none.' : ''}${ending}`;
    put(path, bytes);
    if (ending === 'svg') svgs.push(new TextDecoder().decode(bytes));
    source = source.replaceAll(JSON.stringify(name), JSON.stringify(path));
  }));
  const [lacks] = await Promise.all([
    // Which fonts it takes is known when the pictures are there.
    pictured.then(() => dress(typst, main, svgs)),
    ...signs.map(async (sign) => put(`/signs/${key(sign)}.png`, await emoji(sign))),
  ]);
  // The longest first: one of several is not to be taken for the first of them.
  const shown = signs.sort((a, b) => a.length - b.length).map((sign) => `#show ${JSON.stringify(sign)}: box(height: 0.8em, move(dy: -0.12em, image("/signs/${key(sign)}.png", height: 1.05em)))`).join('\n');
  typst.add_source(MAIN, `${shown}\n${source}`);
  return lacks;
}
const keys = new Map<string, number>();
const key = (name: string): number => { if (!keys.has(name)) keys.set(name, keys.size + 1); return keys.get(name)!; };

function made(typst: TypstCompiler, form: 'vector' | 'pdf'): Uint8Array<ArrayBuffer> {
  const { result, diagnostics } = typst.compile(MAIN, undefined, form, 2) as { result?: Uint8Array<ArrayBuffer>; diagnostics?: string[] };
  if (!result) throw new Error(diagnostics?.join('\n') ?? 'nothing');
  return result;
}

const drawings: ((bitmap: ImageBitmap | null) => void)[] = [];
/** Typst's painter calls this by its name. One it never hears of, or that comes to nothing, would leave the whole page white. */
Object.assign(globalThis, {
  loadSvg: async (svg: Uint8Array<ArrayBuffer>): Promise<ImageBitmap> => {
    const bitmap = await new Promise<ImageBitmap | null>((then) => postMessage({ svg, number: drawings.push(then) - 1 } satisfies Drawing));
    return bitmap ?? createImageBitmap(new ImageData(1, 1));
  },
});

let shown: RenderSession | null = null;
async function answer(asked: Asked): Promise<Answer> {
  const { id } = asked;
  const typst = await engine();
  if (asked.ask === 'pdf') { const lacks = await ready(typst, asked.text); return { id, pdf: made(typst, 'pdf'), lacks }; }
  const paints = await painter();
  if (asked.ask === 'lay') {
    const lacks = await ready(typst, asked.text);
    const next = paints.session_from_artifact(made(typst, 'vector'), 'vector');
    shown?.free();
    shown = next;
    const { pages_info: info } = next;
    return { id, laid: { lacks, pages: Array.from({ length: info.page_count }, (_, index) => { const page = info.page(index); return { w: page.width_pt, h: page.height_pt }; }) } };
  }
  const page = shown && asked.page < shown.pages_info.page_count ? shown.pages_info.page(asked.page) : null;
  if (!page) return { id, drawn: null };
  const canvas = new OffscreenCanvas(Math.ceil(page.width_pt * asked.scale), Math.ceil(page.height_pt * asked.scale));
  const options = new RenderPageImageOptions();
  options.page_off = asked.page;
  options.pixel_per_pt = asked.scale;
  options.background_color = '#ffffff';
  await paints.render_page_to_canvas(shown!, canvas.getContext('2d'), options);
  return { id, drawn: canvas.transferToImageBitmap() };
}

// One after the other: what is drawn is what was laid out last.
let last: Promise<void> = Promise.resolve();
addEventListener('message', ({ data }: MessageEvent<Home | Asked | Drawn>) => {
  if ('list' in data) { ({ list } = data); return; }
  if ('bitmap' in data) { drawings[data.number]!(data.bitmap); return; }
  last = last.then(() => answer(data)).catch((error: unknown): Answer => ({ id: data.id, failed: String(error) })).then((said) => {
    postMessage(said, { transfer: 'drawn' in said && said.drawn ? [said.drawn] : 'pdf' in said ? [said.pdf.buffer] : [] });
  });
});
