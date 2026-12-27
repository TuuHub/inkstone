// What stood in the fields of a post before somebody changed it. The text has
// its versions; this is the same for all that is beside it: the cover, the
// title, the tags. Made from the log, so it reaches back to the first change.

import { BY_LANGUAGE, langField, type Fact, type Post } from './model.ts';

type Fields = Record<string, unknown>;

/** `was` brings it back as it stood before, `now` is what it was changed to. */
export interface Past { id: number; field: string; by: string; at: string; was: Fields; now: Fields }
/** One change in the log, the latest first. */
export interface Step { sync: number; by: string; at: string; was: Fields }

/** What belongs to one picture goes and comes back with it. */
const COVER = ['shareImage', 'shareImageAlt', 'shareImageCaption', 'shareImageBy'];
/** The others, each by itself. Where it lies and how far along it is are plain to see and have no place here. */
const SINGLE = ['tags', 'authors', 'credits', 'slug', 'publishedAt', 'visibility', 'paywall', 'featured', 'comments', 'langs', 'keptBack', 'canonical', 'noindex', 'facts'];
/** Written letter by letter: one spell of it is one change. */
const TYPED = /title|excerpt|seo|^facts$|^own:/iu;
export const SPELL_MS = 2 * 60_000;

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** Whether something that was there is not there any more. What was only added to has lost nothing. */
function lost(field: string, was: unknown, now: unknown): boolean {
  // A detail is there as long as one goes on from what it said.
  if (field === 'facts') return ((was ?? []) as Fact[]).some((one) => (one.name + one.value).trim() !== '' && !((now ?? []) as Fact[]).some(({ name, value }) => name.startsWith(one.name) && value.startsWith(one.value)));
  if (Array.isArray(was)) return was.some((one) => !Array.isArray(now) || !now.some((other) => same(one, other)));
  if (typeof was === 'string') return was.trim() !== '' && !(typeof now === 'string' && now.startsWith(was));
  return was !== null && was !== undefined && !same(was, now);
}

const length = (value: unknown): number => (typeof value === 'string' ? value.trim().length : Array.isArray(value) ? (value as Partial<Fact>[]).reduce((sum, { name, value: said }) => sum + length(name) + length(said), 0) : 0);
const muchLess = (now: unknown, was: unknown) => length(was) > 0 && length(now) <= length(was) / 2;

/** What can be brought back in a post, by the field that names it, for the text in this language. */
function kindsOf(post: Post, body: string, steps: Step[]): [string, string[]][] {
  const lang = body.split(':')[1] ?? post.lang;
  const own = new Set([...Object.keys(post), ...steps.flatMap(({ was }) => Object.keys(was))].filter((key) => key.startsWith('own:')));
  return [['shareImage', COVER], ...[...BY_LANGUAGE.map((field) => langField(post, field, lang) as string), ...SINGLE, ...own].map((key): [string, string[]] => [key, [key]])];
}

export function pastOf(post: Post, body: string, steps: Step[], most = 100): Past[] {
  const found: Past[] = [];
  for (const [field, keys] of kindsOf(post, body, steps)) {
    const pick = (record: Fields): Fields => Object.fromEntries(keys.map((key) => [key, record[key] ?? (key.includes(':') ? '' : null)]));
    let now = pick(post as unknown as Fields);
    let last: { past: Past; typed: boolean; at: string } | null = null;
    for (const { sync, by, at, was: before } of steps) {
      const was = { ...now, ...Object.fromEntries(keys.filter((key) => key in before).map((key) => [key, before[key]])) };
      if (same(was, now)) continue;
      const typed = TYPED.test(field) || (field === 'shareImage' && was.shareImage === now.shareImage);
      if (last?.typed && typed && last.past.by === by && Date.parse(last.at) - Date.parse(at) < SPELL_MS) {
        // How it began, unless more was written since and most of that is gone again.
        if (!muchLess(last.past.now[field], last.past.was[field]) || length(was[field]) > length(last.past.was[field])) last.past.was = was;
        last.at = at;
      }
      else {
        last = { past: { id: sync, field, by, at, was, now }, typed, at };
        found.push(last.past);
      }
      now = was;
    }
  }
  const seen = new Set<string>();
  return found.filter(({ was, now }) => Object.keys(was).some((key) => lost(key, was[key], now[key]))).sort((a, b) => b.id - a.id).filter(({ was }) => {
    // Once each, and not what is back already.
    const it = JSON.stringify(was);
    if (seen.has(it) || Object.entries(was).every(([key, value]) => same(value, (post as unknown as Fields)[key] ?? (key.includes(':') ? '' : null)))) return false;
    seen.add(it);
    return true;
  }).slice(0, most);
}
