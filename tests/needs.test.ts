// What waits, and how far along a draft is.

import { describe, expect, test } from 'bun:test';

import { byNeed, countOf, gather, wholes, type Among } from '#core/shared/needs.ts';
import { dayOf, hasNews, isBack, isDeferred, NEW, NEW_POST, outward, readFields, type Post, type Remark } from '#core/shared/model.ts';

const post = (id: string, set: Partial<Post> = {}) => ({ ...NEW.post, id, createdAt: '2026-05-01T00:00:00Z', updatedAt: '2026-05-01T00:00:00Z', ...set }) as Post;
const remark = (id: string, of: string, by: string, minute: number, set: Partial<Remark> = {}) =>
  ({ ...NEW.remark, id, post: of, body: of, by, text: id, createdAt: `2026-05-01T00:${String(minute).padStart(2, '0')}:00Z`, ...set }) as Remark;
const among = (posts: Post[], remarks: Remark[] = [], more: Partial<Among> = {}) =>
  gather({ posts, remarks, notes: new Set(['notes']), today: '2026-05-10', isMe: (by) => by === 'owner', nameOf: (by) => by, may: () => true, ...more });

describe('putting a draft off', () => {
  const today = '2026-05-10';
  test('it is out of the way until its day, and back on it', () => {
    expect(isDeferred(post('a', { deferred: '2026-05-11' }), today)).toBe(true);
    expect(isDeferred(post('a', { deferred: '2026-05-10' }), today)).toBe(false);
    expect(isBack(post('a', { deferred: '2026-05-10' }), today)).toBe(true);
    expect(isBack(post('a'), today)).toBe(false);
  });
  test('some day never comes by itself', () => {
    expect(isDeferred(post('a', { deferred: 'someday' }), '9999-12-31')).toBe(true);
    expect(isBack(post('a', { deferred: 'someday' }), '9999-12-31')).toBe(false);
  });
  test('what is out, or put away, is neither', () => {
    const away = post('a', { deferred: '2026-05-01', archivedAt: '2026-05-02T00:00:00Z' });
    expect([isDeferred(away, today), isBack(away, today)]).toEqual([false, false]);
  });
  test('a day is the one on the wall', () => expect(dayOf(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05'));
  test('only a day or someday will do', () => {
    for (const deferred of ['', 'someday', '2026-05-10']) expect(readFields('post', { deferred })).toEqual({ fields: { deferred } });
    for (const deferred of ['soon', '2026-13-40', '2026-05-10T00:00', null]) expect(readFields('post', { deferred })).toEqual({ bad: 'deferred' });
    expect(readFields('post', { stage: 'done' })).toEqual({ bad: 'stage' });
  });
  test('readers never hear of it', () => {
    expect(Object.keys(outward(post('a')))).not.toContain('stage');
    const live = { release: 'r', at: '', url: null, fields: outward(post('a')), bodies: {} };
    expect(hasNews(post('a', { live, stage: 'ready', deferred: 'someday' }), {})).toBe(false);
    expect(NEW_POST).toMatchObject({ stage: 'writing', deferred: '' });
  });
});

describe('what waits', () => {
  test('several things on one post, the most pressing first', () => {
    const unread = { by: ['Quill', 'Nib'], at: '2026-05-01T00:09:00Z', bodies: ['a'], fields: ['title'] };
    const needs = among(
      [post('a', { asked: { by: 'Quill', at: '2026-05-01T00:08:00Z', note: '' }, unread, deferred: '2026-05-09' })],
      [remark('late', 'a', 'Nib', 5), remark('early', 'a', 'Quill', 2), remark('done', 'a', 'Quill', 1, { closed: 'done' })],
    ).get('a')!;
    expect(needs.map(({ kind }) => kind)).toEqual(['publish', 'answer', 'changes', 'back']);
    expect(needs[1]).toMatchObject({ by: [{ name: 'Quill' }, { name: 'Nib' }], threads: [{ remark: 'early' }, { remark: 'late' }] });
    expect(needs[2]!.by.map(({ name }) => name)).toEqual(['Quill', 'Nib']);
    // An agent is no guest, and the day it was put off to begins at midnight.
    expect(needs[0]!.by).toEqual([{ by: 'Quill', name: 'Quill', guest: false }]);
    expect(needs[3]).toEqual({ kind: 'back', by: [], at: '2026-05-09T00:00' });
    // Two threads are two rows.
    expect(countOf(needs)).toBe(5);
  });
  test('what one did for one matter in several posts is one thing', () => {
    const did = (id: string, ...jobs: [string, string, number][]) => post(id, { unread: { by: [...new Set(jobs.map(([by]) => by))], at: '', bodies: [], fields: ['tags'], jobs: jobs.map(([by, why, minute]) => ({ by, why, at: `2026-05-01T00:0${minute}:00Z` })) } });
    const all = wholes([did('a', ['Quill', 'Tags', 1], ['Nib', '', 5]), did('b', ['Quill', 'Tags', 3], ['Quill', 'Titles', 4]), did('c', ['Nib', '', 2], ['Moss', '', 6]), did('d', ['Nib', '', 1], ['Moss', '', 7]), did('e', ['Fern', '', 8]), post('f')]);
    // Without a reason it takes a few of them. What is in one post only is said there.
    expect(all.map(({ by, why, at, posts }) => [by, why, at, posts.map(({ id }) => id)])).toEqual([
      ['Nib', '', '2026-05-01T00:05:00Z', ['a', 'c', 'd']], ['Quill', 'Tags', '2026-05-01T00:03:00Z', ['a', 'b']],
    ]);
    // As one that was noted before there were jobs has it.
    expect(wholes([post('f', { unread: { by: ['Quill'], at: '', bodies: [], fields: [] } })])).toEqual([]);
  });
  test('a thread waits only while the last word is somebody else\'s', () => {
    const thread = [remark('one', 'a', 'Quill', 1), remark('mine', 'a', 'owner', 2, { parent: 'one' })];
    expect(among([post('a')], thread).size).toBe(0);
    expect(among([post('a')], [...thread, remark('again', 'a', 'Quill', 3, { parent: 'one' })]).get('a')![0]).toMatchObject({ kind: 'answer', threads: [{ remark: 'one', text: 'again' }] });
  });
  test('a thread is for whoever it was put to, and otherwise for those who talk in it', () => {
    const [mei, lan] = ['p_00000000-0000-4000-8000-000000000001', 'p_00000000-0000-4000-8000-000000000002'];
    /** Whom it waits for, after each more that is said: who, and whom they ask. */
    const after = (...said: [by: string, asks?: string][]) => ['owner', mei, lan].filter((id) =>
      among([post('a')], said.map(([by, asks = null], index) => remark(String(index), 'a', by, index, { asks, parent: index ? '0' : null })), { isMe: (by) => by === id }).size);
    // For everybody, until one of them says something. Then it is between the two.
    expect(after([mei])).toEqual(['owner', lan]);
    expect(after([mei], ['owner'])).toEqual([mei]);
    expect(after([mei], ['owner'], [mei])).toEqual(['owner']);
    // Put to one of them, it waits for that one, also when somebody else says something meanwhile.
    expect(after(['owner', mei])).toEqual([mei]);
    expect(after(['owner', mei], [lan])).toEqual(['owner', mei]);
    expect(after(['owner', mei], [mei])).toEqual(['owner']);
    // What an agent is asked is its own to answer, and the answer is for whoever asked.
    expect(after([mei, 'Quill'])).toEqual([]);
    expect(after([mei, 'Quill'], ['Quill'])).toEqual([mei]);
    expect(after([mei, 'Quill'], ['Quill', 'owner'])).toEqual(['owner']);
    // What it says of its own accord, and what a guest says, is for everybody.
    for (const by of ['Quill', 'guest']) expect(after([by])).toEqual(['owner', mei, lan]);
    expect(after(['Quill'], ['Nib'])).toEqual(['owner', mei, lan]);
    for (const by of ['Quill', 'guest']) expect([after([by], [lan]), after([by], [lan], [by])]).toEqual([[], [lan]]);
  });
  test('what was asked before somebody answered is answered', () => {
    const [mei, lan] = ['p_00000000-0000-4000-8000-000000000001', 'p_00000000-0000-4000-8000-000000000002'];
    // Whoever asks nobody has no name to look for.
    const isMe = (by: string) => by.startsWith('owner');
    const thread = (...said: [by: string, asks: string | null][]) => said.map(([by, asks], index) => remark(String(index), 'a', by, index, { asks, parent: index ? '0' : null }));
    expect(among([post('a')], thread([mei, null]), { isMe }).size).toBe(1);
    expect(among([post('a')], thread([mei, 'owner'], ['owner', null], [lan, mei]), { isMe }).size).toBe(0);
    expect(among([post('a')], thread([mei, 'owner'], ['owner', null], [lan, 'owner']), { isMe }).size).toBe(1);
  });
  test('a thread is read in the order it was said in, however it comes', () => {
    const said = [remark('one', 'a', 'Quill', 1), remark('last', 'a', 'Quill', 3, { parent: 'one' }), remark('mine', 'a', 'owner', 2, { parent: 'one' })];
    expect(among([post('a')], said).get('a')![0]).toMatchObject({ threads: [{ text: 'last' }] });
  });
  test('a change that is talked about, or put to somebody, takes no more than an answer', () => {
    const edit = { content: [], inline: true };
    const needed = (...said: Remark[]) => { const asked: string[] = []; among([post('a')], said, { may: (need) => { asked.push(need); return true; } }); return asked; };
    expect(needed(remark('one', 'a', 'Quill', 1, { edit }))).toEqual(['write']);
    expect(needed(remark('one', 'a', 'Quill', 1, { edit }), remark('two', 'a', 'Quill', 2, { parent: 'one' }))).toEqual(['suggest']);
    expect(needed(remark('one', 'a', 'Quill', 1, { edit, asks: 'owner' }))).toEqual(['suggest']);
  });
  test('what somebody cannot see to is not for them', () => {
    const all = post('a', { asked: { by: 'Quill', at: '', note: '' }, unread: { by: ['Quill'], at: '', bodies: ['a'], fields: [], jobs: [] }, deferred: '2026-05-09', due: { at: '', by: 'owner', held: [], trouble: 'issues' } });
    const said = [remark('said', 'a', 'Quill', 1), remark('change', 'a', 'Quill', 2, { edit: { content: [], inline: true } })];
    const levels = ['read', 'suggest', 'write', 'publish'] as const;
    const kinds = (level: typeof levels[number]) => (among([all], said, { may: (need) => levels.indexOf(need) <= levels.indexOf(level) }).get('a') ?? []).map((need) => (need.kind === 'answer' ? need.threads.map(({ remark: id }) => id).join() : need.kind));
    expect(levels.map(kinds)).toEqual([[], ['said'], ['said,change', 'changes', 'back'], ['late', 'publish', 'said,change', 'changes', 'back']]);
  });
  test('two guests by one name are not taken for one agent', () => {
    const needs = among([post('a')], [remark('one', 'a', 'guest', 1, { guest: { id: 'g1', name: 'Quill' } }), remark('two', 'a', 'Quill', 2)]).get('a')!;
    expect(needs[0]!.by).toEqual([{ by: 'guest', name: 'Quill', guest: true }, { by: 'Quill', name: 'Quill', guest: false }]);
  });
  test('nothing waits on what was put away, and no note comes back', () => {
    expect(among([post('a', { archivedAt: '2026-05-02T00:00:00Z', asked: { by: 'Quill', at: '', note: '' } }), post('b', { space: 'notes', deferred: '2026-05-01' })]).size).toBe(0);
  });
  test('a list of them goes by what presses, then by what came last', () => {
    const unread = (at: string) => ({ by: ['Quill'], at, bodies: [], fields: ['title'] });
    const posts = [post('back', { deferred: '2026-05-01' }), post('old', { unread: unread('2026-05-01') }), post('new', { unread: unread('2026-05-02') }), post('asked', { asked: { by: 'Quill', at: '2026-04-01', note: '' } })];
    expect(posts.toSorted(byNeed(among(posts))).map(({ id }) => id)).toEqual(['asked', 'new', 'old', 'back']);
  });
  test('of two posts the one goes first that presses more, however old', () => {
    const of = {
      late: post('late', { due: { at: '2026-01-01', by: 'owner', held: [], trouble: 'issues' } }), publish: post('publish', { asked: { by: 'Quill', at: '2026-02-01', note: '' } }), answer: post('answer'),
      changes: post('changes', { unread: { by: ['Quill'], at: '2026-04-01', bodies: [], fields: ['title'] } }), back: post('back', { deferred: '2026-05-01' }),
    };
    const posts = Object.values(of);
    expect(posts.toReversed().sort(byNeed(among(posts, [remark('said', 'answer', 'Quill', 1)]))).map(({ id }) => id)).toEqual(Object.keys(of));
  });
});
