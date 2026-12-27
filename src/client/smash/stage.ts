// What is seen and heard of a blow. It lies over the page and takes no press,
// and the page under it is only shaken: nothing in it is touched.

import { still } from '#ui/hooks.ts';
import { isNarrow } from '#ui/sheet.ts';
import { letterAt, lettersOf, type Letter } from './caret.ts';
import { BEAM, CRACK, DUST, Particles, RING, SMOKE, SPARK, SPLINTER, STAR, type Colour } from './particles.ts';
import './smash.css';
import { Sound, type SoundName } from './sound.ts';

export interface Stage {
  /** A letter was typed. */
  hit: (target: Element, letter: string) => void;
  /** So many letters came down at once, from an input method. */
  land: (target: Element, many: number) => void;
  /** A new line. */
  pound: (target: Element) => void;
  /** The letter before the caret is about to go. */
  shatter: (target: Element) => void;
  /** What it is like, on words of the page or in the middle of it. */
  show: (on: Element | null) => void;
  end: () => void;
}

/** So long somebody may think before they begin again from nothing. An input method wants to be read, too. */
const PATIENCE_S = 2.6;
/** By then it is as hot as it gets. */
const HOTTEST = 160;
/** From there on it is counted where everybody can see it. */
const COUNTED = 5;
/** The colours it burns in, from which blow on, from the hottest to what is left of it. */
const FIRES: [from: number, ...Colour[]][] = [
  [0, [1, 0.86, 0.42], [1, 0.52, 0.09], [0.93, 0.2, 0.05]],
  [50, [1, 0.72, 0.5], [1, 0.22, 0.32], [0.82, 0.04, 0.42]],
  [100, [0.86, 0.72, 1], [0.6, 0.26, 1], [0.33, 0.1, 0.92]],
  [200, [0.72, 0.97, 1], [0.12, 0.72, 1], [0.05, 0.36, 0.98]],
];
const { PI, random, cos, sin, min, max, exp, sqrt } = Math;
const any = (least: number, most: number) => least + random() * (most - least);
const oneOf = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)]!;

export function build(loud: () => boolean): Stage {
  const over = document.createElement('div');
  over.className = 'smash';
  over.ariaHidden = 'true';
  const flying = new Particles();
  const letters = document.createElement('div');
  const count = document.createElement('b');
  over.append(flying.canvas, letters, count);
  document.body.append(over);
  const sound = new Sound();
  const calm = still();

  let combo = 0;
  /** When the last one was, by the clock of what is drawn. */
  let last = -Infinity;
  let clock = 0;
  let frame = 0;
  let then = 0;
  /** What is held still for an instant, so that a heavy one is felt. */
  let held = 0;
  const later: { at: number; run: () => void }[] = [];
  /** Where it burns. */
  let fire: { x: number; y: number } | null = null;

  const heat = () => min(1, combo / HOTTEST);
  const burning = () => (FIRES.findLast(([from]) => combo >= from) ?? FIRES[0]!).slice(1) as Colour[];

  // --- The page, which is shaken ----------------------------------------------------

  const moved = { x: 0, y: 0, vx: 0, vy: 0, wild: 0 };
  let shaken: HTMLElement | null = null;
  function shake(much: number, down: number): void {
    if (calm) return;
    // On a phone the bars at the edges hold on to the window, so only the text is.
    const page = document.querySelector<HTMLElement>(isNarrow() ? '.desk .page' : '.app');
    if (page !== shaken) { rest(); shaken = page; }
    moved.wild = min(1, moved.wild + much);
    moved.vy += down * (isNarrow() ? 0.6 : 1);
    moved.vx += any(-0.35, 0.35) * down;
  }
  function rest(): void {
    for (const name of ['translate', 'rotate', 'scale']) shaken?.style.removeProperty(name);
    Object.assign(moved, { x: 0, y: 0, vx: 0, vy: 0, wild: 0 });
    shaken = null;
  }
  function sway(seconds: number): void {
    if (!shaken) return;
    // Pushed down by the blow, and thrown back by a hard spring.
    for (let n = 0; n < 3; n++) {
      const dt = seconds / 3;
      moved.vx += (-1500 * moved.x - 34 * moved.vx) * dt;
      moved.vy += (-1500 * moved.y - 34 * moved.vy) * dt;
      moved.x += moved.vx * dt;
      moved.y += moved.vy * dt;
    }
    moved.wild *= exp(-6.5 * seconds);
    const wild = moved.wild ** 1.5;
    if (wild < 0.004 && Math.abs(moved.x) + Math.abs(moved.y) < 0.15 && Math.abs(moved.vy) < 4) { rest(); return; }
    const most = (isNarrow() ? 8 : 15) * wild;
    shaken.style.translate = `${(moved.x + any(-most, most)).toFixed(2)}px ${(moved.y + any(-most, most)).toFixed(2)}px`;
    shaken.style.rotate = `${(any(-0.75, 0.75) * wild).toFixed(3)}deg`;
    shaken.style.scale = String((1 + 0.014 * wild).toFixed(4));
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
  let night = false;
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
    const fires = burning();
    const [white, bright, dull] = fires as [Colour, Colour, Colour];
    const more = force * (1 + 1.6 * hot) * (calm ? 0.3 : isNarrow() ? 0.7 : 1);
    const reach = size / 17;

    if (!calm) flying.add({ kind: STAR, x, y, colour: night ? white : bright, life: 0.13, long: 46 * reach * sqrt(force) * (1 + hot), wide: 46 * reach * sqrt(force) * (1 + hot), angle: random() * PI, glows: 0.9, grows: 1.5 });
    flying.add({ kind: RING, x, y, colour: bright, life: 0.34 + 0.12 * force, long: 14, wide: 14, glows: 0.8, grows: (6 + 5 * hot) * sqrt(force) * reach });
    if (force > 1.4) flying.add({ kind: RING, x, y, colour: dull, life: 0.62, long: 20, wide: 9, glows: 0.6, grows: 15 * sqrt(force) });

    // Out to all sides, and most of them up.
    for (let n = 0; n < 34 * more; n++) {
      const way = random() < 0.65 ? any(-PI, 0) : any(-PI, PI);
      const fast = (260 + 1150 * random() ** 2) * sqrt(force) * (1 + 0.5 * hot);
      flying.add({ kind: SPARK, x: x + any(-3, 3), y: y + any(-3, 3), vx: cos(way) * fast, vy: sin(way) * fast, colour: oneOf(fires), life: any(0.18, 0.75), long: 42, wide: any(1.1, 2.9) * sqrt(reach), falls: 1700, slows: 2.2, glows: 0.95, streaks: true, lands: true });
    }
    for (let n = 0; n < 9 * more; n++) {
      const way = any(-PI * 0.95, -PI * 0.05);
      const fast = any(200, 760) * sqrt(force);
      const large = any(1.8, 5.6) * reach * (force > 1.4 ? 1.3 : 1);
      flying.add({ kind: SPLINTER, x, y, vx: cos(way) * fast, vy: sin(way) * fast, colour: random() < 0.72 ? ink : dull, life: any(0.7, 1.7), long: large, wide: large * any(0.6, 1), angle: random() * 6, spin: any(-22, 22), falls: 2100, slows: 0.4, lands: true });
    }
    for (let n = 0; n < 4 * more; n++) {
      const way = random() * PI * 2;
      flying.add({ kind: SMOKE, x, y: y + size * 0.3, vx: cos(way) * any(30, 210), vy: sin(way) * any(10, 70) - 40, colour: random() < 0.4 ? dull : ink, life: any(0.5, 1.15), long: any(9, 20) * reach, wide: any(9, 20) * reach, angle: random() * 6, spin: any(-1, 1), slows: 3, alpha: night ? 0.16 : 0.2, grows: 2.8 });
    }
    // Its own shape, thrown out from where it stands.
    for (const [gx, gy] of grains(letter, 46 * more)) {
      const [dx, dy] = [gx - letter.width / 2, gy - letter.height / 2];
      const fast = any(3, 26) * sqrt(force);
      flying.add({ kind: DUST, x: letter.x + gx, y: letter.y + gy, vx: dx * fast + any(-60, 60), vy: dy * fast + any(-230, 30), colour: random() < 0.55 ? oneOf(fires) : ink, life: any(0.25, 0.85), long: any(0.6, 1.5), wide: any(0.6, 1.5), falls: 900, slows: 2.6, glows: 0.7 });
    }
    // The page breaks under it.
    if (!calm) for (let n = 0; n < (force > 1.4 ? 6 + 3 * hot : 2 + hot); n++) crack(x, y + size * 0.2, random() * PI * 2, any(12, 30) * reach * (force > 1.4 ? 1.4 + hot : 0.9), ink, force > 1.4 ? 0.62 : 0.3);
    if (!calm && random() < hot * 0.45) lightning(x, y);
    fire = { x, y };
  }

  /** `stays`: in seconds. What is typed fast must be readable again at once. */
  function crack(x: number, y: number, way: number, long: number, colour: Colour, stays: number): void {
    for (let n = 0, wide = 2.4; n < 4; n++, wide *= 0.72) {
      const half = (long * any(0.6, 1)) / 2 / (1 + n * 0.25);
      flying.add({ kind: CRACK, x: x + cos(way) * half, y: y + sin(way) * half, colour, life: stays * any(0.7, 1.1), long: half, wide: max(1, wide), angle: way, alpha: stays > 0.5 ? 0.72 : 0.5 });
      x += cos(way) * half * 1.9;
      y += sin(way) * half * 1.9;
      way += any(-0.75, 0.75);
    }
  }

  /** From the top of the window down to it. */
  function lightning(toX: number, toY: number): void {
    const [white, bright, dull] = burning() as [Colour, Colour, Colour];
    let [x, y] = [toX + any(-260, 260), -10];
    const steps = 6 + Math.floor(toY / 26);
    for (let n = 1; n <= steps; n++) {
      const part = n / steps;
      const [nx, ny] = n === steps ? [toX, toY] : [x + (toX - x) / (steps - n + 1) + any(-24, 24), toY * part + any(-7, 7)];
      const [half, angle] = [Math.hypot(nx - x, ny - y) / 2, Math.atan2(ny - y, nx - x)];
      for (const [colour, wide, alpha] of [[bright, 34, 0.4], [night ? white : dull, 4.5, 1]] as const) flying.add({ kind: BEAM, x: (x + nx) / 2, y: (y + ny) / 2, colour, life: 0.16 + 0.1 * random(), long: half + 1, wide: wide / 2, angle, alpha, glows: 0.95 });
      if (random() < 0.16) crackle(nx, ny, angle + any(-0.9, 0.9), dull);
      [x, y] = [nx, ny];
    }
  }
  function crackle(x: number, y: number, way: number, colour: Colour): void {
    for (let n = 0; n < 4; n++) {
      const half = any(8, 20);
      flying.add({ kind: DUST, x: x + cos(way) * half, y: y + sin(way) * half, colour, life: 0.14, long: half, wide: 0.9, angle: way, alpha: 0.8, glows: 0.95 });
      x += cos(way) * half * 2;
      y += sin(way) * half * 2;
      way += any(-0.6, 0.6);
    }
  }

  // --- The letter itself, which comes down from above --------------------------------

  /** `from`: how large it is up there. It is back where it stands after `ms`. */
  function fallen(letter: Letter, from: number, ms: number): void {
    if (calm || !letter.said.trim()) return;
    const it = document.createElement('span');
    it.textContent = letter.said;
    it.lang = document.activeElement?.closest<HTMLElement>('[lang]')?.lang ?? '';
    Object.assign(it.style, { font: fontOf(letter.style), left: `${letter.x}px`, top: `${letter.y}px`, width: `${letter.width}px`, height: `${letter.height}px`, lineHeight: `${letter.height}px` });
    const [white, bright] = burning().map((colour) => `rgb(${colour.map((part) => Math.round(part * 255)).join(' ')})`) as [string, string];
    it.style.setProperty('--hot', night ? white : bright);
    it.style.setProperty('--glow', bright);
    letters.append(it);
    const whole = ms + 420;
    const tilt = any(-24, 24);
    void it.animate([
      { scale: from, rotate: `${tilt}deg`, opacity: 0.25, easing: 'cubic-bezier(0.7, 0, 1, 0.6)' },
      { scale: 1, rotate: '0deg', opacity: 1, offset: ms / whole, easing: 'ease-out' },
      { scale: 1.32, opacity: 1, offset: (ms + 60) / whole, easing: 'ease-in-out' },
      { scale: 1, opacity: 1, offset: (ms + 160) / whole },
      { scale: 1, opacity: 0 },
    ], { duration: whole }).finished.then(() => it.remove(), () => it.remove());
  }

  // --- One after the other ------------------------------------------------------------

  function counted(force: number): void {
    combo++;
    last = clock;
    if (combo < COUNTED) return;
    count.textContent = `×${combo}`;
    count.style.setProperty('--glow', `rgb(${burning()[1]!.map((part) => Math.round(part * 255)).join(' ')})`);
    // On a phone it is between the buttons at the top, where it is over no word of the text.
    const box = (document.querySelector('.desk .scroll') ?? document.body).getBoundingClientRect();
    count.toggleAttribute('data-narrow', isNarrow());
    count.style.right = isNarrow() ? '' : `${max(0, window.innerWidth - box.right) + 40}px`;
    count.style.fontSize = `${(isNarrow() ? 32 : 52) * (1 + (isNarrow() ? 0.3 : 0.7) * heat())}px`;
    count.dataset.on = '';
    if (!calm) count.animate([{ scale: 1.35 + 0.35 * force, rotate: `${any(-9, 3)}deg` }, { scale: 1, rotate: '-4deg' }], { duration: 190, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1)' });
  }
  function noise(name: SoundName, strength = 1): void { if (loud()) sound.play(name, heat(), strength); }

  /** Every fifty the whole window goes up. */
  function milestone(at: { x: number; y: number }): void {
    if (!combo || combo % 50) return;
    noise('burst');
    shake(1, 900);
    held = calm ? 0 : 0.07;
    const fires = burning();
    for (const [grows, life] of [[70, 0.8], [46, 1], [28, 1.2]] as const) flying.add({ kind: RING, ...at, colour: oneOf(fires), life, long: 16, wide: 16, glows: 0.8, grows });
    for (let n = 0; n < (calm ? 60 : 900); n++) {
      const way = any(-PI, PI);
      const fast = any(300, 2300);
      flying.add({ kind: SPARK, ...at, vx: cos(way) * fast, vy: sin(way) * fast - 200, colour: oneOf(fires), life: any(0.5, 1.7), long: 70, wide: any(1, 2.8), falls: 1000, slows: 1.7, glows: 0.95, streaks: true, lands: true });
    }
    if (calm) return;
    for (let n = 0; n < 4; n++) later.push({ at: clock + n * 0.07, run: () => lightning(any(0.1, 0.9) * window.innerWidth, any(0.5, 1) * window.innerHeight) });
    // From below too, where all that fell lies.
    for (let n = 0; n < 380; n++) flying.add({ kind: SPARK, x: random() * window.innerWidth, y: window.innerHeight + any(0, 90), vx: any(-160, 160), vy: -any(400, 2100), colour: oneOf(fires), life: any(0.6, 1.6), long: 60, wide: any(1, 2.6), falls: 1500, slows: 0.8, glows: 0.95, streaks: true });
  }

  function strike(letter: Letter, force: number, name: SoundName): void {
    counted(force);
    blast(letter, force);
    shake((0.24 + 0.3 * heat()) * force, (190 + 170 * heat()) * force);
    noise(name, min(1, 0.72 + 0.2 * force));
    milestone(middle(letter));
  }

  function tick(now: number): void {
    const real = min(0.034, (now - then) / 1000);
    then = now;
    clock += real;
    for (const one of later.filter(({ at }) => at <= clock)) { later.splice(later.indexOf(one), 1); one.run(); }
    sway(real);
    if (held > 0) held -= real; else {
      flying.step(real, window.innerHeight - 4);
      // It goes on burning there for as long as nobody stops.
      if (fire && combo > 25 && clock - last < 0.9 && !calm) for (let n = 0; n < 1 + 3 * heat(); n++) if (random() < 0.8) flying.add({ kind: SPARK, x: fire.x + any(-9, 9), y: fire.y + 6, vx: any(-34, 34), vy: any(-260, -90), colour: oneOf(burning()), life: any(0.25, 0.7), long: 12, wide: any(1.2, 3), falls: -260, slows: 1.4, glows: 0.95, streaks: true });
    }
    if (combo && clock - last > PATIENCE_S) { combo = 0; fire = null; delete count.dataset.on; }
    count.style.setProperty('--left', String(max(0, 1 - (clock - last) / PATIENCE_S)));
    flying.draw(window.innerWidth, window.innerHeight, night);
    const goes = flying.count || combo || later.length || shaken;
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
      later.push({ at: clock + ms / 1000, run: () => strike(letter, force, name) });
    } });
    wake();
  }

  return {
    hit: (target, said) => next(() => {
      const letter = letterAt(target);
      if (!letter) return;
      // A sign that became another, or a blank, is struck where it stands all the same.
      const it = said.trim() ? letter : { ...letter, said: '' };
      strike(it, said.trim() ? 1 : 0.8, 'hit');
      fallen(it, 3 + 1.6 * heat(), 60);
      if ('vibrate' in navigator) navigator.vibrate(12);
    }),
    land: (target, many) => next(() => {
      // The last ones of a long one, or it would still come down while the next is typed.
      const seen = min(many, 8);
      // All of them now: by the time the last one is down the caret may be elsewhere.
      const those = Array.from({ length: seen }, (_, n) => letterAt(target, seen - n));
      those.forEach((letter, n) => { if (letter) comes(letter, n * 0.065, 1.9, 'heavy', 7 + 3 * heat()); });
    }),
    pound: (target) => next(() => {
      const letter = letterAt(target);
      if (!letter) return;
      const it = { ...letter, said: '' };
      strike(it, 2.2, 'heavy');
      held = calm ? 0 : 0.035;
      const { x, y } = middle(it);
      // Along the line, to both sides.
      for (let n = 0; n < (calm ? 16 : 110); n++) {
        const side = random() < 0.5 ? -1 : 1;
        flying.add({ kind: SPARK, x, y: y + it.height * 0.4, vx: side * any(300, 2100), vy: any(-190, 10), colour: oneOf(burning()), life: any(0.2, 0.65), long: 60, wide: any(1.2, 3.2), falls: 500, slows: 2.4, glows: 0.95, streaks: true });
      }
    }),
    shatter: (target) => {
      const letter = letterAt(target);
      if (!letter) return;
      wake();
      const ink = inkOf(letter.style.color);
      night = isNight(ink);
      const { x, y } = middle(letter);
      last = clock;
      noise('shatter', 0.8);
      shake(0.2, -120);
      flying.add({ kind: RING, x, y, colour: ink, life: 0.26, long: 9, wide: 9, alpha: 0.6, grows: 4 });
      const pieces = grains(letter, calm ? 60 : 420);
      for (const [gx, gy] of pieces) {
        const [dx, dy] = [gx - letter.width / 2, gy - letter.height / 2];
        flying.add({ kind: random() < 0.12 ? SPLINTER : DUST, x: letter.x + gx, y: letter.y + gy, vx: dx * any(4, 26) + any(-70, 70), vy: dy * any(2, 16) - any(40, 330), colour: random() < 0.16 ? [0.9, 0.14, 0.1] : ink, life: any(0.5, 1.3), long: any(0.7, 1.9), wide: any(0.7, 1.9), angle: random() * 6, spin: any(-20, 20), falls: 1900, slows: 0.8, lands: true });
      }
      for (let n = 0; n < 14; n++) { const way = random() * PI * 2; flying.add({ kind: SPARK, x, y, vx: cos(way) * any(150, 700), vy: sin(way) * any(150, 700), colour: [0.94, 0.2, 0.12], life: any(0.15, 0.4), long: 30, wide: any(1, 2.2), falls: 1200, slows: 2, glows: 0.9, streaks: true, lands: true }); }
    },
    show: (on) => {
      const said = on ? lettersOf(on).slice(0, 12) : [];
      const { innerWidth: width, innerHeight: height } = window;
      if (!said.length) said.push({ said: '', x: width / 2, y: height / 2, width: 0, height: 0, style: getComputedStyle(document.body) });
      said.forEach((letter, n) => comes(letter, 0.1 + n * 0.16, 1.9, 'heavy', 8));
    },
    end: () => {
      cancelAnimationFrame(frame);
      rest();
      flying.end();
      sound.end();
      over.remove();
    },
  };
}
