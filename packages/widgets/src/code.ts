// Whether a text is something that runs, and what kind.

/** A component, a whole page of HTML, or a part of one. */
export type Kind = 'jsx' | 'page' | 'piece';

const PAGE = /^\s*(?:<!--(?:(?!-->)[\s\S])*-->\s*)*<(?:!doctype\s+html|html|head|body)\b/iu;
const MODULE = /^\s*(?:import\b[\s\S]*?\bfrom\s*['"]|import\s*['"]|export\s+(?:default|const|function)\b)/mu;
const DRAWS = /(?:return|=>)\s*(?:\(\s*)?<|createElement\(|createRoot\(/u;
const COMPONENT = /(?:^|\n)[ \t]*(?:export\s+default\s+)?(?:function\s+[A-Z]\w*\s*\(|(?:const|let|var)\s+[A-Z]\w*\s*(?::[^=]+)?=\s*(?:\([^)]*\)|\w+(?!\w)|React\.memo\(|memo\()[^\n]*=>|class\s+[A-Z]\w*\s+extends)/u;

/** The one piece of code in an answer, or the whole of it. */
export function codeIn(text: string): string {
  let best = '';
  const lines = text.split(/\r?\n/u);
  for (let i = 0; i < lines.length; i += 1) {
    const start = /^(`{3,}|~{3,})(.*)$/u.exec(lines[i]!);
    if (!start) continue;
    const language = /^[\w-]*/u.exec(start[2]!.trimStart())![0];
    let end = i + 1;
    while (end < lines.length && lines[end]!.trimEnd() !== start[1]) end += 1;
    if (end === lines.length) break;
    if (/^(?:jsx|tsx|js|javascript|react|html|svg|xml|)$/iu.test(language)) {
      const code = lines.slice(i + 1, end).join('\n');
      if (code.length > best.length && kindOf(code)) best = code;
    }
    i = end;
  }
  return best || text;
}

/** Null when it is nothing that would run or draw. */
export function kindOf(code: string): Kind | null {
  if (PAGE.test(code)) return 'page';
  if (/^\s*(?:<!--(?:(?!-->)[\s\S])*-->\s*)*<(?:svg|style|script|div|section|main|article|canvas|figure|h[1-6]|p|button|link|table|ul)\b/iu.test(code)) return 'piece';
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

const words = (text: string) => text.split(/<[^<>]+>/u).join('').replace(/\s+/gu, ' ').trim();
/** What it calls itself, or nothing. */
export function titleOf(code: string): string {
  const [, title] = code.match(/<title\b[^>]*>([\s\S]*?)<\/title>/iu) ?? code.match(/<h1\b[^>]*>([^{}]*?)<\/h1>/iu) ?? code.match(/<h2\b[^>]*>([^{}]*?)<\/h2>/iu) ?? [];
  return title ? words(title).slice(0, 80) : '';
}
