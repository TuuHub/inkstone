// Draws a face from its number: a cartoon one, a wash of colour, or the same
// wash in lighter colours, so that two people rarely look alike.
//
// The shapes are those of boring-avatars, https://github.com/boringdesigners/boring-avatars,
// MIT, copyright (c) 2021 boringdesigners. Left out are its mask and filter:
// both need an id, and the same face can be on a page twice. There, the circle
// and the softness of a wash come from styles.css; a file has its own.
//
// What comes out is made of numbers and the colours of palettes.ts and nothing
// else, so it can be put into the page as markup.

import { faceOf, newFaces, PAIRS } from './number.ts';
import { paletteOf, PALETTES } from './palettes.ts';

const STYLES = ['cartoon', 'wash', 'mist'] as const;
const COLOURS = 5;

function partsOf(face: number) {
  const pair = face % PAIRS;
  const rest = Math.floor(face / PAIRS);
  const base = Math.floor(pair / (COLOURS - 1));
  const rank = pair % (COLOURS - 1);
  return {
    pair, base, accent: rank < base ? rank : rank + 1,
    style: rest % STYLES.length,
    palette: Math.floor(rest / STYLES.length) % PALETTES,
    shape: Math.floor(rest / STYLES.length / PALETTES),
  };
}

// Each feature reads another digit of the number, so they vary by themselves.
const digit = (of: number, place: number) => Math.floor((of / 10 ** place) % 10);
const even = (of: number, place: number) => digit(of, place) % 2 === 0;
const unit = (of: number, range: number, place?: number) => (place !== undefined && even(of, place) ? -(of % range) : of % range);
const channels = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16)) as [number, number, number];
const inkOn = (hex: string) => { const [r, g, b] = channels(hex); return (r * 299 + g * 587 + b * 114) / 1000 >= 128 ? '#000000' : '#ffffff'; };
const lighter = (hex: string) => `#${channels(hex).map((value) => Math.round((value + 255) / 2).toString(16).padStart(2, '0')).join('')}`;
const svg = (size: number, inside: string, name: string) => `<svg class="${name}" viewBox="0 0 ${size} ${size}" fill="none" aria-hidden="true">${inside}</svg>`;

function cartoon(base: string, head: string, shape: number): string {
  const size = 36;
  const ink = inkOn(head);
  const [x, y] = [unit(shape, 10, 1), unit(shape, 10, 2)].map((at) => (at < 5 ? at + size / 9 : at)) as [number, number];
  const middle = `${size / 2} ${size / 2}`;
  const smile = 19 + unit(shape, 3);
  const mouth = even(shape, 2)
    ? `<path d="M15 ${smile}c2 1 4 1 6 0" stroke="${ink}" stroke-linecap="round"/>`
    : `<path d="M13,${smile} a1,0.75 0 0,0 10,0" fill="${ink}"/>`;
  const eye = (at: number) => `<rect x="${at}" y="14" width="1.5" height="2" rx="1" fill="${ink}"/>`;
  return svg(size, `<rect width="${size}" height="${size}" fill="${base}"/>`
    + `<rect width="${size}" height="${size}" rx="${even(shape, 1) ? size : size / 6}" fill="${head}" transform="translate(${x} ${y}) rotate(${unit(shape, 360)} ${middle}) scale(${1 + unit(shape, size / 12) / 10})"/>`
    + `<g transform="translate(${x > size / 6 ? x / 2 : unit(shape, 8, 1)} ${y > size / 6 ? y / 2 : unit(shape, 7, 2)}) rotate(${unit(shape, 10, 3)} ${middle})">${mouth}${eye(14 - unit(shape, 5))}${eye(20 + unit(shape, 5))}</g>`, 'face-cartoon');
}

function wash(base: string, accent: string, glaze: string, shape: number): string {
  const size = 80;
  const place = (layer: number) => {
    const at = shape * (layer + 1);
    return `translate(${unit(at, size / 10, 1)} ${unit(at, size / 10, 2)}) rotate(${unit(at, 360, 1)} ${size / 2} ${size / 2}) scale(${1.2 + unit(at, size / 20) / 10})`;
  };
  // The ground reaches past the edge, so that the softness has colour to draw on there.
  return svg(size, `<rect x="-${size / 2}" y="-${size / 2}" width="${size * 2}" height="${size * 2}" fill="${base}"/>`
    + `<path d="M32.414 59.35L50.376 70.5H72.5v-71H33.728L26.5 13.381l19.057 27.08L32.414 59.35z" fill="${accent}" transform="${place(1)}"/>`
    + `<path style="mix-blend-mode:overlay" d="M22.216 24L0 46.75l14.108 38.129L78 86l-3.081-59.276-22.378 4.005 12.972 20.186-23.35 27.395L22.215 24z" fill="${glaze}" transform="${place(2)}"/>`, 'face-wash');
}

export function drawFace(face: number): string {
  const { base, accent, style, palette, shape } = partsOf(face);
  const colours = STYLES[style] === 'mist' ? paletteOf(palette).map(lighter) : paletteOf(palette);
  if (STYLES[style] === 'cartoon') return cartoon(colours[base]!, colours[accent]!, shape);
  const others = colours.filter((_, index) => index !== base && index !== accent);
  return wash(colours[base]!, colours[accent]!, others[shape % others.length]!, shape);
}

/** Some to choose from, no two beside each other drawn the same way. */
export function offerFaces(count: number, now: number, turn: number): number[] {
  return newFaces(count, [now]).map((face, index) => {
    const { pair, palette, shape } = partsOf(face);
    return faceOf(pair, (shape * PALETTES + palette) * STYLES.length + ((turn + index) % STYLES.length));
  });
}

/** The same as a picture of its own, for where this app does not draw: a square, as any other picture of somebody. */
export function faceFile(face: number): string {
  const [, size, inside] = /viewBox="0 0 (\d+) \d+"[^>]*>(.*)<\/svg>$/su.exec(drawFace(face))!;
  const soft = STYLES[partsOf(face).style] !== 'cartoon';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320" viewBox="0 0 ${size} ${size}" fill="none">`
    + (soft ? `<filter id="soft" x="-50%" y="-50%" width="200%" height="200%" color-interpolation-filters="sRGB"><feGaussianBlur stdDeviation="${Number(size) * 0.088}"/></filter><g filter="url(#soft)">${inside}</g>` : inside)
    + '</svg>';
}
