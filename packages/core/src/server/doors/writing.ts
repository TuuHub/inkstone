// What somebody needs while they write: pictures, songs, blocks, and Claude.

import { Hono, type MiddlewareHandler } from 'hono';

import { SKILL, skillFor } from '../../shared/blocks/guide.ts';
import { WidgetError } from '../../../../widgets/src/notes.ts';
import { MODEL_MAKERS, type ModelMaker } from '../../shared/models.ts';
import { said } from '../../shared/words.ts';
import { instructions } from '../agents.ts';
import { ownBlocks } from '../block-tools.ts';
import type { House } from '../app.ts';
import { answerQuestion, designBlock, designWidget } from '../ask.ts';
import { placedCode } from '../board-asked.ts';
import { Mistake } from '../mistake.ts';
import { zip } from '../export.ts';
import { faceOf, fetchOut } from '../face.ts';
import { workAt } from '../works.ts';
import { asNamed, PREVIEW_LIMIT } from '../files.ts';
import { forLog } from '../../../../models/src/trouble.ts';
import { allModels, providerMark, searchModels } from '../outside.ts';
import { previewPiece } from '../preview.ts';
import { done, json, no, owner, reads, runs, sent, writes, type Env } from './door.ts';

const KEY_LIMIT = 1000;
const isKey = (key: unknown): key is string => typeof key === 'string' && key.length <= KEY_LIMIT && !/[^\x21-\x7e]/u.test(key.trim());

/** It did not come to anything, and the log says why. */
const failed = (what: string) => (error: unknown) => { console.error(what, forLog(error)); return null; };
/** What is wrong with the code of a widget. Anything else is not theirs to mend. */
const wrongWith = (error: unknown) => {
  // A board that could not be placed, such as a flowchart that does not parse.
  if (error instanceof Mistake) return { note: error.message, line: undefined };
  if (!(error instanceof WidgetError)) throw error;
  return { note: error.note, line: error.line };
};

export const writing = ({ config, store, texts, sites, songs, shelf, releases, files, photos, widgets, models, introduce }: House) => {
  const asks = () => ({ origin: config.origin, ask: models.now });
  /** A public demo is no place for anybody's key. */
  const keeps: MiddlewareHandler<Env> = async (_, next) => (config.demo ? no(403, 'demo') : next());
  const keep = async (file: Request | Response) => {
    const kept = await files.keep(file);
    if ('error' in kept) return no(kept.status, kept.error);
    files.prepare(kept.url);
    return json({ url: new URL(kept.url, config.origin).href }, 201);
  };

  return new Hono<Env>()
    // --- Files, and what is found elsewhere ---
    .post('/media', writes, ({ req }) => keep(req.raw))
    .put('/media/:name/preview', writes, async ({ req }) => {
      if (!(Number(req.header('content-length')) <= PREVIEW_LIMIT)) return no(413, 'size');
      return files.keepPreview(req.param('name'), new Uint8Array(await req.arrayBuffer())) ? done() : no(400, 'preview');
    })
    .post('/media/from', writes, async (c) => {
      const { url } = await sent<{ url: unknown }>(c);
      const found = await fetchOut(String(url ?? ''), AbortSignal.timeout(120_000), { Accept: 'image/*,audio/*,video/*,*/*;q=0.5' }).catch(() => null);
      return found?.response.ok ? keep(asNamed(found.response, found.at)) : no(404, 'address');
    })
    .get('/photos', writes, async ({ req }) => json(await photos.search(req.query('q') ?? '', Math.max(1, Math.min(200, Math.trunc(Number(req.query('page'))) || 1)))))
    .get('/photos/key', owner, () => json(config.demo ? { from: null, enters: true } : photos.key))
    .put('/photos/key', owner, keeps, async (c) => {
      const { key } = await sent<{ key: string }>(c);
      if (!photos.key.enters || !isKey(key)) return no(400, 'key');
      return await photos.setKey(key.trim()) ? json(photos.key) : no(400, 'refused');
    })
    // --- The model ---
    .get('/model/settings', owner, async () => json(await models.settings()))
    .patch('/model/settings', owner, async (c) => {
      const input = await sent<Record<string, unknown>>(c);
      if (config.demo && input.address) return no(403, 'demo');
      const bad = await models.choose(input);
      if (bad) return no(400, bad);
      introduce();
      return json(await models.settings());
    })
    .put('/model/key/:maker', owner, keeps, async (c) => {
      const maker = c.req.param('maker') as ModelMaker;
      const { key } = await sent<{ key: string }>(c);
      if (!MODEL_MAKERS.includes(maker) || !isKey(key)) return no(400, 'key');
      models.setKey(maker, key.trim());
      introduce();
      return json(await models.settings());
    })
    .post('/model/test', owner, keeps, async () => json({ trouble: await models.test() }))
    .post('/photos', writes, async (c) => {
      const { src } = await sent<{ src: string }>(c);
      photos.use(String(src ?? ''));
      return done();
    })
    .get('/songs/search', reads, async ({ req }) => json({ songs: await songs.search(req.query('q') ?? '').catch(() => []) }))
    .get('/songs/:id{[0-9]{1,20}}', reads, async ({ req }) => json(await songs.find(req.param('id'), req.query('source') ?? null)))
    .get('/face', reads, async ({ req }) => json({ face: await faceOf(req.query('url') ?? '', store.settings.languages, (at) => sites.keyAt(at)) }))
    .get('/work', writes, async ({ req }) => json({ work: await workAt(req.query('at') ?? '') }))
    .get('/models', reads, async ({ req }) => json({ models: await searchModels(req.query('q') ?? '').catch(() => []) }))
    .get('/model', reads, async ({ req }) => json({ model: (await allModels().catch(() => [])).find(({ id }) => id === req.query('id')) ?? null }))
    .get('/mark/:name', reads, async ({ req }) => {
      const mark = await providerMark(req.param('name')).catch(() => null);
      return mark
        ? new Response(mark, { headers: { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'private, max-age=604800', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox" } })
        : no(404);
    })

    // --- Blocks and widgets ---
    // How many posts are out with a look that is no longer theirs: of all blocks, or of one.
    .get('/blocks', writes, ({ req }) => json({ waiting: releases.waiting(req.query('block')).length }))
    .post('/blocks/redraw', runs, ({ req }) => json({ redrawn: releases.redraw(req.query('block')).length }))
    // To put where an agent keeps its skills.
    .get('/blocks/skill', writes, () => new Response(zip([{ path: `${SKILL}/SKILL.md`, bytes: skillFor(config.origin) }]), {
      headers: { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="${SKILL}.zip"` },
    }))
    .post('/blocks/design', runs, async (c) => {
      const { wish, file } = await sent<{ wish: string; file: string }>(c);
      if (!String(wish ?? '').trim()) return no(400, 'wish');
      const made = await designBlock({ wish: String(wish), ...(file ? { file: String(file) } : {}) }, asks()).catch(failed('design'));
      return made ? json({ file: made }) : no(502, 'design');
    })
    .get('/widgets', writes, (c) => json({ waiting: c.get('me').spaces ? [] : widgets.waiting() }))
    .post('/widgets', writes, async (c) => {
      const { code, title } = await sent<{ code: string; title: string }>(c);
      // A board pasted from a model that was told to leave places out is given them here, as an agent's is.
      const make = async () => widgets.make(placedCode(String(code ?? ''), null).code, String(title ?? ''));
      return make().then((made) => json(made, 201), (error: unknown) => json({ error: 'code', ...wrongWith(error) }, 422));
    })
    .post('/widgets/design', writes, async (c) => {
      const asked = await sent<{ code: string; title: string; wish: string; trouble: string; around: string }>(c);
      // A board is written without places, and given them here.
      const make = async (code: string) => {
        try { return await widgets.make(placedCode(code, asked.code ?? null).code, asked.title, asked.code); } catch (error) {
          const { note, line } = wrongWith(error);
          return { wrong: `${line ? `Line ${line}: ` : ''}${typeof note === 'string' ? note : said(note)}` };
        }
      };
      const made = await designWidget({ ...asked, wish: String(asked.wish ?? '') }, make, asks()).catch(failed('design'));
      return made ? json(made, 201) : no(502, 'design');
    })
    .get('/widgets/:name', writes, async ({ req }) => {
      const code = await widgets.code(req.param('name'));
      return code === null ? no(404) : json({ code });
    })
    .put('/widgets/:name', writes, async (c) => {
      const { sizes, drawing } = await sent<{ sizes: number[]; drawing: object }>(c);
      return await widgets.measured(c.req.param('name'), sizes, drawing) ? done() : no(400, 'sizes');
    })
    // One piece of a text as the site draws it.
    .post('/piece', reads, async (c) => {
      const { node, lang } = await sent<{ node: object; lang: string }>(c);
      const answer = await previewPiece(node ?? {}, String(lang ?? ''), texts, config, sites.key());
      return answer ? json(answer) : no(502, 'preview');
    })

    .post('/ask', writes, async (c) => {
      const asked = await sent<{ question: string; around: string; problem: string; lang: string }>(c);
      const question = String(asked.question ?? '').trim();
      if (!question) return no(400, 'question');
      const parts = await answerQuestion({ ...asked, question }, instructions(store.settings) + ownBlocks(shelf.now), texts, asks()).catch(failed('ask'));
      return parts ? json({ parts }) : no(502, 'ask');
    });
};
