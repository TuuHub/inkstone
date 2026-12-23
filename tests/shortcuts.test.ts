import { describe, expect, test } from 'bun:test';

import { ofMenu, pressed } from '#ui/keys.ts';
import { KEYS, PARTS } from '../src/client/shortcuts.ts';

const key = (name: string, more: Partial<KeyboardEvent> = {}) => ({ key: name, code: '', metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, ...more });

describe('shortcuts', () => {
  test('a letter is itself only when nothing is held', () => {
    expect(pressed('A', key('a'))).toBe(true);
    expect(pressed('A', key('A', { shiftKey: true }))).toBe(false);
    expect(pressed('A', key('a', { metaKey: true }))).toBe(false);
    expect(pressed('⇧E', key('E', { shiftKey: true }))).toBe(true);
  });
  test('⌘ is Control where there is no ⌘', () => {
    expect(pressed('⌘K', key('k', { metaKey: true }))).toBe(true);
    expect(pressed('⌘K', key('k', { ctrlKey: true }))).toBe(true);
  });
  test('what Shift changes goes by its place, and other alphabets too', () => {
    expect(pressed('⌘⇧,', key('<', { code: 'Comma', metaKey: true, shiftKey: true }))).toBe(true);
    expect(pressed('A', key('ф', { code: 'KeyA' }))).toBe(true);
    // Another Latin layout: the letter counts and not the place.
    expect(pressed('A', key('q', { code: 'KeyA' }))).toBe(false);
  });
  test('a question mark with or without Shift', () => {
    expect(pressed('?', key('?', { shiftKey: true, code: 'Slash' }))).toBe(true);
    expect(pressed('/', key('?', { shiftKey: true, code: 'Slash' }))).toBe(false);
  });
  test('an open menu leaves Enter to the row, and does nothing that is off', () => {
    const items = [{ id: 'open', label: '', keys: KEYS.open }, { id: 'archive', label: '', keys: KEYS.archive, disabled: true }, { id: 'remove', label: '', keys: KEYS.remove }];
    expect(ofMenu(items, key('Enter'))).toBeUndefined();
    expect(ofMenu(items, key('a'))).toBeUndefined();
    expect(ofMenu(items, key('Backspace', { metaKey: true }))?.id).toBe('remove');
  });
  test('every shortcut is in the guide', () => {
    const told = new Set(PARTS.flatMap(({ list }) => list.flatMap(({ keys }) => keys)));
    // Enter goes from a post into its text; the guide has it as opening.
    expect(Object.values(KEYS).filter((keys) => !told.has(keys))).toEqual([]);
  });
});
