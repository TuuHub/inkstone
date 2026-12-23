// A text read out: who can read it, in what voices, and what of it is said.
// Nothing here knows a key or asks anybody anything.

import type { Node as ProseMirrorNode } from '@tiptap/pm/model';

import { align } from '../../../merge/src/index.ts';

export type Maker = 'gemini' | 'openai' | 'custom';
export const MAKERS: readonly Maker[] = ['gemini', 'openai', 'custom'];

/** How a voice sounds, in one word: see words.ts. */
export type Tone = (typeof TONES)[number];
export const TONES = ['Bright@voice', 'Upbeat@voice', 'Informative@voice', 'Firm@voice', 'Excitable@voice', 'Youthful@voice', 'Breezy@voice', 'Easy-going@voice', 'Breathy@voice', 'Clear@voice', 'Smooth@voice', 'Gravelly@voice', 'Soft@voice', 'Even@voice', 'Mature@voice', 'Forward@voice', 'Friendly@voice', 'Casual@voice', 'Gentle@voice', 'Lively@voice', 'Knowledgeable@voice', 'Warm@voice', 'Natural@voice', 'Calm@voice', 'Low@voice'] as const;
export interface Voice { id: string; tone: Tone }

/** The first few are shown first. */
const GEMINI: Voice[] = ([
  ['Achernar', 'Soft'], ['Sulafat', 'Warm'], ['Vindemiatrix', 'Gentle'], ['Kore', 'Firm'], ['Aoede', 'Breezy'], ['Enceladus', 'Breathy'],
  ['Zephyr', 'Bright'], ['Puck', 'Upbeat'], ['Charon', 'Informative'], ['Fenrir', 'Excitable'], ['Leda', 'Youthful'], ['Orus', 'Firm'], ['Callirrhoe', 'Easy-going'], ['Autonoe', 'Bright'],
  ['Iapetus', 'Clear'], ['Umbriel', 'Easy-going'], ['Algieba', 'Smooth'], ['Despina', 'Smooth'], ['Erinome', 'Clear'], ['Algenib', 'Gravelly'], ['Rasalgethi', 'Informative'], ['Laomedeia', 'Upbeat'],
  ['Alnilam', 'Firm'], ['Schedar', 'Even'], ['Gacrux', 'Mature'], ['Pulcherrima', 'Forward'], ['Achird', 'Friendly'], ['Zubenelgenubi', 'Casual'], ['Sadachbia', 'Lively'], ['Sadaltager', 'Knowledgeable'],
] as const).map(([id, tone]) => ({ id, tone: `${tone}@voice` }));
const OPENAI: Voice[] = ([
  ['marin', 'Natural'], ['cedar', 'Calm'], ['coral', 'Bright'], ['sage', 'Gentle'], ['ash', 'Low'], ['verse', 'Lively'], ['alloy', 'Even'], ['ballad', 'Warm'], ['echo', 'Clear'], ['shimmer', 'Soft'],
] as const).map(([id, tone]) => ({ id, tone: `${tone}@voice` }));

/** Models come and go every few months, so what is chosen is a line of them, and the newest of it reads. */
export interface Line { id: string; name: string; /** With its version as the first group. */ fits: RegExp; /** Until its maker was asked which there are. */ known: string }
export const LINES: Record<Maker, Line[]> = {
  gemini: [
    { id: 'flash', name: 'Gemini Flash TTS', fits: /^gemini-(\d+(?:\.\d+)?)-flash-tts$/u, known: 'gemini-3.8-flash-tts' },
    { id: 'flash-lite', name: 'Gemini Flash-Lite TTS', fits: /^gemini-(\d+(?:\.\d+)?)-flash-lite-tts$/u, known: 'gemini-3.8-flash-lite-tts' },
  ],
  openai: [
    { id: 'mini', name: 'GPT-Realtime mini', fits: /^gpt-realtime-(\d+(?:\.\d+)?)-mini$/u, known: 'gpt-realtime-2.1-mini' },
    { id: 'full', name: 'GPT-Realtime', fits: /^gpt-realtime-(\d+(?:\.\d+)?)$/u, known: 'gpt-realtime-2.1' },
  ],
  custom: [],
};
/** As numbers: 3.10 comes after 3.9. */
const versionOf = ({ fits }: Line, id: string): number[] | null => id.match(fits)?.[1]!.split('.').map(Number) ?? null;
const later = (a: number[], b: number[]) => a[0]! - b[0]! || (a[1] ?? 0) - (b[1] ?? 0);
/** Those of a line, the newest first. `there`: what its maker offers, or null while nobody has asked. */
export function newestOf(line: Line, there: readonly string[] | null): string[] {
  const own = (there ?? []).flatMap((id) => { const version = versionOf(line, id); return version ? [{ id, version }] : []; });
  return own.length ? own.sort((a, b) => later(b.version, a.version)).map(({ id }) => id) : [line.known];
}
export const lineOf = (maker: Maker, model: string): Line | undefined => LINES[maker].find(({ id }) => id === model);

export const VOICES: Record<Maker, Voice[]> = { gemini: GEMINI, openai: OPENAI, custom: [] };

/** What of a text is said, besides its paragraphs. */
export const READS = ['title', 'captions', 'notes', 'tables', 'code'] as const;
export type Reads = Record<(typeof READS)[number], boolean>;

/** How a text is read here, unless one says otherwise. */
export interface Choice {
  maker: Maker;
  /** For each maker, so that going back to one finds it as it was: a line of models, or one by its own name. */
  models: Record<Maker, string>;
  voices: Record<Maker, string>;
  /** Of the maker named by hand: what stands before `/audio/speech`. */
  address: string;
  /** How to read, in words. */
  style: string;
  /** What is written, and what is said for it. */
  says: [string, string][];
  reads: Reads;
  /** Made when a post goes out, without being asked. */
  auto: boolean;
  /** Whether readers find a player at the start of the text, or the site makes its own. */
  player: 'start' | 'site';
  /** Dollars a month, or 0 for no limit. */
  limit: number;
}
export const NEW_CHOICE: Choice = {
  maker: 'gemini',
  models: { gemini: LINES.gemini[0]!.id, openai: LINES.openai[0]!.id, custom: '' },
  voices: { gemini: GEMINI[0]!.id, openai: OPENAI[0]!.id, custom: '' },
  address: '', style: '', says: [], reads: { title: true, captions: false, notes: false, tables: false, code: false }, auto: false, player: 'start', limit: 5,
};
/** Who is asked, and where: the owner's alone to say, since it is their key that goes there. */
export const OWNERS = ['maker', 'address'] as const;

const text = (most: number) => (value: unknown): boolean => typeof value === 'string' && value.length <= most;
const flag = (value: unknown): boolean => typeof value === 'boolean';
const some = (known: readonly string[], good: (value: unknown) => boolean) => (value: unknown): boolean => typeof value === 'object' && value !== null && !Array.isArray(value) && Object.entries(value).every(([key, one]) => known.includes(key) && good(one));
export const STYLE_LIMIT = 2000;
const CHECKS: Record<keyof Choice, (value: unknown) => boolean> = {
  maker: (value) => MAKERS.includes(value as Maker),
  models: some(MAKERS, text(200)),
  voices: some(MAKERS, text(200)),
  address: (value) => value === '' || (text(1000)(value) && /^https?:$/u.test(URL.parse(value as string)?.protocol ?? '')),
  style: text(STYLE_LIMIT),
  says: (value) => Array.isArray(value) && value.length <= 500 && value.every((pair) => Array.isArray(pair) && pair.length === 2 && pair.every(text(200)) && pair[0].trim() !== ''),
  reads: some(READS, flag),
  auto: flag,
  player: (value) => value === 'start' || value === 'site',
  limit: (value) => typeof value === 'number' && value >= 0 && value <= 100_000,
};
/** What of `input` can be chosen, or the name of the first that cannot. */
export function readChoice(input: Record<string, unknown>): { set: Partial<Choice> } | { bad: string } {
  const bad = Object.entries(input).find(([key, value]) => !Object.hasOwn(CHECKS, key) || !CHECKS[key as keyof Choice](value));
  return bad ? { bad: bad[0] } : { set: input as Partial<Choice> };
}
export const withChoice = (was: Choice, set: Partial<Choice>): Choice =>
  ({ ...was, ...set, models: { ...was.models, ...set.models }, voices: { ...was.voices, ...set.voices }, reads: { ...was.reads, ...set.reads } });

// --- What is said -------------------------------------------------------------------

/** What can be asked for in the middle of a line, in brackets and in any tongue here. */
export const CUES = { pause: ['停顿', 'pause'], whisper: ['轻声', 'whisper'], sigh: ['叹气', 'sigh'], laugh: ['笑声', 'laugh'] } as const;
export type Cue = keyof typeof CUES;
const CUE = new RegExp(`\\[(${Object.values(CUES).flat().join('|')})\\]`, 'giu');
/** `put`: what a maker wants in its place. */
export const withCues = (said: string, put: (cue: Cue) => string): string =>
  said.replace(CUE, (_, name: string) => put((Object.keys(CUES) as Cue[]).find((cue) => (CUES[cue] as readonly string[]).includes(name.toLowerCase()))!))
    .replace(/[^\S\n]{2,}/gu, ' ').trim();

/** Of a word in letters the whole, and not where it is part of another. */
export function pronounced(said: string, says: Choice['says']): string {
  const wanted = says.filter(([word]) => word.trim()).sort(([a], [b]) => b.length - a.length);
  if (!wanted.length) return said;
  const quote = (word: string) => word.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
  const edge = (letter: string, look: string) => (/[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{N}]/u.test(letter) ? look : '');
  const LETTERS = '[\\p{Script=Latin}\\p{Script=Cyrillic}\\p{Script=Greek}\\p{N}]';
  const all = new RegExp(wanted.map(([word]) => `${edge(word[0]!, `(?<!${LETTERS})`)}${quote(word)}${edge(word.at(-1)!, `(?!${LETTERS})`)}`).join('|'), 'gu');
  const spoken = new Map(wanted);
  return said.replace(all, (word) => spoken.get(word) ?? word);
}

/** One stretch that is read at a time. `block`: the top-level part of the text it is in, or -1 for the title. */
export interface Part { block: number; source: string }

/** Longer than this a voice begins to wander. */
const LONG = 1200;
const NOTE = /^\s*\[\^[^\]]+\]:\s*/u;
const NOTES = /\[\^[^\]]+\]/gu;
const HARD = '\n';

const line = (node: ProseMirrorNode): string => node.textBetween(0, node.content.size, HARD, (leaf) => (leaf.type.name === 'hardBreak' ? HARD : ''));
const clean = (said: string): string => said.replace(NOTES, '').replace(/\p{Extended_Pictographic}[\u{FE0F}\u{200D}\p{Extended_Pictographic}]*/gu, '').replace(/[^\S\n]+/gu, ' ').replace(/(?<=[。，、！？；：》」』）]) /gu, '').replace(/ ?\n\s*/gu, '\n').trim();

function saidOf(node: ProseMirrorNode, reads: Reads): string {
  switch (node.type.name) {
    case 'paragraph': {
      const said = line(node);
      if (NOTE.test(said)) return reads.notes ? said.replace(NOTE, '') : '';
      // A mark of the site's own, and not words.
      return /^\s*\[![a-z][\s\S]*\]\s*$/iu.test(said) ? '' : said.replace(/^\[![^\]\n]*\]\s*/u, '');
    }
    case 'heading': case 'callout': return line(node);
    case 'codeBlock': return reads.code && !/\braw$/u.test(String(node.attrs.language ?? '')) ? node.textContent : '';
    case 'figure': return reads.captions ? line(node) || String(node.attrs.alt ?? '') : '';
    case 'gallery': return reads.captions ? [...(node.attrs.pictures as { said?: string }[]).map(({ said }) => said), line(node)].filter(Boolean).join('\n') : '';
    case 'video': case 'widget': case 'embed': return reads.captions ? line(node) : '';
    case 'table': {
      if (!reads.tables) return '';
      const rows: string[] = [];
      node.forEach((row) => { const cells: string[] = []; row.forEach((cell) => { cells.push(clean(line(cell)).replaceAll('\n', ' ')); }); rows.push(cells.filter(Boolean).join(', ')); });
      return rows.join('\n');
    }
    case 'blockquote': case 'bulletList': case 'orderedList': case 'listItem': case 'taskList': case 'taskItem': case 'toggle': {
      const inside: string[] = [];
      const title = node.type.name === 'toggle' ? String(node.attrs.summary ?? '') : '';
      node.forEach((child) => { inside.push(child.isInline ? child.text ?? '' : saidOf(child, reads)); });
      return [title, ...inside].filter((one) => one.trim()).join('\n');
    }
    // Songs, films, cards and markup have nothing to be said.
    default: return '';
  }
}

/** At the ends of sentences, into pieces no longer than a voice holds. */
function pieces(said: string): string[] {
  if (said.length <= LONG) return [said];
  const out: string[] = [];
  let now = '';
  for (const sentence of said.match(/[^。！？!?.\n]*(?:[。！？!?.]+["'”’」』)）]*\s*|\n|$)/gu) ?? []) {
    if (now && now.length + sentence.length > LONG) { out.push(now.trim()); now = ''; }
    now += sentence;
  }
  return [...out, now.trim()].filter(Boolean);
}

/** A text in the stretches it is read in. */
export function partsOf(node: ProseMirrorNode, title: string, reads: Reads): Part[] {
  const parts: Part[] = reads.title && title.trim() ? [{ block: -1, source: clean(title) }] : [];
  node.forEach((child, _, block) => {
    const said = clean(saidOf(child, reads));
    // Marks alone are nothing to read.
    if (/[\p{L}\p{N}]/u.test(said)) for (const source of pieces(said)) parts.push({ block, source });
  });
  return parts;
}

/** By how many pairs of letters two are the same, from 0 to 1. */
function alike(a: string, b: string): number {
  const pairs = (said: string) => new Set(Array.from({ length: Math.max(1, said.length - 1) }, (_, at) => said.slice(at, at + 2)));
  const [one, other] = [pairs(a), pairs(b)];
  return 2 * [...one].filter((pair) => other.has(pair)).length / (one.size + other.size);
}

/** For each of `now` which of `was` it goes on from, after somebody has written on. */
export function goesOn(was: readonly string[], now: readonly string[]): (number | null)[] {
  const from = new Array<number | null>(now.length).fill(null);
  align(was, now).forEach((at, index) => { if (at !== null) from[at] = index; });
  // One that moved is still itself, and one that was changed is most like what it was.
  const free = new Set(was.keys().filter((index) => !from.includes(index)));
  for (const least of [1, 0.3]) {
    now.forEach((said, at) => {
      if (from[at] !== null) return;
      const [best] = [...free].map((index) => ({ index, like: was[index] === said ? 1 : least === 1 ? 0 : alike(was[index]!, said) })).filter(({ like }) => like >= least).sort((a, b) => b.like - a.like);
      if (best) { from[at] = best.index; free.delete(best.index); }
    });
  }
  return from;
}

// --- How long, and for how much ------------------------------------------------------

/** About how many seconds it takes to say. */
export function secondsOf(said: string): number {
  const letters = said.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu)?.length ?? 0;
  const words = said.match(/[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{N}'’]+/gu)?.length ?? 0;
  const rests = said.match(/[。！？!?.\n；;：:]+/gu)?.length ?? 0;
  return Math.max(0.6, letters * 0.22 + words * 0.36 + rests * 0.3);
}

/** Dollars for so many seconds as their makers ask for them, or null where nobody knows. Nobody can be asked: a newer model counts like the one before it. */
export function priceOf(maker: Maker, model: string, seconds: number, now = Date.now()): number | null {
  // Dollars a million pieces of sound, and pieces a second.
  if (maker === 'openai') return seconds * 20 * (model.includes('mini') ? 20 : 64) / 1e6;
  if (maker === 'gemini') return seconds * 25 * (model.includes('lite') ? 6 : 9) * (now < Date.UTC(2027, 0, 1) ? 1 : 2) / 1e6;
  return null;
}

// --- Between the server and the page -------------------------------------------------

/** What went wrong. `said`: in the words of whoever was asked. */
export interface Trouble { kind: 'key' | 'missing' | 'limit' | 'busy' | 'inside' | 'unreachable' | 'strayed' | 'demo' | 'other'; said?: string }

/** `made`: it can be heard as it is now. `old`: something about it changed since. */
export type Stand = 'made' | 'old' | 'none' | 'making';
export interface Spoken extends Part {
  /** Written by hand to be said in its place. */
  own: string | null;
  /** The text was changed since that was written, at the same words. */
  behind: boolean;
  style: string;
  skip: boolean;
  stand: Stand;
  url: string | null;
  seconds: number;
}
export interface Reading {
  body: string;
  /** Empty for the usual one. */
  voice: string;
  style: string;
  parts: Spoken[];
  /** What is not made yet, and what it would come to. */
  left: { parts: number; seconds: number; cost: number | null };
  /** All of it, once nothing is left. */
  whole: { url: string; seconds: number } | null;
  making: number;
  trouble: Trouble | null;
  /** What readers have: nothing, a reading, or one that could be better by now. Null while the text is not out as it stands. */
  readers: 'none' | 'same' | 'other' | null;
}

export interface Try { id: number; text: string; voice: string; style: string; url: string; seconds: number }
export interface SpeechSettings {
  /** Whether whoever asks may say who is asked, and with what key. */
  owner: boolean;
  choice: Choice;
  /** Whether there is a key for each. The key itself is never told. */
  keys: Record<Maker, boolean>;
  /** Of the maker chosen: which model each line has now, and those that can be held on to. */
  models: { lines: { id: string; now: string }[]; fixed: string[] };
  /** Whether a text can be read out as things stand. */
  ready: boolean;
  tries: Try[];
  spent: { seconds: number; cost: number };
}

/** What readers get of it. */
export interface Audio {
  url: string;
  seconds: number;
  /** Each stretch: from when to when, and the letters it begins with in the text. */
  parts: { from: number; to: number; begins: string }[];
}
