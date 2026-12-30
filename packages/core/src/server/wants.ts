// What an agent may do only when the owner says yes.
//
// It is kept as it was asked for, and done the moment they agree. No line is
// held open for it, since that may take days: an agent that asks for the very
// same again hears how it stands, and what came of it.

import type { Post } from '../shared/model.ts';
import type { Want } from '../shared/protocol.ts';
import type { Agent, Auth } from './auth.ts';
import type { Database } from './db.ts';
import { Mistake } from './mistake.ts';
import type { Input } from './tool.ts';

/** What came of a call, as the agent is told. */
export interface Said { text: string; bad: boolean; /** Of one that is put to the owner. */ state?: 'waits' | 'no' }
/** The same for one that asked for it a while ago. */
export interface News { what: string; given: Input; done: boolean; result?: unknown; message?: string }
interface Row { id: string; agent: string; tool: string; input: string; post: string | null; meant: string | null; at: number; state: 'waits' | 'doing' | 'done' | 'failed' | 'no'; said: string | null }

const DAY = 24 * 60 * 60_000;
/** An agent whose answer was lost on the way asks once more. After that it means another time. */
const ONCE_MORE = 10 * 60_000;
const MOST = 20;
const SHOWN = 500;
/** Not for a screen, the owner's neither. */
const SECRET = new Set(['key', 'secret', 'repository_key', 'data']);

/** A turn ends, and nobody calls the agent back: one that means to say how it went has to stay for it. */
export const HEAR = 'Tell them so. To hear what comes of it, call wait_for_comments, now if you are to say how it went: nobody calls you back.';
const WAITS = `This takes the owner's word. They have been asked, and it is done as soon as they say yes. ${HEAR}`;
const NO = 'The owner said no to this. Leave it, unless they bring it up themselves.';

const inOrder = (input: Input) => JSON.stringify(Object.fromEntries(Object.entries(input).sort(([a], [b]) => (a < b ? -1 : 1))));
const shorter = (value: unknown): unknown => {
  if (typeof value === 'string') return value.length > SHOWN ? `${value.slice(0, SHOWN - 1)}…` : value;
  if (Array.isArray(value)) return value.map(shorter);
  return value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([name, one]) => [name, shorter(one)])) : value;
};
const shown = (input: string): Input => Object.fromEntries(Object.entries(JSON.parse(input) as Input).filter(([one]) => !SECRET.has(one)).map(([one, value]) => [one, shorter(value)]));
/** What was given by a name, by the id it had when it was asked for. */
const bound = ({ input, post, meant }: Pick<Row, 'input' | 'post' | 'meant'>): Input => ({ ...(post !== null && (JSON.parse(input) as Input).post !== undefined ? { post } : {}), ...JSON.parse(meant ?? '{}') as Input });
const inJson = (text: string): unknown => { try { return JSON.parse(text); } catch { return text; } };

export class Wants {
  /** There is something an agent has not heard yet. */
  onNews: () => void = () => undefined;

  constructor(private db: Database, private auth: Auth, private tell: (wants: Want[]) => void) {
    // One that was cut short by a stop is put to the owner again.
    db.query("UPDATE wants SET state = 'waits' WHERE state = 'doing'").run();
  }

  /**
   * Puts it to the owner, or says how it stands when that was done before. `about`: the post, which may be gone by the second time,
   * and what else it names, by id: a name can be another's by the time the owner says yes.
   */
  put(agent: Agent, tool: string, given: Input, about: () => { post: string | null; meant?: Input }): Said {
    const now = this.tidy();
    const input = inOrder(given);
    const known = this.db.query<Row, [string, string, string]>('SELECT * FROM wants WHERE agent = ? AND tool = ? AND input = ?').get(agent.id, tool, input);
    if (known?.state === 'no' || known?.said) this.heard([known.id]);
    if (known?.state === 'no') return { text: NO, bad: true, state: 'no' };
    if (known?.said) {
      return { text: known.said, bad: known.state === 'failed' };
    }
    if (!known) {
      const { waiting } = this.db.query<{ waiting: number }, [string]>("SELECT count(*) AS waiting FROM wants WHERE agent = ? AND state = 'waits'").get(agent.id)!;
      if (waiting >= MOST) throw new Mistake(`${waiting} things wait for the owner's word already. Let them answer those first.`);
      const { post, meant = {} } = about();
      this.db.query('INSERT INTO wants (id, agent, tool, input, post, meant, at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(crypto.randomUUID(), agent.id, tool, input, post, JSON.stringify(meant), now);
      this.changed();
    }
    return { text: JSON.stringify({ done: false, waits_for_the_owner: true, message: WAITS }, null, 2), bad: false, state: 'waits' };
  }

  /** Which posts were meant when this agent asked for the same several to be deleted before, and may still ask what came of it. */
  meant(agent: Agent, given: Input): string[] | null {
    this.tidy();
    const row = this.db.query<{ posts: string }, [string, string]>('SELECT posts FROM wanted_together WHERE agent = ? AND input = ?').get(agent.id, inOrder(given));
    return row && JSON.parse(row.posts) as string[];
  }

  mean(agent: Agent, given: Input, posts: unknown[]): void {
    this.db.query('INSERT OR REPLACE INTO wanted_together (agent, input, posts) VALUES (?, ?, ?)').run(agent.id, inOrder(given), JSON.stringify(posts));
  }

  /** What nobody needs to know any more goes. */
  private tidy(): number {
    const now = Date.now();
    this.db.query('DELETE FROM wants WHERE said_at < ? OR (heard_at < ? AND state <> ?)').run(now - DAY, now - ONCE_MORE, 'no');
    this.db.query("DELETE FROM wanted_together WHERE NOT EXISTS (SELECT 1 FROM wants, json_each(wanted_together.posts) AS one WHERE wants.agent = wanted_together.agent AND wants.tool = 'delete' AND wants.post = one.value)").run();
    return now;
  }

  /**
   * Something an agent asked for or did itself, by `name`, and that came to its end elsewhere: a post
   * reached readers, or somebody saw to it on its own page. The last one of a post is what counts.
   */
  settled(name: string, tool: string, { id: post, title }: Pick<Post, 'id' | 'title'>, state: 'done' | 'failed' | 'no', said: string | null): void {
    const agent = this.auth.agents().find((one) => one.name === name);
    if (!agent) return;
    const now = this.tidy();
    // With its title, which none of the tools takes: whoever asks for the same again gets no old answer.
    this.db.query("DELETE FROM wants WHERE agent = ? AND tool = ? AND post = ? AND json_extract(input, '$.title') IS NOT NULL").run(agent.id, tool, post);
    this.db.query('INSERT INTO wants (id, agent, tool, input, post, at, state, said, said_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)').run(crypto.randomUUID(), agent.id, tool, inOrder({ post, title }), post, now, state, said, now);
    this.onNews();
  }

  /** What became of all this agent asked for and has not heard of, the oldest first, by id. */
  news(agent: Agent): Map<string, News> {
    const rows = this.db.query<Row, [string]>("SELECT * FROM wants WHERE agent = ? AND state IN ('done', 'failed', 'no') AND heard_at IS NULL ORDER BY said_at, rowid").all(agent.id);
    return new Map(rows.map(({ id, tool, input, state, said }) => [id, {
      what: tool, given: shown(input), done: state === 'done',
      ...(state === 'done' ? { result: inJson(said ?? '') } : { message: state === 'no' ? NO : said ?? '' }),
    }]));
  }

  heard(ids: Iterable<string>): void {
    for (const id of ids) this.db.query('UPDATE wants SET heard_at = coalesce(heard_at, ?) WHERE id = ?').run(Date.now(), id);
  }

  /** All that waits, the oldest first. */
  waiting(): Want[] {
    const names = new Map(this.auth.agents().map(({ id, name }) => [id, name]));
    return this.db.query<Row, []>("SELECT * FROM wants WHERE state = 'waits' ORDER BY at, rowid").all().flatMap(({ id, agent, tool, input, post, meant, at }) => {
      const name = names.get(agent);
      if (name === undefined) return [];
      return [{ id, agent: name, what: tool, given: { ...shown(input), ...bound({ input, post, meant }) }, post, at: new Date(at).toISOString() }];
    });
  }

  /** Whether there was still something to say no to. */
  refuse(id: string): boolean {
    const gone = this.db.query<{ id: string }, [number, string]>("UPDATE wants SET state = 'no', said_at = ? WHERE id = ? AND state = 'waits' RETURNING id").get(Date.now(), id);
    if (gone) { this.changed(); this.onNews(); }
    return gone !== null;
  }

  /** The owner said yes: does it, once. Null when somebody was faster, or the agent is gone. */
  async grant(id: string, run: (agent: Agent, tool: string, input: Input) => Promise<Said>): Promise<Said | null> {
    const row = this.db.query<Row, [string]>("UPDATE wants SET state = 'doing' WHERE id = ? AND state = 'waits' RETURNING *").get(id);
    const agent = row && this.auth.agent(row.agent);
    if (!agent) return null;
    this.changed();
    const said = await run(agent, row.tool, { ...JSON.parse(row.input) as Input, ...bound(row) });
    this.db.query('UPDATE wants SET state = ?, said = ?, said_at = ? WHERE id = ?').run(said.bad ? 'failed' : 'done', said.text, Date.now(), id);
    this.onNews();
    return said;
  }

  /** Something came or went, an agent perhaps with all it wanted. */
  changed = (): void => this.tell(this.waiting());
}
