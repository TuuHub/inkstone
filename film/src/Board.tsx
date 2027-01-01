// The board, 1280 by 800 as it is drawn in the app.

import { along, pop, settle, soft, T } from './lib.ts';
import { At, Icon, type IconName } from './parts.tsx';
import { through, upTo, written, type Point } from './path.ts';

/** The ridge of the hill on the cover, by hand. */
export const RIDGE = through([
  [150, 470], [215, 425], [262, 405], [318, 322], [352, 300], [378, 318], [424, 262], [462, 250], [500, 292],
  [546, 300], [580, 352], [622, 362], [668, 404], [722, 418], [790, 466],
]);
export const MIST = through([[230, 452], [300, 432], [352, 456], [428, 430], [500, 458], [566, 436], [632, 452], [700, 440]]);
const SUN = through(Array.from({ length: 14 }, (_, i): Point => {
  const a = -Math.PI / 2 + (i / 12) * Math.PI * 2;
  return [660 + Math.cos(a) * 34, 268 + Math.sin(a) * 34];
}));

const NOTES = [
  { x: 170, name: 'Idea', under: 'A hill in fog', tone: '#fbecb5' },
  { x: 440, name: 'Draft', under: 'Two days, three people', tone: '#d5e6fb' },
  { x: 710, name: 'Publish', under: 'Friday morning', tone: '#d3efd9' },
];
const BARS = [0.34, 0.52, 0.41, 0.68, 0.6, 0.86, 1];
const TOOLS: IconName[] = ['plus', 'select', 'rect', 'oval', 'line', 'pencil', 'textTool', 'undo', 'redo'].map((n) => n as IconName);

function Tool({ name }: { name: IconName }) {
  const own: Partial<Record<string, string>> = {
    select: 'M3.5 2.8 13 7.6l-4.2 1.3L7 13Z',
    rect: 'M3 4h10c.4 0 .8.4.8.8v6.4c0 .4-.4.8-.8.8H3c-.4 0-.8-.4-.8-.8V4.8c0-.4.4-.8.8-.8Z',
    oval: 'M8 13c3.2 0 5.800-2.200 5.800-5S11.2 3 8 3 2.2 5.200 2.2 8s2.6 5 5.8 5Z',
    line: 'm3 13 10-10',
    pencil: 'M10.6 2.8 13.2 5.4 6 12.6l-3.4.8.8-3.4ZM9.2 4.2l2.6 2.6',
    textTool: 'M3.5 4.5v-1.7h9v1.7M8 2.8v10.4M6 13.2h4',
  };
  const d = own[name];
  return d ? <svg className="icon" viewBox="0 0 16 16"><path d={d} /></svg> : <Icon name={name} />;
}

export function Board({ t, chrome }: { t: number; chrome: number }) {
  const ridge = upTo(RIDGE, along(t, T.stroke.from, T.stroke.from + 1.35, soft));
  const mist = upTo(MIST, along(t, T.stroke.from + 1.4, T.stroke.from + 1.85, soft));
  const sun = upTo(SUN, along(t, T.stroke.from + 1.85, T.stroke.to, soft));
  const tool = t < T.stroke.from - 0.4 ? 'select' : t < T.stroke.to + 0.1 ? 'pencil' : 'select';
  return (
    <div style={{ position: 'absolute', left: 0, top: 0, width: 1280, height: 800, background: 'var(--ground)', overflow: 'hidden' }}>
      <div style={{ position: 'absolute', inset: 0, backgroundImage: 'radial-gradient(circle, rgb(38 37 35 / 0.22) 0.9px, transparent 1.2px)', backgroundSize: '20px 20px' }} />
      <svg width="1280" height="800" style={{ position: 'absolute', inset: 0 }} fill="none" stroke="var(--ink)" strokeLinecap="round" strokeLinejoin="round">
        {t > T.stroke.from && <path d={written(ridge.shown)} strokeWidth="3" />}
        {t > T.stroke.from + 1.4 && <path d={written(mist.shown)} strokeWidth="2" opacity="0.5" />}
        {t > T.stroke.from + 1.85 && <path d={written(sun.shown)} strokeWidth="2.5" stroke="#d76a12" />}
        {T.joins.map((from, i) => {
          const p = along(t, from, from + 0.45);
          const x = 336 + i * 270;
          return p > 0 ? (
            <g key={from} strokeWidth="1.8">
              <path d={`M${x} 585 H${x + 100 * p}`} />
              {p > 0.9 && <path d={`m${x + 92} 578 9 7-9 7`} />}
            </g>
          ) : null;
        })}
      </svg>
      {NOTES.map(({ x, name, under, tone }, i) => {
        const p = pop(t, T.notes[i]!, 0.5, 0.66);
        return p > 0 ? (
          <div key={name} style={{ position: 'absolute', left: x, top: 522, width: 162, height: 128, borderRadius: 6, background: tone, boxShadow: '0 8px 20px rgb(38 37 35 / 0.1)', opacity: Math.min(1, p * 1.6), transform: `scale(${0.6 + p * 0.4}) rotate(${(1 - p) * -7 + [-1.2, 0.8, -0.6][i]!}deg)`, padding: '20px 18px' }}>
            <div style={{ font: '650 22px/30px var(--sans)' }}>{name}</div>
            <div style={{ font: '450 14px/20px var(--sans)', color: 'var(--ink-2)', marginTop: 6 }}>{under}</div>
          </div>
        ) : null;
      })}
      {t > T.chart && (
        <div className="float" style={{ left: 900, top: 262, width: 270, height: 230, opacity: along(t, T.chart, T.chart + 0.25), transform: `translateY(${(1 - along(t, T.chart, T.chart + 0.5, settle)) * 20}px)` }}>
          <At x={20} y={16} style={{ font: '600 15px/22px var(--sans)' }}>Words this week</At>
          {BARS.map((h, i) => {
            const p = pop(t, T.chart + 0.15 + i * 0.07, 0.55, 0.7);
            return <div key={h} style={{ position: 'absolute', left: 22 + i * 33, bottom: 24, width: 24, height: 148 * h * p, borderRadius: 4, background: i === BARS.length - 1 ? 'var(--ink)' : 'color-mix(in oklab, var(--ink) 22%, transparent)' }} />;
          })}
        </div>
      )}
      {chrome > 0 && (
        <div style={{ opacity: chrome }}>
          <div className="float" style={{ left: 12 - (1 - chrome) * 40, top: 258, width: 38, height: 284, borderRadius: 10 }}>
            {TOOLS.map((name, i) => (
              <At key={name} x={4} y={4 + i * 31} w={30} h={30} style={{ justifyContent: 'center', borderRadius: 7, background: name === tool ? 'var(--press)' : 'transparent' }}><Tool name={name} /></At>
            ))}
          </div>
          <div className="float" style={{ left: 1136, top: 752 + (1 - chrome) * 40, width: 132, height: 36, borderRadius: 10 }}>
            <At x={0} y={0} w={132} h={36} style={{ justifyContent: 'center', gap: 22, font: 'var(--font-ui)' }}><span>−</span><span>100%</span><span>+</span></At>
          </div>
        </div>
      )}
    </div>
  );
}
