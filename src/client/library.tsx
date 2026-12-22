// What every page needs: the library's settings and its live copy.

import * as React from 'react';
import { getSchema, type JSONContent } from '@tiptap/core';
import { MarkdownManager } from '@tiptap/markdown';
import { yXmlFragmentToProseMirrorRootNode } from '@tiptap/y-tiptap';
import type { Node as ProseMirrorNode, Schema } from '@tiptap/pm/model';
import * as Y from 'yjs';

import type { BlockFields } from '../shared/blocks/define.ts';
import { blocksOf } from '../shared/blocks/draw.ts';
import { checkPost, languageName, type CheckedText, type Issue } from '../shared/checks.ts';
import { addressOf, bodyId, hasNews, inLang, isPerson, langsOf, MAIN, OWNER, type Block, type Post, type Release, type SettingsFields, type Space, type Tag } from '../shared/model.ts';
import { may, type Ability, type Permission } from '../shared/may.ts';
import type { AgentState } from '../shared/protocol.ts';
import { markupOf } from '../shared/text/html.ts';
import { openingOf, settle, teachMarkdown, wordsIn } from '../shared/text/markdown.ts';
import { bareNodes } from '../shared/text/nodes.ts';
import { t } from '../shared/words.ts';
import type { Library } from './api.ts';
import { HostProvider, type EditorHost } from './editor/host.ts';
import { Glimpses, type Glimpse } from './glimpses.ts';
import type { GuestRoom } from './guest.ts';
import { knows } from './sync/mend.ts';
import { hueOf, Others, type Other } from './others.ts';
import type { Sync } from './sync/sync.ts';

export interface World {
  library: Library;
  sync: Sync;
  host: EditorHost;
  hostOf: (blocks: BlockFields[]) => EditorHost;
  schema: Schema;
  readMarkdown: (markdown: string) => JSONContent[];
  asMarkdown: (doc: Y.Doc) => string;
  read: (doc: Y.Doc) => ProseMirrorNode;
  glimpses: Glimpses;
  /** Who else is in which text. Nobody that a guest would be told of. */
  others: Others | null;
  /** Set where a guest reads one note, and not the owner everything. */
  guest?: GuestRoom;
}

const WorldContext = React.createContext<World | null>(null);
/** The blocks there are, and what whoever is here may do, can change while everything else stands. */
export function WorldProvider({ value, children }: { value: World; children: React.ReactNode }) {
  const { sync } = value;
  const blocks = React.useSyncExternalStore(sync.subscribe, () => sync.blocks);
  const you = React.useSyncExternalStore(sync.subscribe, () => sync.you ?? null);
  const host = React.useMemo(() => value.hostOf(blocks), [value, blocks]);
  const world = React.useMemo(() => {
    const { may: level, without, spaces, people, faces } = you ?? value.library;
    return { ...value, host, library: { ...value.library, may: level, without, spaces, people, faces } };
  }, [value, host, you]);
  return <WorldContext.Provider value={world}><HostProvider value={world.host}>{children}</HostProvider></WorldContext.Provider>;
}
export function useWorld(): World {
  const world = React.useContext(WorldContext);
  if (!world) throw new Error('No library around this.');
  return world;
}

/** What reads a text here, and what its blocks may ask about. */
export function makeReader(library: Pick<Library, 'songSources' | 'directives' | 'code' | 'previews'>): Pick<World, 'schema' | 'hostOf' | 'read' | 'readMarkdown' | 'asMarkdown'> {
  const songSources = library.songSources.map(({ address, ...source }) => ({ ...source, address: new RegExp(address, 'iu') }));
  const nodes = bareNodes(songSources);
  const schema = getSchema(nodes);
  const read = (given: Y.Doc) => {
    let doc = given;
    // What the reader does not know it deletes, so it is given a copy to do that to.
    if (!knows(schema, given)) Y.applyUpdate(doc = new Y.Doc(), Y.encodeStateAsUpdate(given));
    const fragment = doc.getXmlFragment('default');
    return fragment.length ? yXmlFragmentToProseMirrorRootNode(fragment, schema) : schema.nodes.doc!.createAndFill()!;
  };
  const site = { songSources, markup: markupOf(nodes), previews: library.previews, named: new Set([...Object.keys(library.directives), ...Object.keys(library.code)]) };
  const hostOf = (made: BlockFields[]): EditorHost => {
    const blocks = blocksOf(made, library, songSources);
    return { ...site, blocks, grammar: blocks.grammar, code: blocks.code };
  };
  let markdown: MarkdownManager | null = null;
  const manager = () => {
    if (!markdown) {
      markdown = new MarkdownManager({ extensions: nodes, markedOptions: { gfm: true, breaks: true } });
      teachMarkdown(markdown.instance);
    }
    return markdown;
  };
  const readMarkdown = (text: string) => settle(manager().parse(text).content ?? [], songSources);
  const asMarkdown = (doc: Y.Doc) => manager().serialize(read(doc).toJSON() as JSONContent).trim();
  return { schema, hostOf, read, readMarkdown, asMarkdown };
}

export function makeWorld(library: Library, sync: Sync, reader = makeReader(library)): World {
  return { ...reader, host: reader.hostOf(sync.blocks), library, sync, glimpses: new Glimpses(sync, reader.read), others: new Others(sync) };
}

export const usePosts = (): Post[] => { const { sync } = useWorld(); return React.useSyncExternalStore(sync.subscribe, () => sync.posts); };
export const useTags = (): Tag[] => { const { sync } = useWorld(); return React.useSyncExternalStore(sync.subscribe, () => sync.tags); };
export const useSpaces = (): Space[] => { const { sync } = useWorld(); return React.useSyncExternalStore(sync.subscribe, () => sync.spaces); };
export const useBlocks = (): Block[] => { const { sync } = useWorld(); return React.useSyncExternalStore(sync.subscribe, () => sync.blocks); };
/** The blocks the site of a space draws in a look of its own. */
export function useDraws(space?: string): ReadonlySet<string> {
  const { host } = useWorld();
  const draws = useSpaces().find(({ id }) => id === space)?.draws;
  return React.useMemo(() => new Set([...(draws ?? []), ...(space === MAIN ? host.named : [])]), [draws, space, host.named]);
}
export const useReleases = (): Release[] => { const { sync } = useWorld(); return React.useSyncExternalStore(sync.subscribe, () => sync.releases); };
export const useSettings = (): SettingsFields => { const { sync } = useWorld(); return React.useSyncExternalStore(sync.subscribe, () => sync.settings); };
export const useStatus = () => { const { sync } = useWorld(); return React.useSyncExternalStore(sync.subscribe, () => sync.status); };
export const useTrouble = () => { const { sync } = useWorld(); return React.useSyncExternalStore(sync.subscribe, () => sync.trouble); };
/** Whether a text can be opened to write in: not by a page that would damage it. */
export function useKnows(doc: Y.Doc | undefined): boolean {
  const { schema } = useWorld();
  const old = useTrouble() === 'old';
  return React.useMemo(() => !doc || knows(schema, doc), [doc, schema]) && !old;
}
export const usePost = (id: string) => usePosts().find((post) => post.id === id);

/** What a post is there for. One whose space is not known here stays in. */
export const useKind = (post: Post | undefined): Space['kind'] => useSpaces().find((space) => space.id === post?.space)?.kind ?? 'notes';

/** What whoever is at this screen may do. `whole`: only somebody who is let into every space may. */
export function allows({ library, guest }: World, need: Permission | Ability, whole = false): boolean {
  if (guest) return false;
  const { may: level = 'publish', without = [], spaces = null } = library;
  return may({ may: level, without }, need) && !(whole && spaces);
}
export const useAllows = (need: Permission | Ability, whole = false): boolean => allows(useWorld(), need, whole);

/** By what the log and the margin say of who did something. */
export const isMe = ({ library }: World, by: string): boolean => by === (library.person?.id ?? OWNER);
export const nameOf = ({ library, sync }: World, by: string): string => (isPerson(by) ? library.people?.[by] || (by === OWNER ? sync.settings.name : t('Somebody')) : by);

/** An agent, a guest who goes by any name they like, or somebody else who writes here. `by`: as the log has them. */
export interface Caller { by: string; name: string; guest: boolean }

/** Whose word is waiting on each post: anybody else's, until it is answered or closed. */
export function useWaiting(): ReadonlyMap<string, Caller> {
  const world = useWorld();
  const { sync } = world;
  const remarks = React.useSyncExternalStore(sync.subscribe, () => sync.remarks);
  return React.useMemo(() => {
    const waiting = new Map<string, Caller>();
    for (const first of remarks) {
      if (first.parent || first.closed) continue;
      const last = remarks.reduce((late, remark) => (remark.parent === first.id && remark.createdAt > late.createdAt ? remark : late), first);
      if (!isMe(world, last.by)) waiting.set(first.post, { by: last.by, name: last.guest?.name ?? nameOf(world, last.by), guest: last.guest !== null });
    }
    return waiting;
  }, [remarks, world]);
}

/** Posts somebody wants something for, and who: a yes to publish, an answer, or a look at what was changed. */
export function useNeeds(): ReadonlyMap<string, Caller> {
  const waiting = useWaiting();
  const posts = usePosts();
  return React.useMemo(() => new Map(posts.filter((post) => !post.archivedAt).flatMap((post) => {
    const agent = post.asked?.by ?? (waiting.has(post.id) ? undefined : post.unread?.by[0]);
    const by = agent ? { by: agent, name: agent, guest: false } : waiting.get(post.id);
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

export const NOBODY: AgentState[] = [];

/** The agent at work on this post right now. */
export function usePresence(post: string): string | null {
  const { sync } = useWorld();
  return React.useSyncExternalStore(sync.subscribe, () => {
    for (const { by, post: at, at: when } of sync.presence.values()) if (at === post && Date.now() - when < 20_000) return by;
    return null;
  });
}

const ALONE: Other[] = [];
/** The other people who have a post open, each once. */
export function useOthers(post: string): (Other & { name: string; hue: number })[] {
  const world = useWorld();
  const { others, library } = world;
  const there = React.useSyncExternalStore(others?.subscribe ?? (() => () => undefined), () => others?.in(post) ?? ALONE);
  return React.useMemo(() => [...new Map(there.map((one) => [one.by, one])).values()].map((one) => ({ ...one, name: nameOf(world, one.by), hue: hueOf(one.by, library.people) })), [there, world, library.people]);
}

/** The agents that can answer in the margin of a post, or everywhere when none is given. */
export function useAgents(post?: Post): AgentState[] {
  const { sync, guest } = useWorld();
  const agents = React.useSyncExternalStore(sync.subscribe, () => (guest ? NOBODY : sync.agents));
  return post ? agents.filter(({ spaces }) => !spaces || spaces.includes(post.space)) : agents;
}

export function useNews(post: Post): boolean {
  const { sync } = useWorld();
  return React.useSyncExternalStore(sync.subscribe, () => hasNews(post, sync.revisions));
}

/** Holds a text open for as long as the component is there. */
export function useText(body: string): { doc: Y.Doc } | null {
  const { sync } = useWorld();
  const [text, setText] = React.useState<{ body: string; doc: Y.Doc } | null>(null);
  const epoch = React.useSyncExternalStore(sync.subscribe, () => sync.epoch(body));
  React.useEffect(() => {
    const held = sync.open(body);
    let current = true;
    void held.ready.then(() => { if (current) setText({ body, doc: held.doc }); });
    return () => {
      current = false;
      setText(null);
      // After the editor on it has let go.
      window.setTimeout(held.release, 0);
    };
  }, [sync, body, epoch]);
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
  const epochs = React.useSyncExternalStore(sync.subscribe, () => langsOf(post).map((lang) => sync.epoch(bodyId(post, lang))).join());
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
  }, [sync, host, read, post.id, langs, epochs]);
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

/** The front page of a site. */
export const homeUrl = ({ site, origin: here }: Library, space?: Space) => {
  const post = space?.address || (!space || space.id === MAIN ? site.post : here);
  const { origin } = new URL(post.replaceAll(/[{}]/gu, ''));
  return origin === new URL(here).origin ? `${origin}/read${!space || space.id === MAIN ? '' : `/~${space.id}`}` : origin;
};

/** What readers know a site by. */
export const siteName = ({ sync }: World, id: string): string => (id === MAIN ? '' : sync.spaces.find((space) => space.id === id)?.name) || sync.settings.name;

/** Where readers find a post. */
export const publicUrl = ({ library, sync }: World, post: Post, lang = post.lang) =>
  addressOf(post, lang, sync.spaces.find((space) => space.id === post.space), library.site, library.origin);
