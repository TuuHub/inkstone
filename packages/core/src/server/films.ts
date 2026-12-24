// The YouTube films that texts show. What a film is called is asked for once, by
// the server and not by every reader, and kept. With a name it goes out as a card
// that loads no player until it is pressed; without one the player itself stays,
// which knows its own name.

import { parseYouTubeVideoUrl, renderYouTubeFrame, youtubeWatchUrl } from '@bunizao/blocks/youtube';
import { youtube } from '@bunizao/blocks/styles';

import { t } from '../shared/words.ts';
import type { Database } from './db.ts';

interface Film { title: string; channel: string; channelUrl: string }

const TIMEOUT = 5_000;
/** Films are renamed now and then. */
const FRESH = 30 * 24 * 60 * 60_000;

export class Films {
  constructor(private db: Database) {}

  private row = (id: string) => this.db.query<{ film: string; at: number }, [string]>('SELECT film, at FROM films WHERE id = ?').get(id);

  /** Asks YouTube about a film, unless that was done lately. No answer leaves what was known. */
  async find(address: string): Promise<void> {
    const film = parseYouTubeVideoUrl(address);
    if (!film) return;
    const row = this.row(film.id);
    if (row && Date.now() - row.at < FRESH) return;
    try {
      const response = await fetch(`https://www.youtube.com/oembed?${new URLSearchParams({ url: youtubeWatchUrl(film.id), format: 'json' })}`, { signal: AbortSignal.timeout(TIMEOUT) });
      if (!response.ok) return;
      const said = (await response.json()) as { title?: unknown; author_name?: unknown; author_url?: unknown };
      const words = (value: unknown) => (typeof value === 'string' ? value.trim().slice(0, 300) : '');
      if (!words(said.title)) return;
      const found: Film = { title: words(said.title), channel: words(said.author_name), channelUrl: words(said.author_url) };
      this.db.query('INSERT INTO films (id, film, at) VALUES (?, ?, ?) ON CONFLICT (id) DO UPDATE SET film = excluded.film, at = excluded.at').run(film.id, JSON.stringify(found), Date.now());
    } catch { /* The next time it goes out. */ }
  }

  /** The card for a film, in a frame of its own. `named`: what the writer calls it. Null when it is none, or has no name yet. */
  card(address: string, named = ''): string | null {
    const film = parseYouTubeVideoUrl(address);
    if (!film) return null;
    const row = this.row(film.id);
    const known = row && JSON.parse(row.film) as Film;
    const title = named.trim() || known?.title;
    if (!title) return null;
    return renderYouTubeFrame({ ...film, title, channelName: known?.channel, channelUrl: known?.channelUrl, words: { play: t('Play') } }, youtube);
  }
}
