import * as React from 'react';

import { t } from '#core/shared/words.ts';
import { leaveTo, type Place } from './route.ts';
import { onScroll } from './scroll.ts';
import { useShell } from './shell.ts';
import { KEYS } from './shortcuts.ts';
import { Button, NARROW, useMedia } from './ui/ui.tsx';

/** The line above a page. `back`: what this was opened from. `middle`: there it stands in the middle of the
    screen, under the camera, whatever is at its sides. `end`: what can be done, at the right. */
export function Head({ sideOpen, back: before, middle, end, children }: { sideOpen: boolean; back?: Place | (() => void); middle?: React.ReactNode; end?: React.ReactNode; children?: React.ReactNode }) {
  const { openSide, tabs, back = before } = useShell();
  const narrow = useMedia(NARROW);
  return (
    <header className="head">
      {/* On a phone there is room for one of them. */}
      {!(narrow && back) && !sideOpen && !tabs && <Button icon="sidebar" label={t('Open sidebar')} className="glass" onClick={openSide} />}
      {back && <Button icon="left" label={t('Back')} shortcut={KEYS.back} className="glass" onClick={() => (typeof back === 'function' ? back() : leaveTo(back))} />}
      {children}
      {narrow && middle && <div className="head-middle">{middle}</div>}
      {end && <div className="head-end glass">{end}</div>}
    </header>
  );
}

/** On a phone the name of a page stands large over it. Once it is out of sight it is said in the middle of the line at the
    top. The first is for `middle`, the second goes on what stands over the page. */
export function useLarge(name: string): [middle: React.ReactNode, large: (node: HTMLElement | null) => void] {
  const [node, setNode] = React.useState<HTMLElement | null>(null);
  const [past, setPast] = React.useState(false);
  React.useEffect(() => {
    if (!node) { setPast(false); return undefined; }
    const look = () => setPast(node.getBoundingClientRect().bottom < (document.querySelector('.head')?.getBoundingClientRect().bottom ?? 0));
    look();
    return onScroll(node, look);
  }, [node]);
  return [<span className="head-now" data-shown={past || undefined} aria-hidden="true">{name}</span>, setNode];
}

/** What closes the sidebar. Beside the page it is put away. On a phone it covers the page, and is closed. */
export function Hide({ onHide }: { onHide: () => void }) {
  const narrow = useMedia(NARROW);
  if (useShell().tabs) return null;
  return narrow
    ? <Button icon="close" label={t('Close')} onClick={onHide} />
    : <Button icon="sidebar" label={t('Hide sidebar')} shortcut={KEYS.side} onClick={onHide} />;
}
