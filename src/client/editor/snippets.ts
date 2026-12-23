// What of a text is kept as a snippet, and how one is put into a text.

import type { Editor, JSONContent } from '@tiptap/core';
import { Fragment, Slice, type Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Selection } from '@tiptap/pm/state';

import { t } from '#core/shared/words.ts';
import type { Post } from '#core/shared/model.ts';
import { titleOf, type World } from '../library.tsx';
import { snippetFor } from '../templates.ts';
import { spotFor } from './blocks.ts';
import { icon, type SlashItem } from './Slash.tsx';

/** The blocks that are picked, or null where nothing whole can be made of them. A few words from a line are a line. */
export function picked(editor: Editor): JSONContent[] | null {
  const { selection, schema } = editor.state;
  const { $from, $to } = selection;
  const inLine = $from.sameParent($to) && $from.parent.isTextblock;
  const whole = $from.depth === 1 && $from.parentOffset === 0 && $to.parentOffset === $to.parent.content.size;
  const content = inLine && !whole
    ? Fragment.from(schema.nodes.paragraph!.create(null, $from.parent.content.cut($from.parentOffset, $to.parentOffset)))
    : selection.content().content;
  try {
    const doc = schema.nodes.doc!.create(null, content);
    doc.check();
    return (doc.toJSON() as JSONContent).content ?? null;
  } catch { return null; }
}

/** The words they begin with, for a name until somebody gives a better one. */
const NAME_LENGTH = 32;
export function nameFor(editor: Editor): string {
  const { from, to } = editor.state.selection;
  const words = editor.state.doc.textBetween(from, to, ' ', ' ').replace(/\s+/gu, ' ').trim();
  if (words.length <= NAME_LENGTH) return words;
  // Not in the middle of a word, where there are gaps between them.
  const cut = words.slice(0, NAME_LENGTH + 1);
  return cut.slice(0, cut.lastIndexOf(' ') > NAME_LENGTH / 2 ? cut.lastIndexOf(' ') : NAME_LENGTH).trim();
}

/** Puts blocks at the caret and leaves it behind them. A single line goes into the one that is there. */
export function putPiece(editor: Editor, content: JSONContent[]): void {
  const { state: { schema, tr }, view } = editor;
  const nodes = content.map((json) => schema.nodeFromJSON(json) as ProseMirrorNode);
  const [only] = nodes;
  if (nodes.length === 1 && only!.type.name === 'paragraph' && tr.selection.$from.parent.inlineContent) {
    tr.replaceSelection(new Slice(only!.content, 0, 0));
  } else {
    const { from, to } = spotFor(tr.selection);
    tr.replaceRange(from, to, new Slice(Fragment.from(nodes), 0, 0));
    let end = tr.mapping.map(to, 1);
    // Somewhere to go on writing, where nothing can be written at its end.
    if (end >= tr.doc.content.size && !tr.doc.lastChild?.isTextblock) { tr.insert(end, schema.nodes.paragraph!.create()); end += 2; }
    tr.setSelection(Selection.near(tr.doc.resolve(Math.min(end, tr.doc.content.size)), -1));
  }
  view.dispatch(tr.scrollIntoView());
  view.focus();
}

const plainly = (text: string) => text.toLowerCase().replace(/[\s\u2006'’]/gu, '');
/** For the menu that `/` opens. `own`: the text they go into, where one cannot be put into itself. */
export const snippetItems = (world: World, snippets: Post[], own: string, lang: string): SlashItem[] => snippets.filter(({ id, title }) => id !== own && title.trim()).map((snippet) => ({
  id: `snippet-${snippet.id}`, own: true, label: titleOf(snippet), hint: t('Snippet'), words: [plainly(snippet.title), 'snippet', 'pianduan', 'pd', '片段'], icon: icon('snippet'),
  run: (editor) => void snippetFor(world, snippet, world.sync.posts.find(({ id }) => id === own), lang).then((content) => { if (!editor.isDestroyed && content.length) putPiece(editor, content); }),
}));
