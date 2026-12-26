// Where a link leads, said while the pointer rests on it. Of a post here it is
// seen what it is; of anything else, its address. A press on that opens it: in
// the text a press on the link itself only puts the caret there. The number of a
// footnote says its note, all of it, so that nobody has to go to the end for it.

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
import { noteFor } from './Lint.ts';
import type { Targets } from './posts.ts';

const AFTER_MS = 400;
/** As long as the way from the link to what is said of it may take. */
const LEAVE_MS = 160;

/** The line is the one the pointer is on, where a link has more than one. */
type Led = { line: DOMRect } & ({ link: HTMLAnchorElement } | { note: HTMLElement });

const lineAt = (link: HTMLElement, y: number) => [...link.getClientRects()].find(({ top, bottom }) => y >= top - 2 && y <= bottom + 2) ?? link.getBoundingClientRect();
/** Around the number that is drawn for a mark, which has no height of its own. */
const markAt = (mark: HTMLElement, y: number) => { const line = lineAt(mark, y); return line.height ? line : new DOMRect(line.x, line.y - 20, line.width, 24); };
/** Without what every address has. */
const plainly = ({ href, host, pathname }: HTMLAnchorElement) => (host ? `${host.replace(/^www\./u, '')}${pathname.replace(/\/$/u, '')}` : href.replace(/^mailto:/u, ''));

/** The note of a mark as it stands in the text, without its number and what is only there for whoever writes. */
function noteOf({ state, view }: Editor, mark: Element): HTMLElement | null {
  const at = noteFor(state.doc, view.posAtDOM(mark, 0));
  const written = at === null ? null : view.nodeDOM(at);
  if (!(written instanceof HTMLElement)) return null;
  const copy = written.cloneNode(true) as HTMLElement;
  for (const extra of copy.querySelectorAll('.ed-note-label, .ProseMirror-widget, .ProseMirror-trailingBreak, .ProseMirror-separator')) extra.remove();
  if (!copy.textContent!.trim() && !copy.querySelector('img')) return null;
  for (const link of copy.querySelectorAll('a')) { link.target = '_blank'; link.rel = 'noopener noreferrer'; }
  const note = document.createElement('p');
  note.append(...copy.childNodes);
  return note;
}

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
      // Where nobody writes, a link is opened by a press on it, and says itself where it leads.
      const found = target && text.contains(target) ? target.closest<HTMLElement>(editor.isEditable ? 'a[href], .ed-reference' : '.ed-reference') : null;
      if (found === on) return;
      on = found;
      // What is chosen, or being dragged over, has a bar of its own.
      if (!found || event.buttons || !editor.state.selection.empty) { later(() => setLed(null), LEAVE_MS); return; }
      const y = event.clientY;
      later(() => {
        if (!found.isConnected) return;
        if (found instanceof HTMLAnchorElement) { setLed({ link: found, line: lineAt(found, y) }); return; }
        const note = noteOf(editor, found);
        setLed(note && { note, line: markAt(found, y) });
      }, box.current ? LEAVE_MS : AFTER_MS);
    };
    const elsewhere = (event: Event) => { if (!box.current?.contains(event.target as Node)) close(); };
    document.addEventListener('pointerover', over);
    document.documentElement.addEventListener('pointerleave', close);
    document.addEventListener('pointerdown', elsewhere, true);
    document.addEventListener('keydown', close, true);
    document.addEventListener('scroll', elsewhere, { capture: true, passive: true });
    return () => {
      window.clearTimeout(timer.current);
      document.removeEventListener('pointerover', over);
      document.documentElement.removeEventListener('pointerleave', close);
      document.removeEventListener('pointerdown', elsewhere, true);
      document.removeEventListener('keydown', close, true);
      document.removeEventListener('scroll', elsewhere, { capture: true });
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
  if ('note' in led) return createPortal(<Noted ref={box} note={led.note} lang={lang} />, document.body);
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

function Noted({ ref, note, lang }: { ref: React.Ref<HTMLDivElement>; note: HTMLElement; lang: string }) {
  const place = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => { place.current!.replaceChildren(note); }, [note]);
  return <div ref={ref} className="hang lead" role="note"><div ref={place} className="prose lead-note" lang={lang} dir="auto" /></div>;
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
