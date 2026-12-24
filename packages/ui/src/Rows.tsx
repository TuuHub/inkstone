// Rows with a name on the left and what can be set on the right, in cards.

import * as React from 'react';

import { Button } from './Button.tsx';
import { Pop } from './Hang.tsx';
import { Icon, type IconName } from './icons.tsx';
import { Menu, type MenuItem } from './Menu.tsx';
import { Switch } from './Switch.tsx';

/** A card of rows under its name, and only the name while there are none. `tail`: what can be done with all of them. `about`: a sign beside the name that explains it. `bare`: what is in it has an edge of its own. */
export const Group = ({ name, about, tail, bare, children }: { name?: string; about?: React.ReactNode; tail?: React.ReactNode; bare?: boolean; children?: React.ReactNode }) => (
  <section className="set" data-name={name}>
    {(name || tail) && <div className="set-over"><h2>{name}{about}</h2>{tail}</div>}
    {bare ? children : <div className="set-box">{children}</div>}
  </section>
);
/** `of`: the switch its name turns. */
export const SetRow = ({ name, icon, of, children }: { name: string; icon?: IconName; of?: string; children?: React.ReactNode }) => (
  <div className="set-row" data-name={name}>{icon && <Icon name={icon} />}<span>{of ? <label htmlFor={of}>{name}</label> : name}</span>{children && <div>{children}</div>}</div>
);
/** A row that is on or off. Its name turns it too. */
export function SwitchRow({ name, icon, on, onChange }: { name: string; icon?: IconName; on: boolean; onChange: (on: boolean) => void }) {
  const id = React.useId();
  return <SetRow name={name} icon={icon} of={id}><Switch id={id} label={name} on={on} onChange={onChange} /></SetRow>;
}

/** One of several, behind a button that says which. */
export function Choose<Id extends string>({ label, value, options, onChange, more = [] }: {
  label: string;
  value: Id;
  options: readonly (readonly [Id, string, React.ReactElement?])[];
  onChange: (id: Id) => void;
  /** What can be done instead of choosing. */
  more?: MenuItem[];
}) {
  return (
    <Pop label={label} placement="bottom-end" button={(props) => <Button kind="plain" {...props}><span className="choose">{options.find(([id]) => id === value)?.[1] ?? value}</span><Icon name="down" small /></Button>}>
      {(close) => <Menu onDone={close} items={[...options.map(([id, name, icon]) => ({ id: `is-${id}`, label: name, icon, checked: id === value, run: () => onChange(id) })), ...more]} />}
    </Pop>
  );
}
