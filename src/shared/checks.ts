// What stands between a post and its readers. The same list is shown while
// writing, told to agents, and run once more by the server before anything goes
// out.

import type { Node as ProseMirrorNode } from '@tiptap/pm/model';

import { inLang, said, type Post } from './model.ts';
import type { Picture } from './text/cards.ts';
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

  if (!post.slug) add('stop', post.lang, '没有网址', { field: 'slug' });
  if (post.featured && post.visibility === 'unlisted') add('warn', post.lang, '置顶了，但不公开', { field: 'visibility' });

  for (const { lang, node, opening } of texts) {
    const main = lang === post.lang;
    const empty = isEmpty(node);
    if (!main && empty) continue;
    const name = main ? '' : `${languageName(lang)}：`;
    if (!inLang(post, 'title', lang).trim()) add('stop', lang, `${name}没有标题`, { field: 'title' });
    if (empty) add('stop', lang, `${name}没有正文`);

    for (const { from, to, message } of findProblems(node, grammar)) add('stop', lang, `${name}${message}`, { at: { from, to } });
    const bare: { from: number; to: number }[] = [];
    node.descendants((child, pos) => {
      const at = { from: pos, to: pos + child.nodeSize };
      if (child.type.name === 'music' && !child.attrs.id) add('stop', lang, `${name}有音乐没选歌`, { at });
      const { name: type } = child.type;
      const pictures = type === 'gallery' ? child.attrs.pictures as Picture[] : type === 'figure' ? [child.attrs as Picture] : [];
      if ([child.attrs.src, child.attrs.poster, child.attrs.cover, child.attrs.image, ...pictures.map(({ src }) => src)].some((src) => /^(?:blob|data|local):/u.test(String(src ?? '')))) add('stop', lang, `${name}文件还没传完`, { at });
      // What a caption says about one picture it says for whoever cannot see it.
      else for (const picture of pictures) if (!picture.alt && !(type === 'figure' && child.content.size)) bare.push(at);
      if (type === 'gallery' && !pictures.length) add('stop', lang, `${name}图集没有图片`, { at });
      if (type === 'button' && !child.attrs.href) add('stop', lang, `${name}按钮没有链接`, { at });
      if (type === 'button' && !child.content.size) add('stop', lang, `${name}按钮没有文字`, { at });
      if ((type === 'bookmark' && !child.attrs.url) || (/^(?:video|audio|embed|figure)$/u.test(type) && !child.attrs.src)) add('stop', lang, `${name}有一块没填内容`, { at });
      return !child.isTextblock;
    });
    if (bare.length) add('warn', lang, `${name}${bare.length} 张图没有替代文字`, { at: bare[0] });

    if (post.visibility === 'public' && !post.noindex) {
      const { title, description } = said(post, lang, opening);
      if (room(title) > TITLE_ROOM) add('warn', lang, `${name}标题过长`, { field: 'seoTitle' });
      if (!inLang(post, 'seoDescription', lang) && !inLang(post, 'excerpt', lang)) add('warn', lang, `${name}没有摘要`, { field: 'excerpt' });
      else if (room(description) > DESCRIPTION_ROOM) add('warn', lang, `${name}描述过长`, { field: 'seoDescription' });
    }
  }
  return issues.sort((a, b) => Number(a.level === 'warn') - Number(b.level === 'warn'));
}

const NAMES = typeof Intl === 'object' ? new Intl.DisplayNames(['zh'], { type: 'language' }) : null;
/** What a language is called by the people who read it here: 中文, 英文. */
export const languageName = (lang: string) => (NAMES?.of(lang) ?? lang).replace(/语$/u, '文');
