import * as React from 'react';

import { postOfBody } from '../shared/model.ts';
import { t, titled } from '../shared/words.ts';
import { Command } from './Command.tsx';
import { HostProvider } from './editor/host.ts';
import { useSettings, useWorld } from './library.tsx';
import { useLook } from './look.ts';
import { PostPage } from './PostPage.tsx';
import { Posts } from './Posts.tsx';
import { go, useRoute } from './route.ts';
import { Settings } from './Settings.tsx';
import { Sidebar } from './Sidebar.tsx';
import { Tags } from './Tags.tsx';
import { useKept } from './theme.ts';
import { NARROW, say, useMedia } from './ui/ui.tsx';

export interface Shell {
  openSide: () => void;
  openCommand: () => void;
}
const ShellContext = React.createContext<Shell>({ openSide: () => undefined, openCommand: () => undefined });
export const useShell = () => React.useContext(ShellContext);

const REFUSED: Record<string, string> = {
  slug: t('The address is taken'),
  live: t('Unpublish it before deleting'),
};

export function App() {
  const { sync, host } = useWorld();
  const settings = useSettings();
  useLook(settings);
  const route = useRoute();
  const narrow = useMedia(NARROW);
  const [drawer, setDrawer] = React.useState(false);
  const [side, setSide] = useKept('side', true);
  const [command, setCommand] = React.useState(false);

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
      else return;
      event.preventDefault();
    };
    document.addEventListener('keydown', press);
    return () => document.removeEventListener('keydown', press);
  }, [side, setSide]);

  React.useEffect(() => setDrawer(false), [route]);
  React.useEffect(() => { if (route.page !== 'post') document.title = settings.name; }, [route, settings.name]);

  const shell = React.useMemo<Shell>(() => ({
    openSide: () => (narrow ? setDrawer(true) : setSide(true)),
    openCommand: () => setCommand(true),
  }), [narrow, setSide]);

  const sideOpen = narrow ? drawer : side;
  return (
    <ShellContext.Provider value={shell}>
      <HostProvider value={host}>
        <div className="app" data-side={sideOpen || undefined}>
          {narrow && <div className="veil" onClick={() => setDrawer(false)} aria-hidden="true" />}
          <div className="side" inert={!sideOpen}><Sidebar onHide={() => (narrow ? setDrawer(false) : setSide(false))} /></div>
          <main className="sheet">
            {route.page === 'post' ? <PostPage key={route.id} id={route.id} lang={route.lang} sideOpen={sideOpen} />
              : route.page === 'tags' ? <Tags sideOpen={sideOpen} />
                : route.page === 'settings' ? <Settings sideOpen={sideOpen} />
                  : <Posts sideOpen={sideOpen} />}
          </main>
        </div>
        {command && <Command onClose={() => setCommand(false)} />}
      </HostProvider>
    </ShellContext.Provider>
  );
}
