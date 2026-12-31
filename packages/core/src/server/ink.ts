// Letters, on their way to the disk. Whoever types sends some of them again and
// again, and where every row counts that is a day's worth in a few hours. So
// what somebody types without a rest is put by together. Nobody waits for it to
// see them: whoever has the same text open is told at once. And their writer has
// them until they hear that they are on the disk, so if this stops before that
// they come again. A page says when its writer rests, and then none of it waits.

import * as Y from 'yjs';

/** Whose letters are in something, from which of them on, and whose have to be there before it, up to which. */
export interface Hands { wrote: Map<number, number>; leans: Map<number, number> }
/** Some letters that follow one another, of one writer. */
export interface Drop<Of> extends Hands { from: Of; by: string; at?: string; parts: Uint8Array[]; numbers: number[] }
interface Well<Of> { drops: Drop<Of>[]; bytes: number; clock: ReturnType<typeof setTimeout> }
/** With more than this it does not wait for more: all of it has to find room in one row. */
const MOST = 1_000_000;

const least = (of: Map<number, number>, client: number, clock: number) => of.set(client, Math.min(of.get(client) ?? Infinity, clock));
const most = (of: Map<number, number>, client: number, clock: number) => of.set(client, Math.max(of.get(client) ?? 0, clock));

export function handsIn(data: Uint8Array): Hands {
  const { structs, ds } = Y.decodeUpdate(data);
  const [wrote, leans] = [new Map<number, number>(), new Map<number, number>()];
  for (const [client, cuts] of ds.clients) for (const { clock, len } of cuts) most(leans, client, clock + len - 1);
  for (const struct of structs) {
    if (struct instanceof Y.Skip) continue;
    least(wrote, struct.id.client, struct.id.clock);
    if (!(struct instanceof Y.Item)) continue;
    for (const at of [struct.origin, struct.rightOrigin, struct.parent]) if (at instanceof Y.ID) most(leans, at.client, at.clock);
  }
  return { wrote, leans };
}

/** Letters that could not be put by. What others wrote after them, or into them, is not there either until they have come again. */
export class Gaps {
  private from = new Map<string, Map<number, number>>();

  has(body: string): boolean { return this.from.has(body); }

  /** Whether this has to wait for some of somebody else's. Whoever wrote them knows, and learns from what comes after them that they can be sent again. */
  stop(body: string, { wrote, leans }: Hands): boolean {
    return [...this.from.get(body) ?? []].some(([client, clock]) => !wrote.has(client) && (leans.get(client) ?? -1) >= clock);
  }
  lost(body: string, { wrote }: Hands): void {
    if (!wrote.size) return;
    const gaps = this.from.get(body) ?? new Map<number, number>();
    for (const [client, clock] of wrote) least(gaps, client, clock);
    this.from.set(body, gaps);
  }
  /** This is there by now. */
  came(body: string, { wrote }: Hands): void {
    const gaps = this.from.get(body);
    if (!gaps) return;
    for (const [client, clock] of wrote) if (clock <= (gaps.get(client) ?? -1)) gaps.delete(client);
    if (!gaps.size) this.from.delete(body);
  }
}

export class Ink<Of> {
  private wells = new Map<string, Well<Of>>();

  /** `ms`: how long letters may wait, or 0 where none do. `put`: puts by what came of one text, in its order. */
  constructor(private ms: number, private put: (body: string, drops: Drop<Of>[]) => void) {}

  /** Whether it waits, and does not have to be put by now. Throws on bytes that are not an update. */
  holds(body: string, from: Of, by: string, number: number, data: Uint8Array, at = ''): boolean {
    if (!this.ms) return false;
    // A change of words may have to be compared with what is waiting.
    if (at && this.wells.has(body)) { this.pour(body); return false; }
    const { wrote, leans } = handsIn(data);
    if ((this.wells.get(body)?.bytes ?? 0) + data.length > MOST) this.pour(body);
    let well = this.wells.get(body);
    if (!well) this.wells.set(body, well = { drops: [], bytes: 0, clock: setTimeout(() => this.pour(body), this.ms) });
    // Of two who write at once each has their own in one piece, as long as none of it leans on what the other wrote meanwhile.
    let mine: Drop<Of> | undefined;
    for (const drop of [...well.drops].reverse()) {
      if (drop.from === from && drop.by === by) { mine = drop; break; }
      if ([...drop.wrote.keys()].some((client) => leans.has(client) || wrote.has(client))) break;
    }
    if (!mine) well.drops.push(mine = { from, by, at, parts: [], numbers: [], wrote: new Map(), leans: new Map() });
    mine.parts.push(data);
    well.bytes += data.length;
    mine.numbers.push(number);
    for (const [client, clock] of wrote) least(mine.wrote, client, clock);
    for (const [client, clock] of leans) most(mine.leans, client, clock);
    return true;
  }

  private pour(body: string): void {
    const well = this.wells.get(body);
    if (!well) return;
    clearTimeout(well.clock);
    this.wells.delete(body);
    this.put(body, well.drops);
  }

  /** Everything goes to the disk now: somebody is about to look, or to do something else. */
  settle(): void { for (const body of [...this.wells.keys()]) this.pour(body); }
}
