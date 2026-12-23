// A space that somebody puts in order: its table of contents. Everything in it
// has its number and stands under what it belongs to, and is dragged to where
// it should be.

import type { CSSProperties } from 'react';

import { tellsState, type Post, type Space } from '#core/shared/model.ts';
import { t } from '#core/shared/words.ts';
import { postMenu } from './actions.ts';
import { Icon } from '#ui/icons.tsx';
import { titleOf, usePosts, useWorld } from './library.tsx';
import { Dot, useStanding, useStandingWords } from './parts.tsx';
import { Link, to } from './route.ts';
import { rowKeys } from './shortcuts.ts';
import { byHeight, drag, notesIn, place, useDrop } from './spaces.tsx';
import { openMenu } from '#ui/Over.tsx';
import { Button, Menu, Pop } from './ui/ui.tsx';
import { useNeeds, Waiting } from './Waiting.tsx';

export function Contents({ space, under = '', number = '', depth = 0 }: { space: Space; under?: string; number?: string; depth?: number }) {
  const posts = usePosts();
  const here = notesIn(posts, space.id, under);
  if (!here.length) return null;
  return (
    <ol className="contents">
      {here.map((post, index) => {
        const mine = `${number}${index + 1}`;
        return (
          <li key={post.id}>
            <Chapter post={post} space={space} number={mine} depth={depth} />
            <Contents space={space} under={post.id} number={`${mine}.`} depth={depth + 1} />
          </li>
        );
      })}
    </ol>
  );
}

function Chapter({ post, space, number, depth }: { post: Post; space: Space; number: string; depth: number }) {
  const world = useWorld();
  const standing = useStanding(post);
  const words = useStandingWords(post);
  const needs = useNeeds().get(post.id) ?? [];
  const drop = useDrop((id, where) => place(world, id, post, where), byHeight);
  return (
    <div className="entry chapter" style={{ '--depth': depth } as CSSProperties} {...drop} {...rowKeys(() => postMenu(world, post), titleOf(post))} onContextMenu={(event) => openMenu(event, postMenu(world, post), titleOf(post))}>
      <span className="chapter-number">{number}</span>
      <h3 className="entry-title">
        <Link to={to.post(post.id)} lang={post.lang} onDragStart={(event) => drag(event, post)}>{titleOf(post)}</Link>
        {post.visibility === 'page' && <span className="entry-mark" title={t('Page')}><Icon name="file" size={14} /></span>}
        {post.visibility === 'unlisted' && <span className="entry-mark" title={t('Unlisted')}><Icon name="hidden" size={14} /></span>}
        {post.shared && <span className="entry-mark" title={t('Shared')}><Icon name="link" size={14} /></span>}
      </h3>
      <div className="entry-foot">
        <Waiting post={post} needs={needs} known={standing === 'news'} />
        {/* Out and settled is how it should be, and its mark says enough. */}
        {tellsState(space) && <span className="entry-state" data-state={standing} title={words}><Dot state={standing} />{standing !== 'live' && <span>{words}</span>}</span>}
      </div>
      <span className="entry-more">
        <Pop label={titleOf(post)} placement="bottom-end" button={(props) => <Button icon="more" label={t('More')} {...props} />}>
          {(close) => <Menu items={postMenu(world, post)} onDone={close} />}
        </Pop>
      </span>
    </div>
  );
}
