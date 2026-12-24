// A line at the bottom that says what just happened.

import * as React from 'react';

import { still } from './hooks.ts';
import { Icon, type IconName } from './icons.tsx';

interface Note { id: number; text: string; bad?: boolean; icon?: IconName; action?: { label: string; run: () => void; /** Out of date once ⌘Z was pressed. */ steps?: boolean }; /** Until whoever said it takes it away. */ stays?: boolean; /** Once it is gone, however it went. */ onGone?: () => void; /** It is on its way out. */ leaving?: boolean }
const NONE: Note[] = [];
let notes = NONE;
let count = 0;
const noteListeners = new Set<() => void>();
const setNotes = (next: Note[]) => {
  notes = next;
  for (const listener of noteListeners) listener();
};

const timers = new Map<number, number>();
const lasting = (note: Note) => (note.stays ? 600_000 : note.bad || note.action ? 8000 : 3000);

/** Off the screen, and only once. */
function hush(id: number): void {
  const note = notes.find((other) => other.id === id);
  if (!note || note.leaving) return;
  window.clearTimeout(timers.get(id));
  timers.delete(id);
  setNotes(notes.map((other) => (other === note ? { ...note, leaving: true } : other)));
  window.setTimeout(() => setNotes(notes.filter((other) => other.id !== id)), still() ? 0 : 140);
  note.onGone?.();
}
const wait = (note: Note, ms: number) => { window.clearTimeout(timers.get(note.id)); timers.set(note.id, window.setTimeout(() => hush(note.id), ms)); };

/** Says it, and hands back how to stop. */
export function say(text: string, more: Omit<Note, 'id' | 'text' | 'leaving'> = {}): () => void {
  const note = { id: ++count, text, ...more };
  setNotes([...notes, note]);
  wait(note, lasting(note));
  notes.filter((other) => !other.leaving).slice(0, -3).forEach((other) => hush(other.id));
  return () => hush(note.id);
}
/** Those that offer to undo what was just gone back on some other way. */
export const hushSteps = (): void => { for (const note of notes) if (note.action?.steps) hush(note.id); };
/** Nobody loses a notice they are reaching for. */
const stay = () => { for (const timer of timers.values()) window.clearTimeout(timer); };
const goOn = () => { for (const note of notes) if (!note.leaving) wait(note, lasting(note) / 2); };

export function Notes() {
  const shown = React.useSyncExternalStore((listener) => { noteListeners.add(listener); return () => noteListeners.delete(listener); }, () => notes, () => NONE);
  return (
    <div className="said" role="status" aria-live="polite" onPointerEnter={stay} onPointerLeave={goOn} onFocus={stay} onBlur={goOn}>
      {shown.map((note) => (
        <div key={note.id} className="note" data-bad={note.bad || undefined} data-leaving={note.leaving || undefined} inert={note.leaving}>
          {(note.icon ?? note.bad) && <Icon name={note.icon ?? 'warn'} />}
          <p>{note.text}</p>
          {note.action && <button type="button" onClick={() => { note.action!.run(); hush(note.id); }}>{note.action.label}</button>}
        </div>
      ))}
    </div>
  );
}
