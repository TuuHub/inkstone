import { Navigate, Outlet } from '@tanstack/react-router';
import * as React from 'react';

import { MAIN, postOfBody } from '../shared/model.ts';
import { t, titled } from '../shared/words.ts';
import { newPost, save } from './actions.ts';
import { Command } from './Command.tsx';
import { DocPanel, DocsPage } from './Docs.tsx';
import { Help } from './Help.tsx';
import { nameOf, useSettings, useWorld, type World } from './library.tsx';
import { useLook } from './look.ts';
import { Head } from './parts.tsx';
import { PostPage } from './PostPage.tsx';
import { Posts } from './Posts.tsx';
import { go, leaveDocs, leaveSettings, openPost, pages, root, to, useRoute, type Shelf } from './route.ts';
import { Settings } from './Settings.tsx';
import { opensTo } from './settings.ts';
import { KEYS, useShortcuts, type Does } from './shortcuts.ts';
import { Awaited, Guide, turnShortcuts } from './Shortcuts.tsx';
import { Sidebar } from './Sidebar.tsx';
import { TagPage, Tags } from './Tags.tsx';
import { useSpaces } from './spaces.tsx';
import { useKept } from './theme.ts';
import { Edge, useWidth } from './ui/Edge.tsx';
import { openMenu, sure } from './ui/Over.tsx';
import { Button, NARROW, say, useMedia } from './ui/ui.tsx';
import { lookAtNew } from './widgets.ts';

export interface Shell {
  /** Whether the sidebar is there. What it lists has to be reached in another way while it is not. */
  sideOpen: boolean;
  openSide: () => void;
  openCommand: () => void;
  /** How to write what: every mark a text can hold. */
  openHelp: () => void;
}
const ShellContext = React.createContext<Shell>({ sideOpen: false, openSide: () => undefined, openCommand: () => undefined, openHelp: () => undefined });
export const useShell = () => React.useContext(ShellContext);

const REFUSED: Record<string, string> = {
  live: t('Unpublish first'),
  full: t('Empty the space first'),
  under: t('It cannot go under itself'),
  may: t('You may not do this'),
  space: t('That space is gone'),
};

const SIDE = { start: 248, least: 200, most: 400 };
/** How far from the edge a sidebar that was put away looks in. */
const PEEK_AFTER_MS = 80;

export function App() {
  const world = useWorld();
  const { sync } = world;
  const settings = useSettings();
  useLook(settings);
  const route = useRoute();
  const narrow = useMedia(NARROW);
  const [drawer, setDrawer] = React.useState(false);
  const [side, setSide] = useKept('side', true);
  const [width, setWidth] = useWidth('side', SIDE);
  const [peek, setPeek] = React.useState(false);
  const [command, setCommand] = React.useState(false);
  const [help, setHelp] = React.useState(false);

  React.useEffect(() => sync.onRefused((reason, tx) => {
    // Something here was already undone when the server heard of it.
    if (reason !== 'gone' && reason !== 'exists') say(REFUSED[reason] ?? t('Not saved, change it again'), { bad: true, action: tx.model === 'post' ? { label: t('Open'), run: () => go(to.post(tx.record)) } : undefined });
  }), [sync]);

  React.useEffect(() => sync.onNews((turned) => {
    if (turned.what === 'aside') { void offerBack(world); return; }
    if (turned.what === 'address') { say(t('That address was taken, this one is {slug}', { slug: turned.slug })); return; }
    if (turned.what === 'shut') { void handBack(world); return; }
    const id = turned.what === 'revived' ? turned.post : postOfBody(turned.body);
    const title = sync.posts.find((post) => post.id === id)?.title.trim() || t('Untitled');
    say(turned.what === 'revived' ? t('{title} was deleted elsewhere. You wrote in it, so it is back', { title: titled(title) }) : t('{title} changed in the same place elsewhere. Both are in its versions', { title: titled(title) }), { action: { label: t('Open'), run: () => go(to.post(id)) } });
  }), [sync]);
  // Asked again each time until there is an answer.
  React.useEffect(() => void offerBack(world).then(() => handBack(world)), [sync]);

  React.useEffect(() => sync.onEdit((body, by) => {
    const post = postOfBody(body);
    if (openPost() !== post) {
      const title = sync.posts.find((entry) => entry.id === post)?.title;
      if (title) say(t('{by} changed {title}', { by: nameOf(world, by), title: titled(title) }), { action: { label: t('Open'), run: () => go(to.post(post)) } });
    }
  }), [sync]);

  // Not everybody is let into the first site, which is where the app opens.
  const spaces = useSpaces();
  const lost = route.page === 'posts' && spaces.length > 0 && !spaces.some(({ id }) => id === route.space);
  React.useEffect(() => { if (lost) go(to.shelf('all', spaces[0]!.id), 'replace'); }, [lost, spaces]);
  const shut = route.page === 'settings' && !opensTo(world, route.section);
  React.useEffect(() => { if (shut) go(to.settings(), 'replace'); }, [shut]);

  const at = route.page === 'posts' ? route.space : route.page === 'post' ? sync.posts.find(({ id }) => id === route.id)?.space : undefined;
  const does: Does[] = [
    { keys: KEYS.commands, always: true, run: () => setCommand((open) => !open) },
    // Before the slash, which is the same key.
    { keys: KEYS.guide, run: turnShortcuts },
    { keys: KEYS.search, run: () => setCommand(true) },
    { keys: KEYS.help, always: true, run: () => setHelp((open) => !open) },
    { keys: KEYS.side, run: () => (narrow ? setDrawer(!drawer) : setSide(!side)) },
    { keys: KEYS.create, run: () => newPost(world, { space: at ?? spaces[0]?.id ?? MAIN }) },
    { keys: KEYS.all, run: () => go(to.shelf()) },
    { keys: KEYS.waiting, run: () => go(to.shelf('waiting')) },
    { keys: KEYS.drafts, run: () => go(to.shelf('drafts')) },
    { keys: KEYS.published, run: () => go(to.shelf('published')) },
    { keys: KEYS.tags, run: () => go(to.tags()) },
    { keys: KEYS.settings, run: () => go(to.settings()) },
    { keys: KEYS.back, run: () => { if (route.page === 'settings') leaveSettings(); else if (route.page === 'docs') leaveDocs(); else if (route.page === 'tag') go(to.tags()); } },
  ];
  useShortcuts(does, ({ element, label }, items) => {
    const box = element?.getBoundingClientRect();
    openMenu({ clientX: box ? box.left + 40 : window.innerWidth - 260, clientY: box ? box.top + 34 : 56, preventDefault: () => undefined }, items, label || undefined);
  });

  React.useEffect(() => setDrawer(false), [route]);
  React.useEffect(() => { if (side || narrow) setPeek(false); }, [side, narrow]);
  React.useEffect(() => { if (route.page !== 'post') document.title = settings.name; }, [route, settings.name]);
  // An agent may have made a widget while nobody was here to see how tall it is.
  React.useEffect(() => {
    const look = () => { if (!document.hidden && navigator.onLine) void lookAtNew().catch(() => undefined); };
    const first = window.setTimeout(look, 5000);
    const again = window.setInterval(look, 120_000);
    return () => { window.clearTimeout(first); window.clearInterval(again); };
  }, []);

  const sideOpen = narrow ? drawer : side;
  const shell = React.useMemo<Shell>(() => ({
    sideOpen,
    openSide: () => (narrow ? setDrawer(true) : setSide(true)),
    openCommand: () => setCommand(true),
    openHelp: () => setHelp(true),
  }), [narrow, sideOpen, setSide]);

  return (
    <ShellContext.Provider value={shell}>
      <div className="app" data-side={sideOpen || undefined} data-peek={peek || undefined}>
        {narrow && <div className="veil" onClick={() => setDrawer(false)} aria-hidden="true" />}
        {!narrow && !side && !peek && <Peek onPeek={() => setPeek(true)} />}
        <div
          className="side"
          inert={!sideOpen && !peek}
          onPointerLeave={(event) => { if (peek && !(event.relatedTarget instanceof Element && event.relatedTarget.closest('.hang'))) setPeek(false); }}
        >
          <Sidebar onHide={() => (narrow ? setDrawer(false) : setSide(!side))} />
        </div>
        {!narrow && side && <Edge side="left" width={width} limits={SIDE} onWidth={setWidth} onAway={() => setSide(false)} />}
        <main className="sheet"><Outlet /></main>
      </div>
      {command && <Command onClose={() => setCommand(false)} />}
      <Guide of={route.page === 'post' ? 'text' : route.page === 'posts' ? 'post' : 'app'} />
      <Awaited />
      {route.page !== 'docs' && <DocPanel />}
      {help && <Help onClose={() => setHelp(false)} />}
    </ShellContext.Provider>
  );
}

// --- What is at which address ------------------------------------------------------

// Where a page has a `key`, what it holds of its own begins anew with another one.

const useSide = () => useShell().sideOpen;
const List = ({ space, shelf }: { space: string; shelf: Shelf }) => <Posts key={space} space={space} shelf={shelf} sideOpen={useSide()} />;
pages.posts.update({ component: () => <List space={MAIN} shelf={pages.posts.useParams().shelf} /> });
pages.space.update({ component: () => <List {...pages.space.useParams()} /> });
pages.post.update({
  component: () => {
    const { id, lang = null } = pages.post.useParams();
    return <PostPage key={id} id={id} lang={lang} sideOpen={useSide()} />;
  },
});
pages.tags.update({ component: () => <Tags sideOpen={useSide()} /> });
pages.tag.update({
  component: () => {
    const { id } = pages.tag.useParams();
    return <TagPage key={id} id={id} sideOpen={useSide()} />;
  },
});
pages.docs.update({ component: () => <DocsPage {...pages.docs.useParams()} sideOpen={useSide()} /> });
pages.settings.update({ component: () => <Settings {...pages.settings.useParams()} sideOpen={useSide()} /> });
/** The rest of the app is still there, and what was written is kept. */
const Failed = () => (
  <>
    <Head sideOpen={useSide()}>{null}</Head>
    <div className="blank"><p>{t('Did not load')}</p><Button kind="plain" onClick={() => window.location.reload()}>{t('Try again')}</Button></div>
  </>
);
for (const page of Object.values(pages)) page.update({ errorComponent: Failed });
// An address that is no longer there, or never was.
root.update({ notFoundComponent: () => <Navigate {...to.shelf()} replace /> });

/** Writing from the library that was at this address before is not thrown away, and not mixed in unasked. */
async function offerBack({ sync, library }: World): Promise<void> {
  // A visitor to a demo was told that it would go.
  if (library.demo) return sync.forgetAsides();
  const aside = await sync.aside().catch(() => null);
  if (!aside) return;
  const yes = await sure(t('This is another library'), t('Bring them in'), t('{n} post from the one before is still in this browser|{n} posts from the one before are still in this browser', { n: aside.posts }), t('Later'), 'main');
  if (yes) await sync.bringBack();
}

/** What somebody wrote where they may not write any more is theirs all the same. */
async function handBack({ sync, asMarkdown }: World): Promise<void> {
  const texts = await sync.shutTexts().catch(() => []);
  if (!texts.length) return;
  const yes = await sure(t('You can no longer write there'), t('Save as a file'), t('{n} text was not sent in time and is only in this browser|{n} texts were not sent in time and are only in this browser', { n: texts.length }), t('Later'), 'main');
  if (!yes) return;
  const whole = texts.map(({ title, doc }) => `# ${title.trim() || t('Untitled')}\n\n${asMarkdown(doc)}\n`).join('\n---\n\n');
  save(new Blob([whole], { type: 'text/markdown' }), `${((texts.length === 1 && texts[0]!.title.trim()) || 'inkstone').replace(/[\\/:*?"<>|]/gu, '-')}.md`);
  await sync.dropShut();
}

/** The strip at the edge that brings the sidebar out for a look. */
function Peek({ onPeek }: { onPeek: () => void }) {
  const timer = React.useRef(0);
  React.useEffect(() => () => window.clearTimeout(timer.current), []);
  return (
    <div
      className="peek"
      onPointerEnter={(event) => { if (event.pointerType === 'mouse') timer.current = window.setTimeout(onPeek, PEEK_AFTER_MS); }}
      onPointerLeave={() => window.clearTimeout(timer.current)}
    />
  );
}
