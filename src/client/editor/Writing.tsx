// The text itself: one language of one post, on its shared document.

import type { Editor } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { TextSelection } from '@tiptap/pm/state';
import { Placeholder } from '@tiptap/extensions';
import { EditorContent, useEditor } from '@tiptap/react';
import * as React from 'react';
import type * as Y from 'yjs';

import { isEmpty } from '#core/shared/checks.ts';
import { dirOf, MAIN } from '#core/shared/model.ts';
import { photoBlock } from '#core/shared/pictures.ts';
import { floats } from '#core/shared/prefs.ts';
import { LINED, type Picture } from '#text/cards.ts';
import { Code, CodeColours } from './Code.tsx';
import { CODE, textNodes } from '#text/nodes.ts';
import type { Numbering } from '#text/numbering.ts';
import { CiteNode } from '#text/paper.ts';
import { t } from '#core/shared/words.ts';
import { changedWidget } from '../board/changed.ts';
import { Changes, CjkTyping, Composing, LinkTyping, MarkdownHabits, MarkdownSigns, PlainCopy, isAddress, showChanges } from '#tiptap/index.ts';
import { isNarrow } from '#ui/sheet.ts';
import { api } from '../api.ts';
import { rise, touch } from '../keyboard.ts';
import { glideTo } from '../scroll.ts';
import { useShell } from '../shell.ts';
import { useDraws, useKeptPosts, useSettings, useWorld } from '../library.tsx';
import type { Draft } from '../Margin.tsx';
import { Pictures } from '../Pictures.tsx';
import { prefer, prefs, used, usePrefs } from '../prefs.ts';
import { KIND } from '../screen.ts';
import { late } from '../sync/renew.ts';
import { hasArrived, keep, keepNow, settleFiles, takeFilm, takePicture, takePaper, takeSound } from '../sync/files.ts';
import { keepSnippet, keepsIn, snippetCalled } from '../templates.ts';
import { say, useLatest } from '../ui/ui.tsx';
import { Alternatives } from './Alternatives.tsx';
import { Asides } from './asides.ts';
import { insertBlock } from './blocks.ts';
import { Callout, Press, Toggle } from './cards/Boxes.tsx';
import { Files, insertFiles } from './cards/files.ts';
import { Gallery, type GalleryOptions } from './cards/Gallery.tsx';
import { CardKeys } from './cards/keys.ts';
import { Audio, Paper, Video } from './cards/Media.tsx';
import { Bookmark, Embed } from './cards/Pages.tsx';
import { Paywall } from './cards/Paywall.tsx';
import { Tables } from './cards/Tables.tsx';
import { hand, Widget } from './cards/Widget.tsx';
import { Carets, type CaretHost } from './carets.ts';
import { CITES, citeItems, Cites, LOOKUP } from './cite.ts';
import { Figure } from './Figure.tsx';
import { Fill } from './Fill.tsx';
import { Find } from './find.ts';
import { Formula } from './Formula.tsx';
import { inHand } from './hand.ts';
import { HtmlBlock } from './HtmlBlock.tsx';
import { useHost } from './host.ts';
import { holdHere } from './here.ts';
import { Insert } from './Insert.tsx';
import { Keys, Leave } from './keys.ts';
import { Lead } from './Lead.tsx';
import { Lint } from './Lint.ts';
import { countAgain, Equation, MathKeys, Maths, Numbers } from './maths.ts';
import { Music } from './Music.tsx';
import { Outline } from './Outline.tsx';
import { Paste } from './paste.ts';
import { drawAgain, Pieces, type PieceHost } from './Pieces.ts';
import { followPlace, returnTo } from './place.ts';
import { NO_TARGETS, targetItems, targetsIn } from './posts.ts';
import { References } from './References.tsx';
import { Remarker } from './Remarker.tsx';
import { Heard } from './heard.ts';
import { placeHere, Remarks, showRemarks, type Shown } from './remarks.ts';
import { Shared } from './shared.ts';
import { Slash, SlashMenu, slashItems, usedFirst, without, type SlashItem, type SlashOptions } from './Slash.tsx';
import { followTaps } from './tap.ts';
import { nameFor, picked, snippetItems } from './snippets.ts';
import { Align } from './align.ts';
import { readAddress, Toolbar, type Keep, type ToolbarHandle } from './Toolbar.tsx';

const Source = React.lazy(() => late(() => import('./Source.tsx')));

/** What a text can hold by itself. */
const BARE = new Set(['h2', 'h3', 'h4', 'quote', 'bullet', 'ordered', 'task', 'left', 'center', 'right', 'callout', 'toggle', 'table', 'button', 'code', 'note', 'rule', 'math', 'inline-math', 'references']);
/** What a block says that is not in its text, for a place that takes words alone. */
const saidBeside = ({ type: { name }, attrs }: ProseMirrorNode): string => String((name === 'toggle' ? attrs.summary : name === 'table' ? attrs.caption : name === 'bookmark' ? attrs.url : name === 'embed' ? attrs.src : '') ?? '');
const isWide = () => prefs().wide;
const refuse = () => Promise.reject(new Error('Nowhere to keep it'));

export interface WritingProps {
  body: string;
  doc: Y.Doc;
  lang: string;
  /** How its headings count themselves. */
  numbering?: Numbering;
  editable?: boolean;
  scroller: HTMLElement | null;
  /** Without a library behind it: nothing that has to be sent, kept or looked up for it is offered. */
  bare?: boolean;
  /** Where the post is, which says what its site draws itself. */
  space?: string;
  /** How the text would stand without an agent's changes, while they are being looked at. */
  before?: object | null;
  /** Shows every edit since `before`, word by word, with this place picked. */
  edit?: number;
  /** Each line that was edited stands there twice, as it was over as it is. */
  stacked?: boolean;
  /** Nobody asked for that place just now, so the text stays where it is read. */
  stays?: boolean;
  /** What to write in it, where that is not anybody's own idea. */
  hint?: string;
  /** What `/` offers before all else while there is nothing in it. */
  starts?: SlashItem[];
  /** Whether the caret goes back to where this text was last written in. */
  goesOn?: () => boolean;
  onTop?: () => void;
  onSave?: () => void;
  onCredit?: () => void;
  onEditor?: (editor: Editor | null) => void;
  /** All of it as Markdown, in place of how it looks, and the editor for that while there is one. */
  source?: boolean;
  onSource?: (editor: Editor | null) => void;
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
const cards = (post: string, files: Parameters<typeof insertFiles>[2] & Pick<GalleryOptions, 'keep'>) => {
  const { picture: take, keep: put, onTrouble } = files;
  return [
    Figure.configure({ take, keep: put, onTrouble }), Gallery.configure({ take, keep: put, onTrouble }),
    Video.configure({ take, onTrouble, takeOwn: files.film }), Audio.configure({ take, onTrouble, takeOwn: files.sound }), Paper.configure({ takePaper: files.paper, onTrouble }),
    Bookmark, Embed, Widget, Callout, Toggle, Press, Paywall.configure({ post }), Files.configure(files), CardKeys,
  ];
};

export function Writing({ body, doc, lang, numbering = '', editable = true, scroller, bare = false, space, before = null, edit, stacked = false, stays = false, hint, starts, goesOn, onTop, onSave, onCredit, onEditor, source = false, onSource, carets, remarks }: WritingProps) {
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
  const citeKey = React.useRef<SlashOptions['onKey'] | null>(null);
  // The panels read the text's own element, which exists once it is mounted.
  const [ready, setReady] = React.useState(false);
  const top = useLatest(() => onTop?.());
  const save = useLatest(() => onSave?.());
  const blank = useLatest(() => hint ?? t('Write, or press / to insert'));
  const countsBy = useLatest(() => numbering);
  const { openHelp } = useShell();
  const credit = useLatest(() => onCredit?.());
  const pick = useLatest((id: string | null) => remarks?.onPick(id));
  const begins = useLatest(() => remarks?.shown ?? []);
  const taken = useLatest((ids: string[], made: boolean) => remarks?.onTaken(ids, made));
  const remark = useLatest(() => {
    const place = editor && remarks ? placeHere(editor.view, doc.getXmlFragment('default')) : null;
    if (place) remarks!.onRemark?.(place);
  });
  const world = useWorld();
  const { sync, library } = world;
  const targets = React.useMemo(() => (bare ? NO_TARGETS : targetsIn({ sync, library }, body.split(':')[0]!, lang)), [sync, library, body, lang, bare]);
  const named = React.useCallback((ed: Editor) => citeItems(ed, targetItems(targets)), [targets]);
  const leadsTo = useLatest((address: string) => targets.at(address));
  const { music, credits } = useSettings();
  const likes = usePrefs();
  const { spell } = likes;
  const tools = floats(likes, KIND);
  const takesSongs = useLatest(() => music);
  const files = React.useMemo(() => ({
    picture: bare ? refuse : (file: File) => takePicture(file, body),
    keep: bare ? refuse : (picture: Blob) => keep(picture, body),
    film: bare ? refuse : (file: File) => takeFilm(file, body),
    sound: bare ? refuse : (file: File) => takeSound(file, body),
    paper: bare ? refuse : (file: File) => takePaper(file, body),
    hand,
    onTrouble: (message: string) => say(message, { bad: true }),
  }), [body, bare]);

  const editor = useEditor({
    editable,
    extensions: React.useMemo(() => [
      ...textNodes({ code: false, todo: t('To-do'), isAddress, starter: { dropcursor: { color: false, class: 'ed-dropcursor', width: 1 } } }),
      Code.configure({ ...CODE, isOwn: (language) => Object.hasOwn(piecesNow().code, String(language ?? '').toLowerCase()), onLanguage: (code) => { if (!bare) prefer({ code }); } }),
      CodeColours,
      Shared.configure({ document: doc }),
      Placeholder.configure({
        includeChildren: false,
        placeholder: ({ editor: ed, node }) => {
          if (node.type.name === 'heading') return t('Title');
          // A card's line under it is a textblock too: only a paragraph is a line to write and press / in.
          return node.type.name === 'paragraph' && ed.state.doc.childCount === 1 ? blank() : '';
        },
        showOnlyCurrent: true,
      }),
      Music.configure({ sources: songSources }),
      ...cards(body.split(':')[0]!, files),
      CjkTyping.configure({ wide: isWide }), MarkdownHabits.configure({ wide: isWide }), LinkTyping,
      MarkdownSigns.configure({ enabled: () => prefs().markdown, address: (written) => { const read = readAddress(written); return 'href' in read ? read.href : null; }, addressLabel: () => t('Link address') }),
      ...(editable ? inHand(lang) : []),
      HtmlBlock,
      Maths, Equation, MathKeys, CiteNode, References, Numbers.configure({ lang, numbering: countsBy }),
      Lint.configure({ grammar: grammarNow }),
      Changes.configure({ deletedBlock: () => t('Deleted block'), redrawn: ['widget'], instead: (was, now) => changedWidget(was, now, () => t('Deleted block')) }),
      PlainCopy.configure({ about: saidBeside }),
      Asides,
      Find,
      Align,
      Composing.configure({ hold: () => sync.compose(body) }),
      Carets.configure({ host: carets ?? null }),
      Heard,
      Remarks.configure({ document: doc, begins, onPick: pick, onRemark: remark, onTaken: taken }),
      Pieces.configure({ lang, host: piecesNow }),
      Paste.configure({ sources: songSources, takesSongs, grammar: grammarNow, hand, leadsTo, faceOf: async (address) => (bare ? null : (await api.face(address).catch(() => null))?.title || null), takePicture: (picture) => (bare ? '' : keepNow(picture, body)) }),
      Slash.configure({ onKey: (event) => slashKey.current?.(event) ?? false }),
      Cites.configure({ onKey: (event) => citeKey.current?.(event) ?? false }),
      Leave,
      Keys.configure({ onRemark: remark, onLink: () => toolbar.current?.editLink() ?? false, onTop: top, onSave: save }),
    ], [doc, lang, editable, countsBy, grammarNow, piecesNow, songSources, files, top, save, takesSongs, leadsTo, begins, pick, remark, taken, carets, sync, body, bare]),
    // Tiptap compares options by identity on every render, and a new object makes
    // it write its whole state to the view again.
    editorProps: React.useMemo(() => ({
      // On a phone the page's own line and the browser's bars lie over what scrolls.
      ...(isNarrow() && { scrollThreshold: { top: 64, bottom: 32, left: 0, right: 0 }, scrollMargin: { top: 72, bottom: 48, left: 0, right: 0 } }),
      attributes: { class: bare ? 'prose manual' : 'prose', lang, dir: dirOf(lang), role: 'textbox', 'aria-multiline': 'true', 'aria-label': t('Text'), spellcheck: String(spell && !/^(?:zh|ja)/u.test(lang)) },
    }), [lang, spell, bare]),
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

  // An editor that is there does not hear of this by itself. What somebody may do can change while they look at it.
  React.useEffect(() => {
    if (!editor) return undefined;
    const text = editor.view.dom;
    const again = ({ target }: Event) => { if (target === text) editor.view.focus(); };
    text.addEventListener('givenback', again);
    return () => text.removeEventListener('givenback', again);
  }, [editor]);
  React.useEffect(() => { if (editor && ready && editor.isEditable !== editable) editor.setEditable(editable, false); }, [editor, ready, editable]);

  const counted = React.useRef(numbering);
  React.useEffect(() => {
    if (!editor || !ready || counted.current === numbering) return;
    counted.current = numbering;
    countAgain(editor.view);
  }, [editor, ready, numbering]);

  // The words in an empty text are drawn with it, and it is only drawn when something is dispatched.
  React.useEffect(() => { if (editor && ready && isEmpty(editor.state.doc)) editor.view.dispatch(editor.state.tr.setMeta('addToHistory', false)); }, [editor, ready, hint]);

  // Somebody defined a block, or the site took one on.
  const drawnWith = React.useRef(pieces);
  React.useEffect(() => {
    if (!editor || !ready || drawnWith.current === pieces) return;
    drawnWith.current = pieces;
    drawAgain(editor);
  }, [editor, ready, pieces]);

  // Whatever wants to put something into the text finds it here.
  React.useEffect(() => (editor && editable && ready ? holdHere({ editor, body, lang, items: () => itemsNow.current }) : undefined), [editor, editable, ready, body, lang]);

  React.useEffect(() => (editor && editable && ready && !bare ? followPlace(editor, body) : undefined), [editor, editable, ready, bare, body]);
  // A finger may come down in the moment the text is there, before it says so by itself.
  React.useLayoutEffect(() => (editor && editable ? followTaps(editor) : undefined), [editor, editable]);
  const returned = React.useRef(false);
  React.useEffect(() => {
    if (returned.current || !ready || !editable || !scroller || !goesOn) return;
    returned.current = true;
    return goesOn() ? returnTo(editor, body, scroller) : undefined;
  }, [editor, ready, editable, scroller, goesOn, body]);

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

  const was = React.useMemo(() => (before && editor ? editor.schema.nodeFromJSON(before) : null), [before, editor]);
  React.useEffect(() => {
    if (!editor || !ready) return;
    const { key, meta } = showChanges(was, edit, { stacked });
    editor.view.dispatch(editor.state.tr.setMeta(key, meta).setMeta('addToHistory', false));
    if (!was || stays) return;
    const frame = requestAnimationFrame(() => {
      const place = editor.isDestroyed ? null : editor.view.dom.querySelector(edit === undefined ? '.ed-changed, .ed-gone' : '.ed-here:not(.ed-touched)');
      if (place) glideTo(place);
    });
    return () => cancelAnimationFrame(frame);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, ready, was, edit, stacked]);

  const { shown, active = null } = remarks ?? {};
  React.useEffect(() => { if (editor && ready && shown) showRemarks(editor.view, shown, active); }, [editor, ready, shown, active]);

  // What was kept to be put in again, and what is to be.
  const own = body.split(':')[0]!;
  const snippets = useKeptPosts('snippet');
  const mine = React.useMemo(() => (bare ? [] : snippetItems(world, snippets, own, lang)), [bare, world, snippets, own, lang]);
  const keepsHere = !bare && editable && keepsIn(world, space ?? MAIN) !== null;
  const keepIt = React.useMemo<Keep | undefined>(() => (keepsHere ? {
    name: () => nameFor(editor),
    isTaken: (name) => snippetCalled(world, name) !== undefined,
    keep: (name) => {
      const content = picked(editor);
      if (content) void keepSnippet(world, name, sync.posts.find(({ id }) => id === own), content);
      else say(t('Failed, try again'), { bad: true });
    },
  } : undefined), [keepsHere, editor, world, sync, own]);
  const askName = React.useCallback(() => toolbar.current?.keepSnippet(), []);

  const goesOut = sync.spaces.find(({ id }) => id === (space ?? MAIN))?.kind !== 'notes';
  const every = React.useMemo(
    () => slashItems({ pickImage: () => setPicking('image'), pickGallery: () => setPicking('gallery'), credit, help: openHelp }, blocks).filter(({ id }) => (bare ? BARE.has(id) : (id !== 'music' || music) && (id !== 'credit' || credits) && (id !== 'paywall' || goesOut))).toSpliced(-1, 0, ...mine.map((item) => ({ ...item, far: true }))),
    [credit, openHelp, blocks, music, credits, bare, mine, goesOut],
  );
  // The manual is written in by whoever reads it, and nothing of theirs is kept.
  const items = React.useMemo(
    () => (bare ? every : usedFirst(without(every, likes.out), likes.recent).map((item) => (item.id === 'help' || item.out ? item : { ...item, run: (on: Editor) => { used(item.id); item.run(on); } }))),
    [every, bare, likes.recent, likes.out],
  );

  const itemsIn = React.useCallback((on: Editor) => {
    const { doc: { childCount, textContent } } = on.state;
    const [first, ...others] = items;
    // The letter that opened the menu is in it by then.
    return starts?.length && first && childCount === 1 && /^[/／、]?$/u.test(textContent) ? [...starts, { ...first, apart: true }, ...others] : items;
  }, [items, starts]);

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
  const goOn = (seen: boolean) => {
    const { view } = editor;
    const { tr, schema } = view.state;
    const last = tr.doc.lastChild;
    if (last && !(last.type.name === 'paragraph' && last.content.size === 0)) tr.insert(tr.doc.content.size, schema.nodes.paragraph!.create());
    tr.setSelection(TextSelection.atEnd(tr.doc));
    view.dispatch(seen ? tr.scrollIntoView() : tr);
    view.focus();
  };

  /** The text as Markdown, while that is what is seen. */
  const asSource = React.useRef<Editor | null>(null);
  const goOnHere = useLatest(() => { if (asSource.current) asSource.current.commands.focus('end'); else goOn(true); });
  // So is what lies below that, down to the edge of the window: whoever clicks there and types would press single keys instead, and one of them archives the post.
  React.useEffect(() => {
    if (!ready || !editable || !scroller) return undefined;
    const press = (event: MouseEvent) => {
      const text = host.current!;
      // Only the empty page itself, and neither what lies on it nor its scroll bar.
      if (event.button !== 0 || event.defaultPrevented || !(event.target as Element).contains(text)) return;
      if (event.clientY < text.getBoundingClientRect().bottom || event.clientX >= scroller.getBoundingClientRect().left + scroller.clientLeft + scroller.clientWidth) return;
      event.preventDefault();
      goOnHere();
    };
    scroller.addEventListener('mousedown', press);
    return () => scroller.removeEventListener('mousedown', press);
  }, [ready, editable, scroller, goOnHere]);

  return (
    <div ref={host} className="ed">
      {source && ready && editable && (
        <React.Suspense>
          <Source
            editor={editor} doc={doc} lang={lang} spell={spell} hold={() => sync.compose(body)} onTop={top} onSave={save} onEditor={(next) => { asSource.current = next; onSource?.(next); }}
            take={(file) => files.picture(file).then(({ src }) => `![](${src})`, () => { files.onTrouble(t('Cannot open the picture')); return null; })}
          />
        </React.Suspense>
      )}
      <EditorContent editor={editor} className="ed-host" />
      {editable && (
        <div
          className="ed-rest"
          aria-hidden="true"
          onMouseDown={(event) => { event.preventDefault(); goOn(true); }}
          onTouchStart={({ nativeEvent }) => touch(nativeEvent)}
          onTouchEnd={({ nativeEvent }) => { const text = editor.view.dom; rise(nativeEvent, text, (text.lastElementChild ?? text).getBoundingClientRect(), () => goOn(false)); }}
        />
      )}
      {ready && <Outline editor={editor} scroller={scroller} />}
      {ready && !editable && remarks?.onRemark && <Remarker editor={editor} fragment={doc.getXmlFragment('default')} onRemark={remarks.onRemark} />}
      {ready && <Lead editor={editor} targets={targets} lang={lang} />}
      {ready && editable && <Alternatives editor={editor} lang={lang} />}
      {ready && editable && <Toolbar editor={editor} quiet={!tools} handle={toolbar} targets={targets} onRemark={remarks && remark} keep={keepIt} />}
      {ready && editable && <SlashMenu editor={editor} items={itemsIn} onKey={slashKey} />}
      {ready && editable && <SlashMenu editor={editor} items={named} onKey={citeKey} of={CITES} ask={bare ? undefined : LOOKUP} />}
      {ready && editable && <Formula editor={editor} />}
      {ready && editable && <Insert editor={editor} bare={!tools} items={itemsIn} host={host} scroller={scroller} onKeep={keepIt && askName} />}
      {ready && editable && <Tables editor={editor} host={host} />}
      {ready && editable && <Fill editor={editor} blocks={blocks} />}
      {picking && (
        <Pictures
          label={picking === 'gallery' ? t('Insert gallery') : t('Insert picture')}
          many
          onClose={() => setPicking(null)}
          onFiles={(picked) => {
            if (picking === 'gallery' && picked.length === 1) void files.picture(picked[0]!).then((one) => insertGallery({ ...one, alt: '' }), () => files.onTrouble(t('Cannot open the picture')));
            else void insertFiles(editor.view, picked, files).then(() => editor.view.focus());
          }}
          onAddress={(one) => (picking === 'gallery' ? insertGallery({ alt: '', ...one }) : insertPicture({ type: 'figure', attrs: { alt: '', ...one, width: 'regular' } }))}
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
