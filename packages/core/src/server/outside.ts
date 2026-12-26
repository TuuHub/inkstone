// Songs from Apple's public iTunes catalogue (or a source the config names),
// and the list of AI models from models.dev. That list is kept for a while; songs
// are kept in songs.ts.

import type { CreditModel, Song, SongAnswer } from '../shared/outside.ts';
import type { Config } from './config.ts';

const TIMEOUT = 5_000;
const STORE = process.env.APPLE_MUSIC_STORE ?? 'us';

interface ItunesTrack {
  wrapperType?: string;
  trackId?: number;
  collectionId?: number;
  trackName?: string;
  collectionName?: string;
  artistName?: string;
  artworkUrl100?: string;
  previewUrl?: string;
  releaseDate?: string;
  trackViewUrl?: string;
  collectionViewUrl?: string;
}

const toSong = (track: ItunesTrack): Song => ({
  id: String(track.trackId ?? track.collectionId ?? ''),
  title: track.trackName ?? track.collectionName ?? '',
  artist: track.artistName ?? '',
  album: track.trackName ? track.collectionName ?? '' : '',
  year: track.releaseDate?.slice(0, 4) ?? '',
  artwork: track.artworkUrl100?.replace('100x100', '200x200') ?? '',
  preview: track.previewUrl ?? '',
  url: track.trackViewUrl ?? track.collectionViewUrl ?? '',
});

async function itunes(path: string): Promise<ItunesTrack[]> {
  const response = await fetch(`https://itunes.apple.com/${path}`, { signal: AbortSignal.timeout(TIMEOUT) });
  if (!response.ok) throw new Error(`iTunes answered ${response.status}`);
  return ((await response.json()) as { results?: ItunesTrack[] }).results ?? [];
}

/** Asks the catalogue, or the source the configuration names. */
export async function lookUp(id: string, source: string | null, config: Config, site: string | null): Promise<SongAnswer> {
  try {
    let song: Song | null;
    if (source) {
      const from = config.songSources.find((entry) => entry.key === source);
      if (!from) return { ok: false, reason: 'missing' };
      const response = await fetch(from.lookup.replaceAll('{id}', id), {
        headers: site ? { Authorization: `Bearer ${site}` } : {},
        signal: AbortSignal.timeout(TIMEOUT),
      });
      if (response.status === 404) return { ok: false, reason: 'missing' };
      if (!response.ok) return { ok: false, reason: 'unavailable' };
      song = { id, title: '', artist: '', album: '', year: '', artwork: '', preview: '', url: '', ...((await response.json()) as Partial<Song>) };
    } else {
      const track = (await itunes(`lookup?id=${id}&country=${STORE}`))[0];
      song = track ? toSong(track) : null;
    }
    return song?.title ? { ok: true, song } : { ok: false, reason: 'missing' };
  } catch {
    return { ok: false, reason: 'unavailable' };
  }
}

export const search = async (words: string): Promise<Song[]> =>
  (await itunes(`search?${new URLSearchParams({ term: words, media: 'music', entity: 'song', limit: '8', country: STORE })}`)).map(toSong);

// --- Models --------------------------------------------------------------------

const MODELS = 'https://models.dev';
const FRESH_MS = 6 * 60 * 60_000;
/** Whose own names a credit should use, before resellers of the same models. */
const FIRST = ['anthropic', 'openai', 'google', 'xai', 'deepseek', 'moonshotai', 'alibaba', 'zhipuai', 'mistral', 'meta', 'minimax'];

interface Catalogue { [provider: string]: { id: string; name: string; models?: Record<string, { id: string; name: string; release_date?: string; modalities?: { output?: string[] } }> } }
/** `writes`: it answers in words, and in nothing else. */
type KnownModel = CreditModel & { writes?: boolean };
let models: Promise<KnownModel[]> | null = null;
let readAt = 0;

/** Where the list outlives a restart, if anywhere. */
interface Drawer { read(name: string): { text: string; at: number } | null; write(name: string, text: string): void }
let drawer: Drawer = { read: () => null, write: () => undefined };
export const keepListIn = (where: Drawer) => { drawer = where; };

async function loadModels(): Promise<KnownModel[]> {
  const before = drawer.read('models.json');
  if (before && Date.now() - before.at < FRESH_MS) return JSON.parse(before.text) as KnownModel[];
  try {
    const response = await fetch(`${MODELS}/api.json`, { signal: AbortSignal.timeout(20_000) });
    if (!response.ok) throw new Error(String(response.status));
    const all = (await response.json()) as Catalogue;
    const rank = (provider: string) => (FIRST.includes(provider) ? FIRST.indexOf(provider) : FIRST.length);
    const list = Object.values(all)
      .sort((a, b) => rank(a.id) - rank(b.id) || a.name.localeCompare(b.name))
      .flatMap((provider) => Object.values(provider.models ?? {})
        .sort((a, b) => (b.release_date ?? '').localeCompare(a.release_date ?? ''))
        .map((model): KnownModel => ({
          id: `${provider.id}/${model.id}`, name: model.name, provider: provider.id, providerName: provider.name,
          writes: model.modalities?.output?.join() === 'text' && !model.id.includes('embedding'),
        })));
    drawer.write('models.json', JSON.stringify(list));
    return list;
  } catch (error) {
    // Yesterday's list still names yesterday's models.
    if (before) return JSON.parse(before.text) as KnownModel[];
    throw error;
  }
}

export function allModels(): Promise<KnownModel[]> {
  if (!models || Date.now() - readAt > FRESH_MS) {
    readAt = Date.now();
    models = loadModels();
    models.catch(() => { models = null; });
  }
  return models;
}

export async function searchModels(words: string): Promise<CreditModel[]> {
  const parts = words.toLowerCase().split(/[\s/]+/u).filter(Boolean);
  const found = (await allModels()).filter((model) => {
    const name = `${model.providerName} ${model.name} ${model.id}`.toLowerCase();
    return parts.every((part) => name.includes(part));
  });
  // A bare list starts with what the makers themselves offer, one maker after another.
  if (!parts.length) return FIRST.slice(0, 5).flatMap((provider) => found.filter((model) => model.provider === provider).slice(0, 6));
  return found.slice(0, 30);
}

const marks = new Map<string, string>();
export async function providerMark(provider: string): Promise<string | null> {
  if (!/^[a-z0-9-]{1,40}$/u.test(provider)) return null;
  const known = marks.get(provider);
  if (known) return known;
  try {
    const response = await fetch(`${MODELS}/logos/${provider}.svg`, { signal: AbortSignal.timeout(TIMEOUT) });
    if (!response.ok) return null;
    const svg = await response.text();
    marks.set(provider, svg);
    return svg;
  } catch {
    return null;
  }
}
