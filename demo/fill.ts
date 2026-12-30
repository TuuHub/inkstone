// Fills an empty Inkstone with the demo. Everything lies ready in this folder
// and nothing is asked of the network, so it comes out the same everywhere.

import { readdirSync, readFileSync } from 'node:fs';
import { join, parse as parts } from 'node:path';
import type { JSONContent } from '@tiptap/core';
import { parse } from 'yaml';

import type { App } from '#core/server/app.ts';
import { OWNER } from '#core/server/auth.ts';
import { takeBlock } from '#core/shared/blocks/file.ts';
import { bodyId, dayOf, MAIN, NEW_REMARK, SETTINGS, type Post, type Writable } from '#core/shared/model.ts';
import type { Tongue } from '#core/shared/words.ts';
import type { Picture } from '#text/cards.ts';
import { findWords, makePlace } from '#text/places.ts';
import { linkTo } from '#core/shared/text/posts.ts';
import { AGENT, AGENT_ASKS, AGENT_DOES, authorsHere, calledIn, CLUB_SAYS, CONVENTIONS, FIRST, fortyDays, FRIEND, GUEST, LISTENER, MORE_AGENTS, nameOf, OWNER_HERE, PLAYED, READINGS, REPOSITORY, SETTINGS_HERE, SONGS, SPACES, SPEECH_HERE, TAGS, THREADS } from './library.ts';
import { blockIn, chosenIn } from './blocks.ts';
import { ASKS } from './colleague.ts';
import { CREDITS } from './media/credits.ts';
import previews from './previews.json';
import rooms from './widgets/sizes.json';

const HERE = import.meta.dir;
const POSTS = join(HERE, 'posts');
/** For whoever works on Inkstone, and for its tests: every kind of content in every form, and what goes wrong. Visitors never see it. */
const BENCH = join(HERE, 'bench');

interface Front extends Partial<Omit<Post, 'tags' | 'authors'>> {
  tags?: string[];
  authors?: string[];
  /** A picture from `media`, with whoever took it. */
  cover?: string;
  coverAlt?: string;
  coverCaption?: string;
  /** Blocks put in and not filled in yet, which Markdown has no words for. They come last. */
  unfilled?: string[];
  /** Whether a link to the note is out. */
  open?: boolean;
  /** Of a translation: it stands in place of the text for those who read it, and not beside it. */
  instead?: boolean;
  /** When it was begun, where that is told by nothing else. */
  at?: string;
  /** For how many days from now it is put off. */
  deferFor?: number;
  /** By whom it was deleted since. What lies under it goes along, and says the same. */
  deleted?: string;
}
/** Each picture in a few dozen points, as the first browser to see it would have made it. */
const PREVIEWS: Partial<Record<string, string>> = previews;

export interface DemoPost { slug: string; folder: string; front: Front; text: string; /** The same in other languages. */ others: Record<string, { front: Front; text: string }> }

function read(path: string): { front: Front; text: string } {
  const [, front, text] = readFileSync(path, 'utf8').match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/u) ?? [];
  if (front === undefined) throw new Error(`${path} has no head`);
  return { front: parse(front) as Front, text: text!.trim().replace('{{forty days}}', fortyDays) };
}

/** `slug.md` is a post, `slug.en.md` the same in English, `slug.ja.md` in Japanese, a folder is a space of its own. */
export function demoPosts(bench = false): DemoPost[] {
  const files = [POSTS, ...(bench ? [BENCH] : [])].flatMap((from) => readdirSync(from, { recursive: true, encoding: 'utf8' }).filter((path) => path.endsWith('.md')).sort().map((path) => {
    const { dir, name } = parts(path);
    const [slug, lang] = name.split('.');
    return { folder: dir, slug: slug!, lang, ...read(join(from, path)) };
  }));
  return files.filter(({ lang }) => !lang).map(({ slug, folder, front, text }) => ({
    slug, folder, front, text,
    others: Object.fromEntries(files.filter((file) => file.lang && file.slug === slug && file.folder === folder).map((file) => [file.lang, { front: file.front, text: file.text }])),
  }));
}

/** This one is as it left the camera, so that there is something to make smaller. */
const LARGE = 'waterfall.jpg';

/**
 * Gives where each file from `media` is found in it. `spoken`: what whoever comes in reads.
 * It comes first in posts, and notes have only that one. `bench`: with what is there to work on Inkstone.
 */
export async function fill(app: App, tongue: Tongue = 'zh', { bench = false } = {}): Promise<Map<string, string>> {
  // For Japanese there is the one that everybody begins in. The others are the English ones.
  const spoken = tongue === 'ja' ? 'en' : tongue;
  const spokenIn = (post: unknown) => (post === FIRST ? tongue : spoken);
  const { store, texts, files, releases, auth, people, agents, speech, notices, config } = app;
  if (store.list('post').length) throw new Error('There are posts in it already');

  const put = (model: Writable, record: string, set: Record<string, unknown>, op: 'create' | 'update' = 'create', at = new Date().toISOString()) => {
    const done = store.apply({ id: crypto.randomUUID(), model, record, op, set, at });
    if ('refused' in done) throw new Error(`${model} ${record}: ${done.refused}`);
  };
  /** As an agent does it, with what it answers. */
  const helpers = new Map([AGENT, ...MORE_AGENTS].map((name) => [name, auth.addAgent(name, 'write')!.agent]));
  const ask = async (name: string, given: Record<string, unknown>, by = AGENT): Promise<string> => {
    const answer = await agents.answer({ method: 'tools/call', params: { name, arguments: given } }, helpers.get(by)!) as { result?: { isError?: boolean; content: { text: string }[] }; error?: { message: string } };
    const said = answer.result?.content[0]?.text ?? '';
    if (!answer.result || answer.result.isError) throw new Error(`${name}: ${answer.error?.message ?? said}`);
    return said;
  };

  // --- Files ------------------------------------------------------------------------

  const media = new Map<string, string>();
  const sizes = new Map<string, [number, number]>();
  for (const [name, { size }] of Object.entries(CREDITS)) {
    const file = Bun.file(join(HERE, 'media', name));
    const kept = await files.keep(name === LARGE
      ? new Response(await new Bun.Image(await file.bytes()).resize(3200).jpeg({ quality: 92 }).bytes() as Uint8Array<ArrayBuffer>, { headers: { 'content-type': file.type } })
      : new Response(file), undefined, name === LARGE);
    if ('error' in kept) throw new Error(`${name}: ${kept.error}`);
    const address = new URL(kept.url, config.origin).href;
    media.set(name, address);
    const small = PREVIEWS[name];
    if (small) files.keepPreview(kept.url.split('/').at(-1)!, Buffer.from(small, 'base64'));
    if (size) sizes.set(address, size);
  }
  const widgets = new Map<string, string>();
  const made = async (name: string, lang: string): Promise<string> => {
    const key = `${lang}/${name}`;
    if (!widgets.has(key)) {
      const code = readFileSync(join(HERE, 'widgets', name), 'utf8').replace("const LANG = 'zh'", `const LANG = '${lang}'`);
      const { address } = JSON.parse(await ask('make_widget', { code, title: parts(name).name })) as { address: string };
      // How tall it is, so that nobody's first look at the text is with a gap in it. Changed code has another name.
      await app.widgets.measured(address, (rooms as Record<string, number[]>)[address.split('/').at(-1)!]);
      widgets.set(key, address);
    }
    return widgets.get(key)!;
  };
  const find = (name: string) => { const address = media.get(name); if (!address) throw new Error(`${name} is not in media/credits.ts`); return address; };

  // --- What stands around ------------------------------------------------------------

  for (const song of SONGS) store.db.query('INSERT INTO songs (key, song, at) VALUES (?, ?, ?)').run(`:${song.id}`, JSON.stringify(song), Date.now());
  store.db.query('INSERT INTO films (id, film, at) VALUES (?, ?, ?)').run('aqz-KE-bpKQ', JSON.stringify({ title: 'Big Buck Bunny', channel: 'Blender', channelUrl: 'https://www.youtube.com/@BlenderOfficial' }), Date.now());
  put('settings', SETTINGS, { ...SETTINGS_HERE, languages: [...(tongue === 'ja' ? ['ja'] : []), ...(spoken === 'en' ? ['en', 'zh'] : ['zh', 'en'])], authors: [...authorsHere(spoken), ...Object.entries(PLAYED).map(([person, one]) => ({ id: one.author, name: calledIn(person, tongue), url: '', avatar: '', bio: '', person }))] }, 'update');
  auth.setPerson(OWNER, OWNER_HERE[spoken], OWNER_HERE.email, find(OWNER_HERE.avatar));
  for (const [person, { email, avatar }] of Object.entries(PLAYED)) store.db.query("INSERT INTO people (id, name, email, created_at, may, let_in, avatar) VALUES (?, ?, ?, ?, 'write', ?, ?)").run(person, nameOf(person, tongue), email, '2026-06-01T09:00:00+08:00', store.last(), avatar);
  // They have been here: nobody signs in with this, it only says when.
  for (const person of Object.keys(PLAYED)) store.db.query("INSERT INTO sessions (hash, expires_at, device, created_at, seen_at, person) VALUES (?1, ?2, '', ?3, ?3, ?4)").run(crypto.randomUUID(), Date.now() + 366 * 86_400_000, new Date().toISOString(), person);
  for (const { id, en, set } of Object.values(SPACES)) put('space', id, { ...set, ...(en && spoken === 'en' ? { name: en } : {}) });
  store.set('space', SPACES.club!.id, { says: CLUB_SAYS[spoken] });
  for (const [space, conventions] of Object.entries(CONVENTIONS)) store.set('space', space, { conventions });
  for (const { name, 'name:en': en, ...tag } of TAGS) put('tag', `demo-tag-${tag.slug}`, { ...tag, ...(spoken === 'en' ? { name: en!, 'name:zh': name } : { name, 'name:en': en }) });
  for (const file of readdirSync(join(HERE, 'blocks'))) {
    const block = takeBlock(blockIn(spoken, file.replace('.html', ''), readFileSync(join(HERE, 'blocks', file), 'utf8')));
    if (!block) throw new Error(`blocks/${file} cannot be read`);
    put('block', `demo-block-${block.name}`, { ...block });
  }

  const wrong = await speech.choose(SPEECH_HERE, true);
  if (wrong) throw new Error(`The speech settings have a bad ${wrong}`);

  // --- Posts ---------------------------------------------------------------------------

  const posts = demoPosts(bench).map((post) => {
    const { en, ja, ...others } = post.others;
    if (tongue === 'ja' && ja) return { ...post, front: { ...post.front, ...ja.front, lang: 'ja' }, text: ja.text, others: {} };
    if (!en) return post;
    const { instead, ...front } = en.front;
    const alone = instead || post.front.keptAs || SPACES[post.folder]?.set.kind === 'notes';
    if (spoken !== 'en') return alone ? { ...post, others } : post;
    // One whose translation is not finished stays as it is.
    if (!front.title) return post;
    const { title, excerpt } = post.front;
    return { ...post, front: { ...post.front, ...front, lang: 'en' }, text: en.text, others: alone ? others : { ...others, zh: { front: { ...(title ? { title } : {}), ...(excerpt ? { excerpt } : {}) }, text: post.text } } };
  });
  /** Files beside a post go by their path, so that it reads well where it lies too. */
  const linked = async (text: string, lang: string): Promise<string> => {
    const names = new Set([...text.matchAll(/(?:\.\.\/)+widgets\/([\w.-]+)/gu)].map(([, name]) => name!));
    const code = new Map<string, string>();
    for (const name of names) code.set(name, await made(name, lang));
    return chosenIn(spoken, lang, text)
      .replace(/(?:\.\.\/)+widgets\/([\w.-]+)/gu, (_, name: string) => code.get(name)!)
      .replace(/(?:\.\.\/)+media\/([\w.-]+)/gu, (_, name: string) => find(name))
      .replace(/(?:\.\.\/)+posts\/([\w-]+)\.md/gu, (_, slug: string) => linkTo(config.origin, posts.find((post) => post.slug === slug)!.front.id!))
      .replace(/(?:\.\.\/)+p\/([\w-]+)/gu, (_, id: string) => linkTo(config.origin, id) + (lang === spoken || lang === 'ja' ? '' : `/${lang}`))
      .replace(/(?:\.\.\/)+docs\/([\w-]+)\.md/gu, (_, doc: string) => `${config.origin}/docs/${lang}/${doc}`);
  };
  /** Markdown says nothing of sizes, and a page without them jumps. */
  const sized = (json: JSONContent): JSONContent => {
    const size = ({ src }: { src?: string }) => { const [w, h] = sizes.get(src ?? '') ?? []; return w ? { w, h } : {}; };
    const attrs = json.type === 'gallery' ? { pictures: (json.attrs!.pictures as Picture[]).map((picture) => ({ ...picture, ...size(picture) })) } : /^(?:figure|video)$/u.test(json.type ?? '') ? size(json.attrs ?? {}) : {};
    return { ...json, ...(json.attrs ? { attrs: { ...json.attrs, ...attrs } } : {}), ...(json.content ? { content: json.content.map(sized) } : {}) };
  };

  // From the top down: one lies under another only once that is there.
  const depth = ({ front }: DemoPost): number => { const above = front.under && posts.find((post) => post.front.id === front.under); return above ? 1 + depth(above) : 0; };
  for (const { slug, folder, front, text, others } of posts.sort((a, b) => depth(a) - depth(b))) {
    const { id, cover, coverAlt, coverCaption, tags = [], authors = [], open, unfilled = [], deferFor, deleted: _, at: begun, ...fields } = front;
    const by = cover ? CREDITS[cover] : undefined;
    const site = !front.keptAs && SPACES[folder]?.set.kind !== 'notes';
    const at = begun ?? fields.publishedAt ?? '2026-12-19T09:00:00+08:00';
    const langs = Object.keys(others);
    put('post', id!, {
      ...fields, ...(deferFor === undefined ? {} : { deferred: dayOf(new Date(Date.now() + deferFor * 24 * 60 * 60_000)) }), ...(site ? { slug } : {}), space: SPACES[folder]?.id ?? MAIN, langs,
      tags: tags.map((tag) => `demo-tag-${tag}`), authors: authors.map((name) => `demo-${name}`),
      ...(cover ? { shareImage: find(cover), shareImageAlt: coverAlt ?? '', shareImageCaption: coverCaption ?? '', shareImageBy: { name: by!.by, url: by!.url } } : {}),
      ...Object.fromEntries(Object.entries(others).flatMap(([lang, other]) => Object.entries(other.front).map(([field, value]) => [`${field}:${lang}`, value]))),
    }, 'create', at);
    for (const [lang, words] of [[fields.lang!, text], ...langs.map((other) => [other, others[other]!.text])] as [string, string][]) {
      const body = bodyId({ id: id!, lang: fields.lang! }, lang);
      const whole = sized(texts.piece(await linked(words, lang)).toJSON() as JSONContent);
      if (lang === fields.lang) whole.content!.push(...unfilled.map((type) => ({ type })));
      const node = texts.schema.nodeFromJSON(whole);
      const change = texts.difference(store.doc(body), node);
      if (change) store.write(body, change);
    }
    if (open) store.set('post', id!, { shared: { key: `${id}-for-guests`, at, remarks: true } }, 'owner');
    for (const { lang, voice, out } of READINGS.filter(({ post }) => post === id)) {
      const post = store.get('post', id!)!;
      if (voice) speech.change(post, lang, { voice });
      if (!out || !config.ready) continue;
      await speech.start(post, lang, OWNER);
      await speech.gather(post, lang);
      if (!speech.reading(post, lang).whole) throw new Error(`${slug} was changed and has no reading in ${lang}: see demo/speak.ts`);
    }
    if (fields.publishedAt && !(await releases.adopt(id!, OWNER))) throw new Error(`${slug} did not go out`);
    store.backdate(id!, at);
  }

  // --- Who hears of it ------------------------------------------------------------------

  if (config.ready) {
    notices.add(MAIN, LISTENER, true);
    const refused = await app.outlets.connect(SPACES.club!.id, REPOSITORY);
    if (refused) throw new Error(`The repository: ${refused.error}`);
    const { error } = await app.outlets.sendAll(SPACES.club!.id);
    if (error) throw new Error(`The repository: ${error}`);
  }

  // --- What others did ----------------------------------------------------------------

  for (const one of AGENT_DOES) if (!one.spoken || one.spoken === spokenIn(one.arguments.post)) await ask(one.name, one.arguments, one.by);
  auth.allowAgent(helpers.get(AGENT)!.id, { asks: ['publish', 'delete', 'manage'] });
  helpers.set(AGENT, auth.agent(helpers.get(AGENT)!.id)!);
  store.db.query('UPDATE agents SET seen_at = ?').run(new Date().toISOString());
  for (const { name, arguments: given } of AGENT_ASKS) await ask(name, given);
  const inBoth = (post: string, lang: string) => store.get('post', post)!.lang === lang || store.get('post', post)!.langs.includes(lang);
  for (const { by, post, lang, on, text } of ASKS) if (inBoth(post, lang)) app.remarks.add(store.get('post', post)!, lang, on, text, by);
  for (const { post, on, says: [[by, text], ...answers] } of THREADS.filter((thread) => thread.spoken === spokenIn(thread.post))) {
    const thread = app.remarks.add(store.get('post', post)!, spokenIn(post), on, text, by);
    for (const [who, answer] of answers) app.remarks.reply(thread, answer, who);
  }
  const beside = (post: string, { on, text }: { on: string; text: string }) => {
    const doc = store.doc(post);
    const node = texts.read(doc);
    return { ...NEW_REMARK, post, body: post, ...makePlace(texts.fragment(doc), node, findWords(node, on)!), quote: on, text };
  };
  store.add('remark', 'demo-guest-remark', { ...beside(GUEST.post, GUEST[spoken]), by: 'guest', guest: { id: 'demo-guest', name: GUEST[spoken].name } }, 'guest');
  const { name } = FRIEND[spoken];
  const friend = people.share(MAIN, name, 'suggest');
  if ('wrong' in friend) throw new Error(`${name}: ${friend.wrong}`);
  // The link was opened, so it is not one that ran out.
  store.db.query("INSERT INTO sessions (hash, expires_at, device, created_at, seen_at, person) VALUES (?1, ?2, '', ?3, ?3, ?4)").run(crypto.randomUUID(), Date.now() + 366 * 86_400_000, new Date().toISOString(), friend.id);
  store.add('remark', 'demo-friend-remark', { ...beside(FRIEND.post, FRIEND[spoken]), asks: OWNER, by: friend.id }, friend.id);
  for (const { front: { id, under, deleted } } of posts) if (deleted && !posts.some(({ front }) => front.deleted && front.id === under)) {
    const done = store.apply({ id: crypto.randomUUID(), model: 'post', record: id!, op: 'delete', set: {}, at: new Date().toISOString() }, deleted);
    if ('refused' in done) throw new Error(`Deleting ${id}: ${done.refused}`);
  }
  return media;
}
