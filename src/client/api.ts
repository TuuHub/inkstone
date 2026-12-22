import type { Issue } from '../shared/checks.ts';
import type { CreditModel, PhotosAnswer, PieceAnswer, Song, SongAnswer } from '../shared/outside.ts';
import type { CodeRule, DirectiveGrammar } from '../shared/text/grammar.ts';

export interface Me {
  owner: boolean;
  passkeys: number;
  name: string;
  logo: string;
  logoInk: boolean;
}

export interface Library extends Me {
  directives: DirectiveGrammar;
  code: Record<string, CodeRule>;
  /** Whether the site shows pieces of a text on request. */
  previews: boolean;
  songSources: { key: string; label: string; address: string }[];
  site: { post: string; translation: string };
  origin: string;
}

export type Permission = 'read' | 'write' | 'publish';
export interface Agent { id: string; name: string; may: Permission; createdAt: string; seenAt: string | null }
export interface VersionInfo { id: number; title: string; before: string; at: string }

export class Refused extends Error {
  constructor(readonly status: number, readonly data: Record<string, unknown>) { super(String(data.error ?? status)); }
}

async function ask<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`/api/${path}`, {
    method,
    signal,
    cache: 'no-store',
    ...(body instanceof Blob ? { body, headers: { 'Content-Type': body.type } }
      : body === undefined ? {} : { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }),
  });
  const data = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) throw new Refused(response.status, data);
  return data as T;
}

const get = <T>(path: string, signal?: AbortSignal) => ask<T>('GET', path, undefined, signal);
const post = <T>(path: string, body?: unknown) => ask<T>('POST', path, body);

export const api = {
  me: () => get<Me | Library>('me'),
  useLink: (code: string) => post('login/link', { code }),
  loginOptions: () => post<never>('login/options'),
  login: (answer: unknown) => post('login/passkey', answer),
  logout: () => post('logout'),
  passkeyOptions: () => post<never>('passkey/options'),
  addPasskey: (answer: unknown) => post('passkey/register', answer),

  agents: () => get<{ agents: Agent[] }>('agents').then(({ agents }) => agents),
  addAgent: (name: string, may: Permission) => post<{ agent: Agent; key: string }>('agents', { name, may }),
  allowAgent: (id: string, may: Permission) => ask('PATCH', `agents/${id}`, { may }),
  removeAgent: (id: string) => ask('DELETE', `agents/${id}`),

  publish: (post_: string) => post<{ release: string } | { issues: Issue[] }>(`posts/${post_}/publish`),
  unpublish: (id: string) => post(`posts/${id}/unpublish`),
  adopt: (id: string) => post<{ ok: boolean }>(`posts/${id}/adopt`),
  dismiss: (id: string) => post(`posts/${id}/dismiss`),
  keep: (id: string) => post(`posts/${id}/keep`),
  takeBack: (id: string) => post(`posts/${id}/take-back`),
  without: (id: string, body: string) => post<{ doc: object | null }>(`posts/${id}/without`, { body }),
  retry: (release: string) => post(`releases/${release}/retry`),

  versions: (body: string) => get<{ versions: VersionInfo[] }>(`versions/${encodeURIComponent(body)}`).then(({ versions }) => versions),
  /** How a text stood then, as Yjs keeps it. */
  version: async (id: number): Promise<Uint8Array> => {
    const response = await fetch(`/api/versions/${id}`, { cache: 'no-store' });
    if (!response.ok) throw new Refused(response.status, {});
    return response.bytes();
  },
  restore: (id: number) => post(`versions/${id}`),

  keepMedia: (file: Blob) => post<{ url: string }>('media', file).then(({ url }) => url),
  /** Kept here once heard, so a card has its song without a network too. */
  song: async (id: string, source: string | null): Promise<SongAnswer> => {
    const key = `song:${source ?? ''}:${id}`;
    const answer = await get<SongAnswer>(`songs/${id}${source ? `?source=${encodeURIComponent(source)}` : ''}`).catch(() => null);
    if (answer?.ok) localStorage.setItem(key, JSON.stringify(answer));
    if (answer && (answer.ok || answer.reason === 'missing')) return answer;
    const kept = localStorage.getItem(key);
    return kept ? JSON.parse(kept) as SongAnswer : { ok: false, reason: 'unavailable' };
  },
  photos: (words: string, page: number, signal?: AbortSignal) => get<PhotosAnswer>(`photos?q=${encodeURIComponent(words)}&page=${page}`, signal),
  /** Unsplash asks to hear which of its pictures end up somewhere. */
  usePhoto: (src: string) => post('photos', { src }),
  piece: (node: object, lang: string) => post<PieceAnswer>('piece', { node, lang }),
  searchSongs: (words: string, signal?: AbortSignal) => get<{ songs: Song[] }>(`songs/search?q=${encodeURIComponent(words)}`, signal).then(({ songs }) => songs),
  searchModels: (words: string, signal?: AbortSignal) => get<{ models: CreditModel[] }>(`models?q=${encodeURIComponent(words)}`, signal).then(({ models }) => models),
  model: (id: string) => get<{ model: CreditModel | null }>(`model?id=${encodeURIComponent(id)}`).then(({ model }) => model),
};
