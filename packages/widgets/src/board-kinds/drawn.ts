import { gradientOf } from '../board-looks.ts';
import type { Drawn, Node } from '../board.ts';
import { escaped, lined } from './kind.ts';

/** What a drawing is made of: a box, an oval and any outline at all, with nothing on them that was not asked for. */
export const DRAWINGS: Record<Drawn, (item: Pick<Node, 'text' | 'w' | 'h' | 'd' | 'view' | 'fill' | 'stroke' | 'strokeWidth' | 'strokeDash' | 'tone'>) => string> = {
  box: ({ text }) => `<div class="ink-free ink-box">${text ? `<p>${lined(text.split('\n'))}</p>` : ''}</div>`,
  oval: ({ text }) => `<div class="ink-free ink-oval">${text ? `<p>${lined(text.split('\n'))}</p>` : ''}</div>`,
  path: ({ d = '', view, w, h, fill = 'none', stroke, strokeWidth, strokeDash, tone }) => {
    // Numbers they are where they come from a board; here nothing else can be made of them.
    const [wide, high] = (view ?? [w, h]).map((one) => Number(one) || 1) as [number, number];
    const gradient = gradientOf(fill);
    // By what it looks like: two of the same share it, and one is as good as the other. A colour may be its tone's.
    const id = gradient ? `ink-g${[...`${tone ?? 'none'} ${fill}`].reduce((sum, letter) => (Math.imul(sum, 31) + letter.charCodeAt(0)) >>> 0, 7).toString(36)}` : '';
    const stops = gradient?.stops.map(({ colour, at }) => `<stop offset="${Number(at)}%" style="stop-color:${escaped(colour)}"/>`).join('') ?? '';
    const turn = gradient ? ((gradient.angle - 90) * Math.PI) / 180 : 0;
    const [x, y] = [Math.cos(turn) / 2, Math.sin(turn) / 2];
    const defs = !gradient ? '' : gradient.type === 'linear'
      ? `<defs><linearGradient id="${id}" x1="${(0.5 - x).toFixed(4)}" y1="${(0.5 - y).toFixed(4)}" x2="${(0.5 + x).toFixed(4)}" y2="${(0.5 + y).toFixed(4)}">${stops}</linearGradient></defs>`
      : `<defs><radialGradient id="${id}">${stops}</radialGradient></defs>`;
    // Without either it could not be seen.
    const edge = stroke ?? (fill === 'none' ? 'var(--ink)' : 'none');
    const style = `fill:${gradient ? `url(#${id})` : escaped(fill)};stroke:${escaped(edge)};stroke-width:${Number(strokeWidth ?? (fill === 'none' ? 2 : 1))}px${strokeDash ? `;stroke-dasharray:${escaped(strokeDash)}` : ''}`;
    return `<div class="ink-free ink-path"><svg viewBox="0 0 ${wide} ${high}" preserveAspectRatio="none" aria-hidden="true">${defs}<path d="${escaped(d)}" style="${style}" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg></div>`;
  },
};

/** `svg`: whether one is taken apart where this is read. */
export const drawnAbout = (svg: boolean): string => [
  `Drawing. For anything that is no component: a map, a floor plan, a logo, a poster, a scene, a machine, a character.${svg ? ' Shorter for a whole picture: give it as `svg`, below, and it becomes these.' : ''}`,
  '`box` (120×80) and `oval` (120×80): plain, words of `text` in the middle. `path`: an outline, `d` as in SVG, in points from its own corner; `view` `[w,h]` is the size `d` was drawn at, where `w` and `h` are to be other than that.',
].join('\n');
