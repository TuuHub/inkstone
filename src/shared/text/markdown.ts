// Markdown in and out. It is a way to write and to hand a text over, never what
// a post is kept as.

import type { JSONContent } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';

import { CJK } from './cjk.ts';
import { parseMusicDirective, type SongSource } from './music-input.ts';

const wide = new RegExp(`[${CJK}]`, 'u');
const STRONG = /^\*\*(?=[^\s*])((?:[^*\n]|\*(?!\*))*?[^\s*])\*\*(?!\*)/u;

interface MarkedLike {
  use: (extension: { tokenizer: Record<string, unknown> }) => unknown;
}

/**
 * CommonMark closes `**重点：**后面` only when a space follows, which Chinese does
 * not write. Next to a Han character the stars mean bold whatever is beside them.
 */
export function teachChineseBold(marked: unknown): void {
  (marked as MarkedLike).use({
    tokenizer: {
      emStrong(this: { lexer: { inlineTokens: (src: string) => unknown[] } }, src: string, _masked: string, previous = '') {
        const match = src.match(STRONG);
        if (!match) return false;
        const text = match[1]!;
        const beside = previous.slice(-1) + text.at(0)! + text.at(-1)! + (src.slice(match[0].length).at(0) ?? '');
        if (!wide.test(beside)) return false;
        return { type: 'strong', raw: match[0], text, tokens: this.lexer.inlineTokens(text) };
      },
    },
  });
}

export const plainText = (node: JSONContent): string =>
  node.text ?? (node.type === 'hardBreak' ? '\n' : (node.content ?? []).map(plainText).join(''));

/** Parsed Markdown brought to what a post allows, songs and pictures in their places. */
export function settle(content: JSONContent[], sources: SongSource[]): JSONContent[] {
  return content.flatMap((node): JSONContent[] => {
    if (node.type === 'paragraph') {
      const music = parseMusicDirective(plainText(node), sources);
      if (music) return [{ type: 'music', attrs: { ...music } }];
      // A picture alone on its line arrives inside a paragraph.
      const figures = (node.content ?? []).filter((child) => child.type === 'figure');
      if (figures.length) {
        const rest = (node.content ?? []).filter((child) => child.type !== 'figure');
        return rest.some((child) => plainText(child).trim()) ? [{ ...node, content: rest }, ...figures] : figures;
      }
      return [node];
    }
    if (node.type === 'codeBlock' && /^html\s+raw$/u.test(String(node.attrs?.language ?? ''))) {
      return [{ type: 'htmlBlock', attrs: { html: plainText(node) } }];
    }
    if (node.type === 'blockquote' && node.content) return [{ ...node, content: settle(node.content, sources) }];
    return [node];
  });
}

/** Han and kana one by one, other scripts by the word: how Chinese writing is counted. */
export function countWords(text: string): number {
  return text.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|(?:(?![\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])[\p{L}\p{N}])+(?:['’.-](?:(?![\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])[\p{L}\p{N}])+)*/gu)?.length ?? 0;
}

/** The first lines a reader gets, for lists and search results. */
export function openingOf(node: ProseMirrorNode, length = 120): string {
  let text = '';
  node.forEach((block) => {
    if (text.length < length && block.type.name === 'paragraph') text += `${plainText(block.toJSON() as JSONContent)} `;
  });
  text = text.replace(/\s+/gu, ' ').trim();
  return text.length > length ? `${text.slice(0, length).trimEnd()}…` : text;
}

export const wordsIn = (node: ProseMirrorNode) => countWords(node.textBetween(0, node.content.size, '\n', ''));
