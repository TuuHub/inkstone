// What every package for a site begins with: the shape of a post as Inkstone
// gives it, and how to ask for one. Bundled into each of them,
// and like them under the MIT licence in their folders.

/** A post in one language. */
export interface Text {
  title: string;
  excerpt: string;
  /** For the page's head. `image` is the cover, or one that was drawn. */
  seo: { title: string; description: string; image?: string };
  html: string;
  markdown: string;
  words: number;
  /** Where readers find it, as set in Inkstone. */
  url: string | null;
}
export interface Post {
  release: string;
  id: string;
  slug: string;
  visibility: 'public' | 'unlisted';
  featured: boolean;
  authors: { name: string; url: string; avatar: string; bio: string }[];
  tags: { slug: string; name: string; names: Record<string, string> }[];
  shareImage: string;
  shareImageAlt: string;
  shareImageCaption: string;
  shareImageBy: { name: string; url: string } | null;
  canonical: string;
  noindex: boolean;
  comments: string;
  publishedAt: string;
  updatedAt: string;
  /** The language it was written in. */
  lang: string;
  texts: Record<string, Text>;
}

/** Asks the site API. Not being there is an answer, anything else that went wrong is not. */
export function reach(url: string, key: string) {
  const { href, origin } = new URL(url.endsWith('/') ? url : `${url}/`);
  return {
    origin,
    ask: async (path: string, init?: RequestInit): Promise<Response> => {
      const response = await fetch(new URL(`api/site/${path}`, href), { ...init, headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(30_000) });
      if (response.status === 401) throw new Error('Inkstone does not know this site key');
      if (!response.ok && response.status !== 404) throw new Error(`Inkstone answered ${response.status}`);
      return response;
    },
  };
}

/** Keeps a draft in Inkstone's frame up with what is being written. */
export const following = (origin: string): string =>
  `<script>addEventListener('message',(event)=>{if(event.origin===${JSON.stringify(origin)}&&event.data==='inkstone:changed')location.reload()});parent.postMessage('inkstone:ready',${JSON.stringify(origin)})</script>`;
