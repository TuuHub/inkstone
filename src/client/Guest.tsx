// What somebody sees who was given a link to a note.

import type { Editor } from '@tiptap/core';
import * as React from 'react';

import { NEW_PREFS } from '#core/shared/prefs.ts';
import { wordsIn } from '#text/markdown.ts';
import { t } from '#core/shared/words.ts';
import type { GuestDoor as Door } from '#core/shared/protocol.ts';
import { api, patiently } from './api.ts';
import { comeTo } from './editor/remarks.ts';
import { Writing } from './editor/Writing.tsx';
import { goInside, GuestRoom, NOTE } from './guest.ts';
import { AtDoor, doorTrouble, Gone } from './GuestDoor.tsx';
import { Icon } from '#ui/icons.tsx';
import { useWorld, WorldProvider, type World } from './library.tsx';
import { useLook, useMeasure, writeIn } from './look.ts';
import { Dock, DRAFT, Margin, useShown, useThreads, type Draft } from './Margin.tsx';
import { Logo } from './Marks.tsx';
import { lengthOf } from './parts.tsx';
import type { Post } from '#core/shared/model.ts';
import { callTab } from './tab.ts';
import { Ago, Button, NARROW, Pop, say, useLatest, useMedia } from './ui/ui.tsx';

const addressOf = (key: string, page = '') => `/n/${key}${page && `/${page}`}`;
/** The page of a link that the address asks for. */
const asked = () => /^\/n\/[\w-]+\/([\w-]+)/u.exec(window.location.pathname)?.[1] ?? '';

/** Whatever a link leads to: the text, a door, or the app for whoever is in already. */
export function GuestPage({ of: key }: { of: string }) {
  const [page, setPage] = React.useState(asked);
  const [found, setFound] = React.useState<World | { door: Door } | 'gone' | null>(null);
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
    patiently(() => GuestRoom.enter(key, page)).then(async (came) => {
      if (came && 'to' in came) { if (here) goInside(came.to); return; }
      if (came && 'guest' in came) { await writeIn(came.sync.settings.font); room = came.guest ?? null; }
      if (here) setFound(came ?? 'gone'); else room?.leave();
    }, () => { if (here) setFound('gone'); });
    return () => { here = false; room?.leave(); };
  }, [key, page, tries]);
  const turn = React.useCallback((to: string, hash = '') => {
    if (to !== asked() || hash) window.history.pushState(null, '', addressOf(key, to) + hash);
    setPage(to);
  }, [key]);
  const again = React.useCallback(() => setTries((before) => before + 1), []);
  if (!found) return null;
  if (found === 'gone') return <Gone />;
  if ('door' in found) return <AtDoor of={key} door={found.door} onAgain={again} />;
  return <WorldProvider key={found.guest!.page} value={found}><Note onTurn={turn} /></WorldProvider>;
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

/** From reading on to writing, where that is not what the link is for: the owner is asked. */
function AskToWrite({ room }: { room: GuestRoom }) {
  const asked = React.useSyncExternalStore(room.subscribe, () => room.knocked);
  const [name, setName] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const doing = (work: Promise<unknown>) => { setBusy(true); work.catch((error: unknown) => say(doorTrouble(error), { bad: true })).finally(() => setBusy(false)); };
  if (asked === 'yes') return <Button kind="main" disabled={busy} onClick={() => doing(api.joinNote(room.key).then((at) => goInside(at, true)))}>{t('Start writing')}</Button>;
  if (asked) return <span className="head-told" role="status">{asked === 'waits' ? t('Waiting for approval') : t('Request declined')}</span>;
  if (room.name) return <Button disabled={busy} onClick={() => doing(room.ask())}>{t('Ask to edit')}</Button>;
  return (
    <Pop label={t('Ask to edit')} placement="bottom-end" className="lend" button={(props) => <Button {...props}>{t('Ask to edit')}</Button>}>
      {(close) => (
        <form className="lend-ask field" noValidate onSubmit={(event) => { event.preventDefault(); if (!busy && name.trim()) doing(room.ask(name).then(close)); }}>
          <input value={name} autoFocus placeholder={t('Your name')} aria-label={t('Your name')} maxLength={80} autoComplete="name" onChange={(event) => setName(event.target.value)} />
          <Button kind="main" type="submit" disabled={busy || !name.trim()}>{t('Send')}</Button>
        </form>
      )}
    </Pop>
  );
}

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
  useMeasure(note.lang);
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
    if (!narrow && id && editor && scroller) comeTo(editor.view, id, scroller);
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
        <AskToWrite room={room} />
        {speaks && (!narrow || threads.length > 0) && (
          <Button icon="comment" label={t('Comments@margin')} aria-pressed={beside || docked} onClick={() => { if (!narrow) setWanted(!beside); else if (docked) undock(); else goTo(threads[0]!.first.id); }}>{threads.length || undefined}</Button>
        )}
      </header>
      {!narrow && pages.length > 0 && <nav className="guest-pages" aria-label={t('Contents')}>{room.whole && <h2>{room.whole}</h2>}<PageList pages={pages} now={room.page} onTurn={onTurn} /></nav>}
      <div className="desk" data-side="none" data-notes={beside ? 'beside' : undefined}>
        <div ref={setScroller} className="scroll spread">
          <div className="page"><article className="column" onClick={follow}>
            {narrow && pages.length > 0 && <details className="guest-fold"><summary>{room.whole || t('Contents')}<Icon name="down" small /></summary><nav aria-label={t('Contents')}><PageList pages={pages} now={room.page} onTurn={onTurn} /></nav></details>}
            <h1 className="title" lang={note.lang}>{title}</h1>
            <p className="meta"><span>{lengthOf(words, note.lang)}</span><Ago at={note.updatedAt} /></p>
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
          {beside && <Margin {...margin} />}
        </div>
      </div>
      {docked && <Dock {...margin} onClose={undock} />}
    </div>
  );
}
