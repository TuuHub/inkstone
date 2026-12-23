// How somebody likes to write: all but this sentence stepped back, the line
// they are on kept at one height, and the marks a book has for those that were
// typed. Each is theirs to turn on, see shared/prefs.ts.

import { inMark } from '#core/shared/blocks/read.ts';
import { FocusMode, SmartPunctuation, Typewriter } from '#tiptap/index.ts';
import { prefs } from '../prefs.ts';
import { frameOf, scrollerOf } from '../scroll.ts';

export const inHand = (lang: string) => [
  FocusMode.configure({ lang, mode: () => { const { focus } = prefs(); return focus === 'sentence' || focus === 'paragraph' ? focus : null; } }),
  Typewriter.configure({ enabled: () => prefs().focus !== 'off', scrollerOf, frameOf }),
  SmartPunctuation.configure({ enabled: () => prefs().quotes, skip: inMark }),
];
