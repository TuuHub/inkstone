// Files handed to a site by a commit to its repository. There is no `git`
// here: at the edge nothing else can run, so it goes over the web, to GitHub
// and to Gitea or Forgejo. One change is one commit, whatever it is made of.

import { createHash } from 'node:crypto';

export interface Repo {
  host: 'github' | 'gitea';
  /** Where its API answers, without a slash at the end. */
  api: string;
  /** `owner/name`. */
  name: string;
  /** Where a browser finds it. */
  web: string;
  branch: string;
  key: string;
}

/** `null` takes a file away. */
export type Changes = Map<string, string | null>;

export type RepoField = 'address' | 'branch' | 'key';
/** What stands in the way, by the field to look at. */
export class RepoTrouble extends Error {
  constructor(readonly field: RepoField | null, message: string) { super(message); }
}

const TRIES = 4;
const NEARBY = 8;
const inPath = (path: string) => path.split('/').map(encodeURIComponent).join('/');
/** What git calls a file with this in it. */
export const nameOf = (text: string) => { const bytes = Buffer.from(text); return createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex'); };

interface Answer<T> { status: number; ok: boolean; data: T }

async function ask<T = Record<string, unknown>>({ host, api, key }: Pick<Repo, 'host' | 'api' | 'key'>, method: string, path: string, body?: unknown): Promise<Answer<T>> {
  let response: Response;
  try {
    response = await fetch(`${api}/${path}`, {
      method,
      headers: {
        Accept: host === 'github' ? 'application/vnd.github+json' : 'application/json', Authorization: `${host === 'github' ? 'Bearer' : 'token'} ${key}`, 'User-Agent': 'inkstone',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      // A key goes to nobody but whom it was given for. GitHub sends a renamed repository's reader on, within its own API.
      redirect: method === 'GET' && host === 'github' ? 'follow' : 'manual',
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    throw new RepoTrouble('address', 'The repository did not answer');
  }
  return { status: response.status, ok: response.ok, data: await response.json().catch(() => ({})) as T };
}

/** Anything but the expected, in words. */
function wrong({ status }: Answer<unknown>): RepoTrouble {
  if (status === 401) return new RepoTrouble('key', 'The repository does not know this key');
  if (status === 403) return new RepoTrouble('key', 'This key may not write to the repository');
  if (status === 404) return new RepoTrouble('address', 'There is no such repository, or this key may not see it');
  return new RepoTrouble(null, `The repository answered ${status}`);
}
const need = <T>(answer: Answer<T>): T => { if (!answer.ok) throw wrong(answer); return answer.data; };

/** Finds out what stands at an address, and whether the key opens it. Nothing is written yet. */
export async function openRepo({ address, branch, key }: { address: string; branch?: string; key: string }): Promise<Repo> {
  const url = URL.parse(/^[a-z]+:\/\//iu.test(address) ? address.trim() : `https://${address.trim()}`);
  const parts = url?.pathname.replace(/\.git\/?$/u, '').split('/').filter(Boolean) ?? [];
  if (!url || !/^https?:$/u.test(url.protocol) || url.username || parts.length < 2) throw new RepoTrouble('address', 'Not the address of a repository');
  if (!key) throw new RepoTrouble('key', 'A key is needed to write there');
  const github = /^(?:www\.)?github\.com$/iu.test(url.hostname);
  if (/(?:^|\.)gitlab\./iu.test(url.hostname)) throw new RepoTrouble('address', 'Only GitHub, Gitea and Forgejo so far');
  // Gitea may live in a folder of its host.
  const name = (github ? parts.slice(0, 2) : parts.slice(-2)).join('/');
  const under = github ? '' : parts.slice(0, -2).map((part) => `/${part}`).join('');
  const place = { host: github ? 'github' as const : 'gitea' as const, api: github ? 'https://api.github.com' : `${url.origin}${under}/api/v1`, key };
  const found = need(await ask<{ default_branch?: string; html_url?: string; permissions?: { push?: boolean }; archived?: boolean; empty?: boolean }>(place, 'GET', `repos/${name}`));
  if (!found.default_branch) throw new RepoTrouble('address', 'Only GitHub, Gitea and Forgejo so far');
  if (found.archived || found.permissions?.push === false) throw new RepoTrouble('key', 'This key may not write to the repository');
  const repo: Repo = { ...place, name, web: found.html_url ?? url.href, branch: branch?.trim() || found.default_branch };
  await tipOf(repo);
  // Reading is one permission and writing another. A loose piece that nothing points to tells, and is swept up in time.
  if (github) need(await ask(repo, 'POST', `repos/${name}/git/blobs`, { content: 'inkstone', encoding: 'utf-8' }));
  return repo;
}

/** The commit a branch is at. */
async function tipOf(repo: Repo): Promise<string> {
  const answer = await ask<{ commit?: { sha?: string; id?: string } }>(repo, 'GET', `repos/${repo.name}/branches/${inPath(repo.branch)}`);
  if (answer.status === 404 || answer.status === 409) throw new RepoTrouble('branch', 'There is no such branch');
  const { commit } = need(answer);
  return commit?.sha ?? commit?.id ?? '';
}

interface Entry { name: string; type: string; sha: string }

/** What lies in a folder. Empty when there is none. */
export async function listed(repo: Repo, folder = ''): Promise<Entry[]> {
  const answer = await ask<Entry[]>(repo, 'GET', `repos/${repo.name}/contents/${inPath(folder)}?ref=${encodeURIComponent(repo.branch)}`);
  if (answer.status === 404) return [];
  const data = need(answer);
  return Array.isArray(data) ? data : [];
}

/** Only what makes a difference, with the name of what is there now. */
async function newsIn(repo: Repo, changes: Changes): Promise<{ path: string; text: string | null; was: string | null }[]> {
  const all = [...changes];
  const news: { path: string; text: string | null; was: string | null }[] = [];
  for (let at = 0; at < all.length; at += NEARBY) {
    news.push(...(await Promise.all(all.slice(at, at + NEARBY).map(async ([path, text]) => {
      const answer = await ask<{ sha?: string }>(repo, 'GET', `repos/${repo.name}/contents/${inPath(path)}?ref=${encodeURIComponent(repo.branch)}`);
      const was = answer.status === 404 ? null : need(answer).sha ?? null;
      return { path, text, was };
    }))).filter(({ text, was }) => (text === null ? was !== null : was !== nameOf(text))));
  }
  return news;
}

/**
 * Puts it there as one commit, or makes none when all of it was there already.
 * `mine`: the names of what was last put there. A file that is anything else is
 * somebody's own by now: it stays as it is, and its path is given back.
 */
export async function commit(repo: Repo, changes: Changes, message: string, mine: ReadonlyMap<string, string>): Promise<string[]> {
  for (let tries = 1; ; tries += 1) {
    const tip = await tipOf(repo);
    const all = await newsIn(repo, changes);
    const theirs = all.filter(({ path, was }) => was !== null && was !== mine.get(path)).map(({ path }) => path);
    const news = all.filter(({ path }) => !theirs.includes(path));
    if (!news.length) return theirs;
    const done = await (repo.host === 'github' ? onGitHub : onGitea)(repo, tip, news, message);
    if (done.ok) return theirs;
    // Somebody else was faster. What they did stays: this goes on top of it.
    if (tries === TRIES || await tipOf(repo) === tip) throw wrong(done);
    await new Promise((resolve) => { setTimeout(resolve, 300 * tries); });
  }
}

type News = Awaited<ReturnType<typeof newsIn>>;

async function onGitHub(repo: Repo, tip: string, news: News, message: string): Promise<Answer<unknown>> {
  const at = `repos/${repo.name}/git`;
  const { tree } = need(await ask<{ tree: { sha: string } }>(repo, 'GET', `${at}/commits/${tip}`));
  const next = await ask<{ sha: string }>(repo, 'POST', `${at}/trees`, { base_tree: tree.sha, tree: news.map(({ path, text }) => ({ path, mode: '100644', type: 'blob', ...(text === null ? { sha: null } : { content: text }) })) });
  if (!next.ok) return next;
  const made = need(await ask<{ sha: string }>(repo, 'POST', `${at}/commits`, { message, tree: next.data.sha, parents: [tip] }));
  return ask(repo, 'PATCH', `${at}/refs/heads/${inPath(repo.branch)}`, { sha: made.sha, force: false });
}

const onGitea = (repo: Repo, _tip: string, news: News, message: string): Promise<Answer<unknown>> => ask(repo, 'POST', `repos/${repo.name}/contents`, {
  branch: repo.branch, message,
  files: news.map(({ path, text, was }) => ({ operation: text === null ? 'delete' : was ? 'update' : 'create', path, ...(was ? { sha: was } : {}), ...(text === null ? {} : { content: Buffer.from(text).toString('base64') }) })),
});
