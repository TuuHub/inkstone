import type { Editor } from '@tiptap/core';
import { Selection } from '@tiptap/pm/state';
import * as React from 'react';

import type { Issue } from '../shared/checks.ts';
import { authorsOf, bodyId, inLang, langField, langsOf, type Post } from '../shared/model.ts';
import type { Caret } from '../shared/protocol.ts';
import { listed, t } from '../shared/words.ts';
import { postMenu, takePublishing, takeTitling } from './actions.ts';
import { api } from './api.ts';
import { Cover, CoverPicker } from './Cover.tsx';
import { placesOf } from './editor/remarks.ts';
import { Writing } from './editor/Writing.tsx';
import { Icon } from './icons.tsx';
import {
  isMe, languageName, nameOf, ownName, titleOf, useAllows, useKind, usePost, usePosts, usePresence, useReading, useSettings, useStatus, useKnows, useOthers, useText, useTrouble, useWorld, type Reading,
} from './library.tsx';
import { AgentMark, ByMark } from './Marks.tsx';
import { Dock, DRAFT, Margin, useShown, useThreads, type Draft } from './Margin.tsx';
import { History } from './History.tsx';
import { AuthorPick, Panel } from './Panel.tsx';
import { Area, Face, Head, lengthOf } from './parts.tsx';
import { openPreview, Preview, type View } from './Preview.tsx';
import { hueOf } from './others.ts';
import { Publish } from './Publish.tsx';
import { go, Link, shelfPath } from './route.ts';
import { Share } from './Share.tsx';
import { KEYS, usePageKeys } from './shortcuts.ts';
import { spaceName, useSpaces } from './spaces.tsx';
import { useKept, useKeptOne } from './theme.ts';
import { Edge, useWidth } from './ui/Edge.tsx';
import { TROUBLE } from './trouble.ts';
import { ago, Button, Menu, NARROW, Pop, say, useLatest, useMedia, useTip } from './ui/ui.tsx';

export function PostPage({ id, lang, sideOpen }: { id: string; lang: string | null; sideOpen: boolean }) {
  const post = usePost(id);
  const status = useStatus();
  // A language can be taken off a post while its text is open.
  const gone = post && lang && !langsOf(post).includes(lang);
  React.useEffect(() => { if (gone) go(`/p/${id}`, 'replace'); }, [gone, id]);
  if (!post) {
    return (
      <>
        <Head sideOpen={sideOpen}>{null}</Head>
        {status !== 'starting' && <div className="blank"><p>{t('No such post')}</p><Button kind="plain" onClick={() => go('/')}>{t('All posts')}</Button></div>}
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
  const writes = useAllows('write');
  const speaks = useAllows('suggest');
  const publishes = useAllows('publish');
  const narrow = useMedia(NARROW);
  const wide = useMedia('(min-width: 1180px)');
  const reading = useReading(post);
  const text = useText(bodyId(post, lang));
  const opens = useKnows(text?.doc);
  const [side, setSide] = useKeptOne('side', ['panel', 'margin', 'none'], 'panel');
  const [sheet, setSheet] = React.useState(false);
  const [beside, setBeside] = useKept('beside', false);
  const [scroller, setScroller] = React.useState<HTMLDivElement | null>(null);
  const [scrolled, setScrolled] = React.useState(false);
  const [editor, setEditor] = React.useState<Editor | null>(null);
  const [before, setBefore] = React.useState<object | null>(null);
  const [focusField, setFocusField] = React.useState<string | null>(null);
  const [publishing, setPublishing] = React.useState(() => takePublishing(post.id));
  const [history, setHistory] = React.useState(false);
  const [view, setView] = React.useState<View | null>(null);
  const [aside, setAside] = useWidth('aside', ASIDE);
  const [picking, setPicking] = React.useState(false);
  const title = React.useRef<HTMLTextAreaElement>(null);
  const main = lang === post.lang;
  // A note has no readers, so there is nothing to put out or to look at.
  const note = useKind(post) === 'notes';
  const panelOpen = narrow ? sheet : side === 'panel';
  const marginOpen = !narrow && side === 'margin';
  const besideOpen = beside && !main && wide;

  React.useEffect(() => { document.title = `${titleOf(post, lang)} · ${name}`; }, [post, lang, name]);
  // A post just begun starts at its title.
  React.useEffect(() => {
    if (takeTitling(post.id)) { title.current?.focus({ preventScroll: true }); title.current?.select(); }
    else if (!inLang(post, 'title', lang)) title.current?.focus({ preventScroll: true });
  }, [post.id, lang]);
  React.useEffect(() => setBefore(null), [lang, post.unread?.at]);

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
    if (narrow) setSheet(true);
    else setSide('panel');
    setFocusField(field);
  };
  const showIssue = (issue: Issue) => {
    setPublishing(false);
    if (issue.lang !== lang) go(issue.lang === post.lang ? `/p/${post.id}` : `/p/${post.id}/${issue.lang}`);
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

  const here = { lang, onPublish: () => setPublishing(true), onHistory: () => setHistory(true), onName: () => { title.current?.focus(); title.current?.select(); } };
  const openPanel = () => (narrow ? setSheet(!sheet) : setSide(panelOpen ? 'none' : 'panel'));
  usePageKeys(() => [
    ...postMenu(world, post, here),
    ...(note || !publishes ? [] : [
      { id: 'publish', label: t('Publish'), keys: KEYS.publish, run: here.onPublish },
    ]),
    ...(note || !writes ? [] : [
      { id: 'preview', label: t('Preview'), keys: KEYS.preview, run: () => setView(view ? null : 'page') },
    ]),
    { id: 'panel', label: t('Properties'), keys: KEYS.properties, run: openPanel },
    { id: 'write', label: t('Writing'), keys: KEYS.write, run: () => editor?.view.focus() },
    { id: 'leave', label: t('Back'), keys: KEYS.back, run: () => (view ? setView(null) : go(shelfPath('all', post.space))) },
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
  const margin = { post, body, editor, threads, active, onActive: goTo, draft, onDraft: setDraft };
  const docked = narrow && (draft !== null || active !== null);
  const undock = () => { setActive(null); setDraft(null); };
  const openMargin = () => {
    if (!narrow) setSide(marginOpen ? 'none' : 'margin');
    else if (docked) undock();
    else goTo(threads[0]!.first.id);
  };

  const info = reading.texts[lang];
  const panelNode = <fieldset className="panel-all" disabled={!writes}><Panel post={post} lang={lang} reading={reading} focus={focusField} onFocused={() => setFocusField(null)} /></fieldset>;
  return (
    <>
      <Head sideOpen={sideOpen}>
        {note ? <Path post={post} /> : <Languages post={post} lang={lang} reading={reading} />}
        <span className="head-now" data-shown={scrolled || undefined} aria-hidden={!scrolled}>{titleOf(post, lang)}</span>
        <Around post={post} sideOpen={sideOpen} />
        {!main && wide && <Button icon="split" label={beside ? t('Hide original') : t('Show original')} aria-pressed={beside} onClick={() => setBeside(!beside)} />}
        {!note && writes && <Button icon="eye" label={view ? t('Back to writing') : t('Preview')} shortcut={KEYS.preview} aria-pressed={view !== null} onClick={() => setView(view ? null : 'page')} />}
        {!note && publishes && <Publish post={post} reading={reading} open={publishing} onOpen={setPublishing} onIssue={showIssue} />}
        {note && publishes && <Share post={post} />}
        <More post={post} here={here} />
        {(!narrow || threads.length > 0) && (
          <Button icon="comment" label={t('Comments@margin')} aria-pressed={marginOpen || docked} onClick={openMargin}>{threads.length || undefined}</Button>
        )}
        <Button icon="panel" label={panelOpen ? t('Hide properties') : t('Show properties')} aria-pressed={panelOpen} shortcut={KEYS.properties} onClick={openPanel} />
      </Head>
      {view && !narrow && <Views view={view} wide={wide} onView={setView} onOpen={() => openPreview(post, lang)} />}
      <div className="desk" data-side={narrow ? undefined : view === 'beside' ? 'none' : side} data-beside={(besideOpen && view !== 'beside') || undefined} data-view={view ?? undefined}>
        {besideOpen && view !== 'beside' && <Original post={post} />}
        <div ref={setScroller} className="scroll spread">
          <div className="page"><article className="column">
            <Cover post={post} fixed={!writes} onChange={() => setPicking(true)} onDown={() => title.current?.focus()} />
            <Area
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
            />
            <p className="meta">
              {!note && <Byline post={post} fixed={!writes} />}
              <span>{lengthOf(info?.words ?? 0, lang)}</span>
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
                before={before}
                onEditor={setEditor}
                onSave={() => say(t('Saved as you type'), { action: { label: t('Version history'), run: () => setHistory(true) } })}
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
        {!narrow && (panelOpen || marginOpen) && !view && <Edge side="right" width={aside} limits={ASIDE} onWidth={setAside} onAway={() => setSide('none')} />}
        {!narrow && <aside className="panel" aria-label={t('Properties')} inert={!panelOpen}>{panelNode}</aside>}
      </div>
      {history && <History post={post} lang={lang} onClose={() => setHistory(false)} />}
      {picking && <CoverPicker post={post} onClose={() => setPicking(false)} />}
      {writes && <Agents post={post} lang={lang} looking={before !== null} onLook={setBefore} onPublish={() => setPublishing(true)} />}
      {docked && <Dock {...margin} onClose={undock} />}
      {narrow && sheet && (
        <div className="under" onPointerDown={(event) => { if (event.target === event.currentTarget) setSheet(false); }}>
          <aside className="panel" aria-label={t('Properties')}>
            <div className="under-top"><h2>{t('Properties')}</h2><Button icon="close" label={t('Collapse')} onClick={() => setSheet(false)} /></div>
            {panelNode}
          </aside>
        </div>
      )}
    </>
  );
}

/** What a note lies under, up to its space. */
function Path({ post }: { post: Post }) {
  const posts = usePosts();
  const space = useSpaces().find(({ id }) => id === post.space);
  const over: Post[] = [];
  for (let up = posts.find(({ id }) => id === post.under); up && !over.includes(up); up = posts.find(({ id }) => id === up!.under)) over.unshift(up);
  if (!space) return null;
  return (
    <nav className="path" aria-label={t('Where it is')}>
      <Link to={shelfPath('all', space.id)}>{spaceName(space)}</Link>
      {over.map((up) => <React.Fragment key={up.id}><Icon name="right" size={12} /><Link to={`/p/${up.id}`}>{titleOf(up)}</Link></React.Fragment>)}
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
  if (!authors.length) return <button type="button" onClick={() => go('/settings/authors')}><Icon name="user" size={14} />{t('Add author')}</button>;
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

/** What else is going on: an agent at work, a line that is down. */
function Around({ post, sideOpen }: { post: Post; sideOpen: boolean }) {
  const agent = usePresence(post.id);
  const others = useOthers(post.id);
  const status = useStatus();
  const trouble = useTrouble();
  return (
    <span className="around" role="status">
      {others.length > 0 && <span className="around-people">{others.slice(0, 4).map((one) => <Here key={one.by} by={one.by} name={one.name} hue={one.hue} />)}{others.length > 4 && <span>+{others.length - 4}</span>}</span>}
      {agent && <span className="around-agent"><AgentMark name={agent} />{t('{by} is here', { by: agent })}</span>}
      {trouble && !sideOpen ? <span>{TROUBLE[trouble]()}</span> : status === 'offline' && !sideOpen && <span>{t('Offline')}</span>}
    </span>
  );
}

/** Somebody else who has it open, in the colour of their caret. */
function Here({ by, name, hue }: { by: string; name: string; hue: number }) {
  const { props, tip } = useTip(t('{by} is here', { by: name }));
  return <><span className="around-one" role="img" aria-label={t('{by} is here', { by: name })} style={{ '--hue': hue } as React.CSSProperties} {...props}><ByMark by={by} size={22} /></span>{tip}</>;
}

function Languages({ post, lang, reading }: { post: Post; lang: string; reading: Reading }) {
  const all = langsOf(post);
  if (all.length < 2) return null;
  return (
    <div className="tabs" role="group" aria-label={t('Language')}>
      {all.map((code) => (
        <button
          key={code}
          type="button"
          lang={code}
          aria-pressed={code === lang}
          data-blank={(code !== post.lang && (reading.texts[code]?.empty ?? true)) || undefined}
          onClick={() => go(code === post.lang ? `/p/${post.id}` : `/p/${post.id}/${code}`)}
        >
          {ownName(code)}
        </button>
      ))}
    </div>
  );
}

function More({ post, here }: { post: Post; here: Parameters<typeof postMenu>[2] }) {
  const world = useWorld();
  return (
    <Pop label={t('More')} placement="bottom-end" button={(props) => <Button icon="more" label={t('More')} {...props} />}>
      {(close) => <Menu items={postMenu(world, post, here)} onDone={close} />}
    </Pop>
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

const FIELD_NAMES: Record<string, string> = {
  authors: t('Author'),
  title: t('Title'), excerpt: t('Excerpt'), seoTitle: t('Search title'), seoDescription: t('Search description'), slug: t('Address'), tags: t('Tags'), featured: t('Pin'), visibility: t('Visibility'),
  credits: t('AI credits'), space: t('Space'), under: t('Space'), order: t('Space'), shareImage: t('Cover'), shareImageAlt: t('Cover'), shareImageCaption: t('Cover'), shareImageBy: t('Cover'), canonical: t('Original address'), noindex: t('Indexing'), comments: t('Comments'), langs: t('Language'), publishedAt: t('Date'), archivedAt: t('Archive'), lang: t('Language'),
};

/** Waits at the foot of the page until the owner has looked at what an agent did. */
function Agents({ post, lang, looking, onLook, onPublish }: { post: Post; lang: string; looking: boolean; onLook: (before: object | null) => void; onPublish: () => void }) {
  const { unread, asked } = post;
  const [busy, setBusy] = React.useState(false);
  if (!unread && !asked) return null;
  const run = (work: Promise<unknown>, done?: string) => {
    setBusy(true);
    work.then(() => { if (done) say(done); }, () => say(t('That did not work, try again'), { bad: true })).finally(() => setBusy(false));
  };
  const body = bodyId(post, lang);
  const here = unread?.bodies.includes(body);
  const elsewhere = unread?.bodies.find((other) => other !== body);
  const parts = [...(unread?.bodies.length ? [t('Text')] : []), ...new Set((unread?.fields ?? []).map((field) => FIELD_NAMES[field.split(':')[0]!] ?? field))];
  return (
    <div className="agent-bar" role="region" aria-label={t('Agent changes')}>
      <AgentMark name={unread?.by[0] ?? asked!.by} />
      {unread ? (
        <>
          <p>{t('{by} changed {what}', { by: listed(unread.by), what: `${listed(parts.slice(0, 3))}${parts.length > 3 ? '…' : ''}` })}<span>{ago(unread.at)}</span></p>
          {here && (
            <Button disabled={busy} aria-pressed={looking} onClick={() => (looking ? onLook(null) : run(api.without(post.id, body).then(({ doc }) => onLook(doc))))}>
              {looking ? t('Collapse') : t('Show changes')}
            </Button>
          )}
          {!here && elsewhere && <Button onClick={() => go(elsewhere === post.id ? `/p/${post.id}` : `/p/${post.id}/${elsewhere.split(':')[1]}`)}>{t('View')}</Button>}
          <Button disabled={busy} onClick={() => run(api.takeBack(post.id), t('Reverted'))}>{t('Revert')}</Button>
          <Button kind="plain" disabled={busy} onClick={() => run(api.keep(post.id))}>{t('Keep')}</Button>
        </>
      ) : (
        <>
          <p>{t('{by} asks to publish', { by: asked!.by })}{asked!.note && <span>{asked!.note}</span>}</p>
          <Button disabled={busy} onClick={() => run(api.dismiss(post.id))}>{t('Dismiss')}</Button>
          <Button kind="plain" disabled={busy} onClick={onPublish}>{t('View')}</Button>
        </>
      )}
    </div>
  );
}
