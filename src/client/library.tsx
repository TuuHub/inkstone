// What every page needs: the library's settings and its live copy.

import * as React from 'react';
import { getSchema } from '@tiptap/core';
import { yXmlFragmentToProseMirrorRootNode } from '@tiptap/y-tiptap';
import type { Node as ProseMirrorNode, Schema } from '@tiptap/pm/model';
import type * as Y from 'yjs';

import { checkPost, languageName, type CheckedText, type Issue } from '../shared/checks.ts';
import { addressOf, bodyId, hasNews, inLang, langsOf, type Post, type Release, type SettingsFields, type Space, type Tag } from '../shared/model.ts';
import { grammarFor } from '../shared/text/grammar.ts';
import { openingOf, wordsIn } from '../shared/text/markdown.ts';
import { bareNodes } from '../shared/text/nodes.ts';
import { t } from '../shared/words.ts';
import type { Library } from './api.ts';
import type { EditorHost } from './editor/host.ts';
import { Glimpses, type Glimpse } from './glimpses.ts';
import type { Sync } from './sync/sync.ts';

export interface World {
  library: Library;
  sync: Sync;
  host: EditorHost;
  schema: Schema;
  read: (doc: Y.Doc) => ProseMirrorNode;
  glimpses: Glimpses;
}

const WorldContext = React.createContext<World | null>(null);
export const WorldProvider = WorldContext.Provider;
export function useWorld(): World {
  const world = React.useContext(WorldContext);
  if (!world) throw new Error('No library around this.');
  return world;
}

export function makeWorld(library: Library, sync: Sync): World {
  const songSources = library.songSources.map(({ address, ...source }) => ({ ...source, address: new RegExp(address, 'iu') }));
  const schema = getSchema(bareNodes(songSources));
  const read = (doc: Y.Doc) => {
    const fragment = doc.getXmlFragment('default');
    return fragment.length ? yXmlFragmentToProseMirrorRootNode(fragment, schema) : schema.nodes.doc!.createAndFill()!;
  };
  return {
    library,
    sync,
    schema,
    host: { songSources, grammar: grammarFor(library.directives, songSources), code: library.code, previews: library.previews },
    read,
    glimpses: new Glimpses(sync, read),
  };
}

export const usePosts = (): Post[] => { const { sync } = useWorld(); return React.useSyncExternalStore(sync.subscribe, () => sync.posts); };
export const useTags = (): Tag[] => { const { sync } = useWorld(); return React.useSyncExternalStore(sync.subscribe, () => sync.tags); };
export const useSpaces = (): Space[] => { const { sync } = useWorld(); return React.useSyncExternalStore(sync.subscribe, () => sync.spaces); };
export const useReleases = (): Release[] => { const { sync } = useWorld(); return React.useSyncExternalStore(sync.subscribe, () => sync.releases); };
export const useSettings = (): SettingsFields => { const { sync } = useWorld(); return React.useSyncExternalStore(sync.subscribe, () => sync.settings); };
export const useStatus = () => { const { sync } = useWorld(); return React.useSyncExternalStore(sync.subscribe, () => sync.status); };
export const usePost = (id: string) => usePosts().find((post) => post.id === id);

/** What a post is there for. One whose space is not known here stays in. */
export const useKind = (post: Post | undefined): Space['kind'] => useSpaces().find((space) => space.id === post?.space)?.kind ?? 'notes';

/** Whose word is waiting on each post: an agent's, until the owner answers it or closes it. */
export function useWaiting(): ReadonlyMap<string, string> {
  const { sync } = useWorld();
  const remarks = React.useSyncExternalStore(sync.subscribe, () => sync.remarks);
  return React.useMemo(() => {
    const waiting = new Map<string, string>();
    for (const first of remarks) {
      if (first.parent || first.closed) continue;
      const last = remarks.reduce((late, remark) => (remark.parent === first.id && remark.createdAt > late.createdAt ? remark : late), first);
      if (last.by !== 'owner') waiting.set(first.post, last.by);
    }
    return waiting;
  }, [remarks]);
}

/** Posts an agent wants something for, and which agent: a yes to publish, an answer, or a look at what it changed. */
export function useNeeds(): ReadonlyMap<string, string> {
  const waiting = useWaiting();
  const posts = usePosts();
  return React.useMemo(() => new Map(posts.filter((post) => !post.archivedAt).flatMap((post) => {
    const by = post.asked?.by ?? waiting.get(post.id) ?? post.unread?.by[0];
    return by ? [[post.id, by] as const] : [];
  })), [posts, waiting]);
}

export function useLastRelease(post: string): Release | undefined {
  return useReleases().filter((release) => release.post === post).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
}

/** How each text begins, its first picture and its length, by the text's id. */
export function useGlimpses(): Record<string, Glimpse> {
  const { glimpses } = useWorld();
  return React.useSyncExternalStore(glimpses.subscribe, () => glimpses.seen);
}

/** The agent at work on this post right now. */
export function usePresence(post: string): string | null {
  const { sync } = useWorld();
  return React.useSyncExternalStore(sync.subscribe, () => {
    for (const { by, post: at, at: when } of sync.presence.values()) if (at === post && Date.now() - when < 20_000) return by;
    return null;
  });
}

export function useNews(post: Post): boolean {
  const { sync } = useWorld();
  return React.useSyncExternalStore(sync.subscribe, () => hasNews(post, sync.revisions));
}

/** Holds a text open for as long as the component is there. */
export function useText(body: string): { doc: Y.Doc } | null {
  const { sync } = useWorld();
  const [text, setText] = React.useState<{ body: string; doc: Y.Doc } | null>(null);
  React.useEffect(() => {
    const held = sync.open(body);
    let current = true;
    void held.ready.then(() => { if (current) setText({ body, doc: held.doc }); });
    return () => {
      current = false;
      // After the editor on it has let go.
      window.setTimeout(held.release, 0);
    };
  }, [sync, body]);
  return text?.body === body ? text : null;
}

export interface Reading { issues: Issue[]; texts: Record<string, { words: number; opening: string; empty: boolean }> }
const NOTHING: Reading = { issues: [], texts: {} };

/** Every language of a post, read and checked again a moment after each change. */
export function useReading(post: Post): Reading {
  const { sync, host, read } = useWorld();
  const [reading, setReading] = React.useState<Reading>(NOTHING);
  const latest = React.useRef(post);
  React.useLayoutEffect(() => { latest.current = post; });
  const again = React.useRef<() => void>(() => undefined);
  const langs = langsOf(post).join(',');
  React.useEffect(() => {
    const open = langs.split(',').map((lang) => ({ lang, held: sync.open(bodyId(latest.current, lang)) }));
    let timer = 0;
    let gone = false;
    const look = () => {
      if (gone) return;
      const texts: CheckedText[] = open.map(({ lang, held }) => {
        const node = read(held.doc);
        return { lang, node, opening: openingOf(node) };
      });
      setReading({
        issues: checkPost(latest.current, texts, host.grammar),
        texts: Object.fromEntries(texts.map(({ lang, node, opening }) => [lang, {
          words: wordsIn(node), opening, empty: node.textContent === '' && node.childCount <= 1 && !node.firstChild?.isAtom,
        }])),
      });
    };
    const soon = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(look, 250);
    };
    again.current = soon;
    for (const { held } of open) held.doc.on('update', soon);
    void Promise.all(open.map(({ held }) => held.ready)).then(look);
    return () => {
      gone = true;
      window.clearTimeout(timer);
      for (const { held } of open) {
        held.doc.off('update', soon);
        held.release();
      }
    };
  }, [sync, host, read, post.id, langs]);
  React.useEffect(() => again.current(), [post]);
  return reading;
}

export const titleOf = (post: Post, lang = post.lang) => inLang(post, 'title', lang).trim() || (lang === post.lang ? '' : post.title.trim()) || t('Untitled');
/** 中文 / English: each language by its own name. */
export const ownName = (lang: string) => {
  const name = new Intl.DisplayNames([lang], { type: 'language' }).of(lang) ?? lang;
  return name.charAt(0).toUpperCase() + name.slice(1);
};
export { languageName };

/** The front page of the site. */
export const homeUrl = (library: Library) => {
  const { origin } = new URL(library.site.post.replaceAll(/[{}]/gu, ''));
  return origin === new URL(library.origin).origin ? `${origin}/read` : origin;
};

/** Where readers find a post. */
export const publicUrl = ({ library, sync }: World, post: Post, lang = post.lang) =>
  addressOf(post, lang, sync.spaces.find((space) => space.id === post.space), library.site, library.origin);
