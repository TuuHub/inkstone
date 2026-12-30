import 'fake-indexeddb/auto';

import { expect, test } from 'bun:test';
import { IDBFactory } from 'fake-indexeddb';
import * as Y from 'yjs';

import { api } from '../src/client/api.ts';
import type { Sync } from '../src/client/sync/sync.ts';

test('a picture kept while another is on its way is sent after it', async () => {
  const [before, keepMedia] = [globalThis.window, api.keepMedia];
  const uploads: (() => void)[] = [];
  Object.assign(globalThis, { indexedDB: new IDBFactory(), window: Object.assign(new EventTarget(), { setTimeout }) });
  api.keepMedia = () => new Promise<string>((resolve) => { uploads.push(() => resolve(`/media/${uploads.length}`)); });
  try {
    // A page of its own: what files.ts holds in memory is not another test's.
    const files = await import(`../src/client/sync/files.ts?${crypto.randomUUID()}`) as typeof import('../src/client/sync/files.ts');
    const doc = new Y.Doc();
    files.startFiles({ open: () => ({ doc, ready: Promise.resolve(), release: () => undefined }) } as unknown as Sync);
    const started = async (count: number) => { for (let tries = 0; tries < 200 && uploads.length < count; tries += 1) await Bun.sleep(5); };
    await files.keep(new Blob(['one']), 'post');
    await started(1);
    await files.keep(new Blob(['two']), 'post');
    await Bun.sleep(20);
    uploads[0]!();
    await started(2);
    expect(uploads.length).toBe(2);
    uploads[1]!();
    await Bun.sleep(20);
    expect(await files.filesWaiting()).toBe(false);
  } finally {
    Object.assign(globalThis, { window: before });
    api.keepMedia = keepMedia;
  }
});
