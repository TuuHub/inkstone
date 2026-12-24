// What a search engine, a chat or a feed is told about the demo: what it is
// called, what it is, and the manual as text, a page for each language.
// Only here: whoever runs Inkstone for themselves does not advertise it, and
// their pages ask to be left out.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { Pages } from '#core/server/app.ts';
import { readDoc, SHELF, type Doc } from '../src/client/docs.ts';
import { AS_IT_IS } from '#core/server/reader.ts';
import { keysOn } from '#ui/keys.ts';
import { zh } from '#core/shared/words/zh.ts';
import { drawDoc } from './page.tsx';

type Tongue = 'en' | 'zh';
const PICTURE = '/share.png';
const NAME = 'Inkstone';
const MAKER = { '@type': 'Organization', name: 'TuuHub', url: 'https://tuuhub.com' };
const SAYS: Record<Tongue, { title: string; about: string; docs: string }> = {
  en: {
    title: 'Inkstone - Writing app for notes, blogs and papers',
    about: 'Where writing begins. Your blog and knowledge base in one: write notes, posts and papers, and publish them to your own site. Write alone, or with others and AI agents, also offline. Serverless on Cloudflare or on your own server.',
    docs: 'Inkstone docs',
  },
  zh: {
    title: 'Inkstone - 笔记、博客与论文写作工具',
    about: '随心记下，随手发布。博客与知识库，合而为一：写笔记、文章和论文，发布到自己的网站。独自写，也可与他人、AI 同写，离线也能写。可以无服务器部署在 Cloudflare，也可以放在自己的服务器上。',
    docs: 'Inkstone 文档',
  },
};

const quote = (text: string) => text.replace(/[&<>"]/gu, (letter) => `&#${letter.charCodeAt(0)};`);
const named = (name: string, tongue: Tongue) => (tongue === 'zh' && Object.hasOwn(zh, name) ? zh[name as keyof typeof zh] : name).replace(/@\w+$/u, '');

// --- The manual ---------------------------------------------------------------------

const FOLDER = join(import.meta.dir, '../src/manual');
const IDS = SHELF.flatMap(({ docs }) => docs.map(([id]) => id)).filter((id) => existsSync(join(FOLDER, 'en', `${id}.md`)));
/** English has the short address, which is also the one for whoever has no language of their own. */
const pathOf = (id: string, tongue: Tongue) => (tongue === 'zh' ? `/docs/zh/${id}` : `/docs/${id}`);

/** Its first words, as many whole sentences as fit under a result, or what is in it where it begins with a heading. */
function openingOf({ title, parts }: Doc, tongue: Tongue): string {
  const text = parts[0]?.text.trim();
  if (!text) return `${title}${tongue === 'zh' ? '：' : ': '}${parts.slice(1).map(({ name }) => name).join(tongue === 'zh' ? '、' : ', ')}`;
  // Han characters are twice as wide.
  const most = tongue === 'zh' ? 80 : 160;
  let said = '';
  for (const sentence of text.replace(/\s+/gu, ' ').match(/.+?(?:[.!?:](?=\s|$)|[。！？：]|$)/gu) ?? []) { if (said && said.length + sentence.length > most) break; said += sentence; }
  return said.replace(/[:：]$/u, '');
}

// --- What each page says ----------------------------------------------------------------

interface Told { tongue: Tongue; title: string; about: string; /** Where it is found, null where it is not to be. */ at: string | null; more: string; body: string }

function teller(origin: string): (path: string, tongue: Tongue, mac?: boolean) => Told {
  const read = new Map<string, Doc>();
  const docOf = (id: string, tongue: Tongue, mac = false): Doc => {
    const key = `${tongue}/${id}${mac ? '/mac' : ''}`;
    const doc = read.get(key) ?? readDoc(readFileSync(join(FOLDER, tongue, `${id}.md`), 'utf8'), { origin, keys: (text) => keysOn(mac, text) });
    read.set(key, doc);
    return doc;
  };
  const facts = (...all: object[]) => `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': all }).replaceAll('<', '\\u003c')}</script>`;
  const site = { '@type': 'WebSite', '@id': `${origin}/#site`, name: NAME, url: `${origin}/`, inLanguage: ['en', 'zh'], publisher: MAKER };

  return (path, usual, mac) => {
    const [, asked, name = 'start'] = /^\/docs(?:\/(en|zh)(?=\/))?(?:\/([\w-]+))?\/?$/u.exec(path) ?? [];
    const tongue = (asked as Tongue | undefined) ?? usual;
    const { docs } = SAYS[tongue];
    if (path.startsWith('/docs') && IDS.includes(name)) {
      const doc = docOf(name, tongue, mac);
      const about = openingOf(doc, tongue);
      const at = `${origin}${pathOf(name, tongue)}`;
      const other = (['en', 'zh'] as const).map((one) => `<link rel="alternate" hreflang="${one}" href="${origin}${pathOf(name, one)}" />`).join('');
      return {
        tongue, title: `${doc.title} - ${docs}`, about, at,
        more: `${other}<link rel="alternate" hreflang="x-default" href="${origin}${pathOf(name, 'en')}" />${facts(site,
          { '@type': 'TechArticle', headline: doc.title, description: about, inLanguage: tongue, url: at, image: `${origin}${PICTURE}`, isPartOf: { '@id': site['@id'] }, author: MAKER, publisher: MAKER },
          { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: docs, item: `${origin}${pathOf('start', tongue)}` }, { '@type': 'ListItem', position: 2, name: doc.title, item: at }] })}`,
        body: `<div id="root">${drawDoc({
          id: name, tongue, doc, pathOf: (id) => pathOf(id, tongue),
          groups: SHELF.map((group) => ({ name: named(group.name, tongue), docs: group.docs.filter(([id]) => IDS.includes(id)).map(([id, label, icon]) => [id, named(label, tongue), icon]) })),
          words: { docs: named('Docs', tongue), all: docs, more: named('More', tongue), search: named('Search', tongue), edit: named('Edit@text', tongue) },
        })}</div>`,
      };
    }
    const { title, about } = SAYS[tongue];
    const links = IDS.map((id) => `<li><a href="${pathOf(id, tongue)}">${quote(docOf(id, tongue).title)}</a></li>`).join('');
    return {
      tongue, title, about, at: path === '/' ? `${origin}/` : null,
      more: path === '/' ? facts(site, {
        '@type': 'WebApplication', name: NAME, url: `${origin}/`, description: about, image: `${origin}${PICTURE}`, applicationCategory: 'Writing app', operatingSystem: 'Any', browserRequirements: 'JavaScript',
        offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD' }, publisher: MAKER,
      }) : '',
      body: `<div id="root"></div>${path === '/' ? `<noscript><h1>${quote(title)}</h1><p>${quote(about)}</p><ul>${links}</ul></noscript>` : ''}`,
    };
  };
}

const headOf = ({ title, about, at, more }: Told, origin: string) => [
  ['name', 'description', about],
  ['property', 'og:type', 'website'],
  ['property', 'og:site_name', NAME],
  ['property', 'og:title', title],
  ['property', 'og:description', about],
  ['property', 'og:url', at ?? `${origin}/`],
  ['property', 'og:image', `${origin}${PICTURE}`],
  ['property', 'og:image:width', '2400'],
  ['property', 'og:image:height', '1260'],
  ['property', 'og:image:alt', 'The word Inkstone, its o a round inkstone with ink spreading in the water'],
  ['name', 'twitter:card', 'summary_large_image'],
].map(([kind, name, content]) => `<meta ${kind}="${name}" content="${quote(content!)}" />`).join('') + (at ? `<link rel="canonical" href="${at}" />` : '') + more;

/** The language somebody reads, English where they do not say. */
export const tongueOf = (request: Request): Tongue => (/\b(?:zh|en)\b/iu.exec(request.headers.get('accept-language') ?? '')?.[0].toLowerCase() === 'zh' ? 'zh' : 'en');

const robots = (origin: string) => `User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap.xml\n`;
const sitemap = (origin: string) => {
  const page = (id: string, tongue: Tongue) => `<url><loc>${origin}${pathOf(id, tongue)}</loc>${(['en', 'zh'] as const).map((one) => `<xhtml:link rel="alternate" hreflang="${one}" href="${origin}${pathOf(id, one)}"/>`).join('')}</url>`;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml"><url><loc>${origin}/</loc></url>${IDS.flatMap((id) => [page(id, 'en'), page(id, 'zh')]).join('')}</urlset>\n`;
};
/** The manual takes a small part of the app, which is asked for at once. The rest is not, and is none of a reader's business. */
const forReading = (page: string) => {
  const reader = /"(\/assets\/reader-[\w-]+\.js)"/u.exec(page)?.[1];
  return page.replace(/<link rel="(?:prefetch|later)"[^>]*>\s*/gu, '').replace('</head>', reader ? `<link rel="modulepreload" crossorigin href="${reader}" /></head>` : '</head>');
};
/** For language models, which rather read a list than a page. */
const llms = (origin: string, tell: (path: string, tongue: Tongue) => Told) => `# ${NAME}\n\n> ${SAYS.en.about}\n\n## Docs\n\n${IDS.map((id) => { const { title, about } = tell(pathOf(id, 'en'), 'en'); return `- [${title.replace(` - ${SAYS.en.docs}`, '')}](${origin}${pathOf(id, 'en')}): ${about}`; }).join('\n')}\n`;

/** The pages with that said in them. A note that is handed on says its own, and is not touched. */
export function shared(pages: Pages, origin: string): Pages {
  const tell = teller(origin);
  const plain: Record<string, [type: string, () => string]> = {
    '/robots.txt': ['text/plain', () => robots(origin)],
    '/sitemap.xml': ['application/xml', () => sitemap(origin)],
    '/llms.txt': ['text/plain', () => llms(origin, tell)],
  };
  return {
    index: () => pages.index(),
    async file(path, request, headers) {
      if (path === PICTURE) return new Response(Bun.file(join(import.meta.dir, 'share.png')), { headers: { ...headers, 'Cache-Control': 'public, max-age=86400' } });
      const file = plain[path];
      if (file) return new Response(file[1](), { headers: { ...headers, 'Content-Type': `${file[0]}; charset=utf-8`, 'Cache-Control': 'public, max-age=3600' } });
      const answer = await pages.file(path, request, headers);
      if (!answer.ok || !answer.headers.get('content-type')?.startsWith('text/html')) return answer;
      const told = tell(path, tongueOf(request), /Mac|iPhone|iPad/u.test(request.headers.get('user-agent') ?? ''));
      const index = await pages.index();
      const page = (path.startsWith('/docs') && told.at ? forReading(index) : index)
        .replace(/<html lang="[^"]*"/u, `<html lang="${told.tongue}"`)
        .replace(/<title>[^<]*<\/title>/u, () => `<title>${quote(told.title)}</title>`)
        .replace(/<meta name="robots"[^>]*>/u, (tag) => (told.at ? '<meta name="robots" content="index, follow, max-image-preview:large" />' : tag))
        // Cloudflare would otherwise load them itself, later: the theme then comes after the first paint.
        .replaceAll('<script', `<script ${AS_IT_IS}`)
        .replace('</head>', () => `${headOf(told, origin)}</head>`)
        .replace('<div id="root"></div>', () => told.body);
      const out = new Headers(answer.headers);
      out.append('Vary', 'Accept-Language');
      return new Response(answer.headers.has('content-encoding') ? Bun.gzipSync(page) : page, { headers: out });
    },
  };
}
