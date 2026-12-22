import * as React from 'react';

import { postOfBody } from '../shared/model.ts';
import { t, titled } from '../shared/words.ts';
import { Command } from './Command.tsx';
import { HostProvider } from './editor/host.ts';
import { Help } from './Help.tsx';
import { useSettings, useWorld } from './library.tsx';
import { useLook } from './look.ts';
import { PostPage } from './PostPage.tsx';
import { Posts } from './Posts.tsx';
import { go, useRoute } from './route.ts';
import { Settings } from './Settings.tsx';
import { Sidebar } from './Sidebar.tsx';
import { TagPage, Tags } from './Tags.tsx';
import { useKept } from './theme.ts';
import { Edge, useWidth } from './ui/Edge.tsx';
import { NARROW, say, useMedia } from './ui/ui.tsx';

export interface Shell {
  openSide: () => void;
  openCommand: () => void;
  /** How to write what: every mark a text can hold. */
  openHelp: () => void;
}
const ShellContext = React.createContext<Shell>({ openSide: () => undefined, openCommand: () => undefined, openHelp: () => undefined });
export const useShell = () => React.useContext(ShellContext);

const REFUSED: Record<string, string> = {
  slug: t('The address is taken'),
  live: t('Unpublish first'),
  full: t('Empty the space first'),
  name: t('Another space has this name'),
  under: t('It cannot go under itself'),
};

const SIDE = { start: 248, least: 200, most: 400 };
/** How far from the edge a sidebar that was put away looks in. */
const PEEK_AFTER_MS = 80;

export function App() {
  const { sync, host } = useWorld();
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
    if (reason !== 'gone' && reason !== 'exists') say(REFUSED[reason] ?? t('Not saved, change it again'), { bad: true, action: tx.model === 'post' ? { label: t('Open'), run: () => go(`/p/${tx.record}`) } : undefined });
  }), [sync]);

  React.useEffect(() => sync.onEdit((body, by) => {
    const post = postOfBody(body);
    if (!window.location.pathname.startsWith(`/p/${post}`)) {
      const title = sync.posts.find((entry) => entry.id === post)?.title;
      if (title) say(t('{by} changed {title}', { by, title: titled(title) }), { action: { label: t('Open'), run: () => go(`/p/${post}`) } });
    }
  }), [sync]);

  React.useEffect(() => {
    const press = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.isComposing) return;
      if (event.key.toLowerCase() === 'k' && !event.shiftKey) setCommand((open) => !open);
      else if (event.key === '\\' && !event.shiftKey) setSide(!side);
      else if (event.key === '/' && !event.shiftKey) setHelp((open) => !open);
      else return;
      event.preventDefault();
    };
    document.addEventListener('keydown', press);
    return () => document.removeEventListener('keydown', press);
  }, [side, setSide]);

  React.useEffect(() => setDrawer(false), [route]);
  React.useEffect(() => { if (side || narrow) setPeek(false); }, [side, narrow]);
  React.useEffect(() => { if (route.page !== 'post') document.title = settings.name; }, [route, settings.name]);

  const shell = React.useMemo<Shell>(() => ({
    openSide: () => (narrow ? setDrawer(true) : setSide(true)),
    openCommand: () => setCommand(true),
    openHelp: () => setHelp(true),
  }), [narrow, setSide]);

  const sideOpen = narrow ? drawer : side;
  return (
    <ShellContext.Provider value={shell}>
      <HostProvider value={host}>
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
          <main className="sheet">
            {route.page === 'post' ? <PostPage key={route.id} id={route.id} lang={route.lang} sideOpen={sideOpen} />
              : route.page === 'tags' ? <Tags sideOpen={sideOpen} />
                : route.page === 'tag' ? <TagPage key={route.id} id={route.id} sideOpen={sideOpen} />
                  : route.page === 'settings' ? <Settings section={route.section} sideOpen={sideOpen} />
                    : <Posts key={route.space} space={route.space} shelf={route.shelf} sideOpen={sideOpen} />}
          </main>
        </div>
        {command && <Command onClose={() => setCommand(false)} />}
        {help && <Help onClose={() => setHelp(false)} />}
      </HostProvider>
    </ShellContext.Provider>
  );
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
