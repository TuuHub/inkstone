// What stands around the text of a page of the manual. The website sends the
// same with the page (demo/page.tsx), so nothing here asks the browser: when
// the app takes over, everything is where it was.

import * as React from 'react';

import { Icon, type IconName } from '#ui/icons.tsx';
import { DocSign, isTool, Ring } from './signs.tsx';

export type Entry = [id: string, name: string, icon: IconName];
export interface Group { name: string; docs: Entry[] }
/** A link to a page of the manual. */
export type DocLink = (props: { doc: string } & React.AnchorHTMLAttributes<HTMLAnchorElement>) => React.ReactNode;

export const Shelf = ({ groups, doc, A }: { groups: Group[]; doc: string; A: DocLink }) => groups.map(({ name, docs }) => (
  <section key={name}>
    <h2>{name}</h2>
    <ul>{docs.map(([id, title, icon]) => <li key={id}><A doc={id} className="side-row" aria-current={id === doc ? 'page' : undefined}><DocSign doc={id} icon={icon} /><span className="row-label">{title}</span></A></li>)}</ul>
  </section>
));

/** The mark over a page's title: the tool it is about, or what it is about. The first page has Inkstone's. */
export const DocFace = ({ groups, doc }: { groups: Group[]; doc: string }) => {
  const icon = groups.flatMap(({ docs }) => docs).find(([id]) => id === doc)?.[2];
  return icon && <div className="doc-face" data-tool={isTool(doc) || undefined}>{doc === 'start' ? <Ring size={26} /> : <DocSign doc={doc} icon={icon} size={isTool(doc) ? 24 : 22} />}</div>;
};

/** What comes after the text: on the first page the tools it works with, on each the pages before and after. */
export const DocEnd = ({ groups, doc, label, A }: { groups: Group[]; doc: string; label: string; A: DocLink }) => {
  const all = groups.flatMap(({ docs }) => docs);
  const index = all.findIndex(([id]) => id === doc);
  const near = index < 0 ? [] : ([[all[index - 1], 'left'], [all[index + 1], 'right']] as const);
  const tools = doc === 'start' ? groups.find(({ docs }) => docs.some(([id]) => id === 'astro')) : undefined;
  return (
    <>
      {tools && (
        <nav className="doc-tools" aria-label={tools.name}>
          {tools.docs.map(([id, name, icon]) => <A key={id} doc={id}><DocSign doc={id} icon={icon} size={22} />{name}</A>)}
        </nav>
      )}
      <nav className="doc-near" aria-label={label}>
        {near.map(([other, side]) => other && <A key={side} doc={other[0]} data-side={side}>{side === 'left' && <Icon name="left" />}{other[1]}{side === 'right' && <Icon name="right" />}</A>)}
      </nav>
    </>
  );
};
