// Where each of all that flies is: thrown, slowed by the air, pulled down, and
// back up from the floor. Nothing here is drawn.

export const SPARK = 0, SPLINTER = 1, RING = 2, SMOKE = 3, STAR = 4, DUST = 5, CRACK = 6, BEAM = 7, CONFETTI = 8, PIXEL = 9, DROP = 10, BUBBLE = 11, THING = 12;
export type Colour = readonly [red: number, green: number, blue: number];

export interface Flying {
  kind: number; x: number; y: number; colour: Colour; life: number;
  /** Half of how long and how wide it is, in px. */
  long: number; wide: number;
  vx?: number; vy?: number; angle?: number; spin?: number; alpha?: number;
  /** How much of itself it adds to a dark page, from 0 to 1. */
  glows?: number;
  falls?: number; slows?: number;
  /** How many times as large it gets. */
  grows?: number;
  /** So many seconds from now. */
  after?: number;
  /** Bounces off the floor and the walls, rolls out and lies there. */
  lands?: boolean;
  /** As long as it is fast. */
  streaks?: boolean;
}

export const FIELDS = 21;
export const [X, Y, VX, VY, LONG, WIDE, ANGLE, SPIN, KIND, SEED, AGE, LIFE, RED, GREEN, BLUE, ALPHA, FALLS, SLOWS, GROWS, LANDS, STREAKS] = Array.from({ length: FIELDS }, (_, n) => n) as unknown as Record<number, number> & number[] as [number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number];
export const MOST = 12_000;
/** How deep the floor is, in px. */
const DEEP = 7;

export class Flight {
  protected readonly all = new Float32Array(MOST * FIELDS);
  count = 0;

  add({ kind, x, y, colour, life, long, wide, vx = 0, vy = 0, angle = 0, spin = 0, alpha = 1, glows = 0, falls = 0, slows = 0, grows = 1, after = 0, lands = false, streaks = false }: Flying): void {
    if (this.count >= MOST) return;
    // What it is stands before the point, and how much it glows after it.
    this.all.set([x, y, vx, vy, long, wide, angle, spin, kind + Math.min(0.98, glows) / 2, Math.random(), -after, life, ...colour, alpha, falls, slows, grows, lands ? 1 : 0, streaks ? 1 : 0], this.count++ * FIELDS);
  }

  /** What lies on the floor is thrown up by the next blow. `x`: where that was. */
  jolt(much: number, x: number, floor: number): void {
    const all = this.all;
    for (let n = 0; n < this.count; n++) {
      const at = n * FIELDS;
      if (!all[at + LANDS] || all[at + Y]! < floor - DEEP - 1) continue;
      const aside = all[at + X]! - x;
      const near = 1 / (1 + Math.abs(aside) / 420);
      all[at + VY] = -much * near * (0.25 + 0.75 * Math.random());
      all[at + VX]! += Math.sign(aside) * much * near * 0.3 * Math.random();
      all[at + SPIN] = (Math.random() - 0.5) * 24;
    }
  }

  /** `floor`: how far down one sees. `wide`: how far across. */
  step(seconds: number, floor: number, wide: number): void {
    const all = this.all;
    for (let n = 0; n < this.count; n++) {
      const at = n * FIELDS;
      const age = all[at + AGE]! + seconds;
      if (age >= all[at + LIFE]!) {
        // The last one takes its place.
        this.count--;
        all.copyWithin(at, this.count * FIELDS, (this.count + 1) * FIELDS);
        n--;
        continue;
      }
      all[at + AGE] = age;
      if (age < 0) continue;
      const slowed = Math.exp(-all[at + SLOWS]! * seconds);
      all[at + VX]! *= slowed;
      all[at + VY] = all[at + VY]! * slowed + all[at + FALLS]! * seconds;
      all[at + X]! += all[at + VX]! * seconds;
      all[at + Y]! += all[at + VY]! * seconds;
      all[at + ANGLE]! += all[at + SPIN]! * seconds;
      if (!all[at + LANDS]) continue;
      // Each is as lively as it is made: some hop on and on, and some drop dead.
      const lively = 0.34 + 0.34 * all[at + SEED]!;
      // The floor has a little depth, or they would lie there on one line.
      const lowest = floor - DEEP * ((all[at + SEED]! * 7) % 1);
      if (all[at + Y]! >= lowest && all[at + VY]! >= 0) {
        all[at + Y] = lowest;
        const back = all[at + VY]! * lively;
        // Too little to be seen, and then it only slides out.
        const lies = back < 42;
        all[at + VY] = lies ? 0 : -back;
        all[at + VX]! *= lies ? Math.exp(-5 * seconds) : 0.78;
        all[at + SPIN]! *= lies ? Math.exp(-7 * seconds) : -0.7;
      }
      if ((all[at + X]! < 0 && all[at + VX]! < 0) || (all[at + X]! > wide && all[at + VX]! > 0)) {
        all[at + X] = all[at + X]! < 0 ? 0 : wide;
        all[at + VX]! *= -lively;
      }
    }
  }

  /** How high above the floor each of them is that can land there. */
  heights(floor: number): number[] { return Array.from({ length: this.count }, (_, n) => n * FIELDS).filter((at) => this.all[at + LANDS]).map((at) => floor - this.all[at + Y]!); }
}
