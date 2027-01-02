// Beginning a post as a template, and keeping one to begin others as. A template
// is a post like any other but for `keptAs`: it is written in the same editor,
// and what begins as it has a copy.

import type { Editor, JSONContent } from '@tiptap/core';
import { Node as ProseMirrorNode } from '@tiptap/pm/model';

import { bodyId, inLang, langsOf, MAIN, newLangs, NEW_POST, type KeptAs, type Post, type PostFields } from '#core/shared/model.ts';
import { answersIn, begunAs, blanksFor, builtIns, calledIn, counted, fill, filled, rulesOf, turnedInto, withoutDays, type BuiltIn } from '#core/shared/templates.ts';
import { uncounted } from '#text/paper.ts';
import { t } from '#core/shared/words.ts';
import { newBlank, toName } from './actions.ts';
import { allows, postsOf, roomOf, type World } from './library.tsx';
import { write } from './outside/text.ts';
import { go, to } from './route.ts';
import { openTo } from './spaces.tsx';
import { openText } from './editor/here.ts';
import { beginEdit } from './editor/edit-history.ts';
import { clearNumbers } from './editor/maths.ts';
import { undoing } from './undo.ts';
import { say, type MenuItem } from './ui/ui.tsx';

/** One of somebody's own, or one that is there from the start. */
export type Template = Post | BuiltIn;
const isOwn = (template: Template): template is Post => !('content' in template);

/** All there are to begin as, one's own first. Of two that go by the same name, one's own took the other's place. */
export function templatesOf({ sync }: Pick<World, 'sync'>): Template[] {
  const own = postsOf(sync.posts, 'template').filter(({ title }) => title.trim());
  const named = new Set(own.map(({ title }) => calledIn(title).toLowerCase()));
  return [...own, ...builtIns(sync.settings.languages[0]!).filter(({ title }) => !named.has(calledIn(title).toLowerCase()))];
}
export const titleIn = (template: Template): string => calledIn(template.title) || t('Untitled');
/** The one a post follows, also where another took its place in the list. */
export const templateOf = ({ sync }: Pick<World, 'sync'>, { follows }: Pick<Post, 'follows'>): Template | null => (!follows ? null
  : postsOf(sync.posts, 'template').find(({ id }) => id === follows) ?? builtIns(sync.settings.languages[0]!).find(({ id }) => id === follows) ?? null);
/** The one that what is new in a space starts as, unless it is gone or not to be seen. */
export const beginsAs = (world: World, space: string): Template | null => templateOf(world, { follows: world.sync.spaces.find(({ id }) => id === space)?.begins ?? '' });
export const iconOf = (template: Template) => (isOwn(template) ? 'template' : template.icon as 'book');

/** Where something is kept that belongs to what is in this space: there, or wherever they may write. */
export const keepsIn = (world: World, space: string): string | null => (allows(world, 'write', space) ? space : openTo(world)[0]?.id ?? null);

const blanksIn = ({ sync, library }: World, post: Pick<Post, 'authors'>, lang: string) => {
  const blanks = blanksFor(post, sync.settings, lang);
  // Where no authors are listed, whoever writes it is the one.
  return { ...blanks, author: blanks.author || library.person?.name || '' };
};

/** A text as it is kept, for a language. Null where there is none in it. */
async function textIn({ sync, read }: World, template: Template, lang: string, main: boolean): Promise<JSONContent | null> {
  if (!isOwn(template)) return main ? { type: 'doc', content: template.content } : null;
  if (!main && !langsOf(template).includes(lang)) return null;
  return sync.glance(bodyId(template, langsOf(template).includes(lang) ? lang : template.lang), (doc) => read(doc).toJSON() as JSONContent);
}

/** Settles once this browser has the text of a template: not at once where somebody has just come in. */
const isHere = ({ sync }: World, body: string) => new Promise<void>((resolve) => {
  const is = () => sync.copies().has(body) || sync.lacks === 0;
  if (is()) return resolve();
  const stop = sync.subscribe(() => { if (is()) { stop(); resolve(); } });
});
/** What is written in a post by now, in one of its languages. Nothing at all is as good as an empty line. */
function wordsIn({ content = [] }: JSONContent): string {
  const [first] = content;
  return content.length > 1 || first?.content || (first && first.type !== 'paragraph') ? JSON.stringify(content) : '';
}

async function put({ sync, schema, read }: World, body: string, text: JSONContent, expected?: string): Promise<void> {
  const held = sync.open(body);
  try {
    await held.ready;
    if (expected !== undefined && wordsIn(read(held.doc).toJSON()) !== expected) return;
    write(held.doc, ProseMirrorNode.fromJSON(schema, text));
  } finally { held.release(); }
}

/** Where its text is open, so that one step back takes out again what is put there. */
const editorOf = (post: Post): Editor | null => { const open = openText(); return open?.body === bodyId(post, post.lang) ? open.editor : null; };
/** In the language of the post, for those that are there from the start. */
const spoken = (template: Template, lang: string): Template => (isOwn(template) ? template : builtIns(lang).find(({ id }) => id === template.id)!);
const rulesFor = ({ sync }: World, post: Post, template: Template | null, blanks: ReturnType<typeof blanksIn>) =>
  turnedInto(post, template && { ...rulesOf(template), id: template.id }, template ? answersIn(sync.posts, template.id, post.id) : [], blanks);
const titleFor = ({ sync }: World, post: Post, title: string) => counted(title, postsOf(sync.posts).filter(({ id }) => id !== post.id).map((one) => one.title));

/**
 * Gives a post that is still blank all a template has. What somebody has set or
 * called it already stays.
 */
export async function beginAs(world: World, post: Post, given: Template): Promise<void> {
  const editor = editorOf(post);
  const { sync } = world;
  const template = spoken(given, post.lang);
  const line = (text: string, lang: string) => fill(text, blanksIn(world, post, lang));
  const same = !isOwn(template) || template.lang === post.lang;
  const fields: Partial<PostFields> = isOwn(template) ? begunAs(template, template.space === post.space, line) : {};
  if (isOwn(template) && !same) {
    for (const key of Object.keys(fields)) if (key.includes(':') && !key.startsWith('own:')) delete fields[key as 'title:en'];
    fields.title = line(inLang(template, 'title', post.lang) || template.title, post.lang);
  } else if (!isOwn(template)) fields.title = line(template.title, post.lang);
  if (fields.title) fields.title = titleFor(world, post, fields.title);
  Object.assign(fields, rulesFor(world, post, template, blanksIn(world, post, post.lang)));
  // What was answered already is in the facts by now.
  const isSet = (key: string) => { if (key === 'facts' || key === 'follows') return false; const now = post[key as 'title']; return Boolean(now) && JSON.stringify(now) !== JSON.stringify(NEW_POST[key as 'title']); };
  const set = Object.fromEntries(Object.entries(fields).filter(([key]) => !isSet(key))) as Partial<PostFields>;
  // A note comes in the one language it is written in.
  const langs = isOwn(template) && same && roomOf(world, post).kind === 'site' ? [...new Set([...post.langs, ...template.langs])] : post.langs;
  sync.update('post', post.id, { ...set, ...(langs.length > post.langs.length ? { langs } : {}) });
  // Snapshot every language before waiting for any one of them. Only the final writer
  // can tell whether somebody wrote while the template or the destination was loading.
  const drafts = await Promise.all([post.lang, ...langs].map(async (lang) => {
    const body = bodyId(post, lang);
    const was = lang === post.lang && editor ? wordsIn(editor.getJSON()) : await sync.glance(body, (doc) => wordsIn(world.read(doc).toJSON()));
    return { lang, body, was };
  }));
  for (const { lang, body, was } of drafts) {
    const main = lang === post.lang;
    if (isOwn(template)) await isHere(world, bodyId(template, langsOf(template).includes(lang) ? lang : template.lang));
    const text = await textIn(world, template, lang, main);
    if (!text) continue;
    const said = filled(text, blanksIn(world, post, lang));
    if (main && editor) {
      if (editor.isDestroyed || !editor.isEditable || wordsIn(editor.getJSON()) !== was) continue;
      editor.commands.setContent(said, { emitUpdate: true });
    } else await put(world, body, said, was);
  }
}

/** What a template calls the next one. */
const titleOfNew = (world: World, post: Post, template: Template) => titleFor(world, post, fill(spoken(template, post.lang).title, blanksIn(world, post, post.lang)));
/** Whether nobody has written in it yet but for what its template put there. */
async function isAsBegun(world: World, post: Post, was: Template | null): Promise<boolean> {
  const { schema, sync } = world;
  // What is not here yet may well say something.
  if (!editorOf(post) && !sync.copies().has(bodyId(post, post.lang))) return false;
  // Read the destination last. Loading the previous template can yield to another writer.
  const text = was && await textIn(world, spoken(was, post.lang), post.lang, true);
  const now = ProseMirrorNode.fromJSON(schema, (await textIn(world, post, post.lang, true))!);
  if (!now.childCount || (now.childCount === 1 && now.firstChild?.type.name === 'paragraph' && !now.firstChild.content.size)) return true;
  return Boolean(text) && now.eq(ProseMirrorNode.fromJSON(schema, filled(text!, blanksIn(world, post, post.lang))));
}

/**
 * Another template for a post, or none. While nothing is written in it, it
 * begins anew. Afterwards the words stay, and only what they follow changes.
 */
export async function follow(world: World, post: Post, template: Template | null): Promise<void> {
  const { sync } = world;
  const was = templateOf(world, post);
  if (template?.id === was?.id && template) return;
  if (template && await isAsBegun(world, post, was)) {
    // What the last one put there goes with it.
    sync.update('post', post.id, { sheet: null, numbering: '', ...(was && post.title === titleOfNew(world, post, was) ? { title: '' } : {}) });
    return beginAs(world, sync.posts.find(({ id }) => id === post.id)!, template);
  }
  const editor = editorOf(post);
  // Nothing but what the template said is in it, so without one it is blank again.
  if (!template && was && editor && await isAsBegun(world, post, was)) {
    sync.update('post', post.id, { ...rulesFor(world, post, null, blanksIn(world, post, post.lang)), sheet: null, numbering: '', ...(post.title === titleOfNew(world, post, was) ? { title: '' } : {}) });
    editor.commands.clearContent(true);
    say(t('Follows no template'), { action: undoing(sync, () => void beginAs(world, sync.posts.find(({ id }) => id === post.id)!, was)) });
    return;
  }
  const before = { follows: post.follows, ...rulesOf(post) };
  const next = rulesFor(world, post, template, blanksIn(world, post, post.lang));
  sync.update('post', post.id, next);
  const cleared = next.numbering ? await clear(world, post, next.numbering) : null;
  say(template ? t('Now follows {title}', { title: titleIn(template) }) : t('Follows no template'), { action: undoing(sync, () => { sync.update('post', post.id, before); cleared?.(); }) });
}

/** Takes out the numbers that were typed before its headings, now that it counts them. Gives back how to bring them back. */
async function clear(world: World, post: Post, numbering: string): Promise<(() => void) | null> {
  const editor = editorOf(post);
  if (editor) {
    const finish = beginEdit(editor.view);
    clearNumbers(editor.view, numbering, post.lang);
    return finish();
  }
  const text = (await textIn(world, post, post.lang, true))!;
  const without = ProseMirrorNode.fromJSON(world.schema, {
    ...text, content: uncounted(text.content ?? [], numbering, post.lang),
  }).toJSON() as JSONContent;
  if (JSON.stringify(without) === JSON.stringify(text)) return null;
  await put(world, bodyId(post, post.lang), without, wordsIn(text));
  return () => void put(world, bodyId(post, post.lang), text, wordsIn(without));
}

/** One in the first site that was begun as this, and that nobody has touched since. */
export async function untouched(world: World, template: Template): Promise<Post | null> {
  const begun = world.sync.posts.filter((post) => post.space === MAIN && post.follows === template.id && !post.keptAs && !post.live && !post.archivedAt).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  for (const post of begun.slice(0, 3)) if (post.title === titleOfNew(world, post, template) && await isAsBegun(world, post, template)) return post;
  return null;
}

/** Those a post can follow, with the one it does checked. */
export function templateItems(world: World, post: Post, onDone?: () => void): MenuItem[] {
  const templates = templatesOf(world);
  const own = templates.filter(isOwn).length;
  return [
    ...templates.map((template, index): MenuItem => ({
      id: template.id, label: titleIn(template), icon: iconOf(template), apart: index > 0 && index === own, checked: template.id === post.follows,
      run: () => void follow(world, post, template).then(onDone),
    })),
    ...(post.follows ? [{ id: 'none', label: t('None@sheet'), apart: true, run: () => void follow(world, post, null) }] : []),
  ];
}

/** A new post as a template has it, with its title to be written over. `set`: what is known of it already. */
export function newAs(world: World, template: Template, set: Partial<PostFields> = {}): void {
  const where = keepsIn(world, set.space ?? (isOwn(template) ? template.space : MAIN));
  const { sync } = world;
  const site = sync.spaces.find(({ id }) => id === where)?.kind === 'site';
  const id = where && newBlank(world, { ...set, space: where, sheet: null, ...(isOwn(template) ? { ...newLangs(sync.settings, template.lang), ...(site ? {} : { langs: [] }) } : {}) });
  if (!id) return;
  toName(id);
  void beginAs(world, sync.posts.find((one) => one.id === id)!, template);
}

/** Begins something to be used again, and opens it. `like`: with what one that is there from the start holds. */
export async function newKept(world: World, keptAs: KeptAs, like?: BuiltIn): Promise<void> {
  const space = keepsIn(world, MAIN);
  if (!space) return;
  const id = world.sync.createPost({ keptAs, space, lang: world.sync.settings.languages[0]!, langs: [], title: like?.title ?? '', ...(like ? rulesOf(like) : {}) });
  if (like) await put(world, id, { type: 'doc', content: like.content });
  go(to.post(id));
}

/** Keeps a copy of a post to begin others as. The post itself stays what it is. */
export async function keepAsTemplate(world: World, post: Post): Promise<void> {
  const { sync } = world;
  const space = keepsIn(world, post.space);
  if (!space) return;
  const texts = await Promise.all(langsOf(post).map(async (lang) => {
    await isHere(world, bodyId(post, lang));
    return [lang, (await textIn(world, post, lang, lang === post.lang))!] as const;
  }));
  if (waits(texts.map(([, text]) => text))) return;
  const { lang, langs } = post;
  // Homework 3 is one of many, and the next one is not due on the same day.
  const title = post.follows ? post.title.replace(/(?<=\D)\d+$/u, '{n}') : post.title;
  const id = sync.createPost({ ...begunAs(post, space === post.space), title, facts: withoutDays(post.facts), keptAs: 'template', space, lang, langs });
  const kept = { id, lang };
  await Promise.all(texts.map(([code, text]) => put(world, bodyId(kept, code), text)));
  say(t('Template saved'), { action: { label: t('Open'), run: () => go(to.post(id)) } });
}

/** A file that is still on its way has no name yet that another text could show it by. Says so. */
function waits(content: unknown): boolean {
  const does = JSON.stringify(content).includes('"local:');
  if (does) say(t('A file is still uploading'), { bad: true });
  return does;
}

// --- Snippets --------------------------------------------------------------------

/** One by this name, whoever keeps it. */
export const snippetCalled = ({ sync }: World, name: string): Post | undefined => {
  const said = name.trim().toLowerCase();
  return postsOf(sync.posts, 'snippet').find(({ title }) => title.trim().toLowerCase() === said);
};

/** Keeps these blocks under a name. One that goes by it already holds them from then on. */
export async function keepSnippet(world: World, name: string, from: Post | undefined, content: JSONContent[]): Promise<void> {
  const { sync } = world;
  if (waits(content)) return;
  const there = snippetCalled(world, name);
  const space = keepsIn(world, from?.space ?? MAIN);
  const id = there?.id ?? (space && sync.createPost({ keptAs: 'snippet', space, lang: from?.lang ?? sync.settings.languages[0]!, langs: [], title: name.trim() }));
  if (!id) return;
  await put(world, id, { type: 'doc', content });
  say(there ? t('Snippet replaced') : t('Snippet saved'), { action: { label: t('Open'), run: () => go(to.post(id)) } });
}

/** What a snippet holds, with its blanks written in for the text it goes into. */
export async function snippetFor(world: World, snippet: Post, into: Post | undefined, lang: string): Promise<JSONContent[]> {
  await isHere(world, bodyId(snippet, snippet.lang));
  const text = await textIn(world, snippet, snippet.lang, true);
  // One that goes into another of its kind keeps its blanks: they are for whoever uses that.
  return (into?.keptAs ? text! : filled(text!, blanksIn(world, into ?? { authors: [] }, lang))).content ?? [];
}
