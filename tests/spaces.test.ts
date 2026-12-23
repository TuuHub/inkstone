import { expect, test } from 'bun:test';

const { openDatabase } = await import('#core/server/machine.ts');
const { Store } = await import('#core/server/store.ts');
const { addressOf, MAIN } = await import('#core/shared/model.ts');

const NOTES = 'space-notes';
const OTHER = 'space-other';
function shelf() {
  const store = new Store(openDatabase(':memory:'));
  const tx = (model: 'post' | 'space', op: 'create' | 'update' | 'delete', record: string, set: Record<string, unknown> = {}, by = 'owner') => {
    const done = store.apply({ id: crypto.randomUUID(), model, record, op, set, at: new Date().toISOString() }, by);
    return 'refused' in done ? done.refused : 'done';
  };
  tx('space', 'create', NOTES, { name: '知识库' });
  tx('space', 'create', OTHER, { name: '随手记' });
  for (const [id, under] of [['server', ''], ['backup', 'server'], ['restore', 'backup'], ['domain', 'server']]) tx('post', 'create', id!, { space: NOTES, under, title: id });
  const where = (id: string) => { const post = store.get('post', id)!; return `${post.space}/${post.under}`; };
  return { store, tx, where };
}

test('a library begins with one site, and what it holds is there', () => {
  const { store, tx } = shelf();
  expect(store.get('space', MAIN)).toMatchObject({ kind: 'site', name: '' });
  expect(tx('post', 'create', 'plain-post', { title: 'x' })).toBe('done');
  expect(store.get('post', 'plain-post')).toMatchObject({ space: MAIN, under: '', shared: null });
  // A post from before there were spaces says nothing of one.
  store.db.query("UPDATE records SET fields = json_remove(fields, '$.space', '$.under') WHERE id = 'plain-post'").run();
  expect(store.kindOf(store.get('post', 'plain-post')!)).toBe('site');
});

test('a space is named by whoever opens it, and goes when it is empty', () => {
  const { store, tx } = shelf();
  expect(tx('space', 'update', MAIN, { name: '博客', icon: '🪨' })).toBe('done');
  expect(tx('space', 'delete', MAIN)).toBe('main');
  expect(tx('space', 'delete', NOTES)).toBe('full');
  expect(tx('space', 'delete', OTHER)).toBe('done');
  expect(tx('space', 'create', 'space-site', { kind: 'site', address: 'https://example.com/{slug}' })).toBe('done');
  expect(tx('space', 'update', 'space-site', { address: 'https://example.com/' })).toBe('address');
  expect(store.list('space').map(({ name }) => name).sort()).toEqual(['Site', '博客', '知识库']);
});

test('notes lie under one another, and never in a ring', () => {
  const { tx, where } = shelf();
  expect(tx('post', 'update', 'server', { under: 'restore' })).toBe('under');
  expect(tx('post', 'update', 'server', { under: 'server' })).toBe('under');
  expect(tx('post', 'update', 'domain', { under: 'backup' })).toBe('done');
  expect(where('domain')).toBe(`${NOTES}/backup`);
  // Meant for a note that is gone by now: kept, at the top.
  expect(tx('post', 'create', 'late-one', { space: NOTES, under: 'nowhere-1' })).toBe('done');
  expect(where('late-one')).toBe(`${NOTES}/`);
  expect(tx('post', 'create', 'lost-one', { space: 'space-gone' })).toBe('done');
  expect(where('lost-one')).toBe(`${MAIN}/`);
});

test('a note moves with all that lies under it, but alone to where nothing lies under another', () => {
  const { store, tx, where } = shelf();
  store.set('post', 'backup', { shared: { key: 'k', at: '', remarks: true } });
  expect(tx('post', 'update', 'backup', { space: OTHER })).toBe('done');
  expect(['backup', 'restore', 'domain'].map(where)).toEqual([`${OTHER}/`, `${OTHER}/backup`, `${NOTES}/server`]);
  expect(store.get('post', 'backup')!.shared).not.toBeNull();
  expect(tx('post', 'update', 'backup', { space: NOTES, under: 'server' })).toBe('done');
  expect(['backup', 'restore'].map(where)).toEqual([`${NOTES}/server`, `${NOTES}/backup`]);

  expect(tx('post', 'update', 'backup', { space: MAIN })).toBe('done');
  expect(['backup', 'restore'].map(where)).toEqual([`${MAIN}/`, `${NOTES}/server`]);
  expect(store.get('post', 'backup')!.shared).not.toBeNull();
  expect(tx('post', 'update', 'backup', { space: 'space-gone' })).toBe('space');
  // Readers have it, so it cannot slip away.
  store.set('post', 'backup', { live: { release: 'r', at: '', url: null, fields: {}, bodies: {} } });
  expect(tx('post', 'update', 'backup', { space: NOTES })).toBe('live');
});

test('what a space is for can change, and nothing goes out or is lost by it', () => {
  const { store, tx, where } = shelf();
  const space = () => { const { kind, sort, steps } = store.get('space', NOTES)!; return [kind, sort, steps]; };
  expect(space()).toEqual(['notes', 'hand', false]);
  store.set('post', 'server', { slug: 'about', shared: { key: 'k', at: '', remarks: true } });
  store.set('post', 'domain', { slug: 'about' });
  expect(tx('space', 'update', NOTES, { kind: 'site' })).toBe('done');
  // Only what was asked for: they still lie as they were put.
  expect(space()).toEqual(['site', 'hand', false]);
  expect(['server', 'backup', 'restore', 'domain'].map(where)).toEqual([`${NOTES}/`, `${NOTES}/server`, `${NOTES}/backup`, `${NOTES}/server`]);
  expect(store.get('post', 'server')).toMatchObject({ live: null, status: 'draft', shared: { key: 'k' } });
  expect(new Set(['server', 'domain'].map((id) => store.get('post', id)!.slug))).toEqual(new Set(['about', 'about-2']));

  // By date nothing lies under another, and back by hand all of it does again.
  expect(tx('space', 'update', NOTES, { sort: 'date' })).toBe('done');
  expect(tx('post', 'update', 'domain', { under: 'backup' })).toBe('under');
  expect(tx('space', 'update', NOTES, { sort: 'hand', steps: true })).toBe('done');
  expect(tx('post', 'update', 'domain', { under: 'backup' })).toBe('done');

  // What readers have is not taken from them on the side.
  store.set('post', 'restore', { live: { release: 'r', at: '', url: null, fields: {}, bodies: {} } });
  expect(tx('space', 'update', NOTES, { kind: 'notes' })).toBe('live');
  expect(tx('post', 'update', 'backup', { space: OTHER })).toBe('live');
  store.set('post', 'restore', { live: null, asked: { by: 'Quill', at: '', note: '' }, due: { at: '2099-01-01T00:00:00.000Z', by: 'owner', held: [], trouble: null } });
  expect(tx('space', 'update', NOTES, { kind: 'notes' })).toBe('done');
  expect(space()).toEqual(['notes', 'hand', true]);
  expect(store.get('post', 'restore')).toMatchObject({ asked: null, due: null });
  // The first one is the site everything here was set up for.
  expect(tx('space', 'update', MAIN, { kind: 'notes' })).toBe('main');
  expect(tx('space', 'update', MAIN, { sort: 'hand' })).toBe('done');
  expect(tx('space', 'update', MAIN, { kind: 'shop' })).toBe('kind');
});

test('into a site that is put in order by hand, a note goes with all that lies under it', () => {
  const { store, tx, where } = shelf();
  tx('space', 'create', 'space-docs', { kind: 'site', sort: 'hand' });
  expect(store.get('space', 'space-docs')).toMatchObject({ sort: 'hand', steps: true });
  store.set('post', 'restore', { slug: 'x', shared: { key: 'k', at: '', remarks: true } });
  store.set('post', 'backup', { slug: 'x' });
  expect(tx('post', 'update', 'backup', { space: 'space-docs' })).toBe('done');
  expect(['backup', 'restore'].map(where)).toEqual(['space-docs/', 'space-docs/backup']);
  expect(['backup', 'restore'].map((id) => store.get('post', id)!.slug)).toEqual(['x', 'x-2']);
  expect(store.get('post', 'restore')!.shared).not.toBeNull();
  // A space from before there was a choice goes by what it is for.
  store.db.query("UPDATE records SET fields = json_remove(fields, '$.sort', '$.steps') WHERE model = 'space'").run();
  expect(tx('post', 'update', 'domain', { under: '' })).toBe('done');
  expect(tx('post', 'update', 'domain', { under: 'server' })).toBe('done');
  expect(tx('post', 'update', 'restore', { under: '' })).toBe('done');
  expect(tx('post', 'update', 'restore', { under: 'backup' })).toBe('under');
});

test('to be put elsewhere among the others is no work on it', async () => {
  const { store, tx } = shelf();
  const at = store.get('post', 'domain')!.updatedAt;
  await Bun.sleep(3);
  expect(tx('post', 'update', 'domain', { under: '', order: 1 })).toBe('done');
  expect(store.get('post', 'domain')).toMatchObject({ under: '', order: 1, updatedAt: at });
  expect(tx('post', 'update', 'domain', { order: 2, title: 'names' })).toBe('done');
  expect(store.get('post', 'domain')!.updatedAt).not.toBe(at);
});

test('a note is deleted with what lies under it', () => {
  const { store, tx } = shelf();
  const seen: string[] = [];
  store.onActions((actions) => seen.push(...actions.map(({ op, record }) => `${op} ${record}`)));
  expect(tx('post', 'delete', 'backup')).toBe('done');
  expect(seen).toEqual(['delete restore', 'delete backup']);
  expect(store.list('post').map(({ id }) => id).sort()).toEqual(['domain', 'server']);
});

test('an address is taken within a site only', () => {
  const { store, tx } = shelf();
  tx('space', 'create', 'space-site', { kind: 'site' });
  tx('post', 'create', 'first-post', { slug: 'about' });
  expect(tx('post', 'create', 'second-post', { slug: 'about', space: 'space-site' })).toBe('done');
  expect(store.get('post', 'second-post')!.slug).toBe('about');
  tx('post', 'create', 'third-post', { slug: 'about' });
  expect(store.get('post', 'third-post')!.slug).toBe('about-2');
  expect(tx('post', 'update', 'third-post', { slug: 'about' })).toBe('done');
  expect(store.get('post', 'third-post')!.slug).toBe('about-2');
  // The same when it is moved to where it is taken.
  expect(tx('post', 'update', 'second-post', { space: MAIN })).toBe('done');
  expect(store.get('post', 'second-post')!.slug).toBe('about-3');
});

test('each site has addresses of its own', () => {
  const home = { post: 'https://a.example/{slug}', translation: 'https://a.example/{lang}/{slug}' };
  const { store, tx } = shelf();
  tx('space', 'create', 'space-site', { kind: 'site' });
  const url = (space: string, lang = 'zh') => addressOf({ slug: '砚', lang: 'zh', space }, lang, store.get('space', space), home, 'http://here');
  expect(url(MAIN)).toBe(`https://a.example/${encodeURIComponent('砚')}`);
  expect(url(MAIN, 'en')).toBe(`https://a.example/en/${encodeURIComponent('砚')}`);
  expect(url('space-site', 'en')).toBe(`http://here/read/~space-site/${encodeURIComponent('砚')}/en`);
  tx('space', 'update', 'space-site', { address: 'https://b.example/{slug}' });
  expect(url('space-site')).toBe(`https://b.example/${encodeURIComponent('砚')}`);
});
