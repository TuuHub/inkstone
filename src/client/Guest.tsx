// What somebody sees who was given a link to a note.

import type { Editor } from '@tiptap/core';
import * as React from 'react';

import { NEW_PREFS } from '#core/shared/prefs.ts';
import { wordsIn } from '#core/shared/text/markdown.ts';
import { t } from '#core/shared/words.ts';
import { api, Refused } from './api.ts';
import { placesOf } from './editor/remarks.ts';
import { Writing } from './editor/Writing.tsx';
import { GuestRoom, NOTE } from './guest.ts';
import { Icon } from '#ui/icons.tsx';
import { useWorld, WorldProvider, type World } from './library.tsx';
import { useLook, writeIn } from './look.ts';
import { Dock, DRAFT, Margin, useShown, useThreads, type Draft } from './Margin.tsx';
import { Logo } from './Marks.tsx';
import { lengthOf } from './parts.tsx';
import type { Post } from '#core/shared/model.ts';
import { callTab } from './tab.ts';
import { frameOf, scrollerOf } from './scroll.ts';
import { ago, Button, NARROW, useLatest, useMedia } from './ui/ui.tsx';

const addressOf = (key: string, page = '') => `/n/${key}${page && `/${page}`}`;
/** The page of a link that the address asks for. */
const asked = () => /^\/n\/[\w-]+\/([\w-]+)/u.exec(window.location.pathname)?.[1] ?? '';

export function GuestDoor({ of: key }: { of: string }) {
  const [page, setPage] = React.useState(asked);
  const [world, setWorld] = React.useState<World | 'gone' | 'code' | null>(null);
  const [tries, setTries] = React.useState(0);
  React.useEffect(() => {
    const back = () => setPage(asked());
    window.addEventListener('popstate', back);
    return () => window.removeEventListener('popstate', back);
  }, []);
  // The page before stays until the next one is here.
  React.useEffect(() => {
    let here = true;
    let room: GuestRoom | null = null;
    GuestRoom.enter(key, page).then(async (found) => {
      if (found && found !== 'code') { await writeIn(found.sync.settings.font); room = found.guest ?? null; }
      if (here) setWorld(found ?? 'gone'); else room?.leave();
    }, () => { if (here) setWorld('gone'); });
    return () => { here = false; room?.leave(); };
  }, [key, page, tries]);
  const turn = React.useCallback((to: string, hash = '') => {
    if (to !== asked() || hash) window.history.pushState(null, '', addressOf(key, to) + hash);
    setPage(to);
  }, [key]);
  if (!world) return null;
  if (world === 'gone') return <Gone />;
  if (world === 'code') return <CodeDoor of={key} onIn={() => setTries(tries + 1)} />;
  return <WorldProvider key={world.guest!.page} value={world}><Note onTurn={turn} /></WorldProvider>;
}

type Turn = (page: string, hash?: string) => void;
type Pages = GuestRoom['pages'];
const nameOf = ({ title }: Pages[number]) => title.trim() || t('Untitled');

/** A link that turns the page. A new tab is still a new tab. */
function PageLink({ page, first, onTurn, ...rest }: { page: Pages[number]; first: string; onTurn: Turn } & React.AnchorHTMLAttributes<HTMLAnchorElement>) {
  const key = useWorld().guest!.key;
  const to = page.id === first ? '' : page.id;
  return (
    <a
      {...rest}
      href={addressOf(key, to)}
      lang={page.lang}
      onClick={(event) => { if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; event.preventDefault(); onTurn(to); }}
    />
  );
}

/** Everything the link leads to, one under the other. */
function PageList({ pages, now, under = '', depth = 0, onTurn }: { pages: Pages; now: string; under?: string; depth?: number; onTurn: Turn }) {
  const here = pages.filter((page) => page.under === under);
  if (!here.length) return null;
  return (
    <ul>
      {here.map((page) => (
        <li key={page.id}>
          <PageLink page={page} first={pages[0]!.id} onTurn={onTurn} className="side-row" style={{ '--depth': depth } as React.CSSProperties} aria-current={page.id === now ? 'page' : undefined}><span className="row-label">{nameOf(page)}</span></PageLink>
          <PageList pages={pages} now={now} under={page.id} depth={depth + 1} onTurn={onTurn} />
        </li>
      ))}
    </ul>
  );
}

/** The pages before and after. */
function Near({ pages, now, onTurn }: { pages: Pages; now: string; onTurn: Turn }) {
  const at = pages.findIndex(({ id }) => id === now);
  const [before, after] = [pages[at - 1], pages[at + 1]];
  return (
    <nav className="doc-near" aria-label={t('Next, previous')}>
      {before && <PageLink page={before} first={pages[0]!.id} onTurn={onTurn} data-side="left"><Icon name="left" />{nameOf(before)}</PageLink>}
      {after && <PageLink page={after} first={pages[0]!.id} onTurn={onTurn} data-side="right">{nameOf(after)}<Icon name="right" /></PageLink>}
    </nav>
  );
}

/** Before a link that asks for a code. */
function CodeDoor({ of: key, onIn }: { of: string; onIn: () => void }) {
  const [code, setCode] = React.useState('');
  const [wrong, setWrong] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (busy || !code.trim()) return;
    setBusy(true);
    api.openNote(key, code).then(onIn, (error: unknown) => {
      const said = error instanceof Refused ? error.data.error : null;
      setWrong(said === 'code' ? t('Wrong access code') : said === 'pace' ? t('Too fast, wait a minute') : t('That did not work, try again'));
    }).finally(() => setBusy(false));
  };
  return (
    <main className="login">
      <h1>{t('Enter the access code')}</h1>
      <form className="login-code" onSubmit={submit} noValidate>
        <input className="field" value={code} aria-label={t('Access code')} aria-invalid={wrong ? true : undefined} aria-describedby="code-wrong" maxLength={24} autoFocus autoComplete="off" autoCapitalize="off" autoCorrect="off" spellCheck={false} onChange={(event) => { setWrong(''); setCode(event.target.value); }} />
        <Button kind="main" type="submit" aria-disabled={busy || undefined}>{t('Open')}</Button>
      </form>
      <p role="alert" id="code-wrong">{wrong}</p>
    </main>
  );
}

const Gone = () => <main className="login"><h1>{t('This link no longer works')}</h1></main>;

function Note({ onTurn }: { onTurn: Turn }) {
  const world = useWorld();
  const room = world.guest!;
  const note = React.useSyncExternalStore(room.subscribe, () => room.note);
  const settings = React.useSyncExternalStore(room.subscribe, () => room.settings);
  const pages = React.useSyncExternalStore(room.subscribe, () => room.pages);
  const gone = React.useSyncExternalStore(room.subscribe, () => room.gone);
  const speaks = React.useSyncExternalStore(room.subscribe, () => room.open);
  // As whoever wrote it has it here, also for them.
  useLook(settings, NEW_PREFS);
  const narrow = useMedia(NARROW);
  const [scroller, setScroller] = React.useState<HTMLDivElement | null>(null);
  const [editor, setEditor] = React.useState<Editor | null>(null);
  const threads = useThreads(NOTE);
  const [active, setActive] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState<Draft | null>(null);
  /** Open while there is something in it, until somebody decides. */
  const [wanted, setWanted] = React.useState<boolean | null>(null);
  const shown = useShown(threads, draft);
  const beside = !narrow && speaks && (wanted ?? threads.length > 0);
  const title = note.title.trim() || t('Untitled');
  React.useEffect(() => { callTab(title, settings.name); }, [title, settings.name]);

  const look = useLatest((id: string | null) => { setActive(id); if (id) setWanted(true); });
  const begin = useLatest((place: Draft) => { setActive(null); setDraft(place); setWanted(true); });
  const goTo = (id: string | null) => {
    setActive(id);
    // On a phone the sheet sees to it, which knows how much it covers.
    const at = !narrow && id && editor && placesOf(editor.view).get(id);
    if (!at || !scroller) return;
    const frame = frameOf(scroller);
    const { top } = editor.view.coordsAtPos(at.from);
    if (top < frame.top + 48 || top > frame.top + frame.height * 0.85) scrollerOf(scroller).scrollBy({ top: top - frame.top - frame.height * 0.3, behavior: 'smooth' });
  };
  const undock = () => { setActive(null); setDraft(null); };
  const docked = narrow && (draft !== null || active !== null);
  const margin = { post: { id: NOTE } as Post, body: NOTE, editor, threads, active, onActive: goTo, draft, onDraft: setDraft };
  const words = editor ? wordsIn(editor.state.doc) : 0;

  // A link in the text to another of these pages turns to it.
  const follow = (event: React.MouseEvent) => {
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
    if (!link || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const [, page] = link.href.startsWith(`${window.location.origin}/n/${room.key}/`) ? /^\/n\/[\w-]+\/([\w-]+)$/u.exec(link.pathname) ?? [] : [];
    if (!page || link.hash) return;
    event.preventDefault();
    onTurn(page === pages[0]?.id ? '' : page);
  };

  if (gone) return <Gone />;
  return (
    <div className="guest" data-pages={(!narrow && pages.length > 0) || undefined}>
      <header className="head">
        <Logo of={settings} />
        <span className="head-title">{settings.name}</span>
        <span className="head-space" />
        {room.own && <Button onClick={() => window.location.assign(`/p/${room.own}`)}>{t('Open in the editor')}</Button>}
        {speaks && (!narrow || threads.length > 0) && (
          <Button icon="comment" label={t('Comments@margin')} aria-pressed={beside || docked} onClick={() => { if (!narrow) setWanted(!beside); else if (docked) undock(); else goTo(threads[0]!.first.id); }}>{threads.length || undefined}</Button>
        )}
      </header>
      {!narrow && pages.length > 0 && <nav className="guest-pages" aria-label={t('Contents')}>{room.whole && <h2>{room.whole}</h2>}<PageList pages={pages} now={room.page} onTurn={onTurn} /></nav>}
      <div className="desk" data-side={beside ? 'margin' : 'none'}>
        <div ref={setScroller} className="scroll spread">
          <div className="page"><article className="column" onClick={follow}>
            {narrow && pages.length > 0 && <details className="guest-fold"><summary>{room.whole || t('Contents')}<Icon name="down" size={12} /></summary><nav aria-label={t('Contents')}><PageList pages={pages} now={room.page} onTurn={onTurn} /></nav></details>}
            <h1 className="title" lang={note.lang}>{title}</h1>
            <p className="meta"><span>{lengthOf(words, note.lang)}</span><span>{t('Edited {when}', { when: ago(note.updatedAt) })}</span></p>
            <Writing
              body={NOTE}
              doc={room.doc}
              lang={note.lang}
              numbering={note.numbering}
              editable={false}
              scroller={scroller}
              onEditor={setEditor}
              remarks={speaks ? { shown, active: draft ? DRAFT : active, onPick: look, onRemark: begin, onTaken: () => undefined } : undefined}
            />
            {pages.length > 0 && <Near pages={pages} now={room.page} onTurn={onTurn} />}
          </article></div>
          {!narrow && speaks && <Margin {...margin} shown={beside} />}
        </div>
      </div>
      {docked && <Dock {...margin} onClose={undock} />}
    </div>
  );
}
