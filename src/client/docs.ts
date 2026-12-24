// The manual: a page of Markdown each in src/manual, once per
// language. Put a file there and add its name to SHELF, and it is in the
// list, can be searched, and gives the settings page of the same name its
// question mark.

import { Marked, type Tokens } from 'marked';

import { tongue, type Tongue, type Words } from '#core/shared/words.ts';
import type { IconName } from '#ui/icons.tsx';

/** What there may be, in the order it is read. Those without a file are left out. */
export const SHELF: { name: Words; docs: [id: string, name: Words | 'Next.js' | 'Astro' | 'Hugo' | 'Hexo' | 'Ghost', icon: IconName][] }[] = [
  { name: 'Writing', docs: [['start', 'Getting started', 'home'], ['write', 'Writing', 'pencil'], ['publish', 'Publishing', 'upload'], ['notes', 'Spaces', 'book']] },
  { name: 'Your site', docs: [['nextjs', 'Next.js', 'globe'], ['astro', 'Astro', 'globe'], ['hugo', 'Hugo', 'globe'], ['hexo', 'Hexo', 'globe'], ['ghost', 'Ghost', 'globe'], ['api', 'Any other site', 'code']] },
  { name: 'Settings', docs: [['account', 'Account', 'user'], ['remind', 'Reminders', 'bell'], ['sites', 'Sites', 'globe'], ['blocks', 'Blocks', 'block'], ['speech', 'Speech', 'wave'], ['people', 'Members', 'people'], ['agents', 'Agents', 'bot'], ['storage', 'Storage', 'disk'], ['backups', 'Backups', 'archive'], ['transfer', 'Import and export', 'swap']] },
  { name: 'Server', docs: [['install', 'Installing it', 'lower'], ['server', 'Running it', 'device']] },
];

/** What it is written in. Whoever reads the interface in another language gets the English one. */
export const TOLD: readonly Tongue[] = ['en', 'zh'];
export const toldIn: Tongue = TOLD.includes(tongue) ? tongue : 'en';

export interface Doc { title: string; html: string; parts: { /** Where on the page, none for its top. */ at: string; name: string; text: string }[] }

/** As GitHub names a heading, so that a link to one works in both places. */
export const placeOf = (heading: string): string => heading.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/gu, '-');

const escape = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
/** A key to press, and not something to type in. The sign alone is named where the text says what it is elsewhere. */
const isPress = (text: string) => /^(?:[⌘⌥⇧]+.?|[A-Z?])$/u.test(text) || text === '↑' || text === '↓';

/** `origin` takes the place of the address the examples use. */
export function readDoc(source: string, { origin, keys = (text) => text }: { origin?: string; keys?: (text: string) => string } = {}): Doc {
  const parts: Doc['parts'] = [];
  let title = '';
  const plain = (tokens: Tokens.Generic[]): string => tokens.map((token) => (token.tokens ? plain(token.tokens) : 'text' in token ? String(token.text) : '')).join('');
  const marked = new Marked({
    renderer: {
      heading({ tokens, depth }) {
        const at = placeOf(plain(tokens));
        return `<h${depth} id="${escape(at)}">${this.parser.parseInline(tokens)}</h${depth}>`;
      },
      codespan({ text }) {
        return isPress(text) ? `<kbd>${escape(text === '⌘' ? text : keys(text).trim())}</kbd>` : `<code>${escape(text)}</code>`;
      },
      link({ href, tokens }) {
        const inside = this.parser.parseInline(tokens);
        if (href.startsWith('#')) return `<a href="${escape(href)}">${inside}</a>`;
        const [, page, place = ''] = /^([\w-]+)\.md(#.*)?$/u.exec(href) ?? [];
        return page ? `<a href="/docs/${page}${escape(place)}">${inside}</a>` : `<a href="${escape(href)}" target="_blank" rel="noopener">${inside}</a>`;
      },
      // One too wide for the page scrolls by itself.
      table(token) {
        const row = (cells: Tokens.TableCell[], tag: string) => `<tr>${cells.map((cell) => `<${tag}>${this.parser.parseInline(cell.tokens)}</${tag}>`).join('')}</tr>`;
        return `<div class="doc-table"><table><thead>${row(token.header, 'th')}</thead><tbody>${token.rows.map((cells) => row(cells, 'td')).join('')}</tbody></table></div>`;
      },
    },
  });
  const tokens = marked.lexer(origin ? source.replaceAll('https://write.example.com', origin) : source);
  for (const token of tokens as Tokens.Generic[]) {
    if (token.type === 'heading') {
      const name = plain(token.tokens ?? []);
      if (token.depth === 1) title = name;
      parts.push({ at: token.depth === 1 ? '' : placeOf(name), name, text: '' });
    } else if (parts.length) {
      parts.at(-1)!.text += ` ${token.raw.replace(/\]\([^)]*\)/gu, '').replace(/[`*|[\]]|-{3,}/gu, '').replace(/\s+/gu, ' ').trim()}`;
    }
  }
  return { title, html: marked.parser(tokens), parts };
}
