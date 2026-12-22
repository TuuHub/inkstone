// What stands between a post and its readers. The same list is shown while
// writing, told to agents, and run once more by the server before anything goes
// out.

import type { Node as ProseMirrorNode } from '@tiptap/pm/model';

import { inLang, said, type Post } from './model.ts';
import type { DirectiveGrammar } from './text/grammar.ts';
import { findProblems } from './text/problems.ts';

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

const isEmpty = (node: ProseMirrorNode) =>
  node.childCount === 0 || (node.childCount === 1 && node.firstChild!.isTextblock && node.firstChild!.content.size === 0);
/** Search results give a Han character the room of two letters. */
const room = (text: string) => [...text].reduce((sum, letter) => sum + (/[\u2E80-\u9FFF\uAC00-\uD7A3\uF900-\uFAFF\uFF00-\uFFEF\u3000-\u303F]/u.test(letter) ? 2 : 1), 0);
export const TITLE_ROOM = 60;
export const DESCRIPTION_ROOM = 160;
export { room };

export function checkPost(post: Post, texts: CheckedText[], grammar: DirectiveGrammar): Issue[] {
  const issues: Issue[] = [];
  const add = (level: Issue['level'], lang: string, message: string, more: Partial<Issue> = {}) => issues.push({ level, lang, message, ...more });

  if (!post.slug) add('stop', post.lang, '还没有网址', { field: 'slug' });
  if (post.featured && post.visibility === 'unlisted') add('warn', post.lang, '置顶的文章不公开，列表里不会出现', { field: 'visibility' });

  for (const { lang, node, opening } of texts) {
    const main = lang === post.lang;
    const empty = isEmpty(node);
    if (!main && empty) continue;
    const name = main ? '' : `${languageName(lang)}：`;
    if (!inLang(post, 'title', lang).trim()) add('stop', lang, `${name}还没有标题`, { field: 'title' });
    if (empty) add('stop', lang, `${name}正文是空的`);

    for (const { from, to, message } of findProblems(node, grammar)) add('stop', lang, `${name}${message}`, { at: { from, to } });
    node.descendants((child, pos) => {
      const at = { from: pos, to: pos + child.nodeSize };
      if (child.type.name === 'music' && !child.attrs.id) add('stop', lang, `${name}有一处还没选歌`, { at });
      if (child.type.name === 'figure') {
        if (/^(?:blob|data|local):/u.test(String(child.attrs.src))) add('stop', lang, `${name}有图片还没传完`, { at });
        else if (!child.attrs.alt && child.content.size === 0) add('warn', lang, `${name}有图片没写说明，读屏和搜索引擎不知道它是什么`, { at });
        return false;
      }
      return !child.isTextblock;
    });

    if (post.visibility === 'public' && !post.noindex) {
      const { title, description } = said(post, lang, opening);
      if (room(title) > TITLE_ROOM) add('warn', lang, `${name}搜索结果里标题会被截断`, { field: 'seoTitle' });
      if (!inLang(post, 'seoDescription', lang) && !inLang(post, 'excerpt', lang)) add('warn', lang, `${name}没写摘要，搜索结果会用正文开头`, { field: 'excerpt' });
      else if (room(description) > DESCRIPTION_ROOM) add('warn', lang, `${name}搜索结果里描述会被截断`, { field: 'seoDescription' });
    }
  }
  return issues.sort((a, b) => Number(a.level === 'warn') - Number(b.level === 'warn'));
}

const NAMES = typeof Intl === 'object' ? new Intl.DisplayNames(['zh'], { type: 'language' }) : null;
/** What a language is called by the people who read it here: 中文, 英语. */
export const languageName = (lang: string) => NAMES?.of(lang) ?? lang;
