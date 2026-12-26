// The picture a shared link shows: the post's cover, or one drawn by the service
// that the owner named for the site. Put in as a post is read out, so a
// change of look also reaches posts that went out before. So are the pictures of
// its tags.

import { dayIn, sharedImage } from '../shared/card.ts';
import { MAIN, NEW, type TagFields } from '../shared/model.ts';
import type { Config } from './config.ts';
import type { Published } from './release.ts';
import type { Store } from './store.ts';

export class Cards {
  constructor(private store: Store, private config: Config, private zone: (space: string) => string | undefined = () => undefined) {}

  give({ cardOver: over, ...post }: Published): Published {
    const { settings } = this.store;
    const space = this.store.get('space', this.store.get('post', post.id)?.space ?? MAIN);
    const absolute = (address = '') => (address.startsWith('/') ? new URL(address, this.config.origin).href : address);
    const [author] = post.authors ?? [];
    const [tag] = post.tags;
    const draft = post.release === 'draft';
    const texts = Object.entries(post.texts).map(([lang, text]) => {
      const image = sharedImage(space ?? {}, { cover: absolute(post.shareImage), over }, {
        title: text.title,
        site: space?.name || settings.name,
        excerpt: text.seo.description,
        author: author?.name,
        avatar: absolute(author?.avatar),
        tag: tag && (tag.names[lang] ?? tag.name),
        date: dayIn(post.publishedAt, lang, this.zone(space?.id ?? MAIN)),
        icon: absolute(settings.logo),
        accent: settings.accent,
        lang,
        // Tells caches one version from the next. A draft is a new one each time.
        ts: draft ? '' : String(Date.parse(post.updatedAt)),
      });
      return [lang, { ...text, seo: { ...text.seo, image } }];
    });
    const known = new Map(post.tags.length ? this.store.list('tag').map((tag) => [tag.slug, tag]) : []);
    const tags = post.tags.map((one) => { const { image, imageBy } = known.get(one.slug) ?? NEW.tag as unknown as TagFields; return { ...one, image: absolute(image), imageBy }; });
    return { ...post, tags, texts: Object.fromEntries(texts) };
  }
}
