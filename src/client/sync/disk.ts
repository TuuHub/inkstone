// The copy of everything that lives in this browser, so the app opens from it
// and writing never waits for a network.

import type { Snapshot, Tx } from '../../shared/protocol.ts';

export interface PendingTx { order: number; tx: Tx }
export interface BodyMeta { body: string; rev: number; dirty: boolean }

const NAME = 'inkstone';
const STORES = ['meta', 'records', 'pending', 'bodies', 'updates'] as const;
type StoreName = (typeof STORES)[number];

const done = <T>(request: IDBRequest<T>) => new Promise<T>((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
const finished = (tx: IDBTransaction) => new Promise<void>((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onabort = tx.onerror = () => reject(tx.error);
});

export class Disk {
  private constructor(private db: IDBDatabase) {}

  static async open(): Promise<Disk> {
    const request = indexedDB.open(NAME, 1);
    request.onupgradeneeded = () => {
      const { result: db } = request;
      db.createObjectStore('meta');
      db.createObjectStore('records');
      db.createObjectStore('pending', { keyPath: 'tx.id' });
      db.createObjectStore('bodies', { keyPath: 'body' });
      db.createObjectStore('updates', { autoIncrement: true }).createIndex('body', 'body');
    };
    const disk = new Disk(await done(request));
    // Ask not to be cleared when space runs short: a draft may exist only here.
    void navigator.storage?.persist?.();
    return disk;
  }

  private async write(stores: StoreName[], work: (tx: IDBTransaction) => void): Promise<void> {
    const tx = this.db.transaction(stores, 'readwrite');
    work(tx);
    await finished(tx);
  }

  get<T>(key: string): Promise<T | undefined> {
    return done(this.db.transaction('meta').objectStore('meta').get(key)) as Promise<T | undefined>;
  }

  set(key: string, value: unknown): Promise<void> {
    return this.write(['meta'], (tx) => { tx.objectStore('meta').put(value, key); });
  }

  records(): Promise<Snapshot[]> {
    return done(this.db.transaction('records').objectStore('records').getAll()) as Promise<Snapshot[]>;
  }

  /** Records and the number they are true as of, together or not at all. */
  saveRecords(sync: number, put: Snapshot[], gone: string[], all = false): Promise<void> {
    return this.write(['records', 'meta'], (tx) => {
      const records = tx.objectStore('records');
      if (all) records.clear();
      for (const snapshot of put) records.put(snapshot, `${snapshot.model}/${snapshot.record.id}`);
      for (const key of gone) records.delete(key);
      tx.objectStore('meta').put(sync, 'sync');
    });
  }

  /** Another tab's may be among them; the server takes each once. */
  async pending(): Promise<PendingTx[]> {
    const entries = await done(this.db.transaction('pending').objectStore('pending').getAll()) as PendingTx[];
    return entries.sort((a, b) => a.order - b.order || a.tx.at.localeCompare(b.tx.at));
  }

  savePending(entry: PendingTx): Promise<void> {
    return this.write(['pending'], (tx) => { tx.objectStore('pending').put(entry); });
  }

  dropPending(id: string): Promise<void> {
    return this.write(['pending'], (tx) => { tx.objectStore('pending').delete(id); });
  }

  bodies(): Promise<BodyMeta[]> {
    return done(this.db.transaction('bodies').objectStore('bodies').getAll()) as Promise<BodyMeta[]>;
  }

  saveBody(meta: BodyMeta, update?: Uint8Array): Promise<void> {
    return this.write(['bodies', 'updates'], (tx) => {
      tx.objectStore('bodies').put(meta);
      if (update) tx.objectStore('updates').add({ body: meta.body, data: update });
    });
  }

  async updates(body: string): Promise<Uint8Array[]> {
    const rows = await done(this.db.transaction('updates').objectStore('updates').index('body').getAll(body)) as { data: Uint8Array }[];
    return rows.map((row) => row.data);
  }

  /** Swaps a text's many small changes for one. Another tab's, added since, stay. */
  async fold(body: string, merge: (updates: Uint8Array[]) => Uint8Array): Promise<void> {
    const tx = this.db.transaction('updates', 'readwrite');
    const updates = tx.objectStore('updates');
    const keys = updates.index('body').getAllKeys(body);
    const rows = updates.index('body').getAll(body);
    rows.onsuccess = () => {
      const data = merge((rows.result as { data: Uint8Array }[]).map((row) => row.data));
      for (const key of keys.result) updates.delete(key);
      updates.add({ body, data });
    };
    await finished(tx);
  }

  dropBody(body: string): Promise<void> {
    return this.write(['bodies', 'updates'], (tx) => {
      tx.objectStore('bodies').delete(body);
      const cursor = tx.objectStore('updates').index('body').openCursor(body);
      cursor.onsuccess = () => {
        cursor.result?.delete();
        cursor.result?.continue();
      };
    });
  }

  /** Signing out leaves nothing behind. */
  async clear(): Promise<void> {
    await this.write([...STORES], (tx) => { for (const store of STORES) tx.objectStore(store).clear(); });
  }
}
