import { expect, test } from 'bun:test';

import { api } from '../src/client/api.ts';
import { GuestRoom } from '../src/client/guest.ts';

for (const pending of ['creation', 'edit']) test(`a guest can take back a remark when its ${pending} fails`, async () => {
  const before = { window: globalThis.window, document: globalThis.document, matchMedia: globalThis.matchMedia, api: { ...api } };
  Object.assign(globalThis, {
    window: { setInterval: () => 0, clearInterval: () => undefined, setTimeout: () => 0, clearTimeout: () => undefined, location: { origin: 'https://ink.example' } },
    document: Object.assign(new EventTarget(), { visibilityState: 'visible' }),
    matchMedia: () => ({ matches: true }),
  });
  let remarks: { id: string; text: string }[] = [];
  const editing = Promise.withResolvers<void>();
  const answer = Promise.withResolvers<void>();
  Object.assign(api, {
    readNote: async () => ({
      of: {}, note: {}, asked: null, pages: [], page: '', space: '', me: 'Wren', text: { type: 'doc', content: [{ type: 'paragraph' }] },
      library: { blocks: [], songSources: [], directives: {}, code: {}, previews: false },
      remarks: remarks.map(({ id, text }) => ({ id, parent: null, quote: '', text, at: null, by: 'guest', createdAt: '', updatedAt: '' })),
    }),
    // It gets there, and the answer does not get back.
    sayOnNote: async (_key: string, _page: string, said: { id: string; text: string }) => { remarks.push(said); if (pending === 'creation') throw new TypeError('the line'); },
    changeOnNote: () => { editing.resolve(); return answer.promise; },
    removeOnNote: async (_key: string, _page: string, id: string) => { remarks = remarks.filter((one) => one.id !== id); },
  });
  try {
    const { guest } = await GuestRoom.enter('key') as { guest: GuestRoom };
    const id = guest.createRemark({ text: 'Rain.' });
    if (pending === 'edit') {
      guest.update('remark', id, { text: 'Sun.' });
      await editing.promise;
    } else await Bun.sleep(0);
    guest.remove('remark', id);
    if (pending === 'edit') answer.reject(new TypeError('the line'));
    await Bun.sleep(0);
    expect(remarks).toEqual([]);
    expect(guest.remarks).toEqual([]);
    guest.leave();
  } finally {
    Object.assign(api, before.api);
    Object.assign(globalThis, { window: before.window, document: before.document, matchMedia: before.matchMedia });
  }
});
