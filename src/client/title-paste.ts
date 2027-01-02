// The first line and the body arrived in one paste. The title travels with the body's undo item.
import type { PostFields } from '#core/shared/model.ts';

interface Item { meta: Map<unknown, unknown> }
interface Title { field: keyof PostFields; was: string; set: string }
const TITLE = 'inkstone:title';

export const pastedTitle = (item: Item | undefined) => item?.meta.get(TITLE) as Title | undefined;

/** Yjs skips items with nothing left to undo. Never let it take an earlier edit with a title. */
export function popPaste(stack: Item[], pop: () => Item | null): Item | null {
  const earlier = stack.splice(0, stack.length - 1);
  try { return pop(); }
  finally { stack.unshift(...earlier); }
}

export function rememberTitle(item: Item, title: Title): void {
  item.meta.set(TITLE, title);
}

export function followTitle(item: Item, other: Item, way: 'undo' | 'redo', post: Partial<PostFields>) {
  const title = pastedTitle(item);
  if (!title) return null;
  const { field, was, set } = title;
  const expected = way === 'undo' ? set : was;
  if ((post[field] ?? '') !== expected) return null;
  rememberTitle(other, title);
  return { field, value: way === 'undo' ? was : set };
}
