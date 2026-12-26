// Which model is asked: the one that is chosen under settings, or else what the
// environment names. The keys stay in here.

import { say } from '../../../models/src/ask.ts';
import type { Model } from '../../../models/src/makers.ts';
import { troubleFrom } from '../../../models/src/trouble.ts';
import { MODEL_MAKERS, NEW_MODEL_CHOICE, readModelChoice, type ModelChoice, type ModelMaker, type ModelSettings, type ModelTrouble } from '../shared/models.ts';
import type { Config } from './config.ts';
import type { Database } from './db.ts';
import type { Lock } from './lock.ts';
import { allModels } from './outside.ts';

export class Models {
  constructor(private db: Database, private config: Config, private lock?: Lock) {}

  get choice(): ModelChoice {
    const row = this.db.query<{ choice: string }, []>('SELECT choice FROM model').get();
    const kept = row ? JSON.parse(row.choice) as Partial<ModelChoice> : {};
    return { ...NEW_MODEL_CHOICE, ...kept, models: { ...NEW_MODEL_CHOICE.models, ...kept.models } };
  }

  /** Where nothing lies outside the database to lock it with, it lies there as the one for speech does. */
  private key(maker: ModelMaker): string {
    const kept = this.db.query<{ key: string; locked: number }, [string]>('SELECT key, locked FROM model_keys WHERE maker = ?').get(maker);
    return (kept?.locked ? this.lock?.open(kept.key) : kept?.key) ?? '';
  }

  private get chosen(): Model | null {
    const { maker, models, address } = this.choice;
    const [key, model] = [this.key(maker), models[maker]];
    return model && (maker === 'custom' ? address : key) ? { maker, address, key, model, ...(maker === 'custom' ? { mayAsk: this.config.mayAsk } : {}) } : null;
  }

  /** The one to ask. What was chosen in the app goes before what the server was given. */
  get now(): Model | null { return this.chosen ?? (this.config.ask && { maker: 'custom', whole: true, ...this.config.ask }); }

  async settings(): Promise<ModelSettings> {
    const { choice, chosen, now } = this;
    const known = choice.maker === 'custom' ? [] : await allModels().catch(() => []);
    return {
      choice,
      keys: Object.fromEntries(MODEL_MAKERS.map((maker) => [maker, Boolean(this.key(maker))])) as Record<ModelMaker, boolean>,
      models: known.filter(({ provider, writes }) => provider === choice.maker && writes).map(({ id, name }) => ({ id: id.slice(choice.maker.length + 1), name })),
      now: now && { from: chosen ? 'app' : 'server', model: now.model },
    };
  }

  /** Null when all of it was taken, or what was not. */
  async choose(input: Record<string, unknown>): Promise<string | null> {
    const read = readModelChoice(input);
    if ('bad' in read) return read.bad;
    const { address } = read.set;
    if (address && !await this.config.mayAsk(address)) return 'inside';
    const { choice } = this;
    this.db.transaction(() => {
      this.db.query('DELETE FROM model').run();
      this.db.query('INSERT INTO model (choice) VALUES (?)').run(JSON.stringify({ ...choice, ...read.set, models: { ...choice.models, ...read.set.models } }));
      // The key to one place is not sent on to another.
      if (address !== undefined && URL.parse(address)?.origin !== URL.parse(choice.address)?.origin) this.setKey('custom', '');
    })();
    return null;
  }

  setKey(maker: ModelMaker, key: string): void {
    if (key) this.db.query('INSERT OR REPLACE INTO model_keys (maker, key, locked) VALUES (?, ?, ?)').run(maker, this.lock?.seal(key) ?? key, this.lock ? 1 : 0);
    else this.db.query('DELETE FROM model_keys WHERE maker = ?').run(maker);
  }

  /** A word with it, to see whether it is there. Null when it is. */
  async test(): Promise<ModelTrouble | null> {
    const { now } = this;
    if (!now) return { kind: 'missing' };
    try { await say(now, { messages: [{ role: 'user', content: 'Answer with the word yes.' }], timeout: 30_000 }); return null; } catch (error) { return troubleFrom(error, now.key); }
  }
}
