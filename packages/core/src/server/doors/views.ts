// What is looked at rather than asked for: the built-in reader, drafts, shared
// notes, and what a phone wants to know to put the app on its screen.

import { createHash } from 'node:crypto';
import { Hono } from 'hono';

import { MAIN } from '../../shared/model.ts';
import type { House } from '../app.ts';
import { borrow, WEAR, type Said } from '../borrow.ts';
import { feedOf, latest, mapOf } from '../feed.ts';
import { shownBy } from '../pages.ts';
import { scriptsFor, FOLLOW, renderList, renderNothing, renderPost } from '../reader.ts';
import type { Published } from '../release.ts';
import { isKind } from '../sheets/index.ts';
import { asSheet } from './posts.ts';

const READER_POLICY = (origin: string) => `default-src 'none'; img-src * data:; media-src *; frame-src https: ${origin}/widget/; style-src 'unsafe-inline' ${origin}/faces/; font-src ${origin}/assets/; base-uri 'none'; form-action 'none'`;
/** A draft is shown in a frame, and says when it is there. */
const DRAFT_POLICY = (origin: string) => `${READER_POLICY(origin)}; script-src ${origin}/widgets.js ${origin}/speech.js 'sha256-${createHash('sha256').update(FOLLOW).digest('base64')}'; frame-ancestors 'self'`;

// No post can be called one of these: there is no dot in an address.
const FEED = 'feed.xml';
const MAP = 'sitemap.xml';


/** The site's page, which brings its own styles and letters but nothing that runs, and is nobody here. */
const LENT_POLICY = (origin: string, site: string) => `sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox; default-src 'none'; img-src * data:; media-src *; style-src * 'unsafe-inline' data:; font-src * data:; frame-src https: ${origin}/widget/; script-src ${origin}/widgets.js ${origin}/speech.js 'sha256-${createHash('sha256').update(WEAR).digest('base64')}'; base-uri ${site}; form-action 'none'; frame-ancestors 'self'`;

export const views = ({ config, store, sites, releases, ready, given, drafts, sheets, guests, outside, cards, shelf, pages, guard, atEdge }: House) => {
  // Nothing there makes a picture smaller.
  const sizes = !atEdge;
  const PAGE = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', 'Content-Security-Policy': `${READER_POLICY(config.origin)}; script-src ${config.origin}/widgets.js ${config.origin}/speech.js`, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };
  const XML = (type: string) => ({ 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
  const html = (body: string, status = 200, headers: Record<string, string> = {}) => new Response(body, { status, headers: { ...PAGE, ...headers } });
  const nothing = (settings = store.settings, home = `${config.origin}/read`) => html(renderNothing(settings, home), 404);
  /** `led`: takes the ids of the posts it leads to. */
  const whole = (published: Published, led?: Set<string>) => outside(cards.give(shelf.give(published, { draws: new Set() })), undefined, led);
  function show(published: Published, lang: string): Response {
    const post = whole(published);
    const text = post.texts[lang];
    return text ? html(renderPost(post, lang, text, config, store.settings, { draft: true, sizes }), 200, { 'Cache-Control': 'no-store', 'Content-Security-Policy': DRAFT_POLICY(config.origin), 'X-Robots-Tag': 'noindex' }) : nothing();
  }

  const saidOf = (post: Published, lang: string): Said => {
    const { title, html, seo: { description } } = post.texts[lang]!;
    return { title, html, description, publishedAt: post.publishedAt, shareImage: post.shareImage, lang };
  };
  /** The draft on a page of the site it is for. Null when there is none to be had. */
  async function lent(published: Published, lang: string, here: string): Promise<Response | null> {
    const { space } = store.get('post', published.id)!;
    const filed = sites.links(space).outlet !== null;
    // A site that is given files makes its page of the Markdown in them.
    const said = (post: Published, code: string) => {
      const out = saidOf(whole(post), code);
      return filed ? { ...out, html: shownBy(outside(shelf.whole(post.texts[code]!), code)) } : out;
    };
    const now = said(published, lang);
    const end = scriptsFor(now.html, config.origin);
    for await (const { page, url, post, lang: code } of drafts.lent(published.id, lang)) {
      const body = borrow(page, url, here, said(post, code), now, end);
      if (body) return html(body, 200, { 'Cache-Control': 'no-store', 'Content-Security-Policy': LENT_POLICY(config.origin, new URL(url).origin), 'X-Robots-Tag': 'noindex' });
    }
    return null;
  }

  const { out } = releases;
  const read = (request: Request, id: string, slug?: string, lang?: string): Response => {
    const space = store.get('space', id);
    if (!space) return nothing();
    const settings = () => ({ ...store.settings, ...(space.id !== MAIN && space.name ? { name: space.name } : {}) });
    const home = `${config.origin}/read${space.id === MAIN ? '' : `/~${space.id}`}`;
    const list = (name: string, headers: Record<string, string>, make: () => string) => ready.open(request, `read ${id} ${name}`, () => given(id), () => ({ headers, body: make() }));
    if (!slug) return list('', PAGE, () => renderList(releases.listed(id), settings(), `${home}/${FEED}`));
    if (slug === FEED) return list(FEED, XML('application/atom+xml'), () => feedOf(latest(releases.listed(id)).map((post) => outside(shelf.give(releases.whole(post.id, id)!, { draws: new Set(), plain: true }))), { name: settings().name, home, feed: `${home}/${FEED}` }));
    if (slug === MAP) return list(MAP, XML('application/xml'), () => mapOf(releases.listed(id)));
    const whose = out.whose(slug, id);
    const post = whose === null ? null : out.get(whose)!;
    if (!post) return nothing(settings(), home);
    if (post.slug !== slug) return new Response(null, { status: 301, headers: { Location: `${home}/${encodeURIComponent(post.slug)}${lang ? `/${encodeURIComponent(lang)}` : ''}`, 'Cache-Control': 'no-cache' } });
    const said = lang ?? post.lang;
    if (!Object.hasOwn(post.texts, said)) return nothing(settings(), home);
    return ready.open(request, `post ${post.id} ${said}`, (posts) => given(id, posts ?? []), () => {
      const led = new Set([post.id]);
      const shown = whole(releases.whole(post.id, id)!, led);
      return { headers: PAGE, body: renderPost(shown, said, shown.texts[said]!, config, store.settings, { sizes }), of: [...led] };
    });
  };

  return new Hono()
    // Sites other than the first stand under a name of their own.
    .get('/read/:space{~[^/]+}/:slug?/:lang?', ({ req }) => read(req.raw, req.param('space').slice(1), req.param('slug'), req.param('lang')))
    .get('/read/:slug?/:lang?', ({ req }) => read(req.raw, MAIN, req.param('slug'), req.param('lang')))
    .get('/read/*', () => nothing())
    // A post by the key to it, as the reader will show it once it is out.
    .get('/draft/:key/:lang?', async ({ req }) => {
      const as = req.query('as');
      const taken = isKind(as) ? drafts.post(req.param('key')) : null;
      if (taken && isKind(as)) return asSheet(sheets, taken, req.param('lang') ?? taken.lang, as, config.origin);
      const post = await drafts.read(req.param('key'));
      if (!post) return nothing();
      const wanted = req.param('lang');
      const lang = wanted && post.texts[wanted] ? wanted : post.lang;
      return await lent(post, lang, config.origin + new URL(req.url).pathname) ?? show(post, lang);
    })
    // The app's own page, saying which note it is to whatever shows a link before it is opened.
    .get('/n/:key?/:page?', async ({ req }) => {
      const note = guests.lent(req.param('key') ?? '', req.param('page'));
      const { name } = store.settings;
      const quote = (text: string) => text.replace(/[&<>"]/gu, (letter) => `&#${letter.charCodeAt(0)};`);
      // What asks for a code says nothing of itself before it has it.
      const face = note && !note.shared.code && guests.face(note.post);
      const head = Object.entries(face ? { title: face.title || name, site_name: name, description: face.opening } : {})
        .map(([property, content]) => (content ? `<meta property="og:${property}" content="${quote(content)}">` : '')).join('');
      const page = (await pages.index())
        .replace(/<title>[^<]*<\/title>/u, () => `<title>${quote(face ? `${face.title || name} - ${name}` : name)}</title>${head}`)
        .replace(/<link rel="manifest"[^>]*>/u, '');
      return new Response(page, { status: note ? 200 : 404, headers: { ...guard(), 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
    })
    // Installed on a phone or a desk, the app goes by the owner's name and mark.
    .get('/app.webmanifest', () => {
      const { name, logo } = store.settings;
      return Response.json({
        name, short_name: name, start_url: '/', display: 'standalone', background_color: '#f7f6f4', theme_color: '#f7f6f4',
        icons: logo ? [{ src: logo, sizes: 'any' }] : [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }, { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }],
      }, { headers: { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'no-cache' } });
    });
};
