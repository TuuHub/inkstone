// Where a link leads, said while the pointer rests on it. Of a post here it is
// seen what it is; of anything else, its address. A press on that opens it: in
// the text a press on the link itself only puts the caret there.

import type { Editor } from '@tiptap/core';
import { createPortal } from 'react-dom';

import { bodyId, type Post } from '#core/shared/model.ts';
import { Icon } from '#ui/icons.tsx';
import { useWorld, titleOf, useGlimpses } from '../library.tsx';
import { PostDot } from '../parts.tsx';
import { Link, to } from '../route.ts';
import { pictureUrl } from '../sync/files.ts';
import { Img, inSmall } from '../ui/Img.tsx';
import type { Targets } from './posts.ts';
import { useRest } from './rest.ts';

interface Led { link: HTMLAnchorElement; /** The line of it the pointer is on, when it has more than one. */ line: DOMRect }

const lineAt = (link: HTMLElement, y: number) => [...link.getClientRects()].find(({ top, bottom }) => y >= top - 2 && y <= bottom + 2) ?? link.getBoundingClientRect();
/** Without what every address has. */
const plainly = ({ href, host, pathname }: HTMLAnchorElement) => (host ? `${host.replace(/^www\./u, '')}${pathname.replace(/\/$/u, '')}` : href.replace(/^mailto:/u, ''));

export function Lead({ editor, targets, lang }: { editor: Editor; targets: Targets; lang: string }) {
  const world = useWorld();
  const { kept: led, show, box } = useRest<Led>({
    text: editor.view.dom,
    // What is chosen has a bar of its own.
    on: (target) => (editor.state.selection.empty ? target.closest<HTMLAnchorElement>('a[href]') : null),
    keep: (link, y) => ({ link: link as HTMLAnchorElement, line: lineAt(link, y) }),
    beside: ({ line }) => line,
  });

  if (!led) return null;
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
