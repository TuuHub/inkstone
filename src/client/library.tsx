// What every page needs: the library's settings and its live copy.

import * as React from 'react';
import { getSchema, type JSONContent } from '@tiptap/core';
import { MarkdownManager } from '@tiptap/markdown';
import { yXmlFragmentToProseMirrorRootNode } from '@tiptap/y-tiptap';
import type { Node as ProseMirrorNode, Schema } from '@tiptap/pm/model';
import * as Y from 'yjs';

import type { BlockFields } from '#core/shared/blocks/define.ts';
import { blocksOf } from '#core/shared/blocks/draw.ts';
import { fieldsOf } from '#core/shared/fields.ts';
import { drawsWith, placesOf } from '#core/shared/says.ts';
import { behindOf, madeFrom, marksOf, type Behind } from '#core/shared/behind.ts';
import { checkPost, languageName, type CheckedText, type Issue } from '#core/shared/checks.ts';
import { addressOf, bodyId, dayOf, hasNews, inLang, isLent, isPerson, langsOf, MAIN, NEW_SPACE, OWNER, type Block, type KeptAs, type Post, type Release, type SettingsFields, type Space, type SpaceFields, type Tag } from '#core/shared/model.ts';
import { may, mayAt, mayIn, maySome, type Ability, type Permission } from '#core/shared/may.ts';
import type { AgentState } from '#core/shared/protocol.ts';
import { markupOf } from '#text/html.ts';
import { openingOf, settle, teachMarkdown, wordsIn } from '#text/markdown.ts';
import { bareNodes } from '#core/shared/text/nodes.ts';
import { paywallIn } from '#text/paywall.ts';
import { keepWords } from '#text/spell.ts';
import { calledIn } from '#core/shared/templates.ts';
import { locale, t } from '#core/shared/words.ts';
import { beforeAsking, type Library } from './api.ts';
import { HostProvider, type EditorHost } from './editor/host.ts';
import { Glimpses, type Glimpse } from './glimpses.ts';
import type { GuestRoom } from './guest.ts';
import { knows } from './sync/mend.ts';
import { hueOf, Others, type Other } from './others.ts';
import type { Sync, Trouble } from './sync/sync.ts';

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
    const { may: level, without, spaces, places, people, faces, asks } = you ?? value.library;
    return { ...value, host, library: { ...value.library, may: level, without, spaces, places, people, faces, asks } };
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
      keepWords(markdown);
    }
    return markdown;
  };
  const readMarkdown = (text: string) => settle(manager().parse(text).content ?? [], songSources);
  const asMarkdown = (doc: Y.Doc) => manager().serialize(read(doc).toJSON() as JSONContent).trim();
  return { schema, hostOf, read, readMarkdown, asMarkdown };
}

export function makeWorld(library: Library, sync: Sync, reader = makeReader(library)): World {
  // Whatever the server is asked for, it is to know what was just written.
  beforeAsking(() => sync.hurry());
  return { ...reader, host: reader.hostOf(sync.blocks), library, sync, glimpses: new Glimpses(sync, reader.read), others: new Others(sync) };
}

export const useAllPosts = (): Post[] => { const { sync } = useWorld(); return React.useSyncExternalStore(sync.subscribe, () => sync.posts); };
/** Each list by itself, gathered once for all who ask. */
const sorted = new WeakMap<Post[], Record<KeptAs | 'posts', Post[]>>();
export function postsOf(all: Post[], as: KeptAs | 'posts' = 'posts'): Post[] {
  let parts = sorted.get(all);
  if (!parts) {
    const named = (kept: KeptAs) => all.filter(({ keptAs }) => keptAs === kept).sort((a, b) => a.title.localeCompare(b.title, locale));
    sorted.set(all, parts = { posts: all.some(({ keptAs }) => keptAs) ? all.filter(({ keptAs }) => !keptAs) : all, template: named('template'), snippet: named('snippet') });
  }
  return parts[as];
}
export const usePosts = (): Post[] => postsOf(useAllPosts());
/** What is kept to be used again, by name. It is in no list of posts. */
export const useKeptPosts = (as: KeptAs): Post[] => postsOf(useAllPosts(), as);
export const useTags = (): Tag[] => { const { sync } = useWorld(); return React.useSyncExternalStore(sync.subscribe, () => sync.tags); };
export const useSpaces = (): Space[] => { const { sync } = useWorld(); return React.useSyncExternalStore(sync.subscribe, () => sync.spaces); };
export const useBlocks = (): Block[] => { const { sync } = useWorld(); return React.useSyncExternalStore(sync.subscribe, () => sync.blocks); };
/** The blocks the site of a space draws in a look of its own. */
export function useDraws(space?: string): ReadonlySet<string> {
  const { host } = useWorld();
  const it = useSpaces().find(({ id }) => id === space);
  return React.useMemo(() => new Set([...(it ? drawsWith(it) : []), ...(space === MAIN ? host.named : [])]), [it, space, host.named]);
}
export const useReleases = (): Release[] => { const { sync } = useWorld(); return React.useSyncExternalStore(sync.subscribe, () => sync.releases); };
export const useSettings = (): SettingsFields => { const { sync } = useWorld(); return React.useSyncExternalStore(sync.subscribe, () => sync.settings); };
export const useStatus = () => { const { sync } = useWorld(); return React.useSyncExternalStore(sync.subscribe, () => sync.status); };
export const useTrouble = () => { const { sync } = useWorld(); return React.useSyncExternalStore(sync.subscribe, () => sync.trouble); };
export const useKeptAt = () => { const { sync } = useWorld(); return React.useSyncExternalStore(sync.subscribe, () => sync.safety); };
/** What has to be heard at once: something is not saved where it should be. */
export function useAlarm(): Trouble | null {
  const kept = useKeptAt();
  const trouble = useTrouble();
  return kept === 'unkept' || kept === 'stuck' ? kept : trouble === 'old' ? 'old' : null;
}
/** A line that drops and is back at once is no news. */
const OFFLINE_AFTER_MS = 4000;
export function useOffline(): boolean {
  const off = useStatus() === 'offline';
  const [long, setLong] = React.useState(false);
  React.useEffect(() => {
    if (!off) { setLong(false); return undefined; }
    const timer = window.setTimeout(() => setLong(true), OFFLINE_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [off]);
  return off && long;
}
/** Whether a text can be opened to write in: not by a page that would damage it. */
export function useKnows(doc: Y.Doc | undefined): boolean {
  const { schema } = useWorld();
  const old = useTrouble() === 'old';
  return React.useMemo(() => !doc || knows(schema, doc), [doc, schema]) && !old;
}
export const usePost = (id: string) => useAllPosts().find((post) => post.id === id);

/** What is kept to be used again goes nowhere from where it is, and nobody asks how far along it is. */
const KEEP: SpaceFields = { ...NEW_SPACE, sort: 'date', steps: false };
export const roomOf = ({ sync }: World, post: Post): SpaceFields => (post.keptAs ? KEEP : sync.spaces.find((space) => space.id === post.space) ?? NEW_SPACE);
/** What a post is there for, and how it is kept. One whose space is not known here stays in. */
export const useRoom = (post: Post | undefined): SpaceFields => { const room = useSpaces().find((space) => space.id === post?.space) ?? NEW_SPACE; return post?.keptAs ? KEEP : room; };
export const useKind = (post: Post | undefined): Space['kind'] => useRoom(post).kind;

/** What the site of a post asks of it besides. */
export const useFields = (post: Post) => fieldsOf(useSpaces().find((space) => space.id === post.space));

/**
 * What whoever is at this screen may do: in a space, by its id, or with a post.
 * `'all'`: what takes somebody who is let into every space. Left out: whether
 * there is anywhere that they may.
 */
export function allows({ library, guest }: World, need: Permission | Ability, where?: string | Post): boolean {
  if (guest) return false;
  const { may: level = 'publish', without = [], spaces = null, places = {} } = library;
  const reach = { may: level, without, spaces, places };
  if (where === undefined) return maySome(reach, need);
  if (where === 'all') return spaces === null && may(reach, need);
  return typeof where === 'string' ? !isLent(where) && mayIn(reach, need, where) : mayAt(reach, need, where);
}
export const useAllows = (need: Permission | Ability, where?: string | Post): boolean => allows(useWorld(), need, where);

/** By what the log and the margin say of who did something. */
export const isMe = ({ library }: World, by: string): boolean => by === (library.person?.id ?? OWNER);
export const nameOf = ({ library, sync }: World, by: string): string => (isPerson(by) ? library.people?.[by] || (by === OWNER ? sync.settings.name : t('Somebody')) : by);

/** One clock for all: a long list has a day in every row, and each with a clock of its own is slow to leave. */
const ticked = new Set<() => void>();
const told = () => { for (const listener of ticked) listener(); };
let clock = 0;
const tick = (listener: () => void) => {
  // React may hand the same one over twice.
  const own = () => listener();
  if (!ticked.size) { clock = window.setInterval(told, 60_000); document.addEventListener('visibilitychange', told); }
  ticked.add(own);
  return () => {
    ticked.delete(own);
    if (!ticked.size) { window.clearInterval(clock); document.removeEventListener('visibilitychange', told); }
  };
};
/** The day it is, also on a page left open over midnight. */
export const useToday = (): string => React.useSyncExternalStore(tick, () => dayOf());

export const useLastRelease = (post: string): Release | undefined => lastOf(useReleases()).get(post);
const lasts = new WeakMap<Release[], Map<string, Release>>();
/** The last of each post. Gathered once for all who ask, or each row of a long list would go through every one. */
function lastOf(releases: Release[]): Map<string, Release> {
  const known = lasts.get(releases);
  if (known) return known;
  const last = new Map<string, Release>();
  for (const release of releases) { const other = last.get(release.post); if (!other || release.createdAt > other.createdAt) last.set(release.post, release); }
  lasts.set(releases, last);
  return last;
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

/** Holds a text open for as long as the component is there. Null until there is something to show, or nothing to wait for. */
export function useText(body: string): { doc: Y.Doc } | null {
  const { sync } = useWorld();
  // Where it is here already, the page comes with its words on it.
  const [text, setText] = React.useState<{ body: string; doc: Y.Doc } | null>(() => { const doc = sync.opened(body); return doc && { body, doc }; });
  const epoch = React.useSyncExternalStore(sync.subscribe, () => sync.epoch(body));
  const awaits = React.useSyncExternalStore(sync.subscribe, () => sync.awaits(body));
  React.useEffect(() => {
    const held = sync.open(body);
    let current = true;
    void held.ready.then(() => { if (current) setText((now) => (now?.body === body && now.doc === held.doc ? now : { body, doc: held.doc })); });
    return () => {
      current = false;
      setText(null);
      // After the editor on it has let go.
      window.setTimeout(held.release, 0);
    };
  }, [sync, body, epoch]);
  return text?.body === body && !awaits ? text : null;
}

export interface Reading {
  issues: Issue[];
  /** `behind`: what the original says that this one does not yet. */
  texts: Record<string, { words: number; opening: string; empty: boolean; /** Whether it stops being for everybody somewhere. */ gated: boolean; behind: Behind | null }>;
  /** What the original is now, to keep beside a translation of it. */
  marks: string;
  /** Whether nothing of it is still on its way here. */
  whole: boolean;
}
const NOTHING: Reading = { issues: [], texts: {}, marks: '', whole: true };

/** Every language of a post, read and checked again a moment after each change. */
export function useReading(post: Post): Reading {
  const { sync, host, read, library: { origin } } = useWorld();
  const [reading, setReading] = React.useState<Reading>(NOTHING);
  const latest = React.useRef(post);
  React.useLayoutEffect(() => { latest.current = post; });
  const asks = useFields(post);
  const fields = React.useRef(asks);
  React.useLayoutEffect(() => { fields.current = asks; });
  const again = React.useRef<() => void>(() => undefined);
  const langs = langsOf(post).join(',');
  const epochs = React.useSyncExternalStore(sync.subscribe, () => langsOf(post).map((lang) => sync.epoch(bodyId(post, lang))).join());
  const awaits = React.useSyncExternalStore(sync.subscribe, () => langsOf(post).filter((lang) => sync.awaits(bodyId(post, lang))).join());
  React.useEffect(() => {
    const open = langs.split(',').map((lang) => ({ lang, held: sync.open(bodyId(latest.current, lang)) }));
    let timer = 0;
    let gone = false;
    // Until they are read from the disk they look as if nobody had written them, and would be offered to be translated.
    let isRead = false;
    const look = () => {
      if (gone || !isRead) return;
      const here = open.filter(({ lang }) => !sync.awaits(bodyId(latest.current, lang)));
      const texts: CheckedText[] = here.map(({ lang, held }) => {
        const node = read(held.doc);
        return { lang, node, opening: openingOf(node) };
      });
      const original = texts.find(({ lang }) => lang === latest.current.lang)?.node;
      const many = original && open.length > 1 ? original : null;
      setReading({
        issues: checkPost(latest.current, texts, host.grammar, fields.current, { origin, languages: sync.settings.languages, posts: (id) => sync.posts.find((other) => other.id === id) }),
        texts: Object.fromEntries(texts.map(({ lang, node, opening }) => [lang, {
          words: wordsIn(node), opening, empty: node.textContent === '' && node.childCount <= 1 && !node.firstChild?.isAtom, gated: paywallIn(node) >= 0,
          behind: many && behindOf(madeFrom(latest.current, lang), latest.current.title, many),
        }])),
        marks: many ? marksOf(latest.current.title, many) : '',
        whole: here.length === open.length,
      });
    };
    const soon = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(look, 250);
    };
    again.current = soon;
    for (const { held } of open) held.doc.on('update', soon);
    void Promise.allSettled(open.map(({ held }) => held.ready)).then(() => { isRead = true; look(); });
    return () => {
      gone = true;
      window.clearTimeout(timer);
      for (const { held } of open) {
        held.doc.off('update', soon);
        held.release();
      }
    };
  }, [sync, host, read, origin, post.id, langs, epochs]);
  React.useEffect(() => again.current(), [post, asks, awaits]);
  return reading;
}

export const titleOf = (post: Post, lang = post.lang) => { const title = inLang(post, 'title', lang).trim() || (lang === post.lang ? '' : post.title.trim()); return (post.keptAs ? calledIn(title) : title) || t('Untitled'); };
/** 中文 / English: each language by its own name. */
export const ownName = (lang: string) => {
  const name = new Intl.DisplayNames([lang], { type: 'language' }).of(lang) ?? lang;
  return name.charAt(0).toUpperCase() + name.slice(1);
};
export { languageName };

/** The front page of a site. */
export const homeUrl = ({ site, origin: here }: Library, space?: Space) => {
  const post = (space && placesOf(space).address) || (!space || space.id === MAIN ? site.post : here);
  const { origin } = new URL(post.replaceAll(/[{}]/gu, ''));
  return origin === new URL(here).origin ? `${origin}/read${!space || space.id === MAIN ? '' : `/~${space.id}`}` : origin;
};

/** What readers know a site by. */
export const siteName = ({ sync }: World, id: string): string => (id === MAIN ? '' : sync.spaces.find((space) => space.id === id)?.name) || sync.settings.name;

/** Where readers find a post. */
export const publicUrl = ({ library, sync }: World, post: Post, lang = post.lang) =>
  addressOf(post, lang, sync.spaces.find((space) => space.id === post.space), library.site, library.origin);
