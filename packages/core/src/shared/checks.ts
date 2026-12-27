// What stands between a post and its readers. The same list is shown while
// writing, told to agents, and run once more by the server before anything goes
// out.

import type { Node as ProseMirrorNode } from '@tiptap/pm/model';

import { behindOf, madeFrom } from './behind.ts';
import type { BlockField } from './blocks/define.ts';
import { answerTo, ownKey, whyNotAnswer } from './fields.ts';
import { inLang, isKeptBack, said, type Post } from './model.ts';
import { forReaders } from '../../../text/src/aside.ts';
import type { Picture } from '../../../text/src/cards.ts';
import { paywallIn } from '../../../text/src/paywall.ts';
import type { DirectiveGrammar } from './text/grammar.ts';
import { owedIn, owesWords } from './text/owed.ts';
import { linkedIn } from './text/posts.ts';
import { findProblems } from './text/problems.ts';
import { readsLike } from './text/reads.ts';
import { locale, t } from './words.ts';

export interface Issue {
  /** `stop` keeps the post from going out; `warn` is worth a look. */
  level: 'stop' | 'warn';
  message: string;
  lang: string;
  /** The property to open, when it is one. */
  field?: string;
  /** Where in the text, when it is there. */
  at?: { from: number; to: number };
}

export interface CheckedText {
  lang: string;
  node: ProseMirrorNode;
  opening: string;
}

export const isEmpty = (node: ProseMirrorNode) =>
  node.childCount === 0 || (node.childCount === 1 && node.firstChild!.isTextblock && node.firstChild!.content.size === 0);
/** What is said in it, without what is written for machines. */
export const wordsOf = (node: ProseMirrorNode): string => {
  const words: string[] = [];
  node.descendants((child) => { if (child.isText && !child.marks.some(({ type }) => type.name === 'code')) words.push(child.text!); return child.type.name !== 'codeBlock'; });
  return words.join('\n');
};
/** Search results give a Han character the room of two letters. */
const room = (text: string) => [...text].reduce((sum, letter) => sum + (/[\u2E80-\u9FFF\uAC00-\uD7A3\uF900-\uFAFF\uFF00-\uFFEF\u3000-\u303F]/u.test(letter) ? 2 : 1), 0);
export const TITLE_ROOM = 60;
export const DESCRIPTION_ROOM = 160;
export { room };

export function checkPost(post: Post, texts: CheckedText[], grammar: DirectiveGrammar, fields: BlockField[] = [], library?: { origin: string; /** Those that posts here come in. */ languages: string[]; /** Undefined where nobody here can tell. */ posts: (id: string) => Pick<Post, 'live'> | null | undefined }): Issue[] {
  const issues: Issue[] = [];
  const say = (level: Issue['level'], lang: string, message: string, more: Partial<Issue> = {}) => { issues.push({ level, lang, message, ...more }); };

  if (!post.slug) say('stop', post.lang, t('No address'), { field: 'slug' });
  if (post.featured && post.visibility !== 'public') say('warn', post.lang, post.visibility === 'page' ? t('Pinned, but a page') : t('Pinned, but unlisted'), { field: 'visibility' });
  for (const field of fields) {
    const answer = answerTo(post, field.key);
    const message = answer.trim() ? whyNotAnswer(field, answer) : field.required && !field.start && field.type !== 'switch' ? t('{key} is empty', { key: field.label || field.key }) : null;
    if (message) say('stop', post.lang, message, { field: ownKey(field.key) });
  }

  // A translation leads to the same posts, and what is said of them once is enough.
  const told = new Set<string>();
  // Whoever may not read on in one language could in another.
  const walled = texts.find(({ lang, node }) => !(lang !== post.lang && isKeptBack(post, lang)) && paywallIn(node) >= 0)?.lang;
  for (const { lang, node: written, opening } of texts) {
    const main = lang === post.lang;
    // What readers do not get cannot be wrong for them.
    const { node, back } = forReaders(written);
    const add: typeof say = (level, of, message, { at, ...more } = {}) => say(level, of, message, at ? { ...more, at: { from: back(at.from), to: back(at.to, -1) } } : more);
    const empty = isEmpty(node);
    if (!main && (empty || isKeptBack(post, lang))) continue;
    const name = (message: string) => (main ? message : t('{language}: {message}', { language: languageName(lang), message }));
    if (!inLang(post, 'title', lang).trim()) add('stop', lang, name(t('No title')), { field: 'title' });
    if (empty) add('stop', lang, name(t('No text')));
    else if (walled !== undefined && paywallIn(node) < 0) add('stop', lang, name(t('No paywall, but there is one in {language}', { language: languageName(walled) })), { at: { from: 0, to: 0 } });
    const original = main ? undefined : texts.find((other) => other.lang === post.lang)?.node;
    if (original && behindOf(madeFrom(post, lang), post.title, original)) add('warn', lang, name(t('The original has changed')));
    const like = library ? readsLike([...library.languages, lang], `${inLang(post, 'title', lang)}\n${wordsOf(node)}`) : null;
    // Which language is the original is not asked any more once there is another version.
    const alone = texts.every((other) => other.lang === lang || isEmpty(forReaders(other.node).node));
    if (like !== null && like !== lang) add('warn', lang, main ? t('Reads like {language}, not {other}', { language: languageName(like), other: languageName(lang) }) : name(t('Reads like {language}', { language: languageName(like) })), alone ? { field: 'lang' } : { at: { from: 0, to: 0 } });

    for (const { from, to, message } of findProblems(node, grammar)) add('stop', lang, name(message), { at: { from, to } });
    const bare: { from: number; to: number }[] = [];
    node.descendants((child, pos) => {
      const at = { from: pos, to: pos + child.nodeSize };
      if (child.type.name === 'music' && !child.attrs.id) add('stop', lang, name(t('A song is not chosen')), { at });
      const { name: type } = child.type;
      const pictures = type === 'gallery' ? child.attrs.pictures as Picture[] : type === 'figure' ? [child.attrs as Picture] : [];
      if ([child.attrs.src, child.attrs.poster, child.attrs.cover, child.attrs.image, ...pictures.map(({ src }) => src)].some((src) => /^(?:blob|data|local):/u.test(String(src ?? '')))) add('stop', lang, name(t('A file is still uploading')), { at });
      // What a caption says about one picture it says for whoever cannot see it.
      else for (const picture of pictures) if (!picture.alt && !picture.said && !(type === 'figure' && child.content.size)) bare.push(at);
      if (type === 'gallery' && !pictures.length) add('stop', lang, name(t('A gallery has no pictures')), { at });
      if (type === 'button' && !child.attrs.href) add('stop', lang, name(t('A button has no link')), { at });
      if (type === 'button' && !child.content.size) add('stop', lang, name(t('A button has no text')), { at });
      if ((type === 'bookmark' && !child.attrs.url) || (/^(?:video|audio|file|embed|widget|figure)$/u.test(type) && !child.attrs.src)) add('stop', lang, name(t('A block is not filled in')), { at });
      return !child.isTextblock;
    });
    const owed = owedIn(node);
    const owes = owed.length + owesWords(inLang(post, 'title', lang)).length;
    if (owes) add('warn', lang, name(t('{n} placeholder left|{n} placeholders left', { n: owes })), owed.length ? { at: owed[0] } : { field: 'title' });
    if (bare.length) add('warn', lang, name(t('{n} picture has no alt text|{n} pictures have no alt text', { n: bare.length })), { at: bare[0] });

    const waiting = library ? [...linkedIn(node, library.origin)].filter(([id]) => { const other = id === post.id ? undefined : library.posts(id); return !told.has(id) && other !== undefined && !other?.live; }) : [];
    for (const [id] of waiting) told.add(id);
    if (waiting.length) add('warn', lang, name(t('{n} linked post is not published|{n} linked posts are not published', { n: waiting.length })), { at: waiting[0]![1] });

    if (post.visibility !== 'unlisted' && !post.noindex) {
      const { title, description } = said(post, lang, opening);
      if (room(title) > TITLE_ROOM) add('warn', lang, name(t('Title too long')), { field: 'seoTitle' });
      if (!inLang(post, 'seoDescription', lang) && !inLang(post, 'excerpt', lang)) add('warn', lang, name(t('No excerpt')), { field: 'excerpt' });
      else if (room(description) > DESCRIPTION_ROOM) add('warn', lang, name(t('Description too long')), { field: 'seoDescription' });
    }
  }
  return issues.sort((a, b) => Number(a.level === 'warn') - Number(b.level === 'warn'));
}

const NAMES = typeof Intl === 'object' ? new Intl.DisplayNames([locale], { type: 'language' }) : null;
/** What a language is called in the language of the interface. */
export const languageName = (lang: string) => (NAMES?.of(lang) ?? lang).replace(/语$/u, '文');
