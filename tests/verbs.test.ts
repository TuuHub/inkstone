// The few verbs agents have over MCP, and that everything there is to do can be
// done with them.

import { afterAll, beforeAll, expect, test } from 'bun:test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';

import type { Offer } from '#core/server/agents.ts';
import type { App } from '#core/server/app.ts';
import { verbs, type Verb } from '#core/server/verbs.ts';
import { changeScene } from '#core/shared/board/change.ts';
import { drawScene } from '#core/shared/board/draw.ts';
import { LIMITS } from '#core/shared/board/scene.ts';
import { guideFor } from '#core/shared/blocks/guide.ts';
import { widgetGuide } from '#core/shared/text/widget-guide.ts';
import { Place } from './fakes.ts';

type Any = Record<string, any>;
const at = new Place();
const SPEECH_KEY = 'x'.repeat(20);
beforeAll(async () => {
  at.env = { UNSPLASH_ACCESS_KEY: 'x' };
  writeFileSync(join(at.folder, 'index.html'), '<title></title>');
  await at.start();
  await app('PATCH', 'settings', { music: true, credits: true });
  await app('PUT', 'speech/key/gemini', { key: SPEECH_KEY });
});
afterAll(() => at.stop());

const app = async (method: string, path: string, body?: unknown) => {
  const answer = await fetch(`${at.origin}/api/${path}`, { method, headers: { origin: at.origin, cookie: at.cookie }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return await answer.json() as Any;
};
async function agentWith(name: string, leave: object) {
  const { key, agent } = await app('POST', 'agents', { name, may: 'write' });
  await app('PATCH', `agents/${agent.id}`, leave);
  const mcp = async (method: string, params: object = {}) => await (await fetch(`${at.origin}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) })).json() as Any;
  const { agents, auth } = at.up!.app as App;
  return {
    id: agent.id as string, mcp,
    offers: (): Offer[] => agents.offers(auth.agent(agent.id)!),
    verbs: async () => (await mcp('tools/list')).result.tools as { name: string; description: string; inputSchema: { properties: Record<string, Any> }; annotations: Any }[],
    /** What came of it, or in `no` why nothing did. */
    async use(name: string, input: object = {}): Promise<Any> {
      const { result, error } = await mcp('tools/call', { name, arguments: input }) as { result: Any; error?: Any };
      const said = error?.message ?? result.content[0].text;
      return error || result.isError ? { no: said } : JSON.parse(said);
    },
  };
}
const steps = (of: Verb[], name: string, input: object) => of.find((verb) => verb.name === name)!.steps(input as Any).map((step) => [step.name, step.input] as const);

/** One way to ask for each operation, with everything it takes. */
const WAYS: Record<string, [verb: string, input: Any][]> = {
  list_posts: [['find', { words: 'rain', space: 's', under: 'u', status: 'draft', stage: 'x', changed_since: '2026-01-01', limit: 3 }], ['find', { kept_as: 'template' }]],
  list_comments: [['find', { in: 'comments', post: 'p', for_me: true, closed: true }]],
  list_versions: [['find', { in: 'versions', post: 'p', lang: 'en' }]],
  list_spaces: [['find', { in: 'spaces', words: 'notes' }], ['read', { setup: 'space' }]],
  list_tags: [['find', { in: 'tags' }]],
  list_trash: [['find', { in: 'trash', words: 'rain' }]],
  list_blocks: [['find', { in: 'blocks' }], ['read', { setup: 'block', name: 'book' }]],
  find_work: [['find', { in: 'works', words: '10.1000/182' }]],
  find_photos: [['find', { in: 'photos', words: 'rain' }]],
  find_songs: [['find', { in: 'songs', words: 'rain' }]],
  find_models: [['find', { in: 'models', words: 'claude' }]],
  read_post: [['read', { post: 'p', lang: 'en' }]],
  preview_post: [['read', { post: 'p', lang: 'en', as: 'preview' }]],
  export_post: [['read', { post: 'p', lang: 'en', as: 'file' }], ['read', { post: 'p', lang: 'en', as: 'word' }]],
  export_all: [['read', { as: 'file' }]],
  read_version: [['read', { post: 'p', version: 3 }]],
  read_widget: [['read', { widget: '/widget/x' }]],
  read_speech: [['read', { post: 'p', lang: 'en', as: 'speech' }], ['read', { setup: 'speech' }]],
  get_settings: [['read', { setup: 'settings' }]],
  how_to_make_a_block: [['read', { guide: 'block' }]],
  how_to_make_a_widget: [['read', { guide: 'widget' }]],
  create_post: [['write', { title: 'T', markdown: 'M', lang: 'en', space: 's' }], ['write', { title: 'T', from: 'f', kept_as: 'snippet' }]],
  edit_post: [['write', { post: 'p', lang: 'en', edits: [], markdown: 'M', version: 'v', why: 'w' }]],
  set_post: [['write', { post: 'p', lang: 'en', title: 'T', archived: true, why: 'w' }]],
  suggest_edits: [['comment', { post: 'p', lang: 'en', notes: [{ on: 'a', instead: 'b', text: 'c' }] }]],
  add_comment: [['comment', { post: 'p', lang: 'en', notes: [{ on: 'a', text: 'c' }] }], ['comment', { to: 'c', text: 'Yes.' }]],
  resolve_comment: [['comment', { to: 'c', done: true, text: 'Done.' }]],
  answer_suggestion: [['comment', { to: 'c', take: false }]],
  wait_for_comments: [['wait', { seconds: 1 }]],
  publish_post: [['publish', { post: 'p', at: '2027-01-01', note: 'n', already_out: true }]],
  retry_release: [['publish', { post: 'p', again: true }]],
  unpublish_post: [['publish', { post: 'p', off: true }]],
  share_note: [['publish', { post: 'p', link: true, comments: false, below: true, code: true, new_link: true }], ['publish', { space: 's', link: true }]],
  undo_changes: [['undo', { post: 'p', by: 'me', why: 'w' }], ['undo', { why: 'w' }]],
  restore_version: [['undo', { post: 'p', to: 3 }]],
  name_version: [['undo', { post: 'p', name: 'n', lang: 'en' }], ['undo', { to: 3, name: 'n' }]],
  restore_post: [['undo', { deleted: 'p' }]],
  delete: [['delete', { post: 'p', with_notes_under: true }]],
  add_file: [['attach', { file: 'https://a.example/b.png', shows: 's', name: 'n', type: 'image/png' }], ['attach', { data: 'AA==', type: 'image/png' }], ['attach', { svg: '<svg/>', shows: 's' }]],
  make_link_card: [['attach', { link: 'https://a.example' }]],
  make_widget: [['attach', { code: '<p>', title: 't' }]],
  crop_picture: [['attach', { picture: '/media/a.png', shows: 's', part: { shape: '1:1' } }]],
  read_board: [['read', { board: '/media/a.svg' }]],
  change_board: [['attach', { board: '/media/a.svg', shows: 's', change: { remove: ['a'], add: [], set: [] } }]],
  save_space: [['set_up', { what: 'space', name: 's', set: { icon: 'x' } }]],
  save_tag: [['set_up', { what: 'tag', name: 't', set: { slug: 'x' } }]],
  save_block: [['set_up', { what: 'block', set: { file: 'x', was: 'y' } }]],
  redraw_blocks: [['set_up', { what: 'block', name: 'book', set: { redraw: true } }]],
  connect_site: [['set_up', { what: 'site', name: 's', set: { front: true } }]],
  connect_storage: [['set_up', { what: 'storage', set: { here: true } }]],
  set_backups: [['set_up', { what: 'backups', set: { now: true } }]],
  set_settings: [['set_up', { what: 'settings', set: { name: 'N' } }]],
  set_preferences: [['set_up', { what: 'preferences', set: { opens: 'last' } }]],
  set_speech: [['set_up', { what: 'speech', set: { voice: 'v' } }]],
  edit_speech: [['speak', { post: 'p', lang: 'en', voice: 'v', style: 's', parts: [] }]],
  make_speech: [['speak', { post: 'p', lang: 'en', make: true, only: [1], again: true, out: true }]],
  // What issues and release of read_post say.
  check_post: [],
  release_status: [],
};
/** What cannot be said with a verb, and why it need not be. */
const LEFT: Record<string, string[]> = {
  // A whole text to compare with is for scripts. An agent says the words it would change.
  suggest_edits: ['markdown', 'version'],
};

test('everything there is to do can be done with a verb, and nothing else is asked for', async () => {
  const wren = await agentWith('Wren', { may: 'publish' });
  const offers = wren.offers();
  const all = verbs(offers);
  // Copies of the database are only there where a server keeps some.
  expect(offers.map(({ name }) => name).filter((name) => !WAYS[name])).toEqual([]);
  for (const { name, schema } of offers) {
    expect([name, all.some(({ leads }) => leads.includes(name))]).toEqual([name, true]);
    const said = new Set<string>();
    for (const [verb, input] of WAYS[name]!) {
      const [asked, given] = steps(all, verb, input)[0]!;
      expect([verb, input, asked]).toEqual([verb, input, name]);
      for (const one of Object.keys(given)) { expect([name, one in schema.properties]).toEqual([name, true]); said.add(one); }
      // What the verb is told, it says it takes.
      const takes = Object.keys(all.find((one) => one.name === verb)!.schema.properties);
      expect(Object.keys(input).filter((one) => !takes.includes(one))).toEqual([]);
    }
    if (!WAYS[name]!.length) continue;
    // Each thing an operation takes is said to be taken: by a name of the verb's own, or under set, part or can_set.
    const words = JSON.stringify(all.filter(({ leads }) => leads.includes(name)).map(({ description, schema }) => [description, schema]));
    const missing = Object.keys(schema.properties).filter((one) => !said.has(one) && !new RegExp(`\\b${one}\\b`, 'u').test(words));
    expect([name, missing]).toEqual([name, LEFT[name] ?? []]);
  }
});

test('they are few, short, and speak of nothing an agent cannot see', async () => {
  const wren = await agentWith('Words', { may: 'publish' });
  const operations = wren.offers().map(({ name }) => name).filter((name) => name.includes('_'));
  const named = new RegExp(`\\b(?:${operations.join('|')})\\b`, 'u');
  const tools = await wren.verbs();
  expect(tools.map(({ name }) => name)).toEqual(['find', 'read', 'write', 'comment', 'publish', 'undo', 'delete', 'attach', 'set_up', 'speak', 'wait']);
  expect(JSON.stringify(tools).length).toBeLessThan(20_000);
  expect(JSON.stringify(tools).match(named)).toBeNull();
  const { result: { instructions } } = await wren.mcp('initialize', { protocolVersion: '2025-11-25' });
  expect((instructions as string).match(named)).toBeNull();
  // A small model does not find them by itself, and asks no one.
  expect(instructions).toContain('A space can have conventions');
  expect(JSON.stringify(tools.find(({ name }) => name === 'set_up'))).toContain('A block is a module');
  for (const guide of [guideFor, widgetGuide]) expect(guide('https://a.example').match(named)).toBeNull();
});

test('one that may do less has fewer, and is told where the owner is asked', async () => {
  const names = async (name: string, leave: object) => (await (await agentWith(name, leave)).verbs()).map((tool) => tool.name);
  expect(await names('Reads', { may: 'read' })).toEqual(['find', 'read']);
  expect(await names('Suggests', { may: 'suggest' })).toEqual(['find', 'read', 'comment', 'wait']);
  const writes = await (await agentWith('Writes', { may: 'write', asks: ['publish'] })).verbs();
  expect(writes.map(({ name }) => name)).toEqual(['find', 'read', 'write', 'comment', 'publish', 'undo', 'attach', 'set_up', 'speak', 'wait']);
  const of = (name: string) => writes.find((tool) => tool.name === name)!;
  // Tags are part of writing. Nothing else there is to set up is even named.
  expect(of('set_up').inputSchema.properties.what!.enum).toEqual(['tag']);
  expect(of('set_up').description).not.toContain('storage');
  expect(of('publish').description).toContain('Without the permission this asks them');
  expect(of('comment').inputSchema.properties.take!.description).toContain('The owner is asked first');
  expect(of('write').description).not.toContain('The owner is asked first');
  for (const { name, annotations } of await (await agentWith('Hints', { may: 'publish' })).verbs()) {
    expect([name, annotations.readOnlyHint, annotations.destructiveHint]).toEqual([name, ['find', 'read'].includes(name), name === 'delete']);
  }
});

test('a post goes by its title, where only one is called that', async () => {
  const wren = await agentWith('Titles', { may: 'write' });
  const { id } = await wren.use('write', { title: '《雨天》 笔记', slug: 'wet', markdown: 'Drops.' });
  for (const name of [id, 'wet', '《雨天》 笔记', '雨天 笔记']) expect([name, (await wren.use('read', { post: name })).id]).toEqual([name, id]);
  expect((await wren.use('read', { post: '雨天' })).no).toContain(`Close to it: "《雨天》 笔记" (${id})`);
  expect((await wren.use('read', { post: 'Nowhere' })).no).toBe('There is no post "Nowhere". find shows them.');
  const [one, two] = [await wren.use('write', { title: 'Twice' }), await wren.use('write', { title: 'twice' })];
  const { no } = await wren.use('write', { post: 'Twice', excerpt: 'Which?' });
  for (const { id: each } of [one, two]) expect(no).toContain(each);
  // One that was put away does not stand in the way.
  await wren.use('write', { post: two.id, archived: true });
  expect((await wren.use('read', { post: 'Twice' })).id).toBe(one.id);
  // What an agent may not see is not told by its title either.
  const { spaces: [{ space }] } = await wren.use('find', { in: 'spaces' });
  const { space: far } = await (await agentWith('Makes', { may: 'publish' })).use('set_up', { what: 'space', set: { name: 'Far', kind: 'notes' } });
  const only = await agentWith('Narrow', { may: 'write', spaces: [far] });
  expect(space).not.toBe(far);
  expect((await only.use('read', { post: 'Twice' })).no).toBe('There is no post "Twice". find shows them.');
});

test('a text and its fields are written in one go, and it says how far it came', async () => {
  const wren = await agentWith('Goes', { may: 'publish' });
  await wren.use('write', { title: 'Ferry', slug: 'ferry', markdown: 'It leaves at nine.' });
  const both = await wren.use('write', { post: 'ferry', edits: [{ find: 'nine', replace: 'ten' }], excerpt: 'When it leaves.' });
  expect(both.no).toBeUndefined();
  expect(await wren.use('read', { post: 'ferry' })).toMatchObject({ markdown: 'It leaves at ten.', excerpt: 'When it leaves.' });
  const { no } = await wren.use('write', { post: 'ferry', edits: [{ find: 'ten', replace: 'eleven' }], stage: 'nowhere' });
  expect(no).toStartWith('The text was changed, but not the fields: ');
  expect((await wren.use('read', { post: 'ferry' })).markdown).toBe('It leaves at eleven.');
  // The other way round nothing has happened yet.
  expect((await wren.use('write', { post: 'ferry', edits: [{ find: 'noon', replace: 'x' }], excerpt: 'Not this.' })).no).toStartWith('Edit 1: its find text occurs 0 times');
  expect((await wren.use('read', { post: 'ferry' })).excerpt).toBe('When it leaves.');
  expect((await wren.use('write', { post: 'Tram', markdown: 'x' })).no).toEndWith('To write a new one, leave post out and give a title.');
  // A translation is written with the version of what was translated.
  await wren.use('set_up', { what: 'settings', set: { languages: ['en', 'fr'] } });
  const { version } = await wren.use('read', { post: 'ferry' });
  expect((await wren.use('write', { post: 'ferry', lang: 'fr', title: 'Le bac', markdown: 'Il part.', version })).no).toBeUndefined();
  expect((await wren.use('write', { post: 'ferry', lang: 'fr', markdown: 'Il part.', version: 'other' })).no).toContain('There is no version "other"');
  for (const [input, said] of [
    [{ post: 'ferry' }, 'Say what to change'], [{ markdown: 'x' }, 'A new one needs a title'], [{ title: 'x', edits: [] }, 'Say which post'], [{ post: 'ferry', colour: 'red' }, '"colour" is not something write takes. It takes: post, '],
  ] as const) expect((await wren.use('write', input)).no).toStartWith(said);
});

test('a drawing is handed over as it is written, and comes back as a picture', async () => {
  const wren = await agentWith('Draws', { may: 'write' });
  const svg = '<svg viewBox="0 0 90 40"><rect x="5" y="5" width="80" height="30"/><text x="45" y="24">雨 &amp; 檐沟</text></svg>';
  const { address, markdown, no } = await wren.use('attach', { svg, shows: 'Rain' });
  expect(no).toBeUndefined();
  expect(address).toMatch(/\/media\/[a-f0-9]{32}\.svg$/u);
  expect(markdown).toBe(`![Rain](${address})`);
  const served = await fetch(address);
  expect(served.headers.get('content-type')).toBe('image/svg+xml');
  expect(served.headers.get('content-security-policy')).toContain('sandbox');
  expect(await served.text()).toBe(svg.replace('<svg', '<svg xmlns="http://www.w3.org/2000/svg"'));
  expect((await wren.use('attach', { svg: 'graph TD; A-->B' })).no).toStartWith('That is no SVG: ');
  expect((await wren.use('attach', { svg, data: 'AA==' })).no).toBe('Give one of file, data, svg, link, code, picture or board.');
  expect((await wren.use('add_file', { svg, url: address })).no).toBe('Give one of url, data or svg.');
});

test('a diagram that was edited as a board is read and changed piece by piece', async () => {
  const wren = await agentWith('Boards', { may: 'write' });
  const { scene } = changeScene({ elements: [], files: {}, appState: {} }, { add: [
    { type: 'rectangle', id: 'a', text: 'Draft', x: 0, y: 0 }, { type: 'rectangle', id: 'b', text: 'Review', x: 320, y: 0 }, { type: 'arrow', id: 'ab', from: 'a', to: 'b' },
  ] });
  const { address } = await wren.use('attach', { svg: await drawScene(scene) });
  const { elements, can_change: can } = await wren.use('read', { board: address });
  expect(elements).toMatchObject([{ id: 'a', text: 'Draft', x: 0 }, { id: 'b', text: 'Review', x: 320 }, { id: 'ab', type: 'arrow', from: 'a', to: 'b' }]);
  expect(Object.keys(can)).toEqual(['remove', 'add', 'set']);
  // The address as a text may have it, without what comes before the path.
  expect((await wren.use('read', { board: new URL(address).pathname })).elements).toEqual(elements);

  const done = await wren.use('attach', { board: address, shows: 'Steps', change: {
    set: [{ id: 'b', x: 320, y: 200, text: 'Ship 发布' }],
    add: [{ type: 'ellipse', id: 'c', text: 'Done', x: 640, y: 0 }, { type: 'arrow', id: 'bc', from: 'b', to: 'c' }],
  } });
  expect(done.no).toBeUndefined();
  expect(done.address).toMatch(/\/media\/[a-f0-9]{32}\.svg$/u);
  expect(done.address).not.toBe(address);
  expect(done.markdown).toBe(`![Steps](${done.address})`);
  expect(done.added).toEqual(['c', 'bc']);
  expect(done.note).toContain('in place of the old one');
  const after = (await wren.use('read', { board: done.address })).elements;
  expect(after).toMatchObject([{ id: 'a', ...elements[0] }, { id: 'b', text: 'Ship 发布', x: 320, y: 200 }, { id: 'ab', from: 'a', to: 'b' }, { id: 'c', text: 'Done', x: 640 }, { id: 'bc', from: 'b', to: 'c' }]);
  // The one before stays as it was, for the history of a text that has it.
  expect((await wren.use('read', { board: address })).elements).toEqual(elements);
  const served = await fetch(done.address);
  expect(served.headers.get('content-security-policy')).toContain('font-src data:; img-src data:;');
  // It goes into the text in place of the old one, and undo brings the old one back.
  await (await agentWith('Puts in', { may: 'write' })).use('write', { title: 'Plan', markdown: `![Steps](${address})` });
  expect((await wren.use('write', { post: 'Plan', edits: [{ find: address, replace: done.address }] })).no).toBeUndefined();
  await wren.use('undo', { post: 'Plan' });
  expect((await wren.use('read', { post: 'Plan' })).markdown).toBe(`![Steps](${address})`);

  // What cannot be done is said so that the next try can be another.
  for (const [change, said] of [
    [{ set: [{ id: 'zz', x: 1 }] }, 'No element with id zz'], [{ set: [{ id: 'a', colour: 'red' }] }, 'set knows nothing called "colour"'],
    [{ set: [{ x: 1 }] }, 'needs the id'], [{ add: [{ type: 'rectangle', x: '10' }] }, 'x is out of range. It is a number'], [{ remove: 'a' }, 'remove is a list of ids'],
    [{}, 'Say what to change'], [{ move: [] }, '"move" is not something'],
  ] as const) expect((await wren.use('attach', { board: done.address, change })).no).toContain(said);
  const source = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><rect width="8" height="8"/></svg>';
  const drawn = (await wren.use('attach', { svg: source })).address;
  const flat = await wren.use('read', { board: drawn });
  // As it was sent, to go on from.
  expect(flat).toEqual({ note: expect.stringContaining('attach a new svg'), svg: source });
  expect((await wren.use('attach', { board: drawn, change: { remove: ['a'] } })).no).toBe(flat.note);
  const dot = (await wren.use('attach', { data: 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', type: 'image/png' })).address;
  for (const [board, said] of [[dot, 'only an SVG'], ['https://a.example/media/0123456789abcdef0123456789abcdef.svg', 'Only pictures kept here'], [`${at.origin}/media/0123456789abcdef0123456789abcdef.svg`, 'no picture at that address']] as const) {
    expect((await wren.use('read', { board })).no).toContain(said);
  }
  // Told by its size, before all of it is read.
  const huge = (await wren.use('attach', { svg: `<svg><!--${' '.repeat(LIMITS.svg)}--></svg>` })).address;
  expect((await wren.use('read', { board: huge })).no).toContain('too large');
  // One who may only look sees what is there, and is not told how to change it.
  const peek = await agentWith('Peeks at boards', { may: 'read' });
  expect(Object.keys(await peek.use('read', { board: address }))).toEqual(['elements']);
  expect((await peek.use('change_board', { board: address, remove: ['a'] })).no).toBeDefined();
});

test('an earlier text is only brought back where it belongs', async () => {
  const wren = await agentWith('Back', { may: 'write' });
  for (const name of ['Harbour', 'Orchard']) await wren.use('write', { title: name, markdown: `The ${name.toLowerCase()}.` });
  // The first text of one is kept when an agent writes all of it anew.
  const { version } = await wren.use('read', { post: 'Harbour' });
  await wren.use('write', { post: 'Harbour', markdown: 'Something else.', version });
  await wren.use('undo', { post: 'Harbour' });
  const { versions } = await wren.use('find', { in: 'versions', words: 'Harbour' });
  expect(versions.length).toBeGreaterThan(0);
  const [{ version: one }] = versions;
  for (const [verb, input] of [['undo', { post: 'Orchard', to: one }], ['read', { post: 'Orchard', version: one }]] as const) expect((await wren.use(verb, input)).no).toMatch(new RegExp(`^Version ${one} is of "Harbour"\\. .* those of "Orchard"(?:: \\d|, of which there are none)`, 'u'));
  expect((await wren.use('read', { post: 'Orchard' })).markdown).toBe('The orchard.');
  expect((await wren.use('undo', { post: 'Harbour', to: one })).no).toBeUndefined();
});

test('a review is one call, whatever is in it', async () => {
  const wren = await agentWith('Margin', { may: 'suggest' });
  await (await agentWith('Pen', { may: 'write' })).use('write', { title: 'Lantern', markdown: 'The lantern are lit. It burns til dawn.' });
  const done = await wren.use('comment', { post: 'Lantern', notes: [{ on: 'are lit', instead: 'is lit' }, { on: 'til', instead: 'until', text: 'Spelling.' }, { text: 'I would end on the light.' }] });
  expect(done).toHaveLength(2);
  const { threads } = await wren.use('find', { in: 'comments', post: 'Lantern' });
  expect(threads).toHaveLength(3);
  expect((await wren.use('read', { post: 'Lantern' })).markdown).toBe('The lantern are lit. It burns til dawn.');
  const own = threads.find((entry: Any) => JSON.stringify(entry).includes('end on the light'));
  expect((await wren.use('comment', { to: own.comment ?? own.id, text: 'Or not.', done: true })).no).toBeUndefined();
  expect((await wren.use('find', { in: 'comments', post: 'Lantern' })).threads).toHaveLength(2);
  expect((await wren.use('comment', { post: 'Lantern', notes: [{ instead: 'x' }] })).no).toContain('needs on');
  expect((await wren.use('comment', { post: 'Lantern', notes: [{ on: 'It burns til dawn', instead: 'It burns' }, { on: 'nowhere', text: 'What is this?' }] })).no).toStartWith('The suggestions are there, but not the rest: ');
});

test('what is set up is looked at and changed the same way everywhere', async () => {
  const wren = await agentWith('Keys', { may: 'publish' });
  const [setup] = (await wren.verbs()).filter(({ name }) => name === 'set_up');
  for (const what of setup!.inputSchema.properties.what!.enum as string[]) {
    const { no, can_set: can } = await wren.use('read', { setup: what });
    expect([what, no, Object.keys(can ?? {}).length > 0]).toEqual([what, undefined, true]);
    // Each name there is said in the description too, so that a plain one can be set at once.
    for (const name of Object.keys(can)) expect([what, setup!.description.includes(name)]).toEqual([what, true]);
  }
  expect((await wren.use('set_up', { what: 'settings', set: { name: 'Lighthouse' } })).no).toBeUndefined();
  expect((await wren.use('read', { setup: 'settings' })).name).toBe('Lighthouse');
  expect((await wren.use('set_up', { what: 'settings', set: { colour: 'red' } })).no).toStartWith('"colour" is not something set_up for settings takes. It takes: name, ');
  expect((await wren.use('set_up', { what: 'weather', set: {} })).no).toContain('There are: settings, ');
  await wren.use('set_up', { what: 'tag', set: { name: 'Sea' } });
  await wren.use('set_up', { what: 'tag', set: { name: 'Land' } });
  await wren.use('set_up', { what: 'tag', name: 'Sea', set: { slug: 'the-sea' } });
  expect(await wren.use('read', { setup: 'tag', name: 'sea' })).toMatchObject({ name: 'Sea', slug: 'the-sea' });
  expect((await wren.use('find', { in: 'tags', words: 'lan' })).tags.map(({ name }: Any) => name)).toEqual(['Land']);
  expect((await wren.use('read', { setup: 'tag', name: 'Sky' })).no).toContain('There are: ');
  // One that may not change them reads them, and is not told how.
  expect((await (await agentWith('Peeks', { may: 'read' })).use('read', { setup: 'settings' })).can_set).toBeUndefined();
});

test('whoever learned the operations goes on with them, as far as they may', async () => {
  const wren = await agentWith('Old', { may: 'write' });
  const { id } = await wren.use('create_post', { title: 'From before', markdown: 'One.' });
  expect(await wren.use('read_post', { post: id })).toMatchObject({ markdown: 'One.' });
  expect((await wren.use('set_settings', { name: 'No' })).no).toBe('No tool "set_settings"');
  expect((await wren.use('nothing')).no).toBe('No tool "nothing"');
  // And a verb does not go further than the operation behind it.
  expect((await wren.use('publish', { post: id })).no).toBeUndefined();
  expect((await wren.use('set_up', { what: 'settings', set: { name: 'No' } })).no).toBeDefined();
  expect((await wren.use('delete', { post: id })).no).toBeDefined();
});

test('a text goes by the language it is written in, and says so where it was called another', async () => {
  const lark = await agentWith('Lark', { may: 'write' });
  const { languages } = at.store.settings;
  at.store.set('settings', 'settings', { languages: ['zh', 'en'] });
  const [english, chinese] = ['The gutter filled up again, and nobody on the street had noticed it.', '檐沟又满了，整条街都没有人发现，只有猫绕着走。'];
  const write = async (args: object) => await lark.use('write', { title: '…', ...args }) as { id: string; lang: string; issues: { message: string; lang: string; field?: string }[] };
  const like = ({ issues }: { issues: { message: string }[] }) => issues.filter(({ message }) => message.includes('Reads like'));
  // Left out, it is the one that can be read in the letters, or else the first.
  expect([await write({ markdown: english }), await write({ markdown: chinese }), await write({ markdown: 'Rain.' })].map((post) => [post.lang, like(post)])).toEqual([['en', []], ['zh', []], ['zh', []]]);
  const wrong = await write({ markdown: english, lang: 'zh' });
  expect(like(wrong)).toMatchObject([{ message: 'Reads like English, not Chinese', lang: 'zh', field: 'lang' }]);
  // What was only copied over is no translation. What is written for machines does not count.
  const both = await write({ markdown: `${chinese}\n\n\`\`\`\n${english.repeat(4)}\n\`\`\`` });
  await lark.use('write', { post: both.id, lang: 'en', title: 'Gutters', markdown: chinese });
  expect(like(await lark.use('read', { post: both.id }) as { issues: { message: string }[] })).toMatchObject([{ message: 'English: Reads like Chinese', lang: 'en' }]);
  // Where the original is the wrong one of two, its text is the place to go to.
  await lark.use('write', { post: wrong.id, lang: 'en', title: 'Gutters', markdown: english });
  const [one] = like(await lark.use('read', { post: wrong.id }) as { issues: { message: string }[] });
  expect(one).toMatchObject({ message: 'Reads like English, not Chinese', lang: 'zh' });
  expect(one).not.toHaveProperty('field');
  // With one language there is nothing else it could be called.
  at.store.set('settings', 'settings', { languages: ['zh'] });
  expect(like(await write({ markdown: english }))).toEqual([]);
  at.store.set('settings', 'settings', { languages });
});
