// What is looked at rather than asked for: the built-in reader, drafts, shared
// notes, and what a phone wants to know to put the app on its screen.

import { createHash } from 'node:crypto';
import { Hono } from 'hono';

import { MAIN } from '../../shared/model.ts';
import type { House } from '../app.ts';
import { FOLLOW, renderList, renderPost } from '../reader.ts';
import type { Published } from '../release.ts';

const READER_POLICY = (origin: string) => `default-src 'none'; img-src * data:; media-src *; frame-src https: ${origin}/widget/; style-src 'unsafe-inline' ${origin}/faces/; font-src ${origin}/assets/; base-uri 'none'; form-action 'none'`;
/** A draft is shown in a frame, and says when it is there. */
const DRAFT_POLICY = (origin: string) => `${READER_POLICY(origin)}; script-src ${origin}/widgets.js 'sha256-${createHash('sha256').update(FOLLOW).digest('base64')}'; frame-ancestors 'self'`;

export const views = ({ config, store, releases, drafts, guests, files, cards, shelf, pages, guard }: House) => {
  const html = (body: string, status = 200, headers: Record<string, string> = {}) => new Response(body, {
    status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache', 'Content-Security-Policy': `${READER_POLICY(config.origin)}; script-src ${config.origin}/widgets.js`, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', ...headers },
  });
  const nothing = () => html('<!doctype html><title>404</title>404', 404);
  function show(published: Published, lang: string, isDraft = false): Response {
    const post = files.outside(cards.give(shelf.give(published, { draws: new Set() })));
    const text = post.texts[lang];
    if (!text) return nothing();
    return html(renderPost(post, lang, text, config, store.settings, isDraft), 200, isDraft ? { 'Cache-Control': 'no-store', 'Content-Security-Policy': DRAFT_POLICY(config.origin), 'X-Robots-Tag': 'noindex' } : {});
  }

  const read = (id: string, slug?: string, lang?: string): Response => {
    const space = store.get('space', id);
    if (!space) return nothing();
    if (!slug) return html(renderList(releases.published(space.id), { ...store.settings, ...(space.id !== MAIN && space.name ? { name: space.name } : {}) }));
    const post = releases.publishedAs(slug, space.id);
    return post ? show(post, lang ?? post.lang) : nothing();
  };

  return new Hono()
    // Sites other than the first stand under a name of their own.
    .get('/read/:space{~[^/]+}/:slug?/:lang?', ({ req }) => read(req.param('space').slice(1), req.param('slug'), req.param('lang')))
    .get('/read/:slug?/:lang?', ({ req }) => read(MAIN, req.param('slug'), req.param('lang')))
    // A post by the key to it, as the reader will show it once it is out.
    .get('/draft/:key/:lang?', async ({ req }) => {
      const lang = req.param('lang');
      const post = await drafts.read(req.param('key'));
      return post ? show(post, lang && post.texts[lang] ? lang : post.lang, true) : nothing();
    })
    // The app's own page, saying which note it is to whatever shows a link before it is opened.
    .get('/n/:key?', async ({ req }) => {
      const note = guests.note(req.param('key') ?? '');
      const { name } = store.settings;
      const quote = (text: string) => text.replace(/[&<>"]/gu, (letter) => `&#${letter.charCodeAt(0)};`);
      const face = note && guests.face(note);
      const head = Object.entries(face ? { title: face.title || name, site_name: name, description: face.opening } : {})
        .map(([property, content]) => (content ? `<meta property="og:${property}" content="${quote(content)}">` : '')).join('');
      const page = (await pages.index())
        .replace(/<title>[^<]*<\/title>/u, () => `<title>${quote(face ? `${face.title || name} · ${name}` : name)}</title>${head}`)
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
