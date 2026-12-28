import 'fake-indexeddb/auto';

import { expect, test } from 'bun:test';
import { IDBFactory } from 'fake-indexeddb';
import * as Y from 'yjs';

import { Disk } from '../src/client/sync/disk.ts';

test('writing that was put by is still there when another library takes this one\'s place', async () => {
  globalThis.indexedDB = new IDBFactory();
  const disk = await Disk.open();
  await disk.putBeside({ body: 'post', title: 'Rain', at: '2026-01-01T00:00:00.000Z', data: new Uint8Array([0, 0]) });
  await disk.setAside('another', Y.mergeUpdates, 1);
  expect((await disk.shut()).map(({ title }) => title)).toEqual(['Rain']);
});
