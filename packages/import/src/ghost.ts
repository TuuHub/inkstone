// A Ghost export (Settings → Export). Ids and addresses stay, so comments and
// links that point at a post can go on pointing at it.

import { withPaywall } from './paywall.ts';
import type { Incoming, PictureBy, Shelf } from './shelf.ts';

interface GhostPost {
  id: string;
  title: string;
  slug: string;
  html: string | null;
  type?: string;
  status: string;
  featured?: number | boolean;
  feature_image?: string | null;
  custom_excerpt?: string | null;
  canonical_url?: string | null;
  published_at?: string | null;
  visibility?: string;
}
interface GhostUser { id: string; name: string; website?: string | null; profile_image?: string | null; bio?: string | null }
interface GhostTag { id: string; name: string; slug: string; visibility?: string; feature_image?: string | null }
interface GhostMeta { post_id: string; og_image?: string | null; feature_image_alt?: string | null; feature_image_caption?: string | null; meta_title?: string | null; meta_description?: string | null }
interface GhostData { posts?: GhostPost[]; tags?: GhostTag[]; posts_tags?: { post_id: string; tag_id: string; sort_order?: number }[]; posts_meta?: GhostMeta[]; users?: GhostUser[]; posts_authors?: { post_id: string; author_id: string; sort_order?: number }[] }

const HOME = '__GHOST_URL__';

/** What is written under a cover, and whose picture it says it is. */
export function readCaption(html: string | null | undefined): { caption: string; by: PictureBy | null } {
  const said = new DOMParser().parseFromString(html ?? '', 'text/html').body;
  const caption = said.textContent.replace(/\s+/gu, ' ').trim().slice(0, 1000);
  const link = said.querySelector<HTMLAnchorElement>('a[href^="http"]');
  // `Photo by <a …>Ada</a> / <a …>Unsplash</a>` names Ada and says no more.
  const credit = /^(?:photo(?:graph)?|image|picture)?\s*(?:by|©|credit)|^(?:摄影|攝影|图片|圖片|来源|來源|图源|圖源)/iu.test(caption);
  if (!credit) return { caption, by: null };
  const name = (link?.textContent ?? caption.replace(/^[^:：]*[:：]\s*/u, '')).trim().slice(0, 200);
  return name ? { caption: '', by: { name, url: link?.href ?? '' } } : { caption, by: null };
}

/**
 * Ghost has no languages. A post tagged `#en:original-slug` (an internal tag) is
 * the English of that one. `#unlisted` keeps a post out of lists.
 */
export function readGhost(text: string): Shelf {
  const file = JSON.parse(text) as { db?: { data?: GhostData }[]; data?: GhostData };
  const data = file.db?.[0]?.data ?? file.data;
  if (!data?.posts) throw new Error('not a Ghost export');
  const tags = new Map((data.tags ?? []).map((tag) => [tag.id, tag]));
  const tagsOf = new Map<string, GhostTag[]>();
  for (const link of [...(data.posts_tags ?? [])].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))) {
    const tag = tags.get(link.tag_id);
    if (tag) tagsOf.set(link.post_id, [...(tagsOf.get(link.post_id) ?? []), tag]);
  }
  const people = new Map((data.users ?? []).map((user) => [user.id, user]));
  const byPost = new Map<string, string[]>();
  for (const link of [...(data.posts_authors ?? [])].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))) {
    const name = people.get(link.author_id)?.name;
    if (name) byPost.set(link.post_id, [...(byPost.get(link.post_id) ?? []), name]);
  }
  const metas = new Map((data.posts_meta ?? []).map((meta) => [meta.post_id, meta]));
  const posts = data.posts.filter(({ type = 'post', html }) => type === 'post' || (type === 'page' && html)).map((post): Incoming => {
    const meta = metas.get(post.id);
    const mine = tagsOf.get(post.id) ?? [];
    const { visibility = 'public' } = post;
    const paywall = visibility === 'public' ? undefined : visibility === 'members' ? 'members' : 'paid';
    const closed = /<!--\s*kg-gated-block:begin[^<>]*nonMember:false/u.test(post.html ?? '');
    const translation = mine.map((tag) => tag.name.match(/^#([a-z]{2,3}(?:-[a-z0-9]+)?):(\S+)$/iu)).find(Boolean);
    // What Ghost knows of a picture, it knows of the one on top of the page.
    const known = meta?.og_image && meta.og_image !== post.feature_image ? undefined : meta;
    const { caption, by } = readCaption(known?.feature_image_caption);
    return {
      id: post.id,
      // What it calls a post without a title.
      title: post.title === '(Untitled)' ? '' : post.title,
      slug: /^untitled(?:-\d+)?$/u.test(post.slug) && post.title === '(Untitled)' ? '' : post.slug,
      address: `${HOME}/${post.slug}/`,
      authors: byPost.get(post.id) ?? [],
      closed,
      ...(paywall ? { paywall } : {}),
      html: withPaywall(post.html ?? '', Boolean(paywall)),
      excerpt: post.custom_excerpt ?? '',
      seoTitle: meta?.meta_title ?? '',
      seoDescription: meta?.meta_description ?? '',
      canonical: post.canonical_url ?? '',
      page: post.type === 'page',
      featured: Boolean(post.featured),
      unlisted: mine.some((tag) => tag.name.toLowerCase() === '#unlisted'),
      tags: mine.filter((tag) => tag.visibility !== 'internal' && !tag.name.startsWith('#')).map(({ name, slug, feature_image: image }) => ({ name, slug, ...(image ? { image } : {}) })),
      cover: { src: meta?.og_image || post.feature_image || '', alt: known?.feature_image_alt ?? '', caption, by },
      publishedAt: post.published_at ?? null,
      live: post.status === 'published' && !closed,
      translates: translation ? { lang: translation[1]!.toLowerCase(), slug: translation[2]! } : null,
    };
  });
  const wrote = new Set(posts.flatMap(({ authors }) => authors));
  return {
    from: ['Ghost'], posts, home: text.includes(HOME) ? HOME : null, files: new Map(),
    people: [...people.values()].filter(({ name }) => wrote.has(name)).map(({ name, website, profile_image: avatar, bio }) => ({ name, url: website ?? '', avatar: avatar ?? '', bio: bio ?? '' })),
    keeps: ['images', 'media', 'files'].map((kind) => `${HOME}/content/${kind}/`),
    left: { pages: data.posts.filter(({ type, html }) => type === 'page' && !html).length, comments: 0 },
  };
}
