// Makes a public issue of each problem that somebody reported in the app. Run
// by .github/workflows/reports.yml, every quarter of an hour.
//
// REPORTS takes a report from anybody who posts one, and holds it for 30 days
// at most. To this workflow, which shows who it is with a token that GitHub
// signs for it, it gives those that wait and deletes them. There is no key.

import { HOME, REPORTS } from '#core/shared/version.ts';
import { reportFrom, type Report } from '#core/shared/report.ts';

export interface Kept extends Report { id: string }

const REPOSITORY = new URL(HOME).pathname.slice(1);
const LABEL = 'from the app';
/** An issue holds 65,536 characters, and takes none that is longer. */
const LONGEST_LOG = 24_000;
const PAGE = 100;

/** By this it is known which report an issue was made of. */
const markOf = (id: string) => `<!-- report ${id} -->`;

/** What strangers wrote calls nobody and points at no other issue. */
const quiet = (text: string) => text
  .replace(/@(?=[\w-])/gu, '@\u200b')
  .replace(/#(?=\d)/gu, '#\u200b')
  .replace(/\bGH-(?=\d)/giu, '$&\u200b')
  .replace(/(github\.com)(?=\/)/giu, '$1\u200b');
/** Nor does it bring pictures or HTML of its own. A title has none: it is shown to the letter. */
const plain = (text: string) => quiet(text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('![', '!\\['));

export function issueOf({ id, what, where, log }: Kept): { title: string; body: string; labels: string[] } {
  const first = what.split('\n')[0]!.trim();
  const letters = [...first];
  return {
    title: quiet(letters.length > 80 ? `${letters.slice(0, 79).join('')}…` : first),
    body: [
      markOf(id), '### What happens', plain(what),
      ...(where ? ['### Where', plain(where)] : []),
      ...(log ? ['### Log', `\`\`\`text\n${log.slice(-LONGEST_LOG).replace(/`{3,}/gu, '``')}\n\`\`\``] : []),
      '---', 'Reported in the app. Whoever wrote it may not see an answer here.',
    ].join('\n\n'),
    labels: [LABEL],
  };
}

type Call = (path: string, init?: { method: string; body: string }) => Promise<unknown>;
export interface Source { waiting(): Promise<{ id: string }[]>; drop(id: string): Promise<void> }

/**
 * Stopped anywhere it can be run again: a report leaves only once its issue is there, and an issue that is there is not
 * made twice. One that fails holds up none behind it, and one that says nothing just leaves.
 */
export async function makeIssues(source: Source, github: Call): Promise<number> {
  const waiting = await source.waiting();
  if (!waiting.length) return 0;
  const there: string[] = [];
  // Newer ones may stand before one whose report did not leave. None waits for longer than 30 days.
  const since = new Date(Date.now() - 31 * 86_400_000).toISOString();
  for (let page = 1, got = PAGE; got === PAGE; page += 1) {
    const issues = await github(`issues?${new URLSearchParams({ labels: LABEL, state: 'all', since, per_page: String(PAGE), page: String(page) })}`) as { body: string | null }[];
    there.push(...issues.map(({ body }) => body ?? ''));
    got = issues.length;
  }
  let made = 0;
  const failed: unknown[] = [];
  for (const one of waiting) {
    const report = reportFrom(one);
    try {
      if (report && !there.some((body) => body.startsWith(markOf(one.id)))) {
        await github('issues', { method: 'POST', body: JSON.stringify(issueOf({ id: one.id, ...report })) });
        made += 1;
      }
      await source.drop(one.id);
    } catch (error) { failed.push(error); }
  }
  if (failed.length) throw new AggregateError(failed, `${failed.length} of ${waiting.length} failed`);
  return made;
}

if (import.meta.main) {
  const { ACTIONS_ID_TOKEN_REQUEST_URL: at, ACTIONS_ID_TOKEN_REQUEST_TOKEN: as, GITHUB_TOKEN } = process.env;
  const checked = async (answer: Response) => { if (!answer.ok) throw new Error(`${new URL(answer.url).host} answered ${answer.status}`); return answer.json(); };
  const timed = () => ({ signal: AbortSignal.timeout(20_000) });
  const { value } = await checked(await fetch(`${at}&audience=${encodeURIComponent(REPORTS)}`, { ...timed(), headers: { Authorization: `Bearer ${as}` } })) as { value: string };
  const headers = { Authorization: `Bearer ${value}` };
  const made = await makeIssues({
    waiting: async () => (await checked(await fetch(REPORTS, { ...timed(), headers })) as { reports: { id: string }[] }).reports,
    drop: async (id) => { await checked(await fetch(`${REPORTS}/${encodeURIComponent(id)}`, { ...timed(), method: 'DELETE', headers })); },
  }, async (path, init) => checked(await fetch(`https://api.github.com/repos/${REPOSITORY}/${path}`, { ...timed(), ...init, headers: { Authorization: `Bearer ${GITHUB_TOKEN}`, Accept: 'application/vnd.github+json' } })));
  console.log(`${made} new`);
}
