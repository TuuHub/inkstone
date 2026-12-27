import { expect, test } from 'bun:test';

import { api } from '../src/client/api.ts';
import { GuestRoom } from '../src/client/guest.ts';

test('a remark whose answer was lost is gone once its guest takes it back', async () => {
  const before = { window: globalThis.window, document: globalThis.document, matchMedia: globalThis.matchMedia, api: { ...api } };
  Object.assign(globalThis, {
    window: { setInterval: () => 0, clearInterval: () => undefined, setTimeout: () => 0, clearTimeout: () => undefined, location: { origin: 'https://ink.example' } },
    document: Object.assign(new EventTarget(), { visibilityState: 'visible' }),
    matchMedia: () => ({ matches: true }),
  });
  let remarks: { id: string; text: string }[] = [];
  Object.assign(api, {
    readNote: async () => ({
      of: {}, note: {}, asked: null, pages: [], page: '', space: '', me: 'Wren', text: { type: 'doc', content: [{ type: 'paragraph' }] },
      library: { blocks: [], songSources: [], directives: {}, code: {}, previews: false },
      remarks: remarks.map(({ id, text }) => ({ id, parent: null, quote: '', text, at: null, by: 'guest', createdAt: '', updatedAt: '' })),
    }),
    // It gets there, and the answer does not get back.
    sayOnNote: async (_key: string, _page: string, said: { id: string; text: string }) => { remarks.push(said); throw new TypeError('the line'); },
    removeOnNote: async (_key: string, _page: string, id: string) => { remarks = remarks.filter((one) => one.id !== id); },
  });
  try {
    const { guest } = await GuestRoom.enter('key') as { guest: GuestRoom };
    const id = guest.createRemark({ text: 'Rain.' });
    await Bun.sleep(5);
    guest.remove('remark', id);
    await Bun.sleep(5);
    expect(guest.remarks).toEqual([]);
    guest.leave();
  } finally {
    Object.assign(api, before.api);
    Object.assign(globalThis, { window: before.window, document: before.document, matchMedia: before.matchMedia });
  }
});
