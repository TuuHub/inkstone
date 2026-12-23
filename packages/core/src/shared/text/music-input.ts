import { listed, t } from '../words.ts';

// What a person can paste or type into the music block, read into one of a few
// intents. Pure, so the paste handler, the input rule and the block share it.

/** A song: an Apple Music id, or one from a source the config names. */
export interface SongRef {
  id: string;
  /** Null for Apple Music. */
  source: string | null;
}

export interface SongSource {
  /** The attribute it is written with: `[!music <key>=…]`. */
  key: string;
  /** What a writer calls it. */
  label: string;
  /** Its addresses, with the id as the first group. */
  address: RegExp;
}

export type MusicIntent =
  | { kind: 'empty' }
  | { kind: 'song'; ref: SongRef }
  | { kind: 'search'; query: string }
  | { kind: 'error'; message: string };

const DIRECTIVE_RE = /^\[!music\s+([a-z]+)\s*=\s*["'“”]?([1-9]\d*)["'“”]?\s*\]$/iu;
const IFRAME_SRC_RE = /<iframe\b[^>]*\bsrc=["']([^"']+)["']/iu;

/** Reads `[!music id=…]`, or the attribute of a song source the config names. */
export function parseMusicDirective(text: string, sources: SongSource[] = []): SongRef | null {
  const match = text.trim().match(DIRECTIVE_RE);
  if (!match) return null;
  const key = match[1]!.toLowerCase();
  if (key === 'id') return { id: match[2]!, source: null };
  return sources.some((source) => source.key === key) ? { id: match[2]!, source: key } : null;
}

export const writeMusicDirective = (ref: { id?: unknown; source?: unknown }) =>
  `[!music ${ref.source ? String(ref.source) : 'id'}=${ref.id ? String(ref.id) : ''}]`;

/** The song (or album) id in an Apple Music address, the song first. */
export function appleMusicId(address: string): string | null {
  try {
    const url = new URL(address.trim().replaceAll('&amp;', '&'));
    if (!/(^|\.)music\.apple\.com$/u.test(url.hostname)) return null;
    const song = url.searchParams.get('i');
    if (song && /^\d+$/u.test(song)) return song;
    return url.pathname.match(/\/(?:album|song)\/(?:[^/]+\/)?(\d+)\/?$/u)?.[1] ?? null;
  } catch {
    return null;
  }
}

/** An address that is a song on its own, or null: what a bare paste turns into a card. */
export function musicFromAddress(address: string): SongRef | null {
  const id = appleMusicId(address);
  return id ? { id, source: null } : null;
}

export function readMusicInput(raw: string, sources: SongSource[] = []): MusicIntent {
  const text = raw.trim();
  if (!text) return { kind: 'empty' };

  const directive = parseMusicDirective(text, sources);
  if (directive) return { kind: 'song', ref: directive };

  const address = text.match(IFRAME_SRC_RE)?.[1] ?? text;
  for (const source of sources) {
    const id = address.trim().match(source.address)?.[1];
    if (id) return { kind: 'song', ref: { id, source: source.key } };
  }
  if (/^(?:https?:\/\/|\/|music\.apple\.com\/|embed\.music\.apple\.com\/)/iu.test(address)) {
    const full = /^(?:embed\.)?music\./iu.test(address) ? `https://${address}` : address;
    const song = appleMusicId(full);
    if (song) return { kind: 'song', ref: { id: song, source: null } };
    if (/music\.apple\.com/iu.test(full)) {
      return { kind: 'error', message: t('Not a link to one song') };
    }
    const known = listed(['Apple Music', ...sources.map((source) => source.label)]);
    return { kind: 'error', message: t('Only links from {known} work', { known }) };
  }

  // Apple's song ids run to nine digits and more; shorter numbers are titles (1989).
  if (/^\d{8,}$/u.test(text)) return { kind: 'song', ref: { id: text, source: null } };
  return { kind: 'search', query: text };
}
