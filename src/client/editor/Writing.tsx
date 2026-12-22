// The text itself: one language of one post, on its shared document.

import type { Editor } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import { Collaboration } from '@tiptap/extension-collaboration';
import { Placeholder } from '@tiptap/extensions';
import { EditorContent, useEditor } from '@tiptap/react';
import * as React from 'react';
import type * as Y from 'yjs';

import { photoBlock } from '../../shared/pictures.ts';
import { LINED, type Picture } from '../../shared/text/cards.ts';
import { CjkTyping } from '../../shared/text/cjk.ts';
import { textNodes } from '../../shared/text/nodes.ts';
import { t } from '../../shared/words.ts';
import { api } from '../api.ts';
import { useShell } from '../App.tsx';
import { useDraws, useSettings } from '../library.tsx';
import type { Draft } from '../Margin.tsx';
import { Pictures } from '../Pictures.tsx';
import { hasArrived, settleFiles, takeFilm, takePicture, takeSound } from '../sync/files.ts';
import { say, useLatest } from '../ui/ui.tsx';
import { insertBlock } from './blocks.ts';
import { Callout, Press, Toggle } from './cards/Boxes.tsx';
import { Files, insertFiles } from './cards/files.ts';
import { Gallery } from './cards/Gallery.tsx';
import { CardKeys } from './cards/keys.ts';
import { Audio, Video } from './cards/Media.tsx';
import { Bookmark, Embed } from './cards/Pages.tsx';
import { Tables } from './cards/Tables.tsx';
import { hand, Widget } from './cards/Widget.tsx';
import { Carets, type CaretHost } from './carets.ts';
import { Changes, showChanges } from './changes.ts';
import { Figure } from './Figure.tsx';
import { Fill } from './Fill.tsx';
import { HtmlBlock } from './HtmlBlock.tsx';
import { useHost } from './host.ts';
import { holdHere } from './here.ts';
import { Insert } from './Insert.tsx';
import { Keys, Leave } from './keys.ts';
import { Lint } from './Lint.ts';
import { Music } from './Music.tsx';
import { Outline } from './Outline.tsx';
import { Paste } from './paste.ts';
import { drawAgain, Pieces, type PieceHost } from './Pieces.ts';
import { Remarker } from './Remarker.tsx';
import { placeHere, Remarks, showRemarks, type Shown } from './remarks.ts';
import { Slash, SlashMenu, slashItems, type SlashItem, type SlashOptions } from './Slash.tsx';
import { Toolbar, type ToolbarHandle } from './Toolbar.tsx';

export interface WritingProps {
  body: string;
  doc: Y.Doc;
  lang: string;
  editable?: boolean;
  scroller: HTMLElement | null;
  /** Where the post is, which says what its site draws itself. */
  space?: string;
  /** How the text would stand without an agent's changes, while they are being looked at. */
  before?: object | null;
  /** Shows every edit since `before`, word by word, with this one picked. */
  edit?: number;
  onTop?: () => void;
  onSave?: () => void;
  onCredit?: () => void;
  onEditor?: (editor: Editor | null) => void;
  /** Where the others are in it, and where this page tells them that it is. */
  carets?: CaretHost;
  /** What is said beside the text. Left out where nothing is. */
  remarks?: {
    shown: Shown[];
    active: string | null;
    onPick: (id: string | null) => void;
    /** Left out for whoever may only read it. */
    onRemark?: (place: Draft) => void;
    onTaken: (ids: string[], taken: boolean) => void;
  };
}

/** What a file becomes, and everything else with a view of its own. */
const cards = (files: Parameters<typeof insertFiles>[2]) => {
  const { picture: take, onTrouble } = files;
  return [
    Figure.configure({ take, onTrouble }), Gallery.configure({ take, onTrouble }),
    Video.configure({ take, onTrouble, takeOwn: files.film }), Audio.configure({ take, onTrouble, takeOwn: files.sound }),
    Bookmark, Embed, Widget, Callout, Toggle, Press, Files.configure(files), CardKeys,
  ];
};

export function Writing({ body, doc, lang, editable = true, scroller, space, before = null, edit, onTop, onSave, onCredit, onEditor, carets, remarks }: WritingProps) {
  const around = useHost();
  const { grammar, songSources, blocks } = around;
  const draws = useDraws(space);
  const pieces = React.useMemo<PieceHost>(() => ({ ...around, draws }), [around, draws]);
  const piecesNow = useLatest(() => pieces);
  const grammarNow = useLatest(() => grammar);
  const host = React.useRef<HTMLDivElement>(null);
  const [picking, setPicking] = React.useState<'image' | 'gallery' | null>(null);
  const toolbar = React.useRef<ToolbarHandle>(null);
  const itemsNow = React.useRef<SlashItem[]>([]);
  const slashKey = React.useRef<SlashOptions['onKey'] | null>(null);
  // The panels read the text's own element, which exists once it is mounted.
  const [ready, setReady] = React.useState(false);
  const top = useLatest(() => onTop?.());
  const save = useLatest(() => onSave?.());
  const { openHelp } = useShell();
  const credit = useLatest(() => onCredit?.());
  const pick = useLatest((id: string | null) => remarks?.onPick(id));
  const taken = useLatest((ids: string[], made: boolean) => remarks?.onTaken(ids, made));
  const remark = useLatest(() => {
    const place = editor && remarks ? placeHere(editor.view, doc.getXmlFragment('default')) : null;
    if (place) remarks!.onRemark?.(place);
  });
  const { music, credits } = useSettings();
  const takesSongs = useLatest(() => music);
  const files = React.useMemo(() => ({
    picture: (file: File) => takePicture(file, body),
    film: (file: File) => takeFilm(file, body),
    sound: (file: File) => takeSound(file, body),
    hand,
    onTrouble: (message: string) => say(message, { bad: true }),
  }), [body]);

  const editor = useEditor({
    editable,
    extensions: React.useMemo(() => [
      ...textNodes(),
      Collaboration.configure({ document: doc }),
      Placeholder.configure({
        includeChildren: false,
        placeholder: ({ editor: ed, node }) => {
          if (node.type.name === 'heading') return t('Title');
          return ed.state.doc.childCount === 1 ? t('Write, or press / to insert') : '';
        },
        showOnlyCurrent: true,
      }),
      Music.configure({ sources: songSources }),
      ...cards(files),
      CjkTyping,
      HtmlBlock,
      Lint.configure({ grammar: grammarNow }),
      Changes,
      Carets.configure({ host: carets ?? null }),
      Remarks.configure({ document: doc, onPick: pick, onRemark: remark, onTaken: taken }),
      Pieces.configure({ lang, host: piecesNow }),
      Paste.configure({ sources: songSources, takesSongs, grammar: grammarNow, hand }),
      Slash.configure({ onKey: (event) => slashKey.current?.(event) ?? false }),
      Leave,
      Keys.configure({ onLink: () => toolbar.current?.editLink() ?? false, onTop: top, onSave: save }),
    ], [doc, lang, grammarNow, piecesNow, songSources, files, top, save, takesSongs, pick, remark, taken, carets]),
    // Tiptap compares options by identity on every render, and a new object makes
    // it write its whole state to the view again.
    editorProps: React.useMemo(() => ({
      attributes: { class: 'prose', lang, role: 'textbox', 'aria-multiline': 'true', 'aria-label': t('Text'), spellcheck: lang.startsWith('zh') ? 'false' : 'true' },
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

  // Somebody defined a block, or the site took one on.
  const drawnWith = React.useRef(pieces);
  React.useEffect(() => {
    if (!editor || !ready || drawnWith.current === pieces) return;
    drawnWith.current = pieces;
    drawAgain(editor);
  }, [editor, ready, pieces]);

  // Whatever wants to put something into the text finds it here.
  React.useEffect(() => (editor && editable && ready ? holdHere({ editor, lang, items: () => itemsNow.current }) : undefined), [editor, editable, ready, lang]);

  // A file may have arrived before the text spoke of it, or an undo may bring its first name back.
  React.useEffect(() => {
    if (!editor || !editable) return;
    let timer = 0;
    const look = () => {
      if (!hasArrived(body)) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void settleFiles(body), 300);
    };
    look();
    editor.on('update', look);
    return () => { window.clearTimeout(timer); editor.off('update', look); };
  }, [editor, editable, body]);

  React.useEffect(() => {
    if (!editor || !ready) return;
    const { key, meta } = showChanges(before ? editor.schema.nodeFromJSON(before) : null, edit);
    editor.view.dispatch(editor.state.tr.setMeta(key, meta).setMeta('addToHistory', false));
    if (before) requestAnimationFrame(() => editor.view.dom.querySelector(edit === undefined ? '.ed-changed, .ed-gone' : '.ed-here')?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
  }, [editor, ready, before, edit]);

  const { shown, active = null } = remarks ?? {};
  React.useEffect(() => { if (editor && ready && shown) showRemarks(editor.view, shown, active); }, [editor, ready, shown, active]);

  const items = React.useMemo(
    () => slashItems({ pickImage: () => setPicking('image'), pickGallery: () => setPicking('gallery'), credit, help: openHelp }, blocks).filter(({ id }) => (id !== 'music' || music) && (id !== 'credit' || credits)),
    [credit, openHelp, blocks, music, credits],
  );

  React.useLayoutEffect(() => { itemsNow.current = items; });

  /** A picture that needs nothing more: writing goes on under it. */
  const insertPicture = (node: object) => {
    editor.chain().command(insertBlock(editor.schema.nodeFromJSON(node))).command(({ tr }) => {
      const { $from } = tr.selection;
      if (!LINED.has($from.parent.type.name)) return true;
      const after = $from.after();
      if (tr.doc.nodeAt(after)?.type.name !== 'paragraph') tr.insert(after, editor.schema.nodes.paragraph!.create());
      tr.setSelection(TextSelection.create(tr.doc, after + 1)).scrollIntoView();
      return true;
    }).run();
    editor.view.focus();
  };

  const insertGallery = (picture: Picture) => {
    editor.chain().command(insertBlock(editor.schema.nodes.gallery!.create({ pictures: [picture] }))).run();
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
      {ready && !editable && remarks?.onRemark && <Remarker editor={editor} fragment={doc.getXmlFragment('default')} onRemark={remarks.onRemark} />}
      {ready && editable && <Toolbar editor={editor} handle={toolbar} onRemark={remarks && remark} />}
      {ready && editable && <SlashMenu editor={editor} items={items} onKey={slashKey} />}
      {ready && editable && <Insert editor={editor} items={items} host={host} scroller={scroller} />}
      {ready && editable && <Tables editor={editor} host={host} />}
      {ready && editable && <Fill editor={editor} blocks={blocks} />}
      {picking && (
        <Pictures
          label={picking === 'gallery' ? t('Insert gallery') : t('Insert picture')}
          many
          onClose={() => setPicking(null)}
          onFiles={(picked) => {
            if (picking === 'gallery' && picked.length === 1) void files.picture(picked[0]!).then((one) => insertGallery({ ...one, alt: '' }), () => files.onTrouble(t('The picture will not open')));
            else void insertFiles(editor.view, picked, files).then(() => editor.view.focus());
          }}
          onAddress={(one) => (picking === 'gallery' ? insertGallery({ ...one, alt: '' }) : insertPicture({ type: 'figure', attrs: { ...one, alt: '', width: 'regular' } }))}
          onPhoto={(photo) => {
            if (picking === 'gallery') insertGallery({ src: photo.src, alt: photo.alt, w: photo.w, h: photo.h });
            else insertPicture(photoBlock(photo, lang));
            void api.usePhoto(photo.src).catch(() => undefined);
          }}
        />
      )}
    </div>
  );
}
