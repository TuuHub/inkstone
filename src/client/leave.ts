// How sure somebody has to be before an agent may do what it asks leave for:
// as sure as where they would do the same themselves.

import { type Author, TRASH_DAYS } from '#core/shared/model.ts';
import type { Want } from '#core/shared/protocol.ts';
import { listed, sentence, t } from '#core/shared/words.ts';
import type { Backups } from './api.ts';

/** What comes of it, which is said before it is done: something is taken away, or readers have it at once. `forGood`: nothing brings that back. */
export interface Asks { asks: string; forGood?: boolean }

/** Nothing where it can be set back as easily. `authors`: those there are. */
export function asksFor({ what, given }: Pick<Want, 'what' | 'given'>, authors: Pick<Author, 'id' | 'name'>[]): Asks | null {
  const comes = (...all: (string | false)[]): Asks | null => { const said = all.filter((one) => one !== false); return said.length ? { asks: sentence(said) } : null; };
  /** Given to take away what is there. */
  const emptied = (value: unknown) => value !== undefined && !String(value ?? '').trim();
  switch (what) {
    case 'delete': return { asks: given.post === undefined ? '' : t('Kept in the trash for {days} days', { days: TRASH_DAYS }) };
    case 'retry_release': case 'redraw_blocks': return { asks: t('Readers see it at once') };
    case 'unpublish_post': return { asks: t('Readers can no longer open it') };
    // Another link is made first, and only then is it shared or not.
    case 'share_note': return { asks: given.new_link === true ? t('The old link stops working. People already in stay') : given.open === true ? t('Anyone with the link can read it') : t('Whoever has the link has to ask first') };
    case 'make_speech': return comes(given.out === true && t('Readers hear it at once'));
    case 'connect_site': return comes(
      emptied(given.repository) && t('The repository or Ghost is disconnected'),
      emptied(given.site) && t('What the site has set is removed'),
      emptied(given.hook) && t('Deploys are turned off'),
      given.stop_notifying !== undefined && t('A notification is deleted'),
      given.drop_key === true && t('The site can no longer read its posts here'),
      given.send_all === true && t('Everything published here is written there'),
    );
    case 'connect_storage': return comes(given.shrink === true && t('Smaller pictures replace the originals, which are not kept'));
    // Only where that does take one: see `losesCopies`.
    case 'set_backups': return typeof given.keep === 'number' || given.every === 'day' || given.every === 'week' ? { asks: t('Older backups are deleted'), forGood: true } : null;
    case 'set_settings': {
      const { authors: stay } = given;
      const gone = Array.isArray(stay) ? authors.filter(({ id }) => !stay.some((one: { id?: unknown } | null) => one?.id === id)) : [];
      return comes(gone.length > 0 && t('Removed authors: {names}', { names: listed(gone.map(({ name }) => name || t('Author'))) }));
    }
    default: return null;
  }
}

type Plan = Pick<Backups, 'every' | 'keep'>;
const HOUR_MS = 3_600_000;
/** All the clocks there are, by the hours they are ahead: a drive goes by the one of the server, which nobody here knows. */
const CLOCKS = Array.from({ length: 26 * 4 + 1 }, (_, at) => at / 4 - 12);
/** The days since a Monday long ago. */
const dayOf = (at: string, ahead: number) => Math.floor((Date.parse(at) + ahead * HOUR_MS) / (24 * HOUR_MS)) + 3;
/** Which of the copies go with a plan, the last one first. Here it counts them, and in a drive the last one of each day or week stays, for so many of those, and the oldest of all while there is room: server/backup.ts and server/drive.ts. */
function goneBy({ every, keep }: Plan, { copies, drive }: Pick<Backups, 'copies' | 'drive'>, ahead: number): string[] {
  if (every === 'off' || keep === null) return [];
  const times = new Set<number>();
  const there = (drive?.copies ?? []).filter(({ at }, nth, all) => {
    const time = Math.floor(dayOf(at, ahead) / (every === 'week' ? 7 : 1));
    if (times.size >= keep || (times.has(time) && nth < all.length - 1)) return true;
    times.add(time);
    return false;
  });
  return [...copies.slice(keep).map(({ name }) => name), ...there.map(({ id }) => id)];
}
/** Whether a change to the plan takes copies that would have stayed, wherever the server is. */
export function losesCopies(now: Plan & Pick<Backups, 'copies' | 'drive'>, change: Partial<Plan>): boolean {
  const next = { every: change.every ?? now.every, keep: change.keep === undefined ? now.keep : change.keep };
  return CLOCKS.some((ahead) => {
    const goes = new Set(goneBy(now, now, ahead));
    return goneBy(next, now, ahead).some((one) => !goes.has(one));
  });
}
