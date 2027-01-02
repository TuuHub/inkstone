// The margin beside the text: what the owner and agents say about it, and the
// changes agents propose, each level with the words it is about.

import type { Editor } from '@tiptap/core';
import { useQuery } from '@tanstack/react-query';
import * as React from 'react';

import type { Ability, Permission } from '#core/shared/may.ts';
import { isPerson, type Edit, type Post, type Remark, type Wish } from '#core/shared/model.ts';
import type { Quoted } from '#text/places.ts';
import { t } from '#core/shared/words.ts';
import { ask as answers, useAskAgain } from './answers.ts';
import { placesOf, takeEdits, type Shown } from './editor/remarks.ts';
import { glides } from './keyboard.ts';
import { allows, isMe, nameOf, NOBODY, useAgents, usePost, useWorld, type World } from './library.tsx';
import { Icon } from '#ui/icons.tsx';
import { still } from '#ui/hooks.ts';
import { AgentMark, ByMark } from './Marks.tsx';
import { FIELD_NAMES, useGrown } from './parts.tsx';
import { frameOf, scrollerOf } from './scroll.ts';
import { sure } from '#ui/Over.tsx';
import { Ago, Button, composing, fadeOut, Menu, Pop, say, SENDS, useLatest, useSends, type MenuItem } from './ui/ui.tsx';
import { remove, undoing } from './undo.ts';

export interface Thread { first: Remark; answers: Remark[] }
/** Not said yet: where it will stand. */
export type Draft = Required<Quoted>;
export const DRAFT = 'draft';
const GAP = 8;
/** Of whoever speaks, on a phone. */
const FACE = 32;
/** Around the words it is about, there. */
const ROOM = 16;
/** By then the text has scrolled to them, or a keyboard has gone. */
const SCROLLS_MS = 600;
/** Under what stands at the top while there is more than one change. */
const BAR = 48;

/** The open threads beside one text, in the order they began. */
export function useThreads(body: string): Thread[] {
  const { sync } = useWorld();
  const remarks = React.useSyncExternalStore(sync.subscribe, () => sync.remarks);
  return React.useMemo(() => threadsIn(remarks, body), [remarks, body]);
}

export function threadsIn(remarks: Remark[], body: string): Thread[] {
  const here = remarks.filter((remark) => remark.body === body).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return here.filter((remark) => !remark.parent && !remark.closed).map((first) => ({ first, answers: here.filter((remark) => remark.parent === first.id) }));
}

/** What the text marks: every thread with a place, and the one being written. */
export function useShown(threads: Thread[], draft: Draft | null): Shown[] {
  const pick = ({ id, start, end, quote, edit }: Shown) => ({ id, start, end, quote, edit });
  const all: Shown[] = [...threads.map(({ first }) => pick(first)), ...(draft ? [{ ...draft, id: DRAFT, edit: null }] : [])];
  // The same until one of them changes, so that an answer does not draw the text again.
  const told = JSON.stringify(all);
  return React.useMemo(() => JSON.parse(told) as Shown[], [told]);
}

// --- What can be done with them ------------------------------------------------------------

function close({ sync }: World, threads: Thread[], how: 'done' | 'left'): void {
  const set = (closed: Remark['closed']) => { for (const { first } of threads) sync.update('remark', first.id, { closed }); };
  set(how);
  say(t(how === 'done' ? 'Resolved' : 'Rejected'), { action: undoing(sync, () => set(null)) });
}

/** Whether it can be taken or left with a click. */
export const offers = ({ first }: Thread) => Boolean(first.edit ?? first.wish);

/** Gives back how to take it back. */
function takeWish({ sync }: World, { id, post, wish }: Remark): () => void {
  const { field, words } = wish!;
  const current = () => (sync.posts.find((entry) => entry.id === post) as Record<string, unknown> | undefined)?.[field] ?? '';
  const before = current();
  sync.update('post', post, { [field]: words });
  sync.update('remark', id, { closed: 'taken' });
  return () => {
    if (sync.remarks.find((one) => one.id === id)?.closed !== 'taken') return;
    if (current() === words) sync.update('post', post, { [field]: before });
    sync.update('remark', id, { closed: null });
  };
}

export function take(world: World, editor: Editor | null, all: Thread[]): void {
  const { sync } = world;
  const backs = all.flatMap(({ first }) => (first.wish ? [takeWish(world, first)] : []));
  const threads = editor ? all.filter(({ first }) => first.edit) : [];
  // From the end, so that what is made leaves the places before it alone.
  const at = threads.length ? placesOf(editor!.view) : undefined;
  const ids = threads.map(({ first }) => first.id).sort((a, b) => (at!.get(b)?.from ?? 0) - (at!.get(a)?.from ?? 0));
  const { made, back } = ids.length ? takeEdits(editor!.view, ids) : { made: [], back: null };
  // The text remembers them with its words, so that both come back in one step.
  for (const id of made) sync.update('remark', id, { closed: 'taken' }, back !== null);
  if (back) backs.push(() => { if (!back()) say(t('The text has changed'), { bad: true }); });
  else if (made.length) backs.push(() => { for (const id of made) sync.update('remark', id, { closed: null }); });
  if (backs.length) {
    const shut = say(t('Accepted'), { action: undoing(sync, () => { for (const one of backs.toReversed()) one(); }) });
    // What the text remembers goes with it.
    if (back) editor!.on('destroy', shut);
  }
  if (made.length < ids.length) say(made.length ? t('{n} skipped, the text has changed', { n: ids.length - made.length }) : t('The text has changed'), { bad: true });
}

// --- One of them ----------------------------------------------------------------------------

/** Agents write Markdown out of habit. The little of it that turns up in a sentence. */
function Said({ text }: { text: string }) {
  return (
    <p className="remark-text">
      {text.split(/(`[^`\n]+`|\*\*[^*\n]+\*\*|https?:\/\/[^\s<>()，。；、）]+)/u).map((part, index) => {
        if (index % 2 === 0) return part;
        if (part.startsWith('`')) return <code key={index}>{part.slice(1, -1)}</code>;
        if (part.startsWith('**')) return <strong key={index}>{part.slice(2, -2)}</strong>;
        return <a key={index} href={part} target="_blank" rel="noopener noreferrer">{part.replace(/^https?:\/\//u, '')}</a>;
      })}
    </p>
  );
}

/** Whether whoever is at this screen said it. */
const isMine = (world: World, remark: Remark) => (world.guest ? remark.guest?.id === 'me' : isMe(world, remark.by));

function Who({ remark, face }: { remark: Remark; face?: number }) {
  const world = useWorld();
  const { by, guest, createdAt } = remark;
  return (
    <span className="remark-who">
      <ByMark by={by} guest={guest?.name} size={face} />
      <b>{isMine(world, remark) ? t('Me') : guest?.name ?? nameOf(world, by)}</b>
      {guest && !world.guest && <span className="remark-guest">{t('Guest')}</span>}
      <Ago at={createdAt} />
    </span>
  );
}

const wordsOf = (content: object[]): string => content.map((node) => {
  const { text = '', content: inside = [], type } = node as { text?: string; content?: object[]; type?: string };
  return text || wordsOf(inside) || (type === 'hardBreak' ? ' ' : '');
}).join(' ').trim();

const LOOKS = { bold: 'strong', italic: 'em', underline: 'u', strike: 's', highlight: 'mark', code: 'code' } as const;
/** With what it looks like, as that may be all that changes. */
const looked = ({ text = '', marks = [] }: { text?: string; marks?: { type: string }[] }): React.ReactNode =>
  marks.reduce<React.ReactNode>((inside, { type }) => { const Tag = LOOKS[type as keyof typeof LOOKS]; return Tag ? <Tag>{inside}</Tag> : inside; }, text);

/** A change in words, for where the text itself cannot show it. */
function Change({ quote, edit }: { quote: string; edit: Edit }) {
  const come = edit.inline ? edit.content.map((node, index) => <React.Fragment key={index}>{looked(node)}</React.Fragment>) : wordsOf(edit.content);
  return (
    <p className="remark-change">
      {quote && <del>{quote}</del>}
      {quote && come.length > 0 && ' '}
      {come.length > 0 && <ins>{come}</ins>}
      {!quote && !come.length && t('Another block')}
    </p>
  );
}

/** Other words for a field, as somebody wrote them while somebody else did. */
function Other({ post, wish }: { post: string; wish: Wish }) {
  const now = (usePost(post) as Record<string, unknown> | undefined)?.[wish.field];
  return (
    <p className="remark-change">
      <span className="remark-field-name">{FIELD_NAMES[wish.field.split(':')[0]!]}</span>
      {now ? <><del>{String(now)}</del> </> : null}
      <ins>{wish.words}</ins>
    </p>
  );
}

// --- Whom it is put to -------------------------------------------------------------------------

const ASKED = 'asks';
const CALL = t('Listen for the comments I put to you in Inkstone, and answer each as it comes.');

/** What they may do with the post that this is about. */
function useMay(id: string): (need: Permission | Ability) => boolean {
  const world = useWorld();
  const post = usePost(id);
  return (need) => post !== undefined && allows(world, need, post);
}

/** The other people who can say something beside a post, by id. */
function useBeside(post: string): string[] {
  const world = useWorld();
  const { guest, library } = world;
  const isOther = (id: string) => !isMe(world, id);
  // Whoever writes alone has nobody to ask for.
  const { data = [] } = useQuery({ ...answers.beside(post), enabled: !guest && Object.keys(library.people ?? {}).some(isOther) });
  useAskAgain(answers.beside(post), library.people);
  return data.filter(isOther);
}

/**
 * Who it would be put to: the agent that is in this thread, or was asked last,
 * or listens. Between people it is nobody, as they hear of it anyway, and a person
 * is only asked by choosing them. Null for nobody.
 */
function useAsk(post: string, thread?: Thread) {
  const world = useWorld();
  const all = useAgents(usePost(post));
  const beside = useBeside(post);
  // It writes for whoever asks, so only somebody who may write asks one.
  const writes = useMay(post)('write');
  const agents = writes ? all : NOBODY;
  const [picked, setPicked] = React.useState<string | null>();
  const here = (name: string | null | undefined) => agents.some((agent) => agent.name === name);
  /** The others in it, whoever came last first. */
  const others = (thread ? [thread.first, ...thread.answers].reverse() : []).flatMap(({ by, asks }) => [by, ...(asks === null ? [] : [asks])]).filter((who) => !isMe(world, who));
  const inside = others.find(here);
  const toPerson = others[0] !== undefined && isPerson(others[0]);
  const last = localStorage.getItem(ASKED);
  const usual = toPerson ? null : inside ?? (last === '' ? null : here(last) ? last : (agents.find(({ listens }) => listens) ?? agents[0])?.name ?? null);
  const asks = picked === undefined || (picked && !here(picked) && !beside.includes(picked)) ? usual : picked;
  const pick = (whom: string | null) => { setPicked(whom); if (whom === null || !isPerson(whom)) localStorage.setItem(ASKED, whom ?? ''); };
  // A guest would read an agent's answer in their own thread.
  return thread?.first.guest ? { agents: [], beside: [], asks: null, toPerson, pick } : { agents, beside, asks: asks ?? null, toPerson, pick };
}
type Ask = ReturnType<typeof useAsk>;

function Whom({ ask: { agents, beside, asks, toPerson, pick }, open, onOpen }: { ask: Ask; open: boolean; onOpen: (open: boolean) => void }) {
  const world = useWorld();
  if (!agents.length && !beside.length) return null;
  return (
    <Pop
      label={t('Ask')}
      placement="bottom-start"
      open={open}
      onOpen={onOpen}
      button={(props) => <Button className="remark-whom" {...props}>{asks ? <><ByMark by={asks} />{t('Ask {name}', { name: nameOf(world, asks) })}</> : t(toPerson ? 'Ask' : 'Ask nobody')}<Icon name="down" small /></Button>}
    >
      {(shut) => (
        <Menu
          onDone={shut}
          items={[
            ...agents.map(({ name, listens }) => ({ id: name, label: name, icon: <AgentMark name={name} />, hint: listens ? t('Listening') : undefined, checked: name === asks, run: () => pick(name) })),
            ...beside.map((id, index) => ({ id, label: nameOf(world, id), icon: <ByMark by={id} />, checked: id === asks, apart: index === 0 && agents.length > 0, run: () => pick(id) })),
            { id: '', label: t('Ask nobody'), icon: 'comment' as const, checked: asks === null, apart: true, run: () => pick(null) },
          ]}
        />
      )}
    </Pop>
  );
}

/** Long enough for it to think between one look and the next. */
const AT_WORK = 60_000;

/** What became of it, until the answer is there. */
function Asked({ remark }: { remark: Remark }) {
  const world = useWorld();
  const { sync } = world;
  const name = remark.asks!;
  const listens = useAgents().find((agent) => agent.name === name)?.listens;
  const looked = React.useSyncExternalStore(sync.subscribe, () => { const here = sync.presence.get(name); return here?.post === remark.post ? here.at : 0; });
  const [now, setNow] = React.useState(Date.now);
  React.useEffect(() => {
    setNow(Date.now());
    const timer = window.setTimeout(() => setNow(Date.now()), AT_WORK + 100);
    return () => clearTimeout(timer);
  }, [looked, remark.heard]);
  // A person comes by in their own time.
  if (isPerson(name)) return <p className="remark-asked" data-state="soon"><ByMark by={name} /><span>{isMe(world, name) ? t('Waiting for you') : t('Waiting for {name}@person', { name: nameOf(world, name) })}</span></p>;
  const state = remark.heard ? (now - looked < AT_WORK ? 'busy' : 'heard') : listens ? 'soon' : 'away';
  return (
    <p className="remark-asked" data-state={state} role="status">
      <AgentMark name={name} />
      <span>
        {state === 'busy' ? t('{by} is here', { by: name })
          : state === 'heard' ? <>{t('Seen by {name}', { name })}<Ago at={remark.heard!} /></>
            : state === 'soon' ? t('Waiting for {name}', { name }) : t('{name} is not listening', { name })}
      </span>
      {state === 'away' && <Button onClick={(event) => { event.stopPropagation(); void navigator.clipboard.writeText(CALL).then(() => say(t('Copied, now send it to {name}', { name }))); }}>{t('Copy prompt')}</Button>}
    </p>
  );
}

/** Whether what was written may go: a key or a tap is enough to close it, and nothing has a copy. */
const letsGo = async (writes: boolean): Promise<boolean> => !writes || sure(t('Discard the comment?'), t('Discard'));
/** Whether something is written there that is nowhere else, be it an answer or a comment that is changed. */
const holdsUnsent = (within: Element | null) => Boolean(within?.querySelector('[data-unsent]'));

/** A field that grows, sends with ⌘⏎ and gives up with Escape. */
function Field({ label, start = '', send, onSend, onQuit, focus, ask }: { label: string; start?: string; send: string; onSend: (text: string) => void; onQuit?: () => void; focus?: boolean; ask?: Ask }) {
  const { guest } = useWorld();
  const [text, setText] = React.useState(start);
  const [choosing, setChoosing] = React.useState(false);
  const [name, setName] = React.useState('');
  const field = React.useRef<HTMLTextAreaElement>(null);
  const caller = React.useRef<HTMLInputElement>(null);
  useGrown(field, text);
  // A guest says who they are once, with the first thing they write.
  const nameless = guest !== undefined && !guest.name;
  React.useEffect(() => {
    if (!focus) return;
    field.current?.focus({ preventScroll: true });
    field.current?.setSelectionRange(start.length, start.length);
  }, [focus, start]);
  const done = () => {
    if (!text.trim()) return;
    if (nameless) {
      if (!name.trim()) { caller.current?.focus(); return; }
      guest.call(name.trim());
    }
    onSend(text.trim());
    setText('');
  };
  const unsent = Boolean(text.trim()) && text !== start;
  const quit = async () => {
    if (!await letsGo(unsent)) return;
    setText('');
    field.current?.blur();
    onQuit?.();
  };
  const sends = useSends(done);
  return (
    <form className="remark-field" data-full={text.trim() ? '' : undefined} data-unsent={unsent ? '' : undefined} onSubmit={(event) => { event.preventDefault(); done(); }}>
      <textarea
        ref={field}
        rows={1}
        value={text}
        aria-label={label}
        placeholder={label}
        maxLength={5000}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (composing(event)) return;
          sends.onKeyDown(event);
          // The same press would close the question it opens.
          if (event.key === 'Escape') { event.stopPropagation(); event.preventDefault(); void quit(); }
          // As one calls somebody anywhere else.
          if (event.key === '@' && ask?.agents.length && /(?:^|\s)$/u.test(text.slice(0, event.currentTarget.selectionStart))) { event.preventDefault(); setChoosing(true); }
        }}
        onBlur={(event) => { if (!text.trim() && !choosing && !event.currentTarget.form!.contains(event.relatedTarget)) onQuit?.(); }}
      />
      {(text.trim() || choosing) && (
        <div className="remark-send">
          {ask && <Whom ask={ask} open={choosing} onOpen={(open) => { setChoosing(open); if (!open) field.current?.focus({ preventScroll: true }); }} />}
          {nameless && <input ref={caller} value={name} aria-label={t('Your name')} placeholder={t('Your name')} maxLength={40} autoComplete="name" onChange={(event) => setName(event.target.value)} />}
          <Button type="submit" kind="main" shortcut={SENDS} asKeys={sends.asKeys} disabled={!text.trim()}>{send}</Button>
        </div>
      )}
    </form>
  );
}

interface Seen { active: boolean; /** How large whoever speaks is shown. */ face?: number }
function Entry({ remark, active, face, tools, waits = false, children }: Seen & { remark: Remark; tools?: React.ReactNode; /** An agent has not answered it yet. */ waits?: boolean; /** What it is about, where it has no words for that. */ children?: React.ReactNode }) {
  const world = useWorld();
  const { sync } = world;
  const [editing, setEditing] = React.useState(false);
  const mine = isMine(world, remark);
  const may = useMay(remark.post);
  const answered = () => sync.remarks.filter(({ parent }) => parent === remark.id);
  const answers = answered();
  // The answers go with it, and those of others are not theirs to delete.
  const goesWith = (all: Remark[]) => may('delete') || (mine && all.every((answer) => isMine(world, answer)));
  const goes = goesWith(answers);
  const drop = async () => {
    if (!await sure(t('Delete the comment?'), t('Delete'), answers.length ? t('With {n} answer|With {n} answers', { n: answers.length }) : undefined)) return;
    // Somebody can have answered while it was asked.
    const all = answered();
    if (goesWith(all)) remove(sync, 'remark', remark.id, { along: all.map(({ id }) => id) });
    else say(t('Already answered'), { bad: true });
  };
  const items: MenuItem[] = [
    ...(mine ? [{ id: 'edit', label: t('Edit@text'), icon: 'pencil' as const, run: () => setEditing(true) }] : []),
    ...(goes ? [{ id: 'delete', label: t('Delete'), icon: 'trash' as const, danger: true, run: () => void drop() }] : []),
  ];
  return (
    <div className="remark-entry">
      <div className="remark-top">
        <Who remark={remark} face={face} />
        {active && !remark.edit && !remark.wish && items.length > 0 && (
          <Pop label={t('More')} placement="bottom-end" button={(props) => <Button icon="more" label={t('More')} {...props} />}>
            {(shut) => <Menu items={items} onDone={shut} />}
          </Pop>
        )}
        {tools}
      </div>
      {children}
      {editing
        ? <Field label={t('Comment@margin')} start={remark.text} send={t('Save')} focus onSend={(text) => { sync.update('remark', remark.id, { text }); setEditing(false); }} onQuit={() => setEditing(false)} />
        : remark.text && <Said text={remark.text} />}
      {waits && <Asked remark={remark} />}
    </div>
  );
}

/** What was said, and what became of it. `whole`: a change is told in words too, where the text beside it is not seen. */
function Talk({ thread, active, lost, whole = false, face, tools }: Seen & { thread: Thread; lost: boolean; whole?: boolean; tools?: React.ReactNode }) {
  const world = useWorld();
  const { first, answers } = thread;
  // Only the last word to an agent is still waiting for one.
  const asked = answers.findLast((remark) => remark.asks) ?? (first.asks ? first : null);
  const waits = !world.guest && asked && !answers.some(({ by, createdAt }) => by === asked.asks && createdAt > asked.createdAt) ? asked.id : null;
  return (
    <>
      <Entry remark={first} active={active} face={face} tools={tools} waits={waits === first.id}>
        {first.edit && (whole || lost || !first.text) && <Change quote={first.quote} edit={first.edit} />}
        {first.wish && <Other post={first.post} wish={first.wish} />}
        {!first.edit && !whole && lost && first.quote && <p className="remark-quote">{first.quote}</p>}
      </Entry>
      {lost && <p className="remark-lost">{t('The text has changed')}</p>}
      {answers.map((remark) => <Entry key={remark.id} remark={remark} active={active} face={face} waits={waits === remark.id} />)}
    </>
  );
}

function Reply({ thread: { first, answers } }: { thread: Thread }) {
  const world = useWorld();
  const ask = useAsk(first.post, { first, answers });
  const may = useMay(first.post);
  if (world.guest === undefined && !may('suggest')) return null;
  return <Field label={first.guest && !world.guest ? t('Reply to {name}', { name: first.guest.name }) : t('Reply')} send={t('Reply')} ask={ask} onSend={(text) => { world.sync.createRemark({ post: first.post, body: first.body, parent: first.id, text, asks: ask.asks }); }} />;
}

/** How it can end. */
function useEnds(thread: Thread | undefined, editor: Editor | null, lost: boolean) {
  const world = useWorld();
  const may = useMay(thread?.first.post ?? '');
  if (!thread) return null;
  const offer = offers(thread);
  // A change is made by whoever may write.
  if (!may(offer ? 'write' : 'suggest')) return null;
  /** The fields go with it, and what is written in them. */
  const end = (then: (now: Thread) => void) => (event: React.MouseEvent) => {
    event.stopPropagation();
    if (!holdsUnsent(event.currentTarget.closest('.remark, .dock'))) return then(thread);
    void letsGo(true).then((yes) => {
      // Somebody else may have ended it while it was asked.
      const first = world.sync.remarks.find(({ id }) => id === thread.first.id);
      if (yes && first && !first.closed) then({ ...thread, first });
    });
  };
  return {
    offer,
    stuck: Boolean(thread.first.edit) && (!editor || lost),
    drop: end((now) => close(world, [now], 'left')),
    accept: end((now) => take(world, editor, [now])),
    done: end((now) => close(world, [now], 'done')),
  };
}

function Card({ thread, editor, active, lost }: { thread: Thread; editor: Editor | null; active: boolean; lost: boolean }) {
  const ends = useEnds(thread, editor, lost);
  const tools = ends && (ends.offer ? (
    <>
      <Button icon="close" label={t('Reject')} onClick={ends.drop} />
      <Button icon="check" label={t('Accept')} disabled={ends.stuck} onClick={ends.accept} />
    </>
  ) : <Button icon="check" label={t('Resolve')} onClick={ends.done} />);
  return (
    <>
      <Talk thread={thread} active={active} lost={lost} tools={tools} />
      {(active || !offers(thread)) && <Reply thread={thread} />}
    </>
  );
}

// --- Beside the text -----------------------------------------------------------------------

export interface MarginProps {
  post: Post;
  body: string;
  editor: Editor | null;
  threads: Thread[];
  active: string | null;
  onActive: (id: string | null) => void;
  draft: Draft | null;
  onDraft: (draft: Draft | null) => void;
}

function useSend({ post, body, draft, onDraft, onActive }: MarginProps) {
  const { sync } = useWorld();
  const ask = useAsk(post.id);
  const send = (text: string) => {
    onActive(sync.createRemark({ post: post.id, body, ...draft, text, asks: ask.asks }));
    onDraft(null);
  };
  return { ask, send };
}

/** Where each would like to stand, in the scroller's own measure. */
function wishes(editor: Editor | null, threads: Thread[], draft: Draft | null, top: number, title: Element | null | undefined): Map<string, number> {
  const at = editor && !editor.isDestroyed ? placesOf(editor.view) : new Map<string, { from: number }>();
  const ids = [...threads.map(({ first }) => first.id), ...(draft ? [DRAFT] : [])];
  const fields = new Set(threads.filter(({ first }) => first.wish).map(({ first }) => first.id));
  return new Map(ids.flatMap((id) => {
    if (fields.has(id) && title) return [[id, title.getBoundingClientRect().top - top] as const];
    const place = at.get(id);
    if (!place) return [];
    const dom = editor!.view.nodeDOM(place.from);
    const box = dom instanceof HTMLElement ? dom.getBoundingClientRect() : editor!.view.coordsAtPos(place.from);
    return [[id, box.top - top] as const];
  }));
}

/** How far from the edge of the page and from its words one stands that lies over the text. */
const OFF = 16;
const UNDER = 8;

export function Margin(props: MarginProps & { /** No room beside the text: only the one looked at, under its words. */ over?: boolean; /** No editor comes that could say where the words are. */ alone?: boolean }) {
  const { post, editor, threads, active, onActive, draft, onDraft, over = false, alone = false } = props;
  const world = useWorld();
  const may = useMay(post.id);
  const { ask, send } = useSend(props);
  const column = React.useRef<HTMLDivElement>(null);
  const [tops, setTops] = React.useState<{ at: ReadonlyMap<string, number>; lost: ReadonlySet<string>; height: number; left?: number } | null>(null);
  const changes = threads.filter(offers);

  const settle = useLatest(() => {
    const box = column.current;
    // Where the words are is known once the text is there, and until then nothing stands anywhere.
    if (!box || (!editor && !alone)) return;
    const wish = wishes(editor, threads, draft, box.getBoundingClientRect().top, box.closest('.scroll')?.querySelector('.title'));
    const cards = [...box.querySelectorAll<HTMLElement>(':scope > .remark')].map((card) => ({ id: card.dataset.id!, height: card.offsetHeight }));
    const lost = new Set(threads.filter(({ first }) => first.start && !wish.has(first.id)).map(({ first }) => first.id));
    if (over) {
      const id = draft ? DRAFT : active;
      const card = id === null ? null : box.querySelector<HTMLElement>(`:scope > .remark[data-id="${CSS.escape(id)}"]`);
      if (!card) return;
      const frame = box.getBoundingClientRect();
      const words = editor && !editor.isDestroyed ? placesOf(editor.view).get(id!) : undefined;
      // What has no words in the text stands at the top of what is seen of it.
      const from = words ? editor!.view.coordsAtPos(words.from) : { left: frame.left, bottom: Math.max(frame.top, box.closest('.scroll')?.getBoundingClientRect().top ?? 0) };
      const to = words ? editor!.view.coordsAtPos(words.to, -1) : from;
      const top = to.bottom - frame.top + UNDER;
      const left = Math.max(OFF, Math.min(Math.min(from.left, to.left) - frame.left, frame.width - card.offsetWidth - OFF));
      setTops((now) => (now && now.at.size === 1 && Math.abs((now.at.get(id!) ?? NaN) - top) < 1 && Math.abs((now.left ?? NaN) - left) < 1 ? now : { at: new Map([[id!, top]]), lost, height: 0, left }));
      return;
    }
    // What is about the whole comes first, what has lost its words last.
    const order = cards.map((card) => ({ ...card, wish: wish.get(card.id) ?? (lost.has(card.id) ? Infinity : 0) })).sort((a, b) => a.wish - b.wish);
    const at = new Map<string, number>();
    const chosen = Math.max(0, order.findIndex(({ id }) => id === (draft ? DRAFT : active)));
    // The one looked at stands level with its words, and the others make room.
    const start = changes.length > 1 ? BAR : OFF;
    let next = start;
    for (const card of order.slice(0, chosen)) { at.set(card.id, Math.max(next, card.wish)); next = at.get(card.id)! + card.height + GAP; }
    const picked = order[chosen];
    if (picked) {
      const level = Number.isFinite(picked.wish) ? Math.max(start, picked.wish) : next;
      let above = level;
      for (const card of order.slice(0, chosen).reverse()) {
        if (at.get(card.id)! + card.height + GAP <= above) break;
        above -= card.height + GAP;
        at.set(card.id, above);
      }
      next = level;
      for (const card of order.slice(chosen)) { at.set(card.id, Number.isFinite(card.wish) ? Math.max(next, card.wish) : next); next = at.get(card.id)! + card.height + GAP; }
    }
    setTops((now) => {
      const same = now && now.left === undefined && Math.abs(now.height - next) < 1 && now.at.size === at.size && [...at].every(([id, top]) => Math.abs((now.at.get(id) ?? NaN) - top) < 1) && now.lost.size === lost.size && [...lost].every((id) => now.lost.has(id));
      return same ? now : { at, lost, height: next };
    });
  });

  // Placing the cards must not trigger another measurement of its own.
  React.useLayoutEffect(() => { settle(); }, [settle, editor, alone, threads, draft, active, over]);
  React.useEffect(() => {
    let frame = 0;
    const soon = () => { frame ||= requestAnimationFrame(() => { frame = 0; settle(); }); };
    // The text grows or moves, pictures come in, a card opens.
    const watch = new ResizeObserver(soon);
    if (editor) watch.observe(editor.view.dom);
    watch.observe(column.current!.parentElement!);
    for (const card of column.current!.children) watch.observe(card);
    editor?.on('transaction', soon);
    return () => { cancelAnimationFrame(frame); watch.disconnect(); editor?.off('transaction', soon); };
  }, [editor, settle, threads, draft]);
  // Whoever presses words at the foot of the page is to see what is said about them.
  const open = over ? (draft ? DRAFT : active) : null;
  const stands = open !== null && tops?.at.has(open);
  React.useEffect(() => { if (stands) column.current?.querySelector(':scope > [data-active]')?.scrollIntoView({ block: 'nearest' }); }, [open, stands]);
  // One that lies over the text goes as a menu does. What is being written in it is given up first.
  const away = useLatest(() => onActive(null));
  React.useEffect(() => {
    if (!over || draft || active === null) return;
    const down = ({ target }: PointerEvent) => { if (target instanceof Element && target.closest('.scroll') && !target.closest('.remark, [data-remark]')) away(); };
    const press = (event: KeyboardEvent) => {
      const { target } = event;
      if (event.key !== 'Escape' || event.isComposing || document.querySelector('dialog[open], .hang')) return;
      const inside = target instanceof Node && column.current!.contains(target);
      if (inside && target instanceof HTMLTextAreaElement && target.value.trim()) return;
      event.preventDefault();
      event.stopPropagation();
      away();
      if (inside) editor?.view.focus();
    };
    document.addEventListener('pointerdown', down);
    document.addEventListener('keydown', press, true);
    return () => { document.removeEventListener('pointerdown', down); document.removeEventListener('keydown', press, true); };
  }, [over, draft, active, editor, away]);

  const place = (id: string): React.CSSProperties => {
    const top = tops?.at.get(id);
    // Out of sight, but there: a hidden field takes no focus.
    return top === undefined ? { opacity: 0 } : { translate: `${Math.round(tops!.left ?? 0)}px ${Math.round(top)}px` };
  };
  return (
    <aside className="margin" aria-label={t('Comments@margin')}>
      {changes.length > 1 && may('write') && (
        <div className="margin-top">
          <span>{t('{n} change|{n} changes', { n: changes.length })}</span>
          <Button onClick={() => close(world, changes, 'left')}>{t('Reject all')}</Button>
          <Button kind="plain" disabled={!editor} onClick={() => take(world, editor, changes)}>{t('Accept all')}</Button>
        </div>
      )}
      <div ref={column} className="margin-in" style={{ minHeight: tops?.height }}>
        {threads.map((thread) => {
          const { id } = thread.first;
          return (
            <section
              key={id}
              className="remark"
              data-id={id}
              data-active={id === active || undefined}
              data-moves={tops?.at.has(id) || undefined}
              style={place(id)}
              tabIndex={-1}
              onClick={() => { if (id !== active) onActive(id); }}
              onFocus={(event) => { if (id !== active && event.target instanceof HTMLTextAreaElement) onActive(id); }}
              onKeyDown={(event) => { if (event.key === 'Escape' && !composing(event)) onActive(null); }}
            >
              <Card thread={thread} editor={editor} active={id === active} lost={tops?.lost.has(id) ?? false} />
            </section>
          );
        })}
        {draft && (
          <section className="remark" data-id={DRAFT} data-active="" style={place(DRAFT)}>
            <Field label={t('Comment@margin')} send={t('Send')} focus ask={ask} onSend={send} onQuit={() => onDraft(null)} />
          </section>
        )}
      </div>
      {!threads.length && !draft && <p className="margin-none">{world.guest ? t('Select text to comment') : !may('suggest') ? t('No comments yet') : !may('write') ? t('Select text to comment') : t('Select text to comment, then ask an agent')}</p>}
    </aside>
  );
}

/** On a phone: one at a time under the text. At its top is what it is about, and under the thumb the answer and the way to the others. */
export function Dock(props: MarginProps & { onClose: () => void }) {
  const { editor, threads, active, onActive, draft, onDraft, onClose } = props;
  const { ask, send } = useSend(props);
  const at = editor ? placesOf(editor.view) : new Map<string, { from: number }>();
  const order = [...threads].sort((a, b) => (at.get(a.first.id)?.from ?? 0) - (at.get(b.first.id)?.from ?? 0));
  const index = Math.max(0, order.findIndex(({ first }) => first.id === active));
  const thread = order[index];
  const lost = Boolean(thread?.first.start) && !at.has(thread!.first.id);
  const ends = useEnds(draft ? undefined : thread, editor, lost);
  // By those that are there once it is known that what was written may go.
  const step = useLatest((by: number) => { const next = order[index + by]; if (next) onActive(next.first.id); });
  const last = React.useRef(0);
  React.useEffect(() => {
    // Done with one: on to what came after it.
    if (!draft && thread && thread.first.id !== active) onActive(order[Math.min(last.current, order.length - 1)]!.first.id);
    else last.current = index;
    if (!draft && !thread) onClose();
  });
  const sheet = React.useRef<HTMLElement>(null);
  // All of Safari stands still for a moment while it brings the keyboard. What has set out by then is not seen to go.
  React.useEffect(() => glides(sheet, { duration: 380, easing: 'cubic-bezier(0.38, 0.7, 0.125, 1)' }, true), []);
  React.useLayoutEffect(() => { const element = sheet.current; return () => { if (element) fadeOut(element); }; }, []);
  const shown = draft ? null : thread?.first.id;
  // From one to the next it grows or sinks to its new height.
  const height = React.useRef({ seen: 0, goal: 0 });
  React.useEffect(() => {
    const element = sheet.current;
    if (!element) return;
    const watch = new ResizeObserver(() => { height.current.seen = element.offsetHeight; });
    watch.observe(element);
    return () => watch.disconnect();
  }, []);
  React.useLayoutEffect(() => {
    const element = sheet.current;
    if (!element) return;
    const { seen } = height.current;
    for (const one of element.getAnimations()) if (one.id === 'height') one.cancel();
    const goal = height.current.goal = element.offsetHeight;
    if (seen && seen !== goal && !still()) element.animate({ height: [`${seen}px`, `${goal}px`] }, { id: 'height', duration: 200, easing: 'cubic-bezier(0.2, 0, 0, 1)' });
  }, [shown]);
  const went = React.useRef({ to: 0, at: 0 });
  const seek = useLatest(() => {
    const place = shown && at.get(shown);
    if (!place) return;
    // The words stay to be seen between the line at the top and the sheet, which may still be on its way.
    const scroller = scrollerOf(editor!.view.dom);
    const [from, to] = [frameOf(scroller).top, window.innerHeight - height.current.goal];
    const { top, bottom } = editor!.view.coordsAtPos(place.from);
    // Only as far as it has to, with a line or two of what is around them.
    const by = bottom > to - ROOM ? bottom - to + 3 * ROOM : top < from + ROOM ? top - from - 3 * ROOM : 0;
    if (!by) return;
    went.current = { to: scroller.scrollTop + by, at: performance.now() };
    scroller.scrollTo({ top: went.current.to, behavior: still() ? 'auto' : 'smooth' });
  });
  React.useEffect(() => seek(), [shown, seek]);
  // While the text still scrolls Safari does not know where the page is, and throws it about when a keyboard comes. It goes the rest of its way after that.
  const cut = React.useRef(false);
  if (!draft && !thread) return null;
  // A change says itself what it is about.
  const change = !draft && offers(thread!);
  const about = draft ? draft.quote : change ? '' : thread!.first.quote;
  const quit = () => { if (draft) onDraft(null); onClose(); };
  const leave = (then: () => void) => void letsGo(holdsUnsent(sheet.current)).then((yes) => { if (yes) then(); });
  const halt = () => {
    const text = editor && scrollerOf(editor.view.dom);
    if (!text) return;
    cut.current = performance.now() - went.current.at < SCROLLS_MS && Math.abs(went.current.to - text.scrollTop) > 1;
    text.scrollTo({ top: text.scrollTop, behavior: 'instant' });
  };
  const resume = () => { if (cut.current) window.setTimeout(() => { if (sheet.current?.contains(document.activeElement)) return; cut.current = false; seek(); }, SCROLLS_MS); };
  return (
    <aside ref={sheet} className="dock" data-draft={draft ? '' : undefined} aria-label={t('Comments@margin')} onTouchStart={halt} onBlur={resume}>
      <div className="dock-top">
        {about ? <p className="remark-quote">{about}</p> : <b>{t(change ? 'Suggested change' : 'Comment@margin')}</b>}
        {ends && !ends.offer && <Button icon="check" onClick={ends.done}>{t('Resolve')}</Button>}
        <Button icon="close" label={t('Collapse')} onClick={() => leave(quit)} />
      </div>
      {!draft && <div key={thread!.first.id} className="dock-said"><Talk thread={thread!} active lost={lost} whole face={FACE} /></div>}
      {ends?.offer && (
        <div className="dock-ends">
          <Button kind="plain" onClick={ends.drop}>{t('Reject')}</Button>
          <Button kind="main" disabled={ends.stuck} onClick={ends.accept}>{t('Accept')}</Button>
        </div>
      )}
      <div className="dock-foot">
        {!draft && order.length > 1 && (
          <div className="dock-way">
            <Button icon="left" label={t('Previous')} disabled={index === 0} onClick={() => leave(() => step(-1))} />
            <span>{index + 1} / {order.length}</span>
            <Button icon="right" label={t('Next')} disabled={index === order.length - 1} onClick={() => leave(() => step(1))} />
          </div>
        )}
        {draft ? <Field label={t('Comment@margin')} send={t('Send')} focus ask={ask} onSend={send} onQuit={quit} /> : <Reply key={thread!.first.id} thread={thread!} />}
      </div>
    </aside>
  );
}
