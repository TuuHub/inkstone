// Where a link leads, said while the pointer rests on it. Of a post here it is
// seen what it is; of anything else, its address. A press on that opens it: in
// the text a press on the link itself only puts the caret there. The number of a
// footnote says its note, all of it, so that nobody has to go to the end for it.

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
import { useRest } from './rest.ts';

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
  const { kept: led, show, box } = useRest<Led>({
    text: editor.view.dom,
    // What is chosen has a bar of its own. Where nobody writes, a link is opened by a press on it, and says itself where it leads.
    on: (target) => (editor.state.selection.empty ? target.closest<HTMLElement>(editor.isEditable ? 'a[href], .ed-reference' : '.ed-reference') : null),
    keep: (element, y) => {
      if (element instanceof HTMLAnchorElement) return { link: element, line: lineAt(element, y) };
      const note = noteOf(editor, element);
      return note && { note, line: markAt(element, y) };
    },
    beside: ({ line }) => line,
  });

  if (!led) return null;
  if ('note' in led) return createPortal(<Noted ref={box} note={led.note} lang={lang} />, document.body);
  const id = targets.at(led.link.href)?.id;
  const post = id && world.sync.posts.find((one) => one.id === id);
  return createPortal(
    <div ref={box} className="hang lead" onClick={() => show(null)}>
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
