import type { Editor } from '@tiptap/core';
import { Selection } from '@tiptap/pm/state';
import * as React from 'react';

import type { Issue } from '../shared/checks.ts';
import { authorsOf, bodyId, inLang, isByHand, isLent, langField, langsOf, tellsState, type Post } from '../shared/model.ts';
import type { Caret } from '../shared/protocol.ts';
import { listed, t } from '../shared/words.ts';
import { openAt, postMenu, takePublishing, takeThread, takeTitling } from './actions.ts';
import { Changes, type Looking } from './Changes.tsx';
import { takeBegun, useSpeaksFor } from './conventions.tsx';
import { Cover, CoverPicker } from './Cover.tsx';
import { placesOf } from './editor/remarks.ts';
import { Writing } from './editor/Writing.tsx';
import { Icon } from './icons.tsx';
import {
  isMe, languageName, nameOf, ownName, titleOf, useAllows, usePost, usePosts, usePresence, useReading, useRoom, useSettings, useStatus, useKnows, useOthers, useText, useWorld, type Reading,
} from './library.tsx';
import { AgentMark, ByMark } from './Marks.tsx';
import { Dock, DRAFT, Margin, useShown, useThreads, type Draft } from './Margin.tsx';
import { History } from './History.tsx';
import { AuthorPick, Panel } from './Panel.tsx';
import { FindBar } from './FindBar.tsx';
import { Head } from './Head.tsx';
import { KeptAt, toldOf } from './Kept.tsx';
import { Area, Face, lengthOf } from './parts.tsx';
import { usePrefs } from './prefs.ts';
import { openPreview, Preview, type View } from './Preview.tsx';
import { hueOf } from './others.ts';
import { Publish } from './Publish.tsx';
import { go, Link, to } from './route.ts';
import { Share, Sharers, useShared } from './Share.tsx';
import { SpeechPanel } from './SpeechPanel.tsx';
import { KEYS, usePageKeys } from './shortcuts.ts';
import { spaceName, useSpaces } from './spaces.tsx';
import { StageWord } from './stage.tsx';
import { callTab } from './tab.ts';
import { NoPost } from './Trash.tsx';
import type { Seeing } from './Waiting.tsx';
import { useKept } from './theme.ts';
import { Edge, useWidth } from './ui/Edge.tsx';
import { ago, Button, Menu, Hang, NARROW, Pop, say, useLatest, useMedia, useTip, type MenuItem } from './ui/ui.tsx';

export function PostPage({ id, lang, sideOpen }: { id: string; lang: string | null; sideOpen: boolean }) {
  const post = usePost(id);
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

const ASIDE = { start: 312, least: 264, most: 480 };

function Open({ post, lang, sideOpen }: { post: Post; lang: string; sideOpen: boolean }) {
  const world = useWorld();
  const { sync } = world;
  const { name } = useSettings();
  const { count } = usePrefs();
  const writes = useAllows('write', post);
  const speaks = useAllows('suggest', post);
  const publishes = useAllows('publish', post);
  const narrow = useMedia(NARROW);
  const wide = useMedia('(min-width: 1180px)');
  const reading = useReading(post);
  const text = useText(bodyId(post, lang));
  const opens = useKnows(text?.doc);
  // The page is for writing. Only who opens the properties themselves finds them open the next time.
  const [stays, setStays] = useKept('properties', false);
  const [side, setSide] = React.useState<'panel' | 'speech' | 'margin' | 'none'>(stays ? 'panel' : 'none');
  const [sheet, setSheet] = React.useState<'panel' | 'speech' | null>(null);
  /** What the column on the right holds, also while it goes. */
  const [column, setColumn] = React.useState<'panel' | 'speech'>('panel');
  const [beside, setBeside] = useKept('beside', false);
  const [scroller, setScroller] = React.useState<HTMLDivElement | null>(null);
  const [scrolled, setScrolled] = React.useState(false);
  const [editor, setEditor] = React.useState<Editor | null>(null);
  const [looking, setLooking] = React.useState<Looking | null>(null);
  const [called, setCalled] = React.useState(0);
  const [focusField, setFocusField] = React.useState<string | null>(null);
  const [publishing, setPublishing] = React.useState(() => takePublishing(post.id));
  const [history, setHistory] = React.useState(false);
  /** Counts how often it was asked for, so that asking again brings the caret back to it. */
  const [finding, setFinding] = React.useState(0);
  const [view, setView] = React.useState<View | null>(null);
  const [aside, setAside] = useWidth('aside', ASIDE);
  const [picking, setPicking] = React.useState(false);
  const title = React.useRef<HTMLTextAreaElement>(null);
  const main = lang === post.lang;
  // A note has no readers, so there is nothing to put out or to look at.
  const room = useRoom(post);
  const note = room.kind === 'notes';
  const speaksFor = useSpeaksFor(post);
  const panelOpen = narrow ? sheet === 'panel' : side === 'panel';
  const speechOpen = writes && (narrow ? sheet === 'speech' : side === 'speech');
  const marginOpen = !narrow && side === 'margin';
  const besideOpen = beside && !main && wide;

  React.useEffect(() => { callTab(titleOf(post, lang), name); }, [post, lang, name]);
  // A post just begun starts at its title.
  React.useEffect(() => {
    if (takeTitling(post.id)) { title.current?.focus({ preventScroll: true }); title.current?.select(); }
    else if (!inLang(post, 'title', lang)) title.current?.focus({ preventScroll: true });
  }, [post.id, lang]);
  // Unless it has one already.
  React.useEffect(() => { if (editor && takeBegun(post.id)) editor.commands.focus('end'); }, [editor, post.id]);

  React.useEffect(() => {
    if (!scroller) return;
    // Once the title has left at the top, whatever stands over it.
    const read = () => setScrolled((title.current?.getBoundingClientRect().bottom ?? 0) < scroller.getBoundingClientRect().top + 4);
    scroller.addEventListener('scroll', read, { passive: true });
    return () => scroller.removeEventListener('scroll', read);
  }, [scroller]);

  const openField = (field: string) => {
    if (field === 'title') {
      title.current?.focus();
      return;
    }
    if (narrow) setSheet('panel');
    else { setSide('panel'); setColumn('panel'); }
    setFocusField(field);
  };
  const showIssue = (issue: Issue) => {
    setPublishing(false);
    if (issue.lang !== lang) go(to.text(post, issue.lang));
    // After the other language, or the panel, is there.
    window.setTimeout(() => {
      if (issue.field) openField(issue.field);
      else if (issue.at && editor && issue.lang === lang) {
        const dom = editor.view.nodeDOM(issue.at.from) ?? editor.view.domAtPos(issue.at.from).node;
        const block = dom instanceof HTMLElement ? dom : dom.parentElement;
        block?.scrollIntoView({ block: 'center' });
        block?.classList.add('ed-found');
        window.setTimeout(() => block?.classList.remove('ed-found'), 1400);
      } else editor?.commands.focus('end');
    }, 60);
  };

  const here = { lang, onPublish: () => setPublishing(true), onHistory: () => setHistory(true), onName: () => { title.current?.focus(); title.current?.select(); }, onFind: view === null || view === 'beside' ? () => setFinding((n) => n + 1) : undefined };
  const openPanel = () => {
    if (narrow) { setSheet(panelOpen ? null : 'panel'); return; }
    setSide(panelOpen ? 'none' : 'panel');
    setColumn('panel');
    setStays(!panelOpen);
  };
  const openSpeech = () => {
    if (narrow) { setSheet(speechOpen ? null : 'speech'); return; }
    if (view) setView(null);
    setSide(speechOpen ? 'none' : 'speech');
    setColumn('speech');
  };
  usePageKeys(() => [
    ...postMenu(world, post, here),
    ...(note || !publishes ? [] : [
      { id: 'publish', label: t('Publish'), keys: KEYS.publish, run: here.onPublish },
    ]),
    ...(note || !writes ? [] : [
      { id: 'preview', label: t('Preview'), keys: KEYS.preview, run: () => setView(view ? null : 'page') },
    ]),
    { id: 'panel', label: t('Properties'), keys: KEYS.properties, run: openPanel },
    ...(writes ? [{ id: 'speech', label: t('Speech'), run: openSpeech }] : []),
    { id: 'write', label: t('Writing'), keys: KEYS.write, run: () => editor?.view.focus() },
    { id: 'leave', label: t('Back'), keys: KEYS.back, run: () => (view ? setView(null) : go(to.shelf('all', post.space))) },
  ]);

  // --- The margin ---

  const body = bodyId(post, lang);
  const { others } = world;
  React.useEffect(() => others?.open(body), [others, body]);
  const worldNow = useLatest(() => world);
  const carets = React.useMemo(() => (others ? {
    list: () => others.in(post.id).flatMap(({ line, by, body: at, caret, moves }) => (at === body && caret ? [{ line, caret, moves, name: nameOf(worldNow(), by), hue: hueOf(by, worldNow().library.people) }] : [])),
    subscribe: others.subscribe,
    move: (caret: Caret | undefined) => others.move(body, caret),
  } : undefined), [others, body, post.id, worldNow]);
  const threads = useThreads(body);
  const [active, setActive] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState<Draft | null>(null);
  const shown = useShown(threads, draft);
  React.useEffect(() => { setActive(null); setDraft(null); }, [body]);
  const look = useLatest((id: string | null) => {
    setActive(id);
    if (id && !narrow) setSide('margin');
  });
  const begin = useLatest((place: Draft) => {
    setActive(null);
    setDraft(place);
    if (!narrow) setSide('margin');
  });
  const retake = useLatest((ids: string[], taken: boolean) => { for (const id of ids) sync.update('remark', id, { closed: taken ? 'taken' : null }); });
  /** Chosen beside the text, so the text comes to it. */
  const goTo = (id: string | null) => {
    setActive(id);
    const at = id && editor && placesOf(editor.view).get(id);
    if (!at || !scroller) return;
    const frame = scroller.getBoundingClientRect();
    const { top } = editor.view.coordsAtPos(at.from);
    if (top < frame.top + 48 || top > frame.top + frame.height * (narrow ? 0.45 : 0.85)) scroller.scrollBy({ top: top - frame.top - frame.height * (narrow ? 0.2 : 0.3), behavior: 'smooth' });
  };
  // Somebody came here for one of them. It is there once the text is.
  const [wanted, setWanted] = React.useState<string | null>(null);
  React.useEffect(() => { const remark = takeThread(post.id); if (remark) setWanted(remark); }, [post.id, body]);
  const come = useLatest((remark: string) => { setWanted(null); if (!narrow) setSide('margin'); goTo(remark); });
  React.useEffect(() => { if (wanted && editor && threads.some(({ first }) => first.id === wanted)) come(wanted); }, [wanted, editor, threads, come]);
  const seeing: Seeing = { publish: () => setPublishing(true), answer: (remark, at) => (at === body ? goTo(remark) : openAt(post, at, remark)), look: () => setCalled((n) => n + 1) };
  const margin = { post, body, editor, threads, active, onActive: goTo, draft, onDraft: setDraft };
  const docked = narrow && (draft !== null || active !== null);
  const undock = () => { setActive(null); setDraft(null); };
  const openMargin = () => {
    if (!narrow) setSide(marginOpen ? 'none' : 'margin');
    else if (docked) undock();
    else goTo(threads[0]!.first.id);
  };

  const info = reading.texts[lang];
  const panelNode = <fieldset className="panel-all" disabled={!writes}><Panel post={post} lang={lang} reading={reading} open={panelOpen} focus={focusField} onFocused={() => setFocusField(null)} /></fieldset>;
  return (
    <>
      <Head sideOpen={sideOpen}>
        {(note || (post.under && isByHand(room))) && <Path post={post} />}
        {!note && <Languages post={post} lang={lang} reading={reading} narrow={narrow} />}
        {writes && <KeptAt onHistory={() => setHistory(true)} />}
        <span className="head-now" data-shown={scrolled || undefined} aria-hidden={!scrolled}>{titleOf(post, lang)}</span>
        <Around post={post} narrow={narrow} />
        {!main && wide && <Button icon="split" label={beside ? t('Hide original') : t('Show original')} aria-pressed={beside} onClick={() => setBeside(!beside)} />}
        {/* On a phone the line has room for what is needed while writing. The rest is under More, and the way back from it here. */}
        {!note && writes && (!narrow || view) && <Button icon="eye" label={view ? t('Back to writing') : t('Preview')} shortcut={KEYS.preview} aria-pressed={view !== null} onClick={() => setView(view ? null : 'page')} />}
        {!narrow && <Share post={post} />}
        {!note && publishes && <Publish post={post} reading={reading} open={publishing} seeing={seeing} onOpen={setPublishing} onIssue={showIssue} />}
        <More post={post} here={here} narrow={narrow} first={[
          { id: 'panel', label: t('Properties'), icon: 'panel', keys: KEYS.properties, run: openPanel },
          ...(!note && writes && !view ? [{ id: 'preview', label: t('Preview'), icon: 'eye', keys: KEYS.preview, run: () => setView('page') }] satisfies MenuItem[] : []),
          ...(writes ? [{ id: 'speech', label: t('Speech'), icon: 'wave', run: openSpeech }] satisfies MenuItem[] : []),
        ]} />
        {(!narrow || threads.length > 0) && (
          <Button icon="comment" label={t('Comments@margin')} aria-pressed={marginOpen || docked} onClick={openMargin}>{threads.length || undefined}</Button>
        )}
        {writes && !narrow && <Button icon="wave" label={t('Speech')} aria-pressed={speechOpen} onClick={openSpeech} />}
        {!narrow && <Button icon="panel" label={panelOpen ? t('Hide properties') : t('Show properties')} aria-pressed={panelOpen} shortcut={KEYS.properties} onClick={openPanel} />}
      </Head>
      {view && !narrow && <Views view={view} wide={wide} onView={setView} onOpen={() => openPreview(post, lang)} />}
      <div className="desk" data-side={narrow ? undefined : view === 'beside' ? 'none' : side} data-beside={(besideOpen && view !== 'beside') || undefined} data-view={view ?? undefined}>
        {besideOpen && view !== 'beside' && <Original post={post} />}
        <div ref={setScroller} className="scroll spread">
          <div className="page">{finding > 0 && editor && scroller && <FindBar key={body} asked={finding} editor={editor} scroller={scroller} onClose={() => setFinding(0)} />}<article className="column">
            <Cover post={post} fixed={!writes} onChange={() => setPicking(true)} onDown={() => title.current?.focus()} />
            <h1><Area
              ref={title}
              className="title"
              label={t('Title')}
              fixed={!writes}
              lang={lang}
              placeholder={main ? t('Title') : t('Title in {language}', { language: languageName(lang) })}
              value={inLang(post, 'title', lang)}
              onChange={(value) => sync.update('post', post.id, { [langField(post, 'title', lang)]: value })}
              onDown={() => {
                if (!editor) return;
                // At once: Tiptap's own focus waits a frame, and a fast typist does not.
                editor.view.dispatch(editor.state.tr.setSelection(Selection.atStart(editor.state.doc)).scrollIntoView());
                editor.view.focus();
              }}
            /></h1>
            <p className="meta">
              {!note && <Byline post={post} fixed={!writes || (!post.authors.length && isLent(post.space))} />}
              {!post.live && tellsState(room) && <StageWord post={post} fixed={!writes || Boolean(post.archivedAt)} className="meta-state" />}
              {count && <span>{lengthOf(info?.words ?? 0, lang)}</span>}
              {speaksFor.length > 0 && <span className="meta-for"><Icon name="bot" size={14} />{t('Agents read this before writing in {name}', { name: listed(speaksFor.map(spaceName)) })}</span>}
              <Saved post={post} onHistory={() => setHistory(true)} />
              {post.madeBy && !isMe(world, post.madeBy) && <span>{t('Drafted by {name}', { name: nameOf(world, post.madeBy) })}</span>}
              {!note && writes && !post.shareImage && <button type="button" onClick={() => setPicking(true)}><Icon name="image" size={14} />{t('Add cover')}</button>}
            </p>
            {text && writes && !main && info?.empty && <Translate post={post} lang={lang} editor={editor} />}
            {text && !opens && <p className="blank">{t('This text needs a newer version of the page')}</p>}
            {text && opens && (
              <Writing
                key={bodyId(post, lang)}
                body={bodyId(post, lang)}
                doc={text.doc}
                lang={lang}
                space={post.space}
                editable={writes}
                scroller={scroller}
                before={looking?.before}
                edit={looking?.edit}
                hint={speaksFor.length ? t('Tone, how tags are used, what to avoid') : undefined}
                onEditor={setEditor}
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
          {!narrow && <Margin {...margin} shown={marginOpen} />}
        </div>
        {view && <Preview post={post} lang={lang} view={view} />}
        {!narrow && (panelOpen || speechOpen || marginOpen) && !view && <Edge side="right" width={aside} limits={ASIDE} onWidth={setAside} onAway={() => (panelOpen ? openPanel() : setSide('none'))} />}
        {!narrow && <aside className="panel" aria-label={column === 'speech' ? t('Speech') : t('Properties')} inert={!panelOpen && !speechOpen}>{column === 'panel' ? panelNode : speechOpen && !view && <SpeechPanel key={body} post={post} lang={lang} editor={editor} />}</aside>}
      </div>
      {history && <History post={post} lang={lang} onClose={() => setHistory(false)} />}
      {picking && <CoverPicker post={post} onClose={() => setPicking(false)} />}
      {writes && <Changes post={post} lang={lang} editor={editor} called={called} onLook={setLooking} seeing={seeing} />}
      {docked && <Dock {...margin} onClose={undock} />}
      {narrow && sheet && (
        <div className="under" onPointerDown={(event) => { if (event.target === event.currentTarget) setSheet(null); }}>
          <aside className="panel" data-of={sheet} aria-label={sheet === 'speech' ? t('Speech') : t('Properties')}>
            <div className="under-top"><h2>{sheet === 'speech' ? t('Speech') : t('Properties')}</h2><Button icon="close" label={t('Collapse')} onClick={() => setSheet(null)} /></div>
            {sheet === 'speech' ? <SpeechPanel key={body} post={post} lang={lang} editor={editor} /> : panelNode}
          </aside>
        </div>
      )}
    </>
  );
}

/** What it lies under, up to its space. */
function Path({ post }: { post: Post }) {
  const posts = usePosts();
  const space = useSpaces().find(({ id }) => id === post.space);
  const over: Post[] = [];
  for (let up = posts.find(({ id }) => id === post.under); up && !over.includes(up); up = posts.find(({ id }) => id === up!.under)) over.unshift(up);
  if (!space) return null;
  return (
    <nav className="path" aria-label={t('Where it is')}>
      <Link to={to.shelf('all', space.id)}>{spaceName(space)}</Link>
      {over.map((up) => <React.Fragment key={up.id}><Icon name="right" size={12} /><Link to={to.post(up.id)}>{titleOf(up)}</Link></React.Fragment>)}
    </nav>
  );
}

/** Whose name the readers see over it, changed by a press. */
function Byline({ post, fixed }: { post: Post; /** Only to be read here. */ fixed: boolean }) {
  const { sync } = useWorld();
  const settings = useSettings();
  const authors = authorsOf(post, settings);
  const names = authors.map((author) => <span key={author.id}><Face of={author} size={18} />{author.name || t('Untitled')}</span>);
  if (fixed) return names.length ? <span className="meta-by">{names}</span> : null;
  if (!authors.length) return <button type="button" onClick={() => go(to.settings('site'))}><Icon name="user" size={14} />{t('Add author')}</button>;
  return (
    <AuthorPick post={post} onChange={(ids) => sync.update('post', post.id, { authors: ids })} className="meta-by">
      {names}
    </AuthorPick>
  );
}

/** When it was last touched. Behind it is every version there was. */
function Saved({ post, onHistory }: { post: Post; onHistory: () => void }) {
  const [, again] = React.useReducer((count: number) => count + 1, 0);
  React.useEffect(() => { const timer = window.setInterval(again, 30_000); return () => window.clearInterval(timer); }, []);
  const { props, tip } = useTip(t('Version history'), KEYS.history);
  return <><button type="button" onClick={onHistory} {...props}>{t('Edited {when}', { when: ago(post.updatedAt) })}</button>{tip}</>;
}

/** How wide to look at it, and where. */
function Views({ view, wide, onView, onOpen }: { view: View; wide: boolean; onView: (view: View | null) => void; onOpen: () => void }) {
  return (
    <div className="views">
      <div className="tabs" role="group" aria-label={t('Preview')}>
        <button type="button" aria-pressed={view === 'page'} onClick={() => onView('page')}><Icon name="screen" />{t('Desktop')}</button>
        <button type="button" aria-pressed={view === 'phone'} onClick={() => onView('phone')}><Icon name="phone" />{t('Phone')}</button>
        {wide && <button type="button" aria-pressed={view === 'beside'} onClick={() => onView('beside')}><Icon name="split" />{t('Side by side')}</button>}
      </div>
      <Button icon="out" label={t('Open in new tab')} onClick={onOpen} />
      <Button icon="close" label={t('Back to writing')} onClick={() => onView(null)} />
    </div>
  );
}

/** Who else is here: people, an agent at work. */
function Around({ post, narrow }: { post: Post; narrow: boolean }) {
  const agent = usePresence(post.id);
  const others = useOthers(post.id);
  const most = narrow ? 1 : 4;
  return (
    <span className="around" role="status">
      {others.length > 0 && <span className="around-people">{others.slice(0, most).map((one) => <Here key={one.by} by={one.by} name={one.name} hue={one.hue} />)}{others.length > most && <span>+{others.length - most}</span>}</span>}
      {agent && <span className="around-agent"><AgentMark name={agent} />{t('{by} is here', { by: agent })}</span>}
    </span>
  );
}

/** Somebody else who has it open, in the colour of their caret. */
function Here({ by, name, hue }: { by: string; name: string; hue: number }) {
  const { props, tip } = useTip(t('{by} is here', { by: name }));
  return <><span className="around-one" role="img" aria-label={t('{by} is here', { by: name })} style={{ '--hue': hue } as React.CSSProperties} {...props}><ByMark by={by} size={22} /></span>{tip}</>;
}

function Languages({ post, lang, reading, narrow }: { post: Post; lang: string; reading: Reading; narrow: boolean }) {
  const all = langsOf(post);
  if (all.length < 2) return null;
  if (narrow) {
    return (
      <Pop label={t('Language')} button={(props) => <Button className="head-lang" aria-label={`${t('Language')} ${ownName(lang)}`} {...props}><span lang={lang}>{ownName(lang)}</span><Icon name="down" size={12} /></Button>}>
        {(close) => <Menu onDone={close} items={all.map((code) => ({ id: code, label: ownName(code), checked: code === lang, run: () => go(to.text(post, code)) }))} />}
      </Pop>
    );
  }
  return (
    <div className="tabs" role="group" aria-label={t('Language')}>
      {all.map((code) => (
        <button
          key={code}
          type="button"
          lang={code}
          aria-pressed={code === lang}
          data-blank={(code !== post.lang && (reading.texts[code]?.empty ?? true)) || undefined}
          onClick={() => go(to.text(post, code))}
        >
          {ownName(code)}
        </button>
      ))}
    </div>
  );
}

/** On a phone the title is there to press, and the rest is one step further, in the properties. */
const NEARER = new Set(['name', 'pin', 'hide', 'show']);

/** All else that can be done here. On a phone also what the line above has no room for. */
function More({ post, here, narrow, first }: { post: Post; here: Parameters<typeof postMenu>[2]; narrow: boolean; first: MenuItem[] }) {
  const world = useWorld();
  const shared = useShared(post);
  const [anchor, setAnchor] = React.useState<HTMLElement | null>(null);
  const [open, setOpen] = React.useState<'menu' | 'share' | null>(null);
  const close = () => setOpen(null);
  const rest = postMenu(world, post, here);
  const items: MenuItem[] = !narrow ? rest : [
    ...first,
    ...(shared.may ? [{ id: 'share', label: shared.word, icon: 'people', run: () => setOpen('share') }] satisfies MenuItem[] : []),
    ...rest.filter(({ id }) => !NEARER.has(id)).map((item, index) => (index ? item : { ...item, apart: true })),
  ];
  return (
    <>
      <Button ref={setAnchor} icon="more" label={t('More')} aria-haspopup="dialog" aria-expanded={open !== null} onClick={() => setOpen(open ? null : 'menu')} />
      {open === 'menu' && anchor && <Hang key="menu" anchor={anchor} label={t('More')} placement="bottom-end" onClose={close}><Menu items={items} onDone={close} /></Hang>}
      {open === 'share' && anchor && <Hang key="share" anchor={anchor} label={t('Share')} placement="bottom-end" className="lend" onClose={close}><Sharers post={post} onHelp={close} /></Hang>}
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
        {text && <Writing key={post.id} body={post.id} doc={text.doc} lang={post.lang} space={post.space} editable={false} scroller={scroller} />}
      </article>
    </div>
  );
}

function Translate({ post, lang, editor }: { post: Post; lang: string; editor: Editor | null }) {
  const { sync, read } = useWorld();
  const from = async () => {
    const held = sync.open(post.id);
    await held.ready;
    editor?.commands.setContent(read(held.doc).toJSON() as object, { emitUpdate: true });
    held.release();
    if (!inLang(post, 'title', lang)) sync.update('post', post.id, { [langField(post, 'title', lang)]: post.title });
    editor?.commands.focus('start');
  };
  return (
    <p className="translate">
      <button type="button" onClick={() => void from()}>{t('Copy from {language}', { language: languageName(post.lang) })}</button>
    </p>
  );
}
