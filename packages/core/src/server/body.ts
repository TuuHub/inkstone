// The body of a post for a site that reads Markdown: its own Markdown where that
// says the same, and finished HTML in between. Also goes into the package for
// Astro, so there is nothing here that needs a server.

/** One top-level part of a text. */
export interface Part {
  /** Null when Markdown would not say the same. */
  markdown: string | null;
  html: string;
  /** For feeds and mail: no styles, no classes. */
  plain: string;
  /** What it is when it is a block, and what was filled in. */
  module?: { name: string; fields: Record<string, unknown> };
}
/** A text in its order, and the styles of the blocks in it by their names. */
export interface Whole { styles: Record<string, string>; parts: Part[] }

/** What a site has to be told apart by. */
export interface Way {
  /** How markup gets through: as it is, or inside a mark of the site's own. */
  html: 'bare' | 'shortcode';
  /** Whether it knows `[^1]`, or is given links. */
  footnotes: 'own' | 'links';
}

/** `[^1]` and the `[^1]: …` that explains it, as links to notes at the end. */
export function withFootnotes(html: string): string {
  const notes = new Map<string, string>();
  const text = html.replace(/<p>\s*\[\^([^\]<]+)\]:\s*([\s\S]*?)<\/p>/gu, (_, label: string, note: string) => {
    if (!notes.has(label)) notes.set(label, note);
    return '';
  });
  if (!notes.size) return html;
  const order: string[] = [];
  // Code keeps what it says.
  const linked = text.split(/(<pre[\s\S]*?<\/pre>|<code[\s\S]*?<\/code>)/u).map((part, index) => (index % 2 ? part : part.replace(/\[\^([^\]<]+)\]/gu, (whole, label: string) => {
    if (!notes.has(label)) return whole;
    const first = !order.includes(label);
    if (first) order.push(label);
    const number = order.indexOf(label) + 1;
    return `<sup><a href="#fn${number}"${first ? ` id="ref${number}"` : ''}>${number}</a></sup>`;
  }))).join('');
  const list = order.map((label, index) => `<li id="fn${index + 1}">${notes.get(label)!} <a href="#ref${index + 1}" aria-label="↑">↑</a></li>`).join('');
  return `${linked}<ol class="notes">${list}</ol>`;
}

/** Markup that may stand between lines of Markdown: it ends at the first empty line, and has to begin like a block. */
function standing(html: string): string {
  const whole = html.trim().split(/(<pre[\s\S]*?<\/pre>)/u).map((piece, index) => piece.replace(/\n([^\S\n]*)(?=\n)/gu, index % 2 ? '&#10;$1' : '')).join('');
  return /^<(?:div|figure|p|table|ul|ol|blockquote|details|section|iframe|h[1-6])[\s>]/iu.test(whole) ? whole : `<div>${whole}</div>`;
}

const hugoHtml = (html: string) => `{{< inkstone >}}\n${standing(html).replace(/\{\{(?=[<%])/gu, '{&#123;')}\n{{< /inkstone >}}`;

/** Text about Hugo is not for Hugo to carry out. Null when it cannot be told apart. */
function hugoMarkdown(markdown: string): string | null {
  const said = markdown.replace(/\{\{([<%])(?!\/\*)((?:(?!\{\{|[%>]\}\})[\s\S])*)([%>])\}\}/gu, '{{$1/*$2*/$3}}');
  return /\{\{[<%](?!\/\*)/u.test(said) || /\{\{[<%]\/\*/u.test(markdown) ? null : said;
}

/**
 * Styles as a link that brings its own sheet: a site that strips tags to count
 * words, to search or to make a summary would keep the text of a `<style>`.
 */
const linked = (styles: Record<string, string>): string => {
  const css = Object.values(styles).join('');
  return css && `<link rel="stylesheet" href="data:text/css,${encodeURIComponent(css).replace(/'/gu, '%27')}">`;
};

const CUT = '\uE012';

export function bodyOf({ styles, parts: given, release }: Pick<Whole, 'styles'> & { parts: Pick<Part, 'markdown' | 'html'>[]; release: string }, { html: how, footnotes }: Way): string {
  const shortcodes = how === 'shortcode';
  // Where raw HTML is switched off, tags among the words would be lost.
  const parts = given.map(({ markdown, html }) => ({ html, markdown: shortcodes && (/<(?:u|mark)>/u.test(html) || /<(?:strong|em|del)>/u.test((markdown ?? '').replace(/(`+)[^]*?\1/gu, ''))) ? null : markdown }));
  // A site that knows notes has to read every line that has one, or it misses some.
  const noted = parts.some(({ html }) => /\[\^[^\]<]+\]/u.test(html)) && (footnotes === 'links' || parts.some(({ markdown, html }) => markdown === null && /\[\^[^\]<]+\]/u.test(html)));
  const htmls = noted ? withFootnotes(parts.map(({ html }) => html).join(CUT)).split(CUT) : parts.map(({ html }) => html);
  const asHtml = shortcodes ? hugoHtml : standing;
  const lines = parts.map(({ markdown, html }, index) => {
    const now = htmls[index]!;
    if (!now.trim()) return '';
    const text = now === html ? shortcodes && markdown !== null ? hugoMarkdown(markdown) : markdown : null;
    return text ?? asHtml(now);
  });
  // Which version this is: Inkstone looks for it in the page, whatever the theme.
  const mark = asHtml(`<div hidden data-inkstone-release="${release}"></div>`);
  const sheet = linked(styles);
  return `${[sheet && asHtml(`<div>${sheet}</div>`), ...lines, mark].filter(Boolean).join('\n\n')}\n`;
}
