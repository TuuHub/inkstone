import { expect, test } from 'bun:test';

const { openDatabase } = await import('#core/server/machine.ts');
const { Store } = await import('#core/server/store.ts');
const { Cards } = await import('#core/server/cards.ts');
const { CARD_SERVICE, cardAddress, cardOption, hasThemes, readCard, sharedImage, withCardOption } = await import('#core/shared/card.ts');
const { MAIN } = await import('#core/shared/model.ts');

test('an address is taken for an OGIS, or filled in where it says so', () => {
  const plain = new URL(cardAddress({ card: 'https://og.example.com', cardTheme: 'swiss' }, { title: '雨 & 停', site: 'S', lang: 'zh', tag: '' }));
  expect(plain.origin + plain.pathname).toBe('https://og.example.com/api/og');
  expect(Object.fromEntries(plain.searchParams)).toEqual({ theme: 'swiss', title: '雨 & 停', site: 'S' });
  // What the owner wrote into it stays, but for the look, which is picked.
  const own = new URL(cardAddress({ card: 'https://og.example.com/api/mine?accent=red&theme=oil', cardTheme: 'swiss' }, { title: 'x', accent: '#000000' }));
  expect(own.pathname).toBe('/api/mine');
  expect(Object.fromEntries(own.searchParams)).toEqual({ accent: 'red', theme: 'swiss', title: 'x' });
  expect(cardAddress({ card: 'https://i.example.com/{title}.png?l={lang}&t={tag}' }, { title: 'a/b?', lang: 'en' })).toBe('https://i.example.com/a%2Fb%3F.png?l=en&t=');
  expect(cardAddress({ card: '' }, { title: 'x' })).toBe('');
  expect(cardAddress({}, { title: 'x' })).toBe('');
});

test('a long title is cut between letters', () => {
  const address = new URL(cardAddress({ card: 'https://og.example.com' }, { title: '🪨'.repeat(300) }));
  expect(address.searchParams.get('title')).toBe('🪨'.repeat(200));
  expect(cardAddress({ card: 'https://i.example.com/{title}' }, { title: 'a\ud83e' })).toBe(`https://i.example.com/a${encodeURIComponent('\ufffd')}`);
});

test('only an address that can work is kept', () => {
  expect(readCard('og.example.com')).toBe('https://og.example.com');
  expect(readCard('https://i.example.com/?t={site}')).toBeNull();
  expect(readCard('not an address')).toBeNull();
  expect(hasThemes({ card: 'https://og.example.com' })).toBe(true);
  expect(hasThemes({ card: 'https://i.example.com/{title}' })).toBe(false);
  const store = new Store(openDatabase(':memory:'));
  const set = (fields: object) => 'refused' in store.apply({ id: crypto.randomUUID(), model: 'space', record: MAIN, op: 'update', set: fields as never, at: new Date().toISOString() }, 'owner');
  expect(set({ card: 'https://i.example.com/?t={site}' })).toBe(true);
  expect(set({ card: 'javascript:alert(1)' })).toBe(true);
  expect(set({ cardTheme: 'a b' })).toBe(true);
  expect(set({ card: 'https://og.example.com', cardTheme: 'pixel' })).toBe(false);
});

test('a cover goes before a drawn picture, and each language has its own', () => {
  const store = new Store(openDatabase(':memory:'));
  const cards = new Cards(store, { origin: 'https://ink.example.com' } as never);
  const text = (title: string) => ({ title, excerpt: '', seo: { title, description: 'About' }, html: '', markdown: '', words: 0, url: null });
  const out = { release: 'r1', id: 'post-one', shareImage: '', authors: [{ name: 'Ada', url: '', avatar: '/media/a.png', bio: '' }], tags: [{ slug: 't', name: '石', names: { en: 'Stone' } }], publishedAt: '2026-01-02T12:00:00.000Z', updatedAt: '2026-01-03T00:00:00.000Z', lang: 'zh', texts: { zh: text('石头'), en: text('Stones') } } as never;
  const name = (card: string) => store.apply({ id: crypto.randomUUID(), model: 'space', record: MAIN, op: 'update', set: { card }, at: new Date().toISOString() }, 'owner');
  // Also for a library from before there was a choice.
  store.db.query("UPDATE records SET fields = json_remove(fields, '$.card') WHERE id = ?").run(MAIN);
  expect(cards.give(out).texts.zh!.seo.image).toStartWith(`${CARD_SERVICE}/api/og?`);
  name('');
  expect(cards.give(out).texts.zh!.seo.image).toBe('');
  name('https://og.example.com');
  const { zh, en } = cards.give(out).texts;
  expect(Object.fromEntries(new URL(en!.seo.image!).searchParams)).toMatchObject({ title: 'Stones', excerpt: 'About', author: 'Ada', avatar: 'https://ink.example.com/media/a.png', tag: 'Stone', date: 'January 2, 2026', ts: String(Date.parse('2026-01-03')) });
  expect(new URL(zh!.seo.image!).searchParams.get('tag')).toBe('石');
  // A draft has no version to name.
  expect(new URL(cards.give({ ...(out as object), release: 'draft' } as never).texts.zh!.seo.image!).searchParams.has('ts')).toBe(false);
  expect(cards.give({ ...(out as object), shareImage: '/media/b.png' } as never).texts.zh!.seo.image).toBe('https://ink.example.com/media/b.png');
});

test('a cover is drawn on where the site or the post says so, and what is looked at is what goes out', () => {
  const cover = 'https://ink.example.com/media/b.png';
  const facts = { title: 'Stones' };
  const og = { card: 'https://og.example.com', cardTheme: 'pixel' };
  const drawn = new URL(sharedImage({ ...og, cardOver: true }, { cover, over: null }, facts));
  expect(Object.fromEntries(drawn.searchParams)).toEqual({ theme: 'pixel', title: 'Stones', image: cover });
  expect(sharedImage(og, { cover, over: true }, facts)).toBe(drawn.href);
  // Not asked for, not for this post, no service, or one that cannot: the cover as it is.
  expect(sharedImage(og, { cover, over: null }, facts)).toBe(cover);
  expect(sharedImage({ ...og, cardOver: true }, { cover, over: false }, facts)).toBe(cover);
  expect(sharedImage({ card: '', cardOver: true }, { cover, over: true }, facts)).toBe(cover);
  expect(sharedImage({ card: 'https://i.example.com/{title}', cardOver: true }, { cover, over: true }, facts)).toBe(cover);
  expect(sharedImage({ card: 'https://i.example.com/{title}?on={image}', cardOver: true }, { cover, over: null }, facts)).toBe(`https://i.example.com/Stones?on=${encodeURIComponent(cover)}`);
  // Without a cover it is drawn as ever.
  expect(new URL(sharedImage({ ...og, cardOver: true }, { cover: '', over: null }, facts)).searchParams.has('image')).toBe(false);

  const store = new Store(openDatabase(':memory:'));
  const cards = new Cards(store, { origin: 'https://ink.example.com' } as never);
  const out = { release: 'r1', id: 'post-one', shareImage: '/media/b.png', tags: [], publishedAt: '2026-01-02T12:00:00.000Z', updatedAt: '2026-01-03T00:00:00.000Z', lang: 'en', texts: { en: { title: 'Stones', excerpt: '', seo: { title: 'Stones', description: 'About' }, html: '', markdown: '', words: 0, url: null } } };
  const image = (more = {}) => new URL(cards.give({ ...out, ...more } as never).texts.en!.seo.image!);
  expect(image().href).toBe(cover);
  store.apply({ id: crypto.randomUUID(), model: 'space', record: MAIN, op: 'update', set: { card: 'https://og.example.com', cardOver: true }, at: new Date().toISOString() }, 'owner');
  expect([image().origin, image().searchParams.get('image')]).toEqual(['https://og.example.com', cover]);
  expect(image({ cardOver: false }).href).toBe(cover);
  // How it came about is nothing the site has to know.
  expect(cards.give({ ...out, cardOver: false } as never)).not.toHaveProperty('cardOver');
});

test('what is left off the image is not sent, and what is set goes for every post', () => {
  const facts = { title: 'x', author: 'Ada', date: '1 May', site: 'S', accent: '#111111' };
  let card = withCardOption('https://og.example.com', 'date', '');
  card = withCardOption(card, 'site', '雨 & 停');
  card = withCardOption(card, 'accent', '#e4002b');
  expect([cardOption(card, 'date'), cardOption(card, 'site'), cardOption(card, 'author')]).toEqual(['', '雨 & 停', null]);
  expect(readCard(card)).toBe(card);
  const sent = new URL(cardAddress({ card }, facts));
  expect(sent.pathname).toBe('/api/og');
  expect(Object.fromEntries(sent.searchParams)).toEqual({ date: '', site: '雨 & 停', accent: '#e4002b', title: 'x', author: 'Ada' });
  // Taken back, it is as it was.
  expect((['date', 'site', 'accent'] as const).reduce((address, name) => withCardOption(address, name, null), card)).toBe('https://og.example.com');
  expect(withCardOption('https://og.example.com/api/mine?x=1', 'tag', '')).toBe('https://og.example.com/api/mine?x=1&tag=');
});
