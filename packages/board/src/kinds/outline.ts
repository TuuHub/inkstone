import { gradientOf } from '../looks.ts';
import type { Node } from '../board.ts';
import { escaped } from './kind.ts';

/** Any outline at all, with nothing on it that was not asked for. */
export function outline({ d = '', view, w, h, fill = 'none', stroke, strokeWidth, strokeDash, tone }: Pick<Node, 'w' | 'h' | 'd' | 'view' | 'fill' | 'stroke' | 'strokeWidth' | 'strokeDash' | 'tone'>): string {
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
}
