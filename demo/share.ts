// What a chat or a feed shows when somebody passes on the address of the demo.
// Only here: whoever runs Inkstone for themselves does not advertise it.

import { join } from 'node:path';

import type { Pages } from '../src/server/app.ts';

const PICTURE = '/share.png';
const NAME = 'Inkstone';
const SAYS = 'A quiet place to write, and a way out to your own site';

const tags = (origin: string) => [
  ['name', 'description', SAYS],
  ['property', 'og:type', 'website'],
  ['property', 'og:site_name', NAME],
  ['property', 'og:title', NAME],
  ['property', 'og:description', SAYS],
  ['property', 'og:url', `${origin}/`],
  ['property', 'og:image', `${origin}${PICTURE}`],
  ['property', 'og:image:width', '2400'],
  ['property', 'og:image:height', '1260'],
  ['property', 'og:image:alt', 'The word Inkstone, its o a round inkstone with ink spreading in the water'],
  ['name', 'twitter:card', 'summary_large_image'],
].map(([kind, name, content]) => `<meta ${kind}="${name}" content="${content}" />`).join('');

/** The pages with that said in their head. A note that is handed on says its own, and is not touched. */
export function shared(pages: Pages, origin: string): Pages {
  const head = tags(origin);
  return {
    index: () => pages.index(),
    async file(path, request, headers) {
      if (path === PICTURE) return new Response(Bun.file(join(import.meta.dir, 'share.png')), { headers: { ...headers, 'Cache-Control': 'public, max-age=86400' } });
      const answer = await pages.file(path, request, headers);
      if (!answer.ok || !answer.headers.get('content-type')?.startsWith('text/html')) return answer;
      const page = (await pages.index()).replace('</head>', () => `${head}</head>`);
      return new Response(answer.headers.has('content-encoding') ? Bun.gzipSync(page) : page, { headers: answer.headers });
    },
  };
}
