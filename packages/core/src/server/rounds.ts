// What is to reach somebody elsewhere, kept until it has: tried again for a
// while, and gone on with after a stop.

import type { Database } from './db.ts';

/** Between one try and the next. After the last it is given up. */
const WAITS = [5_000, 30_000, 2 * 60_000, 8 * 60_000];

export class Rounds {
  private running = new Set<string>();
  private naps = new Map<string, () => void>();

  /** `send`: what went wrong, null when it got there, undefined when there is nobody there any more. */
  constructor(private db: Database, private table: 'notices' | 'reminders', private to: 'listener' | 'way', private send: (to: string, id: string, said: string) => Promise<string | null | undefined>, private waits = WAITS) {}

  get busy(): boolean { return this.running.size > 0; }

  add(to: string, said: string): void {
    this.db.query(`INSERT INTO ${this.table} (id, ${this.to}, said) VALUES (?, ?, ?)`).run(`msg_${crypto.randomUUID()}`, to, said);
    void this.run(to);
  }

  /** Nobody is there any more. */
  forget(to: string): void {
    this.db.query(`DELETE FROM ${this.table} WHERE ${this.to} = ?`).run(to);
    this.naps.get(to)?.();
  }

  resume(): void {
    for (const { to } of this.db.query<{ to: string }, []>(`SELECT DISTINCT ${this.to} AS "to" FROM ${this.table}`).all()) void this.run(to);
  }

  private nap = (to: string, ms: number) => new Promise<void>((resolve) => {
    const done = () => { clearTimeout(timer); this.naps.delete(to); resolve(); };
    const timer = setTimeout(done, ms);
    timer.unref?.();
    this.naps.set(to, done);
  });

  /** One after another, so that nobody hears of a change before what it changed. */
  private async run(to: string): Promise<void> {
    if (this.running.has(to)) return;
    this.running.add(to);
    try {
      for (;;) {
        const next = this.db.query<{ id: string; said: string }, [string]>(`SELECT id, said FROM ${this.table} WHERE ${this.to} = ? ORDER BY rowid LIMIT 1`).get(to);
        if (!next) return;
        for (let tries = 0; ; tries += 1) {
          const trouble = await this.send(to, next.id, next.said);
          if (trouble === undefined) return;
          if (!trouble || tries >= this.waits.length) break;
          await this.nap(to, this.waits[tries]!);
        }
        this.db.query(`DELETE FROM ${this.table} WHERE id = ?`).run(next.id);
      }
    } catch (error) {
      console.error(this.table, error);
    } finally {
      this.running.delete(to);
    }
  }
}
