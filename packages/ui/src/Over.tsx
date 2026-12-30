// What opens over the page from anywhere in it: the menu under the right
// button, the question before something that cannot be taken back, and what a
// button does while the pointer rests on it.

import * as React from 'react';

import { Button } from './Button.tsx';
import { Calendar } from './Calendar.tsx';
import { Dialog } from './Dialog.tsx';
import { Hang } from './Hang.tsx';
import { useMedia } from './hooks.ts';
import type { Spot } from './home.ts';
import { Menu, type MenuItem } from './Menu.tsx';
import { SHEET } from './sheet.ts';
import { Switch } from './Switch.tsx';
import { Tips } from './Tip.tsx';
import { words } from './words.ts';

interface Opened { spot: Spot; items: MenuItem[]; label: string; back: HTMLElement | null; /** What the menu is about. */ about: HTMLElement | null }
interface DayQuestion { title: string; from: string; day: string; answer: (day: string | null) => void }
interface Question { title: string; text?: string; action: string; back: string; kind: 'danger' | 'main'; /** Nothing brings it back. */ forGood?: boolean; answer: (yes: boolean) => void }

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

/** Asks before it is done. The focus is on the way back, so that whoever types on without looking, as with a letter that was meant for a text, says no. */
export const sure = (title: string, action: string, text?: string, back: string = words.cancel, kind: Question['kind'] = 'danger'): Promise<boolean> => new Promise((resolve) => {
  question = { title, text, action, back, kind, answer: (yes) => { question = null; tell(); resolve(yes); } };
  tell();
});

/** The same for what nothing brings back: whoever presses through a question without reading it does not get past this one, as there is something to turn on first. */
export const sureForGood = (title: string, action: string, text?: string): Promise<boolean> => new Promise((resolve) => {
  question = { title, text, action, back: words.cancel, kind: 'danger', forGood: true, answer: (yes) => { question = null; tell(); resolve(yes); } };
  tell();
});

/** Asks for a day, `from` the first there is. The one that is pressed is the answer. */
export const pickDay = (title: string, from: string, day = ''): Promise<string | null> => new Promise((resolve) => {
  days = { title, from, day, answer: (picked) => { days = null; tell(); resolve(picked); } };
  tell();
});

function PickDay({ title, from, day, answer }: DayQuestion) {
  const wide = !useMedia(SHEET);
  return (
    <Dialog label={title} className="dialog-day" onClose={() => answer(null)}>
      <header><h2>{title}</h2><Button icon="close" aria-label={words.cancel} onClick={() => answer(null)} /></header>
      <Calendar label={title} value={day} min={from} autoFocus wide={wide} onPick={answer} />
    </Dialog>
  );
}

function Sure({ title, text, action, back, kind, forGood = false, answer }: Question) {
  const [known, setKnown] = React.useState(false);
  const id = React.useId();
  const no = React.useRef<HTMLButtonElement>(null);
  // A dialog begins at the first there is to press, which would be the switch. After it, as what stands around something hears last that it is there.
  React.useLayoutEffect(() => { if (document.activeElement?.id === id) no.current?.focus(); }, [id]);
  return (
    <Dialog label={title} className="dialog-sure" onClose={() => answer(false)}>
      <h2>{title}</h2>
      {text && <p>{text}</p>}
      {forGood && <p className="dialog-known"><label htmlFor={id}>{words.known}</label><Switch id={id} label={words.known} on={known} onChange={setKnown} /></p>}
      <div className="dialog-foot">
        <Button ref={no} kind="plain" autoFocus onClick={() => answer(false)}>{back}</Button>
        <Button kind={kind} disabled={forGood && !known} onClick={() => answer(true)}>{action}</Button>
      </div>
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
      {asked && <Sure {...asked} />}
    </>
  );
}
