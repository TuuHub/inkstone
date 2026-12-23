// What a site's generator, or an app for notes, reads in Markdown beside
// Markdown: the shortcodes of Hugo, the tags of Hexo and Jekyll, the boxes of
// Docusaurus, VuePress and MkDocs, the comments of Obsidian. Each becomes plain
// Markdown as GitHub reads it. One that is not known stays as it stands.

/** The kinds of box there are in `> [!note]`, as GitHub and Obsidian write it. */
export const ALERTS = ['note', 'info', 'abstract', 'summary', 'tldr', 'todo', 'tip', 'hint', 'success', 'check', 'done', 'important', 'example', 'question', 'help', 'faq', 'warning', 'attention', 'caution', 'danger', 'error', 'failure', 'bug'] as const;
const isAlert = (word: string) => (ALERTS as readonly string[]).includes(word);

/** How two things are written that Markdown has no sign for. */
export interface Boxes {
  /** What is folded away under a title. Else it is a `<details>`. */
  fold: (title: string, inside: string) => string;
  /** Words with a sign beside them, as Notion has it. Else it is a quote that begins with the sign. */
  sign: (sign: string, inside: string) => string;
}
const PLAIN: Boxes = {
  fold: (title, inside) => `<details>\n<summary>${title.replaceAll('&', '&amp;').replaceAll('<', '&lt;')}</summary>\n\n${inside}\n\n</details>`,
  sign: (sign, inside) => lined(`${sign} ${inside}`),
};

/** Code is what it is, with whatever signs are in it. */
export const CODE = /^([^\S\n]*)(`{3,}|~{3,})[^\n]*\n(?:[\s\S]*?\n)??[^\S\n]*\2[^\n]*$|(?<!`)(`+)(?!`)[^\n]*?(?<!`)\3(?!`)/gmu;

const PICTURE = /\.(?:jpe?g|png|gif|webp|avif|svg)(?:[?#]\S*)?$/iu;
const bare = (text = '') => text.trim().replace(/^(["'“])([\s\S]*)(["'”])$/u, '$2');

/** An empty line, however many of them meet. */
const GAP = '\n\u0001\n';
const settled = (text: string) => text.replace(/\s*\u0001[\s\u0001]*/gu, '\n\n');

/** `a "b c" d=e f="g h"`: those with a name, and the rest in their order. */
function said(text: string): { named: Record<string, string>; rest: string[] } {
  const named: Record<string, string> = {};
  const rest: string[] = [];
  for (const [, name, a, b, c, plain] of text.matchAll(/(?:([\w-]+)\s*[=:]\s*)?(?:"((?:[^"\\]|\\.)*)"|'([^']*)'|`([^`]*)`|(\S+))/gu)) {
    const value = (a ?? b ?? c ?? plain ?? '').replace(/\\"/gu, '"');
    if (name) named[name.toLowerCase()] = value;
    else rest.push(value);
  }
  return { named, rest };
}

/** Hexo has the name of a file first, then the rest. */
const titled = (given: string): string => ` ${given}`.split(/\s(?:\w+:|https?:)/u)[0]!.trim();
/** A language, and the name of the file as most read it there. */
const withTitle = (lang = '', name = ''): string => {
  // A tick would end the line for whoever reads it.
  const clean = name.replace(/[`\s]+/gu, ' ').replaceAll('"', "'").trim();
  return clean ? `${lang || 'text'} title="${clean}"` : lang;
};

const picture = (src: string, alt = '', under = '') => `${GAP}![${bare(alt).replace(/[[\]]/gu, '')}](<${src}>)${under.trim() ? `\n*${under.trim().replace(/\*/gu, '')}*` : ''}${GAP}`;
const alone = (address: string) => `${GAP}${address}${GAP}`;
const lined = (text: string) => text.trim().split('\n').map((line) => `> ${line}`.trimEnd()).join('\n');

/** What colours and other names for a box come to. */
const KINDS: Record<string, string> = { primary: 'info', secondary: 'note', default: 'note', light: 'note', simple: 'note', details: 'note', quote: 'note', seealso: 'info', green: 'success', blue: 'info', orange: 'warning', yellow: 'warning', red: 'danger', modern: 'note', flat: 'note' };
const kindOf = (...words: (string | undefined)[]): string | undefined => words.map((word) => word?.toLowerCase() ?? '').map((word) => (isAlert(word) ? word : Object.hasOwn(KINDS, word) ? KINDS[word] : undefined)).find(Boolean);
const box = (kind: string | undefined, title: string | undefined, inside: string) => `${GAP}> [!${kind ?? 'note'}]${title?.trim() ? ` ${bare(title)}` : ''}\n${lined(inside)}${GAP}`;

/** Names for a box in the themes that are used most. */
const BOXES = 'note|notice|admonition|alert|callout|hint|tip|warning|info|important|danger|caution';
const FILMS: Record<string, (of: string, more?: string) => string> = {
  youtube: (id) => `https://www.youtube.com/watch?v=${id}`,
  vimeo: (id) => `https://vimeo.com/${id}`,
  bilibili: (id) => `https://www.bilibili.com/video/${id}`,
  instagram: (id) => `https://www.instagram.com/p/${id}/`,
  gist: (user, id) => (id ? `https://gist.github.com/${user}/${id}` : `https://gist.github.com/${user}`),
};

/** `mdx`: with what is brought in and handed out on top, and notes in braces. */
export function spelled(text: string, { mdx = false, boxes = PLAIN }: { mdx?: boolean; boxes?: Boxes } = {}): string {
  const codes: string[] = [];
  const hide = (code: string) => `\u0000${codes.push(code) - 1}\u0000`;
  const show = (part: string): string => settled(part).replace(/\u0000(\d+)\u0000/gu, (_match, index: string) => show(codes[Number(index)]!));
  const code = (lang: string | undefined, inside: string) => {
    const lines = show(inside).replace(/^\n+|\s+$/gu, '');
    const fence = '`'.repeat(Math.max(3, ...[...lines.matchAll(/`+/gu)].map(([ticks]) => ticks.length + 1)));
    return `${GAP}${hide(`${fence}${lang ?? ''}\n${lines}\n${fence}`)}${GAP}`;
  };

  let out = text.replace(CODE, hide)
    .replace(/\{\{([<%])\s*highlight\s+([^\n]*?)\s*[%>]\}\}([\s\S]*?)\{\{\1\s*\/\s*highlight\s*[%>]\}\}/giu, (_match, _kind, given: string, inside: string) => code(said(given).rest[0], inside))
    .replace(/\{%-?\s*highlight\b([^\n]*?)-?%\}([\s\S]*?)\{%-?\s*endhighlight\s*-?%\}/giu, (_match, given: string, inside: string) => code(said(given).rest[0], inside))
    .replace(/\{%\s*(code|codeblock)\b([^\n]*?)%\}([\s\S]*?)\{%\s*end\1\s*%\}/giu, (_match, _name, given: string, inside: string) => code(withTitle(said(given).named.lang, titled(given)), inside));

  if (mdx) out = out.replace(/^(?:import\s[^\n]*?['"][^'"\n]+['"];?|export\s+(?:const|let|function|default)\b(?:[^\n]*[({[]\n[\s\S]*?^[)}\]]+;?|[^\n]*))$/gmu, GAP);
  out = out
    .replace(/^[^\S\n]*(?:<!--\s*(?:more|truncate|excerpt|toc)\s*-->|\{\/\*\s*truncate\s*\*\/\})[^\S\n]*$/gimu, GAP)
    .replace(/<!--\s*(?:more|truncate|excerpt|toc)\s*-->/giu, '')
    .replace(/\{\/\*[\s\S]*?\*\/\}/gu, (all) => (mdx ? '' : all))
    .replace(/\{%-?\s*(?:end)?raw\s*-?%\}/giu, '')
    // A place in the page goes by its title.
    .replace(/^(#{1,6}\s[^\n]*?)[ \t]*\{:?\s*#[\w:.-]+[^}\n]*\}[ \t]*$/gmu, '$1')
    .replace(/^(?:[*-]\s*TOC\s*\n)?\{:\s*toc\s*\}[ \t]*$|^\[TOC\][ \t]*$|^\{\{[<%]\s*toc\s*[%>]\}\}[ \t]*$/gimu, '')
    .replace(/\{:[^}\n]*\}/gu, '')
    .replace(/\{\{-?\s*["']([^"'\n]+)["']\s*\|\s*(?:relative_url|absolute_url|relURL|absURL)\s*-?\}\}/gu, '$1')
    .replace(/\{\{-?\s*site\.(?:baseurl|url)\s*-?\}\}/gu, '')
    .replace(/!\[([^\]\n]*)\]\(<?\{%-?\s*link\s+([^%\n]+?)\s*-?%\}>?\)/gu, (_match, alt: string, path: string) => `![${alt}](</${path.replace(/^\//u, '')}>)`)
    // Obsidian: what only the writer sees, and names of lines.
    .replace(/(?<![\d%])%%(?!%)[\s\S]*?%%/gu, '')
    .replace(/(^|[^\S\n])\^(?=[\w-]*[a-z])[\w-]{4,}[ \t]*$/gmu, '');

  // --- Things that stand alone ---
  out = out
    .replace(/\{\{[<%]\s*figure\s+([\s\S]*?)\s*\/?\s*[%>]\}\}(?:\s*\{\{[<%]\s*\/\s*figure\s*[%>]\}\})?/giu, (all, given: string) => {
      const { named } = said(given);
      return named.src ? picture(named.src, named.alt ?? '', named.caption ?? named.title) : all;
    })
    .replace(/\{%-?\s*include\s+[\w./-]+\s+([^%]*?)\s*-?%\}/giu, (all, given: string) => {
      const { named } = said(given);
      const src = named.src ?? named.url ?? named.image_path ?? named.image ?? named.path ?? '';
      if (named.id && /youtube/iu.test(all)) return alone(FILMS.youtube!(named.id));
      return PICTURE.test(src) ? picture(src, named.alt ?? '', named.caption ?? named.title) : all;
    })
    .replace(/\{%\s*(?:asset_img|img|image)\s+([^%\n]+?)\s*%\}/giu, (all, given: string) => {
      const { rest } = said(given);
      // Classes come before the file, how large it is after that, and its words last.
      const at = rest.findIndex((word) => PICTURE.test(word));
      const words = rest.slice(at + 1).filter((word) => !/^(?:\d+|true|false)$/u.test(word));
      return at < 0 ? all : picture(rest[at]!, words.at(-1), '');
    })
    .replace(/(?:\{\{[<%]|\{%-?)\s*(youtube|vimeo|bilibili|instagram|gist)\s+([^\n]*?)\s*(?:[%>]\}\}|-?%\})/giu, (all, name: string, given: string) => {
      const { named, rest } = said(given);
      const of = named.id ?? named.bvid ?? rest[0];
      return !of ? all : alone(/^https?:/u.test(of) ? of : FILMS[name.toLowerCase()]!(of, rest[1] && !/\.\w+$/u.test(rest[1]) ? rest[1] : undefined));
    })
    .replace(/\{\{[<%]\s*(?:tweet|twitter|x)\s+([^\n]*?)\s*[%>]\}\}/giu, (all, given: string) => {
      const { named, rest } = said(given);
      const id = named.id ?? rest.at(-1);
      return id && /^\d+$/u.test(id) ? alone(`https://twitter.com/${named.user ?? (rest.length > 1 ? rest[0] : 'i')}/status/${id}`) : all;
    });

  // --- Things that hold a text ---
  out = out
    .replace(/\{%\s*(blockquote|quote|pullquote|centerquote|cq)\b([^\n]*?)%\}([\s\S]*?)\{%\s*end\1\s*%\}/giu, (_match, name: string, given: string, inside: string) =>
      `${GAP}${lined(show(inside).trim() + (/quote$/iu.test(name) && given.trim() && !/^pull|^center/iu.test(name) ? `\n\n— ${given.trim()}` : ''))}${GAP}`)
    .replace(/\{%\s*(note|callout|tip|alert|admonition)\b([^\n]*?)%\}([\s\S]*?)\{%\s*end\1\s*%\}/giu, (_match, name: string, given: string, inside: string) => {
      const { rest } = said(given);
      const kind = kindOf(...rest);
      return box(kind ?? kindOf(name), rest.filter((word) => !kindOf(word) && !/^(?:no-icon|icon|fa[srb]?|fa-[\w-]+)$/iu.test(word)).join(' '), show(inside));
    })
    .replace(new RegExp(`\\{\\{([<%])\\s*(${BOXES})\\b([^\\n]*?)[%>]\\}\\}([\\s\\S]*?)\\{\\{\\1\\s*/\\s*\\2\\s*[%>]\\}\\}`, 'giu'), (_match, _kind, name: string, given: string, inside: string) => {
      const { named, rest } = said(given);
      const kind = kindOf(named.type, named.color, named.context, ...rest);
      return box(kind ?? kindOf(name), named.title ?? rest.find((word) => !kindOf(word) && / /u.test(word)), show(inside));
    })
    .replace(/^(:{3,})[ \t]*([a-z]+)(?:\[([^\]\n]*)\]|[ \t]+([^\n{]*?))?[ \t]*(?:\{[^}\n]*\})?[ \t]*\n([\s\S]*?)\n?^\1[ \t]*$/gmu, (all, _signs, name: string, title: string | undefined, words: string | undefined, inside: string) => {
      if (name === 'details') return GAP + boxes.fold(title ?? words ?? '', show(inside).trim()) + GAP;
      return isAlert(name) ? box(name, title ?? words, show(inside)) : all;
    })
    // MkDocs: what is set in belongs to it.
    .replace(/^(!!!|\?\?\?\+?)[ \t]+([a-z]+)[^\n"]*(?:"([^"\n]*)")?[^\n]*\n((?:(?:[ ]{4}|\t)[^\n]*(?:\n|$)|[ \t]*\n(?=[ ]{4}|\t))+)/gmu, (_match, signs: string, name: string, title: string | undefined, inside: string) => {
      const plain = show(inside).replace(/^(?: {4}|\t)/gmu, '').trim();
      return signs === '!!!' ? box(kindOf(name), title, plain) : GAP + boxes.fold(title || name.charAt(0).toUpperCase() + name.slice(1), plain) + GAP;
    })
    // Notion: a sign, and what it is about.
    .replace(/^<aside>\s*\n([\s\S]*?)\n\s*<\/aside>[ \t]*$/gmu, (_match, inside: string) => {
      const [, sign = '', words = ''] = show(inside).trim().match(/^((?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|\uFE0F|\u200D)*)\s*([\s\S]*)$/u) ?? [];
      return GAP + boxes.sign(sign, words.trim()) + GAP;
    });
  return show(out).replace(/^(?:[^\S\n]*\n)+/u, '').trimEnd();
}
