// Letters, on their way to the disk. Whoever types sends some of them again and
// again, and where every row counts that is a day's worth in a few hours. So
// what somebody types without a rest is put by together. Nobody waits for it to
// see them: whoever has the same text open is told at once. And their writer has
// them until they hear that they are on the disk, so if this stops before that
// they come again. A page says when its writer rests, and then none of it waits.

import * as Y from 'yjs';

/** Whose letters are in something, and whose have to be there before it. */
interface Hands { wrote: Set<number>; leans: Set<number> }
/** Some letters that follow one another, of one writer. */
export interface Drop<Of> extends Hands { from: Of; by: string; parts: Uint8Array[]; numbers: number[] }
interface Well<Of> { drops: Drop<Of>[]; bytes: number; clock: ReturnType<typeof setTimeout> }
/** With more than this it does not wait for more: all of it has to find room in one row. */
const MOST = 1_000_000;

function handsIn(data: Uint8Array): Hands {
  const { structs, ds } = Y.decodeUpdate(data);
  const [wrote, leans] = [new Set<number>(), new Set(ds.clients.keys())];
  for (const struct of structs) {
    wrote.add(struct.id.client);
    if (!(struct instanceof Y.Item)) continue;
    for (const at of [struct.origin, struct.rightOrigin, struct.parent]) if (at instanceof Y.ID) leans.add(at.client);
  }
  return { wrote, leans };
}

export class Ink<Of> {
  private wells = new Map<string, Well<Of>>();

  /** `ms`: how long letters may wait, or 0 where none do. `put`: puts by what came of one text, in its order. */
  constructor(private ms: number, private put: (body: string, drops: Drop<Of>[]) => void) {}

  /** Whether it waits, and does not have to be put by now. Throws on bytes that are not an update. */
  holds(body: string, from: Of, by: string, number: number, data: Uint8Array): boolean {
    if (!this.ms) return false;
    const { wrote, leans } = handsIn(data);
    if ((this.wells.get(body)?.bytes ?? 0) + data.length > MOST) this.pour(body);
    let well = this.wells.get(body);
    if (!well) this.wells.set(body, well = { drops: [], bytes: 0, clock: setTimeout(() => this.pour(body), this.ms) });
    // Of two who write at once each has their own in one piece, as long as none of it leans on what the other wrote meanwhile.
    let mine: Drop<Of> | undefined;
    for (const drop of [...well.drops].reverse()) {
      if (drop.from === from && drop.by === by) { mine = drop; break; }
      if ([...drop.wrote].some((client) => leans.has(client) || wrote.has(client))) break;
    }
    if (!mine) well.drops.push(mine = { from, by, parts: [], numbers: [], wrote: new Set(), leans: new Set() });
    mine.parts.push(data);
    well.bytes += data.length;
    mine.numbers.push(number);
    for (const client of wrote) mine.wrote.add(client);
    for (const client of leans) mine.leans.add(client);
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
