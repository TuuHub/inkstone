// Which widget of a text is the one that was opened, by the time something is put
// back into it. Others write in the text meanwhile, and another widget standing
// there is not taken for it because it is new.

import type { Editor } from '@tiptap/core';

import { widgetName } from '#core/shared/text/widgets.ts';
import { whereabouts } from './whereabouts.ts';

export interface Found { name: string; pos: number; title: string }

/** The widgets of a text, the nearest to `at` first: others may have written above meanwhile. */
export function widgets(editor: Editor, at: number): Found[] {
  const found: Found[] = [];
  editor.state.doc.descendants((node, pos) => {
    const name = node.type.name === 'widget' ? widgetName(String(node.attrs.src)) : null;
    if (name) found.push({ name, pos, title: String(node.attrs.title ?? '') });
  });
  return found.toSorted((a, b) => Math.abs(a.pos - at) - Math.abs(b.pos - at));
}

/**
 * Begun on the widget at `at` of `text()`, the text as it is open now. What it
 * gives back says where it is, `own` being what it was made into last: under
 * that name, or under another where somebody changed it. Nothing once it is gone
 * or cannot be told from another.
 */
export function widgetPlace(text: () => Editor, at: number): (own: string) => Found | null {
  const title = String(text().state.doc.nodeAt(at)?.attrs.title ?? '');
  const followed = whereabouts({ get state() { return text().state; } }, at);
  const node = text().state.doc.nodeAt(at);
  const first = node ? widgetName(String(node.attrs.src)) : null;
  // A copy that stood here from the start is called the same, so that name does not say which one was opened.
  const copied = widgets(text(), at).filter((one) => one.name === first).length > 1;
  return (own) => {
    const all = widgets(text(), at);
    const pos = followed();
    const there = all.find((one) => one.pos === pos);
    if (there?.name === own) return there;
    // One put in place of another in a single step may be left what stood for it. Its name tells them apart.
    const named = copied && own === first ? undefined : all.find((one) => one.name === own);
    return named ?? (there?.title === title ? there : null);
  };
}
