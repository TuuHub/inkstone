// What Word and Google Docs put on the clipboard. Word writes a list as lines
// that begin with a sign and some spaces, says elsewhere that they are one, and
// names pictures by files on its own machine: those come beside it, as RTF.

import { waitsAt } from './bring.ts';

/** Where a line of a list stands, and how it began. */
interface Line { element: Element; level: number; start: number | null; parts: Node[] }

const styleOf = (element: Element) => element.getAttribute('style') ?? '';
const TYPED = /font-family:\s*["']?(?:courier|consolas|menlo|monaco|cascadia|[\w ]+ (?:mono|code)\b)/iu;
const COUNTED = /^\(?(?:(\d{1,4})|[a-z]{1,5}|[一二三四五六七八九十]{1,3})[.)、．）]/iu;

/** The lines of one list, each under the last one that stood further out. */
function listOf(lines: Line[], page: Document): Element {
  const make = ({ start }: Line) => {
    const list = page.createElement(start === null ? 'ul' : 'ol');
    if (start !== null && start !== 1) list.setAttribute('start', String(start));
    return list;
  };
  const root = make(lines[0]!);
  const open = [{ level: lines[0]!.level, list: root }];
  for (const line of lines) {
    while (open.length > 1 && line.level < open.at(-1)!.level) open.pop();
    const { level, list } = open.at(-1)!;
    if (line.level > level && list.lastElementChild) {
      const inner = make(line);
      list.lastElementChild.append(inner);
      open.push({ level: line.level, list: inner });
    }
    const item = page.createElement('li');
    const words = page.createElement('p');
    words.append(...line.parts);
    item.append(words);
    open.at(-1)!.list.append(item);
  }
  return root;
}

/** A line of Word's: its sign says whether it is counted. */
function wordLine(element: Element): Line | null {
  const level = /mso-list:\s*l\d+\s+level(\d)/iu.exec(styleOf(element))?.[1];
  const sign = level && [...element.querySelectorAll('span')].find((span) => /mso-list:\s*ignore/iu.test(styleOf(span)));
  if (!sign) return null;
  const counted = COUNTED.exec(sign.textContent.trim());
  // A title with a number keeps both, with one space between them.
  if (/^H\d$/u.test(element.nodeName)) { sign.replaceWith(`${sign.textContent.trim()} `); return null; }
  sign.remove();
  return { element, level: Number(level), start: counted ? Number(counted[1] ?? 1) : null, parts: [...element.childNodes] };
}

/** A line of Word on the web, where each is a list by itself. */
function webLine(element: Element): Line | null {
  const item = element.matches('.ListContainerWrapper') ? element.querySelector('li') : null;
  if (!item) return null;
  const counted = item.parentElement!.matches('ol');
  return { element, level: Number(item.dataset.ariaLevel ?? 1), start: counted ? Number(item.dataset.ariaPosinset ?? item.parentElement!.getAttribute('start') ?? 1) : null, parts: [...item.querySelectorAll('p')].flatMap((words) => [...words.childNodes]) };
}

function joinLines(root: ParentNode, page: Document): void {
  const lines = [...root.querySelectorAll('[style*="mso-list" i], .ListContainerWrapper')].flatMap((element) => wordLine(element) ?? webLine(element) ?? []);
  let list: Line[] = [];
  const end = () => { if (list.length) { list[0]!.element.before(listOf(list, page)); list.forEach(({ element }) => element.remove()); } list = []; };
  for (const line of lines) {
    const last = list.at(-1);
    // Bullets after numbers on the same level are another list.
    const same = list.findLast(({ level }) => level <= line.level);
    if (last && (last.element.nextElementSibling !== line.element || (same?.level === line.level && (same.start === null) !== (line.start === null)))) end();
    list.push(line);
  }
  end();
}

/** The pictures in what Word says as RTF, in their order. Null for one of a kind no browser shows. */
export function picturesOfRtf(rtf: string): (Blob | null)[] {
  const pieces = rtf.split(rtf.includes('\\shppict') ? '\\shppict' : /\\pict(?![a-z])/u).slice(1);
  return pieces.map((piece) => {
    const at = /\\(png|jpeg)blip(?![a-z])/u.exec(piece);
    // The other kind stands beside it for old programs.
    const old = piece.indexOf('\\nonshppict');
    if (!at || (old >= 0 && old < at.index)) return null;
    let from = at.index + at[0].length;
    const named = piece.indexOf('\\blipuid', from);
    if (named >= 0) from = piece.indexOf('}', named) + 1;
    const body = piece.slice(from, piece.indexOf('}', from));
    // What is left before the picture itself are words such as `\bliptag12`.
    const hex = body.slice(Math.max(0, body.lastIndexOf('\\'))).replace(/^\\[a-z]+-?\d* ?/u, '').replace(/\s+/gu, '');
    if (hex.length < 16 || /[^\da-f]/iu.test(hex)) return null;
    const bytes = new Uint8Array(hex.length >> 1);
    for (let index = 0; index < bytes.length; index += 1) bytes[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
    return new Blob([bytes], { type: `image/${at[1]}` });
  });
}

function blobOf(data: string): Blob | null {
  const [, type, coded] = /^data:(image\/[\w.+-]+)(?:;[\w=-]+)*;base64,/iu.exec(data.slice(0, 200)) ? [null, data.slice(5, data.indexOf(';')), data.slice(data.indexOf(',') + 1)] : [];
  if (!type) return null;
  try { return new Blob([Uint8Array.from(atob(coded!), (letter) => letter.charCodeAt(0))], { type }); } catch { return null; }
}

/**
 * Pictures that are only on the clipboard are taken in by `take`, which says
 * where they are from now on. One that is nowhere to be had goes: nobody could see it.
 */
export function takePasted(root: ParentNode, rtf: string, take: (picture: Blob) => string): void {
  const all = [...root.querySelectorAll('img')];
  const away = all.filter((image) => /^file:/iu.test(image.getAttribute('src') ?? ''));
  const beside = away.length && rtf ? picturesOfRtf(rtf) : [];
  for (const image of all) {
    const src = image.getAttribute('src') ?? '';
    const at = away.indexOf(image);
    if (at < 0 && (!/^(?:data|blob):/iu.test(src) || waitsAt(image))) continue;
    // With one more or less there, nobody can say which is which.
    const picture = at < 0 ? blobOf(src) : beside.length === away.length ? beside[at] : null;
    const now = picture ? take(picture) : '';
    if (!now) { image.remove(); continue; }
    image.setAttribute('src', now);
    // How large it was on that paper says nothing of how large it is.
    image.removeAttribute('width');
    image.removeAttribute('height');
  }
}

/** Works on `root` in place. */
export function settleOffice(root: HTMLElement): void {
  const page = root.ownerDocument;
  const word = root.querySelector('[class^="Mso"], [style*="mso-" i], .ListContainerWrapper') !== null;
  const docs = root.querySelector('[id^="docs-internal-guid"]');
  if (!word && !docs) return;
  if (word) {
    // The line above the notes at the foot of a page.
    root.querySelectorAll(':is([style*="footnote-list" i], [style*="endnote-list" i]) > :is(hr, br)').forEach((line) => line.remove());
    for (const title of root.querySelectorAll('p.MsoTitle')) { const heading = page.createElement('h1'); heading.append(...title.childNodes); title.replaceWith(heading); }
    joinLines(root, page);
  }
  // Neither has code. Whoever writes it there takes a typewriter's letters.
  for (const span of root.querySelectorAll('span[style*="font-family" i]')) {
    if (!TYPED.test(styleOf(span)) || !span.textContent.trim() || span.closest('code, pre') || span.querySelector('img, br, code')) continue;
    const code = page.createElement('code');
    code.append(...span.childNodes);
    span.replaceWith(code);
  }
  // Both leave an empty line between things, which stand apart here by themselves.
  root.querySelectorAll('br.Apple-interchange-newline').forEach((line) => line.remove());
  for (const line of docs?.querySelectorAll(':scope > br') ?? []) line.remove();
  for (const line of root.querySelectorAll('p')) if (!line.textContent.replace(/\u00A0/gu, ' ').trim() && !line.querySelector('img, table, video, iframe, math') && !line.closest('td, th')) line.remove();
}
