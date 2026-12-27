// The far end of a shared link: one note, asked for again now and then, and
// what its guest says about it. It answers to the same calls as the owner's
// live copy, so the text and its margin are the same ones the owner has.

import { yXmlFragmentToProseMirrorRootNode, updateYFragment } from '@tiptap/y-tiptap';
import { Node as ProseMirrorNode, type Schema } from '@tiptap/pm/model';
import * as Y from 'yjs';

import { NEW_REMARK, NEW_SETTINGS, type Block, type Post, type Remark, type RemarkFields, type SettingsFields, type Space } from '#core/shared/model.ts';
import type { Asks, GuestDoor, GuestNote, GuestRemark } from '#core/shared/protocol.ts';
import { findPlace, makePlace } from '#text/places.ts';
import { t } from '#core/shared/words.ts';
import { api, Refused, songsFrom, type GuestLibrary, type Inside } from './api.ts';
import { makeReader, type World } from './library.tsx';
import { forgetPrefs } from './prefs.ts';
import type { Sync } from './sync/sync.ts';
import { say } from './ui/ui.tsx';

const AGAIN_MS = 15_000;
/** While somebody waits to be let in. */
export const WAITS_MS = 4000;
/** The one text there is here. */
export const NOTE = 'note';
const LOST = '-';
const TROUBLE: Record<string, string> = {
  pace: t('Too fast, wait a minute'),
  place: t('The text has changed'),
  closed: t('Comments are closed'),
  full: t('Comment limit reached'),
  theirs: t('Already answered'),
};

/** Whoever has it goes on in the app. `isNew`: they came in just now, and nothing of who was here before is shown. */
export function goInside(at: Inside, isNew = false): void {
  if (isNew) { localStorage.removeItem('library'); forgetPrefs(); }
  window.location.replace('post' in at ? `/p/${at.post}` : `/s/${at.space}`);
}

export class GuestRoom {
  readonly doc = new Y.Doc();
  readonly status = 'online';
  settings!: SettingsFields;
  note!: GuestNote['note'];
  /** How it stands with their asking to write in it. */
  knocked: Asks | null = null;
  name: string | null = null;
  /** Whether anything can be said here. */
  open = false;
  gone = false;
  /** All that the link leads to, and which of it this is. */
  pages: GuestNote['pages'] = [];
  page = '';
  /** What the space is called, where all of one was shared. */
  whole = '';
  remarks: Remark[] = [];
  /** The library's own kinds of blocks. */
  blocks: Block[] = [];
  readonly spaces: Space[] = [];
  readonly posts: Post[] = [];

  private told = '';
  private theirs: GuestRemark[] = [];
  private waiting = new Map<string, Remark>();
  /** What sends one of these, and which of them are on their way. */
  private sends = new Map<string, () => void>();
  private sending = new Set<string>();
  private listeners = new Set<() => void>();

  private stop = () => undefined as void;

  private constructor(readonly key: string, /** As it was asked for. */ private asked: string, private schema: Schema) {}

  static async enter(key: string, page = ''): Promise<World | { to: Inside } | { door: GuestDoor } | null> {
    const seen = await api.readNote(key, page);
    if (!seen || 'to' in seen || 'door' in seen) return seen;
    songsFrom(`note/${key}/songs`);
    const reader = makeReader({ ...seen.library, previews: false });
    const room = new GuestRoom(key, page, reader.schema);
    room.blocks = seen.library.blocks;
    room.take(seen);
    const again = () => { if (document.visibilityState === 'visible') void room.look(); };
    let since = 0;
    const timer = window.setInterval(() => { since += WAITS_MS; if (room.knocked === 'waits' || since >= AGAIN_MS) { since = 0; again(); } }, WAITS_MS);
    document.addEventListener('visibilitychange', again);
    room.stop = () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', again); };
    return { ...reader, host: reader.hostOf(room.blocks), library: { ...seen.library, origin: window.location.origin } as unknown as World['library'], sync: room as unknown as Sync, glimpses: null as never, others: null, guest: room };
  }

  /** On to another page: nothing more is asked about this one. */
  leave(): void { this.stop(); }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private tell(): void {
    this.remarks = [...this.theirs.map((remark) => this.placed(remark)), ...[...this.waiting.values()].filter(({ id }) => !this.theirs.some((remark) => remark.id === id))];
    for (const listener of this.listeners) listener();
  }

  private get text() {
    const fragment = this.doc.getXmlFragment('default');
    return { fragment, node: yXmlFragmentToProseMirrorRootNode(fragment, this.schema) };
  }

  private placed({ at, ...remark }: GuestRemark): Remark {
    const { fragment, node } = this.text;
    const place = at === 'lost' ? { start: LOST, end: LOST } : at ? makePlace(fragment, node, at) : { start: '', end: '' };
    return { ...NEW_REMARK, heard: null, ...remark, ...place, post: NOTE, body: NOTE };
  }

  private take(seen: GuestNote): void {
    const told = JSON.stringify(seen);
    if (told === this.told) return;
    const before = this.told && JSON.stringify((JSON.parse(this.told) as GuestNote).text);
    this.told = told;
    this.settings = { ...NEW_SETTINGS, ...seen.of };
    this.note = seen.note;
    this.knocked = seen.asked;
    this.pages = seen.pages;
    this.page = seen.page;
    this.whole = seen.space;
    this.name = seen.me;
    this.open = seen.remarks !== null;
    this.theirs = seen.remarks ?? [];
    if (JSON.stringify(seen.text) !== before) {
      const node = ProseMirrorNode.fromJSON(this.schema, seen.text);
      this.doc.transact(() => updateYFragment(this.doc, this.doc.getXmlFragment('default'), node, { mapping: new Map(), isOMark: new Map() } as never));
    }
    this.tell();
  }

  private async look(): Promise<void> {
    const seen = await api.readNote(this.key, this.asked).catch(() => undefined);
    // Another code by now, or open to others than before: the door knows.
    if (seen && 'door' in seen) window.location.reload();
    else if (seen && 'to' in seen) goInside(seen.to);
    else if (seen) this.take(seen);
    else if (seen === null && !this.gone) {
      this.gone = true;
      this.tell();
    }
  }

  // --- What the margin asks of it ------------------------------------------------------

  /** The name they gave. It goes along with the first thing they say. */
  call(name: string): void { this.name = name; }

  /** To be let in to write. */
  async ask(name?: string): Promise<void> {
    this.knocked = await api.askNote(this.key, name ? { name } : {});
    this.told = '';
    this.tell();
    await this.look();
  }

  createRemark({ start = '', end = '', quote = '', parent = null, text = '' }: Partial<RemarkFields>): string {
    const id = crypto.randomUUID();
    const { fragment, node } = this.text;
    const at = parent ? null : findPlace(fragment, node, { start, end, quote });
    const now = new Date().toISOString();
    this.waiting.set(id, { ...NEW_REMARK, heard: null, id, post: NOTE, body: NOTE, parent, start, end, quote, text, by: 'guest', guest: { id: 'me', name: this.name ?? '' }, createdAt: now, updatedAt: now });
    this.tell();
    /** As the server has it, once it has it. */
    let said = text;
    const send = () => {
      // Taken back meanwhile: the offer to try again may still be on the screen.
      if (!this.waiting.has(id) || this.sending.has(id)) return;
      this.sending.add(id);
      void this.run(async () => {
        try {
          try {
            await api.sayOnNote(this.key, this.asked, { id, name: this.name, parent, at, quote, text });
          } catch (error) {
            if (this.waiting.has(id)) throw error;
          }
          // What was done to it while it was on its way.
          for (let now = this.waiting.get(id); now && now.text !== said; now = this.waiting.get(id)) {
            await api.changeOnNote(this.key, this.asked, id, now.text);
            said = now.text;
          }
          if (!this.waiting.has(id)) void this.run(() => this.away(id, false));
        } finally { this.sending.delete(id); }
      }, send, () => { if (!this.sending.has(id)) { this.waiting.delete(id); this.sends.delete(id); } });
    };
    this.sends.set(id, send);
    send();
    return id;
  }

  update(_model: 'remark', id: string, { text }: Partial<RemarkFields>): void {
    if (text === undefined) return;
    this.theirs = this.theirs.map((remark) => (remark.id === id ? { ...remark, text } : remark));
    const waits = this.waiting.get(id);
    if (waits) this.waiting.set(id, { ...waits, text });
    this.tell();
    if (waits) this.sends.get(id)!();
    else void this.run(() => api.changeOnNote(this.key, this.asked, id, text));
  }

  remove(_model: 'remark', id: string): void {
    // One whose answer was lost is here twice: as the server has it, and as it still waits.
    this.waiting.delete(id);
    const isThere = this.theirs.some((remark) => remark.id === id);
    this.theirs = this.theirs.filter((remark) => remark.id !== id);
    this.tell();
    // One that is on its way is taken back once it is there.
    if (!this.sending.has(id)) void this.run(() => this.away(id, isThere));
  }

  /** `isThere`: whether the server has shown it. One that never came to it is away as it is. */
  private async away(id: string, isThere: boolean): Promise<void> {
    try { await api.removeOnNote(this.key, this.asked, id); } catch (error) { if (isThere || !(error instanceof Refused && error.data.error === 'theirs')) throw error; }
  }

  private async run(work: () => Promise<unknown>, again?: () => void, over?: () => void): Promise<void> {
    try {
      await work();
      this.told = '';
      await this.look();
      over?.();
    } catch (error) {
      const known = error instanceof Refused ? TROUBLE[String(error.data.error)] : undefined;
      // Nothing written is lost to a bad line: it stays where it is until it is sent.
      if (again && !(error instanceof Refused && error.status === 400)) { say(known ?? t('Not sent'), { bad: true, action: { label: t('Try again'), run: again } }); return; }
      over?.();
      say(known ?? t('Failed, try again'), { bad: true });
      this.told = '';
      await this.look();
    }
    this.tell();
  }
}

export type { GuestLibrary };
