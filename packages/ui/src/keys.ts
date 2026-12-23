// Keys: how they are written on this machine, and whether one was pressed.

import type * as React from 'react';

/** Keys as they stand on the keyboard: `⌘K` on a Mac, `Ctrl K` elsewhere. */
export const keysOn = (mac: boolean, text: string): string => (mac ? text : text.replaceAll('⌘', 'Ctrl ').replaceAll('⇧', 'Shift ').replaceAll('⌥', 'Alt '));

export const isMac = /Mac|iPhone|iPad/u.test(navigator.platform);
export const keys = (text: string) => keysOn(isMac, text);
/** Whether it is a shortcut and not signs to be typed. */
export const isKeys = (text: string) => /[⌘⌥⇧]/u.test(text);
/** The input method is still using this key. */
export const composing = (event: React.KeyboardEvent) => event.nativeEvent.isComposing || event.keyCode === 229;

export type Press = Pick<KeyboardEvent, 'key' | 'code' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey'>;
const NAMED: Record<string, string> = { '↑': 'ArrowUp', '↓': 'ArrowDown', '↵': 'Enter', '⌫': 'Backspace', Esc: 'Escape' };
/** With Shift or Alt these print something else, so it goes by where they are. */
const PLACED: Record<string, string> = { ',': 'Comma', '.': 'Period', '\\': 'Backslash', '/': 'Slash' };

/** Whether one step of a shortcut was pressed. */
export function pressed(step: string, event: Press): boolean {
  const [, signs = '', key = ''] = /^([⌘⌥⇧]*)(.+)$/u.exec(step) ?? [];
  if ((event.metaKey || event.ctrlKey) !== signs.includes('⌘') || event.altKey !== signs.includes('⌥')) return false;
  // It takes Shift on most keyboards, and prints wide with some.
  if (key === '?') return event.key === '?' || event.key === '？';
  if (event.shiftKey !== signs.includes('⇧')) return false;
  if (NAMED[key]) return event.key === NAMED[key];
  if (PLACED[key]) return event.key === key || event.code === PLACED[key];
  // A keyboard without Latin letters still has the key where the letter would be.
  return event.key.toUpperCase() === key || (!/^[a-z]$/iu.test(event.key) && event.code === `Key${key}`);
}

/** The row of a menu that a key stands for while it is open. Enter takes the row it is on. */
export const ofMenu = <Item extends { keys?: string; disabled?: boolean }>(items: Item[], event: Press): Item | undefined =>
  items.find((item) => item.keys && item.keys !== '↵' && !item.disabled && pressed(item.keys, event));
