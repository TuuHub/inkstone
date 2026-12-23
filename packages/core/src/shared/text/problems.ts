import type { JSONContent } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';

import { checkDirective, scanFootnotes } from './directives.ts';
import type { DirectiveGrammar } from './grammar.ts';
import { isMaths } from './maths.ts';
import { headsIn, keysOf, Paper } from './paper.ts';
import { t } from '../words.ts';

// Everything in a text that will not come out the way it was meant, with where.

export interface Finding {
  from: number;
  to: number;
  message: string;
  /** What it is about shows it by itself. */
  shown?: true;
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
  return [...found, ...findInPaper(doc)];
}

/** Formulas that are none, and what is referred to and not there. */
function findInPaper(doc: ProseMirrorNode): Finding[] {
  const found: Finding[] = [];
  const paper = new Paper();
  paper.count(headsIn((doc.toJSON() as JSONContent).content ?? []));
  const cites: { from: number; to: number; keys: string[] }[] = [];
  doc.descendants((node, from) => {
    const at = { from, to: from + node.nodeSize, shown: true as const };
    const { name } = node.type;
    paper.see(name, node.attrs);
    if (name === 'math' || name === 'equation') {
      if (!String(node.attrs.tex).trim()) found.push({ ...at, message: t('A formula is empty') });
      else if (!isMaths(String(node.attrs.tex))) found.push({ ...at, message: t('A formula cannot be drawn') });
    } else if (name === 'cite') cites.push({ ...at, keys: keysOf(node.attrs.to) });
    return !node.type.spec.code;
  });
  for (const { keys, ...at } of cites) for (const key of keys) if (paper.refer(key).isLost) found.push({ ...at, shown: true, message: t('“{key}” is not in this text', { key }) });
  return found;
}
