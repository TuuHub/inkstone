// The manual: a page of Markdown each in docs/, once per language, which GitHub
// shows as well. Put a file there and add its name to SHELF, and it is in the
// list, can be searched, and gives the settings page of the same name its
// question mark.

import { Marked, type Tokens } from 'marked';

export interface Doc { title: string; html: string; parts: { /** Where on the page, none for its top. */ at: string; name: string; text: string }[] }

/** As GitHub names a heading, so that a link to one works in both places. */
export const placeOf = (heading: string): string => heading.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/gu, '-');

const escape = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
/** A key to press, and not something to type in. */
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
        return isPress(text) ? `<kbd>${escape(keys(text).trim())}</kbd>` : `<code>${escape(text)}</code>`;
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
