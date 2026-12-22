import * as React from 'react';

import type { Post } from '../shared/model.ts';
import { newPost } from './actions.ts';
import { Icon } from './icons.tsx';
import { titleOf, usePosts, useTags, useWorld } from './library.tsx';
import { Head, PostDot } from './parts.tsx';
import { Link } from './route.ts';
import { ago, Button, day } from './ui/ui.tsx';

const FILTERS = [
  { id: 'all', name: '全部', keep: (post: Post) => !post.archivedAt },
  { id: 'draft', name: '草稿', keep: (post: Post) => !post.archivedAt && !post.live },
  { id: 'live', name: '已发布', keep: (post: Post) => !post.archivedAt && Boolean(post.live) },
  { id: 'unlisted', name: '不公开', keep: (post: Post) => !post.archivedAt && post.visibility === 'unlisted' },
  { id: 'archived', name: '归档', keep: (post: Post) => Boolean(post.archivedAt) },
];

function Row({ post, tags }: { post: Post; tags: Map<string, string> }) {
  const { library } = useWorld();
  const other = library.languages.find((lang) => lang !== post.lang && post[`title:${lang}`]);
  return (
    <li>
      <Link to={`/p/${post.id}`} className="post-row">
        <PostDot post={post} />
        <span className="post-title">
          <span>{titleOf(post)}</span>
          {other && <span className="post-other" lang={other}>{post[`title:${other}`]}</span>}
        </span>
        {post.featured && <Icon name="pin" size={14} />}
        {post.visibility === 'unlisted' && <Icon name="hidden" size={14} />}
        <span className="post-tags">{post.tags.map((id) => tags.get(id)).filter(Boolean).slice(0, 3).join('，')}</span>
        <time>{post.live ? day(post.publishedAt!) : ago(post.updatedAt)}</time>
      </Link>
    </li>
  );
}

export function Posts({ sideOpen }: { sideOpen: boolean }) {
  const world = useWorld();
  const posts = usePosts();
  const tags = useTags();
  const [filter, setFilter] = React.useState('all');
  const names = React.useMemo(() => new Map(tags.map((tag) => [tag.id, tag.name])), [tags]);
  const { keep } = FILTERS.find((entry) => entry.id === filter)!;
  // Drafts first by when they were touched, then what is out by when it came out.
  const shown = posts.filter(keep).sort((a, b) => Number(Boolean(a.live)) - Number(Boolean(b.live))
    || (a.live ? (b.publishedAt ?? '').localeCompare(a.publishedAt ?? '') : b.updatedAt.localeCompare(a.updatedAt)));
  return (
    <>
      <Head sideOpen={sideOpen}>
        <h1 className="head-title">文章</h1>
        <div className="tabs" role="group" aria-label="看哪些">
          {FILTERS.map((entry) => {
            const count = posts.filter(entry.keep).length;
            if (!count && entry.id !== 'all' && entry.id !== filter) return null;
            return <button key={entry.id} type="button" aria-pressed={filter === entry.id} onClick={() => setFilter(entry.id)}>{entry.name}</button>;
          })}
        </div>
        <span className="head-space" />
        <Button icon="compose" kind="plain" onClick={() => newPost(world)}>新文章</Button>
      </Head>
      <div className="scroll">
        {shown.length ? <ul className="post-list">{shown.map((post) => <Row key={post.id} post={post} tags={names} />)}</ul> : (
          <div className="blank">
            <p>这里还没有文章</p>
            <Button kind="main" onClick={() => newPost(world)}>写第一篇</Button>
            <Link to="/settings">或者从 Ghost 导入</Link>
          </div>
        )}
      </div>
    </>
  );
}
