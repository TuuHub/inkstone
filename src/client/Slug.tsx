import type * as React from 'react';

import { SLUG, slugFor, type Post } from '#core/shared/model.ts';
import { t } from '#core/shared/words.ts';
import { publicUrl, usePosts, useWorld } from './library.tsx';
import { Line } from './parts.tsx';
import { Button } from './ui/ui.tsx';

/** The last part of a post's address. What comes before it is the space's to say, so it stands there and cannot be typed in. */
export function Slug({ post, className, label = t('Address'), whole = false, children }: {
  post: Post;
  className: string;
  label?: string;
  /** With the name of the site in front. */
  whole?: boolean;
  /** Its sign. */
  children?: React.ReactNode;
}) {
  const world = useWorld();
  const posts = usePosts();
  const set = (slug: string) => world.sync.update('post', post.id, { slug });
  const read = (raw: string) => {
    const text = raw.replace(/\/+$/u, '').replace(/^.*\//u, '').toLowerCase().replace(/\s+/gu, '-');
    if (text && !SLUG.test(text)) return { bad: t('Only lowercase letters, numbers and hyphens') };
    if (text && posts.some((other) => other.id !== post.id && other.slug === text)) return { bad: t('Taken') };
    return { good: text };
  };
  const offer = post.title.trim() ? slugFor(post, posts) : '';
  const [before = ''] = publicUrl(world, { ...post, slug: '{slug}' }).split(encodeURIComponent('{slug}'));
  const fixed = decodeURI(before).replace(whole ? /^https?:\/\//u : /^https?:\/\/[^/]*/u, '');
  return (
    <label className={className}>
      {children}
      <Line label={label} prefix={fixed} value={post.slug} placeholder={offer || t('Address')} check={read} onSave={set} />
      {!post.slug && offer && <Button className="prop-use" onClick={() => set(offer)}>{t('Use this')}</Button>}
    </label>
  );
}

/** What becomes of the address that readers had until now. */
export function Moved({ post }: { post: Post }) {
  const world = useWorld();
  if (!post.live || post.live.fields.slug === post.slug) return null;
  // Pages of this server lead on by themselves.
  const own = publicUrl(world, post).startsWith(`${world.library.origin}/read/`);
  return <p className="prop-note">{t(own ? 'Old links redirect here' : 'The site has to redirect the old address')}</p>;
}
