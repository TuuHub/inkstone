// What a page of the manual needs for its first picture, to be sent inside the
// page itself. The rules of the whole app are ten times that and would be
// waited for, and so would the few lines that run before anything is painted.

import type { Pages } from '#core/server/app.ts';

interface Rule { head: string; /** The rules in it, where it holds some for a screen of one kind or a browser that knows something. */ body: string | Rule[] }

/** Where the text that begins with this mark of quotation ends. */
const endOf = (css: string, at: number): number => {
  let end = at + 1;
  while (end < css.length && css[end] !== css[at]) end += css[end] === '\\' ? 2 : 1;
  return end;
};

function rulesOf(css: string): Rule[] {
  const rules: Rule[] = [];
  let begin = 0;
  for (let at = 0; at < css.length; at += 1) {
    const letter = css[at];
    if (letter === '"' || letter === "'") at = endOf(css, at);
    else if (letter === ';') { rules.push({ head: css.slice(begin, at + 1).trim(), body: '' }); begin = at + 1; }
    else if (letter === '{') {
      let end = at + 1;
      for (let deep = 1; end < css.length; end += 1) {
        if (css[end] === '"' || css[end] === "'") end = endOf(css, end);
        else if (css[end] === '{') deep += 1;
        else if (css[end] === '}' && (deep -= 1) === 0) break;
      }
      const head = css.slice(begin, at).trim();
      const body = css.slice(at + 1, end);
      rules.push({ head, body: /^@(?:media|supports|layer|container)\b/u.test(head) ? rulesOf(body) : body });
      at = end;
      begin = end + 1;
    }
  }
  return rules;
}

/** Cut at the commas that are not inside brackets. */
function each(selectors: string): string[] {
  const all = [''];
  let deep = 0;
  for (const letter of selectors) {
    if (letter === '(' || letter === '[') deep += 1;
    if (letter === ')' || letter === ']') deep -= 1;
    if (letter === ',' && !deep) all.push('');
    else all[all.length - 1] += letter;
  }
  return all;
}
/** Without what stands in brackets, which may be there or not, and without states. */
function bare(selector: string): string {
  let [text, deep] = ['', 0];
  for (const letter of selector) {
    if (letter === '(' || letter === '[') deep += 1;
    else if (letter === ')' || letter === ']') deep -= 1;
    else if (!deep) text += letter;
  }
  return text.replaceAll(/::?[\w-]+/gu, '');
}

/** The rules that may say something about one of these pages. Rather one too many: what is left out jumps when the rest comes. */
export function rulesFor(css: string, pages: readonly string[]): string {
  const [classes, tags] = [new Set<string>(), new Set(['html', 'head', 'body'])];
  for (const page of pages) {
    for (const [, names] of page.matchAll(/\sclass="([^"]*)"/gu)) for (const name of names!.split(/\s+/u)) classes.add(name);
    for (const [, tag] of page.matchAll(/<([a-z][\w-]*)/gu)) tags.add(tag!);
  }
  const may = (selector: string): boolean => {
    const text = bare(selector);
    return [...text.matchAll(/\.([\w-]+)/gu)].every(([, name]) => classes.has(name!))
      && [...text.replaceAll(/[.#][\w-]+/gu, '').matchAll(/[a-z][\w-]*/gu)].every(([tag]) => tags.has(tag));
  };
  const some = (rules: Rule[]): string => rules.map(({ head, body }) => {
    if (typeof body !== 'string') { const inside = some(body); return inside && `${head}{${inside}}`; }
    if (!body && head.endsWith(';')) return head;
    if (head.startsWith('@')) return `${head}{${body}}`;
    const selectors = each(head).filter(may);
    return selectors.length ? `${selectors.join()}{${body}}` : '';
  }).join('');
  return some(rulesOf(css.replaceAll(/\/\*[\s\S]*?\*\//gu, '')));
}

/**
 * The words are in the page, and there before the face they are set in, which is asked for with it. Drawn in
 * another one meanwhile, their lines would break elsewhere, and all that is under them would jump. So they are
 * seen once it is there, and without it where it takes long. Whoever has hidden the page already shows it again.
 */
const FACED = `(() => {
  const page = document.documentElement;
  if (page.style.visibility) return;
  page.style.visibility = 'hidden';
  const show = () => { page.style.visibility = ''; };
  Promise.race([document.fonts.load("450 1em 'Inter Variable'"), new Promise((done) => { setTimeout(done, 1000); })]).then(show, show);
})();`;

export interface First {
  /** The page with all of that in it. The sheet of the app comes after the text, and the app after both. */
  into: (page: string) => string;
  /** What its scripts are allowed by: they stand in the page, where no others may. */
  allowed: string;
}

/** `drawn`: every page there is, so that all of them get the same. Null while the app isn't built. */
export async function openFirst(pages: Pages, drawn: () => string[]): Promise<First | null> {
  const index = await pages.index();
  const [link, sheet] = /<link rel="stylesheet"[^>]*href="(\/assets\/[^"]+\.css)"[^>]*>/u.exec(index) ?? [];
  const reader = /"\/(assets\/reader-[\w-]+\.js)"/u.exec(index)?.[1];
  if (!link || !sheet) return null;
  const read = async (path: string) => (await pages.file(path, new Request(`http://localhost${path}`), {})).text();
  const [css, theme] = await Promise.all([read(sheet), read('/theme.js')]);
  const early = theme.replaceAll(/^\s*\/\/.*\n/gmu, '').trim();
  const style = rulesFor(css, drawn());
  // One file names the next, and each would be another way there and back.
  const parts = new Set(reader ? [`/${reader}`] : []);
  for (const part of parts) for (const [, next] of (await read(part)).matchAll(/(?:from|import)\s*"\.\/([\w.-]+\.js)"/gu)) parts.add(`/assets/${next}`);
  const ahead = [...parts].map((part) => `<link rel="modulepreload" crossorigin href="${part}">`).join('');
  return {
    allowed: [early, FACED].map((script) => `'sha256-${new Bun.CryptoHasher('sha256').update(script).digest('base64')}'`).join(' '),
    into: (page) => page
      .replace(/<script([^>]*) src="\/theme\.js"><\/script>/u, (_, how: string) => `<script${how}>${early}</script><style>${style}</style><script${how}>${FACED}</script>`)
      .replace(link, '')
      .replace('</head>', () => `${ahead}</head>`)
      .replace('</body>', () => `${link}</body>`),
  };
}
