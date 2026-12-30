// From what somebody wrote, a component or some HTML, to a page that runs by
// itself: compiled, with the styles it names and the libraries it asks for.

import { createGenerator } from '@unocss/core';
import { presetWind3 } from '@unocss/preset-wind3';
import RESET_SHEET from '@unocss/reset/tailwind.css' with { type: 'text' };
import { transform } from 'sucrase';

import { boardCode, BoardError, boardFrom, isBoard, patchBoard, type Board } from '../../board/src/board.ts';
import type { Drawn } from '../../board/src/drawn.ts';
import { base64, bring, HOSTS, type Ask } from './bring.ts';
import { changesIn, withChanges, withoutChanges, type Changes } from './changes.ts';
import { codeIn, kindOf, titleOf, type Kind } from './code.ts';
import { APP, CHAT, GIVEN, prelude, TOKENS } from './frame.ts';
import { WidgetError, type Note } from './notes.ts';
import { SANDBOX } from './room.ts';

export interface MakerOptions {
  /** Takes in a library, as a script, and gives the address it is loaded from. Without this it goes into the page. */
  keep?: (script: Uint8Array) => Promise<string>;
  /** Gives one of the files of `@tuuhub/inkstone/widgets/parts`. */
  read: (file: string) => Promise<Uint8Array>;
  /** Asks for the libraries and the letters some HTML names, at the addresses it has for them. */
  fetch?: Ask;
}

export interface Made {
  /** A page that runs by itself, for a frame with `sandbox`. */
  page: string;
  /** What was written, without the words an answer has around it. */
  code: string;
  kind: Kind;
  title: string;
  /** What it does without. */
  notes: Note[];
}

/** Takes in what somebody wrote, or the answer of a model that it stands in. Throws a WidgetError that says what is wrong with it, and in which line. */
export interface Maker {
  /**
   * `before`: the code of the one this replaces. What a person changed on that comes along, unless the new code
   * says itself what was changed. Of a board, the new code need only say what is to be other than it was.
   */
  (said: string, title?: string, before?: string): Promise<Made>;
  /** Keeps one of the parts that are no library, such as `hand`, and gives its address. */
  part(name: 'lay' | 'hand' | 'board' | 'drawn'): Promise<string>;
}

type Index = Record<string, { gives: string[]; needs: string[] }>;
type Icons = { names: Record<string, string>; nodes: Record<string, unknown> };
/** The libraries that come with the package. */
interface Libraries {
  /** Which file brings which names. */
  index(): Promise<Index>;
  icons(): Promise<Icons>;
  place(name: string): Promise<string>;
}

const LARGEST = 1024 * 1024;
const RESET = (RESET_SHEET as unknown as string).replace(/\/\*[\s\S]*?\*\//gu, '').replace(/\s*\n\s*/gu, '');
const escape = (text: string) => text.replace(/[&<>"]/gu, (letter) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[letter]!);
/** Inside a script element nothing may end it. */
const inScript = (code: string) => code.replace(/<\/(script)/giu, '<\\/$1').replace(/<!--/gu, '<\\!--');
const linesOf = (text: string) => text.split('\n').length - 1;
const AWARE = /\bdark:|prefers-color-scheme|data-theme|light-dark\(|\.dark\b|var\(--(?:color|background|foreground|text|bg|[pst]\b)|hsl\(var\(|\b(?:bg|text|border)-(?:background|foreground|card|muted|primary)\b|currentColor/iu;

// --- Classes ----------------------------------------------------------------------------------

const theme = {
  colors: Object.fromEntries([...TOKENS.reduce((groups, token) => {
    const [name, part] = token.endsWith('-foreground') ? [token.slice(0, -11), 'foreground'] : [token, 'DEFAULT'];
    return groups.set(name, { ...groups.get(name), [part]: `hsl(var(--${token}) / <alpha-value>)` });
  }, new Map<string, Record<string, string>>())]),
};
let classes: ReturnType<typeof createGenerator> | null = null;
/** The rules for the Tailwind classes in there, and no others. */
async function rulesFor(code: string): Promise<string> {
  // The types of the options do not know of a selector, which they take.
  classes ??= createGenerator({ presets: [presetWind3({ dark: { dark: '[data-theme="dark"]', light: '[data-theme="light"]' } } as unknown as Parameters<typeof presetWind3>[0])], theme } as Parameters<typeof createGenerator>[0]);
  return (await (await classes).generate(code, { minify: true })).css;
}

// --- A component --------------------------------------------------------------------------------

const REACH = 'window.__parts??={};window.__require=(name)=>{const part=window.__parts[name];if(!part)throw new Error("There is no "+name);return part}';

/** `import { Heart as H } from 'lucide-react'`: only the icons that are named. */
async function iconsFor(code: string, from: Libraries, notes: Note[]): Promise<string> {
  const wanted = new Set<string>();
  for (const [, list] of code.matchAll(/import\s*(?:type\s*)?\{([^}]*)\}\s*from\s*['"]lucide-react['"]/gu)) for (const one of list!.split(',')) { const name = one.trim().split(/\s+as\s+/u)[0]?.replace(/^type\s+/u, '').trim(); if (name) wanted.add(name); }
  for (const [, whole] of code.matchAll(/import\s*\*\s*as\s+(\w+)\s+from\s*['"]lucide-react['"]/gu)) for (const [, name] of code.matchAll(new RegExp(`\\b${whole}\\.([A-Z]\\w*)`, 'gu'))) wanted.add(name!);
  const { names, nodes } = await from.icons();
  const given: Record<string, unknown> = {};
  const gone: string[] = [];
  for (const name of wanted) {
    if (/^(?:LucideIcon|LucideProps|IconNode)$/u.test(name)) continue;
    const node = nodes[names[name.replace(/^Lucide(?=[A-Z])|(?<=\w)Icon$/gu, '')] ?? ''];
    if (!node) gone.push(name);
    given[name] = node ?? [];
  }
  if (gone.length) notes.push({ say: 'No icon called {names}', with: { names: gone.join(', ') } });
  return `{const{createElement:h,forwardRef:f}=window.__parts.react;const made={__esModule:true};for(const[name,node]of Object.entries(${inScript(JSON.stringify(given))}))made[name]=f(({size=24,color="currentColor",strokeWidth=2,absoluteStrokeWidth,className="",children,...rest},ref)=>h("svg",{ref,xmlns:"http://www.w3.org/2000/svg",width:size,height:size,viewBox:"0 0 24 24",fill:"none",stroke:color,strokeWidth:absoluteStrokeWidth?strokeWidth*24/size:strokeWidth,strokeLinecap:"round",strokeLinejoin:"round","aria-hidden":true,...rest,className:"lucide "+className},...node.map(([tag,of],index)=>h(tag,{...of,key:index})),children));window.__parts["lucide-react"]=made}`;
}

/** What it is asked for as, whatever version or place was named. */
function nameOf(asked: string): string {
  const name = asked.replace(/^https:\/\/(?:esm\.sh|cdn\.skypack\.dev|esm\.run|cdn\.jsdelivr\.net\/npm|unpkg\.com)\/(?:v\d+\/)?/u, '').replace(/\?.*$/u, '').replace(/(?<=[^/])@[\^~]?[\w.-]+/u, '');
  return /^(?:@|~|\.{1,2}|src)\/(?:components\/)?ui(?:\/|$)/u.test(name) ? '@/components/ui' : /^(?:@|~|\.{1,2}|src)\/lib\/utils/u.test(name) ? '@/lib/utils' : name;
}

const compile = (code: string) => transform(code, { transforms: ['jsx', 'typescript', 'imports'], jsxRuntime: 'automatic', production: true }).code;
type Slip = Error & { loc?: { line: number; column: number } };
const slipIn = (code: string): Slip | null => { try { compile(code); return null; } catch (error) { return error as Slip; } };
function compiled(code: string): string {
  try {
    return compile(code);
  } catch (error) {
    // What is wrong inside `(a) => {…}` makes the compiler doubt the arrow, and it points there.
    // It does not doubt `_ => {…}`, so whichever gets further knows better.
    const sure = slipIn(code.replace(/\((?:[^()]|\([^()]*\))*\)\s*=>/gu, (arrow) => `_ =>${arrow.replace(/[^\n]/gu, '')}`));
    const { loc, message } = (sure?.loc?.line ?? 0) > ((error as Slip).loc?.line ?? 0) ? sure! : error as Slip;
    throw new WidgetError(message.replace(/^Error transforming [^:]*:\s*/u, '').replace(/\s*\(\d+:\d+\)$/u, ''), loc?.line);
  }
}

async function componentPage(code: string, title: string, from: Libraries, notes: Note[]): Promise<string> {
  const ready = compiled(code);
  const index = await from.index();
  const files = new Set(['react']);
  const lineOf = (name: string) => { const at = code.split('\n').findIndex((line) => line.includes(`'${name}'`) || line.includes(`"${name}"`)); return at < 0 ? undefined : at + 1; };
  const own: string[] = [];
  const linked = ready.replace(/\brequire\((['"])([^'"]+)\1\)/gu, (_, _quote, asked: string) => {
    const name = nameOf(asked);
    if (/\.css$/u.test(name)) return '({})';
    if (name === 'lucide-react') { own.push(name); return `__require("${name}")`; }
    const [file, part] = Object.entries(index).find(([, { gives }]) => gives.includes(name)) ?? [];
    if (!file) throw new WidgetError({ say: 'No library {name}. Available: {names}', with: { name: asked, names: NAMES } }, lineOf(asked));
    for (const one of [...part!.needs, file]) files.add(one);
    return `__require("${name}")`;
  });
  // The last one is the one that holds the others.
  const last = [...code.matchAll(/^(?:export\s+)?(?:function|class|const|let|var)\s+([A-Z]\w*)/gmu)].at(-1)?.[1];
  const scripts = await Promise.all([...files].map(async (name) => `<script src="${await from.place(name)}"></script>`));
  const css = await rulesFor(files.has('ui') ? `${code}\n${UI_CLASSES}` : code);
  const before = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(title)}</title>`;
  const styles = `<style>${RESET}${APP.replaceAll('\n', '')}${css.replaceAll('\n', '')}</style>`;
  const start = `</head><body><div id="root"></div><script>${REACH};${own.length ? await iconsFor(code, from, notes) : ''}(function(require,__require,exports){`;
  const top = [before, '', styles, scripts.join(''), start].join('\n');
  // Its own first line is the one after `top`, which has the browser's count of lines before it.
  return top.replace('\n', () => `\n${prelude(AWARE.test(code), linesOf(top) + 1)}`)
    + `\n${inScript(linked)}\n;const App=exports.default??${last ? `(typeof ${last}==="undefined"?undefined:${last})` : 'undefined'};const root=document.getElementById("root");if(App&&!root.childNodes.length){const{createRoot}=__require("react-dom/client");createRoot(root,{onUncaughtError:window.__failed}).render(__require("react").createElement(App))}else if(!App)throw new Error("Nothing is exported")})(window.__require,window.__require,{})</script></body></html>`;
}
export const NAMES = 'react, lucide-react, recharts, motion, d3, three, chart.js, mathjs, lodash, papaparse, @/components/ui';
/** Those that stand in ../parts/ui.tsx. */
const UI_CLASSES = 'rounded-xl border border-border bg-card text-card-foreground flex flex-col gap-1.5 p-6 text-lg font-semibold leading-none tracking-tight text-sm text-muted-foreground pt-0 items-center inline-flex justify-center gap-2 whitespace-nowrap rounded-md font-medium transition-colors disabled:pointer-events-none disabled:opacity-50 bg-primary text-primary-foreground hover:bg-primary/90 bg-destructive text-white hover:bg-destructive/90 bg-transparent hover:bg-muted bg-secondary text-secondary-foreground hover:bg-secondary/80 underline-offset-4 hover:underline h-9 px-4 py-2 h-8 px-3 text-xs h-10 px-8 w-9 px-2.5 py-0.5 border-transparent w-full py-1 min-h-16 shrink-0 bg-border h-px h-full w-px animate-pulse bg-muted relative rounded-lg py-3 border-destructive text-destructive mb-1 h-2 overflow-hidden rounded-full transition-all accent-primary h-5 border-2 block h-4 w-4 bg-background shadow transition-transform translate-x-4 translate-x-0 p-1 text-foreground mt-2';

// --- Some HTML ------------------------------------------------------------------------------------

async function htmlPage(code: string, kind: Kind, title: string, { keep, ask }: { keep: (script: Uint8Array) => Promise<string>; ask: Ask }, notes: Note[]): Promise<string> {
  const { html, notes: without } = await bring(code, keep, ask);
  notes.push(...without);
  // Tailwind's own script reads the classes in the page. That is done here, once.
  const wind = /<script\b[^>]*\bsrc\s*=\s*["']?https:\/\/(?:cdn\.tailwindcss\.com|cdn\.jsdelivr\.net\/npm\/@tailwindcss\/browser)[^>]*>\s*<\/script>/iu;
  const styles = wind.test(code) ? `<style>${RESET}${await rulesFor(code)}</style>`.replaceAll('\n', '') : '';
  const body = styles ? html.replace(wind, '') : html;
  const aware = AWARE.test(code);
  if (kind === 'page') {
    // Before all of it, so before any script of its own, and nothing moves down a line.
    const [doctype = ''] = body.match(/^\s*(?:<!--(?:(?!-->)[\s\S])*-->\s*)*<!doctype[^>]*>/iu) ?? [];
    return `${doctype || '<!doctype html>'}<meta charset="utf-8">${prelude(aware, 0)}<style>${GIVEN}</style>${styles}${body.slice(doctype.length)}`;
  }
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(title)}</title>${prelude(aware || /\bclass\s*=\s*["'][^"']*\b(?:c-\w+|ts?|th|box)\b/u.test(code), 0)}<style>${CHAT.replaceAll('\n', '')}</style>${styles}</head><body>${body}</body></html>`;
}

// --- All of it ------------------------------------------------------------------------------------

const inside = async (script: Uint8Array) => `data:text/javascript;base64,${base64(script)}`;

/** Gives a function that makes widgets, and reads and keeps each library once. */
export function widgetMaker({ keep = inside, read, fetch: ask = fetch }: MakerOptions): Maker {
  const known = new Map<string, Promise<unknown>>();
  // What went wrong is tried again the next time.
  const once = <Value>(name: string, work: () => Promise<Value>): Promise<Value> => {
    if (!known.has(name)) known.set(name, work().catch((error: unknown) => { known.delete(name); throw error; }));
    return known.get(name) as Promise<Value>;
  };
  const json = <Value>(file: string) => once(file, async () => JSON.parse(new TextDecoder().decode(await read(file))) as Value);
  const libraries: Libraries = {
    index: () => json<Index>('index.json'),
    icons: () => json<Icons>('icons.json'),
    place: (name) => once(name, async () => keep(await read(`${name}.js`))),
  };

  /** After the page, what a person changed on it, and the script that lays that over it. */
  const changed = async (changes: Changes) => `<script>window.__changes=${JSON.stringify(changes).replace(/</gu, '\\u003c')}</script><script src="${await libraries.place('lay')}"></script>`;

  /** The page of a board: its list, the pages of what runs on it, and the script that draws them. */
  async function board(given: string, title: string, before: string): Promise<Made> {
    let all: Board;
    try {
      all = before && isBoard(before) ? patchBoard(boardFrom(before), given) : boardFrom(given);
    } catch (error) {
      throw error instanceof BoardError ? new WidgetError(error.message) : error;
    }
    const code = boardCode(all);
    if (code.length > LARGEST) throw new WidgetError({ say: 'Larger than 1 MB' });
    const notes: Note[] = [];
    const pages: Record<string, string> = {};
    for (const item of all.items) {
      if (item.kind !== 'html') continue;
      if (isBoard(codeIn(item.code!))) throw new WidgetError(`Item "${item.id}": a board does not go on a board`);
      const made = await make(item.code!);
      pages[item.id] = made.page;
      notes.push(...made.notes);
    }
    const data = (value: unknown) => JSON.stringify(value).replace(/</gu, '\\u003c');
    const page = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(title)}</title>${prelude(true, 0)}<style>body{margin:0}</style></head><body><div class="inkboard"></div><script>window.__board=${data(all)}</script><script>window.__pages=${data(pages)}</script><script src="${await libraries.place('board')}"></script></body></html>`;
    return { page, code, kind: 'board', title, notes };
  }

  const make = async (said: string, title = '', before = ''): Promise<Made> => {
    const given = codeIn(said).replace(/\r\n?/gu, '\n').trim();
    if (isBoard(given)) return board(given, title, before);
    // With nothing to bring along it stays as it is: a comment that cannot be read is not thrown away.
    const carried = changesIn(given) ? null : changesIn(before);
    const code = carried ? withChanges(given, carried) : given;
    if (code.length > LARGEST) throw new WidgetError({ say: 'Larger than 1 MB' });
    const written = withoutChanges(code);
    const changes = changesIn(code);
    const kind = kindOf(written);
    if (!kind) throw new WidgetError({ say: 'Not a component or HTML' });
    const called = title || titleOf(written);
    const notes: Note[] = [];
    const page = kind === 'jsx' ? await componentPage(written, called, libraries, notes) : await htmlPage(written, kind, called, { keep, ask }, notes);
    return { page: changes ? page + await changed(changes) : page, code, kind, title: called, notes };
  };
  return Object.assign(make, { part: (name: 'lay' | 'hand' | 'board' | 'drawn') => libraries.place(name) });
}

const EMPTY = '<div class="inkboard"></div><script>window.__board=';
/** Whether it is the page of a board, and if so the address of what draws it. */
export const drawerOf = (page: string): string | null => (page.includes(EMPTY) ? page.match(/<script src="([^"]*)"><\/script><\/body><\/html>$/u)?.[1] ?? null : null);

/**
 * The page of a board with what was drawn of it already in it, in place of what
 * draws it. `shows`: the address of the part `drawn`. Null where it is no board.
 */
export function drawnPage(page: string, { html, all }: Drawn, shows: string): string | null {
  const from = page.indexOf(EMPTY);
  // What is written on a board has no "<" in it there, so this is no word of it.
  const pages = page.slice(from).match(/<\/script><script>window\.__pages=([^<]*)<\/script>/u)?.[1];
  if (from < 0 || !pages) return null;
  return `${page.slice(0, from)}<script src="${shows}"></script><div class="inkboard">${html}</div><script>window.__shown(${JSON.stringify(all)},${pages})</script></body></html>`;
}

/**
 * The Content-Security-Policy to give the page out with, so that it is as shut
 * in when somebody opens it by itself. `scripts`: where `keep` puts libraries.
 */
export const policyFor = (...scripts: string[]): string => policyShowing({}, ...scripts);
/**
 * The same, and what of the site itself a page of it takes: pictures from
 * `pictures`, those of a site without https, which `https:` does not let in, and
 * the letters of `site`.
 */
export function policyShowing({ pictures = [], site }: { pictures?: string[]; site?: string }, ...scripts: string[]): string {
  const hosts = HOSTS.map((host) => `https://${host}`).join(' ');
  return [
    `sandbox ${SANDBOX}`, "default-src 'none'",
    `script-src 'unsafe-inline' 'unsafe-eval' ${(scripts.length ? scripts : ['data:']).join(' ')} ${hosts}`, ['style-src', "'unsafe-inline'", hosts, ...(site ? [`${site}/faces/`] : [])].join(' '),
    ['font-src data:', hosts, ...(site ? [`${site}/assets/`] : [])].join(' '), ['img-src data: blob: https:', ...pictures].join(' '), 'media-src data: blob: https:', 'worker-src blob:', "base-uri 'none'", "form-action 'none'",
  ].join('; ');
}
