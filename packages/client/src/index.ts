// What a script does with an Inkstone: the operations of its `/v1`, as functions.
// What each takes and answers is in operations.ts, written from the server's own code.

import type { Operations } from './operations.ts';

export type * from './operations.ts';

export interface Options {
  /** Where Inkstone is. */
  url: string;
  /** An access key, from Settings, Members and agents. It begins with `ink_`. */
  key: string;
}

export interface How {
  signal?: AbortSignal;
  /** A name for this one request. Sent again with the same within a day, also by another run of the script, it is not done twice. */
  once?: string;
}

/**
 * Why something was not done. `waits`: not yet, the owner has been asked, and the very same call says later what came of it.
 * `invalid`, `refused`, `may`, `missing`, `failed` and the like are Inkstone's own words, `unreachable` is for no answer from it.
 */
export class InkstoneError extends Error {
  override name = 'InkstoneError';
  constructor(readonly code: string, message: string, readonly status: number, options?: ErrorOptions) { super(message, options); }
}

/** In ms, before each new try. */
const PAUSES = [500, 2000, 6000];
/** Nobody was there, or the first try is still under way. */
const AGAIN = new Set([409, 502, 503, 504]);

export function inkstone({ url, key }: Options): Operations {
  const { href } = new URL('v1/', url.endsWith('/') ? url : `${url}/`);

  async function ask(name: string, input: object = {}, { signal, once = crypto.randomUUID() }: How = {}): Promise<unknown> {
    const request = { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'Idempotency-Key': once }, body: JSON.stringify(input), signal };
    for (let tries = 0; ; tries += 1) {
      const response = await fetch(new URL(name, href), request).catch((cause: unknown) => {
        signal?.throwIfAborted();
        return new InkstoneError('unreachable', `There is no Inkstone at ${url}`, 0, { cause });
      });
      // With a name of its own it can be sent again and is still done once.
      if ((response instanceof Error || AGAIN.has(response.status)) && tries < PAUSES.length) { await pause(PAUSES[tries]!, signal); continue; }
      if (response instanceof Error) throw response;
      const said = await response.json().catch(() => null) as { error?: string; message?: string } | null;
      if (response.status === 200) return said;
      throw new InkstoneError(response.status === 202 ? 'waits' : said?.error ?? 'unreachable', said?.message ?? `${url} answered ${response.status}`, response.status);
    }
  }

  // An operation is known by its name alone, so one that is newer than this package works too. `then` would make a promise of it.
  return new Proxy({} as Operations, { get: (_, name) => (typeof name === 'string' && name !== 'then' ? (input?: object, how?: How) => ask(name, input, how) : undefined) });
}

const pause = (ms: number, signal?: AbortSignal) => new Promise<void>((done, stop) => {
  const clock = setTimeout(() => { signal?.removeEventListener('abort', off); done(); }, ms);
  const off = () => { clearTimeout(clock); stop(signal!.reason); };
  signal?.addEventListener('abort', off, { once: true });
});
