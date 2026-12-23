// What the server looks up elsewhere on the writer's behalf.

import type { PictureBy } from './model.ts';

export interface Song {
  id: string;
  title: string;
  artist: string;
  album: string;
  year: string;
  artwork: string;
  /** Something short to listen to, when there is one. */
  preview: string;
  url: string;
}

export type SongAnswer = { ok: true; song: Song } | { ok: false; reason: 'missing' | 'unavailable' };

export interface CreditModel {
  /** `provider/model`. */
  id: string;
  name: string;
  provider: string;
  providerName: string;
}

const MAKERS: [RegExp, string][] = [
  [/claude|anthropic/iu, 'anthropic'], [/codex|gpt|openai/iu, 'openai'], [/gemini|google/iu, 'google'], [/grok|xai/iu, 'xai'],
  [/copilot/iu, 'github-copilot'], [/deepseek/iu, 'deepseek'], [/kimi|moonshot/iu, 'moonshotai'], [/qwen|alibaba/iu, 'alibaba'],
  [/glm|zhipu/iu, 'zhipuai'], [/mistral/iu, 'mistral'], [/minimax/iu, 'minimax'],
];
/** Whose mark an agent goes by, as far as its name says. */
export const makerOf = (agent: string): string => MAKERS.find(([words]) => words.test(agent))?.[1] ?? '';

/** A picture from Unsplash. */
export interface Photo {
  src: string;
  w: number;
  h: number;
  /** What to show in its place while it loads. */
  color: string;
  alt: string;
  by: PictureBy;
}

export type PhotosAnswer =
  | { ok: true; photos: Photo[]; more: boolean }
  /** `key`: this server has none. `limit`: its searches for this hour are used up. */
  | { ok: false; reason: 'key' | 'limit' | 'unavailable' };

/** Where the key for the search is from, and whether one can be entered in the app. */
export interface PhotoKey { from: 'app' | 'server' | 'default' | null; enters: boolean }

/** How the site shows one piece of a text. */
export type PieceAnswer =
  /** Markup, with the styles it needs. Shown without its scripts. */
  | { html: string; problem?: string }
  /** A page of its own. `{theme}` in the address becomes light or dark. */
  | { frame: string; height?: number; problem?: string }
  | { problem: string };
