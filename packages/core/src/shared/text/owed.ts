// What somebody still has to look up and writes on without: TK, as editors have
// it since no word has these letters, or 待补. It is marked in the text, and said
// before a post goes out.

import type { Node as ProseMirrorNode } from '@tiptap/pm/model';

// In `有待补充` and `待补充说明` it is a word like any other.
const OWED = /(?<![\p{Script=Latin}\p{N}_-])TK(?![\p{Script=Latin}\p{N}_-])|(?<![有尚亟仍])待[补補]充?(?![\p{Script=Han}])/gu;

export const owesWords = (text: string): { from: number; to: number }[] => [...text.matchAll(OWED)].map(({ index, 0: { length } }) => ({ from: index, to: index + length }));

export function owedIn(doc: ProseMirrorNode): { from: number; to: number }[] {
  const all: { from: number; to: number }[] = [];
  doc.descendants((node, pos) => {
    if (node.type.spec.code) return false;
    if (!node.isTextblock) return true;
    // Code in a line says what it says.
    const text = node.textBetween(0, node.content.size, undefined, '\ufffc');
    for (const { from, to } of owesWords(text)) if (!node.nodeAt(from)?.marks.some(({ type }) => type.spec.code)) all.push({ from: pos + 1 + from, to: pos + 1 + to });
    return false;
  });
  return all;
}
