// Answers that are asked for again and again, held ready: the built-in pages,
// feeds, and what sites are given. One is made when somebody first wants it, and
// made anew once something that it was made of is not what it was.

import { createHash } from 'node:crypto';

type Bytes = Uint8Array<ArrayBuffer>;
export interface Made {
  body: string;
  headers: Record<string, string>;
  /** The posts it was made of, where that is not all of them. */
  of?: string[];
  /** For one person alone: only its mark is held. */
  isTheirs?: boolean;
}
interface Kept extends Omit<Made, 'body' | 'isTheirs'> {
  turn: string;
  now: () => string;
  /** Tells whoever asks again that nothing is new. */
  mark: string;
  /** Null when it is too large to be held, or for one person alone. */
  body: Bytes | null;
  zipped: Bytes | null;
  size: number;
}

export const markOf = (body: string | Uint8Array): string => `"${createHash('sha256').update(body).digest('base64url').slice(0, 27)}"`;
/** How many may be held, however small they are. */
const MOST = 20_000;

export class Ready {
  /** What was asked for last comes last. */
  private kept = new Map<string, Kept>();
  private size = 0;
  /** Which of them is at an address that anybody may open. */
  private at = new Map<string, string>();

  private moved = -1;

  /** `room`: how many bytes may be held. `moves`: another number when an address may lead elsewhere. `zip`: packs an answer, where nobody else does. */
  constructor(private room: number, private moves: () => number, private zip?: (whole: Bytes) => Bytes) {}

  /** Lets go of all addresses once one of them may lead elsewhere. */
  private look(): void {
    const moved = this.moves();
    if (this.moved !== moved || this.at.size > MOST) this.at.clear();
    this.moved = moved;
  }

  /** What was given at this address before, if that is still what is there. */
  again(request: Request): Response | null {
    // Who would rather have Markdown may get something else there.
    if (!this.at.has(request.url) || /text\/markdown/iu.test(request.headers.get('accept') ?? '')) return null;
    this.look();
    const key = this.at.get(request.url);
    const it = key === undefined ? undefined : this.kept.get(key);
    if (!it?.body || it.turn !== it.now()) return null;
    this.kept.delete(key!);
    this.kept.set(key!, it);
    return this.same(it, request) ?? this.answer(it, it.body, request.headers);
  }
  /** The same as `give`, for what does not depend on who asks. */
  open(request: Request, ...how: [key: string, turn: (of?: string[]) => string, make: () => Made]): Response {
    if (!request.url.includes('?')) {
      this.look();
      this.at.set(request.url, how[0]);
    }
    return this.give(request, ...how);
  }

  /** `turn`: another word whenever something that an answer is made of, or one of these posts, is not what it was. */
  give(request: Request, key: string, turn: (of?: string[]) => string, make: () => Made): Response {
    const there = this.kept.get(key);
    if (there) this.kept.delete(key);
    if (there?.turn === turn(there?.of)) {
      this.kept.set(key, there);
      const same = this.same(there, request);
      if (same) return same;
      if (there.body) return this.answer(there, there.body, request.headers);
    }
    if (there) this.size -= there.size;
    const { body, headers, of, isTheirs } = make();
    const whole = new TextEncoder().encode(body);
    const isHeld = !isTheirs && whole.length <= this.room / 4;
    const it: Kept = { turn: turn(of), now: () => turn(of), of, headers, mark: markOf(whole), body: isHeld ? whole : null, zipped: null, size: isHeld ? whole.length : 0 };
    this.kept.set(key, it);
    this.size += it.size;
    this.clear(it);
    return this.same(it, request) ?? this.answer(it, whole, request.headers);
  }

  /** Nothing is new to whoever has it already. A server in front may have made the mark a weak one when it compressed the answer. */
  private same({ mark, headers }: Kept, request: Request): Response | null {
    const known = request.headers.get('if-none-match');
    if (!known?.split(',').some((one) => one.trim().replace(/^W\//u, '') === mark)) return null;
    return new Response(null, { status: 304, headers: { ETag: mark, 'Cache-Control': headers['Cache-Control'] ?? 'no-cache', ...(headers.Vary ? { Vary: headers.Vary } : {}) } });
  }

  private answer(it: Kept, whole: Bytes, asked: Headers): Response {
    const headers = { ...it.headers, ETag: it.mark };
    const Vary = [it.headers.Vary, 'Accept-Encoding'].filter(Boolean).join(', ');
    if (!this.zip) return new Response(whole, { headers });
    if (!it.body || !asked.get('accept-encoding')?.includes('gzip')) return new Response(whole, { headers: { ...headers, Vary } });
    if (!it.zipped) {
      it.zipped = this.zip(whole);
      it.size += it.zipped.length;
      this.size += it.zipped.length;
    }
    return new Response(it.zipped, { headers: { ...headers, ETag: `W/${it.mark}`, Vary, 'Content-Encoding': 'gzip' } });
  }

  /** Lets go of what nobody has asked for in the longest time, until the rest has room. */
  private clear(but: Kept): void {
    for (const [key, it] of this.kept) {
      if (this.size <= this.room && this.kept.size <= MOST) break;
      if (it !== but && this.kept.delete(key)) this.size -= it.size;
    }
  }
}
