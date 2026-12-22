// Whether a text is something that runs, and what kind. Used where it is pasted
// and where it is made into a page.

import { t, type Words } from '../words.ts';

/** Said by the server and read by a person, each in their own language. */
export interface Note { say: Words; with?: Record<string, string> }
export const said = (note: Note) => t(note.say, note.with);

export type WidgetKind = 'jsx' | 'page' | 'piece';
/** What it is kept as. */
export const WIDGET_TYPES: Record<WidgetKind, string> = { jsx: 'text/jsx', page: 'text/html', piece: 'text/html' };

const PAGE = /^\s*(?:<!--[\s\S]*?-->\s*)*<(?:!doctype\s+html|html|head|body)\b/iu;
const MODULE = /^\s*(?:import\b[\s\S]*?\bfrom\s*['"]|import\s*['"]|export\s+(?:default|const|function)\b)/mu;
const DRAWS = /return\s*\(?\s*<|=>\s*\(?\s*<|createElement\(|createRoot\(/u;
const COMPONENT = /(?:^|\n)\s*(?:export\s+default\s+)?(?:function\s+[A-Z]\w*\s*\(|(?:const|let|var)\s+[A-Z]\w*\s*(?::[^=]+)?=\s*(?:\([^)]*\)|\w+|React\.memo\(|memo\()[^\n]*=>|class\s+[A-Z]\w*\s+extends)/u;

/** The one piece of code in an answer, or the whole of it. */
export function codeIn(text: string): string {
  const fences = [...text.matchAll(/^(`{3,}|~{3,})[ \t]*([\w-]*)[^\n]*\n([\s\S]*?)\n\1[ \t]*$/gmu)].filter(([, , language, code]) => /^(?:jsx|tsx|js|javascript|react|html|svg|xml|)$/iu.test(language!) && kindOf(code!));
  return fences.sort((a, b) => b[3]!.length - a[3]!.length)[0]?.[3] ?? text;
}

/** Null when it is nothing that would run or draw. */
export function kindOf(code: string): WidgetKind | null {
  if (PAGE.test(code)) return 'page';
  if (/^\s*(?:<!--[\s\S]*?-->\s*)*<(?:svg|style|script|div|section|main|article|canvas|figure|h[1-6]|p|button|link|table|ul)\b/iu.test(code)) return 'piece';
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
/** What it calls itself. */
export function titleOf(code: string): string {
  const [, title] = code.match(/<title\b[^>]*>([\s\S]*?)<\/title>/iu) ?? code.match(/<h1\b[^>]*>([^{}]*?)<\/h1>/iu) ?? code.match(/<h2\b[^>]*>([^{}]*?)<\/h2>/iu) ?? [];
  return title ? words(title).slice(0, 80) : '';
}
