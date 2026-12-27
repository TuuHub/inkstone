// Every key lands like a blow, for whoever has turned that on. This only listens
// to what is typed, and to where: nothing here knows of the text, so nothing can
// change in it, or in what is sent of it or taken back. What is seen and heard of
// a blow is in smash/, and is loaded once somebody wants it.

import * as React from 'react';

import type { Prefs } from '#core/shared/prefs.ts';
import { usePrefs } from './prefs.ts';
import { composed, landed } from './smash/typed.ts';
import type { Stage } from './smash/stage.ts';
import { late } from './sync/renew.ts';

/** A text and its title. */
const WRITTEN = '.ed-host .ProseMirror, textarea.title';

let stage: Stage | null = null;
let coming: Promise<Stage> | null = null;
/** Of the mode as it is now, and not as it was when the stage was built. */
let how: Prefs['smash'] = 'off';
const staged = (): Promise<Stage> => coming ??= late(() => import('./smash/stage.ts')).then(({ build }) => { stage = build(() => how === 'loud'); return stage; });

/** What it is like, on some words of the page or in the middle of it. */
export function showSmash(on: Element | null, as: Prefs['smash']): void {
  how = as;
  if (as === 'off') return;
  // Only a press may begin a sound, and the stage may still have to come.
  void staged().then((it) => it.show(on), () => { coming = null; });
}

export function useSmash(): void {
  const { smash } = usePrefs();
  React.useEffect(() => { how = smash; }, [smash]);
  const on = smash !== 'off';
  React.useEffect(() => {
    if (!on) return undefined;
    staged().catch(() => { coming = null; });
    /** By the key that is down. What comes in before the next one, or before it is let go, is by it too. */
    let struck = false;
    /** What an input method holds, which is not in the text for good yet. */
    let held = '';
    let soon = 0;
    const written = ({ target }: Event) => (target instanceof Element && target.closest(WRITTEN) ? target : null);

    const press = (event: KeyboardEvent) => {
      struck = false;
      const at = written(event);
      // 229 is a key that an input method has taken. Safari says no more of the one that ends it.
      if (!at || !stage || event.isComposing || event.keyCode === 229) return;
      if (event.metaKey || (event.ctrlKey && !event.getModifierState('AltGraph'))) return;
      const { key } = event;
      if (key === 'Enter') stage.pound(at);
      else if (key === 'Backspace' || key === 'Delete') stage.shatter(at);
      else if ([...key].length === 1) stage.hit(at, key);
      else return;
      struck = true;
    };
    const release = () => { struck = false; };
    // The keyboard of a phone does not say which key it was, only what comes of it.
    const come = (event: InputEvent) => {
      const at = written(event);
      if (!at || !stage || event.isComposing || struck) return;
      // A word that a phone offered, or that was dictated, comes down whole.
      const letters = [...event.data ?? ''];
      if (event.inputType === 'insertText' && letters.length > 1) stage.land(at, letters.length);
      else if (event.inputType === 'insertText' && letters[0]) stage.hit(at, letters[0]);
      else if (event.inputType === 'insertParagraph' || event.inputType === 'insertLineBreak') stage.pound(at);
      else if (event.inputType === 'deleteContentBackward') stage.shatter(at);
    };
    const begin = () => { held = ''; };
    const compose = (event: CompositionEvent) => {
      const at = written(event);
      const [was, now] = [held, event.data];
      held = now;
      const what = composed(was, now);
      if (!at || !stage || !what) return;
      // What was chosen is held for a moment too, before it comes down. That is one blow and not two.
      if (what === 'fewer') stage.shatter(at); else soon = window.setTimeout(() => stage?.hit(at, what));
    };
    const end = (event: CompositionEvent) => {
      const at = written(event);
      const letters = landed(held, event.data);
      held = '';
      if (!at || !stage || !letters.length) return;
      clearTimeout(soon);
      stage.land(at, letters.length);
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
      stage?.end();
      stage = coming = null;
    };
  }, [on]);
}
