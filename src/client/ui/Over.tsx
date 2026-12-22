// What opens over the page from anywhere in it: the menu under the right
// button, and the question before something that cannot be taken back.

import * as React from 'react';

import { t } from '../../shared/words.ts';
import { Button, Dialog, Hang, Menu, type MenuItem, type Spot } from './ui.tsx';

interface Opened { spot: Spot; items: MenuItem[]; label: string; back: HTMLElement | null }
interface Question { title: string; text?: string; action: string; back: string; kind: 'danger' | 'main'; answer: (yes: boolean) => void }

let menu: Opened | null = null;
let question: Question | null = null;
const listeners = new Set<() => void>();
const tell = () => { for (const listener of listeners) listener(); };
const subscribe = (listener: () => void) => { listeners.add(listener); return () => listeners.delete(listener); };

/** Opens a menu where the pointer is. With Shift the browser's own one opens. */
export function openMenu(event: { clientX: number; clientY: number; shiftKey?: boolean; preventDefault: () => void }, items: MenuItem[], label = t('Actions')): void {
  if (event.shiftKey || !items.length) return;
  event.preventDefault();
  menu = { spot: { x: event.clientX, y: event.clientY }, items, label, back: document.activeElement as HTMLElement | null };
  tell();
}

export const sure = (title: string, action: string, text?: string, back: string = t('Cancel'), kind: Question['kind'] = 'danger'): Promise<boolean> => new Promise((resolve) => {
  question = { title, text, action, back, kind, answer: (yes) => { question = null; tell(); resolve(yes); } };
  tell();
});

export function Over() {
  const shown = React.useSyncExternalStore(subscribe, () => menu);
  const asked = React.useSyncExternalStore(subscribe, () => question);
  const close = () => {
    const back = menu?.back;
    menu = null;
    tell();
    if (back?.isConnected) back.focus({ preventScroll: true });
  };
  return (
    <>
      {shown && (
        <Hang key={`${shown.spot.x}:${shown.spot.y}`} anchor={shown.spot} label={shown.label} gap={2} onClose={close}>
          <Menu items={shown.items} onDone={close} />
        </Hang>
      )}
      {asked && (
        <Dialog label={asked.title} className="dialog-sure" onClose={() => asked.answer(false)}>
          <h2>{asked.title}</h2>
          {asked.text && <p>{asked.text}</p>}
          <div>
            <Button kind="plain" onClick={() => asked.answer(false)}>{asked.back}</Button>
            <Button kind={asked.kind} autoFocus onClick={() => asked.answer(true)}>{asked.action}</Button>
          </div>
        </Dialog>
      )}
    </>
  );
}
