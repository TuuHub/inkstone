// Whether a translation still says what its original says. Beside each stands
// what the original was when it was translated: a short mark for the title and
// one for each block. The marks that are not among them now tell which blocks
// are new or have changed, without the old text and without a server.

export interface Behind {
  title: boolean;
  /** The blocks of the original, by their place, that are new or say something else now. */
  changed: number[];
  /** How many of those it had are not there any more. */
  gone: number;
  /** The same blocks, in another order. */
  moved: boolean;
}

/** FNV-1a. Two blocks of one text that share a mark by chance are one in four billion. */
function markOf(text: string): string {
  let hash = 0x811C_9DC5;
  for (let at = 0; at < text.length; at += 1) hash = Math.imul(hash ^ text.charCodeAt(at), 0x0100_0193);
  return (hash >>> 0).toString(36);
}

/** What to keep beside a translation of this. `blocks`: each part of the text, as it is written. */
export const marksOf = (title: string, blocks: readonly string[]): string => [title.trim(), ...blocks].map(markOf).join('.');

/** Null where it says all the original says, and where nobody has noted what it was made from. */
export function behindOf(marks: string | undefined, title: string, blocks: readonly string[]): Behind | null {
  if (!marks) return null;
  const [named, ...had] = marks.split('.') as [string, ...string[]];
  const now = blocks.map(markOf);
  const left = new Map<string, number>();
  for (const mark of had) left.set(mark, (left.get(mark) ?? 0) + 1);
  const changed = now.flatMap((mark, at) => {
    const more = left.get(mark) ?? 0;
    if (more) left.set(mark, more - 1);
    return more ? [] : [at];
  });
  const gone = [...left.values()].reduce((sum, more) => sum + more, 0);
  const retitled = markOf(title.trim()) !== named;
  const moved = !changed.length && !gone && now.some((mark, at) => mark !== had[at]);
  return retitled || changed.length || gone || moved ? { title: retitled, changed, gone, moved } : null;
}
