// Markdown as everybody writes it out here: what GitHub reads, and formulas.

import type { Delete, Nodes, PhrasingContent, Root } from 'mdast';
import { gfmFootnoteToMarkdown } from 'mdast-util-gfm-footnote';
import { gfmTableToMarkdown } from 'mdast-util-gfm-table';
import { gfmTaskListItemToMarkdown } from 'mdast-util-gfm-task-list-item';
import { mathToMarkdown } from 'mdast-util-math';
import { defaultHandlers, toMarkdown, type Handle, type Options } from 'mdast-util-to-markdown';
import { cjkFriendlyToMarkdown } from 'mdast-util-to-markdown-cjk-friendly';

const cjk = cjkFriendlyToMarkdown();
const maths = mathToMarkdown();
const ours: Options = {
  handlers: {
    /** An address is copied as it stands, so `&` gets a backslash only where a letter by its name would come of it. */
    root(node, parent, state, info) {
      state.unsafe = state.unsafe.map(({ character, inConstruct, ...rest }) => (character === '&' ? { character, inConstruct, after: '#?\\w+;' } : { character, inConstruct, ...rest }));
      return (cjk.handlers?.root ?? defaultHandlers.root)(node, parent, state, info);
    },
    /** A bar would end the cell, also within a formula. */
    inlineMath(node, parent, state, info) {
      const value = maths.handlers!.inlineMath!(node, parent, state, info);
      return state.stack.includes('tableCell') ? value.replace(/(?<!\\)\|/gu, '\\|') : value;
    },
  },
};
declare module 'mdast-util-to-markdown' {
  interface ConstructNameMap { strikethrough: 'strikethrough' }
}

/** What is struck out stands between two tildes, and between one where it is inside another. */
const struck: Handle = (node, _, state, info) => {
  const tracker = state.createTracker(info);
  const sequence = state.stack.includes('strikethrough') ? '~' : '~~';
  const exit = state.enter('strikethrough');
  let value = tracker.move(sequence);
  value += state.containerPhrasing(node as Delete, { ...tracker.current(), before: value, after: '~' });
  value += tracker.move(sequence);
  exit();
  return value;
};
const strikethrough: Options = {
  handlers: { delete: Object.assign(struck, { peek: () => '~', attention: () => ({ construct: 'strikethrough' as const, markers: ['~'], sizes: [2, 1] }) }) },
  // A tilde in the words themselves is not taken for one.
  unsafe: [{ character: '~', inConstruct: 'phrasing', notInConstruct: ['autolink', 'destinationLiteral', 'destinationRaw', 'reference', 'titleQuote', 'titleApostrophe'] }],
};
// Columns of the same width are for whoever looks at the source, and a hundred spaces are a hundred spaces to read.
const extensions = [cjk, maths, ours, gfmFootnoteToMarkdown(), strikethrough, gfmTableToMarkdown({ tablePipeAlign: false }), gfmTaskListItemToMarkdown()];

/** What would end an address, or begin something else in it, is written by its number. */
function addressed(node: Nodes): void {
  if (node.type === 'link' || node.type === 'image') node.url = node.url.replace(/[()<>\s]/gu, (sign) => `%${sign.charCodeAt(0).toString(16).padStart(2, '0').toUpperCase()}`);
  if ('children' in node) node.children.forEach(addressed);
}

export function write(root: Root): string {
  addressed(root);
  return toMarkdown(root, { bullet: '-', rule: '-', listItemIndent: 'one', extensions }).trimEnd();
}

export const text = (value: string): PhrasingContent => ({ type: 'text', value });
export const link = (value: string, url: string): PhrasingContent => ({ type: 'link', url, children: [text(value)] });
