// Typing Markdown between Chinese characters.
//
// The stock rules want a space before `**bold**`, which Chinese never has, and
// CommonMark refuses to close a bold after full-width punctuation. A Chinese
// keyboard also turns `>` into 》, `/` into 、 and ` into ·. These rules accept
// what such a keyboard sends.

import { Extension, InputRule, markInputRule, textblockTypeInputRule, wrappingInputRule } from '@tiptap/core';

/** Han, kana, full-width forms and the punctuation Chinese text uses. */
export const CJK = '\\u2018-\\u201D\\u2014\\u2026\\u00B7\\u2E80-\\u9FFF\\uF900-\\uFAFF\\uFF00-\\uFFEF';

const after = `(?<=[${CJK}])`;
const span = (mark: string, stop: string) => `${after}${mark}([^${stop}\\s](?:[^${stop}]*[^${stop}\\s])?)${mark}$`;

export const CJK_BOLD = new RegExp(span('\\*\\*', '*'), 'u');
export const CJK_ITALIC = new RegExp(span('\\*', '*'), 'u');
export const CJK_CODE = new RegExp(span('`', '`'), 'u');
export const CJK_STRIKE = new RegExp(span('~~', '~'), 'u');
export const MARKDOWN_LINK = /(?<!!)\[([^[\]]+)\]\((https?:\/\/[^\s()]+(?:\([^\s()]*\)[^\s()]*)*|\/[^\s()]*|mailto:[^\s()]+)\)$/u;

export const CjkTyping = Extension.create({
  name: 'cjkTyping',

  addInputRules() {
    const { marks, nodes } = this.editor.schema;
    return [
      markInputRule({ find: CJK_BOLD, type: marks.bold! }),
      markInputRule({ find: CJK_ITALIC, type: marks.italic! }),
      markInputRule({ find: CJK_CODE, type: marks.code! }),
      markInputRule({ find: CJK_STRIKE, type: marks.strike! }),
      wrappingInputRule({ find: /^\s*[》＞]\s$/u, type: nodes.blockquote! }),
      wrappingInputRule({ find: /^\s*1[。．、]\s$/u, type: nodes.orderedList! }),
      textblockTypeInputRule({ find: /^(?:···|｀｀｀)([a-z]*)\s$/u, type: nodes.codeBlock!, getAttributes: (match) => ({ language: match[1] || null }) }),
      // `#` belongs to the title, so in the body it opens the largest heading.
      textblockTypeInputRule({ find: /^[#＃]\s$/u, type: nodes.heading!, getAttributes: { level: 2 } }),
      textblockTypeInputRule({ find: /^＃＃\s$/u, type: nodes.heading!, getAttributes: { level: 2 } }),
      new InputRule({
        find: MARKDOWN_LINK,
        handler: ({ state, range, match }) => {
          const mark = marks.link!.create({ href: match[2] });
          state.tr.replaceWith(range.from, range.to, state.schema.text(match[1]!, [mark])).removeStoredMark(marks.link!);
        },
      }),
    ];
  },
});
