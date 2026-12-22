// A request that is sent again because its answer got lost counts once. Whoever
// sends it gives it a key of its own (Idempotency-Key); the second time they
// hear what came of the first.

import { hash } from './auth.ts';
import type { Database } from './db.ts';
import type { Done, Input } from './tool.ts';

const DAY = 24 * 60 * 60_000;

export class Once {
  private doing = new Set<string>();
  constructor(private db: Database) {}

  /** `busy`: the first is still under way. `other`: the key was given to something else before. */
  async do(agent: string, key: string, name: string, input: Input, run: () => Promise<Done>): Promise<Done | 'busy' | 'other'> {
    const now = Date.now();
    const asked = hash(JSON.stringify([name, input]));
    this.db.query('DELETE FROM once WHERE at < ?').run(now - DAY);
    const known = this.db.query<{ asked: string; said: string }, [string, string]>('SELECT asked, said FROM once WHERE agent = ? AND key = ?').get(agent, hash(key));
    if (known) return known.asked === asked ? { value: JSON.parse(known.said) as unknown } : 'other';
    const mark = `${agent} ${key}`;
    if (this.doing.has(mark)) return 'busy';
    this.doing.add(mark);
    try {
      const done = await run();
      // What went wrong changed nothing and can be tried again, and what waits for the owner is known where it waits.
      if ('value' in done && !done.waits) this.db.query('INSERT INTO once (agent, key, asked, said, at) VALUES (?, ?, ?, ?, ?)').run(agent, hash(key), asked, JSON.stringify(done.value ?? null), now);
      return done;
    } finally { this.doing.delete(mark); }
  }
}
