// What only says something and is not pressed: a card, how something stands, how
// far it is, who somebody is. Every one of them can be drawn on a server and
// then left as it is. They take the tone of what they stand in, where they have
// none of their own.

import * as React from 'react';

import { Icon, type IconName } from './icons.tsx';

/** How something stands. Where nothing is said it asks for nothing. */
export type Tone = 'gray' | 'blue' | 'green' | 'yellow' | 'orange' | 'red';

/** A card with a line around it. `quiet`: the ground that others lie on, with none. */
export function Tile({ quiet, className = '', ...rest }: { quiet?: boolean } & React.HTMLAttributes<HTMLDivElement>) {
  return <div className={`tile ${quiet ? 'tile-quiet ' : ''}${className}`.trim()} {...rest} />;
}

/** A word or a number about what it stands beside. */
export function Badge({ tone, children }: { tone?: Tone | undefined; children: React.ReactNode }) {
  return <span className="badge" data-tone={tone}>{children}</span>;
}

/** The first letters of the first name and of the last. A name in Han or kana has its first one. */
export const lettersOf = (name: string): string => {
  const words = name.trim().split(/\s+/u).map((word) => [...word][0] ?? '');
  const [first = '', last = ''] = [words[0], words.length > 1 ? words.at(-1) : ''];
  return /^[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff]/u.test(first) ? first : `${first}${last}`.toUpperCase();
};
/** Somebody there is no picture of. The name stands beside it, so it is not read out. */
export const Avatar = ({ name }: { name: string }) => <span className="avatar" aria-hidden="true">{lettersOf(name)}</span>;

/** A box that is ticked or not. `label`: what of. */
export const Check = ({ on, label }: { on: boolean; label: string }) => <span className="check" role="checkbox" aria-checked={on} aria-disabled="true" aria-label={label}>{on && <Icon name="check" />}</span>;

/** A few of them below each other. `divided`: with a line between two. */
export const Items = ({ divided, children }: { divided?: boolean; children: React.ReactNode }) => <ul className="items" data-divided={divided || undefined}>{children}</ul>;
/** `lead`: what stands before the words, such as a face or a box. `note`: smaller, and below them. */
export function Item({ lead, note, children }: { lead?: React.ReactNode; note?: React.ReactNode; children: React.ReactNode }) {
  return <div className="item">{lead}<div><span>{children}</span>{note && <small>{note}</small>}</div></div>;
}

/** How much of the whole there is. `part`: from 0 to 100. `said`: the same as people say it. */
export function Meter({ label, said, part }: { label?: string; said?: string; part: number }) {
  const share = Math.max(0, Math.min(100, part));
  return (
    <div className="meter">
      {(label || said) && <div><span>{label}</span><small>{said}</small></div>}
      <div role="progressbar" aria-label={label || undefined} aria-valuemin={0} aria-valuemax={100} aria-valuenow={share} aria-valuetext={said || undefined}><i style={{ width: `${share}%` }} /></div>
    </div>
  );
}

/** What is done one after the other. The first that is not done is what is being done now, once anything is. */
export function Stages({ of }: { of: readonly { said: string; done: boolean }[] }) {
  const now = of[0]?.done ? of.findIndex(({ done }) => !done) : -1;
  return (
    <ol className="stages">
      {of.map(({ said, done }, at) => <li key={at} data-done={done || undefined} aria-current={at === now ? 'step' : undefined}><div><i>{done ? <Icon name="check" /> : at + 1}</i><span>{said}</span></div></li>)}
    </ol>
  );
}

const SIGNS: Record<Tone, IconName> = { gray: 'bulb', blue: 'bulb', green: 'done', yellow: 'warn', orange: 'warn', red: 'warn' };
/** What everybody who comes by has to know. With `title`, the rest says more of it. */
export function Banner({ tone, title, children }: { tone?: Tone | undefined; title?: React.ReactNode; children?: React.ReactNode }) {
  return <div className="banner" data-tone={tone}><Icon name={SIGNS[tone ?? 'gray']} /><div>{title && <b>{title}</b>}{children && <p>{children}</p>}</div></div>;
}

/** The first row says what is in each column. `widths`: how much of a hundred each has. */
export function Table({ rows, widths }: { rows: readonly (readonly React.ReactNode[])[]; widths?: readonly number[] }) {
  const [head = [], ...body] = rows;
  const columns = Array.from({ length: Math.max(0, ...rows.map((row) => row.length)) }, (_, at) => at);
  return (
    <table className="tabled">
      {widths && <colgroup>{widths.map((wide, at) => <col key={at} style={{ width: `${wide.toFixed(2)}%` }} />)}</colgroup>}
      <thead><tr>{columns.map((at) => <th key={at} scope="col">{head[at]}</th>)}</tr></thead>
      <tbody>{body.map((row, line) => <tr key={line}>{columns.map((at) => <td key={at}>{row[at]}</td>)}</tr>)}</tbody>
    </table>
  );
}

/** What somebody said, and who. */
export const Quote = ({ who, children }: { who?: string; children: React.ReactNode }) => <blockquote className="quoted"><p>{children}</p>{who && <cite>{who}</cite>}</blockquote>;
