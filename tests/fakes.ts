// Browsers without a browser: the real sync layer over a real socket to the
// real server, on a database in memory. A tab can be killed, a line can be
// cut, and the server can stop at any moment and come back.

import { IDBFactory } from 'fake-indexeddb';
import 'fake-indexeddb/auto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as Y from 'yjs';

import type { Sync } from '../src/client/sync/sync.ts';
import type { Backups } from '../src/server/backup.ts';

type Any = Record<string, any>;

export const RealSocket = globalThis.WebSocket;
const RealChannel = globalThis.BroadcastChannel;

export class Place {
  /** Every library in one test file has a port of its own. */
  private static next = Number(process.env.PORTS ?? 4801);
  readonly port = Place.next++;
  readonly origin = `http://localhost:${this.port}`;
  readonly folder = mkdtempSync(join(tmpdir(), 'inkstone-off-'));
  /** More of what it is told from outside. */
  env: Record<string, string> = {};
  file = join(this.folder, 'one.db');
  up: { app: Any; server: { stop(now: boolean): unknown }; db: { close(): void }; backups?: Backups } | null = null;
  cookie = '';

  /** With copies of the database only where a test is about them. */
  async start({ copies = false } = {}): Promise<this> {
    const { Folder, lockIn, openDatabase, readConfig, start } = await import('../src/server/machine.ts');
    const db = openDatabase(this.file);
    const backups = copies ? new (await import('../src/server/backup.ts')).Backups(db, join(this.folder, 'copies')) : undefined;
    const { app, server } = start(readConfig({ PORT: String(this.port), ORIGIN: this.origin, ...this.env }, this.folder), { db, dist: this.folder, ground: new Folder(join(this.folder, 'media')), backups, lock: lockIn(this.folder) });
    this.up = { app, server, db, backups };
    const code = app.auth.makeLink().split('#')[1]!;
    const answer = await RealFetch(`${this.origin}/api/login/link`, { method: 'POST', body: JSON.stringify({ code }), headers: { origin: this.origin } });
    this.cookie = answer.headers.get('set-cookie')!.split(';')[0]!;
    return this;
  }

  /** Lets somebody in, and says how they come. */
  async invite(leave: Any): Promise<{ id: string; cookie: string; allow(leave: Any): Promise<void>; remove(): Promise<void>; lend(place: string, may: string | null): Promise<void> }> {
    const ask = async (method: string, path: string, body?: Any) => {
      const answer = await RealFetch(`${this.origin}/api/${path}`, { method, body: JSON.stringify(body), headers: { origin: this.origin, cookie: this.cookie } });
      if (!answer.ok) throw new Error(`${path}: ${answer.status} ${await answer.text()}`);
      return answer;
    };
    await ask('POST', 'account', { name: 'One', email: 'one@example.com' });
    const { person: { id }, link } = await (await ask('POST', 'people', { email: `${crypto.randomUUID()}@example.com`, ...leave })).json() as Any;
    const answer = await RealFetch(`${this.origin}/api/login/link`, { method: 'POST', body: JSON.stringify({ code: link.split('#')[1] }), headers: { origin: this.origin } });
    return {
      id,
      cookie: answer.headers.get('set-cookie')!.split(';')[0]!,
      allow: async (next) => { await ask('PATCH', `people/${id}`, next); },
      remove: async () => { await ask('DELETE', `people/${id}`); },
      lend: async (place, may) => { await (may ? ask('PUT', `places/${place}/people/${id}`, { may }) : ask('DELETE', `places/${place}/people/${id}`)); },
    };
  }

  /** At once, with whatever was under way. */
  stop(): void {
    void this.up?.server.stop(true);
    // Nobody is told goodbye, but no timer may find the database closed.
    this.up?.app.lines.clear();
    this.up?.app.close();
    this.up?.db.close();
    this.up = null;
  }

  get store(): Any { return this.up!.app.store; }
  text(body: string): string { return words(this.store.doc(body)); }
}
const RealFetch = globalThis.fetch;

/** The words of a text, a line per block. */
export const words = (doc: Y.Doc): string => {
  const say = (node: Y.XmlElement | Y.XmlText | Y.XmlHook | Y.XmlFragment): string =>
    (node instanceof Y.XmlText ? (node.toDelta() as { insert: string }[]).map(({ insert }) => insert).join('') : (node as Y.XmlFragment).toArray().map((child) => say(child as Y.XmlElement)).join('|'));
  return say(doc.getXmlFragment('default'));
};

/** Puts a paragraph at the end. */
export const write = (doc: Y.Doc, line: string): Y.XmlText => {
  const text = new Y.XmlText(line);
  const paragraph = new Y.XmlElement('paragraph');
  paragraph.insert(0, [text]);
  const all = doc.getXmlFragment('default');
  all.insert(all.length, [paragraph]);
  return text;
};
export const line = (doc: Y.Doc, index: number) => (doc.getXmlFragment('default').get(index) as Y.XmlElement).get(0) as Y.XmlText;

/** The words of a line, without its marks. */
export const plain = (text: Y.XmlText) => (text.toDelta() as { insert: string }[]).map(({ insert }) => insert).join('');
/** Something one does to a text. */
export type Hand = (doc: Y.Doc) => void;
/** As one does it in an editor: marks the words, and types. */
export const swap = (was: string, now: string, index = 0): Hand => (doc) => {
  const text = line(doc, index);
  const place = plain(text).indexOf(was);
  if (place < 0) throw new Error(`${was} is not in ${plain(text)}`);
  doc.transact(() => {
    text.delete(place, was.length);
    [...now].forEach((letter, step) => text.insert(place + step, letter));
  });
};
export const add = (after: string, now: string, index = 0): Hand => (doc) => {
  const text = line(doc, index);
  const place = plain(text).indexOf(after) + after.length;
  [...now].forEach((letter, step) => text.insert(place + step, letter));
};
export const all: (...hands: Hand[]) => Hand = (...hands) => (doc) => { for (const hand of hands) hand(doc); };
/** Enter before these words. */
export const part = (before: string, index = 0): Hand => (doc) => doc.transact(() => {
  const text = line(doc, index);
  const place = plain(text).indexOf(before);
  const rest = plain(text).slice(place);
  text.delete(place, text.length - place);
  const paragraph = new Y.XmlElement('paragraph');
  paragraph.insert(0, [new Y.XmlText(rest)]);
  doc.getXmlFragment('default').insert(index + 1, [paragraph]);
});
/** Another kind of block with the same words. */
export const turn = (kind: string, index = 0): Hand => (doc) => doc.transact(() => {
  const fragment = doc.getXmlFragment('default');
  const said = plain(line(doc, index));
  fragment.delete(index, 1);
  const block = new Y.XmlElement(kind);
  block.insert(0, [new Y.XmlText(said)]);
  fragment.insert(index, [block]);
});
/** Backspace at the beginning of a line. */
export const joinUp = (index: number): Hand => (doc) => doc.transact(() => {
  const said = plain(line(doc, index));
  doc.getXmlFragment('default').delete(index, 1);
  const text = line(doc, index - 1);
  text.insert(text.length, said);
});
export const drop = (index: number): Hand => (doc) => doc.getXmlFragment('default').delete(index, 1);

const lines = new Map<string, { reach: () => string; cookie: () => string; sockets: Set<WebSocket> }>();
class TabSocket extends RealSocket {
  constructor(address: string, options?: unknown) {
    // Tests that come after these in one run open real lines by this name.
    const line = lines.get(address.split('/').at(-1)!);
    super(line ? line.reach() : address, (line ? { headers: { cookie: line.cookie() } } : options) as never);
    line?.sockets.add(this);
    this.addEventListener('close', () => line?.sockets.delete(this));
  }
}

/** One browser on one device. Its tabs share what it keeps. */
export class Browser {
  private static count = 0;
  readonly name = `b${Browser.count++}`;
  readonly database = new IDBFactory();
  tabs = new Set<Tab>();
  online = true;
  constructor(readonly place: Place, readonly person?: { id: string; cookie: string }) {}

  async open(): Promise<Tab> {
    const browser = this;
    const sockets = new Set<WebSocket>();
    let dead = false;
    const target = new EventTarget();
    const g = globalThis as Any;
    g.indexedDB = this.database;
    g.BroadcastChannel = class extends RealChannel {
      constructor(name: string) { super(`${browser.name}:${name}`); (this as Any).unref?.(); channels.add(this); }
    };
    const channels = new Set<BroadcastChannel>();
    // The name is looked up anew for each line, by whichever tab wants one: the address says which that is.
    const me = String(lines.size);
    lines.set(me, { reach: () => (browser.online && !dead ? `${browser.place.origin.replace('http', 'ws')}/sync` : 'ws://localhost:1/none'), cookie: () => browser.person?.cookie ?? browser.place.cookie, sockets });
    g.WebSocket = TabSocket;
    g.window = Object.assign(target, { setTimeout, clearTimeout, setInterval, clearInterval, location: { reload: () => undefined, pathname: '/' } });
    g.document = Object.assign(new EventTarget(), { visibilityState: 'visible' });
    g.sessionStorage = { getItem: () => null, setItem: () => undefined };
    g.fetch = (input: string, init?: RequestInit) => (typeof input === 'string' && input.startsWith('/') ? Promise.reject(new TypeError('nobody asks for this here')) : RealFetch(input, init));
    const { Sync } = await import('../src/client/sync/sync.ts');
    const sync = await Sync.start(`ws://tab/${me}`, undefined, this.person?.id);
    const tab: Tab = {
      sync,
      cut: () => { for (const socket of sockets) (socket as Any).terminate(); },
      kill: () => {
        dead = true;
        this.tabs.delete(tab);
        const inside = sync as Any;
        inside.connect = () => undefined;
        inside.shut = true;
        for (const timer of ['retry', 'sendTimer', 'watch', 'sweeper']) { clearTimeout(inside[timer]); clearInterval(inside[timer]); }
        for (const text of (inside.texts as Map<string, Any>).values()) clearTimeout(text.timer as number);
        for (const channel of channels) channel.close();
        for (const socket of sockets) (socket as Any).terminate();
      },
      text: async (body: string) => { const held = sync.open(body); await held.ready; return held.doc; },
    };
    this.tabs.add(tab);
    return tab;
  }

  /** The line of every tab goes down, or may come up again. */
  goOffline(): void { this.online = false; for (const tab of this.tabs) tab.cut(); }
  goOnline(): void { this.online = true; for (const tab of this.tabs) (tab.sync as Any).connect(true); }
}

export interface Tab {
  sync: Sync;
  cut(): void;
  kill(): void;
  text(body: string): Promise<Y.Doc>;
}

export const until = async (true_: () => unknown, what = 'it', ms = 4000): Promise<void> => {
  const end = Date.now() + ms;
  while (!true_()) {
    if (Date.now() > end) throw new Error(`Waited too long for ${what}`);
    await Bun.sleep(5);
  }
};
/** What each tab still waits for, for when it waits in vain. */
export const state = (...tabs: Tab[]) => tabs.map(({ sync }) => {
  const { status, greeted, pending, meta, texts, behind, stuck, inFlight } = sync as Any;
  return JSON.stringify({
    status, greeted, pending, behind, stuck: [...stuck], inFlight: [...inFlight], owes: [...meta.values()].filter(({ open }: Any) => Object.keys(open).length),
    texts: [...texts].filter(([, text]: [string, Any]) => text.waiting.length || text.acked < text.sent || !text.level).map(([body, { waiting, sent, acked, level, held }]: [string, Any]) => [body, waiting.length, sent, acked, level, held]),
  });
}).join('\n');
export const settled = (...tabs: Tab[]) => until(() => tabs.every(({ sync }) => sync.status === 'synced'), 'everything to be sent')
  .catch((error: Error) => { throw new Error(`${error.message}\n${state(...tabs)}`); });
