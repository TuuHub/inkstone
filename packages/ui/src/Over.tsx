// What opens over the page from anywhere in it: the menu under the right
// button, the question before something that cannot be taken back, and what a
// button does while the pointer rests on it.

import * as React from 'react';

import { Button } from './Button.tsx';
import { Dialog } from './Dialog.tsx';
import { Hang } from './Hang.tsx';
import type { Spot } from './home.ts';
import { Menu, type MenuItem } from './Menu.tsx';
import { Tips } from './Tip.tsx';
import { words } from './words.ts';

interface Opened { spot: Spot; items: MenuItem[]; label: string; back: HTMLElement | null; /** What the menu is about. */ about: HTMLElement | null }
interface DayQuestion { title: string; action: string; from: string; day: string; answer: (day: string | null) => void }
interface Question { title: string; text?: string; action: string; back: string; kind: 'danger' | 'main'; answer: (yes: boolean) => void }

let menu: Opened | null = null;
let question: Question | null = null;
let days: DayQuestion | null = null;
const listeners = new Set<() => void>();
/** What is open where the page is drawn on a server. */
const nothing = () => null;
const tell = () => { for (const listener of listeners) listener(); };
const subscribe = (listener: () => void) => { listeners.add(listener); return () => listeners.delete(listener); };

/** Opens a menu where the pointer is. With Shift the browser's own one opens. What was pressed is marked with `data-opened` as long as it is open, so that it is seen what the menu is about. */
export function openMenu(event: { clientX: number; clientY: number; shiftKey?: boolean; currentTarget?: EventTarget | null; preventDefault: () => void }, items: MenuItem[], label = words.actions): void {
  if (event.shiftKey || !items.length) return;
  event.preventDefault();
  menu?.about?.removeAttribute('data-opened');
  // Never in a text, which would take the mark for something written.
  const about = event.currentTarget instanceof HTMLElement && !event.currentTarget.isContentEditable ? event.currentTarget : null;
  about?.setAttribute('data-opened', '');
  menu = { spot: { x: event.clientX, y: event.clientY }, items, label, back: document.activeElement as HTMLElement | null, about };
  tell();
}

export const sure = (title: string, action: string, text?: string, back: string = words.cancel, kind: Question['kind'] = 'danger'): Promise<boolean> => new Promise((resolve) => {
  question = { title, text, action, back, kind, answer: (yes) => { question = null; tell(); resolve(yes); } };
  tell();
});

/** Asks for a day, `from` the first there is. */
export const pickDay = (title: string, action: string, from: string, day = from): Promise<string | null> => new Promise((resolve) => {
  days = { title, action, from, day, answer: (picked) => { days = null; tell(); resolve(picked); } };
  tell();
});

function PickDay({ title, action, from, day, answer }: DayQuestion) {
  const [picked, setPicked] = React.useState(day);
  return (
    <Dialog label={title} className="dialog-sure" onClose={() => answer(null)}>
      <form onSubmit={(event) => { event.preventDefault(); if (picked >= from) answer(picked); }}>
        <h2>{title}</h2>
        <input type="date" autoFocus aria-label={title} min={from} value={picked} onChange={(event) => setPicked(event.target.value)} />
        <div className="dialog-foot">
          <Button kind="plain" onClick={() => answer(null)}>{words.cancel}</Button>
          <Button kind="main" type="submit" disabled={picked < from}>{action}</Button>
        </div>
      </form>
    </Dialog>
  );
}

export function Over() {
  const shown = React.useSyncExternalStore(subscribe, () => menu, nothing);
  const asked = React.useSyncExternalStore(subscribe, () => question, nothing);
  const asksDay = React.useSyncExternalStore(subscribe, () => days, nothing);
  const close = () => {
    const back = menu?.back;
    menu?.about?.removeAttribute('data-opened');
    menu = null;
    tell();
    if (back?.isConnected) back.focus({ preventScroll: true });
  };
  return (
    <>
      <Tips />
      {shown && (
        <Hang key={`${shown.spot.x}:${shown.spot.y}`} anchor={shown.spot} label={shown.label} gap={2} onClose={close}>
          <Menu items={shown.items} onDone={close} />
        </Hang>
      )}
      {asksDay && <PickDay {...asksDay} />}
      {asked && (
        <Dialog label={asked.title} className="dialog-sure" onClose={() => asked.answer(false)}>
          <h2>{asked.title}</h2>
          {asked.text && <p>{asked.text}</p>}
          <div className="dialog-foot">
            <Button kind="plain" onClick={() => asked.answer(false)}>{asked.back}</Button>
            <Button kind={asked.kind} autoFocus onClick={() => asked.answer(true)}>{asked.action}</Button>
          </div>
        </Dialog>
      )}
    </>
  );
}
