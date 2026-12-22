import type { Node as ProseMirrorNode } from '@tiptap/pm/model';

import { checkDirective, scanFootnotes } from './directives.ts';
import type { DirectiveGrammar } from './grammar.ts';
import { t } from '../words.ts';

// Everything in a text that will not come out the way it was meant, with where.

export interface Finding {
  from: number;
  to: number;
  message: string;
}

export function findProblems(doc: ProseMirrorNode, grammar: DirectiveGrammar): Finding[] {
  const found: Finding[] = [];
  const defined = new Set<string>();
  const waiting: { label: string; from: number; to: number }[] = [];

  doc.descendants((node, pos) => {
    if (node.type.spec.code) return false;
    if (!node.isTextblock) return true;
    const text = node.textBetween(0, node.content.size, undefined, '\n');
    const from = pos + 1;
    const to = pos + 1 + node.content.size;
    const directive = checkDirective(text, grammar);
    if (directive.status === 'bad') {
      found.push({ from, to, message: directive.message });
      return false;
    }
    if (directive.status === 'ok') return false;

    const notes = scanFootnotes(text);
    if (notes.definition) {
      if (defined.has(notes.definition)) found.push({ from, to, message: t('Note {label} is there twice', { label: notes.definition }) });
      else defined.add(notes.definition);
    }
    for (const label of notes.references) waiting.push({ label, from, to });
    return false;
  });

  for (const { label, from, to } of waiting) {
    if (!defined.has(label)) found.push({ from, to, message: t('{mark} has no note', { mark: `[^${label}]` }) });
  }
  return found;
}
