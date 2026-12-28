// Sending pages to a repository, the code itself on a database of its own and a
// repository in memory that answers each request when it is its turn: a post goes
// out again under another address while its pages are still under way. Once all
// is quiet, each post has one page there, at its address and with its words, and
// nobody is told that somebody else wrote it.
//
// Bounds: two posts, one language, journeys of eight moves.
// Not here: GitHub's way of committing, somebody else who does write there
// (tests/pages.test.ts), Ghost (tests/ghost.test.ts).

import { assert, choice, host, test, type Choice } from '@anomaly/tear/mbt';

import { openDatabase } from '#core/server/machine.ts';
import { Outlets } from '#core/server/outlets.ts';
import { PROFILES } from '#core/server/pages.ts';
import { nameOf } from '#core/server/repos.ts';

type Act = { op: 'publish'; post: string; slug: string } | { op: 'answer'; which: number } | { op: 'quiet' };

const POSTS = ['first', 'second'];
const tick = () => new Promise((done) => { setImmediate(done); });
const held: (() => void)[] = [];
let lies = new Map<string, string>();
let tip = 1;

async function answers(url: string, init: { method: string; body?: string }): Promise<Response> {
  await new Promise<void>((go) => { held.push(go); });
  if (url.includes('/branches/')) return Response.json({ commit: { id: String(tip) } });
  if (init.method === 'POST') {
    const { files } = JSON.parse(init.body!) as { files: { operation: string; path: string; sha?: string; content?: string }[] };
    if (files.some(({ path, sha }) => (lies.has(path) ? nameOf(lies.get(path)!) : undefined) !== sha)) return new Response('{}', { status: 422 });
    for (const { operation, path, content } of files) if (operation === 'delete') lies.delete(path); else lies.set(path, Buffer.from(content!, 'base64').toString());
    tip += 1;
    return Response.json({}, { status: 201 });
  }
  const path = decodeURIComponent(new URL(url).pathname.split('/contents/')[1]!);
  return lies.has(path) ? Response.json({ sha: nameOf(lies.get(path)!) }) : new Response('{}', { status: 404 });
}

function open() {
  // Set here, as Tear puts its own in the place of the usual one.
  globalThis.fetch = answers as never;
  held.length = 0;
  lies = new Map();
  tip = 1;
  const db = openDatabase(':memory:');
  const outlet = { host: 'gitea', api: 'http://git.test', key: 'k', name: 'a/b', branch: 'main', web: '', generator: 'hugo', place: PROFILES.hugo.place, front: PROFILES.hugo.front };
  const outlets = new Outlets(
    { db, settings: { languages: ['en'] }, get: () => ({}) } as never, { outlet: () => outlet } as never,
    { whole: (text: { markdown: string; html: string }) => ({ styles: {}, parts: [text] }) } as never, (<T>(one: T) => one) as never,
    { give: <T>(one: T) => one } as never, {} as never,
  );
  return { db, outlets, times: 0, /** What is out of each post. */ out: new Map<string, { slug: string; words: string }>(), broke: new Set<string>() };
}
type World = ReturnType<typeof open>;

async function move(world: World, act: Act): Promise<void> {
  const { db, outlets, out } = world;
  if (act.op === 'publish') {
    const { post: id, slug } = act;
    const words = `words-${world.times += 1}-`;
    out.set(id, { slug: `${id}-${slug}`, words });
    const content = { id, slug: `${id}-${slug}`, release: words, visibility: 'public', tags: [], authors: [], titles: {}, lang: 'en', publishedAt: '2026-01-01', updatedAt: '2026-01-01', shareImage: '', comments: 'closed', texts: { en: { title: id, excerpt: '', seo: { description: '' }, words: 1, markdown: words, html: `<p>${words}</p>` } } };
    db.query("INSERT OR REPLACE INTO published (post, space, release, slug, content, at) VALUES (?, 'blog', ?, ?, ?, '')").run(id, words, content.slug, JSON.stringify(content));
    void outlets.send('blog', [id], 'Out').then((wrong) => { if (wrong) world.broke.add('nobody-else-is-blamed'); });
  } else if (act.op === 'answer') held.splice(act.which % (held.length || 1), 1)[0]?.();
  // One that lost a race waits a moment before it tries again.
  else for (let n = 0; outlets.busy && n < 2000; n += 1) { held.shift()?.(); await (held.length ? tick() : new Promise((done) => { setTimeout(done, 5); })); }
  for (let n = 0; n < 3; n += 1) await tick();
  if (outlets.busy) return;
  const pages = [...lies];
  for (const [id, { slug, words }] of out) {
    const its = pages.filter(([, text]) => new RegExp(`title: "?${id}`, 'u').test(text));
    if (!its.some(([path, text]) => path.includes(slug) && text.includes(words))) world.broke.add('what-is-out-is-on-its-page');
    if (its.length > 1) world.broke.add('an-old-page-is-left-behind');
  }
}

const desk = host<World, Act, null, { broke: string[] }>({
  open: async () => open(),
  act: async (world, act) => { await move(world, act); return null; },
  observe: async (world) => ({ broke: [...world.broke] }),
  close: async () => undefined,
});

export default test<Act, Record<string, never>, { desk: typeof desk }>({
  id: 'outlet-turns',
  maxSteps: 8,
  hosts: { desk },
  state: () => ({}),
  choices: (): Choice<Act>[] => [
    ...POSTS.flatMap((post) => ['a', 'b'].map((slug) => choice<Act>({ op: 'publish', post, slug }, 2))),
    ...[0, 1, 2].map((which) => choice<Act>({ op: 'answer', which }, 3)),
    choice<Act>({ op: 'quiet' }, 4),
  ],
  act: (world, act) => { world.hosts.desk.send(act); },
  check: (world) => {
    for (const rule of ['what-is-out-is-on-its-page', 'an-old-page-is-left-behind', 'nobody-else-is-blamed']) assert(!world.snapshots.desk.broke.includes(rule), rule, rule);
  },
});
