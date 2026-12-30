// An agent writes in a text that the owner writes in too, on the code itself and a
// database of its own: the agent reads, the owner adds a paragraph, the agent
// gives the whole text back with one of its own, or changes one spot, going by
// what it read last. Every paragraph of either of them is still there.
// Taking the agent’s changes out leaves exactly the owner’s words.
//
// Bounds: one post, journeys of eight moves.
// Not here: two who change the same words (tests/merge.test.ts), the fields of a
// post, translations.

import { assert, choice, host, test, type Choice } from '@anomaly/tear/mbt';

import { createApp, NO_PAGES } from '#core/server/app.ts';
import { UnreadEdits } from '#core/server/unread.ts';
import { configFrom } from '#core/server/config.ts';
import { Folder, openDatabase } from '#core/server/machine.ts';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

type Act = { op: 'read' | 'owner' | 'all' | 'more' };

const folder = mkdtempSync(join(tmpdir(), 'agent-words-'));
const ID = 'post-aaaa';

async function open() {
  const app = createApp(configFrom({}, { ORIGIN: 'https://ink.example' }), { db: openDatabase(':memory:'), ground: new Folder(folder), pages: NO_PAGES });
  const { agent } = app.auth.addAgent('Wren', 'publish')!;
  app.store.apply({ id: crypto.randomUUID(), model: 'post', record: ID, op: 'create', set: { title: 'Rain', slug: ID, lang: 'en' }, at: new Date().toISOString() });
  const world = { app, agent, written: [] as string[], knows: null as string | null, next: 0, broke: new Set<string>() };
  add(world);
  return world;
}
type World = Awaited<ReturnType<typeof open>>;

const textOf = ({ app }: World) => { const doc = app.store.doc(ID); const said = app.texts.toMarkdown(app.texts.read(doc)); doc.destroy(); return said; };

/** The owner writes a paragraph at the end. */
function add(world: World): void {
  const { app } = world;
  const mark = `owner${world.next += 1}`;
  const doc = app.store.doc(ID);
  const before = app.texts.read(doc);
  const change = app.texts.difference(doc, app.texts.fromMarkdown(`${app.texts.toMarkdown(before)}\n\n${mark}`, before));
  doc.destroy();
  app.store.write(ID, change!, 'owner');
  world.written.push(mark);
}

async function move(world: World, { op }: Act): Promise<void> {
  const tool = (name: string, input: Record<string, unknown>) => world.app.agents.do(name, { post: ID, ...input }, world.agent);
  if (op === 'owner') add(world);
  else if (op === 'read') {
    const done = await tool('read_post', {});
    if ('value' in done) world.knows = (done.value as { markdown: string }).markdown;
  } else if (world.knows !== null) {
    const mark = `agent${world.next += 1}`;
    // `more`: only the spot after the last paragraph it knows of.
    const last = world.knows.trimEnd().split('\n\n').at(-1)!;
    const next = `${world.knows.trimEnd()}\n\n${mark}`;
    const done = await tool('edit_post', op === 'all' ? { markdown: next } : { edits: [{ find: last, replace: `${last}\n\n${mark}` }] });
    if ('value' in done) { world.written.push(mark); world.knows = next; }
  }
  const said = textOf(world);
  const without = new UnreadEdits(world.app.store).without(ID, ID, world.agent.name);
  if (without) {
    const kept = world.app.texts.toMarkdown(world.app.texts.read(without));
    without.destroy();
    const owner = world.written.filter((mark) => mark.startsWith('owner'));
    if (JSON.stringify(kept.match(/(?:agent|owner)\d+/gu)) !== JSON.stringify(owner)) world.broke.add('undo-leaves-the-owners-words');
  }
  const beside = JSON.stringify(world.app.store.list('remark'));
  // A word of the agent's that gave way waits beside the text. The owner's stand.
  for (const mark of world.written) if (!new RegExp(`${mark}(?!\\d)`, 'u').test(mark.startsWith('owner') ? said : said + beside)) world.broke.add(mark.startsWith('owner') ? 'a-word-of-the-owners-is-lost' : 'a-word-of-the-agents-is-lost');
}

const desk = host<World, Act, null, { broke: string[] }>({
  open,
  act: async (world, act) => { await move(world, act); return null; },
  observe: async (world) => ({ broke: [...world.broke] }),
  close: async (world) => { world.app.close(); },
});

export default test<Act, Record<string, never>, { desk: typeof desk }>({
  id: 'agent-words',
  maxSteps: 8,
  hosts: { desk },
  state: () => ({}),
  choices: (): Choice<Act>[] => (['read', 'owner', 'all', 'more'] as const).map((op) => choice<Act>({ op }, op === 'owner' ? 2 : 1)),
  act: (world, act) => { world.hosts.desk.send(act); },
  check: (world) => {
    for (const rule of ['a-word-of-the-owners-is-lost', 'a-word-of-the-agents-is-lost', 'undo-leaves-the-owners-words']) assert(!world.snapshots.desk.broke.includes(rule), rule, rule);
  },
});
