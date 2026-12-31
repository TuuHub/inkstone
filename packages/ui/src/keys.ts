// Keys: how they are written on this machine, and whether one was pressed.

import type * as React from 'react';

/** Keys as they stand on the keyboard: `⌘K` on a Mac, `Ctrl K` elsewhere. */
export const keysOn = (mac: boolean, text: string): string => (mac ? text : text.replaceAll('⌘', 'Ctrl ').replaceAll('⇧', 'Shift ').replaceAll('⌥', 'Alt '));

export const isMac = /Mac|iPhone|iPad/u.test(globalThis.navigator?.platform ?? '');
export const keys = (text: string) => keysOn(isMac, text);
/** Whether it is a shortcut and not signs to be typed. */
export const isKeys = (text: string) => /[⌘⌥⇧]/u.test(text);
/** The input method is still using this key. */
export const composing = (event: React.KeyboardEvent) => event.nativeEvent.isComposing || event.keyCode === 229;

export type Press = Pick<KeyboardEvent, 'key' | 'code' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey'>;
const NAMED: Record<string, string> = { '↑': 'ArrowUp', '↓': 'ArrowDown', '↵': 'Enter', '⌫': 'Backspace', Esc: 'Escape' };
/** With Shift or Alt these print something else, so it goes by where they are. */
const PLACED: Record<string, string> = {
  ',': 'Comma', '.': 'Period', '\\': 'Backslash', '/': 'Slash', ';': 'Semicolon', "'": 'Quote', '[': 'BracketLeft', ']': 'BracketRight', '-': 'Minus', '=': 'Equal', '`': 'Backquote',
  ...Object.fromEntries(Array.from('0123456789', (digit) => [digit, `Digit${digit}`])),
};

/** Whether one step of a shortcut was pressed. */
export function pressed(step: string, event: Press): boolean {
  const signs = /^[⌘⌥⇧]*/u.exec(step)![0];
  const key = step.slice(signs.length);
  if (!key) return false;
  if ((event.metaKey || event.ctrlKey) !== signs.includes('⌘') || event.altKey !== signs.includes('⌥')) return false;
  // It takes Shift on most keyboards, and prints wide with some.
  if (key === '?') return event.key === '?' || event.key === '？';
  if (event.shiftKey !== signs.includes('⇧')) return false;
  if (NAMED[key]) return event.key === NAMED[key];
  if (PLACED[key]) return event.key === key || event.code === PLACED[key];
  // A keyboard without Latin letters still has the key where the letter would be.
  return event.key.toUpperCase() === key || (!/^[a-z]$/iu.test(event.key) && event.code === `Key${key}`);
}

/** Which of them are held, as they are written before a key. */
export const heldIn = (event: Press): string => `${event.metaKey || event.ctrlKey ? '⌘' : ''}${event.shiftKey ? '⇧' : ''}${event.altKey ? '⌥' : ''}`;

/** What was pressed, the way a shortcut is written down. Null for a key that is none of these, and while nothing is down but what is held with one. */
export function stepOf(event: Press): string | null {
  const held = heldIn(event);
  if ((event.key === '?' || event.key === '？') && !/[⌘⌥]/u.test(held)) return '?';
  const named = Object.keys(NAMED).find((sign) => sign !== 'Esc' && NAMED[sign] === event.key);
  const sign = named ?? (Object.hasOwn(PLACED, event.key) ? event.key : /^[a-z]$/iu.test(event.key) ? event.key.toUpperCase()
    : /^Key([A-Z])$/u.exec(event.code)?.[1] ?? Object.keys(PLACED).find((one) => PLACED[one] === event.code));
  return sign === undefined ? null : held + sign;
}

/** The row of a menu that a key stands for while it is open. Enter takes the row it is on. */
export const ofMenu = <Item extends { keys?: string; disabled?: boolean }>(items: Item[], event: Press): Item | undefined =>
  items.find((item) => item.keys && item.keys !== '↵' && !item.disabled && pressed(item.keys, event));
