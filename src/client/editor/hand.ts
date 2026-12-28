// How somebody likes to write: all but this sentence stepped back, the line
// they are on kept at one height, and the marks a book has for those that were
// typed. Each is theirs to turn on, see shared/prefs.ts. A quote or a bracket
// goes around chosen words for everybody, and a click with ⌘ chooses a sentence.

import { inMark } from '#text/directives.ts';
import { Around, FocusMode, Sentences, SmartPunctuation, Typewriter } from '#tiptap/index.ts';
import { prefs } from '../prefs.ts';
import { frameOf, scrollerOf } from '../scroll.ts';

/** `isCode`: what else is not to be made nicer, by what stands before it on its line, or wherever the caret is. */
export const inHand = (lang: string, isCode: (before?: string) => boolean = () => false) => [
  FocusMode.configure({ lang, mode: () => { const { focus } = prefs(); return focus === 'sentence' || focus === 'paragraph' ? focus : null; } }),
  Typewriter.configure({ enabled: () => prefs().focus !== 'off', scrollerOf, frameOf }),
  Sentences.configure({ lang }),
  Around.configure({ curly: (before) => prefs().quotes && !inMark(before) && !isCode(before) }),
  SmartPunctuation.configure({ enabled: () => prefs().quotes && !isCode(), skip: (before) => inMark(before) || isCode(before) }),
];
