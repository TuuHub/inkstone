// What every door is made of. A door takes what is asked for, looks whether
// whoever asks may, hands it to the part that does it, and says how it went.

import type { Context, MiddlewareHandler } from 'hono';

import { maySome } from '../../shared/may.ts';
import { OWNER, may, type Ability, type Permission } from '../auth.ts';
import type { Member, Sight } from '../people.ts';

/** What only the server underneath can do with a request. */
export interface Hold<Taken> {
  /** Makes it a line for that session: an answer to give, nothing when it is taken care of, null when it cannot be done. */
  upgrade(session: string): Taken | null;
  /** Its answer may take as long as it likes. */
  wait(): void;
}

export interface Env {
  Bindings: Pick<Hold<unknown>, 'wait'>;
  /** Whoever is signed in, and what of the library is theirs. */
  Variables: { me: Member; sight: Sight };
}

export const json = (data: unknown, status = 200, headers: Record<string, string> = {}) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store', ...headers } });
export const no = (status: number, error = '') => json({ error }, status);
export const done = () => json({ ok: true });

/** What came with the request, or nothing of it when that cannot be read. */
export async function sent<T extends object>(c: Context): Promise<Partial<T>> {
  const said: unknown = await c.req.raw.json().catch(() => null);
  return typeof said === 'object' && said !== null ? said : {};
}

// --- Who may come through ---------------------------------------------------------

// Every route behind the sign-in names one of these, and a test looks that it does.

const right = (allows: (me: Member) => boolean): MiddlewareHandler<Env> => async (c, next) => (allows(c.get('me')) ? next() : no(403, 'may'));
/** There is somewhere they may. Whether that is where they ask for is looked at next, as for what they see. */
const can = (need: Permission | Ability) => right((me) => maySome(me, need));

/** Who gets in, and how, is the owner's alone. */
export const owner = right((me) => me.id === OWNER);
/** Whoever runs all of it, and not one space only. */
export const runs = right((me) => may(me, 'manage') && me.spaces === null);
export const publishes = can('publish');
export const writes = can('write');
export const deletes = can('delete');
/** Anybody who is signed in. What of the library is theirs is looked at where it is answered. */
export const reads = can('read');
