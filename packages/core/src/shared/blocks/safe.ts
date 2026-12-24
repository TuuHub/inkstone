// What a block somebody defined may put on a page. A definition can come from a
// stranger, and what it draws ends up in the middle of somebody's site: so it
// holds no scripts, it cannot reach past its own box, and it is always whole,
// whatever its author left open.

import { themed } from '../../../../text/src/theme.ts';

const HTML = 'a abbr address article aside audio b bdi bdo blockquote br caption cite code col colgroup data dd del details dfn div dl dt em figcaption figure footer h2 h3 h4 h5 h6 header hr i img ins kbd li mark meter ol p picture pre progress q rp rt ruby s samp section small source span strong sub summary sup table tbody td tfoot th thead time tr u ul var video wbr';
const DRAWN = 'circle defs ellipse g line lineargradient path polygon polyline radialgradient rect stop svg text tspan';
const TAGS = new Set(`${HTML} ${DRAWN}`.split(' '));
/** SVG is particular about these. */
const CASED: Record<string, string> = { lineargradient: 'linearGradient', radialgradient: 'radialGradient', viewbox: 'viewBox', preserveaspectratio: 'preserveAspectRatio', gradientunits: 'gradientUnits', gradienttransform: 'gradientTransform' };
const VOID = new Set(['br', 'col', 'hr', 'img', 'source', 'wbr']);
/** What only stands in a list or a table. Elsewhere a browser ends the item or the cell of the page that the block lies in. */
const HOMES: Record<string, string[]> = { li: ['ul', 'ol'], dd: ['dl'], dt: ['dl'], ...Object.fromEntries('caption col colgroup tbody td tfoot th thead tr'.split(' ').map((tag) => [tag, ['table']])) };
// A browser ends some of what is open by itself when another begins. That is written out here, or the ends
// that follow would be taken for those of the box and of what it stands in. Each: what it ends, and how far up it looks.
const CELLS = ['td', 'th', 'caption'];
const HEADINGS = ['h2', 'h3', 'h4', 'h5', 'h6'];
const PARTS = ['caption', 'col', 'colgroup', 'tbody', 'tfoot', 'thead'];
const ENDS: Record<string, [string[], string[]]> = {
  li: [['li'], ['ul', 'ol']], dd: [['dd', 'dt'], ['dl']], dt: [['dd', 'dt'], ['dl']], table: [['table'], CELLS],
  ...Object.fromEntries(HEADINGS.map((tag) => [tag, [HEADINGS, CELLS]])),
  ...Object.fromEntries(PARTS.map((tag) => [tag, [[...PARTS, 'tr', 'td', 'th'], ['table']]])),
  rt: [['rt', 'rp', 'dd', 'dt', 'li', 'p'], ['ruby']], rp: [['rt', 'rp', 'dd', 'dt', 'li', 'p'], ['ruby']],
  tr: [['tr', 'td', 'th', 'caption', 'colgroup'], ['table']], td: [['td', 'th', 'caption', 'colgroup'], ['table']], th: [['td', 'th', 'caption', 'colgroup'], ['table']],
};
/** Taken out with all that is in them. Other tags that are not known leave their words behind. */
const SILENT = 'script style template textarea title noscript iframe object embed select option math head';

const ANYWHERE = new Set('class dir hidden lang role style title'.split(' '));
const ON: Record<string, string> = {
  a: 'href target rel', img: 'src alt width height loading decoding srcset sizes referrerpolicy', source: 'src srcset sizes type media width height',
  video: 'src poster controls loop muted playsinline preload width height', audio: 'src controls loop preload', time: 'datetime', data: 'value', q: 'cite', blockquote: 'cite',
  ol: 'start type reversed', li: 'value', td: 'colspan rowspan', th: 'colspan rowspan scope', col: 'span', colgroup: 'span', details: 'open name', meter: 'value min max low high optimum', progress: 'value max',
};
const SHAPES = new Set('cx cy d dx dy fill fill-opacity fill-rule clip-rule font-size font-weight gradienttransform gradientunits height offset opacity points preserveaspectratio r rx ry stop-color stop-opacity stroke stroke-dasharray stroke-dashoffset stroke-linecap stroke-linejoin stroke-opacity stroke-width text-anchor dominant-baseline transform viewbox width x x1 x2 y y1 y2'.split(' '));

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", colon: ':', tab: '\t', newline: '\n', sol: '/', lpar: '(', rpar: ')' };
const decode = (text: string) => text.replace(/&(?:#x([0-9a-f]+)|#(\d+)|([a-z]+));?/giu, (whole, hex?: string, number?: string, name?: string) => {
  if (name) return NAMED[name.toLowerCase()] ?? whole;
  const code = hex ? parseInt(hex, 16) : Number(number);
  return code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code < 0xe000) ? String.fromCodePoint(code) : '';
});
export const escapeHtml = (text: string) => text.replace(/[&<>"']/gu, (letter) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[letter]!);
/** The same, but what is a letter's name already stays one. */
const again = (text: string) => text.replace(/&(?!(?:[a-z][a-z0-9]*|#\d+|#x[0-9a-f]+);)|[<>"]/giu, (letter) => escapeHtml(letter));

/** Where a line goes on, inside a value somebody wrote. */
export const BREAK = '\uE002';

const LINK = /^(?:https?:\/\/|mailto:|tel:|\/(?!\/)|#)/iu;
const SOURCE = /^(?:https?:\/\/|\/(?!\/)|data:image\/(?:png|jpeg|gif|webp|avif);base64,)/iu;
/** An address as a browser reads it: without what it would skip. */
const clean = (address: string) => address.replace(/[\u0000-\u0020\u007f\u00a0]+/gu, (space) => (space.includes(' ') ? '%20' : '')).replace(/^(?:%20)+|(?:%20)+$/gu, '');
export const isLink = (address: string) => LINK.test(clean(address));
export const isSource = (address: string) => SOURCE.test(clean(address));

function attribute(tag: string, name: string, raw: string, prefix: string): string | null {
  const drawn = DRAWN.split(' ').includes(tag);
  const known = ANYWHERE.has(name) || /^(?:aria|data)-[a-z0-9-]+$/u.test(name) || ON[tag]?.split(' ').includes(name) || (drawn && SHAPES.has(name));
  if (!known) return null;
  let value = decode(raw).replaceAll(BREAK, ' ');
  if (name === 'href' || name === 'cite') {
    if (!isLink(value)) return null;
    value = clean(value);
  } else if (name === 'src' || name === 'poster') {
    if (!isSource(value)) return null;
    value = clean(value);
  } else if (name === 'srcset') {
    const all = value.split(/,\s+/u).map((one) => one.trim()).filter((one) => isSource(one.split(/\s/u)[0]!));
    if (!all.length) return null;
    value = all.join(', ');
  } else if (name === 'style') {
    value = declarations(value);
    if (!value) return null;
  } else if (name === 'class') {
    value = value.split(/\s+/u).filter(Boolean).map((one) => `${prefix}${one}`).join(' ');
    if (!value) return null;
  } else if (name === 'target') {
    value = '_blank';
  } else if (drawn && /url\s*\(/iu.test(value)) return null;
  return `${CASED[name] ?? name}="${escapeHtml(value)}"`;
}

/** Where a tag that begins at `from` ends, or -1 when it does not. */
function endOf(text: string, from: number): number {
  let quote = '';
  for (let index = from; index < text.length; index += 1) {
    const letter = text[index]!;
    if (quote) { if (letter === quote) quote = ''; } else if (letter === '"' || letter === "'") quote = letter;
    else if (letter === '>') return index;
  }
  return -1;
}
const PAIR = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/gu;

/**
 * Written out again from what was understood of it: every tag known, every
 * quote closed, every element ended. `slots` are pieces that are safe already.
 */
export function safeHtml(source: string, prefix: string, slots: Record<string, string> = {}): string {
  const text = source.replace(/<!--[\s\S]*?(?:-->|$)/gu, '').replace(new RegExp(`<(${SILENT.replaceAll(' ', '|')})\\b[\\s\\S]*?(?:<\\/\\1\\s*>|$)`, 'giu'), '');
  const open: { tag: string; written: string }[] = [];
  let out = '';
  let at = 0;
  const leave = (from: number) => { for (const { written } of open.splice(from).reverse()) out += `</${written}>`; };
  const say = (words: string) => { out += again(words).replaceAll(BREAK, '<br>').replace(/[\uE000-\uE001]\w*/gu, (key) => slots[key] ?? ''); };
  while (at < text.length) {
    const next = text.indexOf('<', at);
    if (next < 0) { say(text.slice(at)); break; }
    say(text.slice(at, next));
    const name = text.slice(next, next + 40).match(/^<(\/?)([a-z][a-z0-9]*)(?=[\s/>])/iu);
    const end = name ? endOf(text, next) : -1;
    if (!name || end < 0) { say('<'); at = next + 1; continue; }
    const inside = text.slice(next + name[0].length, end);
    at = end + 1;
    const tag = name[2]!.toLowerCase();
    if (!TAGS.has(tag)) continue;
    const isLost = Boolean(HOMES[tag]) && !open.some((one) => HOMES[tag]!.includes(one.tag));
    if (isLost && VOID.has(tag)) continue;
    const written = isLost ? 'div' : CASED[tag] ?? tag;
    if (name[1]) {
      const depth = open.findLastIndex((one) => one.tag === tag);
      if (depth < 0) continue;
      leave(depth);
      continue;
    }
    const drawing = open.findIndex((one) => one.tag === 'svg');
    // Nothing but drawings is in a drawing: it ends there.
    if (drawing >= 0 && tag !== 'a' && !DRAWN.split(' ').includes(tag)) leave(drawing);
    if (ENDS[tag]) {
      const [those, until] = ENDS[tag]!;
      const from = open.findLastIndex((one) => until.includes(one.tag));
      const first = open.findIndex((one, index) => index > from && those.includes(one.tag));
      if (first >= 0) leave(first);
    }
    const seen = new Set<string>();
    const attributes = [...inside.matchAll(PAIR)].flatMap(([, called, double, single, bare]) => {
      const key = called!.toLowerCase();
      if (seen.has(key)) return [];
      seen.add(key);
      return attribute(tag, key, double ?? single ?? bare ?? '', prefix) ?? [];
    });
    if (tag === 'img' && !attributes.some((one) => /^src(?:set)?=/u.test(one))) continue;
    if (attributes.includes('target="_blank"')) attributes.push('rel="noopener"');
    out += `<${[written, ...attributes.filter((one, index) => !one.startsWith('rel=') || index === attributes.length - 1)].join(' ')}>`;
    if (!VOID.has(tag)) {
      if (/\/\s*$/u.test(inside) && DRAWN.split(' ').includes(tag)) out += `</${written}>`;
      else open.push({ tag, written });
    }
  }
  leave(0);
  return out;
}

// --- Styles -------------------------------------------------------------------------

/** What would load something, run something, or leave the block's own place. */
const BAD = /(?:url|image-set|src|element|paint)\s*\(|expression|javascript:|behavior|-moz-binding|@|[<>{}]|\\/iu;
const GOOD_URL = /url\(\s*(?:"(https:\/\/[^"\\)]*|data:image\/[^"\\)]*)"|'(https:\/\/[^'\\)]*|data:image\/[^'\\)]*)'|(https:\/\/[^\s"'\\)]*|data:image\/[^\s"'\\)]*))\s*\)/giu;
const isGood = (name: string, value: string) =>
  /^(?:--[\w-]+|-?[a-z][a-z-]*)$/iu.test(name) && !BAD.test(value.replace(GOOD_URL, '').replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'/gu, '')) && (name.toLowerCase() !== 'position' || /^(?:static|relative|absolute)(?:\s*!\s*important)?$/iu.test(value));

const CLOSED: Record<string, string> = { '(': ')', '[': ']', '{': '}' };

/**
 * Splits at `mark` where it is not inside brackets or quotes, as a browser does: a bracket that closes nothing
 * is nothing, and a quote ends with its line. What leaves something open is left out, or it would take in what
 * comes after it.
 */
function split(text: string, mark: string): string[] {
  const parts: string[] = [];
  const open: string[] = [];
  let [quote, from, isTorn] = ['', 0, false];
  const part = (to: number) => { if (!isTorn) parts.push(text.slice(from, to)); from = to + 1; isTorn = false; };
  for (let index = 0; index < text.length; index += 1) {
    const letter = text[index]!;
    if (quote) { if (letter === '\\') index += 1; else if (letter === quote) quote = ''; else if (/[\n\r\f]/u.test(letter)) { quote = ''; isTorn = true; } }
    else if (letter === '"' || letter === "'") quote = letter;
    else if (letter in CLOSED) open.push(CLOSED[letter]!);
    else if (letter === open.at(-1)) open.pop();
    else if (letter === mark && !open.length) part(index);
  }
  if (!quote && !open.length) part(text.length);
  return parts;
}

const declared = (body: string): string[] => split(body.replace(/\/\*[\s\S]*?(?:\*\/|$)/gu, ' '), ';').flatMap((one) => {
  const colon = one.indexOf(':');
  const [name, value] = [one.slice(0, colon).trim(), one.slice(colon + 1).trim()];
  return colon > 0 && value && isGood(name, value) ? [`${name}:${value}`] : [];
});
const declarations = (body: string): string => themed(declared(body).join(';'));
/** Room around a block. Less than none would draw it over what is beside it. */
const ROOM = /^margin(?:-[a-z-]+)?:(?:(?:auto|\d*\.?\d+(?:[a-z]+|%)?|var\(--ink-[\w-]+\))(?:\s+|(?=!|$))){1,4}(?:!\s*important)?$/iu;

interface Rule { head: string; body: string; block: boolean }

/** The rules of a sheet, one level deep. What is not closed ends where the sheet does. */
function rules(css: string): Rule[] {
  const found: Rule[] = [];
  let [depth, quote, from, opened] = [0, '', 0, 0];
  for (let index = 0; index <= css.length; index += 1) {
    const letter = css[index];
    if (letter === undefined) {
      if (depth > 0) found.push({ head: css.slice(from, opened).trim(), body: css.slice(opened + 1), block: true });
      break;
    }
    if (quote) { if (letter === '\\') index += 1; else if (letter === quote || letter === '\n') quote = ''; }
    else if (letter === '"' || letter === "'") quote = letter;
    else if (letter === '{') { if (depth === 0) opened = index; depth += 1; }
    else if (letter === '}') {
      if (depth === 0) { from = index + 1; continue; }
      depth -= 1;
      if (depth === 0) { found.push({ head: css.slice(from, opened).trim(), body: css.slice(opened + 1, index), block: true }); from = index + 1; }
    } else if (letter === ';' && depth === 0) {
      found.push({ head: css.slice(from, index).trim(), body: '', block: false });
      from = index + 1;
    }
  }
  return found;
}

/** `&` is the block itself; everything else is somewhere in it. */
function selector(one: string, root: string, prefix: string): string | null {
  const text = one.trim();
  // Outside a string a `/` can only be half a comment.
  if (!text || /[<{}\\]/u.test(text) || text.replace(/"[^"]*"|'[^']*'/gu, '').includes('/')) return null;
  // What stands before the block, such as `.dark &`, is the page's own.
  const at = Math.max(0, text.indexOf('&'));
  const named = text.slice(0, at) + text.slice(at).replace(/("[^"]*"|'[^']*')|\.(-?[a-z_][\w-]*)/giu, (whole, quoted?: string, name?: string) => (quoted ? whole : `.${prefix}${name}`));
  if (!named.includes('&')) return /^[>+~]/u.test(named) ? (named.startsWith('>') ? `${root} ${named}` : null) : `${root} ${named}`;
  // Beside the block is somebody else's, and so is what `:has(&)` would be about.
  if (/&[^\s>]*\s*[+~]/u.test(named)) return null;
  // Not in brackets: `body:is(:not(b), &)` is the page.
  let [depth, quote, whole] = [0, '', ''];
  for (const letter of named) {
    if (quote) { if (letter === quote) quote = ''; } else if (letter === '"' || letter === "'") quote = letter;
    else if (letter === '(' || letter === '[') depth += 1;
    else if (letter === ')' || letter === ']') depth -= 1;
    if (letter === '&' && (depth || quote)) return null;
    whole += letter === '&' ? root : letter;
  }
  return whole;
}

/** A sheet that touches nothing outside `root`. `box`: what is around that, and has its margins. */
export function safeCss(source: string, root: string, prefix: string, box = ''): string {
  // A `<` is a comparison, or it could be the end of the sheet. Whatever is taken out leaves a space, and comments go last: else what is left on both sides becomes a new one.
  const css = source.replace(/[\r\n\f]+\s*/gu, ' ').replace(/<(?![\s=\d])/gu, ' ').replace(/\/\*[\s\S]*?(?:\*\/|$)/gu, ' ');
  return rules(css).map(({ head, body, block }) => {
    if (!block || !split(head, ';').length) return '';
    if (/^@(?:media|supports|container)\b/iu.test(head)) {
      const inner = /[<{}\\]|url\s*\(/iu.test(head.replace(/<=?/gu, '')) ? '' : safeCss(body, root, prefix, box);
      return inner && `${head}{${inner}}`;
    }
    if (/^@keyframes\s+[\w-]+$/iu.test(head)) {
      const steps = rules(body).flatMap((step) => { const inner = declarations(step.body); return /^[\d\s.,%a-z]+$/iu.test(step.head) && inner ? [`${step.head}{${inner}}`] : []; }).join('');
      return steps && `${head}{${steps}}`;
    }
    if (head.startsWith('@')) return '';
    const heads = split(head, ',').flatMap((one) => selector(one, root, prefix) ?? []);
    if (!heads.length) return '';
    // Rules inside a rule stand after it, on their own.
    const isRoot = Boolean(box) && heads.every((one) => one === root);
    const own = body.replace(/[^;{}]*\{[\s\S]*\}/u, '');
    const inner = own === body ? '' : rules(body).filter((rule) => rule.block)
      .map((rule) => (rule.head.startsWith('@') ? safeCss(`${rule.head}{&{${rule.body}}}`, heads[0]!, prefix, isRoot ? box : '')
        : safeCss(`${split(rule.head, ',').map((part) => (part.includes('&') ? part : `& ${part}`)).join(',')}{${rule.body}}`, heads.length > 1 ? `:is(${heads.join(',')})` : heads[0]!, prefix))).join('');
    const all = declared(own);
    // Up and down it is the box that keeps its distance. To the sides it is the block, which may stand in the middle of it.
    const rooms = isRoot ? all.filter((one) => ROOM.test(one)) : [];
    const must = rooms.some((one) => one.includes('!')) ? '!important' : '';
    const room = rooms.length ? themed([...rooms, `margin-inline:0${must}`].join(';')) : '';
    const lines = rooms.length ? [...rooms, `margin-block:0${must}`] : [];
    const said = themed([...lines, ...all.filter((one) => !isRoot || !ROOM.test(one))].join(';'));
    return `${room && `${box}{${room}}`}${said && `${heads.join(',')}{${said}}`}${inner}`;
  }).join('');
}

/** Where a block fetches something from, for whoever is about to take one in. */
export function hostsIn(...sources: string[]): string[] {
  return [...new Set(sources.flatMap((source) => [...source.matchAll(/https?:\/\/([^\s/"'(){}<>?#]+)/giu)].map((match) => match[1]!.toLowerCase())))];
}
