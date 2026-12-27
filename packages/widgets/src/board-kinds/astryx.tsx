// The components that Astryx has (@astryxdesign/core), drawn by it: what is on a
// board is the very component that a screen is built of, in the letters and the
// colours of the interface. Drawn as HTML, once for each change: nothing of React
// runs on a board.

import { Avatar } from '@astryxdesign/core/Avatar';
import { Badge } from '@astryxdesign/core/Badge';
import { Banner, type BannerStatus } from '@astryxdesign/core/Banner';
import { Blockquote } from '@astryxdesign/core/Blockquote';
import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Heading } from '@astryxdesign/core/Heading';
import { CheckboxIndicator } from '@astryxdesign/core/Indicator';
import { Item } from '@astryxdesign/core/Item';
import { List, ListItem } from '@astryxdesign/core/List';
import { ProgressBar } from '@astryxdesign/core/ProgressBar';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Step, Stepper } from '@astryxdesign/core/Stepper';
import { Switch } from '@astryxdesign/core/Switch';
import { Table, TableBody, TableCell, TableHeader, TableHeaderCell, TableRow } from '@astryxdesign/core/Table';
import { Text } from '@astryxdesign/core/Text';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Fragment, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { SIZES, type Tone } from '../board.ts';
import { read, step } from './charts.ts';
import { checklistRead, columns, quoteRead, tableRows } from './content.ts';
import { stepsRead } from './flows.ts';
import { tint, TONED, type Draw } from './kind.ts';

type Said = Parameters<Draw>;

const nothing = () => undefined;
const lined = (lines: string[]): ReactNode => lines.map((line, at) => <Fragment key={at}>{at > 0 && <br />}{line}</Fragment>);
/** Its title, in the tag that everything on a board has its title in. */
const Title = ({ children }: { children: string }) => <Heading level={3}>{children}</Heading>;
const Words = ({ lines }: { lines: string[] }) => <Text as="p" color="secondary">{lined(lines)}</Text>;

const STATUS: Record<Tone, BannerStatus> = { gray: 'info', blue: 'info', green: 'success', yellow: 'warning', orange: 'warning', red: 'error' };

function card(first: string, rest: string[]) {
  return <Card className="ink-card ink-about"><Title>{first}</Title>{rest.length > 0 && <Words lines={rest} />}</Card>;
}

function list(first: string, rest: string[]) {
  return <Card className="ink-card ink-list"><List hasDividers header={first ? <Title>{first}</Title> : undefined}>{rest.map((line, at) => <ListItem key={at} label={line} />)}</List></Card>;
}

function checklist(text: string) {
  const { title, items } = checklistRead(text);
  return (
    <Card className="ink-card ink-checklist">
      <List header={title ? <Title>{title}</Title> : undefined}>
        {items.map(({ done, said }, at) => <ListItem key={at} align="first-line" data-done={done ? '' : undefined} startContent={<CheckboxIndicator size="sm" state={done ? 'checked' : 'unchecked'} />} label={said} />)}
      </List>
    </Card>
  );
}

function table(text: string, width = SIZES.table[0]) {
  const rows = tableRows(text);
  if (!rows.length) return <Card padding={0} className="ink-card ink-table" />;
  const [head, ...body] = rows as [string[], ...string[][]];
  const wide = columns(rows, width);
  return (
    <Card padding={0} className="ink-card ink-table">
      <Table textOverflow="wrap">
        <colgroup>{wide.map((one, at) => <col key={at} style={{ width: `${one.toFixed(2)}%` }} />)}</colgroup>
        <TableHeader><TableRow>{wide.map((_, at) => <TableHeaderCell key={at}>{head[at] ?? ''}</TableHeaderCell>)}</TableRow></TableHeader>
        <TableBody>{body.map((row, line) => <TableRow key={line}>{wide.map((_, at) => <TableCell key={at}>{row[at] ?? ''}</TableCell>)}</TableRow>)}</TableBody>
      </Table>
    </Card>
  );
}

function progress(text: string) {
  const { title, data } = read(text, step);
  return (
    <Card className="ink-card ink-progress">
      {title && <Title>{title}</Title>}
      {data.length ? data.map(({ label, said, value }, at) => <ProgressBar key={at} label={label} value={Math.max(0, Math.min(100, value ?? 0))} hasValueLabel formatValueLabel={() => said} />) : <ProgressBar label="" isLabelHidden value={0} />}
    </Card>
  );
}

function steps(text: string) {
  const all = stepsRead(text);
  // Those done at the beginning are behind; one that is done further on says so by itself.
  const behind = all.findIndex(({ done }) => !done);
  const active = behind < 0 ? all.length : behind;
  return <Stepper className="ink-steps" activeStep={active || -1}>{all.map(({ done, said }, at) => <Step key={at} step={at} label={said} {...(done && at > active ? { status: 'success' } : {})} />)}</Stepper>;
}

function kanban(first: string, rest: string[]) {
  const cards = rest.map((line) => line.trim()).filter(Boolean);
  return (
    <Card className="ink-card ink-kanban" variant="muted">
      <div className="ink-name"><Title>{first.trim()}</Title><Badge label={cards.length} /></div>
      {cards.length > 0 && <ul>{cards.map((said, at) => <li key={at}><Card padding={3}><Text>{said}</Text></Card></li>)}</ul>}
    </Card>
  );
}

const DRAWN = {
  card, list, kanban,
  checklist: (_first, _rest, text) => checklist(text),
  table: (_first, _rest, text, width) => table(text, width),
  progress: (_first, _rest, text) => progress(text),
  steps: (_first, _rest, text) => steps(text),
  button: (first) => <Button variant="primary" label={first} />,
  tag: (first, _rest, _text, _width, tone) => <Badge variant={!tone || tone === 'gray' ? 'neutral' : tone} label={first} />,
  segments: (first, rest) => <SegmentedControl layout="fill" label={first} value="0" onChange={nothing}>{[first, ...rest].map((line, at) => <SegmentedControlItem key={at} value={String(at)} label={line} />)}</SegmentedControl>,
  switch: (first) => <Card className="ink-card ink-across"><Switch label={first} value onChange={nothing} labelPosition="start" labelSpacing="spread" /></Card>,
  field: (first, rest) => <TextInput label={first} value={rest.join(' ')} onChange={nothing} />,
  callout: (first, rest, _text, _width, tone) => <Banner container="card" status={STATUS[tone ?? 'gray']} title={rest.length ? first : <span className="ink-plain">{first}</span>} description={rest.length ? lined(rest) : undefined} />,
  stat: (first, rest) => <Card className="ink-card ink-stat"><Text as="p" type="display-3">{first}</Text><Words lines={rest} /></Card>,
  person: (first, rest) => <Card className="ink-card ink-person"><Item startContent={<Avatar name={first} tooltip={false} />} label={first} description={rest.length ? lined(rest) : undefined} /></Card>,
  quote: (_first, _rest, text) => { const { lines, who } = quoteRead(text); return <Blockquote {...(who ? { cite: who } : {})}>{lined(lines)}</Blockquote>; },
} satisfies Record<string, (...said: Said) => ReactNode>;

/**
 * A drawing of a button is no button, and one of a field no field: what can be pressed or written in on a screen
 * is only looked at here. The words of a field stand there as words, to be read and found.
 */
const still = (html: string) => html
  .replace(/ tabindex="-?\d+"/gu, '')
  .replace(/<input(?=[^>]*\stype="text")[^>]*?( class="[^"]*")[^>]*? value="([^"]*)"\/>/gu, '<span$1>$2</span>')
  .replace(/<button type="button"/gu, '<span').replaceAll('</button>', '</span>')
  .replace(/<template[^>]*><\/template>/gu, '')
  // What is pressed of a switch lies over it, and is not seen.
  .replace(/<input[^>]*>/gu, '');

export const ASTRYX = Object.fromEntries(Object.entries(DRAWN).map(([kind, drawn]) => [kind, (...said: Said) => still(renderToStaticMarkup((drawn as (...said: Said) => ReactNode)(...said)))])) as Record<keyof typeof DRAWN, Draw>;

/** The styles that come with it (astryx.css), for what is inside of `among` alone, and as strong as those of the page around it. */
export const astryxCss = (sheet: string, among: string): string => sheet
  .replace(/@layer reset[^;{]*;/u, '').replace('@layer astryx-base', '@media all')
  .replace(/:root,/gu, `:is(${among}),`)
  // Its rules stand in their order already. Made stronger besides, they would go over what is said of one thing.
  .replaceAll(':not(#\\#)', '')
  // A thing has the size it was given, whoever looks.
  .replace(/\((?:any-)?pointer: coarse\)/gu, '(width < 0px)');

const HUES = ['blue', 'green', 'yellow', 'orange', 'red'] as const;
// Light paper makes the yellow of the interface brown.
const mixed = (hue: string, share: number, into: string) => `color-mix(in oklab,${hue === 'yellow' && into === 'raise' ? 'light-dark(#f5b800,var(--yellow))' : `var(--${hue})`} ${share}%,var(--${into}))`;
const letters = (size: number) => `calc(${size}px*var(--type))`;
/** Its names for what there is, and what the interface has for each. */
const TOKENS: Record<string, string> = {
  'font-family-body': 'var(--sans)', 'font-family-heading': 'var(--sans)', 'font-family-code': 'var(--code)',
  'font-size-sm': letters(12), 'font-size-base': letters(14), 'font-size-lg': letters(17), 'font-size-xl': letters(20), 'font-size-2xl': letters(24), 'font-size-3xl': letters(29),
  'text-heading-3-size': letters(14), 'text-heading-3-leading': '1.4286',
  'font-weight-normal': '450', 'font-weight-medium': '550', 'font-weight-semibold': '650', 'font-weight-bold': '650',
  'color-accent': 'var(--accent)', 'color-on-accent': 'var(--on-accent)', 'color-accent-muted': 'var(--press)', 'color-neutral': 'var(--press)', 'color-track': 'var(--press)', 'color-skeleton': 'var(--press)',
  'color-background-surface': 'var(--raise)', 'color-background-card': 'var(--raise)', 'color-background-popover': 'var(--raise)', 'color-background-body': 'var(--page)', 'color-background-muted': 'var(--ground)',
  'color-overlay-hover': 'var(--hover)', 'color-overlay-pressed': 'var(--press)',
  'color-text-primary': 'var(--ink)', 'color-text-secondary': 'var(--ink-2)', 'color-text-disabled': 'var(--ink-3)', 'color-text-accent': 'var(--accent)',
  'color-icon-primary': 'var(--ink)', 'color-icon-secondary': 'var(--ink-2)', 'color-icon-disabled': 'var(--ink-3)', 'color-icon-accent': 'var(--accent)',
  'color-border': 'var(--line-2)', 'color-border-emphasized': 'var(--line-2)', 'color-border-control': 'var(--line-2)',
  'color-background-gray': 'var(--press)', 'color-text-gray': 'var(--ink)', 'color-icon-gray': 'var(--ink-2)', 'color-border-gray': 'var(--ink-3)',
  ...Object.fromEntries(HUES.flatMap((hue) => [[`color-background-${hue}`, mixed(hue, 14, 'raise')], [`color-text-${hue}`, mixed(hue, 45, 'ink')], [`color-icon-${hue}`, `var(--${hue})`], [`color-border-${hue}`, `var(--${hue})`]])),
  ...Object.fromEntries(([['info', 'blue'], ['success', 'green'], ['warning', 'yellow'], ['error', 'red']] as const).flatMap(([status, hue]) => [[`color-${status}`, `var(--${hue})`], [`color-${status}-muted`, `var(--color-background-${hue})`]])),
};

/** What sets its names (after its own styles), and what lets one be as large as the box it was given. */
export const ASTRYX_CSS: string[] = [
  `:is(.inkboard,.hand){${Object.entries(TOKENS).map(([name, value]) => `--${name}:${value}`).join(';')}}`,
  '.inkboard .ink-part label{pointer-events:none}',
  // A thing without a colour is no blue one, and orange is no yellow.
  '.inkboard :is(.tone-none,.tone-gray)>.astryx-banner-frame{--color-info-muted:var(--press);--color-text-info:var(--ink);--color-on-info-muted:var(--ink);--color-icon-info:var(--ink-2)}',
  '.inkboard .tone-orange>.astryx-banner-frame{--color-warning-muted:var(--color-background-orange);--color-on-warning-muted:var(--color-text-orange);--color-icon-warning:var(--orange)}',
  '.inkboard .astryx-banner-frame{display:flex;flex-direction:column}.inkboard .astryx-banner{flex:1;flex-wrap:wrap;align-content:center}.inkboard .astryx-banner-message{flex:1 1 0;min-width:0}',
  '.inkboard .ink-about h3{font-size:calc(16px*var(--type));line-height:calc(24px*var(--type))}',
  '.inkboard .ink-part>.astryx-stepper-frame{display:flex;flex-direction:column;justify-content:center}',
  '.inkboard .ink-plain{font-weight:var(--font-weight-normal)}',
  '.inkboard .ink-part>:is(.astryx-badge,.astryx-button){display:flex;align-items:center;justify-content:center;width:100%;height:auto;padding-block:0}',
  '.inkboard .ink-part>.astryx-button{min-height:var(--size-m)}',
  `.inkboard ${TONED}>.astryx-button{background:${tint(24)};color:var(--ink)}`,
  // No words are cut short: a thing grows for them.
  '.inkboard .ink-part :is(.astryx-item>span:last-child>span,.astryx-badge>span,.astryx-step-label){display:block;overflow:visible;white-space:normal;overflow-wrap:anywhere}',
  '.inkboard .ink-part>.astryx-badge{border-radius:var(--radius-m);text-align:center}',
  // Where the stages are narrow, each says its name below its number.
  '.inkboard .astryx-stepper{flex-wrap:wrap;gap:var(--space-1)}.inkboard .astryx-step{flex:1 1 40px;min-width:40px;container-type:inline-size}.inkboard .astryx-step-indicator{line-height:1}',
  '@container (width < 96px){.inkboard .astryx-step>div:last-child{padding-inline:var(--space-half)}.inkboard .astryx-step>div:last-child>div{flex-direction:column;align-items:center;gap:var(--space-1);text-align:center}}',
  '.inkboard .ink-part>.astryx-segmented-control{width:100%}',
  '.inkboard .ink-part>.astryx-field{display:flex;flex-direction:column;justify-content:center}.inkboard .ink-part .astryx-text-input{height:auto;min-height:var(--size-l)}.inkboard .astryx-text-input>span{height:auto;padding-block:1px;white-space:normal;overflow-wrap:anywhere}',
  '.inkboard .ink-list,.inkboard .ink-checklist{justify-content:flex-start;padding:var(--space-2)}.inkboard :is(.ink-list,.ink-checklist):has(h3){padding-top:var(--space-4)}.inkboard .ink-across{padding-block:calc(var(--space-3) - var(--hair))}',
  '.inkboard .ink-list h3,.inkboard .ink-checklist h3{padding:0 var(--space-2)}',
  '.inkboard .ink-checklist li[data-done]{--color-text-primary:var(--ink-3)}',
  '.inkboard .ink-table{display:grid;justify-content:stretch;padding:0;overflow:hidden}',
  '.inkboard .ink-table :is(.astryx-table-scroll-wrapper,.astryx-table-scroll-wrapper>div,table){height:100%}',
  '.inkboard .ink-table table{width:100%;min-width:0;table-layout:fixed}',
  '.inkboard .ink-table :is(th,td){min-width:0;padding-inline:var(--space-3);overflow-wrap:anywhere;white-space:normal}',
  '.inkboard .ink-stat{gap:0}.inkboard .ink-part .ink-stat>p:first-child{color:var(--ink)}',
  '.inkboard .ink-person{padding:0 var(--space-2)}',
  '.inkboard .ink-progress{gap:var(--space-3)}.inkboard .astryx-progress-bar-track{background:var(--press)}',
  // Where they are, and not moved there: what is moved is drawn askew on a canvas that is zoomed.
  '.inkboard .astryx-progress-bar-fill{width:var(--_progress-bar-fill);transform:none;transition:none;will-change:auto}',
  '.inkboard .ink-part .astryx-switch{justify-content:flex-end}.inkboard .ink-part .astryx-switch-thumb{margin-inline-end:-2px;transform:none}',
  '.inkboard .ink-kanban{justify-content:flex-start;gap:var(--space-2);padding:var(--space-2);border-color:transparent;background:var(--ground)}',
  `.inkboard ${TONED}>.ink-kanban{background:${tint(8)}}`,
  '.inkboard .ink-kanban>.ink-name{display:flex;align-items:center;gap:var(--space-2);padding:var(--space-1) calc(var(--space-3) + var(--hair)) 0}',
  '.inkboard .ink-kanban>ul{display:flex;flex-direction:column;gap:var(--space-2);list-style:none}',
  '.inkboard .ink-kanban li{overflow-wrap:anywhere}',
];
