// One line of words and links, under a cover.

import { Extension, Node } from '@tiptap/core';
import type { Node as Doc } from '@tiptap/pm/model';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import * as React from 'react';

import type { Piece } from '#core/shared/caption.ts';
import { prefs } from './prefs.ts';
import { useLatest } from './ui/ui.tsx';

const Line = Extension.create({
  name: 'line',
  addOptions: () => ({ onDown: () => {} }),
  addKeyboardShortcuts() {
    const on = () => { this.options.onDown(); return true; };
    return {
      Enter: on,
      'Shift-Enter': () => true,
      ArrowDown: ({ editor }) => editor.state.selection.empty && editor.state.selection.to === editor.state.doc.content.size && on(),
    };
  },
});
const NONE = {
  paragraph: false, heading: false, blockquote: false, bulletList: false, orderedList: false, listItem: false, listKeymap: false, codeBlock: false, code: false,
  hardBreak: false, horizontalRule: false, bold: false, italic: false, strike: false, underline: false, dropcursor: false, gapcursor: false, trailingNode: false, document: false,
} as const;
/** Holds words right away, and no paragraph. */
const Only = Node.create({ name: 'doc', topNode: true, content: 'text*' });

const jsonOf = (line: Piece[]) => ({ type: 'doc', content: line.map(({ text, href }) => ({ type: 'text', text, ...(href ? { marks: [{ type: 'link', attrs: { href } }] } : {}) })) });
const lineIn = (doc: Doc): Piece[] => {
  const line: Piece[] = [];
  doc.forEach(({ text = '', marks }) => { const href = marks.find(({ type }) => type.name === 'link')?.attrs.href as string | undefined; line.push(href ? { text, href } : { text }); });
  return line;
};
const same = (a: Piece[], b: Piece[]) => JSON.stringify(a) === JSON.stringify(b);

export function Caption({ line }: { line: Piece[] }) {
  return line.map(({ text, href }, at) => (href ? <a key={at} href={href} target="_blank" rel="noreferrer">{text}</a> : <React.Fragment key={at}>{text}</React.Fragment>));
}

export function CaptionField({ line, label, placeholder, onChange, onDown }: { line: Piece[]; label: string; placeholder: string; onChange: (line: Piece[]) => void; onDown: () => void }) {
  const change = useLatest(onChange);
  const down = useLatest(onDown);
  // Half-typed pinyin is nobody else's business yet.
  const tell = useLatest((editor: Editor) => { const now = lineIn(editor.state.doc); if (!editor.view.composing && !same(now, line)) change(now); });
  const [content] = React.useState(() => jsonOf(line));
  const editor = useEditor({
    extensions: React.useMemo(() => [
      Only, StarterKit.configure({ ...NONE, link: { openOnClick: false, autolink: false, linkOnPaste: true, defaultProtocol: 'https', HTMLAttributes: { target: null, rel: null } } }),
      Line.configure({ onDown: () => down() }),
    ], [down]),
    // What comes later is put in below. A new object on every render would write the whole state to the page again, and the caret with it.
    content,
    onUpdate: ({ editor: now }) => tell(now),
    editorProps: React.useMemo(() => ({
      attributes: { class: 'ed-line', role: 'textbox', 'aria-label': label, 'aria-placeholder': placeholder, dir: 'auto', spellcheck: String(prefs().spell) },
      transformPastedText: (text: string) => text.replace(/\s*\n\s*/gu, ' ').trim(),
      handleDOMEvents: { compositionend: () => { window.setTimeout(() => { const now = here.current; if (now && !now.isDestroyed) tell(now); }); return false; } },
      handleClick: (_view: unknown, _at: number, event: MouseEvent) => {
        const link = event.target instanceof Element ? event.target.closest('a') : null;
        if (!link || !(event.metaKey || event.ctrlKey)) return false;
        window.open(link.href, '_blank', 'noopener,noreferrer');
        return true;
      },
    }), [label, placeholder, tell]),
  }, []);
  const here = React.useRef<Editor | null>(null);
  React.useEffect(() => { here.current = editor; }, [editor]);

  // Somebody else may write in it too, or it is undone beside it. Only what differs is put in, so that the caret stays.
  React.useEffect(() => {
    if (!editor || editor.isDestroyed || editor.view.composing || same(lineIn(editor.state.doc), line)) return;
    const next = editor.schema.nodeFromJSON(jsonOf(line));
    const { doc, tr } = editor.state;
    const from = doc.content.findDiffStart(next.content);
    const end = doc.content.findDiffEnd(next.content);
    if (from === null || !end) return;
    // With the same letters around it, both ends can lie before the start.
    const over = Math.max(0, from - Math.min(end.a, end.b));
    editor.view.dispatch(tr.replace(from, end.a + over, next.slice(from, end.b + over)).setMeta('addToHistory', false).setMeta('preventUpdate', true));
  }, [editor, line]);

  return <EditorContent editor={editor} className="ed-line-in" />;
}
