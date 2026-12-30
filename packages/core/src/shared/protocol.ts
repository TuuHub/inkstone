// The one socket between a browser and the server.
//
// Fields travel as transactions and come back as a log. Each change the server
// takes gets the next number; a browser remembers the last number it has and
// asks for what came after. A change says what its writer had before them, so
// that two made apart both count: see merge.ts.
//
// Text travels as Yjs updates in binary frames, so two edits of one paragraph
// made apart both survive.

import * as decoding from 'lib0/decoding';
import * as encoding from 'lib0/encoding';

import type { Ability, Lent, Permission } from './may.ts';
import type { ModelName, Remark, SettingsFields, Writable } from './model.ts';
import type { Prefs } from './prefs.ts';

/**
 * Raised whenever a text may hold something it could not before, or the log
 * may speak of a record a page has not heard of. An editor
 * takes what it does not know for damage and deletes it, so a page from before
 * then is sent for the new one instead of being given a text. A library keeps
 * the highest that opened it, and a server that knows less leaves it alone: raise
 * this as well for any change to the tables that an earlier server would damage.
 */
export const BLOCKS = 13;

type Fields = Record<string, unknown>;
export type Op = 'create' | 'update' | 'delete';
export const isOp = (op: unknown): op is Op => op === 'create' || op === 'update' || op === 'delete';

export interface Tx {
  /**
   * Sent again after a lost answer, so the server must know it by name. With `.1`, `.2` behind it, it is
   * the same change as its writer went on with it, when another tab may have sent it as it was before.
   */
  id: string;
  model: Writable;
  record: string;
  op: Op;
  set: Fields;
  /** What its writer had before them in those fields. Without it the change lands as it is. */
  was?: Fields;
  /** The part of it that they knew to be there already when they went on. `was` has that in it. */
  from?: number;
  at: string;
}

/** Which change that is, whichever part of it. */
export const changeOf = (id: string): string => id.split('.', 1)[0]!;
/** How often its writer had gone on with it before it was sent. */
export const partOf = (id: string): number => Number(id.split('.')[1] ?? 0);
/** The name of a change that its writer goes on with. */
export const goneOn = (id: string): string => `${changeOf(id)}.${partOf(id) + 1}`;

export interface SyncAction {
  sync: number;
  tx: string | null;
  model: ModelName;
  record: string;
  op: Op;
  set: Fields;
  /** The id of a person (`owner` is the first), or the name an agent goes by. */
  by: string;
  /** To its writer alone: what they sent, and what they had before them. Another of their tabs may have gone on with it. */
  made?: { set: Fields; was: Fields };
}

export interface Snapshot {
  model: ModelName;
  record: Fields & { id: string };
}

/** Someone other than the person at this screen is at work on a post. */
export interface Presence {
  by: string;
  post: string;
  doing: 'reading' | 'writing';
}

/** Where the caret stands in a text and what is picked, as places in the shared document. */
export type Caret = [anchor: string, head: string];

/** Where somebody is on a board of the text: where their pointer is on it, and what they hold there. */
export interface BoardHere {
  /** Which board. */
  id: string;
  /** Left out while the pointer is elsewhere. */
  at?: [x: number, y: number];
  /** The ids of the things. */
  picked?: string[];
}

/** Somebody has a text open. It is told to those who may see the post, and never stored. */
export interface Whereabouts {
  /** The text they have open, or null when they left. */
  body: string | null;
  /** Left out while they only look. */
  caret?: Caret;
  /** While they have a board of it open, in place of a caret. */
  board?: BoardHere;
}

/** An agent that can answer in the margin, and whether a word to it would reach it now. */
export interface AgentState {
  name: string;
  /** The spaces it is let into, or null for all of them. */
  spaces: string[] | null;
  listens: boolean;
}

/** Something an agent may do only when the owner says yes. */
export interface Want {
  id: string;
  /** What it goes by. */
  agent: string;
  /** The operation, by its name there, and what it was given. Long words are cut short, and keys left out. */
  what: string;
  given: Record<string, unknown>;
  post: string | null;
  at: string;
}

/** Somebody who has the link to a place and asks to be let in. */
export interface Knock { id: string; /** A space or a post. */ place: string; name: string; /** What they look like: shared/face/address.ts. */ avatar: string; at: string }

/** Who the person at this screen is here, and what the others go by. It comes before anything else, and again when it changes. */
export interface You {
  id: string;
  may: Permission;
  without: Ability[];
  /** The spaces they are let into, or null for all there are and will be. Whatever a page has from others is not theirs to keep. */
  spaces: string[] | null;
  /** The spaces and posts that were shared with them one by one, each with a level of its own. */
  places: Record<string, Lent>;
  /** The name of everybody who writes or wrote here and whom they are to know of, by id. */
  people: Record<string, string>;
  /** What each looks like: shared/face/address.ts. */
  faces: Record<string, string>;
  /** Whether there is a model to ask, which the owner can bring in at any time. */
  asks: boolean;
}

/** A post that was deleted and can still be had back. `along`: how many lay under it and went with it. */
export interface Thrown { id: string; title: string; space: string; by: string; at: string; along: number }

export type FromClient =
  /**
   * `run` and `rev`: which life of the server this page last spoke to, and the newest text it had from it. `reach`: what
   * it was told with the library, if it was new and has just been given that. `whole`: it has every text as it was at
   * this revision or is now, but for those that it `lacks`, and need not hear of them. `many`: it knows BODY.many.
   */
  | { type: 'hello'; sync: number; db: string; blocks: number; run?: string; rev?: number; reach?: string; whole?: number; lacks?: string[]; many?: boolean }
  /** Is anybody there? From a page that somebody looks at it says that they still do. Always these very letters: at the edge it is answered without waking anybody. */
  | { type: 'ping' }
  /** What was typed goes to the disk without waiting for more: somebody wants something of it. */
  | { type: 'now' }
  | ({ type: 'here' } & Whereabouts)
  /** Whether somebody looks at the page, for as long as pings follow, and by which clock and in which language they live. */
  | { type: 'awake'; is: boolean; zone: string; tongue: string }
  | { type: 'tx'; tx: Tx };

/** All there is at once. `gone` is there when this library was put back to an older copy of itself: what was deleted on purpose. */
interface All { type: 'all'; db: string; run: string; sync: number; records: Snapshot[]; bodies: Record<string, number>; gone?: string[] }
/** The same without the texts, for a browser that is new and fetches it before its line is there. */
export type Beginning = Omit<All, 'bodies' | 'gone'> & { reach: string };

export type FromServer =
  /** `counted`: what is typed is to come in fewer pieces, and a `now` once its writer rests, as each of them counts there. */
  | { type: 'you'; you: You; counted?: true }
  /** They may not write in this text, or not any more. What they wrote in it has not been taken. */
  | { type: 'barred'; body: string }
  | All
  /** `whole`: as the page said, and `bodies` are only those that it cannot know of. */
  | { type: 'since'; run: string; sync: number; actions: SyncAction[]; bodies: Record<string, number>; whole?: number }
  | { type: 'sync'; actions: SyncAction[] }
  | { type: 'refused'; tx: string; reason: string }
  /** The server could not put a change by, though nothing is wrong with it. `of` is a tx or a text. */
  | { type: 'stuck'; of: string }
  | { type: 'pong' }
  /** This page is of an earlier version and has to be loaded again. */
  | { type: 'old' }
  | { type: 'presence'; presence: Presence }
  /** `line` is one page of theirs: somebody can have two. */
  | ({ type: 'here'; line: string; by: string } & Whereabouts)
  /** The same of another page of their own, where `counted`: it is to see each letter as well. */
  | { type: 'beside'; line: string; body: string | null }
  | { type: 'agents'; agents: AgentState[] }
  /** How the person at this screen likes it, on every screen of theirs. */
  | { type: 'prefs'; prefs: Prefs }
  /** All that waits for the owner's word, whenever that changes. Nobody else is told. */
  | { type: 'wants'; wants: Want[] }
  /** All who wait to be let in, for the owner alone too. */
  | { type: 'knocks'; knocks: Knock[] }
  /** The deleted posts they could have back, the latest first, whenever that changes. */
  | { type: 'trash'; trash: Thrown[] };

export const PING = '{"type":"ping"}';
export const PONG = '{"type":"pong"}';

export const BODY = {
  /** Browser: here is what I have (a state vector). */
  ask: 0,
  /** Server: here is what you lack, and what I have. */
  answer: 1,
  /** Either way: a change. */
  update: 2,
  /**
   * Server: your change number n is on disk, as this revision. Revision 0: its
   * post is not here. `by` is `left` when something in it, or in what was here,
   * found no place in the text and is among the versions.
   */
  ack: 3,
  /** Browser: put this among the versions, `by` being its name. Server: done. */
  keep: 4,
  /** Server: several of these, one after the other, as written by `writeMany`. */
  many: 5,
} as const;

export interface BodyFrame {
  kind: number;
  body: string;
  /** The browser's own count, sent back in the ack. `update` from the server: 1 where that is all there is to the text. */
  number: number;
  /** The text's revision on the server. `update` from the server: 0 for what is not on the disk there yet, and is said again once it is. */
  rev: number;
  /** Who made the change. In one from a browser: when it was written, if that was a while ago. */
  by: string;
  data: Uint8Array;
  /** `answer`: the server's state vector. `update` from a browser: the text as it stood there before it was brought together with the server's, if both were written in. */
  vector: Uint8Array;
}

const NONE = new Uint8Array();

export function writeBody(frame: Partial<BodyFrame> & Pick<BodyFrame, 'kind' | 'body'>): Uint8Array<ArrayBuffer> {
  const out = encoding.createEncoder();
  encoding.writeVarUint(out, frame.kind);
  encoding.writeVarString(out, frame.body);
  encoding.writeVarUint(out, frame.number ?? 0);
  encoding.writeVarUint(out, frame.rev ?? 0);
  encoding.writeVarString(out, frame.by ?? '');
  encoding.writeVarUint8Array(out, frame.data ?? NONE);
  encoding.writeVarUint8Array(out, frame.vector ?? NONE);
  return encoding.toUint8Array(out) as Uint8Array<ArrayBuffer>;
}

export function readBody(bytes: Uint8Array): BodyFrame {
  const input = decoding.createDecoder(bytes);
  return {
    kind: decoding.readVarUint(input),
    body: decoding.readVarString(input),
    number: decoding.readVarUint(input),
    rev: decoding.readVarUint(input),
    by: decoding.readVarString(input),
    // Copies: the frame's own buffer is reused by the socket.
    data: decoding.readVarUint8Array(input).slice(),
    vector: decoding.readVarUint8Array(input).slice(),
  };
}

/** A piece is no longer than this where more than one frame is in it. */
const PIECE = 32 * 1024;
/** A frame as it lies in a piece, with its length before it. Made once for all the pieces that it goes into. */
export const partOfMany = (frame: Uint8Array): Uint8Array => encoding.encode((out) => encoding.writeVarUint8Array(out, frame));
/** What goes to a browser at one moment, cut so that each of these makes one piece. */
export function inPieces<One>(all: One[], partOf: (one: One) => Uint8Array): One[][] {
  const pieces: One[][] = [];
  let size = Infinity;
  for (const one of all) {
    const { length } = partOf(one);
    if (size + length > PIECE) { pieces.push([]); size = 1; }
    pieces.at(-1)!.push(one);
    size += length;
  }
  return pieces;
}
export function writeMany(parts: Uint8Array[]): Uint8Array {
  const piece = new Uint8Array(parts.reduce((size, { length }) => size + length, 1));
  piece[0] = BODY.many;
  let at = 1;
  for (const part of parts) { piece.set(part, at); at += part.length; }
  return piece;
}
/** Each frame that is in a piece. */
export function readBodies(bytes: Uint8Array): BodyFrame[] {
  if (bytes[0] !== BODY.many) return [readBody(bytes)];
  const input = decoding.createDecoder(bytes);
  decoding.readVarUint(input);
  const frames: BodyFrame[] = [];
  while (decoding.hasContent(input)) frames.push(readBody(decoding.readVarUint8Array(input)));
  return frames;
}

// --- Guests ------------------------------------------------------------------------
//
// Whoever comes by a link asks over plain requests, and is told only what is here.

/** `guest.id` is `me` for one's own, and for the others a number that says nothing. */
export interface GuestRemark extends Pick<Remark, 'id' | 'parent' | 'quote' | 'text' | 'by' | 'guest' | 'createdAt' | 'updatedAt'> {
  /** Where it stands in the text given here. Null when it is about the whole, or `lost` when its words are gone. */
  at: { from: number; to: number } | 'lost' | null;
}
type House = Pick<SettingsFields, 'name' | 'logo' | 'logoInk' | 'accent' | 'font'>;
/** How it stands with somebody who asked to be let in. */
export type Asks = 'waits' | 'yes' | 'no';
/** Where a link leads that does not open by itself: it takes a code, a name, or the owner's yes. */
export interface GuestDoor {
  error: 'code' | 'join' | 'ask';
  of: House;
  /** Whose it is, and what they look like. */
  host: { name: string; avatar: string };
  kind: 'post' | 'space';
  /** What it is called, only for whoever may come in. */
  title?: string;
  /** What they called themselves here before, and whether that is an account. */
  me: string | null;
  isIn: boolean;
  asked: Asks | null;
}
export interface GuestNote {
  of: House;
  note: { title: string; lang: string; numbering: string; updatedAt: string };
  text: object;
  /** The space, where all of one was shared. */
  space: string;
  /** All that the link leads to, in order, with the shared one first. Empty when it is alone. */
  pages: { id: string; title: string; lang: string; under: string }[];
  /** Which of them this is. */
  page: string;
  /** The name they go by, once they have said something. */
  me: string | null;
  /** Null where nothing can be said. */
  remarks: GuestRemark[] | null;
  /** Whether they asked to write in it. */
  asked: Asks | null;
}
