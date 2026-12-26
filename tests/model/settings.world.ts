// The object as Cloudflare would make it, over a database in memory, and what is asked of it.
import { Database } from 'bun:sqlite';

import { Inkstone } from '#core/server/edge.ts';

export const LINK_KEY = 'rain on the roof';

export function at(db: Database, env: Record<string, unknown>) {
  const sql = { exec: (text: string, ...given: any[]) => {
    if (!given.length && /;\s*\S/u.test(text)) { db.exec(text); return { toArray: () => [], rowsWritten: 0 }; }
    const rows = db.query(text).all(...given) as Record<string, unknown>[];
    return { toArray: () => rows, rowsWritten: db.query<{ n: number }, []>('SELECT changes() AS n').get()!.n };
  } };
  const state = { storage: { sql, transactionSync: (work: () => unknown) => db.transaction(work)(), getAlarm: async () => null, setAlarm: async () => undefined }, acceptWebSocket: () => undefined, getWebSockets: () => [] };
  const page = new Response('<html></html>');
  return new Inkstone(state as never, { INKSTONE: {}, MEDIA: {}, ASSETS: { fetch: async () => page.clone() }, LINK_KEY, ...env } as never);
}

/** How it went: 'runs', 'says' (a page that says what is wrong), or what escaped. */
export async function probe(env: Record<string, unknown>): Promise<string> {
  let step = 'constructor';
  try {
    const object = at(new Database(':memory:', { strict: true }), env);
    const ask = async (path: string, body?: unknown, cookie = '') => {
      step = `fetch ${path}`;
      const answer = await object.fetch(new Request(`https://ink.example.workers.dev${path}`, body === undefined ? { headers: { cookie } } : { method: 'POST', body: JSON.stringify(body), headers: { cookie } }));
      const text = await answer.text();
      return { status: answer.status, text, cookie: answer.headers.get('set-cookie')?.split(';')[0] ?? '' };
    };
    const first = await ask('/');
    if (first.status === 503) return 'says';
    if (first.status >= 500) return `500 at /`;
    const me = await ask('/api/me');
    if (me.status >= 500) return `500 at /api/me`;
    const login = await ask('/api/login/key', { key: env.LINK_KEY ?? LINK_KEY });
    if (login.status >= 500) return '500 at login';
    const mine = await ask('/api/me', undefined, login.cookie);
    if (mine.status >= 500) return '500 at /api/me signed in';
    // What uses the settings once there is a post.
    const { app } = object as unknown as { app: any };
    step = 'a post';
    app.store.add('post', 'one', { title: 'One', slug: 'one', lang: 'en', space: 'default' });
    const post = app.store.get('post', 'one');
    step = 'its address';
    const url = app.releases.url(post, 'en');
    if (typeof url !== 'string') return 'runs wrong: a post has no address';
    step = 'checking it';
    app.releases.check(post);
    step = 'its draft';
    app.drafts.open('one', 'en');
    return 'runs';
  } catch (error) {
    return `throws at ${step}: ${error instanceof Error ? `${error.constructor.name}: ${error.message.slice(0, 80)}` : String(error)}`;
  }
}
