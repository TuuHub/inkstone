// How sure somebody has to be before an agent may do what it asks leave for:
// as sure as where they would do the same themselves.

import { type Author, TRASH_DAYS } from '#core/shared/model.ts';
import type { Want } from '#core/shared/protocol.ts';
import { listed, sentence, t } from '#core/shared/words.ts';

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
    case 'share_note': return { asks: given.open !== true ? t('Whoever has the link has to ask first') : given.new_link === true ? t('The old link stops working. People already in stay') : t('Anyone with the link can read it') };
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
    case 'set_backups': return typeof given.keep === 'number' ? { asks: t('Older backups are deleted'), forGood: true } : null;
    case 'set_settings': {
      const { authors: stay } = given;
      const gone = Array.isArray(stay) ? authors.filter(({ id }) => !stay.some((one: { id?: unknown } | null) => one?.id === id)) : [];
      return comes(gone.length > 0 && t('Removed authors: {names}', { names: listed(gone.map(({ name }) => name || t('Author'))) }));
    }
    default: return null;
  }
}
