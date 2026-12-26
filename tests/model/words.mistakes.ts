import type { Mistakes } from '../models.ts';

const ESCAPE = 'tests/model/escape.fst';
const SAFE = 'packages/core/src/shared/blocks/safe.ts';

export default {
  mistakes: [
    // A quote is forgotten, and a value ends where the writer says.
    { model: 'escape.fst', file: ESCAPE, right: "else if c = '\"' then ['&'; 'q'; 'u'; 'o'; 't'; ';']\n", wrong: '', finds: 'html_NothingRawIsLeft' },
    // The control letters are left out by one too many, and the ends of lines go.
    { model: 'escape.fst', file: ESCAPE, right: '(n >= 14 && n <= 31)', wrong: '(n >= 13 && n <= 31)', finds: 'xml_OnlyTheUnsayableIsLost' },
    // Only the quote gets a backslash.
    { model: 'escape.fst', file: ESCAPE, right: "if c = '\\\\' || c = '\"' then ['\\\\'; c] else [c]", wrong: "if c = '\"' then ['\\\\'; c] else [c]", finds: 'typst_TheStringEndsWhereItShould' },
    // Either kind of quote closes the other, so `title="it's > that"` ends early.
    { model: 'tag.proof.ts', file: SAFE, right: "const letter = text[index]!;\n    if (quote) { if (letter === quote) quote = ''; }", wrong: "const letter = text[index]!;\n    if (quote) { if (letter === '\"' || letter === \"'\") quote = ''; }", finds: 'QuoteOpenAfter' },
    // Only one kind of quote is known.
    { model: 'tag.proof.ts', file: SAFE, right: "else if (letter === '\"' || letter === \"'\") quote = letter;\n    else if (letter === '>') return index;", wrong: "else if (letter === '\"') quote = letter;\n    else if (letter === '>') return index;", finds: 'QuoteOpenAfter' },
    // One further than the sign.
    { model: 'tag.proof.ts', file: SAFE, right: "else if (letter === '>') return index;", wrong: "else if (letter === '>') return index + 1;", finds: 'TheTagEndsAtTheFirstSignOutsideQuotes' },
  ],
} satisfies Mistakes;
