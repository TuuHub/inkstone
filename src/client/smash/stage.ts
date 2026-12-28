// What is seen and heard of a blow. It lies over the page and takes no press,
// and the page under it is only shaken: nothing in it is touched.

import { still } from '#ui/hooks.ts';
import { isNarrow } from '#ui/sheet.ts';
import { letterAt, type Letter } from './caret.ts';
import { BEAM, BUBBLE, CONFETTI, CRACK, DROP, DUST, PIXEL, RING, SMOKE, SPARK, SPLINTER, STAR, type Colour } from './flight.ts';
import { Glow } from './glow.ts';
import { Particles } from './particles.ts';
import { calledUp, EACH, programme } from './shows.ts';
import look from './smash.css?inline';
import { fallsFor } from './pile.ts';
import { Sound, type SoundName } from './sound.ts';
import { HELD } from './typed.ts';

export interface Stage {
  /** A letter was typed. `held`: by an input method, which has yet to say what it is to be. */
  hit: (target: Element, letter: string, held?: boolean) => void;
  /** So many letters came down at once, from an input method. */
  land: (target: Element, many: number) => void;
  /** A new line. */
  pound: (target: Element) => void;
  /** The letter before the caret is about to go. */
  shatter: (target: Element) => void;
  /** The word stood there once, or twice. Something is about to happen. */
  omen: (target: Element, times: number) => void;
  /** All of it breaks loose, where the caret is or in the middle of the page. */
  open: (target: Element | null) => void;
  end: () => void;
}

/** So long somebody may think before they begin again from nothing. An input method wants to be read, too. */
const PATIENCE_S = 2.6;
/** By then it is as hot as it gets. */
const HOTTEST = 160;
/** From there on it is counted where everybody can see it. */
const COUNTED = 5;
type Fire = [hot: Colour, bright: Colour, dull: Colour];
/** The word itself. */
const DUANG = 'DUANG!';
const { PI, random, ceil, cos, sin, min, max, exp, sqrt } = Math;
const any = (least: number, most: number) => least + random() * (most - least);
const oneOf = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)]!;

const mixed = (one: Colour, other: Colour, much: number) => one.map((part, n) => part + (other[n]! - part) * much) as unknown as Colour;
const said = (colour: Colour) => `rgb(${colour.map((part) => Math.round(part * 255)).join(' ')})`;
/** Lighter on a dark page. On a light one a yellow has to be deeper, or nobody would see it. */
function toned(hex: string, night: boolean): Colour {
  const colour = [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255) as unknown as Colour;
  const light = 0.3 * colour[0] + 0.59 * colour[1] + 0.11 * colour[2];
  return night ? mixed(colour, [1, 1, 1], 0.14) : mixed(colour, [0.62, 0.2, 0], max(0, light - 0.6) * 0.75);
}

export function build(): Stage {
  const over = document.createElement('div');
  over.className = 'smash';
  over.ariaHidden = 'true';
  const flying = new Particles(isNarrow() ? 80 : 170, () => getComputedStyle(document.body).fontFamily);
  const { pile, pictures } = flying;
  const glow = new Glow();
  const letters = document.createElement('div');
  const count = document.createElement('b');
  // The sign, and how many.
  const [times, many] = [document.createElement('small'), document.createElement('span')];
  times.textContent = '×';
  count.append(times, many);
  // A tree of its own. In that of the page every letter that comes down here would have the browser look at all of the page anew, for whatever asks there what is in what.
  const inside = over.attachShadow({ mode: 'open' });
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(look);
  inside.adoptedStyleSheets = [sheet];
  inside.append(flying.canvas, letters, count);
  document.body.append(over);
  const sound = new Sound();
  const calm = still();

  let combo = 0;
  /** All of them, also those before a rest. */
  let blows = 0;
  let to = 0;
  const shows = programme();
  let show = shows[0]!;
  /** The last letters, for the words that call something up. */
  let typed = '';
  /** When the last one was, by the clock of what is drawn. */
  let last = -Infinity;
  let clock = 0;
  let frame = 0;
  let then = 0;
  /** What is held still for an instant, so that a heavy one is felt. */
  let held = 0;
  const later: { at: number; run: () => void }[] = [];
  let night = false;
  let ringed = -Infinity;
  /** Where it burns. */
  let fire: { x: number; y: number } | null = null;

  /** What the window is like. A browser may have to lay the page out to say so, so it is asked once a frame, before anything has changed. */
  const view = { wide: 0, high: 0, floor: 0, narrow: false, /** How far the text ends from the right. */ right: 0 };
  function see(): void {
    const seen = window.visualViewport;
    const { innerWidth: wide, innerHeight: high } = window;
    if (wide !== view.wide || !blows) Object.assign(view, { narrow: isNarrow(), right: wide - (document.querySelector('.desk .scroll') ?? document.body).getBoundingClientRect().right });
    // As far down as one sees: on a phone what falls lands upon the keyboard, and not behind it.
    Object.assign(view, { wide, high, floor: min(high, seen ? seen.offsetTop + seen.height : Infinity) - 3 });
  }
  see();

  const heat = () => min(1, combo / HOTTEST);
  const colours = new Map<string, Colour[]>();
  /** Those of the show. */
  function all(): Colour[] {
    const known = colours.get(show.name + night);
    if (known) return known;
    const those = show.colours.map((hex) => toned(hex, night));
    colours.set(show.name + night, those);
    return those;
  }
  /** What this blow burns in. The next one burns in another. */
  function burning(): Fire {
    const those = all();
    const main = those[blows % those.length]!;
    return [mixed(main, [1, 1, 1], night ? 0.45 : 0.1), main, those[(blows + 1) % those.length]!];
  }

  // --- The page, which is shaken ----------------------------------------------------

  const moved = { x: 0, y: 0, vx: 0, vy: 0, wild: 0 };
  /** How far it is from its place just now. */
  const off = { x: 0, y: 0 };
  let shaken: HTMLElement | null = null;
  function shake(much: number, down: number): void {
    if (calm) return;
    // On a phone the bars at the edges hold on to the window, so only the text is.
    const page = document.querySelector<HTMLElement>(view.narrow ? '.desk .page' : '.app');
    if (page !== shaken) {
      rest();
      shaken = page;
      // What comes down upon it moves with it.
      const box = page?.getBoundingClientRect();
      if (box) letters.style.transformOrigin = `${box.left + box.width / 2}px ${box.top + box.height / 2}px`;
      // Moved as a picture, or the browser would paint all of its words anew for every frame.
      page?.style.setProperty('will-change', 'translate, rotate, scale');
    }
    moved.wild = min(1, moved.wild + much);
    moved.vy += down * (view.narrow ? 0.6 : 1);
    moved.vx += any(-0.35, 0.35) * down;
  }
  function rest(): void {
    for (const it of [shaken, letters]) for (const name of ['translate', 'rotate', 'scale', 'will-change']) it?.style.removeProperty(name);
    Object.assign(moved, { x: 0, y: 0, vx: 0, vy: 0, wild: 0 });
    Object.assign(off, { x: 0, y: 0 });
    shaken = null;
  }
  function sway(seconds: number): void {
    if (!shaken) return;
    // Pushed down by the blow, and thrown back by a hard spring, which would fly apart in longer steps.
    const steps = ceil(seconds / 0.0056);
    for (let n = 0; n < steps; n++) {
      const dt = seconds / steps;
      moved.vx += (-1500 * moved.x - 34 * moved.vx) * dt;
      moved.vy += (-1500 * moved.y - 34 * moved.vy) * dt;
      moved.x += moved.vx * dt;
      moved.y += moved.vy * dt;
    }
    moved.wild *= exp(-6.5 * seconds);
    const wild = moved.wild ** 1.5;
    if (wild < 0.004 && Math.abs(moved.x) + Math.abs(moved.y) < 0.15 && Math.abs(moved.vy) < 4) { rest(); return; }
    // It trembles as something heavy does, and not as a bad picture.
    const most = (view.narrow ? 8 : 15) * wild;
    const whole = flying.bears < 0.5 ? Math.round : (px: number) => px;
    off.x = whole(moved.x + most * (0.62 * sin(clock * 88) + 0.38 * sin(clock * 137 + 1.7)));
    off.y = whole(moved.y + most * (0.62 * sin(clock * 97 + 0.8) + 0.38 * sin(clock * 151 + 2.9)));
    for (const { style } of [shaken, letters]) {
      style.translate = `${off.x.toFixed(2)}px ${off.y.toFixed(2)}px`;
      // To turn a whole page is much to ask of a machine without a graphics card.
      if (flying.bears < 0.5) { style.rotate = style.scale = ''; continue; }
      style.rotate = `${(0.6 * wild * sin(clock * 71 + 0.4)).toFixed(3)}deg`;
      style.scale = String((1 + 0.014 * wild).toFixed(4));
    }
  }
  /** Where a letter stands while nothing shakes. */
  function standing(target: Element, back = 1): Letter | null {
    const letter = letterAt(target, back);
    if (letter) night = isNight(inkOf(letter.style.color));
    return letter && { ...letter, x: letter.x - off.x, y: letter.y - off.y };
  }

  // --- What flies --------------------------------------------------------------------

  let known = { said: '', ink: [0, 0, 0] as Colour };
  const pen = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })!;
  /** Whatever way the page writes its colour. */
  function inkOf(said: string): Colour {
    if (known.said === said) return known.ink;
    pen.canvas.width = pen.canvas.height = 1;
    pen.fillStyle = said;
    pen.fillRect(0, 0, 1, 1);
    const [red = 0, green = 0, blue = 0] = pen.getImageData(0, 0, 1, 1).data;
    known = { said, ink: [red / 255, green / 255, blue / 255] };
    return known.ink;
  }
  const isNight = (ink: Colour) => ink[0] + ink[1] + ink[2] > 1.5;
  const fontOf = ({ fontStyle, fontWeight, fontSize, fontFamily }: CSSStyleDeclaration) => `${fontStyle} ${fontWeight} ${fontSize} ${fontFamily}`;

  /** Where there is ink in a letter, as at most so many places. */
  function grains({ said, style, width, height }: Letter, most: number): [x: number, y: number][] {
    const [across, down] = [Math.ceil(max(width, 4)), Math.ceil(max(height, 4))];
    if (!said.trim() || across * down > 90_000) return [];
    pen.canvas.width = across;
    pen.canvas.height = down;
    pen.font = fontOf(style);
    pen.textBaseline = 'middle';
    pen.fillText(said, 0, down / 2);
    const { data } = pen.getImageData(0, 0, across, down);
    const all: [number, number][] = [];
    for (let y = 0; y < down; y++) for (let x = 0; x < across; x++) if (data[(y * across + x) * 4 + 3]! > 110) all.push([x, y]);
    const every = max(1, all.length / most);
    return Array.from({ length: Math.floor(all.length / every) }, (_, n) => all[Math.floor(n * every)]!);
  }

  const middle = ({ x, y, width, height }: Letter) => ({ x: x + width / 2, y: y + height / 2 });

  /** `force`: 1 for a letter, and more for what is heavier. */
  function blast(letter: Letter, force: number): void {
    const { x, y } = middle(letter);
    const size = min(80, max(14, parseFloat(letter.style.fontSize)));
    const ink = inkOf(letter.style.color);
    night = isNight(ink);
    const hot = heat();
    const [, bright, dull] = burning();
    const fires = all();
    const heavy = force > 1.4;
    const more = flying.bears * force * (1 + 1.6 * hot) * (calm ? 0.3 : view.narrow ? 0.85 : 1);
    const reach = size / 17;

    glow.paint(all(), ink, night);
    if (letter.range && letter.said) glow.add(letter.range, 0.8 + 0.9 * hot + (heavy ? 0.5 : 0), blows);

    if (!calm) {
      const long = (heavy ? 120 : 74) * reach * (1 + 0.6 * hot);
      flying.add({ kind: STAR, x, y, colour: bright, life: heavy ? 0.2 : 0.13, long, wide: long, angle: any(-0.3, 0.3), alpha: night ? 0.95 : 0.8, glows: 0.95, grows: 1.25 });
    }
    // Two rings within a moment are seen as one, and are the dearest of all that flies.
    if (clock - ringed > 0.045 || heavy) { ringed = clock; flying.add({ kind: RING, x, y, colour: bright, life: 0.36 + 0.1 * force, long: 12, wide: 12, glows: 0.85, grows: (6.5 + 5 * hot) * sqrt(force) * reach }); }
    if (heavy) for (const [grows, after] of [[17, 0.03]] as const) flying.add({ kind: RING, x, y, colour: dull, life: 0.66, long: 16, wide: 16, glows: 0.7, grows: grows * sqrt(force), after });

    // Out to all sides, and most of them up.
    const small = more * (show.less ?? 1);
    for (let n = 0; n < 60 * small; n++) {
      const way = random() < 0.65 ? any(-PI, 0) : any(-PI, PI);
      const fast = (330 + 1250 * random() ** 1.8) * sqrt(force) * (1 + 0.5 * hot);
      const start = any(2, 9) * reach;
      bit(x + cos(way) * start, y + sin(way) * start, cos(way) * fast, sin(way) * fast, oneOf(fires), sqrt(reach), random() < 0.6 ? any(0.18, 0.6) : any(0.7, 1.7));
    }
    // Embers, heavy enough to fall. They hop over the floor, roll out, and lie there until they are cold.
    for (let n = 0; n < 26 * small; n++) {
      const way = random() < 0.8 ? any(-PI * 0.96, -PI * 0.04) : any(-PI, PI);
      const fast = any(160, 980) * sqrt(force);
      if (show.bits === SPARK) flying.add({ kind: SPARK, x, y, vx: cos(way) * fast, vy: sin(way) * fast, colour: oneOf(fires), life: any(1.7, 3.6), long: any(9, 20), wide: any(3.2, 6.4) * sqrt(reach), falls: any(1900, 2500), slows: 0.35, glows: 0.95, streaks: true, lands: true });
      else bit(x, y, cos(way) * fast, sin(way) * fast, oneOf(fires), 1.25 * sqrt(reach), any(1.7, 3.6));
    }
    // Fine ones, that hang in the air and glitter.
    for (let n = 0; n < 26 * more; n++) {
      const way = any(-PI, PI);
      const fast = any(60, 520) * sqrt(force);
      const large = any(0.7, 1.7) * sqrt(reach);
      flying.add({ kind: DUST, x, y, vx: cos(way) * fast, vy: sin(way) * fast - 70, colour: oneOf(fires), life: any(0.45, 1.25), long: large, wide: large, falls: 240, slows: 3.4, glows: 0.9 });
    }
    for (let n = 0; n < 9 * more; n++) {
      const way = any(-PI * 0.95, -PI * 0.05);
      const fast = any(240, 820) * sqrt(force);
      const large = any(2.6, 6.4) * reach * (heavy ? 1.2 : 1);
      flying.add({ kind: SPLINTER, x, y, vx: cos(way) * fast, vy: sin(way) * fast, colour: random() < 0.55 ? ink : oneOf(fires), life: any(1.4, 3), long: large, wide: large * any(0.45, 0.8), angle: random() * 6, spin: any(-16, 16), falls: 2300, slows: 0.3, lands: true });
    }
    if (heavy || night) for (let n = 0; n < 2 * more; n++) {
      const way = random() * PI * 2;
      flying.add({ kind: SMOKE, x, y: y + size * 0.3, vx: cos(way) * any(40, 230), vy: sin(way) * any(10, 60) - 40, colour: night ? dull : bright, life: any(0.5, 1), long: any(12, 24) * reach, wide: any(12, 24) * reach, angle: random() * 6, spin: any(-1, 1), slows: 3, alpha: night ? 0.13 : 0.07, grows: 2.8 });
    }
    // Its own shape, thrown out from where it stands.
    for (const [gx, gy] of grains(letter, 90 * more)) {
      const [dx, dy] = [gx - letter.width / 2, gy - letter.height / 2];
      const fast = any(5, 30) * sqrt(force);
      const large = any(0.5, 1.15);
      flying.add({ kind: DUST, x: letter.x + gx, y: letter.y + gy, vx: dx * fast + any(-60, 60), vy: dy * fast + any(-230, 30), colour: random() < 0.7 ? oneOf(fires) : ink, life: any(0.2, 0.7), long: large, wide: large, falls: 900, slows: 2.6, glows: 0.7 });
    }
    // The page breaks under it.
    if (!calm) shard(x, y + size * 0.15, heavy ? 5 + Math.round(2 * hot) : 3, (heavy ? 25 + 14 * hot : 15) * reach, bright, heavy ? 0.46 : 0.24, heavy ? 1.35 : 0.95);
    if (!calm && show.bits === SPARK && random() < hot * 0.45) lightning(x, y);
    if (!calm && show.name === 'new year') crackers(x, y, 2 + Math.round(3 * hot * force));
    if (!calm) thrown(x, y, letter.said, force);
    fire = { x, y };
  }

  /** A small one, of the kind that the show has. */
  function bit(x: number, y: number, vx: number, vy: number, colour: Colour, large: number, life: number): void {
    const one = { x, y, vx, vy, colour, lands: true };
    if (show.bits === STAR) { const long = any(4, 13) * large; flying.add({ ...one, kind: STAR, lands: false, vy: vy * 0.8, life: life * 1.4, long, wide: long, angle: any(-0.2, 0.2), alpha: 1, glows: 0.95, falls: 90, slows: 1.9 }); }
    else if (show.bits === CONFETTI) flying.add({ ...one, kind: CONFETTI, life: life * 1.7, long: any(3.4, 6.6) * large, wide: any(2.2, 4) * large, angle: any(-3, 3), spin: any(-13, 13), falls: 1100, slows: 1.7 });
    else if (show.bits === PIXEL) { const side = oneOf([1.5, 3, 3, 4.5]) * large; flying.add({ ...one, kind: PIXEL, life, long: side, wide: side, falls: 2000, slows: 1.1 }); }
    else if (show.bits === DROP) { const round = (random() < 0.12 ? any(4, 7) : any(0.9, 2.8)) * large; flying.add({ ...one, kind: DROP, life, long: round, wide: round, falls: 2100, slows: 1.2 }); }
    else flying.add({ ...one, kind: SPARK, life, long: any(18, 64), wide: any(2.4, 5.6) * large, falls: 1700, slows: 2.6, glows: 0.95, streaks: true });
  }

  /** The large ones, that knock about and lie in a heap. */
  function thrown(x: number, y: number, letter: string, force: number): void {
    const phone = view.narrow ? 0.82 : 1;
    if (show.name === 'fireworks') for (let n = 0; n < (force > 1.4 ? 2 : 1) + (random() < heat() * 1.6 ? 1 : 0); n++) rocket(x);
    if (show.name === 'sea') bubbles(x, y, 9 * force * (1 + heat()));
    for (let n = 0; n < Math.round(show.many * sqrt(force) * (1 + 0.6 * heat())); n++) {
      const r = any(...show.size) * phone * (force > 1.4 ? 1.15 : 1);
      const colour = oneOf(all());
      const { cell, own, flips } = picture(letter);
      const rises = show.name === 'sea';
      // What swims comes up from the ground.
      const from = rises ? { x: x + any(-0.3, 0.3) * view.wide, y: view.floor + r, vy: -any(200, 460) } : { x, y, vx: any(-560, 560) * sqrt(force), vy: -any(280, 1080) * sqrt(force), angle: any(-0.6, 0.6), spin: any(-11, 11) };
      pile.add({ ...from, cell, r, colour: own ? [1, 1, 1] : colour, life: any(5.5, 9), rises, flips, pull: show.pull ?? 1, mirrored: random() < 0.5 && show.name !== 'type' });
    }
  }
  /** `own`: it has its own colours, and takes none. */
  function picture(letter: string): { cell: number; own: boolean; flips: boolean } {
    if (show.name === 'type') return { cell: pictures.letter(letter.trim() || oneOf(['!', '¶', '&', '…', '★'])), own: false, flips: false };
    if (show.name === 'ducks' || show.name === 'fireworks') return { cell: pictures.duck(oneOf(show.colours)), own: true, flips: false };
    const { drawn = [], emoji = [] } = show;
    const n = Math.floor(random() * (drawn.length + emoji.length));
    const name = drawn[n];
    return name ? { cell: pictures.drawn(name), own: name === 'coin', flips: name === 'coin' } : { cell: pictures.emoji(emoji[n - drawn.length]!), own: true, flips: false };
  }
  /** A string of them goes off, here and there about it. */
  function crackers(x: number, y: number, many: number): void {
    for (let n = 0; n < many; n++) later.push({ at: clock + n * 0.045, run: () => {
      const [px, py, colour] = [x + any(-130, 130), y + any(-70, 150), oneOf(all())];
      flying.add({ kind: STAR, x: px, y: py, colour, life: 0.16, long: 58, wide: 58, alpha: 0.95, glows: 0.95, grows: 1.4 });
      for (let one = 0; one < 9 * flying.bears; one++) { const way = any(-PI, PI); const fast = any(120, 620); bit(px, py, cos(way) * fast, sin(way) * fast, colour, 0.9, any(0.5, 1.3)); }
    } });
  }
  /** One that is as large as a house. All that lies there jumps when it is down. */
  function giant(): void {
    const r = min(170, min(view.wide, view.floor) * 0.24);
    const x = any(0.3, 0.7) * view.wide;
    const { cell, own, flips } = { ...picture('!'), cell: pictures.giant(() => picture(oneOf([...DUANG])).cell) };
    pile.add({ cell, x, y: -r, vy: 700, r, angle: any(-0.2, 0.2), colour: own ? [1, 1, 1] : oneOf(all()), life: 4.6, flips });
    later.push({ at: clock + fallsFor(view.floor, 700), run: () => {
      noise('burst', x);
      shake(1, 1500);
      for (const those of [flying, pile]) those.jolt(1700, x, view.floor);
      for (const [grows, life] of [[60, 0.8], [38, 0.9]] as const) flying.add({ kind: RING, x, y: view.floor, colour: oneOf(all()), life, long: 16, wide: 16, glows: 0.8, grows });
      for (let n = 0; n < 420 * flying.bears; n++) { const way = any(-PI, 0); const fast = any(200, 1700); bit(x + cos(way) * r * 0.8, view.floor - 2, cos(way) * fast, sin(way) * fast, oneOf(all()), 1.2, any(0.7, 2)); }
      sound.play(show.sound, 0, 0.9, 0, true);
    } });
  }
  /** What the ceiling loses when something shakes the house. */
  function crumbs(many: number, ink: Colour): void {
    for (let n = 0; n < many; n++) {
      const large = any(0.8, 3);
      flying.add({ kind: random() < 0.4 ? SPLINTER : DUST, x: random() * view.wide, y: -6, vx: any(-20, 20), vy: any(0, 160), colour: ink, alpha: any(0.3, 0.75), life: any(1.6, 3), long: large, wide: large * 0.8, angle: random() * 6, spin: any(-9, 9), falls: 1100, slows: 0.4, lands: true, after: random() * 0.7 });
    }
  }
  /** Where the light is out. */
  let dark: HTMLElement | null = null;
  function light(): void {
    const it = dark;
    dark = null;
    if (it) void it.animate([{ opacity: 0 }], { duration: 160, fill: 'forwards' }).finished.then(() => it.remove(), () => it.remove());
  }
  function bubbles(x: number, y: number, much: number): void {
    for (let n = 0; n < much; n++) {
      const [way, fast, round] = [any(-PI, PI), any(40, 620), any(5, 30) * random() + 4];
      flying.add({ kind: BUBBLE, x, y, vx: cos(way) * fast, vy: sin(way) * fast, colour: oneOf(all()), life: any(1.1, 3.4), long: round, wide: round, angle: any(-0.2, 0.2), falls: -any(180, 420), slows: 2.3 });
    }
  }
  /** Up from the ground, and there it opens. */
  function rocket(x: number): void {
    const [wide, high] = [view.wide, view.floor];
    const from = min(wide - 20, max(20, x + any(-0.32, 0.32) * wide));
    const [there, up, takes] = [min(wide * 0.94, max(wide * 0.06, from + any(-0.1, 0.1) * wide)), any(0.1, 0.62) * high, any(0.24, 0.4)];
    const colour = oneOf(all());
    flying.add({ kind: SPARK, x: from, y: high, vx: (there - from) / takes, vy: (up - high) / takes, colour, life: takes, long: 60, wide: 4.6, glows: 0.95, streaks: true });
    for (let n = 1; n < 9; n++) flying.add({ kind: DUST, x: from + (there - from) * (n / 9), y: high + (up - high) * (n / 9), vx: any(-20, 20), vy: any(0, 60), colour, life: 0.5, long: 1.5, wide: 1.5, falls: 200, glows: 0.9, after: takes * (n / 9) });
    later.push({ at: clock + takes, run: () => opens(there, up) });
  }
  function opens(x: number, y: number): void {
    const [one, two] = [oneOf(all()), oneOf(all())];
    const shape = oneOf(['ball', 'ball', 'ring', 'heart', 'willow', 'star'] as const);
    const many = flying.bears * (view.narrow ? 74 : 110) * (shape === 'ball' || shape === 'willow' ? 1 : 0.7);
    const [far, turned] = [any(330, 560) * (view.narrow ? 0.72 : 1), random() * PI * 2];
    flying.add({ kind: STAR, x, y, colour: one, life: 0.22, long: 110, wide: 110, alpha: 0.9, glows: 0.95, grows: 1.3 });
    for (let n = 0; n < many; n++) {
      const way = (n / many) * PI * 2;
      // As seen from the side: a ball has more of them in its middle.
      let [dx, dy] = [cos(way + turned), sin(way + turned)];
      if (shape === 'ball' || shape === 'willow') { const out = sqrt(1 - random() ** 2.2); dx *= out; dy *= out; }
      else if (shape === 'heart') [dx, dy] = [sin(way) ** 3, -(13 * cos(way) - 5 * cos(2 * way) - 2 * cos(3 * way) - cos(4 * way)) / 16];
      else if (shape === 'star') { const out = 0.55 + 0.45 * Math.abs(((n / many) * 10) % 2 - 1); dx *= out; dy *= out; }
      const willow = shape === 'willow';
      flying.add({ kind: SPARK, x, y, vx: dx * far * 2.1, vy: dy * far * 2.1, colour: n % 3 ? one : two, life: willow ? any(1.6, 2.7) : any(0.9, 1.8), long: willow ? 56 : 42, wide: any(3, 5.4), falls: willow ? 420 : 260, slows: 2.3, glows: 0.95, streaks: true, lands: true });
    }
    for (let n = 0; n < many * 0.35; n++) { const way = any(-PI, PI); const fast = any(0, far * 1.7); flying.add({ kind: DUST, x, y, vx: cos(way) * fast, vy: sin(way) * fast, colour: two, life: any(1, 2.2), long: 1.6, wide: 1.6, falls: 170, slows: 2, glows: 0.9 }); }
  }
  /** What a word has called up rains down over all of the page. */
  function rain(those: string[]): void {
    const phone = view.narrow;
    for (let n = 0; n < (phone ? 18 : 36); n++) {
      const r = any(15, 34) * (phone ? 0.85 : 1);
      pile.add({ cell: pictures.emoji(oneOf(those)), x: random() * view.wide, y: -r - any(0, 60), vx: any(-90, 90), vy: any(100, 700), r, angle: any(-0.7, 0.7), spin: any(-7, 7), age: -any(0, 0.8), life: any(4.5, 7.5) });
    }
  }
  /** The word itself, as large as the page. */
  function slam(): void {
    if (calm) return;
    const word = document.createElement('strong');
    const size = min(view.wide / 3.9, 250);
    Object.assign(word.style, { fontSize: `${size}px`, top: `${view.floor * 0.42}px` });
    const those = all();
    const falls = [...DUANG].map((letter, n) => {
      const it = document.createElement('i');
      it.textContent = letter;
      it.style.setProperty('--hot', said(those[n % those.length]!));
      it.style.rotate = `${any(-9, 9)}deg`;
      word.append(it);
      return it.animate([
        { scale: 5, opacity: 0, easing: 'cubic-bezier(0.6, 0, 1, 0.7)' },
        { scale: '1.3 0.72', opacity: 1, offset: 0.13 }, { scale: '0.92 1.14', offset: 0.2 }, { scale: '1.03 0.98', offset: 0.27 }, { scale: 1, offset: 0.33 },
        { scale: 1, translate: '0 0', opacity: 1, offset: 0.66, easing: 'cubic-bezier(0.5, 0, 0.9, 0.5)' },
        { scale: 0.9, translate: `${any(-0.5, 0.5)}em 3em`, rotate: `${any(-70, 70)}deg`, opacity: 0 },
      ], { duration: 1250, delay: n * 34, fill: 'both' }).finished;
    });
    inside.append(word);
    void Promise.allSettled(falls).then(() => word.remove());
  }

  /** As glass breaks: straight out from where it was struck, with a sharp turn here and there, and from one crack across to the next. `stays`: in seconds. What is typed fast must be readable again at once. */
  function shard(x: number, y: number, many: number, long: number, colour: Colour, stays: number, wide: number): void {
    const line = (from: { x: number; y: number }, to: { x: number; y: number }, thick: number, after: number) => flying.add({ kind: CRACK, x: (from.x + to.x) / 2, y: (from.y + to.y) / 2, colour, life: stays * any(0.85, 1.1), long: Math.hypot(to.x - from.x, to.y - from.y) / 2 + 0.3, wide: max(0.55, thick), angle: Math.atan2(to.y - from.y, to.x - from.x), alpha: stays > 0.4 ? 0.7 : 0.5, after });
    const turned = random() * PI * 2;
    const joints: { x: number; y: number }[] = [];
    for (let n = 0; n < many; n++) {
      let way = turned + ((n + any(-0.3, 0.3)) / many) * PI * 2;
      let at = { x: x + cos(way) * long * 0.12, y: y + sin(way) * long * 0.12 };
      for (let part = 0; part < 3; part++) {
        const far = long * any(0.45, 1) * (part ? 0.8 : 0.6);
        const to = { x: at.x + cos(way) * far, y: at.y + sin(way) * far };
        line(at, to, wide * 0.7 ** part, part * 0.014);
        if (!part) joints.push(to);
        else if (random() < 0.35) { const aside = way + oneOf([-1, 1]) * any(0.5, 0.9); line(to, { x: to.x + cos(aside) * far * 0.6, y: to.y + sin(aside) * far * 0.6 }, wide * 0.4, part * 0.014 + 0.014); }
        at = to;
        way += oneOf([-1, 1]) * any(0.08, 0.42);
      }
    }
    if (many > 3) joints.forEach((one, n) => { if (random() < 0.7) line(one, joints[(n + 1) % many]!, wide * 0.45, 0.03); });
  }

  /** From the top of the window down to it. */
  function lightning(toX: number, toY: number): void {
    const [hot, bright, dull] = burning();
    // Halved again and again, and each time thrown aside by half as much.
    let line: [x: number, y: number][] = [[toX + any(-260, 260), -10], [toX, toY]];
    for (let aside = 0.17 * toY + 20; line.length < 40; aside *= 0.52) line = line.flatMap(([x, y], n): [number, number][] => {
      const next = line[n + 1];
      return next ? [[x, y], [(x + next[0]) / 2 + any(-aside, aside), (y + next[1]) / 2 + any(-aside, aside) * 0.35]] : [[x, y]];
    });
    line.forEach(([x, y], n) => {
      const next = line[n + 1];
      if (!next) return;
      const angle = Math.atan2(next[1] - y, next[0] - x);
      for (const [colour, wide, alpha] of [[bright, 15, 0.32], [night ? hot : dull, 1.5, 1]] as const) beam(x, y, next[0], next[1], colour, wide, alpha, 0.16 + 0.1 * random());
      if (n > 3 && random() < 0.16) crackle(x, y, angle + oneOf([-1, 1]) * any(0.35, 0.8), bright);
    });
  }
  function beam(x: number, y: number, toX: number, toY: number, colour: Colour, wide: number, alpha: number, life: number): void {
    flying.add({ kind: BEAM, x: (x + toX) / 2, y: (y + toY) / 2, colour, life, long: Math.hypot(toX - x, toY - y) / 2 + 0.5, wide, angle: Math.atan2(toY - y, toX - x), alpha, glows: 0.95 });
  }
  /** What branches off it, thinner and thinner. */
  function crackle(x: number, y: number, way: number, colour: Colour): void {
    for (let n = 0; n < 7; n++) {
      const far = any(8, 26);
      const [nx, ny] = [x + cos(way) * far, y + sin(way) * far];
      beam(x, y, nx, ny, colour, 1.1 - n * 0.09, 0.85 - n * 0.1, 0.15);
      [x, y] = [nx, ny];
      way += any(-0.55, 0.55);
    }
  }

  // --- The letter itself, which comes down from above --------------------------------

  /** `from`: how large it is up there. It is back where it stands after `ms`, gives way a little, and springs back. */
  function fallen(letter: Letter, from: number, ms: number): void {
    // More of them than that are only a blur.
    if (calm || !letter.said.trim() || letters.childElementCount > 18) return;
    const [hot, bright] = burning().map(said) as [string, string];
    // Where the letter itself cannot go on glowing, this one does.
    const whole = ms + (letter.range ? 230 : 520);
    const tilt = any(-16, 16);
    // The ones behind it are where it was a moment ago.
    for (const [late, seen] of flying.bears < 0.5 || letters.childElementCount > 8 ? [[0, 1]] as const : from > 5 ? [[0, 1], [22, 0.3], [44, 0.14]] as const : [[0, 1], [18, 0.22]] as const) {
      const it = document.createElement('span');
      it.textContent = letter.said;
      it.lang = document.activeElement?.closest<HTMLElement>('[lang]')?.lang ?? '';
      Object.assign(it.style, { font: fontOf(letter.style), left: `${letter.x}px`, top: `${letter.y}px`, width: `${letter.width}px`, height: `${letter.height}px`, lineHeight: `${letter.height}px` });
      it.style.setProperty('--hot', night ? hot : bright);
      it.style.setProperty('--glow', bright);
      letters.append(it);
      const falls: Keyframe[] = [
        { scale: from, rotate: `${tilt}deg`, opacity: 0, easing: 'cubic-bezier(0.6, 0, 1, 0.7)' },
        { scale: '1 1', rotate: '0deg', opacity: seen, offset: ms / whole },
      ];
      const springs: Keyframe[] = [
        { scale: '1.34 0.7', opacity: 1, offset: (ms + 35) / whole, easing: 'ease-out' },
        { scale: '0.92 1.16', opacity: 1, offset: (ms + 95) / whole, easing: 'ease-in-out' },
        { scale: '1.04 0.97', opacity: 0.9, offset: (ms + 150) / whole },
        { scale: '1 1', opacity: 0 },
      ];
      const done = () => it.remove();
      void it.animate(late ? [...falls.map((frame, n) => ({ ...frame, offset: n })), { opacity: 0, offset: 1 }] : [...falls, ...springs], { duration: late ? ms : whole, delay: late, fill: 'backwards' }).finished.then(done, done);
    }
  }

  // --- One after the other ------------------------------------------------------------

  /** The line under it runs out, by itself. */
  let line: Animation | null = null;
  function waits(): void {
    line?.cancel();
    line = count.animate([{ scale: '1 1' }, { scale: '0 1' }], { duration: PATIENCE_S * 1000, fill: 'forwards', pseudoElement: '::after' });
  }
  /** The heaviest blow of this frame. Whoever is faster than the screen is told of all of them at once. */
  let came = 0;
  function counted(force: number): void {
    combo++;
    blows++;
    last = clock;
    came = max(came, force);
  }
  function tells(force: number): void {
    came = 0;
    if (combo < COUNTED) return;
    many.textContent = count.dataset.said = String(combo);
    const [hot, bright] = burning().map(said) as [string, string];
    count.style.setProperty('--hot', hot);
    count.style.setProperty('--glow', bright);
    count.style.setProperty('--heat', `${Math.round(12 + 60 * heat())}%`);
    // On a phone it is between the buttons at the top, where it is over no word of the text.
    count.toggleAttribute('data-narrow', view.narrow);
    count.style.right = view.narrow ? '' : `${max(0, view.right) + 44}px`;
    // By whole steps, or its letters would be drawn anew with every blow.
    count.style.fontSize = `${Math.round(((view.narrow ? 32 : 60) * (1 + (view.narrow ? 0.25 : 0.6) * heat())) / 4) * 4}px`;
    count.dataset.on = '';
    waits();
    if (calm) return;
    many.animate([{ scale: 1.16 + 0.16 * force, translate: '0 -0.04em' }, { scale: 0.97, offset: 0.55 }, { scale: 1 }], { duration: 230, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1)' });
    // Its outline goes off as a wave does.
    count.animate([{ scale: 1, opacity: 0.8 }, { scale: 1.35 + 0.2 * force, opacity: 0 }], { duration: 420, easing: 'cubic-bezier(0.1, 0.8, 0.3, 1)', pseudoElement: '::before' });
  }
  /** From where on the page, too, and with what the show has to say to it. */
  function noise(name: SoundName, x: number, strength = 1): void {
    const side = (x / view.wide) * 1.2 - 0.6;
    sound.play(name, heat(), strength, side);
    if (name === 'hit' || name === 'heavy') sound.play(show.sound, heat(), show.loud, side, true);
  }

  /** The whole window goes up. */
  function goesUp(at: { x: number; y: number }): void {
    noise('burst', at.x);
    shake(1, 900);
    held = calm ? 0 : 0.07;
    flying.jolt(calm ? 0 : 1300, at.x, view.floor);
    pile.jolt(calm ? 0 : 1500, at.x, view.floor);
    const fires = all();
    for (const [grows, life] of [[84, 0.9], [66, 1], [46, 1.1], [28, 1.2]] as const) flying.add({ kind: RING, ...at, colour: oneOf(fires), life, long: 16, wide: 16, glows: 0.8, grows });
    for (let n = 0; n < flying.bears * (calm ? 60 : 1300 * (show.less ?? 1)); n++) {
      const way = any(-PI, PI);
      const fast = any(300, 2300);
      bit(at.x, at.y, cos(way) * fast, sin(way) * fast - 200, oneOf(fires), 1.2, any(0.6, 2.6));
    }
    if (calm) return;
    slam();
    for (let n = 0; n < 4; n++) later.push({ at: clock + n * 0.07, run: () => lightning(any(0.1, 0.9) * view.wide, any(0.5, 1) * view.floor) });
    // From below too, where all that fell lies.
    for (let n = 0; n < 380 * flying.bears; n++) bit(random() * view.wide, view.floor - 1, any(-160, 160), -any(400, 2100), oneOf(fires), 1.2, any(0.8, 2));
    for (let n = 0; n < 6; n++) later.push({ at: clock + 0.1 + n * 0.09, run: () => thrown(any(0.1, 0.9) * view.wide, view.floor * any(0.3, 0.8), oneOf([...DUANG]), 2) });
  }
  /** After so many blows the next show begins, and with a bang. */
  function milestone(at: { x: number; y: number }): void {
    if (blows % EACH) return;
    to = (to + 1) % shows.length;
    show = shows[to]!;
    goesUp(at);
  }
  function wrote(letter: string): void {
    typed = (typed + letter).slice(-HELD);
    const those = calledUp(typed);
    if (!those) return;
    typed = '';
    if (!calm) rain(those);
  }

  function strike(letter: Letter, force: number, name: SoundName): void {
    counted(force);
    blast(letter, force);
    if (!calm) for (const those of [flying, pile]) those.jolt((300 + 260 * heat()) * sqrt(force), middle(letter).x, view.floor);
    shake((0.24 + 0.3 * heat()) * force, (190 + 170 * heat()) * force);
    noise(name, letter.x, min(1, 0.72 + 0.2 * force));
    milestone(middle(letter));
    if (combo % 100 === 0 && !calm) giant();
  }

  function tick(now: number): void {
    const passed = (now - then) / 1000;
    const real = min(0.034, passed);
    then = now;
    flying.paced(passed);
    clock += real;
    see();
    for (const one of later.filter(({ at }) => at <= clock)) { later.splice(later.indexOf(one), 1); one.run(); }
    if (came) tells(came);
    // What flies may take longer on a slow machine, and is seen better so. The page may not: somebody writes on it.
    sway(min(0.2, passed));
    if (held > 0) held -= real; else {
      flying.step(real, view.floor, view.wide);
      pile.step(real, view.floor, view.wide);
      // It goes on burning there for as long as nobody stops.
      if (fire && combo > 25 && clock - last < 0.9 && !calm) for (let n = 0; n < 1 + 3 * heat(); n++) if (random() < 0.8) flying.add({ kind: DUST, x: fire.x + any(-9, 9), y: fire.y + 6, vx: any(-34, 34), vy: any(-260, -90), colour: oneOf(all()), life: any(0.25, 0.7), long: 1.3, wide: 1.3, falls: -260, slows: 1.4, glows: 0.95 });
    }
    if (combo && clock - last > PATIENCE_S) { combo = 0; fire = null; delete count.dataset.on; }
    glow.cool(real);
    flying.draw(view.wide, view.high, night, known.ink);
    const goes = flying.count || pile.all.length || combo || later.length || shaken || glow.any || dark;
    over.toggleAttribute('data-on', Boolean(goes));
    frame = goes ? requestAnimationFrame(tick) : 0;
  }
  function wake(): void { if (!frame) { then = performance.now(); frame = requestAnimationFrame(tick); over.toggleAttribute('data-on', true); } }

  /** Once what was typed stands there. */
  const next = (run: () => void) => { wake(); later.push({ at: clock, run }); };
  function comes(letter: Letter, after: number, force: number, name: SoundName, from: number): void {
    const ms = calm ? 0 : 85;
    later.push({ at: clock + after, run: () => {
      fallen(letter, from, ms);
      later.push({ at: clock + ms / 1000, run: () => { strike(letter, force, name); wrote(letter.said); } });
    } });
    wake();
  }

  return {
    hit: (target, said, held) => next(() => {
      const letter = standing(target);
      if (!letter) return;
      // A sign that became another, or a blank, is struck where it stands all the same.
      const it = said.trim() ? letter : { ...letter, said: '' };
      strike(it, said.trim() ? 1 : 0.8, 'hit');
      fallen(it, 3 + 1.6 * heat(), 60);
      if (!held) wrote(said);
      if ('vibrate' in navigator) navigator.vibrate(12);
    }),
    land: (target, many) => next(() => {
      // The last ones of a long one, or it would still come down while the next is typed.
      const seen = min(many, 8);
      // All of them now: by the time the last one is down the caret may be elsewhere.
      const those = Array.from({ length: seen }, (_, n) => standing(target, seen - n));
      those.forEach((letter, n) => { if (letter) comes(letter, n * 0.065, 1.9, 'heavy', 7 + 3 * heat()); });
    }),
    pound: (target) => next(() => {
      const letter = standing(target);
      if (!letter) return;
      const it = { ...letter, said: '' };
      strike(it, 2.2, 'heavy');
      held = calm ? 0 : 0.035;
      const { x, y } = middle(it);
      // Along the line, to both sides.
      for (let n = 0; n < (calm ? 16 : 110); n++) {
        const side = random() < 0.5 ? -1 : 1;
        flying.add({ kind: SPARK, x, y: y + it.height * 0.4, vx: side * any(300, 2100), vy: any(-190, 10), colour: oneOf(burning()), life: any(0.2, 0.65), long: 66, wide: any(2.4, 6), falls: 500, slows: 2.4, glows: 0.95, streaks: true });
      }
    }),
    shatter: (target) => {
      const letter = standing(target);
      if (!letter) return;
      wake();
      const ink = inkOf(letter.style.color);
      night = isNight(ink);
      const { x, y } = middle(letter);
      last = clock;
      waits();
      typed = [...typed].slice(0, -1).join('');
      noise('shatter', x, 0.8);
      shake(0.2, -120);
      flying.add({ kind: RING, x, y, colour: ink, life: 0.26, long: 9, wide: 9, alpha: 0.6, grows: 4 });
      const pieces = grains(letter, calm ? 60 : 420);
      for (const [gx, gy] of pieces) {
        const [dx, dy] = [gx - letter.width / 2, gy - letter.height / 2];
        flying.add({ kind: random() < 0.12 ? SPLINTER : DUST, x: letter.x + gx, y: letter.y + gy, vx: dx * any(4, 26) + any(-70, 70), vy: dy * any(2, 16) - any(40, 330), colour: random() < 0.16 ? [0.9, 0.14, 0.1] : ink, life: any(0.9, 2.3), long: any(0.7, 1.9), wide: any(0.7, 1.9), angle: random() * 6, spin: any(-20, 20), falls: 1900, slows: 0.8, lands: true });
      }
      for (let n = 0; n < 14; n++) { const way = random() * PI * 2; flying.add({ kind: SPARK, x, y, vx: cos(way) * any(150, 700), vy: sin(way) * any(150, 700), colour: oneOf(all()), life: any(0.15, 0.4), long: 34, wide: any(2.2, 4.6), falls: 1200, slows: 2, glows: 0.9, streaks: true, lands: true }); }
    },
    omen: (target, times) => next(() => {
      const those = Array.from({ length: 5 }, (_, n) => standing(target, 5 - n)).filter((letter) => letter !== null);
      const letter = those.at(-1);
      if (!letter) return;
      const [ink, { x, y }, twice] = [inkOf(letter.style.color), middle(those[Math.floor(those.length / 2)]!), times > 1];
      glow.paint(all(), ink, night);
      those.forEach(({ range }, n) => { if (range) glow.add(range, twice ? 2.8 : 1.6, n); });
      sound.play('omen', 0, twice ? 1 : 0.6);
      if (calm) return;
      // The letters look up, one after the other.
      those.forEach((one, n) => later.push({ at: clock + 0.1 + n * 0.055, run: () => fallen(one, twice ? 2.4 : 1.6, 80) }));
      shake(twice ? 0.55 : 0.2, twice ? 480 : 240);
      crumbs(twice ? 170 : 50, ink);
      shard(x, y + letter.height * 0.3, twice ? 6 : 3, twice ? 44 : 20, ink, twice ? 2.2 : 1, 1.1);
      if (!twice) return;
      light();
      dark = document.createElement('u');
      dark.style.setProperty('--at', `${x}px ${y}px`);
      inside.prepend(dark);
      // It flickers, and then it is out.
      dark.animate([{ opacity: 0 }, { opacity: 0.9 }, { opacity: 0.15 }, { opacity: 0.8 }, { opacity: 0.35 }, { opacity: 1 }], { duration: 620 });
      // And nobody knows where it has come from.
      const [r, from] = [view.narrow ? 24 : 32, min(view.wide - 60, max(60, x + (view.narrow ? 90 : 210)))];
      later.push({ at: clock + 0.75, run: () => {
        pile.add({ cell: pictures.duck('#ffd21c'), x: from, y: -r, r, life: 12, mirrored: from > x });
        later.push({ at: clock + fallsFor(view.floor, 0), run: () => sound.play('quack', 0, 0.45, 0, true) });
      } });
    }),
    open: (target) => next(() => {
      light();
      const letter = target && standing(target);
      const { wide: width, high: height } = view;
      if (!letter) night = isNight(inkOf(getComputedStyle(document.body).color));
      goesUp(letter ? middle(letter) : { x: width / 2, y: height * 0.42 });
    }),
    end: () => {
      // What was still to come does not.
      later.length = 0;
      glow.end();
      sound.end();
      // What still flies goes out of sight, and does not vanish.
      over.style.opacity = '0';
      window.setTimeout(() => { cancelAnimationFrame(frame); rest(); flying.end(); over.remove(); }, 300);
    },
  };
}
