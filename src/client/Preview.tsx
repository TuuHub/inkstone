// The post as readers will see it: the site's own page in a frame, with the
// text as it stands. It loads again a moment after each change.

import * as React from 'react';

import { bodyId, langsOf, type Post } from '#core/shared/model.ts';
import { t } from '#core/shared/words.ts';
import { api } from './api.ts';
import { useWorld } from './library.tsx';
import { isDark, onDark } from './theme.ts';
import { Button, useLatest } from './ui/ui.tsx';

export type View = 'page' | 'phone' | 'beside' | 'paper';
const QUIET_MS = 700;
const wear = () => (isDark() ? 'inkstone:dark' : 'inkstone:light');

/** A moment after what was written has come to the server: only that is what a page of it will get. */
export function useWritten(post: Post, quiet: number, then: () => void): void {
  const { sync } = useWorld();
  const latest = useLatest(then);
  const bodies = langsOf(post).map((code) => bodyId(post, code)).join();
  React.useEffect(() => {
    const now = () => `${sync.posts.find(({ id }) => id === post.id)?.updatedAt}:${bodies.split(',').map((body) => sync.revisions[body]).join()}:${JSON.stringify(sync.settings.authors)}:${sync.settings.font}`;
    let seen = now();
    let timer = 0;
    const look = () => {
      if (sync.status !== 'synced' || now() === seen) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => { seen = now(); latest(); }, quiet);
    };
    const stop = sync.subscribe(look);
    return () => { stop(); window.clearTimeout(timer); };
  }, [sync, post.id, bodies, quiet, latest]);
}

export function Preview({ post, lang, view }: { post: Post; lang: string; view: View }) {
  const frame = React.useRef<HTMLIFrameElement>(null);
  const [url, setUrl] = React.useState<string | null>(null);
  const [state, setState] = React.useState<'waiting' | 'shown' | 'bad'>('waiting');
  const [tries, setTries] = React.useState(0);
  /** The page answers for itself: it can load again without losing its place. */
  const follows = React.useRef(false);
  /** Whom to tell: a page lent by the site has no address of its own. */
  const whom = React.useRef('*');
  const theme = React.useSyncExternalStore(onDark, wear);

  React.useEffect(() => {
    let current = true;
    setState('waiting');
    follows.current = false;
    api.draft(post.id, lang).then((address) => { if (current) setUrl(address); }, () => { if (current) setState('bad'); });
    return () => { current = false; };
  }, [post.id, lang, tries]);

  React.useEffect(() => {
    if (!url) return;
    const hear = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow || event.data !== 'inkstone:ready') return;
      follows.current = true;
      whom.current = event.origin === 'null' ? '*' : event.origin;
      setState('shown');
    };
    window.addEventListener('message', hear);
    return () => window.removeEventListener('message', hear);
  }, [url]);

  useWritten(post, QUIET_MS, () => {
    const { current } = frame;
    if (!url || !current) return;
    if (follows.current) current.contentWindow?.postMessage('inkstone:changed', whom.current);
    else current.src = url;
  });

  React.useEffect(() => {
    if (url && follows.current) frame.current?.contentWindow?.postMessage(theme, whom.current);
  }, [url, theme]);

  return (
    <div className="preview" data-view={view}>
      {url && <iframe ref={frame} key={url} name={theme} src={url} title={t('Preview')} data-state={state} onLoad={() => setState('shown')} />}
      {state === 'waiting' && <i className="spinner" />}
      {state === 'bad' && <div className="preview-bad"><p>{t('The preview did not load')}</p><Button kind="plain" onClick={() => setTries(tries + 1)}>{t('Try again')}</Button></div>}
    </div>
  );
}

export const openPreview = (post: Post, lang: string): void => {
  // Opened at once, or the browser takes it for a window nobody asked for.
  const page = window.open('about:blank', '_blank');
  void api.draft(post.id, lang).then((url) => { if (page) { page.opener = null; page.location.href = url; } }, () => page?.close());
};
