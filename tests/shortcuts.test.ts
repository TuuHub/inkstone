import { describe, expect, test } from 'bun:test';

import { holders, KEY_NAMES, keysClash, keysFor, keyTrouble, ownKeysTrouble, USUAL } from '#core/shared/keys.ts';
import { heldIn, ofMenu, pressed, stepOf } from '#ui/keys.ts';
import { KEYS, keysOf, PARTS } from '../src/client/shortcuts.ts';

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
    const told = new Set(PARTS.flatMap(({ list }) => list.flatMap(keysOf)));
    // Enter goes from a post into its text; the guide has it as opening.
    expect(Object.values(KEYS).filter((keys) => !told.has(keys))).toEqual([]);
  });
});

describe('keys of one\'s own', () => {
  test('what is pressed is written down so that it is known again', () => {
    for (const [press, step] of [
      [key('b', { ctrlKey: true, altKey: true }), '⌘⌥B'], [key('B', { metaKey: true, shiftKey: true }), '⌘⇧B'], [key('x'), 'X'],
      // Alt writes other signs on a Mac, and Shift does everywhere.
      [key('∫', { code: 'KeyB', altKey: true }), '⌥B'], [key('@', { code: 'Digit2', metaKey: true, shiftKey: true }), '⌘⇧2'], [key('{', { code: 'BracketLeft', metaKey: true, shiftKey: true }), '⌘⇧['],
      [key('?', { code: 'Slash', shiftKey: true }), '?'], [key('ArrowUp', { altKey: true }), '⌥↑'], [key('ф', { code: 'KeyA' }), 'A'],
    ] as const) {
      expect(stepOf(press)).toBe(step);
      expect([step, pressed(step, press)]).toEqual([step, true]);
    }
    for (const none of [key('Shift', { shiftKey: true }), key('F5', { code: 'F5' }), key('Escape'), key('Dead', { code: 'Lang1' })]) expect(stepOf(none)).toBeNull();
    expect(heldIn(key('Control', { ctrlKey: true, shiftKey: true }))).toBe('⌘⇧');
  });
  test('the usual ones are good, and no two the same', () => {
    expect(KEY_NAMES.filter((name) => keyTrouble(name, USUAL[name]))).toEqual([]);
    expect(keysClash({})).toBeNull();
    // Somebody can press each of them on the page.
    expect(PARTS.flatMap(({ list }) => list.flatMap(({ of }) => of)).filter((name) => name in USUAL).sort()).toEqual([...KEY_NAMES].sort());
  });
  test('what a text or the browser needs cannot be taken', () => {
    expect([keyTrouble('bold', 'B'), keyTrouble('bold', '⇧B'), keyTrouble('bold', '⌥B'), keyTrouble('pin', 'B')]).toEqual(['bare', 'bare', null, null]);
    expect([keyTrouble('bold', '⌘C'), keyTrouble('pin', 'J'), keyTrouble('side', '⌘W')]).toEqual(['kept', 'kept', 'kept']);
    expect([keyTrouble('all', 'X Y'), keyTrouble('pin', 'X Y'), keyTrouble('pin', '⇧⌘P'), keyTrouble('pin', '')]).toEqual([null, 'none', 'none', 'none']);
  });
  test('two do not have the same, nor one the beginning of another', () => {
    expect(holders('italic', '⌘B', {})).toEqual(['bold']);
    expect(holders('pin', 'G', {})).toEqual(['all', 'spaces', 'waiting', 'drafts', 'published', 'tags', 'settings']);
    expect(holders('all', 'P X', {})).toEqual(['pin']);
    expect([keysClash({ bold: '⌘I' }), keysClash({ bold: '⌘I', italic: '⌘B' }), keysClash({ link: '⌘⌥K', commands: '⌘⌥K' })]).toEqual([['bold', 'italic'], null, null]);
  });
  test('one that came later leaves its keys to whoever gave them to something else before', () => {
    for (const own of [{ archive: 'X' }, { all: 'X A' }]) {
      expect(keysFor('choose', own)).toBe('');
      expect([keysClash(own), keysClash({ ...own, bold: '⌘⌥B' })]).toEqual([null, null]);
    }
    expect([keysFor('choose', {}), keysFor('choose', { archive: '⇧A' }), keysFor('choose', { archive: 'X', choose: 'Q' })]).toEqual(['X', 'X', 'Q']);
    // Of the others none gives way by itself.
    expect(keysClash({ archive: 'P' })).toEqual(['pin', 'archive']);
  });
  test('nothing else is kept', () => {
    for (const good of [{}, { bold: '⌘⌥B', italic: null }]) expect(ownKeysTrouble(good)).toBeNull();
    for (const bad of [null, [], 'x', { loud: '⌘B' }, { constructor: 'X' }, { bold: 3 }, { bold: 'B' }, { bold: '⌘C' }, { back: 'X' }]) expect(ownKeysTrouble(bad)).toBeString();
  });
});
