// Typing Markdown between Chinese characters.
//
// The stock rules want a space before `**bold**`, which Chinese never has, and
// CommonMark refuses to close a bold after full-width punctuation. A Chinese
// keyboard also turns `>` into 》, `/` into 、 and ` into ·. These rules accept
// what such a keyboard sends.

import { Extension, InputRule, markInputRule, textblockTypeInputRule, wrappingInputRule } from '@tiptap/core';
import type { MarkType } from '@tiptap/pm/model';

/** Han, kana, full-width forms and the punctuation Chinese text uses. */
export const CJK = '\\u2018-\\u201D\\u2014\\u2026\\u00B7\\u2E80-\\u9FFF\\uF900-\\uFAFF\\uFF00-\\uFFEF';

const after = `(?<=[${CJK}])`;
const span = (mark: string, stop: string) => `${after}${mark}([^${stop}\\s](?:[^${stop}]*[^${stop}\\s])?)${mark}$`;

const CJK_BOLD = new RegExp(span('\\*\\*', '*'), 'u');
const CJK_ITALIC = new RegExp(span('\\*', '*'), 'u');
const CJK_CODE = new RegExp(span('`', '`'), 'u');
const CJK_STRIKE = new RegExp(span('~~', '~'), 'u');
/** The same signs as a keyboard sends them that is set to full width. No word in another script goes right before one. */
const wide = (sign: string, times = 1) => new RegExp(`(?<![${sign}\\w])${sign}{${times}}([^${sign}\\s](?:[^${sign}]*[^${sign}\\s])?)${sign}{${times}}$`, 'u');
const WIDE_MARKS = { bold: wide('＊', 2), italic: wide('＊'), code: wide('｀'), strike: wide('～', 2), highlight: wide('＝', 2) };
const MARKDOWN_LINK = /(?<!!)\[([^[\]]+)\]\((https?:\/\/[^\s()]+(?:\([^\s()]*\)[^\s()]*)*|\/[^\s()]*|mailto:[^\s()]+)\)$/u;
const WIDE_LINK = /(?<![!！])【([^【】]+)】[（(](https?:\/\/[^\s()（）]+|mailto:[^\s()（）]+)[）)]$/u;

const linkRule = (find: RegExp, link: MarkType) => new InputRule({
  find,
  handler: ({ state, range, match }) => {
    state.tr.replaceWith(range.from, range.to, state.schema.text(match[1]!, [link.create({ href: match[2] })])).removeStoredMark(link);
  },
});

export interface CjkTypingOptions {
  /** Whether full-width signs do what the usual ones do, asked at each key. */
  wide: () => boolean;
}

/** A rule for full-width signs, which holds only while they count. */
export const whileWide = (counts: () => boolean, rule: InputRule) => new InputRule({ find: rule.find, handler: (props) => (counts() ? rule.handler(props) : null) });

/** Rules only for what the editor has. A heading begun with `#` or `＃` is of the first level it has from there on. */
export const CjkTyping = Extension.create<CjkTypingOptions>({
  name: 'cjkTyping',

  addOptions: () => ({ wide: () => true }),

  addInputRules() {
    const { wide: counts } = this.options;
    const { marks, nodes } = this.editor.schema;
    const { bold, italic, code, strike, link } = marks;
    const { blockquote, orderedList, codeBlock, heading } = nodes;
    const levels = (this.editor.extensionManager.extensions.find(({ name }) => name === 'heading')?.options as { levels?: number[] } | undefined)?.levels ?? [1, 2, 3, 4, 5, 6];
    const levelFor = (signs: string) => levels.find((level) => level >= signs.length) ?? levels.at(-1)!;
    return [
      ...(bold ? [markInputRule({ find: CJK_BOLD, type: bold })] : []),
      ...(italic ? [markInputRule({ find: CJK_ITALIC, type: italic })] : []),
      ...(code ? [markInputRule({ find: CJK_CODE, type: code })] : []),
      ...(strike ? [markInputRule({ find: CJK_STRIKE, type: strike })] : []),
      ...[
        ...Object.entries(WIDE_MARKS).flatMap(([name, find]) => (marks[name] ? [markInputRule({ find, type: marks[name] })] : [])),
        ...(blockquote ? [wrappingInputRule({ find: /^\s*[》＞]\s$/u, type: blockquote })] : []),
        ...(orderedList ? [wrappingInputRule({ find: /^\s*1[。．、]\s$/u, type: orderedList })] : []),
        ...(codeBlock ? [textblockTypeInputRule({ find: /^(?:···|｀｀｀)([a-z]*)\s$/u, type: codeBlock, getAttributes: (match) => ({ language: match[1] || null }) })] : []),
        ...(heading && levels.length ? [textblockTypeInputRule({ find: /^(＃{1,6})\s$/u, type: heading, getAttributes: (match) => ({ level: levelFor(match[1]!) }) })] : []),
        ...(link ? [linkRule(WIDE_LINK, link)] : []),
      ].map((rule) => whileWide(counts, rule)),
      ...(heading && levels.length ? [textblockTypeInputRule({ find: /^#\s$/u, type: heading, getAttributes: () => ({ level: levels[0]! }) })] : []),
      ...(link ? [linkRule(MARKDOWN_LINK, link)] : []),
    ];
  },
});
