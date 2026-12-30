// How a thing on a board looks, where somebody says so: the same few things for
// everything there is, a box, a curve, a word or a card. Without any of it a
// thing looks as the interface has it.

/** Any CSS colour, or a gradient of them. */
export interface Looks {
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  /** The lengths of what is drawn of the edge and what is left out, in turn. */
  strokeDash?: string;
  radius?: number;
  opacity?: number;
  /** `x y blur colour`. */
  shadow?: string;
  /** In degrees, as a clock goes, about the middle. */
  rotate?: number;
  color?: string;
  fontSize?: number;
  fontWeight?: number;
  font?: (typeof FONTS)[number];
  align?: (typeof SIDEWAYS)[number];
  /** False: its words stay in the lines they were written in, however long. */
  wrap?: boolean;
  /** Those of one group are taken hold of together. */
  group?: string;
}
export const FONTS = ['sans', 'serif', 'mono'] as const;
export const SIDEWAYS = ['left', 'center', 'right'] as const;

const COLOUR = /^(?:#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})|[a-z]{3,24}|(?:rgba?|hsla?|oklch|oklab|lch|lab|color-mix)\((?:[\w\s.,%/#+-]|var\(--[\w-]{1,40}\)|(?:rgba?|hsla?|oklch|oklab)\([\w\s.,%/#+-]*\)){1,200}\)|var\(--[\w-]{1,40}\))$/iu;
export const isColour = (said: unknown): said is string => typeof said === 'string' && said.length <= 240 && COLOUR.test(said);
/** What stands between the commas that lie in no bracket. */
export function commas(said: string): string[] {
  const out = [''];
  let deep = 0;
  for (const letter of said) {
    if (letter === ',' && !deep) { out.push(''); continue; }
    deep += letter === '(' ? 1 : letter === ')' ? -1 : 0;
    out[out.length - 1] += letter;
  }
  return out.map((one) => one.trim());
}
export interface Gradient { type: 'linear' | 'radial'; angle: number; stops: { colour: string; at: number }[] }
/** A gradient as CSS writes it: `linear-gradient(90deg, #fff, #000 80%)`. */
export function gradientOf(said: string): Gradient | null {
  const [, type, inside] = /^(linear|radial)-gradient\((.*)\)$/iu.exec(said.trim()) ?? [];
  if (!inside || said.length > 1000) return null;
  const all = commas(inside);
  const turned = /^(-?\d+(?:\.\d+)?)deg$/u.exec(all[0]!);
  if (turned || /^(?:circle|ellipse)(?: closest-side)?$/u.test(all[0]!)) all.shift();
  const parts = all.map((one) => /^(.*?)(?:\s+(-?\d+(?:\.\d+)?)%)?$/u.exec(one)!);
  // One that says no place lies evenly between those around it that do: the first at the beginning, the last at the end.
  const places = parts.map(([, , share], at) => (share !== undefined ? Number(share) : at === 0 ? 0 : at === parts.length - 1 ? 100 : null));
  let last = 0;
  const stops = parts.map(([, colour], at) => {
    const next = places.findIndex((place, other) => other >= at && place !== null);
    const place = places[at] ?? last + (places[next]! - last) / (next - at + 1);
    last = place;
    return { colour: colour!, at: place };
  });
  return stops.length > 1 && stops.length <= 20 && stops.every(({ colour }) => isColour(colour)) ? { type: type!.toLowerCase() as Gradient['type'], angle: turned ? Number(turned[1]) : 180, stops } : null;
}

const number = (least: number, most: number) => (said: unknown) => typeof said === 'number' && said >= least && said <= most;
const one = (all: readonly unknown[]) => (said: unknown) => all.includes(said);
/** Each of them, whether it can be so, and what it can be, in words. */
const HELD: { [Key in keyof Looks]-?: [(said: unknown) => boolean, string] } = {
  fill: [(said) => isColour(said) || (typeof said === 'string' && gradientOf(said) !== null), 'a CSS colour, "none", or "linear-gradient(90deg, #fff, #000)"'],
  stroke: [isColour, 'a CSS colour or "none"'],
  strokeWidth: [number(0, 200), 'a number from 0 to 200'],
  strokeDash: [(said) => typeof said === 'string' && /^\d+(?:\.\d+)?(?:[ ,]+\d+(?:\.\d+)?){0,7}$/u.test(said), 'lengths such as "6 4"'],
  radius: [number(0, 10_000), 'a number from 0'],
  opacity: [number(0, 1), 'a number from 0 to 1'],
  shadow: [(said) => { const [, colour] = (typeof said === 'string' && /^-?\d+(?:\.\d+)? -?\d+(?:\.\d+)? \d+(?:\.\d+)? (.+)$/u.exec(said)) || []; return isColour(colour); }, '"x y blur colour", such as "0 4 16 rgb(0 0 0 / 0.2)"'],
  rotate: [number(-360, 360), 'degrees from -360 to 360'],
  color: [isColour, 'a CSS colour'],
  fontSize: [number(1, 1000), 'a number from 1 to 1000'],
  fontWeight: [number(1, 1000), 'a number from 100 to 900'],
  font: [one(FONTS), `one of ${FONTS.join(', ')}`],
  align: [one(SIDEWAYS), `one of ${SIDEWAYS.join(', ')}`],
  wrap: [(said) => typeof said === 'boolean', 'true or false'],
  group: [(said) => typeof said === 'string' && said.length > 0 && said.length <= 80, 'a short name'],
};
export const LOOKS = Object.keys(HELD) as (keyof Looks)[];
/** What of the edge a line of the board has too. */
export const LINE_LOOKS = ['stroke', 'strokeWidth', 'opacity', 'group'] as const;

/** Those of them that are said. `not`: called with what is wrong with one. */
export function looksFrom(said: Record<string, unknown>, not: (what: string) => never, of: readonly (keyof Looks)[] = LOOKS): Looks {
  const out: Record<string, unknown> = {};
  for (const name of of) {
    if (said[name] === undefined) continue;
    const [fits, what] = HELD[name];
    if (!fits(said[name])) not(`"${name}" is ${what}`);
    out[name] = said[name];
  }
  return out;
}

const FAMILY = { sans: 'var(--sans)', serif: 'var(--serif,Georgia,serif)', mono: 'var(--code)' } as const;
const paint = (said: string) => (said === 'none' ? 'transparent' : said);

/** The names and the style that a thing is drawn with (board-draw.ts has the rules). All of it was looked at in `looksFrom`. */
export function dressed(item: Looks): { classes: string; style: string } {
  const [classes, style]: [string[], string[]] = [[], []];
  const own = (name: string, value: string | number | undefined) => { if (value === undefined) return; classes.push(`ink-own-${name}`); style.push(`--own-${name}:${value}`); };
  own('fill', item.fill === undefined ? undefined : paint(item.fill));
  own('stroke', item.stroke === undefined ? undefined : paint(item.stroke));
  own('width', item.strokeWidth === undefined ? undefined : `${item.strokeWidth}px`);
  own('radius', item.radius === undefined ? undefined : `${item.radius}px`);
  own('color', item.color);
  own('size', item.fontSize === undefined ? undefined : `${item.fontSize}px`);
  own('weight', item.fontWeight);
  own('font', item.font && FAMILY[item.font]);
  own('align', item.align);
  if (item.strokeDash) classes.push('ink-own-dash');
  if (item.fill !== undefined && gradientOf(item.fill)) classes.push('ink-gradient');
  if (item.wrap === false) classes.push('ink-own-lines');
  if (item.opacity !== undefined) style.push(`opacity:${item.opacity}`);
  if (item.shadow) {
    const [x, y, blur, ...colour] = item.shadow.split(' ');
    style.push(`filter:drop-shadow(${x}px ${y}px ${blur}px ${colour.join(' ')})`);
  }
  return { classes: classes.map((one) => ` ${one}`).join(''), style: style.join(';') };
}

/** The rules of the above. */
export const LOOKS_CSS: string[] = [
  // Only the words of a box keep off its edge: a dot has no room for that, and would be drawn wide.
  // What is drawn free reaches over its box, as a thick edge or a long word does, and is no less seen for it.
  '.inkboard foreignObject{overflow:visible}',
  '.inkboard .ink-part:is(:has(>.ink-free),.ink-own-lines){overflow:visible;contain:none}',
  '.inkboard .ink-free{position:relative;display:flex;flex-direction:column;justify-content:center;min-height:0;text-align:center;color:var(--ink)}',
  '.inkboard :is(.ink-box,.ink-oval){--own-fill:color-mix(in oklab,var(--wash,var(--ink)) 14%,var(--raise));border:0 solid var(--own-stroke,transparent);border-radius:var(--own-radius,0);background:var(--own-fill)}',
  '.inkboard .ink-own-fill>:is(.ink-box,.ink-oval){--own-fill:inherit}',
  '.inkboard .ink-own-stroke>:is(.ink-box,.ink-oval){border-width:var(--own-width,1px)}',
  '.inkboard .ink-oval{border-radius:50%}',
  '.inkboard .ink-part .ink-free>p{padding:0 var(--space-2);color:inherit;overflow-wrap:anywhere;font:inherit}',
  '.inkboard .ink-path{display:block}',
  '.inkboard .ink-path>svg{display:block;width:100%;height:100%;overflow:visible}',

  '.inkboard .ink-own-fill>.ink-shape{--fill:var(--own-fill)}.inkboard .ink-own-stroke>.ink-shape{--edge:var(--own-stroke)}',
  '.inkboard .ink-own-fill>:not(.ink-shape,.ink-free,.ink-text,.ink-heading){background:var(--own-fill)}',
  '.inkboard .ink-own-stroke>:not(.ink-shape,.ink-free){border-color:var(--own-stroke)}',
  '.inkboard .ink-own-width>:not(.ink-free,.ink-text,.ink-heading){--hair:var(--own-width);border-width:var(--own-width)}',
  '.inkboard .ink-own-radius>:not(.ink-free,.ink-oval){border-radius:var(--own-radius)}',
  '.inkboard .ink-own-dash>:not(.ink-path){border-style:dashed}',
  '.inkboard .ink-part.ink-own-color :is(p,h2,h3,span,b,strong,.ink-text,.ink-heading,.ink-free){color:var(--own-color)}',
  '.inkboard .ink-part.ink-own-size :is(.ink-text,.ink-heading,.ink-free,.ink-shape>p,h3,p){font-size:var(--own-size);line-height:1.2}',
  '.inkboard .ink-part.ink-own-weight :is(.ink-text,.ink-heading,.ink-free,.ink-shape>p,h3){font-weight:var(--own-weight)}',
  '.inkboard .ink-part.ink-own-font :is(.ink-text,.ink-heading,.ink-free,p,h3){font-family:var(--own-font)}',
  '.inkboard .ink-part.ink-own-align>*{text-align:var(--own-align)}',
  // From the side it is told, or on both alike, whatever its box is taken to be.
  '.inkboard .ink-own-lines>*{white-space:pre;overflow-wrap:normal;align-items:flex-start}',
  '.inkboard .ink-own-lines[style*="align:center"]>*{align-items:center}.inkboard .ink-own-lines[style*="align:right"]>*{align-items:flex-end}',
];
