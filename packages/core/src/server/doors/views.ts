// What is looked at rather than asked for: the built-in reader, drafts, shared
// notes, and what a phone wants to know to put the app on its screen.

import { createHash } from 'node:crypto';
import { Hono } from 'hono';

import { forAgents } from '../../../../reach.ts';
import { headersOf, wantsMarkdown } from '../../../../markdown/src/page.ts';
import { MAIN } from '../../shared/model.ts';
import type { House } from '../app.ts';
import { WEAR } from '../borrow.ts';
import { feedOf, latest, listFor, mapOf } from '../feed.ts';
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
/** What agents look for: a list of the posts, and each of them at its own address with this at its end. */
const LIST = 'llms.txt';
const MARKDOWN = '.md';

/** The site's page, which brings its own styles and letters but nothing that runs, and is nobody here. */
const LENT_POLICY = (origin: string, site: string) => `sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox; default-src 'none'; img-src * data:; media-src *; style-src * 'unsafe-inline' data:; font-src * data:; frame-src https: ${origin}/widget/; script-src ${origin}/widgets.js ${origin}/speech.js 'sha256-${createHash('sha256').update(WEAR).digest('base64')}'; base-uri ${site}; form-action 'none'; frame-ancestors 'self'`;

export const views = ({ config, store, sites, releases, ready, given, drafts, sheets, guests, outside, cards, shelf, shapes, pages, guard, atEdge }: House) => {
  // Nothing there makes a picture smaller.
  const sizes = !atEdge;
  const PAGE = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', 'Content-Security-Policy': `${READER_POLICY(config.origin)}; script-src ${config.origin}/widgets.js ${config.origin}/speech.js`, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };
  const XML = (type: string) => ({ 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff' });
  const html = (body: string, status = 200, headers: Record<string, string> = {}) => new Response(body, { status, headers: { ...PAGE, ...headers } });
  const nothing = (settings = store.settings, home = `${config.origin}/read`) => html(renderNothing(settings, home), 404);
  /** `led`: takes the ids of the posts it leads to. */
  const whole = (published: Published, led?: Set<string>) => outside(cards.give(shelf.give(published, { draws: new Set() })), undefined, led);
  async function show(published: Published, lang: string): Promise<Response> {
    const [post, shape] = [whole(published), await shapes.of(published.shareImage)];
    const text = post.texts[lang];
    return text ? html(renderPost(post, lang, text, config, store.settings, { draft: true, sizes, shape, zone: sites.zone(store.get('post', published.id)?.space ?? MAIN) }), 200, { 'Cache-Control': 'no-store', 'Content-Security-Policy': DRAFT_POLICY(config.origin), 'X-Robots-Tag': 'noindex' }) : nothing();
  }

  /** The draft on a page of the site it is for. */
  async function lent(published: Published, lang: string, here: string): Promise<Response | null> {
    const found = await drafts.onSite(published, lang, here, (text) => scriptsFor(text, config.origin));
    return found && html(found.page, 200, { 'Cache-Control': 'no-store', 'Content-Security-Policy': LENT_POLICY(config.origin, new URL(found.url).origin), 'X-Robots-Tag': 'noindex' });
  }

  const { out } = releases;
  const read = async (request: Request, id: string, ...asked: (string | undefined)[]): Promise<Response> => {
    const space = store.get('space', id);
    if (!space || !sites.reader(id)) return nothing();
    const hasMarkdown = space.markdown !== false;
    const isNamed = hasMarkdown && Boolean(asked.findLast(Boolean)?.endsWith(MARKDOWN));
    const [slug, lang] = isNamed ? asked.map((part, index) => (index === asked.findLastIndex(Boolean) ? part!.slice(0, -MARKDOWN.length) : part)) : asked;
    const wantsIt = isNamed || (hasMarkdown && wantsMarkdown(request.headers.get('accept')));
    // What is at an address depends on what somebody wants there, and whoever keeps it for others has to know.
    const page = hasMarkdown ? { ...PAGE, Vary: 'Accept' } : PAGE;
    const settings = () => ({ ...store.settings, ...(space.id !== MAIN && space.name ? { name: space.name } : {}) });
    const home = `${config.origin}/read${space.id === MAIN ? '' : `/~${space.id}`}`;
    const list = (name: string, headers: Record<string, string>, make: () => string) => ready.open(request, `read ${id} ${name}`, () => given(id), () => ({ headers, body: make() }));
    if (hasMarkdown && (slug === LIST || (!slug && wantsIt))) {
      return ready.give(request, `read ${id} ${LIST}`, () => given(id), () => { const body = listFor(releases.listed(id), settings().name, home); return { headers: { ...headersOf(body), 'Cache-Control': 'no-cache' }, body }; });
    }
    if (!slug) return list('', page, () => renderList(releases.listed(id), settings(), `${home}/${FEED}`, sites.zone(id), hasMarkdown ? `${home}/${LIST}` : ''));
    if (slug === FEED) return list(FEED, XML('application/atom+xml'), () => feedOf(latest(releases.listed(id)).map((post) => outside(shelf.give(releases.whole(post.id, id)!, { draws: new Set(), plain: true }))), { name: settings().name, home, feed: `${home}/${FEED}` }));
    if (slug === MAP) return list(MAP, XML('application/xml'), () => mapOf(releases.listed(id)));
    const whose = out.whose(slug, id);
    const post = whose === null ? null : out.get(whose)!;
    if (!post) return nothing(settings(), home);
    if (post.slug !== slug) return new Response(null, { status: 301, headers: { Location: `${home}/${encodeURIComponent(post.slug)}${lang ? `/${encodeURIComponent(lang)}` : ''}${isNamed ? MARKDOWN : ''}`, 'Cache-Control': 'no-cache' } });
    const said = lang ?? post.lang;
    if (!Object.hasOwn(post.texts, said)) return nothing(settings(), home);
    const markdown = hasMarkdown ? `${home}/${encodeURIComponent(post.slug)}${said === post.lang ? '' : `/${encodeURIComponent(said)}`}${MARKDOWN}` : '';
    if (wantsIt) {
      return ready.give(request, `markdown ${post.id} ${said}`, (posts) => given(id, posts ?? []), () => {
        const led = new Set([post.id]);
        const { body, headers } = forAgents(outside(cards.give(shelf.clean(releases.whole(post.id, id)!)), undefined, led), said)!;
        return { headers: { ...headers, 'Cache-Control': 'no-cache' }, body, of: [...led] };
      });
    }
    const shape = await shapes.of(post.shareImage);
    return ready.open(request, `post ${post.id} ${said}`, (posts) => given(id, posts ?? []), () => {
      const led = new Set([post.id]);
      const shown = whole(releases.whole(post.id, id)!, led);
      return { headers: page, body: renderPost(shown, said, shown.texts[said]!, config, store.settings, { sizes, shape, zone: sites.zone(id), markdown }), of: [...led] };
    });
  };

  return new Hono()
    // Sites other than the first stand under a name of their own.
    .get('/read/:space{~[^/]+}/:slug?/:lang?', ({ req }) => read(req.raw, req.param('space').slice(1), req.param('slug'), req.param('lang')))
    .get('/read/:slug?/:lang?', ({ req }) => read(req.raw, MAIN, req.param('slug'), req.param('lang')))
    .get('/read/*', () => nothing())
    // Where agents look for it first.
    .get(`/${LIST}`, ({ req }) => read(req.raw, MAIN, LIST))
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
      const key = req.param('key') ?? '';
      const [place, note] = [guests.leadsTo(key), guests.lent(key, req.param('page'))];
      // A page that is not among those it leads to is not there, whoever may come in by it.
      const isThere = req.param('page') && place?.shared ? note : place;
      const { name } = store.settings;
      const quote = (text: string) => text.replace(/[&<>"]/gu, (letter) => `&#${letter.charCodeAt(0)};`);
      // What asks for a code says nothing of itself before it has it.
      const face = note && !note.shared.code && guests.face(note.post);
      const head = Object.entries(face ? { title: face.title || name, site_name: name, description: note!.shared.write ? '' : face.opening } : {})
        .map(([property, content]) => (content ? `<meta property="og:${property}" content="${quote(content)}">` : '')).join('');
      const page = (await pages.index())
        .replace(/<title>[^<]*<\/title>/u, () => `<title>${quote(face ? `${face.title || name} - ${name}` : name)}</title>${head}`)
        .replace(/<link rel="manifest"[^>]*>/u, '');
      return new Response(page, { status: isThere ? 200 : 404, headers: { ...guard(), 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });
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
