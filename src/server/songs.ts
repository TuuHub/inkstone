// The songs that texts speak of. What was found once is kept, and only good
// answers are: a timeout is not "no such song".

import type { Song, SongAnswer } from '../shared/outside.ts';
import type { Config } from './config.ts';
import type { Database } from './db.ts';
import { lookUp, search } from './outside.ts';
import type { Sites } from './sites.ts';

/** Covers move, and names are put right. */
const FRESH = 30 * 24 * 60 * 60_000;

export class Songs {
  constructor(private db: Database, private config: Config, private sites: Sites) {}

  private row = (id: string, source: string | null) => {
    const row = this.db.query<{ song: string; at: number }, [string]>('SELECT song, at FROM songs WHERE key = ?').get(`${source ?? ''}:${id}`);
    return row && { song: JSON.parse(row.song) as Song, at: row.at };
  };

  private keep(id: string, source: string | null, song: Song): void {
    this.db.query('INSERT INTO songs (key, song, at) VALUES (?, ?, ?) ON CONFLICT (key) DO UPDATE SET song = excluded.song, at = excluded.at').run(`${source ?? ''}:${id}`, JSON.stringify(song), Date.now());
  }

  /** What is known of it without asking anybody. */
  known = (id: string, source: string | null): Song | null => this.row(id, source)?.song ?? null;

  async find(id: string, source: string | null): Promise<SongAnswer> {
    const row = this.row(id, source);
    if (row && Date.now() - row.at < FRESH) return { ok: true, song: row.song };
    const answer = await lookUp(id, source, this.config, this.sites.key());
    if (answer.ok) this.keep(id, source, answer.song);
    return answer.ok || !row ? answer : { ok: true, song: row.song };
  }

  async search(words: string): Promise<Song[]> {
    const songs = await search(words);
    for (const song of songs) this.keep(song.id, null, song);
    return songs;
  }
}
