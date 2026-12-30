// Extensions for Tiptap. Each stands by itself.

export { Around, type AroundOptions } from './around.ts';
export { Changes, changesBehind, changesShown, countEdits, editedIn, findChanges, findEdits, followBefore, placesOf, showChanges, type Change, type ChangesOptions, type Edit } from './changes.ts';
export { CjkTyping, type CjkTypingOptions } from './cjk.ts';
export { Composing, type ComposingOptions } from './composing.ts';
export { isWords, pairOf, placed, takeTurns } from './pairs.ts';
export { PlainCopy, plainText, type PlainCopyOptions } from './copy.ts';
export { FocusMode, type FocusModeOptions } from './focus.ts';
export { MarkdownHabits, type MarkdownHabitsOptions } from './habits.ts';
export { LinkTyping, isAddress } from './links.ts';
export { moveSentence, sentenceAround, Sentences } from './sentences.ts';
export { MarkdownSigns, type MarkdownSignsOptions } from './signs.ts';
export { SmartPunctuation, smarten, type SmartPunctuationOptions } from './punctuation.ts';
export { Typewriter, type TypewriterOptions } from './typewriter.ts';
