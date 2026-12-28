// How the workflows of each commit stand. GitHub tells it as it happens (a webhook, `HOOK_SECRET`),
// and is asked now and then for what was missed: whoever has no key may ask 60 times an hour,
// and `keep.ts` takes 40 of them.

import { Database } from 'bun:sqlite';
import { createHmac } from 'node:crypto';

import { sameText } from '@bunizao/sign-in';

const DAY = 24 * 60 * 60_000;
/** What builds the preview. It is said as the preview, and not as a check. */
const PREVIEW = 'Preview';
const WRONG = new Set(['failure', 'timed_out', 'startup_failure', 'action_required']);

/** The part of GitHub's workflow run that is used. */
export interface Run { id: number; run_attempt: number; name: string; head_sha: string; status: string; conclusion: string | null; html_url: string }
export type Standing = 'passed' | 'running' | 'failed' | 'stopped';
export interface Checks { /** Null while nothing is known. */ all: Standing | null; /** Where to read on: what failed, if something did. */ url: string | null; /** Which failed. */ failed: string[]; preview: Standing | null; previewUrl: string | null }

const standing = ({ status, conclusion }: Pick<Run, 'status' | 'conclusion'>): Standing => (status !== 'completed' ? 'running'
  : WRONG.has(conclusion ?? '') ? 'failed' : conclusion === 'cancelled' ? 'stopped' : 'passed');

export class Workflows {
  constructor(private db: Database, private now = Date.now) {
    db.exec('CREATE TABLE IF NOT EXISTS runs (head TEXT, name TEXT, id INTEGER NOT NULL, attempt INTEGER NOT NULL, status TEXT NOT NULL, conclusion TEXT, url TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (head, name)) STRICT');
  }

  /** The last word on each. They do not always come in the order they were said. */
  note(run: Run): void {
    this.db.query('DELETE FROM runs WHERE at < ?').run(this.now() - 90 * DAY);
    this.db.query(`INSERT INTO runs VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8) ON CONFLICT (head, name) DO UPDATE SET id = ?3, attempt = ?4, status = ?5, conclusion = ?6, url = ?7, at = ?8
      WHERE ?3 > id OR (?3 = id AND (?4 > attempt OR (?4 = attempt AND (status <> 'completed' OR ?5 = 'completed'))))`)
      .run(run.head_sha, run.name, run.id, run.run_attempt, run.status, run.conclusion, run.html_url, this.now());
  }

  of(head: string): Checks {
    const runs = this.db.query<{ name: string; status: string; conclusion: string | null; url: string }, [string]>('SELECT * FROM runs WHERE head = ? ORDER BY name').all(head)
      .map(({ name, url, ...one }) => ({ name, url: /^https:\/\/github\.com\//u.test(url) ? url : null, is: standing(one) }));
    const preview = runs.find(({ name }) => name === PREVIEW);
    const rest = runs.filter(({ name }) => name !== PREVIEW);
    const worst = (['failed', 'running', 'stopped', 'passed'] as const).map((is) => rest.find((one) => one.is === is)).find(Boolean);
    return { all: worst?.is ?? null, url: worst?.url ?? null, failed: rest.filter(({ is }) => is === 'failed').map(({ name }) => name), preview: preview?.is ?? null, previewUrl: preview?.url ?? null };
  }

  /** What GitHub sends by itself. Anybody can send something here, so it is only believed with the signature. */
  hear(secret: string, signature: string | null, body: string): boolean {
    if (!secret || !sameText(signature ?? '', `sha256=${createHmac('sha256', secret).update(body).digest('hex')}`)) return false;
    const { workflow_run: run } = JSON.parse(body) as { workflow_run?: Run };
    if (run && typeof run.head_sha === 'string') this.note(run);
    return true;
  }

  private asked = new Set<string>();
  /** The newest hundred at once, and each commit that is not among them once by itself. */
  async ask(repo: string, heads: string[], get = fetch): Promise<void> {
    const runs = async (which: string) => {
      const answer = await get(`https://api.github.com/repos/${repo}/actions/runs?event=pull_request&per_page=100${which}`, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'inkstone-previews' }, signal: AbortSignal.timeout(30_000) });
      if (!answer.ok) throw new Error(`GitHub: ${answer.status}`);
      for (const run of (await answer.json() as { workflow_runs: Run[] }).workflow_runs) this.note(run);
    };
    await runs('');
    for (const head of heads.filter((one) => !this.asked.has(one) && !this.of(one).all).slice(0, 10)) {
      this.asked.add(head);
      await runs(`&head_sha=${head}`);
    }
  }
}
