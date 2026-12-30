// A space that somebody puts in order: its table of contents. Everything in it
// has its number and stands under what it belongs to, and is dragged to where
// it should be.

import type { CSSProperties } from 'react';

import { tellsState, type Post, type Space } from '#core/shared/model.ts';
import { t } from '#core/shared/words.ts';
import { Icon } from '#ui/icons.tsx';
import { titleOf, usePosts, useWorld } from './library.tsx';
import { StandingMark, useStanding } from './parts.tsx';
import { Link, to } from './route.ts';
import { rowMenu, usePostRow, useRowLabel } from './rows.ts';
import { byHeight, drag, notesIn, place, useDrop } from './spaces.tsx';
import { Button, Menu, Pop, signOf } from './ui/ui.tsx';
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
  const needs = useNeeds().get(post.id) ?? [];
  const drop = useDrop((ids, where) => void place(world, ids, post, where), byHeight);
  const does = usePostRow(post);
  const label = useRowLabel(post);
  return (
    <div className="entry chapter" style={{ '--depth': depth } as CSSProperties} {...drop} {...does}>
      <span className="chapter-number">{number}</span>
      <h3 className="entry-title">
        <Link data-over data-whole to={to.post(post.id)} lang={post.lang} onDragStart={(event) => drag(event, post)}>{titleOf(post)}</Link>
        {post.visibility === 'page' && <span className="entry-mark" {...signOf(t('Page'))}><Icon name="file" /></span>}
        {post.visibility === 'unlisted' && <span className="entry-mark" {...signOf(t('Unlisted'))}><Icon name="hidden" /></span>}
        {post.shared && <span className="entry-mark" {...signOf(t('Shared'))}><Icon name="link" /></span>}
      </h3>
      <div className="entry-foot">
        <Waiting post={post} needs={needs} known={standing === 'news'} />
        {tellsState(space) && <StandingMark post={post} known={standing === 'live'} />}
      </div>
      <span className="entry-more">
        <Pop label={label} placement="bottom-end" button={(props) => <Button icon="more" label={t('More')} {...props} />}>
          {(close) => <Menu items={rowMenu(world, post)} onDone={close} />}
        </Pop>
      </span>
    </div>
  );
}
