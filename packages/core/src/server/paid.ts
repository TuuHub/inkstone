// A text that goes on below a paywall goes out as its beginning, with all of it
// put by in one place, `paid`. So whatever hands a text on and has never heard
// of paywalls hands on only what everybody may read.

import type { Post } from '../shared/model.ts';
import type { Published, PublishedText } from './release.ts';

/** Who can read all of a post. */
export type Access = 'public' | Post['paywall'];
export const accessOf = ({ paywall }: Pick<Post, 'paywall'>, texts: Published['texts']): Access => (Object.values(texts).some(({ paid }) => paid) ? paywall : 'public');

/** A text with every word of it. */
export const allOf = ({ paid, ...text }: PublishedText): PublishedText => ({ ...text, ...paid });
/** The same of a post, for those who write it. */
export const opened = (post: Published): Published => ({ ...post, texts: Object.fromEntries(Object.entries(post.texts).map(([lang, text]) => [lang, allOf(text)])) });
