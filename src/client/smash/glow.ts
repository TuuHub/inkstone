// Letters that were struck are still hot, and cool down where they stand. The
// browser paints them so, over the text and not in it.

import type { Colour } from './particles.ts';

const STEPS = 10;
const name = (step: number) => `smash-${step}`;
const said = (colour: Colour, alpha = 1) => `rgb(${colour.map((part) => Math.round(part * 255)).join(' ')} / ${alpha.toFixed(2)})`;

export class Glow {
  readonly #sheet = new CSSStyleSheet();
  /** From the hottest on. Not every browser can. */
  readonly #steps = 'highlights' in CSS ? Array.from({ length: STEPS }, () => new Highlight()) : [];
  readonly #hot: { range: Range; age: number; lasts: number; step: number }[] = [];
  #colours = '';

  constructor() {
    this.#steps.forEach((step, n) => CSS.highlights.set(name(n), step));
    if (this.#steps.length) document.adoptedStyleSheets = [...document.adoptedStyleSheets, this.#sheet];
  }

  get any(): boolean { return this.#hot.length > 0; }

  /** What it burns in, from what is hottest to the colour of the text. */
  paint(first: Colour, then: Colour, last: Colour, ink: Colour, night: boolean): void {
    const colours = [first, then, last, ink, night].join();
    if (colours === this.#colours) return;
    this.#colours = colours;
    this.#sheet.replaceSync(this.#steps.map((_, n) => {
      const past = n / STEPS;
      const [from, to, part] = past < 0.35 ? [first, then, past / 0.35] : past < 0.65 ? [then, last, (past - 0.35) / 0.3] : [last, ink, (past - 0.65) / 0.35];
      const hot = from.map((one, at) => one + (to[at]! - one) * part) as unknown as Colour;
      return `::highlight(${name(n)}) { color: ${said(hot)}; text-shadow: 0 0 ${night ? 0.5 : 0.35}em ${said(then, (night ? 0.75 : 0.4) * (1 - past) ** 1.5)}; }`;
    }).join('\n'));
  }

  add(range: Range, lasts: number): void {
    if (!this.#steps.length) return;
    this.#hot.push({ range, age: 0, lasts, step: 0 });
    this.#steps[0]!.add(range);
  }

  cool(seconds: number): void {
    for (let n = this.#hot.length - 1; n >= 0; n--) {
      const one = this.#hot[n]!;
      one.age += seconds;
      const step = Math.floor((one.age / one.lasts) * STEPS);
      if (step === one.step) continue;
      this.#steps[one.step]!.delete(one.range);
      one.step = step;
      if (step < STEPS) this.#steps[step]!.add(one.range); else this.#hot.splice(n, 1);
    }
  }

  end(): void {
    this.#steps.forEach((_, n) => CSS.highlights.delete(name(n)));
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter((sheet) => sheet !== this.#sheet);
  }
}
