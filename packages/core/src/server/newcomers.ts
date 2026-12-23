// What is given to a browser that has nothing of the library yet. That is all
// of it, and working it out for each of them is the most that anybody ever asks
// of the server. So it is held ready, as it was a while ago: the browser then
// hears by its line what came since, as it does whenever it was away.

import { postOfBody } from '../shared/model.ts';
import { packOf, packsFor, writePack, type Packed } from '../shared/packs.ts';
import { Kept } from './held.ts';
import type { Member, Sight } from './people.ts';
import type { Store } from './store.ts';

type Bytes = Uint8Array<ArrayBuffer>;
type Zip = (whole: Bytes) => Bytes;
/** A pack as it was made. `revs`: how each text of each post in it stood, and 0 for a post that had none. */
interface Pack { bytes: Bytes; isZipped: boolean; revs: Map<string, [body: string, rev: number][]>; size: number }

/** After so many changes to it the library is written out anew for the next who come. */
const CHANGES = 1000;
/** A pack is made anew once this part of its texts was written in. */
const STALE = 1 / 8;

export class Newcomers {
  private all: { last: number; bytes: Bytes; isZipped: boolean } | null = null;
  /** What was asked for last comes last. */
  private packs = new Map<string, Pack>();
  private size = 0;
  private laid = new Kept<Map<string, string[][]>>(1);
  private named = new Kept<Map<string, string[]>>(1);

  /** `room`: how many bytes of packs may be held. `zip`: packs an answer, where nobody else does. */
  constructor(private store: Store, private room: number, private zip?: Zip) {}

  private answer(bytes: Bytes, isZipped: boolean, type: string): Response {
    return new Response(bytes, { headers: { 'Content-Type': type, 'Cache-Control': 'no-store', ...(isZipped ? { 'Content-Encoding': 'gzip' } : {}) } });
  }

  /** The records, and how far the log was with them. `reach`: what of the library is theirs, to say again on the line. */
  library(request: Request, me: Member, sight: Sight, reach: string): Response {
    const zip = request.headers.get('accept-encoding')?.includes('gzip') ? this.zip : undefined;
    const { store } = this;
    const make = () => {
      const last = store.last();
      const whole = new TextEncoder().encode(JSON.stringify({ type: 'all', db: store.id, run: store.run, sync: last, reach, records: sight.records() }));
      return { last, bytes: zip ? zip(whole) : whole, isZipped: zip !== undefined };
    };
    // Whoever sees a part of it is given that as it is now, as what they see may depend on who they are.
    const held = me.spaces === null ? this.all : null;
    const isGood = held && held.isZipped === (zip !== undefined) && held.last <= store.last() && store.last() - held.last <= CHANGES;
    const it = isGood ? held : make();
    if (me.spaces === null) this.all = it.bytes.length <= this.room / 4 ? it : null;
    return this.answer(it.bytes, it.isZipped, 'application/json');
  }

  /** The posts of each space, by the pack they are in. */
  private layout(): Map<string, string[][]> {
    return this.laid.of('', String(this.store.changed('place')), () => new Map([...Map.groupBy(this.store.list('post'), ({ space }) => space)].map(([space, posts]) => {
      const packs: string[][] = Array.from({ length: packsFor(posts.length) }, () => []);
      for (const { id } of posts) packs[packOf(id, packs.length)]!.push(id);
      return [space, packs];
    })));
  }

  /** The texts of each post. One that came in place of another is not among them, and is asked for by itself. */
  private bodies(): Map<string, string[]> {
    const heads = this.store.heads();
    return this.named.of('', String(heads.size), () => Map.groupBy(heads.keys(), postOfBody));
  }

  /** How many packs there are of each space that they see all of. */
  counts(sight: Sight): Record<string, number> {
    return Object.fromEntries([...this.layout()].flatMap(([space, packs]) => (sight.space(space) ? [[space, packs.length]] : [])));
  }

  /** The texts of some of the posts of a space, or null when there is no such pack. */
  pack(request: Request, space: string, index: number, of: number): Response | null {
    const packs = this.layout().get(space);
    const posts = packs?.length === of ? packs[index] : undefined;
    if (!posts) return null;
    const zip = request.headers.get('accept-encoding')?.includes('gzip') ? this.zip : undefined;
    const key = `${space} ${index} ${of}`;
    const there = this.packs.get(key);
    const it = there && there.isZipped === (zip !== undefined) && this.isGood(there, posts) ? there : this.make(posts, zip);
    if (there) { this.packs.delete(key); this.size -= there.bytes.length; }
    this.packs.set(key, it);
    this.size += it.bytes.length;
    for (const [other, { bytes }] of this.packs) if (this.size > this.room && this.packs.delete(other)) this.size -= bytes.length;
    return this.answer(it.bytes, it.isZipped, 'application/octet-stream');
  }

  /** Whether it is nearly what is there. What was written in since is asked for by itself. Nothing in it may have left the space. */
  private isGood({ revs, size }: Pack, posts: string[]): boolean {
    const [there, heads] = [new Set(posts), this.store.heads()];
    let behind = 0;
    for (const [post, bodies] of revs) {
      if (!there.has(post)) return false;
      for (const [body, rev] of bodies) if ((heads.get(body) ?? 0) !== rev) behind += 1;
    }
    for (const post of posts) if (!revs.has(post)) behind += 1;
    return behind <= size * STALE;
  }

  private make(posts: string[], zip?: Zip): Pack {
    const all = this.bodies();
    const texts: Packed[] = [];
    // What has no room in it is asked for by itself.
    let left = this.room / 8;
    const revs: Pack['revs'] = new Map(posts.map((post) => [post, (all.get(post) ?? [post]).map((body) => {
      const { rev, state } = this.store.body(body);
      left -= state.length;
      if (rev && left >= 0) texts.push({ body, rev, state });
      return [body, rev];
    })]));
    const whole = writePack(texts);
    return { bytes: zip ? zip(whole) : whole, isZipped: zip !== undefined, revs, size: Math.max(posts.length, texts.length) };
  }
}
