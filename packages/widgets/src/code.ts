// Whether a text is something that runs, and what kind.

import { isBoard } from '../../board/src/board.ts';

/** A component, a whole page of HTML, a part of one, or a board. */
export type Kind = 'jsx' | 'page' | 'piece' | 'board';

// None of these may take longer than the text is long: it is whatever somebody pasted.
const PAGE = /^<(?:!doctype\s+html|html|head|body)\b/iu;
const PIECE = /^<(?:svg|style|script|div|section|main|article|canvas|figure|h[1-6]|p|button|link|table|ul)\b/iu;
const MODULE = /^[^\S\n]*(?:import\b[\s\S]*?\bfrom\s*['"]|import\s*['"]|export\s+(?:default|const|function)\b)/mu;
const DRAWS = /(?:return|=>)\s*(?:\(\s*)?<|createElement\(|createRoot\(/u;
const COMPONENT = /^[^\S\n]*(?:export\s+default\s+)?(?:function\s+[A-Z]\w*\s*\(|(?:const|let|var)\s+[A-Z]\w*\s*(?::[^=]+)?=\s*(?:\([^)]*\)|\w)[^\n]*=>|class\s+[A-Z]\w*\s+extends)/mu;

/** What follows the blanks and comments it begins with. */
function past(code: string): string {
  const blank = /\s*/y;
  let at = 0;
  for (;;) {
    blank.lastIndex = at;
    blank.exec(code);
    at = blank.lastIndex;
    const end = code.startsWith('<!--', at) ? code.indexOf('-->', at + 4) : -1;
    if (end < 0) return code.slice(at);
    at = end + 3;
  }
}

/** The one piece of code in an answer, or the whole of it. */
export function codeIn(text: string): string {
  const fences = [...text.matchAll(/^(`{3,}|~{3,})(?![`~])([^\n]*)\n([\s\S]*?)\n\1[ \t]*$/gmu)].filter(([, , said, code]) => /^(?:jsx|tsx|js|javascript|json|react|html|svg|xml|)$/iu.test(/^[\w-]*/u.exec(said!.trimStart())![0]) && kindOf(code!));
  return fences.sort((a, b) => b[3]!.length - a[3]!.length)[0]?.[3] ?? text;
}

/** Null when it is nothing that would run or draw. */
export function kindOf(code: string): Kind | null {
  if (isBoard(code)) return 'board';
  const begins = past(code);
  if (PAGE.test(begins)) return 'page';
  if (PIECE.test(begins)) return 'piece';
  if ((MODULE.test(code) || COMPONENT.test(code)) && DRAWS.test(code)) return 'jsx';
  return null;
}

const BEGINS = /^\s*(?:['"]use client['"]|import\b|export\b|const\b|let\b|var\b|function\b|class\b|type\b|interface\b|\/\/|\/\*|<)/u;
/** The code, when what was pasted is that and nothing else, and it is meant to run, not to be read. */
export function runs(text: string): string | null {
  const code = text.trim().match(/^(`{3,}|~{3,})[^\n]*\n([\s\S]*?)\n\1$/u)?.[2] ?? text;
  if (!BEGINS.test(code) || /^(?:`{3}|~{3})/mu.test(code)) return null;
  const kind = kindOf(code);
  const does = kind === 'jsx' ? MODULE.test(code) || /\buse(?:State|Effect|Ref)\b|className=/u.test(code)
    : kind === 'page' ? /<(?:script|canvas|style|svg)\b/iu.test(code)
      : kind === 'piece' && /<\/(?:script|style|svg)>/iu.test(code);
  return does ? code : null;
}

const words = (text: string) => text.replace(/<[^>]+>/gu, '').replace(/\s+/gu, ' ').trim();
/** What it calls itself, or nothing. */
export function titleOf(code: string): string {
  const [, title] = code.match(/<title\b[^>]*>([\s\S]*?)<\/title>/iu) ?? code.match(/<h1\b[^>]*>([^{}]*?)<\/h1>/iu) ?? code.match(/<h2\b[^>]*>([^{}]*?)<\/h2>/iu) ?? [];
  return title ? words(title).slice(0, 80) : '';
}
