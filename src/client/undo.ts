// Taking something back: what was deleted, with a moment to think again, and
// what was changed beside the text. ⌘Z goes back one thing after another in the
// order they were done, whether it was in the text or beside it.

import type { Editor } from '@tiptap/core';
import { ySyncPluginKey, yUndoPluginKey } from '@tiptap/y-tiptap';
import * as React from 'react';

import { inLang, langField, type Post } from '#core/shared/model.ts';
import { followTitle, pastedTitle, popPaste, rememberTitle } from './title-paste.ts';
import { t } from '#core/shared/words.ts';
import { api, Refused } from './api.ts';
import { titleOf, useWorld } from './library.tsx';
import { note } from './log.ts';
import { FIELD_NAMES } from './names.ts';
import { pressed } from '#ui/keys.ts';
import type { Step } from './sync/steps.ts';
import type { Sync } from './sync/sync.ts';
import { hushSteps, say } from './ui/ui.tsx';

type Model = 'post' | 'tag' | 'remark' | 'space' | 'block';

/** The button that takes back what was just done. */
export const undoing = (sync: Sync, run: () => void) => ({ label: t('Undo'), run: () => sync.steps.takingBack(run), steps: true });

/** What was in a record, to make another like it. */
export const bare = <R extends { id: string; createdAt: string; updatedAt: string }>({ id: _, createdAt: __, updatedAt: ___, ...fields }: R) => fields;

/**
 * It is off every list at once; the server hears of it when the notice is gone,
 * and not before. After that ⌘Z still brings it back: a post out of the trash,
 * anything else made anew.
 * `along`: what goes with it. `last`: what else is to change once it is certain. `back`: after it was brought back.
 * `again`: asked just before it goes, says how to make it anew.
 */
export function remove(sync: Sync, model: Model, which: string | string[], { along = [], last, back, again, said = t('Deleted') }: { along?: string[]; last?: () => void; back?: () => void; again?: () => () => void; said?: string } = {}): void {
  const ids = [which].flat();
  const [id] = ids;
  note('deleted', model, ids.join(' '), along.length > 0 && `and ${along.length} under it`);
  let shut = () => {};
  const record = model === 'space' ? sync.spaces.find((space) => space.id === id) : model === 'block' ? sync.blocks.find((block) => block.id === id) : undefined;
  let anew: (() => void) | null = null;
  const held = sync.hold(model, [...ids, ...along], () => {
    anew = again?.() ?? (record ? () => { if (model === 'space') { const { says: _, shared: __, ...rest } = bare(record) as Record<string, unknown>; sync.createSpace(rest); } else sync.createBlock(bare(record) as object); } : null);
    last?.();
    for (const one of ids) sync.remove(model, one);
    shut();
  });
  const step = sync.steps.add(() => {
    if (held.back()) { shut(); back?.(); return true; }
    if (model === 'post') {
      if (sync.status === 'offline') return 'waits';
      void Promise.all(ids.map((one) => api.bringBack(one))).then(() => back?.(), () => say(t('Failed, try again'), { bad: true }));
      return true;
    }
    if (!anew) return false;
    anew();
    return true;
  });
  shut = say(said, { icon: 'trash', action: { label: t('Undo'), run: () => { if (held.back()) { sync.steps.drop(step); back?.(); } } }, onGone: held.done });
}

/** Says that what agents did in these posts was kept, and how to have it looked over again. */
export function keeping(sync: Sync, all: { post: string; kept: string | null }[]): void {
  const done = all.flatMap(({ post, kept }) => (kept ? [{ post, kept }] : []));
  if (done.length) unkeeping(sync, done, t('Kept@changes'), { icon: 'check' });
}

function unkeeping(sync: Sync, all: { post: string; kept: string }[], said: string, how: { icon: 'check' } | { bad: true }): void {
  const back = async () => {
    const went = await Promise.allSettled(all.map(({ post, kept }) => api.unkeep(post, kept)));
    const failed = went.map((one) => (one.status === 'rejected' ? one.reason as unknown : null));
    // The server has none of it any more, so asking again helps nobody.
    const isOver = (error: unknown) => error instanceof Refused && error.status === 404;
    const left = all.filter((_, index) => failed[index] !== null && !isOver(failed[index]));
    if (left.length) unkeeping(sync, left, t('Failed, try again'), { bad: true });
    else if (failed.some(isOver)) say(t('Too late to undo'), { bad: true });
  };
  const step = sync.steps.add(() => { if (sync.status === 'offline') return 'waits'; void back(); return true; }, all.length === 1 ? all[0]!.post : undefined, 'bad' in how);
  say(said, { ...how, action: { label: t('Undo'), steps: true, run: () => { sync.steps.drop(step); void back(); } } });
}

// --- In the order it was done -----------------------------------------------------------

interface Item { meta: Map<unknown, unknown> }
interface History {
  undo: () => Item | null;
  redo: () => Item | null;
  stopCapturing: () => void;
  undoStack: Item[];
  redoStack: Item[];
  on: (event: 'stack-item-added' | 'stack-item-updated' | 'stack-item-popped', listen: (event: { stackItem: Item; type: 'undo' | 'redo'; origin: unknown }) => void) => void;
  off: History['on'];
}
type Way = 'undo' | 'redo';
const AT = 'inkstone:at';
const historyOf = (editor: Editor | null) => (editor && !editor.isDestroyed ? (yUndoPluginKey.getState(editor.state) as { undoManager?: History } | undefined)?.undoManager : undefined);
const topOf = (editor: Editor | null, way: Way) => historyOf(editor)?.[way === 'undo' ? 'undoStack' : 'redoStack'].at(-1);

/** Capture the paste separately from typing on either side, even in the same second. */
export function pastePost(editor: Editor, sync: Sync, post: Post, lang: string, title: string, putBody: () => void): void {
  const history = historyOf(editor);
  const before = history?.undoStack.length ?? 0;
  history?.stopCapturing();
  putBody();
  history?.stopCapturing();
  const item = history?.undoStack[before];
  const field = langField(post, 'title', lang);
  if (item) rememberTitle(item, { field, was: inLang(post, 'title', lang), set: title });
  sync.update('post', post.id, { [field]: title }, Boolean(item));
}

/** When it was made: long ago, where that is not known. */
const madeAt = (item: Item | undefined) => Number(item?.meta.get(AT) ?? 0);

/** The text that is open, for ⌘Z to know what was written in it, and when. */
let open: { editor: Editor; post: string } | null = null;

/** Whether the latest is in the text or beside it. `near`: only what has to do with the open post. */
function latest(sync: Sync, way: Way, near = false): 'text' | 'beside' | null {
  const step = sync.steps.last(way, near ? open?.post : undefined);
  const top = topOf(open?.editor ?? null, way);
  if (!step) return top ? 'text' : null;
  return madeAt(top) > step.at ? 'text' : 'beside';
}

/** What a step was about, in a few words. */
function nameOf(sync: Sync, { changes }: Step): string {
  const [first] = changes;
  if (first?.model !== 'post') return '';
  const field = FIELD_NAMES[Object.keys(first.was)[0]!.split(':')[0]!] ?? '';
  const post = first.id === open?.post ? undefined : sync.posts.find(({ id }) => id === first.id);
  return post ? `${titleOf(post)} · ${field}` : field;
}

function goBack(sync: Sync, way: Way, near = false): void {
  const where = latest(sync, way, near);
  if (where === 'text') {
    const { editor, post } = open!;
    const history = historyOf(editor);
    const title = pastedTitle(topOf(editor, way));
    if (!title || !history) { editor.commands[way](); return; }
    const stack = way === 'undo' ? history.undoStack : history.redoStack;
    if (!popPaste(stack, () => history[way]())) {
      const { field, was, set } = title;
      sync.steps.fieldOnly({ model: 'post', id: post, was: { [field]: was }, set: { [field]: set } }, way);
    }
    return;
  }
  if (where !== 'beside') return;
  const step = sync.steps[way](near ? open?.post : undefined, madeAt(topOf(open?.editor ?? null, way)));
  // Others had written over it, and it is off the list now: then the one before it, which can be in the text.
  if (!step) { goBack(sync, way, near); return; }
  if (step === 'waits') { say(t('Offline, cannot undo'), { bad: true }); return; }
  hushSteps();
  const what = nameOf(sync, step);
  say(what ? t(way === 'undo' ? 'Undone: {what}' : 'Redone: {what}', { what }) : t(way === 'undo' ? 'Undone' : 'Redone'));
}

/** For the menu of a page, where there may be no ⌘ to press. */
export const canGoBack = (sync: Sync, way: Way): boolean => latest(sync, way, true) !== null;
export const goBackHere = (sync: Sync, way: Way): void => goBack(sync, way, true);

const isWritten = (at: Element) => at.closest('input:not([type="checkbox"], [type="radio"]), textarea, select, [contenteditable="true"]') !== null;

/** Listens for ⌘Z everywhere. A field somebody types in has its own, and so does whatever is open over the page. */
export function useUndoKeys(): void {
  const { sync } = useWorld();
  React.useEffect(() => {
    const press = (event: KeyboardEvent) => {
      const way = pressed('⌘Z', event) ? 'undo' : pressed('⌘⇧Z', event) ? 'redo' : null;
      const at = event.target;
      if (!way || event.isComposing || !(at instanceof Element) || document.querySelector('dialog[open], .hang')) return;
      const inText = Boolean(open && at === open.editor.view.dom);
      if (!inText && isWritten(at)) return;
      const where = latest(sync, way, inText);
      // The text knows best how to go back in itself.
      if (!where || (inText && where === 'text' && !pastedTitle(topOf(open!.editor, way)))) return;
      event.preventDefault();
      event.stopPropagation();
      goBack(sync, way, inText);
    };
    document.addEventListener('keydown', press, true);
    return () => document.removeEventListener('keydown', press, true);
  }, [sync]);
}

/** Notes when each step in the history of a text was made. */
export function useTextHistory(editor: Editor | null, post: string): void {
  const { sync } = useWorld();
  React.useEffect(() => {
    if (!editor) return undefined;
    const mine = { editor, post };
    open = mine;
    const history = historyOf(editor);
    const note = ({ stackItem, type, origin }: { stackItem: Item; type: Way; origin: unknown }) => {
      stackItem.meta.set(AT, Date.now());
      if (type === 'undo' && origin === ySyncPluginKey) sync.steps.wrote();
    };
    const title = ({ stackItem, type }: { stackItem: Item; type: Way }) => {
      const other = topOf(editor, type === 'undo' ? 'redo' : 'undo');
      const record = sync.posts.find((one) => one.id === post);
      if (!record || !other) return;
      const change = followTitle(stackItem, other, type, record);
      if (change) sync.update('post', post, { [change.field]: change.value }, true);
    };
    history?.on('stack-item-popped', title);
    history?.on('stack-item-added', note);
    history?.on('stack-item-updated', note);
    return () => {
      history?.off('stack-item-popped', title);
      history?.off('stack-item-added', note);
      history?.off('stack-item-updated', note);
      if (open === mine) open = null;
    };
  }, [editor, post, sync]);
}
