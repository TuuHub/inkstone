// Who makes Inkstone, at the foot of the door: the same row as on their other sites.

import { t } from '#core/shared/words.ts';
import { Rich } from './ui/Rich.tsx';

const GRID = [4, 7, 10, 13, 16, 19, 22, 25, 28];
const DOTS = GRID.flatMap((x) => GRID.map((y) => `M${x} ${y}h0`)).join('');
/** Its lines, in a square of 32: also cut into the stone. */
export const FRAME = 'M1 4.5V1H4.5M27.5 1H31V4.5M31 27.5V31H27.5M4.5 31H1V27.5';
export const WAVE = 'M3.34 22.19C3.28 22.10 3.12 21.79 3.01 21.52C2.89 21.26 2.76 20.97 2.72 20.89C2.43 20.36 1.88 18.35 1.66 17.00C1.52 16.22 1.52 13.98 1.66 13.14C1.97 11.16 2.86 8.64 3.55 7.74C3.63 7.62 3.70 7.49 3.70 7.44C3.70 7.39 3.75 7.29 3.82 7.24C3.88 7.19 4.06 6.94 4.23 6.71C4.65 6.07 5.74 4.95 6.64 4.21C7.08 3.86 7.48 3.57 7.51 3.57C7.55 3.57 7.70 3.49 7.86 3.39C8.73 2.79 10.11 2.23 11.29 1.97C12.66 1.67 14.48 1.66 15.75 1.93C16.83 2.17 17.01 2.23 17.92 2.65C18.88 3.10 19.85 3.79 20.76 4.68C21.41 5.33 22.25 6.40 22.25 6.58C22.25 6.63 22.03 6.57 21.75 6.47C20.88 6.15 20.20 5.94 19.62 5.81C18.89 5.66 17.00 5.66 16.33 5.81C15.67 5.97 14.58 6.40 14.12 6.68C13.92 6.80 13.64 6.97 13.51 7.04C12.96 7.34 11.76 8.54 11.50 9.04C11.44 9.16 11.27 9.46 11.13 9.70C10.49 10.80 10.33 12.60 10.72 14.29C10.92 15.15 11.22 15.95 11.34 15.95C11.37 15.95 11.44 15.59 11.50 15.16C11.75 13.18 13.23 11.44 15.17 10.87C15.79 10.69 17.13 10.70 17.70 10.89C18.20 11.05 19.17 11.56 19.32 11.75C19.44 11.89 19.43 11.89 18.75 12.09C18.06 12.29 17.46 12.73 17.10 13.32C16.70 13.99 16.62 14.34 16.66 15.23C16.68 15.94 16.71 16.05 17.00 16.63C17.17 16.98 17.52 17.49 17.77 17.77C18.21 18.27 19.12 19.04 19.44 19.19C20.57 19.73 21.20 19.97 21.95 20.14L22.58 20.27L22.58 21.33L22.58 22.38L13.02 22.38L3.46 22.38L3.34 22.19Z';

export const MakerSign = () => (
  <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" aria-hidden="true">
    <path className="maker-dots" d={DOTS} />
    <path className="maker-frame" d={FRAME} />
    <path className="maker-wave" d={WAVE} transform="translate(4 4)" />
  </svg>
);

export function Maker() {
  return (
    <footer className="maker">
      <a href="https://tuuhub.com" target="_blank" rel="noopener">
        <MakerSign />
        <span><Rich of="An open-source project by {maker}" with={{ maker: <b>TuuHub</b> }} /></span>
      </a>
      <p>{t('© {year} TuuHub', { year: '2026' })}</p>
    </footer>
  );
}
