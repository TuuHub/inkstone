import { escaped, split, tint, TONED, type Draw } from './kind.ts';
import type { Flow } from '../board.ts';

/** The lines that say something, without the room around them. */
const said = (lines: string[]) => lines.map((line) => line.trim()).filter(Boolean);
/** At least one of them, so that a thing with no words yet still shows what it is. */
const some = <T>(all: T[], none: T) => (all.length ? all : [none]);

const CHECK = '<svg viewBox="0 0 16 16" role="img" aria-label="✓"><path d="m3.5 8.5 3 3 6-7"/></svg>';

/** A number at the start of what follows a colon: `1,200`, `$3.5k`, `40%`, `2万`. */
const COUNT = /^[^\d.+-]{0,3}(-?(?:\d[\d,]*(?:\.\d+)?|\.\d+))(?:([kmb])(?![\p{L}\p{N}])|\s*([万亿]))?/iu;
const TIMES: Record<string, number> = { k: 1e3, m: 1e6, b: 1e9, 万: 1e4, 亿: 1e8 };

/** `label: number`, by the last colon. Without a number all of it is the label. */
function stage(line: string): { label: string; count: string; value: number | null } {
  const [label = '', count = ''] = split(line) ?? [];
  const found = COUNT.exec(count);
  const value = found ? Number(found[1]!.replaceAll(',', '')) * (TIMES[(found[2] ?? found[3] ?? '').toLowerCase()] ?? 1) : NaN;
  return Number.isFinite(value) ? { label, count, value: Math.max(0, value) } : { label: line, count: '', value: null };
}

/** A first line without a number is the title, where later ones have one. */
export function funnelRead(text: string) {
  const stages = said(text.split('\n')).map(stage);
  const title = stages.length > 1 && stages[0]!.value === null && stages.some((one) => one.value !== null) ? stages.shift()!.label : '';
  return { title, stages };
}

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

/** What has an order or a place of its own. */
export const FLOWS: Record<Flow, Draw> = {
  steps: (_first, _rest, text) => `<ol class="ink-steps">${some(said(text.split('\n')), '').map((line, at) => {
    const done = /^\[[x✓]\]/iu.test(line);
    return `<li${done ? ' class="ink-done"' : ''}><span><i>${done ? CHECK : at + 1}</i></span><p>${escaped(line.replace(/^\[[ x✓]?\]\s*/iu, ''))}</p></li>`;
  }).join('')}</ol>`,

  timeline: (_first, _rest, text) => {
    const { title, rows } = timelineRead(text);
    const dated = rows.some(([when]) => when);
    const list = `<ol class="ink-timeline${dated ? ' ink-dated' : ''}">${rows.map(([when, what]) => `<li>${dated ? `<b>${escaped(when)}</b>` : ''}<i><u></u></i><p>${escaped(what)}</p></li>`).join('')}</ol>`;
    return titled(title, list);
  },

  kanban: (first, rest) => {
    const cards = said(rest);
    return `<div class="ink-kanban"><h3><span>${escaped(first.trim())}</span><small>${cards.length}</small></h3>${cards.length ? `<ul>${cards.map((card) => `<li>${escaped(card)}</li>`).join('')}</ul>` : ''}</div>`;
  },

  quadrant: (_first, _rest, text) => {
    const { names, quarters } = quadrantRead(text);
    return `<div class="ink-quadrant">${quarters.map((things, at) => `<section>${names[at] ? `<h3>${escaped(names[at])}</h3>` : ''}${things.length ? `<ul>${things.map((thing) => `<li>${escaped(thing)}</li>`).join('')}</ul>` : ''}</section>`).join('')}</div>`;
  },

  funnel: (_first, _rest, text) => {
    const read = funnelRead(text);
    const stages = some(read.stages, stage(''));
    const counted = stages.some((one) => one.value !== null);
    const most = stages.reduce((all, one) => Math.max(all, one.value ?? 0), 0);
    return titled(read.title, `<ol class="ink-funnel">${stages.map(({ label, count, value }, at) => {
      // With no number anywhere it still narrows, evenly.
      const share = counted ? (value ?? 0) / (most || 1) : 1 - (at * 0.6) / Math.max(1, stages.length - 1);
      return `<li><p>${escaped(label)}</p><i style="width:${(share * 100).toFixed(1)}%"></i><b>${escaped(count)}</b></li>`;
    }).join('')}</ol>`);
  },
};

// No positions and no transforms: Safari draws those astray inside a canvas that is zoomed.
export const FLOWS_CSS: string[] = [
  '.inkboard :is(.ink-steps,.ink-timeline,.ink-funnel,.ink-kanban,.ink-quadrant),.inkboard :is(.ink-steps,.ink-timeline,.ink-funnel,.ink-kanban,.ink-quadrant) :is(ul,li){min-width:0;margin:0;padding:0;list-style:none;overflow-wrap:anywhere}',
  '.inkboard :is(.ink-steps,.ink-timeline,.ink-funnel,.ink-kanban,.ink-quadrant) p{color:var(--ink)}',

  // Twelve stand in one row at its own width; narrower than that, they go on in the next.
  '.inkboard .ink-steps{display:grid;grid-template-columns:repeat(auto-fit,minmax(40px,1fr));align-content:center;row-gap:var(--space-2)}',
  '.inkboard .ink-steps li{display:flex;flex-direction:column;gap:var(--space-1)}',
  '.inkboard .ink-steps li>span{display:flex;align-items:center}',
  ".inkboard .ink-steps li>span::before,.inkboard .ink-steps li>span::after{content:'';flex:1;height:2px;background:var(--line-2)}",
  '.inkboard .ink-steps li:first-child>span::before,.inkboard .ink-steps li:last-child>span::after{visibility:hidden}',
  '.inkboard .ink-steps i{flex:none;display:grid;place-items:center;width:24px;height:24px;margin:0 var(--space-half);border:1px solid var(--line-2);border-radius:50%;background:var(--raise);font:var(--font-note);font-style:normal;font-variant-numeric:tabular-nums}',
  '.inkboard .ink-steps svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:2;stroke-linecap:round;stroke-linejoin:round}',
  '.inkboard .ink-steps p{padding:0 var(--space-half);font:var(--font-note);text-align:center}',
  '.inkboard .ink-steps .ink-done i{border-color:var(--accent);background:var(--accent);color:var(--on-accent)}',
  '.inkboard .ink-steps .ink-done>span::after,.inkboard .ink-steps .ink-done+li>span::before{background:var(--ink-3)}',
  `.inkboard ${TONED} .ink-steps i{border-color:var(--hue);background:${tint(12)}}`,
  `.inkboard ${TONED} .ink-steps .ink-done i{background:var(--hue);color:var(--page)}`,
  `.inkboard ${TONED} .ink-steps .ink-done>span::after,.inkboard ${TONED} .ink-steps .ink-done+li>span::before{background:var(--hue)}`,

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

  '.inkboard .ink-kanban{display:flex;flex-direction:column;gap:var(--space-2);padding:var(--space-2);border:var(--hair) solid var(--line-2);border-radius:var(--radius-m);background:var(--ground)}',
  `.inkboard ${TONED}>.ink-kanban{border-color:${tint(45)};background:color-mix(in oklab,var(--hue) 12%,var(--ground))}`,
  '.inkboard .ink-kanban h3{display:flex;align-items:baseline;gap:var(--space-2);padding:0 var(--space-1)}',
  '.inkboard .ink-kanban h3>span{min-width:0}',
  '.inkboard .ink-kanban h3>span:empty{display:none}',
  '.inkboard .ink-kanban small{flex:none;color:var(--ink-2);font:var(--font-note);font-variant-numeric:tabular-nums}',
  '.inkboard .ink-kanban ul{display:flex;flex-direction:column;gap:var(--space-1)}',
  '.inkboard .ink-kanban li{padding:var(--space-2) var(--space-3);border:var(--hair) solid var(--line-2);border-radius:var(--radius-s);background:var(--raise)}',

  // Both rows as tall as the fuller one needs, so that it stays a square cut in four.
  '.inkboard .ink-quadrant{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));grid-template-rows:repeat(2,1fr);gap:var(--space-1)}',
  '.inkboard .ink-quadrant section{display:flex;flex-direction:column;gap:var(--space-2);min-width:0;padding:var(--space-2);border:var(--hair) solid var(--line-2);border-radius:var(--radius-m);background:var(--ground)}',
  `.inkboard ${TONED} .ink-quadrant section{border-color:${tint(45)};background:color-mix(in oklab,var(--hue) 12%,var(--ground))}`,
  '.inkboard .ink-quadrant h3{padding:0 var(--space-1)}',
  '.inkboard .ink-quadrant ul{display:flex;flex-wrap:wrap;align-content:flex-start;gap:var(--space-1)}',
  '.inkboard .ink-quadrant li{padding:var(--space-half) var(--space-2);border:var(--hair) solid var(--line-2);border-radius:var(--radius-xs);background:var(--raise);font:var(--font-note)}',

  // Names, bars and numbers each have a column: nothing is written across a bar, however narrow it is.
  '.inkboard .ink-funnel{display:grid;grid-template-columns:fit-content(40%) minmax(0,1fr) fit-content(45%);grid-auto-rows:1fr;column-gap:var(--space-2);row-gap:var(--space-half);padding:var(--space-3);border:var(--hair) solid var(--line-2);border-radius:var(--radius-m);background:var(--raise)}',
  '.inkboard .ink-funnel li{display:grid;grid-column:1/-1;grid-template-columns:subgrid;min-height:var(--size-l)}',
  '.inkboard .ink-funnel li>:is(p,b){align-self:center;min-width:0}',
  '.inkboard .ink-funnel p{text-align:end}',
  '.inkboard .ink-funnel i{justify-self:center;min-width:var(--space-half);border-radius:var(--radius-xs);background:var(--accent)}',
  `.inkboard ${TONED} .ink-funnel i{background:var(--hue)}`,
  '.inkboard .ink-funnel b{font-weight:var(--weight-strong);font-variant-numeric:tabular-nums}',
];
/** What agents are told: how large each is and what it makes of its `text`. */
export const FLOWS_ABOUT = [
  'steps (480x80): numbered stages in a row, one per line; "[x] " before one marks it done.',
  'timeline (280x208): one event per line, "when | what", down a vertical line; a line without "|" has no date, and a first one without it is the title where later ones have it.',
  'kanban (240x240): one column of a kanban board. The first line is its name, shown with the count; each other line is a card. Put several side by side for a board.',
  'quadrant (400x320): a 2x2 matrix. The first four lines name the quarters (top left, top right, bottom left, bottom right); then "@1 thing" puts a thing in quarter 1, up to "@4".',
  'funnel (280x200): one stage per line, "label: number", largest first; each bar is as wide as its number, with the label on its left and the number on its right. A first line without a number is the title where later ones have one.',
].join('\n');
