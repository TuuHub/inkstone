// What is taken away as unused: never a file that a text shows, that a version
// can bring back, that readers have, or that lies in the trash.
//
// Bounds: one post, two files, at most ten steps. All files are old when
// they are cleared away. Not covered: covers, widgets, readings, remarks,
// fields, buckets, a file that two posts share, and uploading while files are being cleared.

import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as Y from 'yjs';

import { assert, choice, host, test, type Choice } from '@anomaly/tear/mbt';

import { Folder, openDatabase, readConfig, start } from '#core/server/machine.ts';
import { Usage } from '#core/server/usage.ts';

type Act = { op: 'show'; id: string; file: number } | { op: 'drop' | 'keep' | 'publish' | 'unpublish' | 'delete' | 'restore'; id: string } | { op: 'clear' };
interface Seen { lost: string[] }

const IDS = ['post-one'];
const FILES = [1, 2];

async function open() {
  const folder = mkdtempSync(join(tmpdir(), 'files-'));
  writeFileSync(join(folder, 'index.html'), '<!doctype html><title>Inkstone</title>');
  const media = join(folder, 'media');
  const { app, server } = start(readConfig({ PORT: '0', ORIGIN: 'http://localhost:1', SITE_TOKEN: 'secret' }, folder), { db: openDatabase(':memory:'), dist: folder, ground: new Folder(media) });
  const { store } = app;
  for (const id of IDS) store.apply({ id: crypto.randomUUID(), model: 'post', record: id, op: 'create', set: { title: id, slug: id, lang: 'en' }, at: new Date().toISOString() }, 'owner');
  // Words, without which a post does not go out.
  for (const id of IDS) store.write(id, app.texts.difference(store.doc(id), app.texts.piece('Words.'))!, 'owner');
  return {
    folder, media, app, server, store, usage: new Usage(store, app.files),
    /** What each shows now, what each version of it shows, and what readers have of it. */
    text: new Map<string, string[]>(), kept: new Map<string, Set<string>>(), out: new Map<string, string[]>(),
    deleted: new Set<string>(),
  };
}
type World = Awaited<ReturnType<typeof open>>;

const change = (world: World, id: string, make: (text: Y.XmlFragment) => void) => {
  const doc = world.store.doc(id);
  const before = Y.encodeStateVector(doc);
  make(doc.getXmlFragment('default'));
  world.store.write(id, Y.encodeStateAsUpdate(doc, before), 'owner');
};

async function act(world: World, one: Act): Promise<null> {
  const { store, app } = world;
  if (one.op === 'clear') {
    store.db.query("UPDATE files SET at = '2020-01-01T00:00:00.000Z'").run();
    await world.usage.clear();
    return null;
  }
  const { op, id } = one;
  const there = !world.deleted.has(id);
  if (one.op === 'show' && there) {
    const request = new Request('http://localhost/media', { method: 'POST', headers: { 'content-type': 'video/mp4' }, body: new Uint8Array(100).fill(one.file) });
    const { url } = await app.files.keep(request) as { url: string };
    change(world, id, (text) => { const figure = new Y.XmlElement('figure'); figure.setAttribute('src', url); text.push([figure]); });
    world.text.set(id, [...world.text.get(id) ?? [], url.split('/').at(-1)!]);
  } else if (op === 'drop' && there && world.text.get(id)?.length) {
    change(world, id, (text) => text.delete(1, 1));
    world.text.set(id, world.text.get(id)!.slice(1));
    // Long ago: enough is written after it that the store may fold what came
    // before, and then the text itself no longer has a word of it.
    for (let n = 0; n < 26; n += 1) {
      change(world, id, (text) => text.push([new Y.XmlElement('paragraph')]));
      change(world, id, (text) => text.delete(text.length - 1, 1));
    }
    (store as unknown as { fold(body: string): void }).fold(id);
  } else if (op === 'keep' && there && store.putBy(id, 'owner') !== null) {
    world.kept.set(id, new Set([...world.kept.get(id) ?? [], ...world.text.get(id) ?? []]));
  } else if (op === 'publish' && there) {
    const went = await app.releases.publish(id, 'owner');
    if (went && 'release' in went) world.out.set(id, [...world.text.get(id) ?? []]);
  } else if (op === 'unpublish' && there && app.releases.unpublish(id, 'owner')) {
    world.out.delete(id);
  } else if (op === 'delete' && there && !world.out.has(id)) {
    store.apply({ id: crypto.randomUUID(), model: 'post', record: id, op: 'delete', set: {}, at: new Date().toISOString() }, 'owner');
    world.deleted.add(id);
  } else if (op === 'restore' && !there && store.restore(id, 'owner')) {
    world.deleted.delete(id);
  }
  return null;
}

const desk = host<World, Act, null, Seen>({
  open,
  act,
  observe: async (world) => {
    const wanted = [world.text, world.kept, world.out].flatMap((of) => [...of.values()].flatMap((names) => [...names]));
    return { lost: [...new Set(wanted)].filter((name) => !existsSync(join(world.media, name))) };
  },
  close: async (world) => {
    world.app.releases.stop();
    await world.server.stop(true);
    rmSync(world.folder, { recursive: true, force: true });
  },
});

export default test<Act, Record<string, never>, { desk: typeof desk }>({
  id: 'files',
  maxSteps: 10,
  hosts: { desk },
  state: () => ({}),
  choices: (): Choice<Act>[] => [
    choice<Act>({ op: 'clear' }, 4),
    ...IDS.flatMap((id) => [
      ...FILES.map((file) => choice<Act>({ op: 'show', id, file }, 2)),
      choice<Act>({ op: 'drop', id }, 4),
      ...(['keep', 'publish'] as const).map((op) => choice<Act>({ op, id }, 2)),
      ...(['unpublish', 'delete', 'restore'] as const).map((op) => choice<Act>({ op, id })),
    ]),
  ],
  act: (world, one) => { world.hosts.desk.send(one); },
  check: (world) => { assert(!world.snapshots.desk.lost.length, 'no-file-in-use-is-taken-away', world.snapshots.desk.lost.join(' ')); },
});
