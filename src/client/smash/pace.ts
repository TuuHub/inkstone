// How much a machine can bear, by how long it takes for a frame.

/** So long is one frame that came late, or a page nobody looked at. */
const LATE_S = 0.5;
/** Over this there is less from frame to frame, and under the other more again. */
const SLOW_S = 0.03;
const FAST_S = 0.021;
const LEAST = 0.12;

export class Pace {
  /** From 1 down to 0.12. Where there is no graphics card, or an old one, there is less to be drawn, and the page goes on as smoothly as it does without. */
  bears = 1;
  #takes = 1 / 60;
  #wasLate = false;

  took(seconds: number): void {
    // One that is late says nothing. One after the other says most of all.
    const isLate = seconds > LATE_S;
    const isAlone = isLate && !this.#wasLate;
    this.#wasLate = isLate;
    if (isAlone) return;
    this.#takes += (Math.min(seconds, LATE_S) - this.#takes) * 0.2;
    // By the time and not by the frame: the slower they come, the fewer there are to learn from.
    if (this.#takes > SLOW_S) this.bears = Math.max(LEAST, this.bears * 0.93 ** Math.max(1, Math.min(seconds, LATE_S) / SLOW_S));
    else if (this.#takes < FAST_S) this.bears = Math.min(1, this.bears * 1.004);
  }
}
