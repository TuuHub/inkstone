// Underline and highlight. Markdown has no signs for them that every site
// reads, so they are written as the tags they are.

import { Mark, markInputRule, type JSONContent, type MarkdownParseHelpers, type MarkdownRendererHelpers, type MarkdownToken } from '@tiptap/core';

/** Underlined words are a few. One tag after the other that never closes would take long. */
const LONGEST = 4000;

interface Lexer { inlineTokens: (source: string) => MarkdownToken[] }

function tagged(name: string, tag: string) {
  const whole = new RegExp(`^<${tag}(?:\\s[^>]*)?>((?:\`+[^\`]*\`+|[\\s\\S])*?)</${tag}\\s*>`, 'iu');
  return {
    markdownTokenName: name,
    markdownTokenizer: {
      name,
      level: 'inline' as const,
      start: (source: string) => source.search(new RegExp(`<${tag}[\\s>]`, 'iu')),
      tokenize(source: string, _tokens: MarkdownToken[], lexer: Lexer): MarkdownToken | undefined {
        const [raw, text] = source.slice(0, LONGEST).match(whole) ?? [];
        return raw && text?.trim() ? { type: name, raw, text, tokens: lexer.inlineTokens(text) } as MarkdownToken : undefined;
      },
    },
    parseMarkdown: (token: MarkdownToken, helpers: MarkdownParseHelpers) => helpers.applyMark(name, helpers.parseInline(token.tokens ?? [])),
    renderMarkdown: (node: JSONContent, helpers: MarkdownRendererHelpers) => `<${tag}>${helpers.renderChildren(node.content ?? [])}</${tag}>`,
  };
}

export const UnderlineMark = Mark.create({
  name: 'underline',
  parseHTML: () => [
    { tag: 'u' },
    // How word processors say it. In or around a link it is only how the link looked.
    { tag: 'span[style*="underline"]', consuming: false, getAttrs: (element) => (element.closest('a') || element.querySelector('a') ? false : {}) },
  ],
  renderHTML: () => ['u', 0],
  addKeyboardShortcuts() { return { 'Mod-u': () => this.editor.commands.toggleMark('underline') }; },
  ...tagged('underline', 'u'),
});

export const HighlightMark = Mark.create({
  name: 'highlight',
  // WordPress writes the colour of letters with the same tag, on a ground that cannot be seen.
  parseHTML: () => [{ tag: 'mark', getAttrs: (element) => (/background-color:\s*(?:transparent|rgba\([^)]*,\s*0\))/u.test(element.getAttribute('style') ?? '') ? false : {}) }],
  renderHTML: () => ['mark', 0],
  addKeyboardShortcuts() { return { 'Mod-Shift-h': () => this.editor.commands.toggleMark('highlight') }; },
  addInputRules() { return [markInputRule({ find: /(?<![=＝\w])[=＝]{2}([^=＝\s](?:[^=＝]*[^=＝\s])?)[=＝]{2}$/u, type: this.type })]; },
  ...tagged('highlight', 'mark'),
});

/** Notes from elsewhere highlight with `==`. Here that is only read on the way in, since in a text it can be anything. */
export function readHighlights(marked: unknown): void {
  (marked as { use: (options: object) => void }).use({
    extensions: [{
      name: 'highlight',
      level: 'inline',
      start: (source: string) => source.search(/==[^=\s]/u),
      tokenizer(this: { lexer: Lexer }, source: string) {
        const [raw, text] = source.match(/^==(?=[^=\s])([^=\n]*[^=\s])==(?!=)/u) ?? [];
        return raw ? { type: 'highlight', raw, text, tokens: this.lexer.inlineTokens(text!) } : undefined;
      },
    }],
  });
}
