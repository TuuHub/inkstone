// How it is said that something waits. A row says the most pressing of it once,
// however much there is, and the rest is a number that opens.

import * as React from 'react';

import type { Post, Unread } from '#core/shared/model.ts';
import { listed, t } from '#core/shared/words.ts';
import { openAt, openPublishing } from './actions.ts';
import { allows, isMe, nameOf, usePosts, useToday, useWorld } from './library.tsx';
import { AgentMark, ByMark } from './Marks.tsx';
import { countOf, gather, type Caller, type Need } from '#core/shared/needs.ts';
import { Dot, FIELD_NAMES, untilWords } from './parts.tsx';
import { go, to } from './route.ts';
import { ago, Menu, Pop, type MenuItem } from './ui/ui.tsx';

export function useNeeds(): ReadonlyMap<string, Need[]> {
  const world = useWorld();
  const { sync } = world;
  const posts = usePosts();
  const today = useToday();
  const remarks = React.useSyncExternalStore(sync.subscribe, () => sync.remarks);
  return React.useMemo(() => gather({
    posts, remarks, today,
    notes: new Set(sync.spaces.filter(({ kind }) => kind === 'notes').map(({ id }) => id)),
    isMe: (by) => isMe(world, by), nameOf: (by) => nameOf(world, by), may: (need, post) => allows(world, need, post),
  }), [remarks, posts, today, world, sync]);
}

/** What an agent touched, by name: the text, then the fields. */
export function touched({ bodies, boards = [], fields }: Unread): string {
  const parts = [...(bodies.length > boards.length ? [t('Text')] : []), ...(boards.length ? [t('Board')] : []), ...new Set(fields.map((field) => FIELD_NAMES[field.split(':')[0]!] ?? field))];
  return `${listed(parts.slice(0, 3))}${parts.length > 3 ? '…' : ''}`;
}
/** Names, as far as they are any use. */
export const named = (by: Pick<Caller, 'name'>[]): string => (by.length > 3 ? t('{by} and {n} more', { by: listed(by.slice(0, 2).map(({ name }) => name)), n: by.length - 2 }) : listed(by.map(({ name }) => name)));

/** In a row, where the faces beside it say who when they are several. */
export function inShort({ kind, by, at }: Need): string {
  const [who, n] = [by[0]?.name ?? '', by.length];
  if (kind === 'late') return t('Did not go out on time');
  if (kind === 'publish') return t('{by} asks to publish', { by: who });
  if (kind === 'answer') return n > 1 ? t('{n} wait for an answer', { n }) : t('{by} waits for an answer', { by: who });
  return kind === 'changes' ? n > 1 ? t('{n} made changes', { n }) : t('{by} made changes', { by: who }) : untilWords(at.slice(0, 10));
}
/** In a row that shows their faces. */
const ASKED: Partial<Record<Need['kind'], string>> = { publish: t('Asks to publish'), answer: t('Waiting for you'), changes: t('Made changes') };
/** In a list of them. */
export const inFull = (need: Need): string => (need.kind === 'changes' ? t('{by} changed {what}', { by: named(need.by), what: touched(need.unread) })
  : need.kind === 'answer' && need.by.length > 1 ? t('{by} wait for an answer', { by: named(need.by) }) : inShort(need));

const AT_MOST = 3;
/** The marks of everybody who is meant, one overlapping the other. How many more there are stands in the last of them. */
export function Faces({ of, size = 18 }: { of: Caller[]; size?: number }) {
  if (!of.length) return <Dot state="back" />;
  return (
    <span className="whose">
      {of.slice(0, AT_MOST).map((one) => (one.guest ? <AgentMark key={`${one.by}:${one.name}`} name={one.name} guest /> : <ByMark key={one.by} by={one.by} size={size} />))}
      {of.length > AT_MOST && <span className="mark mark-letter">+{of.length - AT_MOST}</span>}
    </span>
  );
}

/** What the post's own page has at hand and does not go anywhere for. */
export interface Seeing { publish: () => void; answer: (remark: string, body: string) => void; look: () => void }
/** A row for each, and for each thread, which leads to where it can be seen to. */
export const needItems = (post: Post, needs: Need[], here?: Seeing): MenuItem[] => needs.flatMap((need): MenuItem[] => {
  if (need.kind === 'answer') {
    return need.threads.map(({ caller, at, text, remark, body }) => ({
      id: remark, icon: <Faces of={[caller]} />, hint: ago(at),
      label: text ? t('{by}: {text}', { by: caller.name, text }) : t('{by} waits for an answer', { by: caller.name }),
      run: () => (here ? here.answer(remark, body) : openAt(post, body, remark)),
    }));
  }
  const row = { id: need.kind, label: inFull(need), icon: need.kind === 'late' ? <Dot state="trouble" /> : <Faces of={need.by.slice(0, 1)} />, hint: need.kind === 'back' ? undefined : ago(need.at) };
  if (need.kind === 'publish' || need.kind === 'late') return [{ ...row, run: here?.publish ?? (() => openPublishing(post)) }];
  if (need.kind === 'changes' && here) return [{ ...row, run: here.look }];
  const lang = need.kind === 'changes' && !need.unread.bodies.includes(post.id) ? need.unread.bodies[0]?.split(':')[1] : undefined;
  return [{ ...row, run: () => go(to.text(post, lang ?? post.lang)) }];
});

/**
 * What waits on a post, in a row of a list. `known`: the row says already that
 * something changed, so that only whose changes they are is news.
 * Faces say who, so that the words only have to say what. All of it is behind them.
 */
export function Waiting({ post, needs: every, known }: { post: Post; needs: Need[]; known: boolean }) {
  // The row says itself until when it was put off, and that it did not go out.
  const needs = every.filter(({ kind }) => kind !== 'back' && kind !== 'late');
  const [first] = needs;
  if (!first) return null;
  const all = needs.map(inFull);
  const shown = <><Faces of={first.by} />{!(known && first.kind === 'changes') && <span className="entry-words" aria-hidden="true">{ASKED[first.kind]}</span>}</>;
  if (countOf(needs) === 1) return <span className="entry-need" data-tip={all[0]}>{shown}<span className="unseen">{all[0]}</span></span>;
  return (
    <Pop label={t('For you')} button={(props) => <button type="button" className="entry-need" data-tip={all.join('\n')} aria-label={listed(all)} {...props}>{shown}</button>}>
      {(close) => <Menu items={needItems(post, needs)} onDone={close} />}
    </Pop>
  );
}
