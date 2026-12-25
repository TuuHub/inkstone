// Words as they are looked for, here and at the server: case, accents, wide
// letters, curly quotes and the two ways of writing Chinese make no difference.

import type { Node } from '@tiptap/pm/model';

import { saidMaths } from '../../../text/src/maths.ts';
import { simplified } from './han.ts';

const QUOTES: Record<string, string> = { '‘': "'", '’': "'", '“': '"', '”': '"' };
const small = (text: string) => {
  const low = text.toLowerCase();
  return low.length === text.length ? low : [...text].map((letter) => (letter.toLowerCase().length === letter.length ? letter.toLowerCase() : letter)).join('');
};

/** Letters as they are looked for. Each stays in its place, so that a find can be shown in the text itself. */
export const plain = (text: string): string => simplified(small(text).replace(/[^\p{ASCII}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu, (letter) => {
  const bare = QUOTES[letter] ?? letter.normalize('NFKD').replace(/\p{M}/gu, '');
  return bare.length === letter.length ? bare : letter;
}));

/** What leads to a note, and what the note begins with. */
const NOTES = /\[\^[^\]\n]+\](?::\s*)?/gu;

/** What a text says, to be looked through. A note's number is no word, and stands in the middle of a sentence. In code it is code. */
export function saidIn(doc: Node): string {
  // A space where a block ends, or two words would be one.
  const lines: string[] = [];
  doc.descendants((node) => {
    if (!node.isTextblock) {
      if (node.isLeaf && node.isBlock) lines.push(node.type.name === 'equation' ? saidMaths(String(node.attrs.tex)) : '');
      return true;
    }
    const line = node.textBetween(0, node.content.size, ' ', (leaf) => (leaf.type.name === 'math' ? saidMaths(String(leaf.attrs.tex)) : ' '));
    lines.push(node.type.spec.code ? line : line.replace(NOTES, ''));
    return false;
  });
  return lines.join(' ');
}
