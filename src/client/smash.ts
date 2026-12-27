// A joke for whoever finds it: write "duang" three times, and every key lands like
// a blow. This only listens to what is typed, and to where: nothing here knows of
// the text, so nothing can change in it, or in what is sent of it or taken back.
// What is seen and heard of a blow is in smash/, and is loaded once it is wanted.
// It is kept nowhere, and is over by itself soon after the last key.

import * as React from 'react';

import { composed, duangs, HELD, landed } from './smash/typed.ts';
import type { Stage } from './smash/stage.ts';
import { late } from './sync/renew.ts';

/** A text and its title. */
const WRITTEN = '.ed-host .ProseMirror, textarea.title';
/** So long nobody types, and it is over. */
const OVER_MS = 45_000;
/** And so long it waits for the third one. */
const WAITS_MS = 7000;

let on = false;
let stage: Stage | null = null;
let coming: Promise<(typeof import('./smash/stage.ts'))['build']> | null = null;
const fetched = () => coming ??= late(() => import('./smash/stage.ts')).then(({ build }) => build, (error: unknown) => { coming = null; throw error; });
let over = 0;
const goesOn = () => { clearTimeout(over); over = window.setTimeout(endSmash, OVER_MS); };

export const isSmashing = (): boolean => on;
/** `at`: the text that is written in. */
export function beginSmash(at: Element | null = null): void {
  if (on) return;
  on = true;
  goesOn();
  void fetched().then((build) => { if (on) { stage ??= build(); stage.open(at); } }, () => { on = false; });
}
/** The word was written once, or twice: something stirs. If nothing more comes, it was nothing. */
function stir(at: Element, times: number): void {
  clearTimeout(over);
  over = window.setTimeout(endSmash, WAITS_MS);
  void fetched().then((build) => { if (!on) { stage ??= build(); stage.omen(at, times); } }, () => undefined);
}
export function endSmash(): void {
  clearTimeout(over);
  on = false;
  stage?.end();
  stage = null;
}

/** Nothing strikes while something only stirs. */
const live = () => (on ? stage : null);

export function useSmash(): void {
  React.useEffect(() => {
    /** The last letters, while nothing flies yet. */
    let typed = '';
    /** Where they stand. A title and its text are two places. */
    let where: Element | null = null;
    const spelled = (at: Element, letter: string) => {
      if (at !== where) typed = '';
      where = at;
      typed = (typed + letter).slice(-HELD);
      const times = duangs(typed);
      if (times >= 3) { typed = ''; beginSmash(at); } else if (times) stir(at, times);
      // Something else is written: the light comes back.
      else if (stage && !/duang[^a-z]*(?:d(?:u(?:an?)?)?)?$/iu.test(typed)) endSmash();
    };
    const hit = (at: Element, letter: string, held = false) => { const it = live(); if (it) { goesOn(); it.hit(at, letter, held); } else if (!on) spelled(at, letter); };
    /** By the key that is down. What comes in before the next one, or before it is let go, is by it too. */
    let struck = false;
    /** What an input method holds, which is not in the text for good yet. */
    let held = '';
    let soon = 0;
    const written = ({ target }: Event) => (target instanceof Element && target.closest(WRITTEN) ? target : null);

    const press = (event: KeyboardEvent) => {
      struck = false;
      const at = written(event);
      // What a menu does with it is the menu's.
      if (event.key === 'Escape' && on && !event.isComposing && (at || event.target === document.body)) endSmash();
      // 229 is a key that an input method has taken. Safari says no more of the one that ends it.
      if (!at || event.isComposing || event.keyCode === 229) return;
      if (event.metaKey || (event.ctrlKey && !event.getModifierState('AltGraph'))) return;
      const { key } = event;
      if (key === 'Enter') live()?.pound(at);
      else if (key === 'Backspace' || key === 'Delete') { typed = ''; live()?.shatter(at); }
      else if ([...key].length === 1) hit(at, key);
      else return;
      struck = true;
    };
    const release = () => { struck = false; };
    // The keyboard of a phone does not say which key it was, only what comes of it.
    const come = (event: InputEvent) => {
      const at = written(event);
      if (!at || event.isComposing || struck) return;
      // A word that a phone offered, or that was dictated, comes down whole.
      const letters = [...event.data ?? ''];
      if (event.inputType === 'insertText' && letters.length > 1) { const it = live(); if (it) { goesOn(); it.land(at, letters.length); } else for (const letter of letters) hit(at, letter); }
      else if (event.inputType === 'insertText' && letters[0]) hit(at, letters[0]);
      else if (event.inputType === 'insertParagraph' || event.inputType === 'insertLineBreak') live()?.pound(at);
      else if (event.inputType === 'deleteContentBackward') live()?.shatter(at);
    };
    const begin = () => { held = ''; };
    const compose = (event: CompositionEvent) => {
      const at = written(event);
      const [was, now] = [held, event.data];
      held = now;
      const what = composed(was, now);
      if (!at || !what) return;
      // What was chosen is held for a moment too, before it comes down. That is one blow and not two.
      if (what === 'fewer') live()?.shatter(at); else soon = window.setTimeout(() => hit(at, what, true));
    };
    const end = (event: CompositionEvent) => {
      const at = written(event);
      const letters = landed(held, event.data);
      held = '';
      const it = live();
      if (!at || !it || !letters.length) return;
      clearTimeout(soon);
      it.land(at, letters.length);
    };
    document.addEventListener('keydown', press, true);
    document.addEventListener('keyup', release, true);
    document.addEventListener('beforeinput', come, true);
    document.addEventListener('compositionstart', begin, true);
    document.addEventListener('compositionupdate', compose, true);
    document.addEventListener('compositionend', end, true);
    return () => {
      document.removeEventListener('keydown', press, true);
      document.removeEventListener('keyup', release, true);
      document.removeEventListener('beforeinput', come, true);
      document.removeEventListener('compositionstart', begin, true);
      document.removeEventListener('compositionupdate', compose, true);
      document.removeEventListener('compositionend', end, true);
      endSmash();
    };
  }, []);
}
