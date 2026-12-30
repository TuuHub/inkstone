// What an agent did in a run, kept and done again. `serve` stands in front of the
// demo and writes down every tool call; `replay` makes the same calls, in the same
// order, on a fresh demo of the build that is there now, so that a change to the
// product is measured on the same input. Where the follow-ups were given in the
// run, the replay keeps the first drawings after the same call.
//
// It cannot measure a change to what an agent reads and then acts on: the list of
// tools, their descriptions and schemas, the guides and the instructions. Nor
// what an agent would have done on another answer than it got: its next call is
// the recorded one, whatever this one said. Such a change takes new runs.

import type { Server } from 'bun';

/** One tool call, as it was made and answered. */
export interface Said {
  /** In the order they arrived. */
  n: number;
  /** Of which task, where that can be told. */
  task: string | null;
  name: string;
  input: Record<string, unknown>;
  /** It was refused. */
  error: boolean;
  answer: string;
}
/** A change asked for by another way than a tool: it is noted, and not made again. */
export interface Outside { n: number; outside: string }
export type Kept = Said | Outside;

export type Answer = Pick<Said, 'error' | 'answer'>;

interface Reply { id?: unknown; result?: { content?: { text?: string }[]; isError?: boolean }; error?: unknown }
export const answerOf = ({ result, error }: Reply): Answer => ({ error: Boolean(error) || Boolean(result?.isError), answer: result?.content?.[0]?.text ?? JSON.stringify(error ?? result ?? null) });

// --- Keeping --------------------------------------------------------------------------------------

/** Passes all on to the demo at `server`, and tells `keep` what tools were called. */
export function recorder(port: number, server: string, keep: (entry: Kept) => void): Server<undefined> {
  let n = 0;
  return Bun.serve({
    port,
    async fetch(request, proxy) {
      // `wait` answers when it has something to say.
      proxy.timeout(request, 0);
      const { pathname, search } = new URL(request.url);
      const reads = request.method === 'GET' || request.method === 'HEAD' || request.method === 'OPTIONS';
      const body = reads ? undefined : await request.arrayBuffer();
      const mcp = /^\/mcp\/?$/u.test(pathname);
      let calls: { id?: unknown; method?: string; params?: { name: string; arguments?: Record<string, unknown> }; n: number }[] = [];
      if (mcp && body) {
        const said = await Promise.try(() => JSON.parse(new TextDecoder().decode(body)) as (typeof calls)[number] | typeof calls).catch(() => []);
        calls = [said].flat().filter((one) => one.method === 'tools/call').map((one) => ({ ...one, n: ++n }));
      } else if (!reads) {
        keep({ n: ++n, outside: `${request.method} ${pathname}` });
      }
      const headers = new Headers(request.headers);
      headers.delete('host');
      if (calls.length) headers.set('accept-encoding', 'identity');
      const pass = () => fetch(server + pathname + search, { method: request.method, headers, body, redirect: 'manual', decompress: false });
      if (!calls.length) return pass();
      let response: Response;
      let text: string;
      try {
        response = await pass();
        text = await response.text();
      } catch (error) {
        // No tool answered, so none is made again. It is told of all the same.
        for (const call of calls) keep({ n: call.n, outside: `${call.params!.name} was not answered (${(error as Error).message})` });
        return new Response('The server did not answer', { status: 502 });
      }
      const replies = [await Promise.try(() => JSON.parse(text) as Reply | Reply[]).catch(() => ({ error: text }))].flat() as Reply[];
      for (const call of calls) {
        const reply = replies.find((one) => one.id === call.id) ?? replies[0]!;
        keep({ n: call.n, task: null, name: call.params!.name, input: call.params!.arguments ?? {}, ...answerOf(reply) });
      }
      const kept = new Headers(response.headers);
      kept.delete('content-length');
      return new Response(text, { status: response.status, headers: kept });
    },
  });
}

export const calls = (file: string) => file.split('\n').filter(Boolean).map((line) => JSON.parse(line) as Kept).toSorted((a, b) => a.n - b.n);
export const lines = (all: Kept[]) => all.map((one) => `${JSON.stringify(one)}\n`).join('');

/** What a server makes up: ids, names of files by what is in them, versions of texts. */
const MADE = /[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}|[\da-f]{8,}(?:-[\da-f]{8})?/gu;
/** Those of a text. A date or another long number fits the shape too, and is somebody's words, unless it stands where only the server writes: `version`. */
const madeIn = (text: string, sure = false): string[] => (text.match(MADE) ?? []).filter((one) => sure || !/^[\d-]+$/u.test(one));

/** A title as the server looks for it (core/server/agents.ts). */
const titled = (title: string) => title.toLowerCase().replace(/[《》〈〉「」『』“”"]/gu, '').replace(/\s+/gu, ' ').trim();

/**
 * Each call with its task: the post it names, by id or title. One that names
 * none, such as `attach`, is of the task whose call first uses what it gave.
 */
export function byTask(all: Kept[], posts: Record<string, string>, titles: Record<string, string>): Kept[] {
  const named = new Map(Object.entries(posts).flatMap(([task, post]) => [[post, task], [titled(titles[task] ?? task), task]]));
  const out = all.map((one) => ('name' in one ? { ...one, task: named.get(String(one.input.post)) ?? named.get(titled(String(one.input.post))) ?? null } : one));
  // From the last: what a call gave may be used by one that is itself placed only by a later one.
  for (const [at, one] of [...out.entries()].reverse()) {
    if (!('name' in one) || one.task) continue;
    // What it was said itself, such as a title that looks like one of these, is not what it gave.
    const took = JSON.stringify(one.input);
    const gave = madeIn(one.answer).filter((made) => !named.has(made) && !took.includes(made));
    const user = out.slice(at + 1).find((later): later is Said => 'name' in later && later.task !== null && gave.some((made) => JSON.stringify(later.input).includes(made)));
    one.task = user?.task ?? null;
  }
  return out;
}

// --- Doing it again -------------------------------------------------------------------------------

/** What was so then, and what stands for it now. */
export type Known = Map<string, string>;

/** The same value, with all that is known to differ now put in. */
export function moved<T>(known: Known, value: T): T {
  if (!known.size) return value;
  const sought = new RegExp([...known.keys()].toSorted((a, b) => b.length - a.length).map((one) => one.replace(/[$()*+.?[\\\]^{|}]/gu, '\\$&')).join('|'), 'gu');
  const walk = (one: unknown): unknown => (typeof one === 'string' ? one.replace(sought, (found) => known.get(found)!)
    : Array.isArray(one) ? one.map(walk)
      : one && typeof one === 'object' ? Object.fromEntries(Object.entries(one).map(([key, inner]) => [key, walk(inner)]))
        : one);
  return walk(value) as T;
}

const read = (text: string): unknown => {
  try { return JSON.parse(text) as unknown; } catch { return text; }
};
/**
 * By two answers to one call: what each thing the server named in the first is
 * called in the second. A name an agent made up, such as an item's, is left as
 * it is: put in everywhere, it would change the agent's own words.
 */
export function learn(known: Known, was: string, now: string, own: ReadonlySet<string> = new Set()): void {
  const walk = (a: unknown, b: unknown, under = ''): void => {
    if (typeof a === 'string' && typeof b === 'string') {
      if (a === b) return;
      const [before, after] = [madeIn(a, under === 'version'), madeIn(b, under === 'version')];
      // Where one has more of them, which is which cannot be told. What is then not known shows as a call that fails.
      if (before.length === after.length) for (const [at, one] of before.entries()) if (one !== after[at] && !own.has(one)) known.set(one, after[at]!);
    } else if (a && b && typeof a === 'object' && typeof b === 'object') {
      // The words of a thing on a board are not the server's, whatever they look like.
      for (const [name, inner] of Object.entries(a)) if (name !== 'text' || !('kind' in a)) walk(inner, (b as Record<string, unknown>)[name], name);
    }
  };
  walk(read(was), read(now));
}

export type Otherwise = 'refused now' | 'taken now' | 'another answer';

/** Some answers are no error and still say that nothing was done: the conventions are asked for first, or somebody else wrote there. */
const taken = ({ error, answer }: Answer) => !error && (answer.startsWith('{') || !answer.includes('Nothing was written'));

/** By what a server calls its own times: `at`, `updated_at`, `createdAt`. */
const WHEN = /(?:^at|^timestamp|^until|_at|At)$/u;
/** When it was is never the same, and is nothing to tell of. A time in the words of a board or a text is somebody's, and stays. */
const plain = (answer: string): string => {
  const said = read(answer);
  return typeof said === 'string' ? answer : JSON.stringify(said, (name, value: unknown) => (WHEN.test(name) && typeof value === 'string' && /^\d{4}-\d\d-\d\dT[\d:.]+Z$/u.test(value) ? 'then' : value));
};

/** How the answer of now is another than that of then, once what only has another name is put right. */
export function otherwise(known: Known, was: Answer, now: Answer): Otherwise | null {
  if (taken(was) !== taken(now)) return taken(was) ? 'refused now' : 'taken now';
  return plain(moved(known, was.answer)) === plain(now.answer) ? null : 'another answer';
}

export interface Differed { n: number; task: string | null; name: string; how: Otherwise; was: string; now: string }

/** Where two texts part, and a little of each from there. */
const parting = (a: string, b: string): [string, string] => {
  let at = 0;
  while (at < a.length && a[at] === b[at]) at += 1;
  const from = Math.max(0, at - 40);
  return [a.slice(from, from + 200), b.slice(from, from + 200)];
};

/** What answers held so far, and what the agent had said before any of them did: its own names for things. */
export interface Names { answered: Set<string>; own: Set<string> }
export const noNames = (): Names => ({ answered: new Set(), own: new Set() });

/** Makes the calls again, one after another. `known` starts with what the fresh demo calls its own; it and `names` go on from one round of calls to the next. */
export async function again(all: Said[], known: Known, ask: (name: string, input: Record<string, unknown>) => Promise<Answer>, { answered, own }: Names = noNames()): Promise<{ said: Said[]; differed: Differed[] }> {
  const said: Said[] = [];
  const differed: Differed[] = [];
  for (const one of all) {
    for (const made of madeIn(JSON.stringify(one.input))) if (!answered.has(made)) own.add(made);
    for (const made of madeIn(one.answer)) answered.add(made);
    const input = moved(known, one.input);
    const now = await ask(one.name, input);
    learn(known, one.answer, now.answer, own);
    const how = otherwise(known, one, now);
    if (how) {
      const [was, is] = parting(plain(moved(known, one.answer)), plain(now.answer));
      differed.push({ n: one.n, task: one.task, name: one.name, how, was, now: is });
    }
    said.push({ ...one, input, error: now.error, answer: now.answer });
  }
  return { said, differed };
}
