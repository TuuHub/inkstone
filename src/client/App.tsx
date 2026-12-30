import { Navigate, Outlet, useLocation } from '@tanstack/react-router';
import * as React from 'react';
import type * as Y from 'yjs';

import { isLent, MAIN, postOfBody } from '#core/shared/model.ts';
import { t, titled } from '#core/shared/words.ts';
import { lookAgain } from './again.ts';
import { newPost, save } from './actions.ts';
import { ChosenBar } from './ChosenBar.tsx';
import { Command } from './Command.tsx';
import { DocPanel, DocsPage } from './Docs.tsx';
import { Head } from './Head.tsx';
import { Help } from './Help.tsx';
import { Alarm } from './Kept.tsx';
import { nameOf, useSettings, useWorld, type World } from './library.tsx';
import { useLook } from './look.ts';
import { KnockCalls } from './Knocks.tsx';
import { usePeek } from './peek.ts';
import { PostPage } from './PostPage.tsx';
import { Rooms } from './Rooms.tsx';
import { usePrefs } from './prefs.ts';
import { Posts } from './Posts.tsx';
import { cameBy, onWay, pass } from './pass.ts';
import { closeReport, openReport } from './Report.tsx';
import { go, leaveDocs, leaveSettings, leaveTo, openPost, pages, root, router, stepsIn, to, useRoute, type Shelf } from './route.ts';
import { Settings } from './Settings.tsx';
import { opensTo } from './settings.ts';
import { ShellContext, useShell, type Shell } from './shell.ts';
import { KEYS, useShortcuts, type Does } from './shortcuts.ts';
import { Sharing } from './Share.tsx';
import { Manner } from './SpaceSettings.tsx';
import { Awaited, Guide, turnShortcuts } from './Shortcuts.tsx';
import { Sidebar } from './Sidebar.tsx';
import { TagPage, Tags } from './Tags.tsx';
import { Templates } from './Templates.tsx';
import { Trash } from './Trash.tsx';
import { useSmash } from './smash.ts';
import { openTo, useSpaces } from './spaces.tsx';
import { Tab } from './Tab.tsx';
import { Tabs, useTabs } from './Tabs.tsx';
import { useKept, useTheme } from './theme.ts';
import { Edge, useWidth } from './ui/Edge.tsx';
import { openMenu, sure } from '#ui/Over.tsx';
import { Button, NARROW, say, Tint, useMedia } from './ui/ui.tsx';
import { useUndoKeys } from './undo.ts';
import { lookAtNew } from './widgets.ts';

const REFUSED: Record<string, string> = {
  live: t('Unpublish first'),
  full: t('Empty the space first'),
  under: t('Cannot move under itself'),
  may: t('No permission'),
  space: t('Space not found'),
};

const SIDE = { start: 248, least: 200, most: 400 };

export function App() {
  const world = useWorld();
  const { sync } = world;
  const settings = useSettings();
  useLook(settings, usePrefs());
  useSmash();
  const route = useRoute();
  const narrow = useMedia(NARROW);
  const tabs = useTabs();
  /** The step into the app at which the sidebar covers the page. With a bar at the foot it is a page like any other, and a way back leads to it. */
  const [over, setOver] = React.useState<{ key: string; step: number } | null>(null);
  const here = React.useMemo(() => ({ key: router.latestLocation.state.__TSR_key ?? '', step: stepsIn() }), [route]);
  const drawer = over?.key === here.key;
  const setDrawer = (open: boolean) => setOver(open ? here : null);
  const under = tabs && over !== null && here.step > over.step;
  // Beside it, and not further in.
  React.useLayoutEffect(() => { if (over && !drawer && (!tabs || here.step < over.step || (cameBy() !== 'in' && cameBy() !== 'out'))) setOver(null); }, [route]);
  // Safari keeps the last colour it took from the strips behind its bars. So they are there for a moment after the sidebar closes and when it gets dark or light, in the colour of the page.
  const [tinted, setTinted] = React.useState(false);
  const theme = useTheme();
  const night = useMedia('(prefers-color-scheme: dark)');
  React.useEffect(() => {
    setTinted(true);
    if (drawer) return;
    const gone = window.setTimeout(() => setTinted(false), 400);
    return () => window.clearTimeout(gone);
  }, [drawer, theme, night]);
  const [side, setSide] = useKept('side', true);
  /** The sidebar is unfolded to the whole window, and not there beside it. */
  const laid = !narrow && route.page === 'spaces';
  const [width, setWidth] = useWidth('side', SIDE);
  const app = React.useRef<HTMLDivElement>(null);
  /** From over all the spaces it folds back to beside a page. */
  const turnSide = () => { setSide(laid || !side); if (laid) leaveTo(to.shelf()); };
  const [peek, peeks] = usePeek(!narrow && !side && !laid, app);
  const [command, setCommand] = React.useState(false);
  const [help, setHelp] = React.useState(false);

  React.useEffect(() => sync.onRefused((reason, tx) => {
    // Something here was already undone when the server heard of it.
    if (reason !== 'gone' && reason !== 'exists') say(REFUSED[reason] ?? t('Not saved, change it again'), { bad: true, action: tx.model === 'post' ? { label: t('Open'), run: () => go(to.post(tx.record)) } : undefined });
  }), [sync]);

  React.useEffect(() => sync.onNews((turned) => {
    if (turned.what === 'aside') { void offerBack(world); return; }
    if (turned.what === 'address') { say(t('Address taken, changed to {slug}', { slug: turned.slug })); return; }
    if (turned.what === 'shut') { void handBack(world); return; }
    const id = turned.what === 'revived' ? turned.post : postOfBody(turned.body);
    const title = sync.posts.find((post) => post.id === id)?.title.trim() || t('Untitled');
    say(turned.what === 'revived' ? t('{title} was deleted elsewhere. Your new writing brought it back', { title: titled(title) }) : t('{title} was also changed elsewhere. Both are in the version history', { title: titled(title) }), { action: { label: t('Open'), run: () => go(to.post(id)) } });
  }), [sync]);
  // Asked again each time until there is an answer.
  React.useEffect(() => void offerBack(world).then(() => handBack(world)), [sync]);

  /** What was told of posts that were not open, and how to take it back. */
  const told = React.useRef<{ post: string; hush: () => void }[]>([]);
  React.useEffect(() => sync.onEdit((body, by) => {
    const post = postOfBody(body);
    if (openPost() !== post) {
      const title = sync.posts.find((entry) => entry.id === post)?.title;
      if (title) told.current.push({ post, hush: say(t('{by} changed {title}', { by: nameOf(world, by), title: titled(title) }), { action: { label: t('Open'), run: () => go(to.post(post)) } }) });
    }
  }), [sync]);
  // Open, it says so itself.
  const opened = route.page === 'post' ? route.id : null;
  React.useEffect(() => {
    for (const { post, hush } of told.current) if (post === opened) hush();
    told.current = told.current.filter(({ post }) => post !== opened);
  }, [opened]);

  // Not everybody is let into the first site, which is where the app opens.
  const spaces = useSpaces();
  // The form stands over a list they may see, and once it is closed they go where they belong.
  const reporting = useLocation({ select: ({ pathname }) => pathname === '/report' });
  const lost = route.page === 'posts' && !reporting && spaces.length > 0 && !spaces.some(({ id }) => id === route.space);
  React.useEffect(() => {
    if (!lost) return;
    // Whoever was invited to one post alone came to write in that.
    const [only, more] = sync.posts;
    go(only && !more && isLent(only.space) ? to.post(only.id) : to.shelf('all', spaces[0]!.id), 'replace');
  }, [lost, spaces]);
  const shut = route.page === 'settings' && route.section !== null && !opensTo(world, route.section);
  React.useEffect(() => { if (shut) go(to.settings(), 'replace'); }, [shut]);

  const at = route.page === 'posts' ? route.space : route.page === 'post' ? sync.posts.find(({ id }) => id === route.id)?.space : undefined;
  const does: Does[] = [
    { keys: KEYS.commands, always: true, run: () => setCommand((open) => !open) },
    // Before the slash, which is the same key.
    { keys: KEYS.guide, run: turnShortcuts },
    { keys: KEYS.search, run: () => setCommand(true) },
    { keys: KEYS.help, always: true, run: () => setHelp((open) => !open) },
    { keys: KEYS.side, run: () => { if (narrow) setDrawer(!drawer); else turnSide(); } },
    { keys: KEYS.spaces, run: () => go(to.spaces()) },
    { keys: KEYS.create, run: () => { const rooms = openTo(world); const room = rooms.find(({ id }) => id === at) ?? rooms[0]; if (room) newPost(world, { space: room.id }); } },
    { keys: KEYS.all, run: () => go(to.shelf()) },
    { keys: KEYS.waiting, run: () => go(to.shelf('waiting')) },
    { keys: KEYS.drafts, run: () => go(to.shelf('drafts')) },
    { keys: KEYS.published, run: () => go(to.shelf('published')) },
    { keys: KEYS.tags, run: () => go(to.tags()) },
    { keys: KEYS.settings, run: () => go(to.settings()) },
    { keys: KEYS.back, run: () => { if (route.page === 'settings') leaveSettings(); else if (route.page === 'docs') leaveDocs(); else if (route.page === 'tag') go(to.tags()); else if (laid) turnSide(); } },
  ];
  useUndoKeys();
  useShortcuts(does, ({ element, label }, items) => {
    const box = element?.getBoundingClientRect();
    openMenu({ clientX: box ? box.left + 40 : window.innerWidth - 260, clientY: box ? box.top + 34 : 56, preventDefault: () => undefined }, items, label || undefined);
  });

  // What led here is often gone with the page it was on. The next Tab is then the first thing on this one, not the top of the sidebar.
  const sheet = React.useRef<HTMLElement>(null);
  const came = React.useRef(route);
  React.useEffect(() => {
    if (came.current !== route) void onWay().then(() => { if (document.activeElement === document.body) sheet.current?.focus({ preventScroll: true }); });
    came.current = route;
  }, [route]);
  // An agent may have made a widget while nobody was here to see how tall it is.
  React.useEffect(() => {
    let last = 0;
    // Nobody waits for it, so it is not asked for each time somebody is back.
    const look = () => { if (!document.hidden && navigator.onLine && Date.now() - last > 110_000) { last = Date.now(); void lookAtNew().catch(() => undefined); } };
    const first = window.setTimeout(look, 5000);
    const again = lookAgain(look, () => 120_000, 60 * 60_000);
    return () => { window.clearTimeout(first); again.stop(); };
  }, []);

  const sideOpen = narrow ? drawer : side && !laid;
  const shell = React.useMemo<Shell>(() => ({
    sideOpen,
    tabs,
    back: under ? () => router.history.back() : undefined,
    openSide: () => setDrawer(true),
    openCommand: () => setCommand(true),
    openHelp: () => setHelp(true),
  }), [sideOpen, tabs, under, here]);

  return (
    <ShellContext.Provider value={shell}>
      <Tab />
      <KnockCalls />
      <button type="button" className="button button-main skip" onClick={() => (sheet.current!.querySelector<HTMLElement>('.ProseMirror[contenteditable="true"]') ?? sheet.current!).focus()}>{t('Skip to content')}</button>
      <div ref={app} className="app" data-side={sideOpen || undefined} data-laid={laid || undefined} data-peek={(peek && !narrow && !laid) || undefined}>
        {narrow && <div className="veil" onClick={() => setDrawer(false)} aria-hidden="true">{(drawer || tinted) && <Tint />}</div>}
        {!narrow && (
          <div className="side-switch">
            {/* Put away, the sidebar itself comes out to say what it does, and words would lie over that. */}
            <Button icon="sidebar" label={sideOpen ? t('Hide sidebar') : t('Open sidebar')} shortcut={KEYS.side} onClick={turnSide} {...peeks} {...(!side && !laid && { 'data-tip': undefined })} />
          </div>
        )}
        <div
          className="side"
          inert={!sideOpen && !peek}
          // On a phone it covers the page: whatever leads somewhere shows it, also when that is where one was. It is gone with the page that comes.
          onClickCapture={({ target }) => { if (narrow && (target as Element).closest('a')?.href === window.location.href) { if (tabs) pass('in', () => setDrawer(false)); else setDrawer(false); } }}
        >
          <Sidebar onHide={() => setDrawer(false)} />
        </div>
        {!narrow && side && !laid && <Edge side="left" width={width} limits={SIDE} onWidth={setWidth} onAway={() => setSide(false)} />}
        <main ref={sheet} className="sheet" tabIndex={-1}><Alarm /><Outlet /><ChosenBar /></main>
      </div>
      {tabs && <Tabs side={drawer} searching={command} onSide={(open) => { if (open && under && here.step === over.step + 1) router.history.back(); else setDrawer(open); }} onSearch={() => setCommand(true)} />}
      {command && <Command onClose={() => setCommand(false)} />}
      <Guide of={route.page === 'post' ? 'text' : route.page === 'posts' ? 'post' : 'app'} />
      <Awaited />
      <Sharing />
      <Manner />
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
pages.spaces.update({ component: () => <Rooms /> });
pages.tags.update({ component: () => <Tags sideOpen={useSide()} /> });
pages.tag.update({
  component: () => {
    const { id } = pages.tag.useParams();
    return <TagPage key={id} id={id} sideOpen={useSide()} />;
  },
});
pages.templates.update({ component: () => <Templates sideOpen={useSide()} /> });
pages.trash.update({ component: () => <Trash sideOpen={useSide()} /> });
pages.report.update({
  component: () => {
    React.useEffect(() => { openReport(); return closeReport; }, []);
    const spaces = useSpaces();
    return <List space={spaces.length > 0 && !spaces.some(({ id }) => id === MAIN) ? spaces[0]!.id : MAIN} shelf="all" />;
  },
});
pages.docs.update({ component: () => <DocsPage {...pages.docs.useParams()} sideOpen={useSide()} /> });
pages.told.update({ component: () => <DocsPage doc={pages.told.useParams().doc} sideOpen={useSide()} /> });
pages.settings.update({ component: () => <Settings {...pages.settings.useParams()} sideOpen={useSide()} /> });
/** The rest of the app is still there, and what was written is kept. */
const Failed = () => (
  <>
    <Head sideOpen={useSide()}>{null}</Head>
    <div className="blank"><p>{t('Did not load')}</p><div className="blank-ways"><Button onClick={() => openReport(true)}>{t('Report a problem')}</Button><Button kind="plain" onClick={() => window.location.reload()}>{t('Try again')}</Button></div></div>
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
  const yes = await sure(t('This is another library'), t('Import'), t('{n} post from the previous library is still in this browser|{n} posts from the previous library are still in this browser', { n: aside.posts }), t('Later'), 'main');
  if (yes) await sync.bringBack();
}

/** What somebody wrote where they may not write any more is theirs all the same. */
async function handBack({ sync, asMarkdown }: World): Promise<void> {
  const texts = await sync.shutTexts().catch(() => []);
  if (!texts.length) return;
  const yes = await sure(t('You can no longer edit there'), t('Save as file'), t('{n} unsent text is only in this browser|{n} unsent texts are only in this browser', { n: texts.length }), t('Later'), 'main');
  if (!yes) return;
  saveTexts(texts, asMarkdown);
  await sync.dropShut();
}

/** The same for somebody who is out altogether. With a way in they can also come back, and then it is sent. */
export async function keepUnsent({ sync, library, asMarkdown }: World): Promise<void> {
  if (library.owner) return;
  const texts = await sync.unsentTexts().catch(() => []);
  if (texts.length && await sure(t('Signed out'), t('Save as file'), t('{n} unsent text is only in this browser|{n} unsent texts are only in this browser', { n: texts.length }), t('Later'), 'main')) saveTexts(texts, asMarkdown);
}

function saveTexts(texts: { title: string; doc: Y.Doc }[], asMarkdown: World['asMarkdown']): void {
  const whole = texts.map(({ title, doc }) => `# ${title.trim() || t('Untitled')}\n\n${asMarkdown(doc)}\n`).join('\n---\n\n');
  save(new Blob([whole], { type: 'text/markdown' }), `${((texts.length === 1 && texts[0]!.title.trim()) || 'inkstone').replace(/[\\/:*?"<>|]/gu, '-')}.md`);
}
