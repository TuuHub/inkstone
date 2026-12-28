import * as React from 'react';

import { t } from '#core/shared/words.ts';
import { isPassing, onWay } from './pass.ts';
import { leaveTo, type Place } from './route.ts';
import { onScroll } from './scroll.ts';
import { useShell } from './shell.ts';
import { KEYS } from './shortcuts.ts';
import { Button, NARROW, useMedia } from './ui/ui.tsx';

/** The line above a page. `back`: what this was opened from. `middle`: there it stands in the middle of the
    screen, under the camera, whatever is at its sides. `end`: what can be done, at the right. */
export function Head({ sideOpen, back: before, middle, end, children }: { sideOpen: boolean; back?: Place | (() => void); middle?: React.ReactNode; end?: React.ReactNode; children?: React.ReactNode }) {
  const { openSide, peeks, tabs, back = before } = useShell();
  const narrow = useMedia(NARROW);
  return (
    <header className="head">
      {/* On a phone there is room for one of them. */}
      {!(narrow && back) && !sideOpen && !tabs && <Button icon="sidebar" label={t('Open sidebar')} className="glass head-side" onClick={openSide} {...peeks} />}
      {back && <Button icon="left" label={t('Back')} shortcut={KEYS.back} className="glass" onClick={() => (typeof back === 'function' ? back() : leaveTo(back))} />}
      {children}
      {narrow && middle && <div className="head-middle">{middle}</div>}
      {end && <div className="head-end glass">{end}</div>}
    </header>
  );
}

const LETTERS = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
/** As much of a name as there is room for. */
function fit(element: HTMLElement, name: string): void {
  element.textContent = name;
  if (element.scrollWidth <= element.clientWidth) return;
  // Measured in one go, on the whole of it. To try one cut after the other would lay out the page each time.
  element.textContent = `${name}…`;
  const range = document.createRange();
  const wide = (from: number, to: number) => { range.setStart(element.firstChild!, from); range.setEnd(element.firstChild!, to); return range.getBoundingClientRect().width; };
  const { paddingLeft, paddingRight } = getComputedStyle(element);
  const room = element.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight) - wide(name.length, name.length + 1);
  const ends = [...LETTERS.segment(name)].map(({ index }) => index);
  let [most, over] = [0, ends.length];
  while (over - most > 1) {
    const half = (most + over) >> 1;
    if (wide(0, ends[half]!) <= room) most = half; else over = half;
  }
  element.textContent = `${name.slice(0, ends[most]).trimEnd()}…`;
}

/** A name in the middle of the line. The browser's own dots (`text-overflow`) leave the letter that did not fit empty at
    the right, and what is seen then lies too far left. So the name is cut here, and what is left of it is centred. */
export function Middled({ name, ...rest }: { name: string } & React.HTMLAttributes<HTMLSpanElement>) {
  const span = React.useRef<HTMLSpanElement>(null);
  React.useLayoutEffect(() => {
    const element = span.current!;
    let here = true;
    const again = () => { if (here) fit(element, name); };
    // It is as wide as its room, whatever is written in it. Other letters may still come, and are wider or narrower.
    let wide = 0;
    const watch = new ResizeObserver(() => { if (element.clientWidth !== wide) { wide = element.clientWidth; again(); } });
    const begin = () => { if (!here) return; wide = element.clientWidth; again(); watch.observe(element); };
    // A page that moves in begins at its top, where this is not seen yet, and to measure it would hold that page up.
    if (isPassing()) { element.textContent = name; void onWay().then(begin); } else begin();
    document.fonts.addEventListener('loadingdone', again);
    return () => { here = false; watch.disconnect(); document.fonts.removeEventListener('loadingdone', again); };
  }, [name]);
  return <span ref={span} {...rest} />;
}

/** The name of a text in the line over it, once its title is out of sight. It stands over the middle of the text, which is not
    the middle of the line while something is open beside the text. So it has to know how far it may go to either side. */
export function Named({ name, shown }: { name: string; shown: boolean }) {
  const room = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    const element = room.current!;
    const watch = new ResizeObserver(() => {
      const [line, free] = [element.parentElement!.getBoundingClientRect(), element.getBoundingClientRect()];
      element.style.setProperty('--from', `${free.left - line.left}px`);
      element.style.setProperty('--to', `${line.right - free.right}px`);
    });
    watch.observe(element);
    return () => watch.disconnect();
  }, []);
  return <div ref={room} className="head-room"><Middled name={name} className="head-now" data-shown={shown || undefined} aria-hidden={!shown} /></div>;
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
  return [<Middled name={name} className="head-now" data-shown={past || undefined} aria-hidden="true" />, setNode];
}

/** What closes the sidebar. Beside the page it is put away, or kept there while it is only out for a look. On a phone it covers the page, and is closed. */
export function Hide({ onHide }: { onHide: () => void }) {
  const narrow = useMedia(NARROW);
  const { tabs, sideOpen } = useShell();
  if (tabs) return null;
  return narrow
    ? <Button icon="close" label={t('Close')} onClick={onHide} />
    : <Button icon="sidebar" label={sideOpen ? t('Hide sidebar') : t('Open sidebar')} shortcut={KEYS.side} onClick={onHide} />;
}
