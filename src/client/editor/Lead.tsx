// Where a link leads, said while the pointer rests on it. Of a post here it is
// seen what it is; of anything else, its address. A press on that opens it: in
// the text a press on the link itself only puts the caret there.

import { computePosition, flip, offset, shift } from '@floating-ui/dom';
import type { Editor } from '@tiptap/core';
import * as React from 'react';
import { createPortal } from 'react-dom';

import { bodyId, type Post } from '#core/shared/model.ts';
import { Icon } from '#ui/icons.tsx';
import { useWorld, titleOf, useGlimpses } from '../library.tsx';
import { PostDot } from '../parts.tsx';
import { Link, to } from '../route.ts';
import { pictureUrl } from '../sync/files.ts';
import { Img, inSmall } from '../ui/Img.tsx';
import type { Targets } from './posts.ts';

const AFTER_MS = 400;
/** As long as the way from the link to what is said of it may take. */
const LEAVE_MS = 160;

interface Led { link: HTMLAnchorElement; /** The line of it the pointer is on, when it has more than one. */ line: DOMRect }

const lineAt = (link: HTMLElement, y: number) => [...link.getClientRects()].find(({ top, bottom }) => y >= top - 2 && y <= bottom + 2) ?? link.getBoundingClientRect();
/** Without what every address has. */
const plainly = ({ href, host, pathname }: HTMLAnchorElement) => (host ? `${host.replace(/^www\./u, '')}${pathname.replace(/\/$/u, '')}` : href.replace(/^mailto:/u, ''));

export function Lead({ editor, targets, lang }: { editor: Editor; targets: Targets; lang: string }) {
  const world = useWorld();
  const [led, setLed] = React.useState<Led | null>(null);
  const timer = React.useRef(0);
  const box = React.useRef<HTMLDivElement>(null);
  const later = (then: () => void, ms: number) => { window.clearTimeout(timer.current); timer.current = window.setTimeout(then, ms); };

  React.useEffect(() => {
    const text = editor.view.dom;
    let on: Element | null = null;
    const close = () => { window.clearTimeout(timer.current); on = null; setLed(null); };
    const over = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      const target = event.target instanceof Element ? event.target : null;
      if (target && box.current?.contains(target)) { window.clearTimeout(timer.current); on = box.current; return; }
      const link = target && text.contains(target) ? target.closest<HTMLAnchorElement>('a[href]') : null;
      if (link === on) return;
      on = link;
      // What is chosen, or being dragged over, has a bar of its own.
      if (!link || event.buttons || !editor.state.selection.empty) { later(() => setLed(null), LEAVE_MS); return; }
      const y = event.clientY;
      later(() => { if (link.isConnected) setLed({ link, line: lineAt(link, y) }); }, box.current ? LEAVE_MS : AFTER_MS);
    };
    const pressed = (event: Event) => { if (!box.current?.contains(event.target as Node)) close(); };
    document.addEventListener('pointerover', over);
    document.documentElement.addEventListener('pointerleave', close);
    document.addEventListener('pointerdown', pressed, true);
    document.addEventListener('keydown', close, true);
    document.addEventListener('scroll', close, { capture: true, passive: true });
    return () => {
      window.clearTimeout(timer.current);
      document.removeEventListener('pointerover', over);
      document.documentElement.removeEventListener('pointerleave', close);
      document.removeEventListener('pointerdown', pressed, true);
      document.removeEventListener('keydown', close, true);
      document.removeEventListener('scroll', close, { capture: true });
    };
  }, [editor]);

  React.useLayoutEffect(() => {
    const element = box.current;
    if (!led || !element) return;
    const place = () => void computePosition({ getBoundingClientRect: () => led.line }, element, { placement: 'bottom-start', strategy: 'fixed', middleware: [offset(6), flip({ padding: 12 }), shift({ padding: 8 })] })
      .then(({ x, y, placement }) => { element.style.left = `${Math.round(x)}px`; element.style.top = `${Math.round(y)}px`; element.dataset.side = placement; element.dataset.placed = ''; });
    place();
  }, [led]);

  if (!led) return null;
  const id = targets.at(led.link.href)?.id;
  const post = id && world.sync.posts.find((one) => one.id === id);
  return createPortal(
    <div ref={box} className="hang lead" onClick={() => setLed(null)}>
      {post ? <Told post={post} lang={lang} /> : (
        <a className="lead-out" href={led.link.href} target="_blank" rel="noopener noreferrer"><Icon name="link" /><span className="row-label">{plainly(led.link)}</span><Icon name="out" small /></a>
      )}
    </div>,
    document.body,
  );
}

function Told({ post, lang }: { post: Post; lang: string }) {
  const glimpse = useGlimpses()[bodyId(post, post.lang)];
  const opening = post.excerpt || glimpse?.opening;
  const picture = pictureUrl(post.shareImage || glimpse?.picture || '');
  return (
    <Link className="lead-post" to={to.post(post.id)} lang={post.lang}>
      {picture && <Img src={inSmall(picture)} alt="" referrerPolicy="no-referrer" draggable={false} />}
      <b><PostDot post={post} /><span className="row-label">{titleOf(post, lang)}</span></b>
      {opening && <p>{opening}</p>}
    </Link>
  );
}
