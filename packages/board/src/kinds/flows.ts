import { escaped, tint, TONED, type Draw } from './kind.ts';
import type { Flow } from '../board.ts';

/** The lines that say something, without the room around them. */
const said = (lines: string[]) => lines.map((line) => line.trim()).filter(Boolean);
/** At least one of them, so that a thing with no words yet still shows what it is. */
const some = <T>(all: T[], none: T) => (all.length ? all : [none]);

/** `when | what`, one event a line. As with a chart: a first line that is no event is the title, where the rest say when. */
export function timelineRead(text: string) {
  const lines = said(text.split('\n'));
  const title = lines.length > 1 && !/[|｜]/u.test(lines[0]!) && lines.slice(1).some((line) => /[|｜]/u.test(line)) ? lines.shift()! : '';
  const rows = some(lines, '').map((line) => {
    const at = line.search(/[|｜]/u);
    return at < 0 ? ['', line] as const : [line.slice(0, at).trim(), line.slice(at + 1).trim()] as const;
  });
  return { title, rows };
}

/** The names of the four quarters, and what was put in each. */
export function quadrantRead(text: string) {
  const names: string[] = [];
  const quarters: string[][] = [[], [], [], []];
  let last = 3;
  for (const line of text.split('\n')) {
    const put = /^\s*[@＠]([1-4])(?![\da-z])/iu.exec(line);
    const words = line.slice(put?.[0].length ?? 0).trim();
    if (put) last = Number(put[1]) - 1;
    else if (names.length < 4) { names.push(words); continue; }
    if (words) quarters[last]!.push(words);
  }
  return { names, quarters };
}

const titled = (title: string, inside: string) => (title ? `<div class="ink-titled"><h3>${escaped(title)}</h3>${inside}</div>` : inside);

/** Each stage, and whether it is done. */
export const stepsRead = (text: string) => some(said(text.split('\n')), '').map((line) => ({ done: /^\[[x✓]\]/iu.test(line), said: line.replace(/^\[[ x✓]?\]\s*/iu, '') }));

/** What has an order or a place of its own. */
export const FLOWS: Record<Exclude<Flow, 'steps' | 'kanban'>, Draw> = {
  timeline: (_first, _rest, text) => {
    const { title, rows } = timelineRead(text);
    const dated = rows.some(([when]) => when);
    const list = `<ol class="ink-timeline${dated ? ' ink-dated' : ''}">${rows.map(([when, what]) => `<li>${dated ? `<b>${escaped(when)}</b>` : ''}<i><u></u></i><p>${escaped(what)}</p></li>`).join('')}</ol>`;
    return titled(title, list);
  },

  quadrant: (_first, _rest, text) => {
    const { names, quarters } = quadrantRead(text);
    return `<div class="ink-quadrant">${quarters.map((things, at) => `<section>${names[at] ? `<h3>${escaped(names[at])}</h3>` : ''}${things.length ? `<ul>${things.map((thing) => `<li>${escaped(thing)}</li>`).join('')}</ul>` : ''}</section>`).join('')}</div>`;
  },
};

// No positions and no transforms: Safari draws those astray inside a canvas that is zoomed.
export const FLOWS_CSS: string[] = [
  '.inkboard :is(.ink-timeline,.ink-quadrant),.inkboard :is(.ink-timeline,.ink-quadrant) :is(ul,li){min-width:0;margin:0;padding:0;list-style:none;overflow-wrap:anywhere}',
  '.inkboard :is(.ink-timeline,.ink-quadrant) p{color:var(--ink)}',

  '.inkboard .ink-titled{display:flex;flex-direction:column;justify-content:center;gap:var(--space-2)}',
  '.inkboard .ink-timeline{display:grid;grid-template-columns:var(--space-3) minmax(0,1fr);align-content:center;column-gap:var(--space-2)}',
  '.inkboard .ink-timeline.ink-dated{grid-template-columns:fit-content(40%) var(--space-3) minmax(0,1fr)}',
  '.inkboard .ink-timeline li{display:grid;grid-column:1/-1;grid-template-columns:subgrid;min-height:var(--space-5)}',
  '.inkboard .ink-timeline li>:is(b,p){min-width:0;padding-bottom:var(--space-3)}',
  '.inkboard .ink-timeline li:last-child>:is(b,p){padding-bottom:0}',
  '.inkboard .ink-timeline b{color:var(--ink-2);font-weight:inherit;font-variant-numeric:tabular-nums;text-align:end}',
  // The line is what lies above and below each dot, which sits in the middle of the first line of words.
  '.inkboard .ink-timeline i{display:flex;flex-direction:column;align-items:center}',
  ".inkboard .ink-timeline i::before,.inkboard .ink-timeline i::after{content:'';width:2px;background:var(--line-2)}",
  '.inkboard .ink-timeline i::before{height:calc((var(--space-5) - 10px) / 2)}',
  '.inkboard .ink-timeline i::after{flex:1}',
  '.inkboard .ink-timeline li:first-child i::before,.inkboard .ink-timeline li:last-child i::after{visibility:hidden}',
  '.inkboard .ink-timeline u{flex:none;width:10px;height:10px;border:2px solid var(--ink-3);border-radius:50%}',
  `.inkboard ${TONED} .ink-timeline u{border-color:var(--hue);background:var(--hue)}`,

  // Both rows as tall as the fuller one needs, so that it stays a square cut in four.
  '.inkboard .ink-quadrant{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));grid-template-rows:repeat(2,1fr);gap:var(--space-1)}',
  '.inkboard .ink-quadrant section{display:flex;flex-direction:column;gap:var(--space-2);min-width:0;padding:var(--space-2);border:var(--hair) solid var(--line-2);border-radius:var(--radius-m);background:var(--ground)}',
  `.inkboard ${TONED} .ink-quadrant section{border-color:${tint(26)};background:${tint(8)}}`,
  '.inkboard .ink-quadrant h3{padding:0 calc(var(--space-2) + var(--hair))}',
  '.inkboard .ink-quadrant ul{display:flex;flex-wrap:wrap;align-content:flex-start;gap:var(--space-1)}',
  '.inkboard .ink-quadrant li{padding:var(--space-half) var(--space-2);border:var(--hair) solid var(--line-2);border-radius:var(--radius-xs);background:var(--raise);font:var(--font-note)}',
];
/** What agents are told: how large each is and what it makes of its `text`. */
export const FLOWS_ABOUT = [
  'steps (480x80): numbered stages in a row, one per line; "[x] " before one marks it done.',
  'timeline (280x208): one event per line, "when | what", down a vertical line; a line without "|" has no date, and a first one without it is the title where later ones have it.',
  'kanban (240x240): one column of a kanban board. The first line is its name, shown with the count; each other line is a card. Put several side by side for a board.',
  'quadrant (400x320): a 2x2 matrix. The first four lines name the quarters (top left, top right, bottom left, bottom right); then "@1 thing" puts a thing in quarter 1, up to "@4".',
].join('\n');
