// What a text names: another post by the name of its file, and a file that came
// along by the way to it.

import { slugify } from './names.ts';
import type { Incoming } from './shelf.ts';
import { CODE } from './spelled.ts';

/** Code is what it is: `[[ -f x ]]` in it is no link. */
export function besidesCode(text: string, change: (part: string) => string): string {
  let last = 0;
  let out = '';
  for (const { 0: code, index } of text.matchAll(CODE)) { out += change(text.slice(last, index)) + code; last = index + code.length; }
  return out + change(text.slice(last));
}

/** A link that names a file and not an address: `[[Name]]` in Obsidian, `ref` in Hugo and others of their kind. */
export const BY_NAME = 'named:';

const decoded = (path: string) => { try { return decodeURIComponent(path); } catch { return path; } };
/** `../a/./b`, seen from a folder. */
function from(folder: string, path: string): string {
  const steps: string[] = [];
  for (const step of (path.startsWith('/') ? path : `${folder}/${path}`).split('/')) {
    if (step === '..') steps.pop();
    else if (step && step !== '.') steps.push(step);
  }
  return steps.join('/');
}

/** Finds the post that a link in another one names, and the part of it behind a `#`. */
export function finderIn(posts: readonly Incoming[]): (name: string, folder?: string) => { post: Incoming; part: string } | null {
  const files: { path: string; post: Incoming }[] = [];
  const byTitle = new Map<string, Incoming>();
  const bySlug = new Map<string, Incoming>();
  const keep = (map: Map<string, Incoming>, name: string, post: Incoming) => { if (name && !map.has(name)) map.set(name, post); };
  for (const post of posts) {
    if (post.file) files.push({ path: [post.folder, post.file].filter(Boolean).join('/').toLowerCase(), post });
    keep(byTitle, post.title.toLowerCase(), post);
    keep(bySlug, post.slug, post);
    keep(bySlug, slugify(post.slug || post.title), post);
  }
  const plain = (text: string) => text.toLowerCase().replace(/\/$/u, '').replace(/\.(?:mdx?|markdown|html?)$/u, '');
  const ends = (whole: string, end: string) => whole === end || whole.endsWith(`/${end}`);
  return (name, folder = '') => {
    const [to = '', part = ''] = name.split(/#(.*)/su);
    const path = decoded(to);
    const near = plain(from(folder, path));
    const far = plain(path).replace(/^(?:\.*\/)+/u, '');
    const last = far.split('/').at(-1)!;
    const file = far && (files.find((one) => one.path === near || one.path === `${near}/index`)
      ?? files.find((one) => ends(one.path, far) || ends(one.path, `${far}/index`)) ?? files.find((one) => ends(one.path, last)));
    const post = (file || undefined)?.post ?? byTitle.get(far) ?? bySlug.get(last);
    // `#^` names a line, which has no address.
    return post ? { post, part: part.startsWith('^') ? '' : part } : null;
  };
}

/** Markdown whose links to other files lead where `to` says. One that leads nowhere is its words alone, or stays when it named a file that may be there. */
export const relink = (markdown: string, to: (name: string) => string | null): string => besidesCode(markdown, (part) => part.replace(/(?<!!)\[((?:[^[\]\\\n]|\\.)*)\]\((?:<([^>\n]+)>|([^\s)<]+))\)/gu, (all, said: string, held?: string, plain?: string) => {
  const name = (held ?? plain)!;
  if (name.startsWith(BY_NAME)) { const found = to(name.slice(BY_NAME.length)); return found ? `[${said}](${found})` : said; }
  if (/^[a-z][\w+.-]*:|^[/#]/iu.test(name) || !/\.(?:mdx?|markdown)(?:#|$)/iu.test(name)) return all;
  const found = to(name);
  return found ? `[${said}](${found})` : all;
}));

/**
 * The file that came along which an address in a text means, by its path in `files`. `folder` is that of the text; with
 * null the address is a path of the old site, and then the name of a file alone does not make it the same one.
 */
export function fileFor(files: ReadonlyMap<string, Blob>, address: string, folder: string | null = ''): string | null {
  const near = from(folder ?? '', decoded(address.split(/[?#]/u)[0]!).normalize('NFC'));
  if (files.has(near)) return near;
  if (folder === null) {
    // Somebody may have picked all the uploads, or just a folder within them.
    let best = '';
    for (const key of files.keys()) {
      if (key.endsWith(`/${near}`)) return key;
      if (key.length > best.length && key.includes('/') && near.endsWith(`/${key}`)) best = key;
    }
    return best || null;
  }
  const all = [...files.keys()];
  // Named from the post, from a public folder, or by its name alone.
  const name = near.split('/').at(-1)!;
  return all.find((key) => key.endsWith(`/${near}`)) ?? all.find((key) => key.split('/').at(-1) === name) ?? null;
}
