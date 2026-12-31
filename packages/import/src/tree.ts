// Folders of files become notes that lie under one another. A folder and the
// page about it are one note, however the place they come from writes that:
// `Servers.md` beside `Servers/`, `Servers/index.md`, or `Servers/Servers.md`.

import type { Incoming } from './shelf.ts';

export interface Laid {
  /** Null for a folder that nobody wrote a page about. */
  post: Incoming | null;
  title: string;
  under: Laid | null;
}

/** Notion puts an id behind every name. */
const clean = (name: string) => name.replace(/(?<!\s)\s+[0-9a-f]{32}$/u, '').trim();
const cut = (path: string) => { const parts = path.split('/'); return [parts.slice(0, -1).join('/'), parts.at(-1)!] as const; };
const INDEX = /^(?:index|_index|readme)$/iu;

/** Every note after the one it lies under, and otherwise by name. */
export function layOut(posts: readonly Incoming[]): Laid[] {
  const files = posts.map((post) => ({ post, folder: (post.folder ?? '').split('/').filter(Boolean).map(clean), name: clean(post.file ?? '') }));
  // What everything lies in is the way it was packed, not a note.
  const placed = files.filter(({ name }) => name);
  let shared = placed[0]?.folder ?? [];
  for (const { folder } of placed) {
    const apart = shared.findIndex((step, index) => folder[index] !== step);
    if (apart >= 0) shared = shared.slice(0, apart);
  }
  const pages = new Map<string, Incoming>();
  const loose: Incoming[] = [];
  const keep = (path: string, post: Incoming) => {
    if (!path) { loose.push(post); return; }
    // Two of one name stand beside each other.
    let own = path;
    while (pages.has(own)) own += ' ';
    pages.set(own, post);
  };
  const inner: [string, string, Incoming][] = [];
  for (const { post, folder, name } of files) {
    const near = folder.slice(shared.length).join('/');
    const whole = [near, name].filter(Boolean).join('/');
    if (name && near && (INDEX.test(name) || cut(near)[1] === name)) inner.push([near, whole, post]);
    else keep(name ? whole : '', post);
  }
  // From the outside in: a folder may hold a page and a folder of its own name.
  for (const [near, whole, post] of inner.sort(([a], [b]) => a.length - b.length)) keep(pages.has(near) ? whole : near, post);

  const all: Laid[] = [];
  const at = new Map<string, Laid>();
  const put = (path: string): Laid | null => {
    if (!path) return null;
    const known = at.get(path);
    if (known) return known;
    const [folder, name] = cut(path);
    const under = put(folder);
    const post = pages.get(path) ?? null;
    const laid = { post, title: post?.title || name.trim(), under };
    at.set(path, laid);
    all.push(laid);
    return laid;
  };
  for (const post of loose) all.push({ post, title: post.title, under: null });
  for (const path of [...pages.keys()].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))) put(path);
  return all;
}
