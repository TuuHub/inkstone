// A link from one post to another. It is written with the address the other has
// in Inkstone, which stays the same whatever happens to it. Readers are given
// the address it has out there by then: see links.ts on the server.

import type { Node as ProseMirrorNode } from '@tiptap/pm/model';

/** What the address of every post here begins with. */
export const postsAt = (origin: string) => `${origin}/p/`;
export const linkTo = (origin: string, id: string) => postsAt(origin) + id;

export interface PostLink { id: string; /** Only when it asks for one. */ lang: string | null; /** A place in it, with the `#`. */ hash: string }
export function readPostLink(origin: string, address: string): PostLink | null {
  if (!address.startsWith(postsAt(origin))) return null;
  const [, id, lang = null, hash = ''] = address.slice(postsAt(origin).length).match(/^([A-Za-z0-9_-]{6,64})(?:\/([A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*))?\/?(?:\?[^#]*)?(#.*)?$/u) ?? [];
  return id ? { id, lang, hash } : null;
}

/** The posts a text leads to, and where it does so first. */
export function linkedIn(node: ProseMirrorNode, origin: string): Map<string, { from: number; to: number }> {
  const found = new Map<string, { from: number; to: number }>();
  node.descendants((child, pos) => {
    for (const { href, url } of [child.attrs, ...child.marks.map(({ attrs }) => attrs)] as { href?: unknown; url?: unknown }[]) {
      const link = readPostLink(origin, String(href || url || ''));
      if (link && !found.has(link.id)) found.set(link.id, { from: pos, to: pos + child.nodeSize });
    }
  });
  return found;
}
