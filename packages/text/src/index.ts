// The text of a post: what it may hold, and the same as Markdown, HTML and JSON.

export type { FileOptions, Picture, Width } from './cards.ts';
export type { Instead } from './clean.ts';
export { checkDirective, songRule, writeMark, type AttributeRule, type DirectiveCheck, type Rule, type Rules } from './directives.ts';
export { documentOf, headersOf, indexOf, wantsMarkdown, type Said } from './document.ts';
export { withFootnotes } from './footnotes.ts';
export type { Markup } from './html.ts';
export { readHighlights } from './marks.ts';
export { postNodes, textNodes, type PostOptions, type WritingOptions } from './nodes.ts';
export { told, type Note, type Saying } from './notes.ts';
export type { Numbering } from './numbering.ts';
export { readPaper, type Paper } from './paper.ts';
export { findProblems, type Finding } from './problems.ts';
export type { SongRef, SongSource } from './songs.ts';
export { cardStyles } from './styles.ts';
export { Texts, type CleanOptions, type HtmlOptions } from './texts.ts';
export { asBibtex, readBibtex, type Work } from './works.ts';
