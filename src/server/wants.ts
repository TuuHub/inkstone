// What an agent may do only when the owner says yes.
//
// It is kept as it was asked for, and done the moment they agree. No line is
// held open for it, since that may take days: an agent that asks for the very
// same again hears how it stands, and what came of it.

import type { Want } from '../shared/protocol.ts';
import type { Agent, Auth } from './auth.ts';
import type { Database } from './db.ts';
import { Mistake } from './mistake.ts';
import type { Input } from './tool.ts';

/** What came of a call, as the agent is told. */
export interface Said { text: string; bad: boolean; /** Of one that is put to the owner. */ state?: 'waits' | 'no' }
interface Row { id: string; agent: string; tool: string; input: string; post: string | null; at: number; state: 'waits' | 'doing' | 'done' | 'failed' | 'no'; said: string | null }

const DAY = 24 * 60 * 60_000;
/** An agent whose answer was lost on the way asks once more. After that it means another time. */
const ONCE_MORE = 10 * 60_000;
const MOST = 20;
const SHOWN = 500;
/** Not for a screen, the owner's neither. */
const SECRET = new Set(['key', 'secret', 'repository_key', 'data']);

const WAITS = 'This takes the owner\'s word. They have been asked, and it is done as soon as they say yes. Go on with something else, and ask for the very same later to hear what became of it.';
const NO = 'The owner said no to this. Leave it, unless they bring it up themselves.';

const inOrder = (input: Input) => JSON.stringify(Object.fromEntries(Object.entries(input).sort(([a], [b]) => (a < b ? -1 : 1))));
const shorter = (value: unknown): unknown => {
  if (typeof value === 'string') return value.length > SHOWN ? `${value.slice(0, SHOWN - 1)}…` : value;
  if (Array.isArray(value)) return value.map(shorter);
  return value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([name, one]) => [name, shorter(one)])) : value;
};

export class Wants {
  constructor(private db: Database, private auth: Auth, private tell: (wants: Want[]) => void) {
    // One that was cut short by a stop is put to the owner again.
    db.exec("UPDATE wants SET state = 'waits' WHERE state = 'doing'");
  }

  /** Puts it to the owner, or says how it stands when that was done before. `about`: the post, which may be gone by the second time. */
  put(agent: Agent, tool: string, given: Input, about: () => string | null): Said {
    const now = Date.now();
    this.db.query('DELETE FROM wants WHERE said_at < ? OR (heard_at < ? AND state <> ?)').run(now - DAY, now - ONCE_MORE, 'no');
    const input = inOrder(given);
    const known = this.db.query<Row, [string, string, string]>('SELECT * FROM wants WHERE agent = ? AND tool = ? AND input = ?').get(agent.id, tool, input);
    if (known?.state === 'no') return { text: NO, bad: true, state: 'no' };
    if (known?.said) {
      this.db.query('UPDATE wants SET heard_at = coalesce(heard_at, ?) WHERE id = ?').run(now, known.id);
      return { text: known.said, bad: known.state === 'failed' };
    }
    if (!known) {
      const { waiting } = this.db.query<{ waiting: number }, [string]>("SELECT count(*) AS waiting FROM wants WHERE agent = ? AND state = 'waits'").get(agent.id)!;
      if (waiting >= MOST) throw new Mistake(`${waiting} things wait for the owner's word already. Let them answer those first.`);
      this.db.query('INSERT INTO wants (id, agent, tool, input, post, at) VALUES (?, ?, ?, ?, ?, ?)').run(crypto.randomUUID(), agent.id, tool, input, about(), now);
      this.changed();
    }
    return { text: JSON.stringify({ done: false, waits_for_the_owner: true, message: WAITS }, null, 2), bad: false, state: 'waits' };
  }

  /** All that waits, the oldest first. */
  waiting(): Want[] {
    const names = new Map(this.auth.agents().map(({ id, name }) => [id, name]));
    return this.db.query<Row, []>("SELECT * FROM wants WHERE state = 'waits' ORDER BY at, rowid").all().flatMap(({ id, agent, tool, input, post, at }) => {
      const name = names.get(agent);
      if (name === undefined) return [];
      const given = Object.entries(JSON.parse(input) as Input).filter(([one]) => !SECRET.has(one)).map(([one, value]) => [one, shorter(value)]);
      return [{ id, agent: name, what: tool, given: Object.fromEntries(given) as Input, post, at: new Date(at).toISOString() }];
    });
  }

  /** Whether there was still something to say no to. */
  refuse(id: string): boolean {
    const gone = this.db.query<{ id: string }, [number, string]>("UPDATE wants SET state = 'no', said_at = ? WHERE id = ? AND state = 'waits' RETURNING id").get(Date.now(), id);
    if (gone) this.changed();
    return gone !== null;
  }

  /** The owner said yes: does it, once. Null when somebody was faster, or the agent is gone. */
  async grant(id: string, run: (agent: Agent, tool: string, input: Input) => Promise<Said>): Promise<Said | null> {
    const row = this.db.query<Row, [string]>("UPDATE wants SET state = 'doing' WHERE id = ? AND state = 'waits' RETURNING *").get(id);
    const agent = row && this.auth.agent(row.agent);
    if (!agent) return null;
    this.changed();
    const said = await run(agent, row.tool, JSON.parse(row.input) as Input);
    this.db.query('UPDATE wants SET state = ?, said = ?, said_at = ? WHERE id = ?').run(said.bad ? 'failed' : 'done', said.text, Date.now(), id);
    return said;
  }

  /** Something came or went, an agent perhaps with all it wanted. */
  changed = (): void => this.tell(this.waiting());
}
