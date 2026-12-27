// Letters that were struck are still hot, and cool down where they stand. The
// browser paints them so, over the text and not in it.

import type { Colour } from './flight.ts';

const STEPS = 7;
/** So many colours at most. */
const HUES = 7;
const name = (hue: number, step: number) => `smash-${hue}-${step}`;
const said = (colour: Colour, alpha = 1) => `rgb(${colour.map((part) => Math.round(part * 255)).join(' ')} / ${alpha.toFixed(2)})`;
const between = (from: Colour, to: Colour, part: number) => from.map((one, at) => one + (to[at]! - one) * part) as unknown as Colour;

export class Glow {
  readonly #sheet = new CSSStyleSheet();
  /** Of each colour, from the hottest on. Not every browser can. */
  readonly #steps = 'highlights' in CSS ? Array.from({ length: HUES }, () => Array.from({ length: STEPS }, () => new Highlight())) : [];
  readonly #hot: { range: Range; age: number; lasts: number; hue: number; step: number }[] = [];
  #colours = '';

  constructor() {
    this.#steps.forEach((steps, hue) => steps.forEach((step, n) => CSS.highlights.set(name(hue, n), step)));
    if (this.#steps.length) document.adoptedStyleSheets = [...document.adoptedStyleSheets, this.#sheet];
  }

  get any(): boolean { return this.#hot.length > 0; }

  /** What they burn in, down to the colour of the text. A browser looks at the whole page anew when a rule changes, so this is for a new show, and never for a blow. */
  paint(colours: Colour[], ink: Colour, night: boolean): void {
    const key = [...colours, ink, night].join();
    if (key === this.#colours) return;
    this.#colours = key;
    this.#sheet.replaceSync(this.#steps.flatMap((steps, hue) => steps.map((_, n) => {
      const [past, main] = [n / STEPS, colours[hue % colours.length]!];
      const first = between(main, [1, 1, 1], night ? 0.6 : 0);
      const hot = past < 0.4 ? between(first, main, past / 0.4) : between(main, ink, (past - 0.4) / 0.6);
      return `::highlight(${name(hue, n)}) { color: ${said(hot)}; text-shadow: 0 0 ${night ? 0.5 : 0.35}em ${said(main, (night ? 0.75 : 0.4) * (1 - past) ** 1.5)}; }`;
    })).join('\n'));
  }

  add(range: Range, lasts: number, hue: number): void {
    if (!this.#steps.length) return;
    this.#hot.push({ range, age: 0, lasts, hue: hue % HUES, step: 0 });
    this.#steps[hue % HUES]![0]!.add(range);
  }

  cool(seconds: number): void {
    for (let n = this.#hot.length - 1; n >= 0; n--) {
      const one = this.#hot[n]!;
      one.age += seconds;
      const step = Math.floor((one.age / one.lasts) * STEPS);
      if (step === one.step) continue;
      const steps = this.#steps[one.hue]!;
      steps[one.step]!.delete(one.range);
      one.step = step;
      if (step < STEPS) steps[step]!.add(one.range); else this.#hot.splice(n, 1);
    }
  }

  end(): void {
    this.#steps.forEach((steps, hue) => steps.forEach((_, n) => CSS.highlights.delete(name(hue, n))));
    document.adoptedStyleSheets = document.adoptedStyleSheets.filter((sheet) => sheet !== this.#sheet);
  }
}
