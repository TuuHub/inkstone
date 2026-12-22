// The text itself: one language of one post, on its shared document.

import type { Editor } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import { Collaboration } from '@tiptap/extension-collaboration';
import { Placeholder } from '@tiptap/extensions';
import { EditorContent, useEditor } from '@tiptap/react';
import * as React from 'react';
import type * as Y from 'yjs';

import { photoBlock } from '../../shared/pictures.ts';
import { textNodes } from '../../shared/text/nodes.ts';
import { api } from '../api.ts';
import { useSettings } from '../library.tsx';
import { Pictures } from '../Pictures.tsx';
import { takePicture } from '../sync/files.ts';
import { say, useLatest } from '../ui/ui.tsx';
import { insertBlock } from './blocks.ts';
import { Changes, showChanges } from './changes.ts';
import { Figure, insertPictures } from './Figure.tsx';
import { HtmlBlock } from './HtmlBlock.tsx';
import { useHost } from './host.ts';
import { Insert } from './Insert.tsx';
import { Keys } from './keys.ts';
import { Lint } from './Lint.ts';
import { Music } from './Music.tsx';
import { Outline } from './Outline.tsx';
import { Paste } from './paste.ts';
import { Pieces } from './Pieces.ts';
import { Slash, SlashMenu, slashItems, type SlashOptions } from './Slash.tsx';
import { Toolbar, type ToolbarHandle } from './Toolbar.tsx';

export interface WritingProps {
  body: string;
  doc: Y.Doc;
  lang: string;
  editable?: boolean;
  scroller: HTMLElement | null;
  /** How the text would stand without an agent's changes, while they are being looked at. */
  before?: object | null;
  onTop?: () => void;
  onCredit?: () => void;
  onEditor?: (editor: Editor | null) => void;
}

export function Writing({ body, doc, lang, editable = true, scroller, before = null, onTop, onCredit, onEditor }: WritingProps) {
  const { grammar, songSources, code, previews } = useHost();
  const host = React.useRef<HTMLDivElement>(null);
  const [picking, setPicking] = React.useState(false);
  const toolbar = React.useRef<ToolbarHandle>(null);
  const slashKey = React.useRef<SlashOptions['onKey'] | null>(null);
  // The panels read the text's own element, which exists once it is mounted.
  const [ready, setReady] = React.useState(false);
  const top = useLatest(() => onTop?.());
  const credit = useLatest(() => onCredit?.());
  const { music, credits } = useSettings();
  const takesSongs = useLatest(() => music);
  const picture = React.useMemo(() => ({ take: (file: File) => takePicture(file, body), onTrouble: (message: string) => say(message, { bad: true }) }), [body]);

  const editor = useEditor({
    editable,
    extensions: React.useMemo(() => [
      ...textNodes(),
      Collaboration.configure({ document: doc }),
      Placeholder.configure({
        includeChildren: false,
        placeholder: ({ editor: ed, node }) => {
          if (node.type.name === 'heading') return '标题';
          return ed.state.doc.childCount === 1 ? '开始写，按 / 插入' : '';
        },
        showOnlyCurrent: true,
      }),
      Music.configure({ sources: songSources }),
      Figure.configure(picture),
      HtmlBlock,
      Lint.configure({ grammar }),
      Changes,
      Pieces.configure({ on: previews, lang, grammar, code }),
      Paste.configure({ sources: songSources, takesSongs }),
      Slash.configure({ onKey: (event) => slashKey.current?.(event) ?? false }),
      Keys.configure({ onLink: () => toolbar.current?.editLink() ?? false, onTop: top }),
    ], [doc, lang, grammar, songSources, code, previews, picture, top, takesSongs]),
    // Tiptap compares options by identity on every render, and a new object makes
    // it write its whole state to the view again.
    editorProps: React.useMemo(() => ({
      attributes: { class: 'prose', lang, role: 'textbox', 'aria-multiline': 'true', 'aria-label': '正文', spellcheck: lang.startsWith('zh') ? 'false' : 'true' },
    }), [lang]),
  }, [doc]);

  const told = useLatest((next: Editor | null) => onEditor?.(next));
  React.useEffect(() => {
    if (!editor) return;
    const begin = () => { setReady(true); told(editor); };
    if (editor.isInitialized) begin();
    editor.on('create', begin);
    return () => {
      editor.off('create', begin);
      told(null);
    };
  }, [editor, told]);

  React.useEffect(() => {
    if (!editor || !ready) return;
    const { key, meta } = showChanges(before ? editor.schema.nodeFromJSON(before) : null);
    editor.view.dispatch(editor.state.tr.setMeta(key, meta).setMeta('addToHistory', false));
    if (before) requestAnimationFrame(() => editor.view.dom.querySelector('.ed-changed, .ed-gone')?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
  }, [editor, ready, before]);

  const items = React.useMemo(
    () => slashItems({ pickImage: () => setPicking(true), credit }, { grammar, code }).filter(({ id }) => (id !== 'music' || music) && (id !== 'credit' || credits)),
    [credit, grammar, code, music, credits],
  );

  /** A picture that needs nothing more: writing goes on under it. */
  const insertPicture = (node: object) => {
    editor.chain().command(insertBlock(editor.schema.nodeFromJSON(node))).command(({ tr }) => {
      const { $from } = tr.selection;
      if ($from.parent.type.name !== 'figure') return true;
      const after = $from.after();
      if (tr.doc.nodeAt(after)?.type.name !== 'paragraph') tr.insert(after, editor.schema.nodes.paragraph!.create());
      tr.setSelection(TextSelection.create(tr.doc, after + 1)).scrollIntoView();
      return true;
    }).run();
    editor.view.focus();
  };

  /** The empty page under the last line is still the page: a click there writes. */
  const goOn = (event: React.MouseEvent) => {
    event.preventDefault();
    const { doc: text } = editor.state;
    const last = text.lastChild;
    if (last && !(last.type.name === 'paragraph' && last.content.size === 0)) editor.chain().insertContentAt(text.content.size, { type: 'paragraph' }).focus('end').run();
    else editor.commands.focus('end');
  };

  return (
    <div ref={host} className="ed">
      <EditorContent editor={editor} className="ed-host" />
      {editable && <div className="ed-rest" aria-hidden="true" onMouseDown={goOn} />}
      {ready && <Outline editor={editor} scroller={scroller} />}
      {ready && editable && <Toolbar editor={editor} handle={toolbar} />}
      {ready && editable && <SlashMenu editor={editor} items={items} onKey={slashKey} />}
      {ready && editable && <Insert editor={editor} items={items} host={host} />}
      {picking && (
        <Pictures
          label="插入图片"
          many
          onClose={() => setPicking(false)}
          onFiles={(files) => void insertPictures(editor.view, files, picture).then(() => editor.view.focus())}
          onAddress={({ src, w, h }) => insertPicture({ type: 'figure', attrs: { src, alt: '', width: 'regular', w, h } })}
          onPhoto={(photo) => {
            insertPicture(photoBlock(photo, lang));
            void api.usePhoto(photo.src).catch(() => undefined);
          }}
        />
      )}
    </div>
  );
}
