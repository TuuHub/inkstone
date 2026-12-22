// What the server looks up elsewhere on the writer's behalf.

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

/** How the site shows one piece of a text. */
export type PieceAnswer =
  /** Markup, with the styles it needs. Shown without its scripts. */
  | { html: string; problem?: string }
  /** A page of its own. `{theme}` in the address becomes light or dark. */
  | { frame: string; height?: number; problem?: string }
  | { problem: string };
