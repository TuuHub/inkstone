// What a search engine, a chat or a feed is told about the demo: what it is
// called, what it is, and the manual as text, a page for each language.
// Only here: whoever runs Inkstone for themselves does not advertise it, and
// their pages ask to be left out.

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { Pages } from '#core/server/app.ts';
import { readDoc, SHELF, TOLD, type Doc } from '../src/client/docs.ts';
import { AS_IT_IS } from '#core/server/reader.ts';
import { codeHtml } from '#core/shared/text/code.ts';
import { keysOn } from '#ui/keys.ts';
import { zh } from '#core/shared/words/zh.ts';
import { firstOf, tellIn, TONGUES, type Tongue, type Words } from '#core/shared/words.ts';
import { openFirst } from './first.ts';
import { openFront } from './landing/front.ts';
import { drawDoc, drawPolicy } from './page.tsx';

/** Where the app draws itself. */
const ROOT = '<div id="root"></div>';
const PICTURE = '/share.png';
const NAME = 'Inkstone';
const MAKER = { '@type': 'Organization', name: 'TuuHub', url: 'https://tuuhub.com' };
const SAYS: Record<Tongue, { title: string; about: string; docs: string }> = {
  en: {
    title: 'Inkstone - Writing app for notes, blogs and papers',
    about: 'Where writing begins. Notes, posts and papers for your own site or knowledge base. Write with friends, with AI agents, for the world, also offline. Serverless on Cloudflare or on your own server.',
    docs: 'Inkstone docs',
  },
  zh: {
    title: 'Inkstone - 笔记、博客与论文写作工具',
    about: '随心记下，随手发布。写笔记、文章和论文，存为知识库，或发布到自己的网站。和喜欢的人写，和 AI Agent 写，写给全世界，离线也能写。可以无服务器部署在 Cloudflare，也可以放在自己的服务器上。',
    docs: 'Inkstone 文档',
  },
  ja: {
    title: 'Inkstone - ノート、ブログ、論文のための執筆アプリ',
    about: '思うままに書き、そのまま届ける。ノート、記事、論文を書いて、自分のサイトやナレッジベースに。仲間とも、AIエージェントとも一緒に書けて、オフラインでも使えます。Cloudflareでサーバーレスに、または自分のサーバーで。',
    docs: 'Inkstoneドキュメント',
  },
};

const quote = (text: string) => text.replace(/[&<>"]/gu, (letter) => `&#${letter.charCodeAt(0)};`);
/** A name of the interface, or one that is the same everywhere, such as Astro. */
const named = (name: string, tongue: Tongue) => (Object.hasOwn(zh, name) ? tellIn(tongue)(name as Words) : name);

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

// --- The privacy policy -------------------------------------------------------------------

/** Of this site alone: whoever runs Inkstone for themselves has their own to say. */
const POLICY = /^\/privacy(?:\/(en|zh|ja))?\/?$/u;
const policyOf = (tongue: string) => `/privacy/${tongue}`;
const ABOUT_POLICY: Record<Tongue, string> = {
  en: 'What the Inkstone demo keeps, for how long, and which services are involved.',
  zh: 'Inkstone 演示站保存什么、保存多久，以及涉及哪些服务。',
  ja: 'Inkstoneのデモが保存する内容、保存期間、関係する外部サービスについて。',
};

// --- What each page says ----------------------------------------------------------------

interface Told { tongue: Tongue; /** The address does not say the language, so it is the one the browser asked for. */ guessed?: boolean; title: string; about: string; /** Where it is found, null where it is not to be. */ at: string | null; more: string; body: string }

function teller(origin: string): (path: string, tongue: Tongue, mac?: boolean) => Told {
  const read = new Map<string, Doc>();
  const docOf = (id: string, tongue: Tongue, mac = false, around = tongue): Doc => {
    const key = `${tongue}/${around}/${id}${mac ? '/mac' : ''}`;
    const doc = read.get(key) ?? readDoc(readFileSync(join(FOLDER, tongue, `${id}.md`), 'utf8'), { origin, keys: (text) => keysOn(mac, text), colour: codeHtml, words: { plain: named('Plain text', around), copy: named('Copy', around) } });
    read.set(key, doc);
    return doc;
  };
  const facts = (...all: object[]) => `<script type="application/ld+json">${JSON.stringify({ '@context': 'https://schema.org', '@graph': all }).replaceAll('<', '\\u003c')}</script>`;
  const site = { '@type': 'WebSite', '@id': `${origin}/#site`, name: NAME, url: `${origin}/`, inLanguage: TONGUES.map(([id]) => id), publisher: MAKER };

  return (path, usual, mac) => {
    const policy = POLICY.exec(path);
    if (policy) {
      const tongue = (policy[1] as Tongue | undefined) ?? usual;
      const doc = readDoc(readFileSync(join(import.meta.dir, 'privacy', `${tongue}.md`), 'utf8'), { origin });
      return {
        tongue, title: `${doc.title} - ${NAME}`, about: ABOUT_POLICY[tongue], at: `${origin}${policyOf(tongue)}`,
        more: `${TONGUES.map(([one]) => `<link rel="alternate" hreflang="${one}" href="${origin}${policyOf(one)}" />`).join('')}<link rel="alternate" hreflang="x-default" href="${origin}/privacy" />`,
        body: drawPolicy({ tongue, doc, pathOf: policyOf, words: { language: named('Interface language', tongue), maker: named('An open-source project by {maker}', tongue), year: named('© {year} TuuHub', tongue).replace('{year}', '2026') } }),
      };
    }
    const [, asked, name = 'start'] = /^\/docs(?:\/(en|zh|ja)(?=\/))?(?:\/([\w-]+))?\/?$/u.exec(path) ?? [];
    // The text is in English for whoever reads a language it isn't in, and what stands around it is in theirs.
    const around = (asked as Tongue | undefined) ?? usual;
    const tongue = path.startsWith('/docs') && !TOLD.includes(around) ? 'en' : around;
    const { docs } = SAYS[around];
    if (path.startsWith('/docs') && IDS.includes(name)) {
      const doc = docOf(name, tongue, mac, around);
      const about = openingOf(doc, tongue);
      const at = `${origin}${pathOf(name, tongue)}`;
      const other = (['en', 'zh'] as const).map((one) => `<link rel="alternate" hreflang="${one}" href="${origin}${pathOf(name, one)}" />`).join('');
      return {
        tongue: around, guessed: !asked, title: `${doc.title} - ${docs}`, about, at,
        more: `${other}<link rel="alternate" hreflang="x-default" href="${origin}${pathOf(name, 'en')}" />${facts(site,
          { '@type': 'TechArticle', headline: doc.title, description: about, inLanguage: tongue, url: at, image: `${origin}${PICTURE}`, isPartOf: { '@id': site['@id'] }, author: MAKER, publisher: MAKER },
          { '@type': 'BreadcrumbList', itemListElement: [{ '@type': 'ListItem', position: 1, name: docs, item: `${origin}${pathOf('start', tongue)}` }, { '@type': 'ListItem', position: 2, name: doc.title, item: at }] })}`,
        body: `<div id="root">${drawDoc({
          id: name, tongue, doc, pathOf: (id) => (asked === 'ja' ? `/docs/ja/${id}` : pathOf(id, tongue)),
          groups: SHELF.map((group) => ({ name: named(group.name, around), docs: group.docs.filter(([id]) => IDS.includes(id)).map(([id, label, icon]) => [id, named(label, around), icon]) })),
          words: { docs: named('Docs', around), all: docs, more: named('More', around), search: named('Search', around), edit: named('Edit@text', around) },
        })}</div>`,
      };
    }
    const own = FRONT.exec(path)?.[1] as Tongue | undefined;
    if (own || path === '/') {
      const { title, about } = SAYS[own ?? usual];
      return {
        tongue: own ?? usual, title, about, at: `${origin}${path}`, body: ROOT,
        more: `${TONGUES.map(([one]) => `<link rel="alternate" hreflang="${one}" href="${origin}/${one}" />`).join('')}<link rel="alternate" hreflang="x-default" href="${origin}/" />${facts(site, {
          '@type': 'WebApplication', name: NAME, url: `${origin}/`, description: about, image: `${origin}${PICTURE}`, applicationCategory: 'Writing app', operatingSystem: 'Any', browserRequirements: 'JavaScript',
          offers: { '@type': 'Offer', price: 0, priceCurrency: 'USD' }, publisher: MAKER,
        })}`,
      };
    }
    const { title, about } = SAYS[tongue];
    return { tongue, title, about, at: null, more: '', body: ROOT };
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
export const tongueOf = (request: Request): Tongue => firstOf((request.headers.get('accept-language') ?? '').split(',').map((lang) => lang.trim().split(';')[0]!));

/** What theme.js wrote down: the language that was chosen here, where the browser asks for another one. */
const keptTongue = (request: Request): Tongue | undefined => TONGUES.find(([id]) => id === /(?:^|;\s*)tongue=(\w+)/u.exec(request.headers.get('cookie') ?? '')?.[1])?.[0];

const robots = (origin: string) => `User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap.xml\n`;
const sitemap = (origin: string) => {
  const page = (id: string, tongue: Tongue) => `<url><loc>${origin}${pathOf(id, tongue)}</loc>${(['en', 'zh'] as const).map((one) => `<xhtml:link rel="alternate" hreflang="${one}" href="${origin}${pathOf(id, one)}"/>`).join('')}</url>`;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml"><url><loc>${origin}/</loc></url>${TONGUES.map(([one]) => `<url><loc>${origin}/${one}</loc></url><url><loc>${origin}${policyOf(one)}</loc></url>`).join('')}${IDS.flatMap((id) => [page(id, 'en'), page(id, 'zh')]).join('')}</urlset>\n`;
};
/** The manual takes a small part of the app, which is asked for at once. The rest is not, and is none of a reader's business. */
const forReading = (page: string) => page.replace(/<link rel="(?:prefetch|later)"[^>]*>\s*/gu, '');
/** The policy runs nothing but what tells dark from light. */
const forLooking = (page: string) => page.replace(/<script type="module"[^>]*><\/script>\s*|<link rel="(?:prefetch|later|modulepreload|manifest)"[^>]*>\s*/gu, '');
/** For language models, which rather read a list than a page. */
const llms = (origin: string, tell: (path: string, tongue: Tongue) => Told) => `# ${NAME}\n\n> ${SAYS.en.about}\n\n## Docs\n\n${IDS.map((id) => { const { title, about } = tell(pathOf(id, 'en'), 'en'); return `- [${title.replace(` - ${SAYS.en.docs}`, '')}](${origin}${pathOf(id, 'en')}): ${about}`; }).join('\n')}\n`;

/** `/` is in the language of whoever asks, and these are in one. */
const FRONT = /^\/(en|zh|ja)\/?$/u;
export interface Shared extends Pages {
  /** What Inkstone is, for whoever is not in the demo yet, and its files. Null for an address that is neither. */
  front: (request: Request, asked?: boolean) => Promise<Response | null>;
}

/** The pages with that said in them. A note that is handed on says its own, and is not touched. */
export function shared(pages: Pages, origin: string): Shared {
  const tell = teller(origin);
  const front = openFront(pages);
  const first = openFirst(pages, () => TOLD.flatMap((tongue) => IDS.map((id) => tell(`/docs/${tongue}/${id}`, tongue).body))).catch((error: unknown) => { console.error('The manual waits for its style sheet:', error); return null; });
  const plain: Record<string, [type: string, () => string]> = {
    '/robots.txt': ['text/plain', () => robots(origin)],
    '/sitemap.xml': ['application/xml', () => sitemap(origin)],
    '/llms.txt': ['text/plain', () => llms(origin, tell)],
  };
  return {
    index: () => pages.index(),
    async front(request, asked = false) {
      const { pathname } = new URL(request.url);
      if (pathname.startsWith('/welcome/')) return (await front).file(pathname);
      const tongue = FRONT.exec(pathname)?.[1] as Tongue | undefined;
      if (!tongue && !asked) return null;
      const told = tell(tongue ? `/${tongue}` : '/', tongue ?? tongueOf(request));
      const mayBeFound = tongue || pathname === '/';
      return (await front).page(told.tongue, `<title>${quote(told.title)}</title><meta name="robots" content="${mayBeFound ? 'index, follow, max-image-preview:large' : 'noindex'}" />${headOf(told, origin)}`);
    },
    async file(path, request, headers) {
      if (path === PICTURE) return new Response(Bun.file(join(import.meta.dir, 'share.png')), { headers: { ...headers, 'Cache-Control': 'public, max-age=86400' } });
      const file = plain[path];
      if (file) return new Response(file[1](), { headers: { ...headers, 'Content-Type': `${file[0]}; charset=utf-8`, 'Cache-Control': 'public, max-age=3600' } });
      const policy = POLICY.test(path);
      const answer = await pages.file(policy ? '/' : path, request, headers);
      if (!answer.ok || !answer.headers.get('content-type')?.startsWith('text/html')) return answer;
      const manual = path.startsWith('/docs');
      const told = tell(path, (manual && keptTongue(request)) || tongueOf(request), /Mac|iPhone|iPad/u.test(request.headers.get('user-agent') ?? ''));
      const index = await pages.index();
      const page = (policy ? forLooking(index) : manual && told.at ? forReading(index) : index)
        .replace(/<html lang="[^"]*"/u, `<html lang="${told.tongue}"${told.guessed ? ` data-tongues="${TONGUES.map(([id]) => id).join(' ')}"` : ''}`)
        .replace(/<title>[^<]*<\/title>/u, () => `<title>${quote(told.title)}</title>`)
        .replace(/<meta name="robots"[^>]*>/u, (tag) => (told.at ? '<meta name="robots" content="index, follow, max-image-preview:large" />' : tag))
        // Cloudflare would otherwise load them itself, later: the theme then comes after the first paint.
        .replaceAll('<script', `<script ${AS_IT_IS}`)
        .replace('</head>', () => `${headOf(told, origin)}</head>`)
        .replace(ROOT, () => told.body);
      const out = new Headers(answer.headers);
      out.append('Vary', manual ? 'Accept-Language, Cookie' : 'Accept-Language');
      const inside = manual && told.at ? await first : null;
      const guard = out.get('content-security-policy');
      if (inside && guard) out.set('Content-Security-Policy', guard.replace("script-src 'self'", `script-src 'self' ${inside.allowed}`));
      const whole = inside ? inside.into(page) : page;
      return new Response(answer.headers.has('content-encoding') ? Bun.gzipSync(whole) : whole, { headers: out });
    },
  };
}
