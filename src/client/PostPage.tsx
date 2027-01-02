import type { Editor } from '@tiptap/core';
import { Selection } from '@tiptap/pm/state';
import { useEditorState } from '@tiptap/react';
import * as React from 'react';

import type { Issue } from '#core/shared/checks.ts';
import { authorsOf, bodyId, hasSteps, inLang, isByHand, isLent, langField, langsOf, tellsState, type Post } from '#core/shared/model.ts';
import type { Caret } from '#core/shared/protocol.ts';
import { listed, t } from '#core/shared/words.ts';
import { wordsIn } from '#text/markdown.ts';
import { openAt, postMenu, takePdf, takePublishing, takeThread, takeTitling } from './actions.ts';
import { BAR, type BarButton } from './bar.ts';
import { Changes, type Looking } from './Changes.tsx';
import { takeBegun, useSpeaksFor } from './conventions.tsx';
import { Cover, coverAt, CoverPicker } from './Cover.tsx';
import { First } from './editor/First.tsx';
import { comeTo } from './editor/remarks.ts';
import { useWhole } from './editor/whole.ts';
import { Writing } from './editor/Writing.tsx';
import { Icon } from '#ui/icons.tsx';
import {
  isMe, languageName, nameOf, ownName, titleOf, useAllows, useKeptPosts, usePost, usePosts, usePresence, useReading, useRoom, useSettings, useStatus, useKnows, useOthers, useText, useWorld,
} from './library.tsx';
import { AgentMark, ByMark } from './Marks.tsx';
import { useMeasure } from './look.ts';
import { Languages, PickLanguage, useMoreLanguages } from './Languages.tsx';
import { Dock, DRAFT, Margin, useShown, useThreads, type Draft } from './Margin.tsx';
import { History } from './History.tsx';
import { AuthorPick, Panel } from './Panel.tsx';
import { Facts } from './Facts.tsx';
import { FindBar, isSought, useSought } from './FindBar.tsx';
import { Head, Middled, Named } from './Head.tsx';
import { KeptAt, toldOf } from './Kept.tsx';
import { Area, lengthOf, Names, useSign } from './parts.tsx';
import { usePrefs } from './prefs.ts';
import { useQuiet } from './quiet.ts';
import { Paper } from './paper/Paper.tsx';
import { Setup } from './paper/Setup.tsx';
import { arrived, cameBy, isPassing } from './pass.ts';
import { lastIn } from './places.ts';
import { openPreview, Preview, type View } from './Preview.tsx';
import { hueOf } from './others.ts';
import { Publish } from './Publish.tsx';
import { go, leaveTo, Link, to, useHash, useUntilLeft } from './route.ts';
import { Share, Sharers, useShared } from './Share.tsx';
import { SpeechPanel } from './SpeechPanel.tsx';
import { KEYS, usePageKeys } from './shortcuts.ts';
import { spaceName, useSpaces } from './spaces.tsx';
import { tellUnlike, useUnlike } from './unlike.ts';
import { StageWord } from './stage.tsx';
import { callTab } from './tab.ts';
import { Comes, useBegun, useTranslating } from './Translation.tsx';
import { iconOf, templateItems, templateOf, titleIn } from './templates.ts';
import { NoPost } from './Trash.tsx';
import type { Seeing } from './Waiting.tsx';
import { useKept, useKeptAs } from './theme.ts';
import { Edge, useWidth } from './ui/Edge.tsx';
import { frameOf, onScroll } from './scroll.ts';
import { swallowTap, useSheet } from '#ui/sheet.ts';
import { Segments } from '#ui/Segments.tsx';
import { Button, fadeOut, hushSteps, Menu, Hang, NARROW, Pop, say, Shade, signOf, useLatest, useMedia, type MenuItem } from './ui/ui.tsx';
import { useTextHistory } from './undo.ts';

export function PostPage({ id, lang, sideOpen }: { id: string; lang: string | null; sideOpen: boolean }) {
  const post = useUntilLeft(`/p/${id}`, usePost(id));
  const status = useStatus();
  // A language can be taken off a post while its text is open.
  const gone = post && lang && !langsOf(post).includes(lang);
  React.useEffect(() => { if (gone) go(to.post(id), 'replace'); }, [gone, id]);
  if (!post) {
    return (
      <>
        <Head sideOpen={sideOpen}>{null}</Head>
        {status !== 'starting' && <NoPost id={id} />}
      </>
    );
  }
  return <Open post={post} lang={gone ? post.lang : lang ?? post.lang} sideOpen={sideOpen} />;
}

/** What can stand beside the text while it is written. What is done with a text once is under More. */
type Side = 'panel' | 'speech';
/** From here on the text keeps lines of a good length with the comments beside it: `--notes` in styles.css, and 600px of words. */
const ROOM_FOR_NOTES = 996;
const ASIDE = { start: 304, least: 292, most: 480 };

function Open({ post, lang, sideOpen }: { post: Post; lang: string; sideOpen: boolean }) {
  const world = useWorld();
  useMeasure(lang);
  const { sync } = world;
  const { name } = useSettings();
  const { count, more, stacked } = usePrefs();
  const writes = useAllows('write', post);
  const speaks = useAllows('suggest', post);
  const publishes = useAllows('publish', post);
  const narrow = useMedia(NARROW);
  const wide = useMedia('(min-width: 1180px)');
  const reading = useReading(post);
  const text = useText(bodyId(post, lang));
  const opens = useKnows(text?.doc);
  const whole = useWhole(text?.doc, writes, coverAt(post));
  /** The page still moves in, and its editor has yet to be built. Not where the text has to be at a certain place first. */
  const [comes, setComes] = React.useState(() => isPassing() && cameBy() === 'in' && !lastIn(bodyId(post, lang)));
  const [began] = React.useState(comes);
  React.useEffect(() => {
    if (!comes) return undefined;
    let here = true;
    void arrived().then(() => { if (here) setComes(false); });
    return () => { here = false; };
  }, [comes]);
  // The page is for writing. Only who opens the properties themselves finds them open the next time.
  const [stays, setStays] = useKept('properties', false);
  const [side, setSide] = React.useState<Side | 'none'>(stays ? 'panel' : 'none');
  const [sheet, setSheet] = React.useState<'panel' | 'speech' | null>(null);
  /** What the column on the right holds, also while it goes, and what opens there again. */
  const [column, setColumn] = React.useState<Side>('panel');
  const [beside, setBeside] = useKept('beside', false);
  const [scroller, setScroller] = React.useState<HTMLDivElement | null>(null);
  const [scrolled, setScrolled] = React.useState(false);
  const [desk, setDesk] = React.useState<HTMLDivElement | null>(null);
  const [editor, setEditor] = React.useState<Editor | null>(null);
  /** The text that is written as Markdown just now, and the editor for that. */
  const [asSource, setAsSource] = React.useState<string | null>(null);
  const [source, setSource] = React.useState<Editor | null>(null);
  const writing = source ?? editor;
  /** The text that editor holds. */
  const editing = React.useRef<string | null>(null);
  useTextHistory(editor, post.id);
  const [looked, setLooking] = React.useState<Looking | null>(null);
  /** Not those of another language, which are still there for a moment. */
  const looking = looked?.body === bodyId(post, lang) ? looked : null;
  /** Somebody goes through them. Where they are only marked, everything else goes on as ever. */
  const reviews = looking !== null && looking.edit >= 0;
  const [called, setCalled] = React.useState(0);
  const [focusField, setFocusField] = React.useState<string | null>(null);
  const [publishing, setPublishing] = React.useState(() => takePublishing(post.id));
  const [history, setHistory] = React.useState(false);
  /** Counts how often it was asked for, so that asking again brings the caret back to it. */
  const [finding, setFinding] = React.useState(0);
  const [view, setView] = React.useState<View | null>(null);
  const [last, setLast] = useKeptAs<View>('preview', 'page', ['page', 'phone', 'beside', 'paper']);
  /** Next to the text: always the one way to see pages, where there is room. */
  const split = view === 'beside' || (view === 'paper' && wide);
  const [aside, setAside] = useWidth('aside', ASIDE);
  const [picking, setPicking] = React.useState(false);
  const title = React.useRef<HTMLTextAreaElement>(null);
  const main = lang === post.lang;
  // A note has no readers, so there is nothing to put out or to look at.
  const room = useRoom(post);
  const note = room.kind === 'notes';
  /** As it was last looked at, where there is room for that. A note is on no site, so what there is to see is how it lies on paper. */
  const usual: View = note ? 'paper' : narrow || (last === 'beside' && !wide) ? 'page' : last;
  const speaksFor = useSpeaksFor(post);
  /** Where it is listed. */
  const list = post.keptAs ? to.templates() : to.shelf('all', post.space);
  const panelOpen = narrow ? sheet === 'panel' : side === 'panel';
  const speechOpen = writes && (narrow ? sheet === 'speech' : side === 'speech');
  const besideOpen = beside && !main && wide;

  React.useEffect(() => { callTab(titleOf(post, lang), name); }, [post, lang, name]);
  // A post just begun starts at its title.
  React.useEffect(() => {
    if (takeTitling(post.id)) { title.current?.focus({ preventScroll: true }); title.current?.select(); }
    else if (!inLang(post, 'title', lang)) title.current?.focus({ preventScroll: true });
  }, [post.id, lang]);
  // Unless it has one already.
  React.useEffect(() => { if (editor && takeBegun(post.id)) editor.commands.focus('end'); }, [editor, post.id]);
  // Any other goes on where it was last written in, unless somebody came for something else.
  const goesOn = useLatest(() => !publishing && !reviews && wanted === null && !isSought(bodyId(post, lang)));
  useSought(bodyId(post, lang), editor, () => setFinding((n) => n + 1));

  React.useEffect(() => {
    if (!scroller) return;
    // Once the title has left at the top, whatever stands over it.
    const read = () => setScrolled((title.current?.getBoundingClientRect().bottom ?? 0) < frameOf(scroller).top + 4);
    return onScroll(scroller, read);
  }, [scroller]);

  /** `entered`: with Enter, which asks for a line. Above code, a table or a picture there is no other way to get one. */
  const toText = (entered = false) => {
    if (!editor) return;
    if (source) { source.commands.focus('start'); return; }
    const { doc: words, schema } = editor.state;
    if (entered && writes && !(words.firstChild?.isTextblock && !words.firstChild.type.spec.code)) editor.view.dispatch(editor.state.tr.insert(0, schema.nodes.paragraph!.create()));
    // At once: Tiptap's own focus waits a frame, and a fast typist does not.
    editor.view.dispatch(editor.state.tr.setSelection(Selection.atStart(editor.state.doc)).scrollIntoView());
    editor.view.focus();
  };
  /** A whole text pasted into the title of an empty post: its first line is the title, and the rest goes where it belongs. */
  const takeWhole = (pasted: DataTransfer) => {
    const [, first = '', rest = ''] = pasted.getData('text/plain').replace(/\r\n?/gu, '\n').match(/^\s*([^\n]*\S)[^\S\n]*\n([^]*)$/u) ?? [];
    if (!editor || !rest.trim() || first.length > 200 || /^(?:-{3}|\+{3}|`{3})/u.test(first) || editor.state.doc.childCount > 1 || editor.state.doc.firstChild?.type.name !== 'paragraph' || editor.state.doc.textContent) return null;
    const page = new DOMParser().parseFromString(pasted.getData('text/html'), 'text/html');
    const same = (words: string | null) => words?.replace(/\s+/gu, ' ').trim() === first.replace(/\s+/gu, ' ').trim();
    const top = [...page.body.querySelectorAll('h1, h2, h3, h4, h5, h6, p, div')].find((element) => same(element.textContent));
    top?.remove();
    const left = new DataTransfer();
    left.setData('text/plain', rest.trim());
    if (top) left.setData('text/html', page.body.innerHTML);
    toText();
    // Firefox gives an event made here no data of its own accord, and then nothing would see that it is Markdown.
    const event = Object.defineProperty(new ClipboardEvent('paste'), 'clipboardData', { value: left });
    if (top) editor.view.pasteHTML(page.body.innerHTML, event); else editor.view.pasteText(rest.trim(), event);
    return first.trim().replace(/^#\s+/u, '');
  };
  const openField = (field: string) => {
    if (field === 'title') {
      title.current?.focus();
      return;
    }
    if (narrow) setSheet('panel');
    else { if (view) setView(null); setSide('panel'); setColumn('panel'); }
    setFocusField(field);
  };
  /** Where to look once its language is in the editor. */
  const [sought, setSought] = React.useState<Issue | null>(null);
  const showIssue = (issue: Issue) => {
    setPublishing(false);
    if (issue.lang !== lang) go(to.text(post, issue.lang));
    setSought(issue);
  };
  React.useEffect(() => {
    if (!sought || sought.lang !== lang) return undefined;
    // The editor of the language before is still at hand for a moment.
    if (!sought.field && (!editor || editing.current !== bodyId(post, lang))) return undefined;
    // After the panel is there.
    const soon = window.setTimeout(() => {
      setSought(null);
      if (sought.field) openField(sought.field);
      else if (sought.at && editor) {
        const dom = editor.view.nodeDOM(sought.at.from) ?? editor.view.domAtPos(sought.at.from).node;
        const block = dom instanceof HTMLElement ? dom : dom.parentElement;
        block?.scrollIntoView({ block: 'center' });
        block?.classList.add('ed-found');
        window.setTimeout(() => block?.classList.remove('ed-found'), 1400);
      } else editor?.commands.focus('end');
    }, 60);
    return () => window.clearTimeout(soon);
  }, [sought, lang, editor]);

  // --- What is said about the text ---

  const body = bodyId(post, lang);
  const threads = useThreads(body);
  // Words that somebody proposes stand in the text, and only the editor draws them.
  const first = (comes || (began && !whole)) && !threads.some(({ first: { edit } }) => edit);
  const [active, setActive] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState<Draft | null>(null);
  /** Wanted beside the text, however little room that leaves it. */
  const [asked, setAsked] = React.useState(false);
  const sideShown = side !== 'none' && !view;
  const fits = useFits(narrow ? null : desk, ROOM_FOR_NOTES + (sideShown ? aside : 0));
  /** Level with their words beside the text. Where there is no room for that, one at a time right under them. */
  const notes = narrow || !(threads.length || draft) ? undefined : (fits || asked) && !split && !besideOpen ? 'beside' : 'over';
  const showNotes = () => { setAsSource(null); if (view) setView(null); if (notes === 'over') { setSide('none'); setAsked(true); } };

  const inSource = writes && asSource === body && !reviews;
  /** What stands beside the words, or has to be looked at in them, is seen where they look as they will. */
  React.useEffect(() => { if (reviews || sought || draft || active) setAsSource(null); }, [reviews, sought, draft, active]);
  const inSight = view === null || view === 'beside' || (view === 'paper' && wide);

  const here = { lang, inSource, onSource: writes && editor && inSight ? () => { setFinding(0); setAsSource(inSource ? null : body); } : undefined, onPublish: () => setPublishing(true), onHistory: () => setHistory(true), onName: () => { title.current?.focus(); title.current?.select(); }, onFind: inSight ? () => setFinding((n) => n + 1) : undefined };
  const showSide = (next: Side) => {
    if (narrow) { setSheet(next); return; }
    if (view) setView(null);
    setSide(next);
    setColumn(next);
    setAsked(false);
  };
  /** The button for all of it. It opens where it was. */
  const openSide = () => {
    if (narrow) { setSheet(sheet ? null : 'panel'); return; }
    if (sideShown) setSide('none'); else showSide(column);
    setStays(!sideShown);
  };
  usePageKeys(() => [
    ...postMenu(world, post, here),
    ...(note || !publishes ? [] : [
      { id: 'publish', label: t('Publish'), keys: KEYS.publish, run: here.onPublish },
    ]),
    ...(!writes ? [] : [
      { id: 'preview', label: t('Preview'), keys: KEYS.preview, run: () => setView(view ? null : usual) },
    ]),
    { id: 'panel', label: t('Properties'), keys: KEYS.properties, run: openSide },
    ...(notes ? [{ id: 'comments', label: t('Comments@margin'), run: showNotes }] : []),
    ...(writes && !post.keptAs ? [{ id: 'speech', label: t('Speech'), run: () => showSide('speech') }] : []),
    { id: 'write', label: t('Writing'), keys: KEYS.write, run: () => writing?.view.focus() },
    { id: 'leave', label: t('Back'), keys: KEYS.back, run: () => (view ? setView(null) : leaveTo(list)) },
  ]);

  // --- The margin ---

  const { others } = world;
  React.useEffect(() => others?.open(body), [others, body]);
  const worldNow = useLatest(() => world);
  const carets = React.useMemo(() => (others ? {
    list: () => others.in(post.id).flatMap(({ line, by, body: at, caret, moves }) => (at === body && caret ? [{ line, caret, moves, name: nameOf(worldNow(), by), hue: hueOf(by, worldNow().library.people) }] : [])),
    subscribe: others.subscribe,
    move: (caret: Caret | undefined) => others.move(body, caret),
  } : undefined), [others, body, post.id, worldNow]);
  const { out } = useShared(post);
  const shown = useShown(threads, draft);
  React.useEffect(() => { setActive(null); setDraft(null); }, [body]);
  const look = useLatest((id: string | null) => setActive(id));
  const begin = useLatest((place: Draft) => {
    setActive(null);
    setDraft(place);
  });
  const retake = useLatest((ids: string[], taken: boolean) => { hushSteps(); for (const id of ids) sync.update('remark', id, { closed: taken ? 'taken' : null }, true); });
  /** Chosen beside the text, so the text comes to it. */
  const goTo = (id: string | null) => {
    setActive(id);
    // On a phone the sheet sees to it, which knows how much it covers.
    if (!narrow && id && editor && scroller) comeTo(editor.view, id, scroller);
  };
  // Somebody came here for one of them. It is there once the text is.
  const [wanted, setWanted] = React.useState<string | null>(null);
  React.useEffect(() => { const remark = takeThread(post.id); if (remark) setWanted(remark); }, [post.id, body]);
  // Or by the address in a reminder, which then goes, so that it can lead here again.
  const hash = useHash();
  React.useEffect(() => {
    if (!hash.startsWith('comment-')) return;
    setWanted(hash.slice(8));
    go(to.text(post, lang), 'replace');
  }, [hash]);
  const come = useLatest((remark: string) => { setWanted(null); goTo(remark); });
  React.useEffect(() => { if (wanted && editor && threads.some(({ first }) => first.id === wanted)) come(wanted); }, [wanted, editor, threads, come]);
  const seeing: Seeing = { publish: () => setPublishing(true), answer: (remark, at) => (at === body ? goTo(remark) : openAt(post, at, remark)), look: () => setCalled((n) => n + 1) };
  const margin = { post, body, editor, threads, active, onActive: goTo, draft, onDraft: setDraft };
  const docked = narrow && (draft !== null || active !== null);
  const undock = () => { setActive(null); setDraft(null); };

  const info = reading.texts[lang];
  useBegun(post, lang, editor, reading);
  const translating = useTranslating({ post, lang, editor, reading, writes });
  const length = count && info?.words ? lengthOf(info.words, lang) : null;
  /** A cover could stand over it. */
  const bare = !note && writes && !post.shareImage;
  const begins = writes && main && !post.keptAs && !post.live && !post.archivedAt && !speaksFor.length && Boolean(text && opens) && Boolean(info?.empty || templateOf(world, post));
  // On a phone it stands over the text, and not on it.
  const changes = { post, lang, editor, comes: comes || (!editor && Boolean(text && opens)), called, onLook: setLooking, seeing, here: translating.bar };
  const panelNode = <fieldset className="panel-all" disabled={!writes}><Panel post={post} lang={lang} reading={reading} open={panelOpen} focus={focusField} onFocused={() => setFocusField(null)} /></fieldset>;
  useQuiet(`${sideOpen} ${side} ${view}`);
  /** Whether it stands in the line above, and not under More. A note that others see always says so. */
  const over = (id: BarButton) => !narrow && ((id === 'share' && note && out) || !more.includes(id));
  const sides: [Side, string][] = [
    ['panel', t('Properties')],
    ...(writes && !post.keptAs ? [['speech', t('Speech')]] satisfies [Side, string][] : []),
  ];
  /** What can be looked at stands together, and what is done with it at the end. */
  const publish = !note && publishes && !(narrow && view) && <Publish post={post} reading={reading} narrow={narrow} open={publishing} seeing={seeing} onOpen={setPublishing} onIssue={showIssue} />;
  return (
    <>
      <Head
        sideOpen={sideOpen}
        back={list}
        // There is room for its name, and small under it how it is kept and who else is here.
        middle={(
          <div className="head-post" data-named={scrolled || undefined}>
            <Middled name={titleOf(post, lang)} aria-hidden={!scrolled} />
            <div>{writes && <KeptAt post={post.id} onHistory={() => setHistory(true)} />}<Around post={post} narrow /></div>
          </div>
        )}
        end={(
          <>
            {!main && wide && <Button icon="split" label={beside ? t('Hide original') : t('Show original')} aria-pressed={beside} onClick={() => setBeside(!beside)} />}
            {over('find') && here.onFind && <Button icon="search" label={t('Find and replace')} shortcut={KEYS.find} onClick={here.onFind} />}
            {inSource && <Button icon="code" label={t('Back to writing')} shortcut={KEYS.source} aria-pressed onMouseDown={(event) => event.preventDefault()} onClick={here.onSource} />}
            {/* On a phone the line has room for what is needed while writing. The rest is under More, and the way back from it here. */}
            {writes && (narrow ? view : over('preview')) && <Button icon="eye" label={view ? t('Back to writing') : t('Preview')} shortcut={KEYS.preview} aria-pressed={view !== null} onClick={() => setView(view ? null : usual)} />}
            {narrow && publish}
            <More post={post} here={here} narrow={narrow} over={over} speaks={writes && (!note || Boolean(post.keptAs))} first={[
              { id: 'panel', label: narrow ? t('Properties') : t('Side panel'), icon: 'panel', tile: true, keys: KEYS.properties, run: openSide },
              ...(writes && !view ? [{ id: 'preview', label: t('Preview'), icon: 'eye', tile: true, keys: KEYS.preview, run: () => setView(usual) }] satisfies MenuItem[] : []),
              ...(narrow && threads.length > 0 ? [{ id: 'comments', label: t('Comments@margin'), count: threads.length, icon: 'comment', tile: true, run: () => { if (!docked) goTo(threads[0]!.first.id); } }] satisfies MenuItem[] : []),
              // Beside the text they are in sight, and else those are that have no words there.
              ...(notes === 'over' && threads.length > 0 ? [{ id: 'comments', label: t('Comments@margin'), hint: String(threads.length), icon: 'comment', run: showNotes }] satisfies MenuItem[] : []),
              // Elsewhere it shows over the title once somebody points there.
              ...(narrow && bare ? [{ id: 'cover', label: t('Add cover'), icon: 'image', run: () => setPicking(true) }] satisfies MenuItem[] : []),
            ]} />
            {over('panel') && <Button icon="panel" label={sideShown ? t('Hide side panel') : t('Show side panel')} aria-pressed={sideShown} shortcut={KEYS.properties} onClick={openSide} />}
            {over('share') && !post.keptAs && <Share post={post} />}
            {!narrow && publish}
          </>
        )}
      >
        {!narrow && (
          <>
            {(note || (post.under && isByHand(room))) && <Path post={post} />}
            {(!note || post.keptAs) && <Languages post={post} lang={lang} reading={reading} writes={writes} narrow={false} />}
            {writes && <KeptAt post={post.id} onHistory={() => setHistory(true)} />}
            <Named name={titleOf(post, lang)} shown={scrolled} />
            <Around post={post} narrow={false} />
          </>
        )}
      </Head>
      {writes && narrow && <Changes {...changes} />}
      {view && !narrow && <Views post={post} view={view} wide={wide} note={note} onView={(next) => { if (next && !note) setLast(next); setView(next); }} onOpen={() => openPreview(post, lang)} onTake={() => void takePdf(post, lang)} />}
      <div className="desk" ref={setDesk} data-side={narrow ? undefined : split ? 'none' : side} data-notes={inSource ? undefined : notes} data-beside={(besideOpen && !split) || undefined} data-view={view === 'paper' ? (split ? 'beside' : 'page') : view ?? undefined}>
        {besideOpen && !split && <Original post={post} />}
        <div ref={setScroller} className="scroll spread">
          <div className="page">{finding > 0 && writing && scroller && <FindBar key={body} asked={finding} editor={writing} scroller={scroller} onClose={() => setFinding(0)} />}<article className="column">
            <Cover post={post} fixed={!writes} onChange={() => setPicking(true)} onDown={() => title.current?.focus()} />
            {bare && !narrow && <Button icon="image" kind="quiet" className="cover-add" onClick={() => setPicking(true)}>{t('Add cover')}</Button>}
            <h1><Area
              ref={title}
              className="title"
              label={t('Title')}
              fixed={!writes}
              lang={lang}
              placeholder={main ? t('Title') : t('Title in {language}', { language: languageName(lang) })}
              value={inLang(post, 'title', lang)}
              onChange={(value) => sync.update('post', post.id, { [langField(post, 'title', lang)]: value })}
              onDown={toText}
              onMore={takeWhole}
            /></h1>
            <p className="meta">
              <Byline post={post} fixed={!writes} />
              {(!note || post.keptAs) && narrow && <Languages post={post} lang={lang} reading={reading} writes={writes} narrow />}
              {speaksFor.length > 0 && <span><Icon name="bot" />{t('Agents read this before writing in {name}', { name: listed(speaksFor.map(spaceName)) })}</span>}
              {post.madeBy && !isMe(world, post.madeBy) && <span>{t('Drafted by {name}', { name: nameOf(world, post.madeBy) })}</span>}
              {begins && <Follows post={post} bare={narrow} onBegun={() => { title.current?.focus(); title.current?.select(); }} />}
              {post.keptAs && <span>{post.keptAs === 'template' ? t('{n}, {date} and {author} are filled in when used') : t('{date} and {author} are filled in when used')}</span>}
            </p>
            <Facts post={post} fixed={!writes} onDown={toText} />
            {translating.comes && <Comes />}
            {(!text || (opens && !whole && !first)) && <Coming />}
            {text && !opens && <p className="blank">{t('This page is outdated. Go online and reload')}</p>}
            {text && opens && first && <First doc={text.doc} lang={lang} space={post.space} numbered={Boolean(post.numbering)} said={threads.flatMap(({ first: { quote } }) => quote || [])} onShort={() => setComes(false)} />}
            {text && opens && whole && !first && (
              <Writing
                key={bodyId(post, lang)}
                body={bodyId(post, lang)}
                doc={text.doc}
                lang={lang}
                numbering={post.numbering}
                space={post.space}
                editable={writes}
                scroller={scroller}
                before={looking?.before}
                edit={looking?.edit}
                stacked={stacked}
                stays={looking?.stays}
                hint={speaksFor.length ? t('Tone, how tags are used, what to avoid') : translating.hint}
                starts={translating.starts}
                goesOn={goesOn}
                onEditor={(next) => { editing.current = next && bodyId(post, lang); setEditor(next); }}
                source={inSource}
                onSource={setSource}
                onSave={() => say(sync.safety === 'saved' || sync.safety === 'saving' ? t('Saved as you type') : toldOf(sync.safety), { action: { label: t('Version history'), run: () => setHistory(true) } })}
                onTop={() => {
                  title.current?.focus();
                  title.current?.setSelectionRange(title.current.value.length, title.current.value.length);
                }}
                onCredit={() => { if (!note) openField('credits'); }}
                carets={carets}
                remarks={{ shown, active: draft ? DRAFT : active, onPick: look, onRemark: speaks ? begin : undefined, onTaken: retake }}
              />
            )}
          </article></div>
          {notes && !inSource && <Margin {...margin} over={notes === 'over'} alone={Boolean(text) && !opens} />}
        </div>
        {view && (view === 'paper' ? <Paper post={post} lang={lang} beside={split} /> : <Preview post={post} lang={lang} view={view} />)}
        {!narrow && (panelOpen || speechOpen) && !view && <Edge side="right" width={aside} limits={ASIDE} onWidth={setAside} onAway={openSide} />}
        {!narrow && <div className="strip" inert={!sideShown}><Segments label={t('Side panel')} value={column} options={sides} onChange={showSide} /></div>}
        {!narrow && <aside className="panel" aria-label={column === 'speech' ? t('Speech') : t('Properties')} inert={!panelOpen && !speechOpen}>
          {column === 'panel' ? panelNode : speechOpen && !view && <SpeechPanel key={body} post={post} lang={lang} editor={editor} />}
          {!view && count && (panelOpen || speechOpen) && <Length key={writing?.instanceId} editor={writing} lang={lang} total={length} />}
        </aside>}
        {!narrow && !view && count && !panelOpen && !speechOpen && <Length key={writing?.instanceId} editor={writing} lang={lang} total={length} />}
      </div>
      {history && <History post={post} lang={lang} onClose={() => setHistory(false)} />}
      {picking && <CoverPicker post={post} onClose={() => setPicking(false)} />}
      {writes && !narrow && <Changes {...changes} />}
      {docked && <Dock {...margin} onClose={undock} />}
      {narrow && sheet && (
        <Sheet of={sheet} label={sheet === 'speech' ? t('Speech') : t('Properties')} top={sides.length > 1 && <Segments label={t('Side panel')} value={sheet} options={sides} onChange={showSide} />} note={sheet === 'panel' ? length : null} onClose={() => setSheet(null)}>
          {sheet === 'speech' ? <SpeechPanel key={body} post={post} lang={lang} editor={editor} /> : panelNode}
        </Sheet>
      )}
    </>
  );
}

function Length({ editor, lang, total }: { editor: Editor | null; lang: string; total: string | null }) {
  const selected = useEditorState({
    editor,
    selector: ({ editor: current }) => {
      if (!current?.isFocused || current.state.selection.empty) return null;
      const { doc, selection } = current.state;
      return wordsIn(doc.copy(selection.content().content));
    },
  });
  const label = selected === null ? total : lengthOf(selected, lang);
  return label && <p className="length">{label}</p>;
}

/** Whether it is at least so wide. */
function useFits(element: HTMLElement | null, least: number): boolean {
  const [fits, setFits] = React.useState(false);
  React.useLayoutEffect(() => {
    if (!element) return;
    const read = () => setFits(element.clientWidth >= least);
    read();
    const watch = new ResizeObserver(read);
    watch.observe(element);
    return () => watch.disconnect();
  }, [element, least]);
  return fits;
}

/** On a phone the panel comes up from below. */
function Sheet({ of, label, top, note, onClose, children }: { of: string; label: string; /** In place of its name, what else there is. */ top: React.ReactNode; /** Small behind it. */ note: string | null; onClose: () => void; children: React.ReactNode }) {
  const under = React.useRef<HTMLDivElement>(null);
  useSheet(under, onClose);
  React.useLayoutEffect(() => { const element = under.current!; return () => fadeOut(element); }, []);
  return (<>
    <Shade />
    <div ref={under} className="hang-way under" onPointerDown={(event) => { if (event.target === event.currentTarget) { swallowTap(); onClose(); } }}>
      <aside className="panel" data-of={of} aria-label={label}>
        <div className="under-top">{top || <h2>{label}</h2>}{note && <small>{note}</small>}<Button icon="close" label={t('Collapse')} onClick={onClose} /></div>
        {children}
      </aside>
    </div>
  </>);
}

/** What it begins as while nothing is written in it, and what it follows from then on. */
function Follows({ post, bare, onBegun }: { post: Post; /** Only its sign, where there is little room. */ bare: boolean; onBegun: () => void }) {
  const world = useWorld();
  useKeptPosts('template');
  const now = templateOf(world, post);
  return (
    <Pop label={t('Template')} button={(props) => <button type="button" aria-label={now ? undefined : t('Template')} {...props}><Icon name={now ? iconOf(now) : 'template'} />{now ? titleIn(now) : !bare && t('Template')}</button>}>
      {(close) => <Menu onDone={close} items={[...templateItems(world, post, now ? undefined : onBegun), { id: 'manage', label: t('Manage'), icon: 'gear', apart: true, run: () => go(to.templates()) }]} />}
    </Pop>
  );
}

/** What it lies under, up to its space. */
function Path({ post }: { post: Post }) {
  const posts = usePosts();
  const space = useSpaces().find(({ id }) => id === post.space);
  if (post.keptAs) return <nav className="path" aria-label={t('Where it is')}><Link to={to.templates()}>{t('Templates')}</Link></nav>;
  const over: Post[] = [];
  for (let up = posts.find(({ id }) => id === post.under); up && !over.includes(up); up = posts.find(({ id }) => id === up!.under)) over.unshift(up);
  if (!space) return null;
  return (
    <nav className="path" aria-label={t('Where it is')}>
      <Link to={to.shelf('all', space.id)}>{spaceName(space)}</Link>
      {over.map((up) => <React.Fragment key={up.id}><Icon name="right" small /><Link to={to.post(up.id)}>{titleOf(up)}</Link></React.Fragment>)}
    </nav>
  );
}

/** Whose it is, and how far along: the panel is not always open. */
function Byline({ post, fixed }: { post: Post; /** Only to be read here. */ fixed: boolean }) {
  const { sync } = useWorld();
  const settings = useSettings();
  const room = useRoom(post);
  const sign = useSign(post);
  const authors = room.kind === 'notes' ? [] : authorsOf(post, settings);
  const says = !post.live && tellsState(room) && (hasSteps(room) || sign !== 'writing');
  const whose = <Names of={authors} />;
  return (
    <>
      {authors.length > 0 && (fixed || (!post.authors.length && isLent(post.space))
        ? <span>{whose}</span>
        : <AuthorPick post={post} onChange={(ids) => sync.update('post', post.id, { authors: ids })}>{whose}</AuthorPick>)}
      {says && <StageWord post={post} fixed={fixed || Boolean(post.archivedAt)} className="meta-state" />}
    </>
  );
}

/** Said where it is seen. */
function Unlike({ post }: { post: Post }) {
  const space = useSpaces().find(({ id }) => id === post.space);
  return useUnlike(space) ? <Button icon="warn" label={t('Built-in look, not that of your site')} onClick={tellUnlike} /> : null;
}

/** How wide to look at it, and where. */
function Views({ post, view, wide, note, onView, onOpen, onTake }: { post: Post; view: View; wide: boolean; note: boolean; onView: (view: View | null) => void; onOpen: () => void; onTake: () => void }) {
  return (
    <div className="views">
      {!note && <div className="tabs" role="group" aria-label={t('Preview')}>
        <button type="button" aria-pressed={view === 'page'} onClick={() => onView('page')}><Icon name="screen" />{t('Desktop')}</button>
        <button type="button" aria-pressed={view === 'phone'} onClick={() => onView('phone')}><Icon name="phone" />{t('Phone')}</button>
        {wide && <button type="button" aria-pressed={view === 'beside'} onClick={() => onView('beside')}><Icon name="split" />{t('Side by side')}</button>}
        <button type="button" aria-pressed={view === 'paper'} onClick={() => onView('paper')}><Icon name="file" />PDF</button>
      </div>}
      {view === 'paper' && <Setup post={post} />}
      {!note && view !== 'paper' && <Unlike post={post} />}
      {view === 'paper' ? <Button icon="down-tray" label={t('Download')} onClick={onTake} /> : <Button icon="out" label={t('Open in new tab')} onClick={onOpen} />}
      <Button icon="close" label={t('Back to writing')} onClick={() => onView(null)} />
    </div>
  );
}

/** Who else is here: people, an agent at work. */
function Around({ post, narrow }: { post: Post; narrow: boolean }) {
  const agent = usePresence(post.id);
  const others = useOthers(post.id);
  if (narrow) {
    const names = [...others.map(({ name }) => name), ...(agent ? [agent] : [])];
    if (!names.length) return null;
    // Their faces, and how many more there are.
    const most = 2;
    return (
      <span className="around" role="status" aria-label={t('{by} is here', { by: listed(names) })}>
        {others.slice(0, most).map((one) => <span key={one.by} className="around-one" style={{ '--hue': one.hue } as React.CSSProperties}><ByMark by={one.by} size={14} /></span>)}
        {others.length > most ? <span>+{names.length - most}</span> : agent && <AgentMark name={agent} />}
      </span>
    );
  }
  const most = 4;
  return (
    <span className="around" role="status">
      {others.length > 0 && <span className="around-people">{others.slice(0, most).map((one) => <Here key={one.by} by={one.by} name={one.name} hue={one.hue} />)}{others.length > most && <span>+{others.length - most}</span>}</span>}
      {agent && <span className="around-agent"><AgentMark name={agent} />{t('{by} is here', { by: agent })}</span>}
    </span>
  );
}

/** Somebody else who has it open, in the colour of their caret. */
function Here({ by, name, hue }: { by: string; name: string; hue: number }) {
  return <span className="around-one" {...signOf(t('{by} is here', { by: name }))} style={{ '--hue': hue } as React.CSSProperties}><ByMark by={by} size={22} /></span>;
}

/** The title is there to press, publishing has a button of its own, and the rest is in the properties: the space too, unless its texts lie as somebody puts them. In a list all of it stays. */
const NEARER = new Set(['name', 'hide', 'show', 'publish', 'status', 'defer']);
/** What of a post's own menu belongs together there: the text, where it lies, and its end. */
const GOES_ON = new Set(['move']);
const ENDS = new Set(['down', 'archive', 'back', 'delete']);
const partOf = ({ id }: MenuItem) => (ENDS.has(id) ? 2 : GOES_ON.has(id) ? 1 : 0);

/** All else that can be done here, and first what the line above does not show: on a phone what it has no room for, elsewhere what somebody does not want there. */
function More({ post, here, narrow, over, first, speaks }: { post: Post; /** It may come in other languages. */ speaks: boolean; here: Parameters<typeof postMenu>[2]; narrow: boolean; over: (id: BarButton) => boolean; first: MenuItem[] }) {
  const world = useWorld();
  const shared = useShared(post);
  const [anchor, setAnchor] = React.useState<HTMLElement | null>(null);
  const [open, setOpen] = React.useState<'menu' | 'share' | 'language' | null>(null);
  const close = () => setOpen(null);
  const { item: language, pick } = useMoreLanguages(post, () => setOpen('language'));
  // What is in the line above needs no second place.
  const byHand = isByHand(useRoom(post));
  const own = postMenu(world, post, here).filter(({ id }) => !NEARER.has(id) && (id !== 'find' || !over('find')) && (id !== 'move' || byHand));
  // With a second language there is a button for them over the text.
  const adds = speaks && langsOf(post).length < 2 ? [language] : [];
  const rest = [...own.filter((item) => !partOf(item)), ...adds, ...own.filter(partOf)];
  const share: MenuItem[] = shared.may ? [{ id: 'share', label: shared.word, icon: 'people', tile: true, run: () => setOpen('share') }] : [];
  // To find something is among the rest already.
  const near = [...first, ...(narrow || !post.keptAs ? share : [])];
  const under = narrow ? near : [...near.filter(({ id }) => id === 'comments'), ...BAR.flatMap(([id]) => (over(id) ? [] : near.filter((item) => item.id === id)))];
  const goesOn = narrow && first.some(({ tile }) => !tile);
  const items: MenuItem[] = [...under, ...rest.map((item, index, all) => ({ ...item, apart: index ? partOf(item) !== partOf(all[index - 1]!) : under.length > 0 && !goesOn && under.at(-1)!.id !== 'share' }))];
  return (
    <>
      <Button ref={setAnchor} icon="more" label={t('More')} aria-haspopup="dialog" aria-expanded={open !== null} onClick={() => setOpen(open ? null : 'menu')} />
      {open === 'menu' && anchor && <Hang key="menu" anchor={anchor} label={t('More')} placement="bottom-end" onClose={close}><Menu items={items} onDone={close} /></Hang>}
      {open === 'share' && anchor && <Hang key="share" anchor={anchor} label={t('Share')} placement="bottom-end" className="lend" onClose={close}><Sharers post={post} onHelp={close} /></Hang>}
      {open === 'language' && anchor && <Hang key="language" anchor={anchor} label={t('Add translation')} placement="bottom-end" className="hang-picker" onClose={close}><PickLanguage without={langsOf(post)} onPick={(code) => { close(); pick(code); }} /></Hang>}
    </>
  );
}

/** The other language to read from, live beside the one being written. */
function Original({ post }: { post: Post }) {
  const text = useText(post.id);
  const [scroller, setScroller] = React.useState<HTMLDivElement | null>(null);
  return (
    <div ref={setScroller} className="scroll page original" aria-label={t('Original')} role="region" tabIndex={0}>
      <article className="column">
        <p className="title" lang={post.lang}>{titleOf(post)}</p>
        <p className="meta"><span>{ownName(post.lang)}</span></p>
        {!text && <Coming />}
        {text && <Writing key={post.id} body={post.id} doc={text.doc} lang={post.lang} numbering={post.numbering} space={post.space} editable={false} scroller={scroller} />}
      </article>
    </div>
  );
}

/** Where a text will be that others wrote and that is still on its way: it is not to be taken for an empty one. */
function Coming() {
  if (useStatus() === 'offline') return <p className="blank" data-late="">{t('Offline, not available')}</p>;
  return <div className="prose coming" role="status" aria-label={t('Downloading')}><p><i /><i /><i /><i /></p><p><i /><i /><i /></p></div>;
}
