// A text read out: who can read it, in what voices, and what of it is said.
// Nothing here knows a key or asks anybody anything.

import type { Node as ProseMirrorNode } from '@tiptap/pm/model';

import type { Fault } from '../../../speech/src/makers.ts';
import { splitText } from '../../../speech/src/text.ts';
import { LINES, MAKERS, VOICES, type Maker } from '../../../speech/src/voices.ts';
import { forReaders } from '../../../text/src/aside.ts';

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
  voices: { gemini: VOICES.gemini[0]!.id, openai: VOICES.openai[0]!.id, custom: '' },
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

/** One stretch that is read at a time. `block`: the top-level part of the text it is in, or -1 for the title. */
export interface Part { block: number; source: string }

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

/** A text in the stretches it is read in. */
export function partsOf(node: ProseMirrorNode, title: string, reads: Reads): Part[] {
  const parts: Part[] = reads.title && title.trim() ? [{ block: -1, source: clean(title) }] : [];
  const seen = forReaders(node);
  seen.node.forEach((child, _, index) => {
    const said = clean(saidOf(child, reads));
    const block = seen.block(index);
    // Marks alone are nothing to read.
    if (/[\p{L}\p{N}]/u.test(said)) for (const source of splitText(said)) parts.push({ block, source });
  });
  return parts;
}

// --- Between the server and the page -------------------------------------------------

/** What went wrong. `said`: in the words of whoever was asked. */
export interface Trouble { kind: Fault | 'missing' | 'limit' | 'full' | 'demo'; said?: string }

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
