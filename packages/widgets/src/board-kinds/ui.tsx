// What the interface has a part for (packages/ui), drawn by it: what is on a board
// is the very part that a screen is built of. Drawn as HTML, once for each change:
// nothing of React runs on a board.

import { Fragment, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { Button } from '../../../ui/src/Button.tsx';
import { Avatar, Badge, Banner, Check, Item, Items, Meter, Quote, Stages, Table, Tile } from '../../../ui/src/Said.tsx';
import { Segments } from '../../../ui/src/Segments.tsx';
import { Switch } from '../../../ui/src/Switch.tsx';
import { SIZES } from '../board.ts';
import { progressRead } from './charts.ts';
import { columns, listRead, quoteRead, tableRows } from './content.ts';
import { stepsRead } from './flows.ts';
import { tint, TONED, type Draw } from './kind.ts';

type Said = Parameters<Draw>;

const nothing = () => undefined;
const lined = (lines: string[]): ReactNode => lines.map((line, at) => <Fragment key={at}>{at > 0 && <br />}{line}</Fragment>);

function list(text: string) {
  const { title, boxes, items } = listRead(text);
  return (
    <Tile className={boxes ? 'ink-list ink-ticks' : 'ink-list'}>
      {title && <h3>{title}</h3>}
      <Items divided={!boxes}>{items.map(({ done, said }, at) => <li key={at} data-done={done ? '' : undefined}><Item lead={boxes && <Check on={done} label={said} />}>{said}</Item></li>)}</Items>
    </Tile>
  );
}

function table(text: string, width = SIZES.table[0]) {
  const rows = tableRows(text);
  return <Tile className="ink-table">{rows.length > 0 && <Table rows={rows} widths={columns(rows, width)} />}</Tile>;
}

function progress(text: string) {
  const { title, data } = progressRead(text);
  return <Tile className="ink-progress">{title && <h3>{title}</h3>}{data.length ? data.map(({ label, said, value }, at) => <Meter key={at} label={label} said={said} part={value ?? 0} />) : <Meter part={0} />}</Tile>;
}

function kanban(first: string, rest: string[]) {
  const cards = rest.map((line) => line.trim()).filter(Boolean);
  return (
    <Tile quiet className="ink-kanban">
      <div className="ink-name"><h3>{first.trim()}</h3><Badge>{cards.length}</Badge></div>
      {cards.length > 0 && <ul>{cards.map((said, at) => <li key={at}><Tile>{said}</Tile></li>)}</ul>}
    </Tile>
  );
}

const DRAWN = {
  kanban,
  card: (first, rest) => <Tile className="ink-about"><h3>{first}</h3>{rest.length > 0 && <p>{lined(rest)}</p>}</Tile>,
  list: (_first, _rest, text) => list(text),
  table: (_first, _rest, text, width) => table(text, width),
  progress: (_first, _rest, text) => progress(text),
  steps: (_first, _rest, text) => <Stages of={stepsRead(text)} />,
  button: (first) => <Button kind="main">{first}</Button>,
  tag: (first) => <Badge>{first}</Badge>,
  segments: (first, rest) => <Segments label={first} value="0" onChange={nothing} options={[first, ...rest].map((line, at) => [String(at), line])} />,
  switch: (first) => <Tile className="ink-across"><span>{first}</span><Switch label={first} on onChange={nothing} /></Tile>,
  // The words of a field stand there as words, to be read and found.
  field: (first, rest) => <div className="labelled"><span>{first}</span><span className="field">{rest.join(' ')}</span></div>,
  callout: (first, rest, _text, _width, tone) => (rest.length ? <Banner tone={tone} title={first}>{lined(rest)}</Banner> : <Banner tone={tone}>{first}</Banner>),
  stat: (first, rest) => <Tile className="ink-stat"><p>{first}</p><p>{lined(rest)}</p></Tile>,
  person: (first, rest) => <Tile className="ink-person"><Item lead={<Avatar name={first} />} note={rest.length > 0 && lined(rest)}>{first}</Item></Tile>,
  quote: (_first, _rest, text) => { const { lines, who } = quoteRead(text); return <Quote who={who}>{lined(lines)}</Quote>; },
} satisfies Record<string, (...said: Said) => ReactNode>;

/** A drawing of a button is no button: what can be pressed on a screen is only looked at here. */
const still = (html: string) => html
  .replace(/<button type="button"/gu, '<span').replaceAll('</button>', '</span>')
  .replaceAll(' aria-pressed="true"', ' data-on=""').replaceAll(' aria-pressed="false"', '');

export const UI = Object.fromEntries(Object.entries(DRAWN).map(([kind, drawn]) => [kind, (...said: Said) => still(renderToStaticMarkup((drawn as (...said: Said) => ReactNode)(...said)))])) as Record<keyof typeof DRAWN, Draw>;

/** What lets one be as large as the box it was given, and what a board alone makes of them. */
export const UI_CSS: string[] = [
  '.inkboard .tile{justify-content:center}',
  `.inkboard ${TONED}>.tile{border-color:${tint(32)};background:${tint(8)}}`,
  '.inkboard .ink-about h3{font-size:calc(16px*var(--type));line-height:calc(24px*var(--type))}',
  // Only looked at: it does not light up.
  '.inkboard .ink-part :is(.button,.segments,.switch){pointer-events:none}',
  '.inkboard .ink-part>:is(.badge,.button){display:flex;width:100%;height:auto;text-align:center}',
  '.inkboard .ink-part>.button{min-height:var(--h);padding-block:0}',
  `.inkboard ${TONED}>.button{background:${tint(24)};color:var(--ink)}`,
  '.inkboard .ink-part>.segments{width:100%;align-content:center}',
  '.inkboard .ink-part>.labelled{justify-content:center}',
  '.inkboard .ink-part>.stages{align-content:center}',
  '.inkboard .ink-list{justify-content:flex-start;gap:var(--space-2);padding:var(--space-2)}.inkboard .ink-list:has(>h3){padding-top:var(--space-4)}',
  '.inkboard .ink-list>h3{padding:0 var(--space-2)}',
  '.inkboard .ink-ticks li[data-done]{color:var(--ink-3)}',
  '.inkboard .ink-table{padding:0;overflow:hidden}.inkboard .ink-table>table{flex:1}',
  '.inkboard .ink-stat{gap:0}.inkboard .ink-part .ink-stat>p:first-child{font:var(--font-title);color:var(--ink)}',
  '.inkboard .ink-person{padding:0 var(--space-2)}',
  '.inkboard .ink-progress{gap:var(--space-3)}',
  '.inkboard .ink-across{flex-direction:row;align-items:center;gap:var(--space-3);padding-block:calc(var(--space-3) - var(--hair))}.inkboard .ink-across>span:first-child{flex:1;min-width:0}',
  '.inkboard .ink-part :is(.quoted,.banner) p:first-child{color:var(--ink)}',
  '.inkboard .ink-kanban{justify-content:flex-start;gap:var(--space-2);padding:var(--space-2)}',
  `.inkboard ${TONED}>.ink-kanban{border-color:transparent}`,
  '.inkboard .ink-kanban>.ink-name{display:flex;align-items:center;gap:var(--space-2);padding:var(--space-1) calc(var(--space-3) + var(--hair)) 0}.inkboard .ink-name>h3{min-width:0}',
  '.inkboard .ink-kanban>ul{display:flex;flex-direction:column;gap:var(--space-2)}',
  '.inkboard .ink-kanban li>.tile{padding:var(--space-3);border-radius:var(--radius-m)}',
  // A thing has the size it was given, whoever looks: a finger makes none of them larger.
  '@media (pointer:coarse){.inkboard .ink-part{--grow:1}.inkboard .ink-part :is(.button,.segments,.field){--corner:calc(var(--h) / 4);--sides:calc(var(--h) * 3 / 8)}.inkboard .ink-part .button{--h:var(--size-m)}.inkboard .ink-part :is(.segments,.field){--h:var(--size-l)}.inkboard .ink-part .switch{--thumb:14px}}',
];
