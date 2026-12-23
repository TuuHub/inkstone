// Versions are put by every few minutes. Whoever looks for one thinks of an
// evening of writing, so those made in one go are shown as one, to be opened.

/** As it is kept: whose writing came next, when that began, and when the last letter in it was written. */
export interface Kept { before: string; at: string; wrote?: string | null; name?: string | null }

/** A break as long as this ends a spell of writing. */
const BREAK_MS = 30 * 60_000;

/** When the words of each were written, the latest first, never later than what came after. */
export function timesOf(versions: Kept[]): string[] {
  let latest = '';
  return versions.toReversed().map(({ at, wrote }) => {
    const time = wrote ?? at;
    if (!latest || Date.parse(time) > Date.parse(latest)) latest = time;
    return latest;
  }).reverse();
}

/** The first and the last of each spell, by their places in the list, which has the latest first. */
export function spellsOf(versions: Kept[], day: (at: string) => string): [number, number][] {
  const times = timesOf(versions);
  const spells: [number, number][] = [];
  for (const [index, time] of times.entries()) {
    const spell = spells.at(-1);
    const by = versions[index + 1]?.before;
    // The words of a version were written by whoever the one below it was put by for.
    // One with a name is always in sight, so it stands at the head.
    if (spell && !versions[index]!.name && by !== undefined && by === versions[index]!.before && Date.parse(times[index - 1]!) - Date.parse(time) < BREAK_MS && day(times[index - 1]!) === day(time)) spell[1] = index;
    else spells.push([index, index]);
  }
  return spells;
}
