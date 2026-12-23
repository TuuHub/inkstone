// Text without any marks that is plainly something: rows out of a spreadsheet or
// a database, a list out of a PDF or a chat, JSON, the tree of a folder.

import type { JSONContent } from '@tiptap/core';

const paragraph = (words: string): JSONContent => ({ type: 'paragraph', ...(words && { content: [{ type: 'text', text: words }] }) });

/** The same number of tabs in each line. One at the beginning only moves a line in. */
function rows(lines: string[]): JSONContent | null {
  const cells = lines.map((line) => line.split('\t'));
  const wide = cells[0]!.length;
  if (lines.length < 2 || wide < 2 || cells.some((row) => row.length !== wide) || lines.every((line) => line.startsWith('\t'))) return null;
  return { type: 'table', content: cells.map((row, at) => ({ type: 'tableRow', content: row.map((words) => ({ type: at ? 'tableCell' : 'tableHeader', content: [paragraph(words.trim())] })) })) };
}

/** What only keeps its shape as code. */
function shaped(text: string, lines: string[]): JSONContent | null {
  const code = (language: string | null): JSONContent => ({ type: 'codeBlock', attrs: { language }, content: [{ type: 'text', text }] });
  // Under the name of the folder, and sometimes above how much there is.
  const branches = lines.slice(1).filter((line) => !/^[\s│|]*(?:[├└][─-]|$)/u.test(line));
  if (lines.length > 2 && (!branches.length || (branches.length === 1 && /^\d+ director/u.test(lines.at(-1)!)))) return code(null);
  if (lines.length > 1 && /^[[{][\s\S]*[\]}]$/u.test(text)) {
    try { JSON.parse(text); return code('json'); } catch { /* Something else in brackets. */ }
  }
  return null;
}

const BULLET = /^\s*[•●▪◦‣∙·]\s*(?=\S)/u;
const NUMBER = /^\s*(?:(\d{1,3})\s*[、)）]|[（(](\d{1,3})[）)])\s*(?=\S)/u;

/** Lines with bullets, or that count up from one. What stands between them stays as it is. */
function listed(lines: string[]): JSONContent[] | null {
  const made: JSONContent[] = [];
  let found = false;
  for (let at = 0; at < lines.length;) {
    const items: string[] = [];
    const sign = BULLET.test(lines[at]!) ? BULLET : NUMBER;
    for (let next = at; next < lines.length; next += 1) {
      const match = lines[next]!.match(sign);
      if (!match || (sign === NUMBER && Number(match[1] ?? match[2]) !== items.length + 1)) break;
      items.push(lines[next]!.slice(match[0].length).trim());
    }
    if (items.length > 1) {
      made.push({ type: sign === BULLET ? 'bulletList' : 'orderedList', content: items.map((words) => ({ type: 'listItem', content: [paragraph(words)] })) });
      at += items.length;
      found = true;
    } else {
      made.push(paragraph(lines[at]!));
      at += 1;
    }
  }
  return found ? made : null;
}

/** What it is, or null for words like any others. `lists`: whether lines with bullets are looked for, which Markdown says better. */
export function plainAs(given: string, lists = true): JSONContent[] | null {
  const text = given.replace(/\r\n?/gu, '\n').replace(/^(?:[^\S\n]*\n)+|\s+$/gu, '');
  if (!text.includes('\n') || text.length > 200_000) return null;
  const lines = text.split('\n').filter((line) => line.trim());
  const one = shaped(text, lines) ?? rows(given.replace(/\r\n?/gu, '\n').split('\n').filter((line) => line.trim()));
  return one ? [one] : lists ? listed(lines) : null;
}
