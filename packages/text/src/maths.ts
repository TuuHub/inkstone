// Formulas, written as TeX and shown as MathML, which every browser draws by
// itself: a site needs no script and no letters of its own for them. What turns
// one into the other is large, and is only brought where there is a formula.

/** Null when it is not TeX. */
export type Drawing = (tex: string, display: boolean) => string | null;

let draw: Drawing | null = null;
export const bringMaths = (drawing: Drawing): void => { draw = drawing; };
export const hasMaths = (): boolean => draw !== null;

const escape = (text: string) => text.replace(/[&<>]/gu, (letter) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[letter]!);

export const drawMaths = (tex: string, display: boolean): string => draw?.(tex, display) ?? `<code>${escape(tex)}</code>`;
/** Whether it can be drawn. Until that is known it is taken to be right. */
export const isMaths = (tex: string): boolean => !draw || draw(tex, false) !== null;

const CJK = /[\u2E80-\u9FFF\uF900-\uFAFF\uFF00-\uFFEF]/u;
/** What a number begins that is no price: `2x + 1`, `2x \sin x`, `3 \times 4`. */
const COUNTED = /^\d[\d.,]*(?:[a-z]?\s*[+*/=<>^_-]|[a-z]*\s*\\[a-z]{2,})/iu;
/** Whether what stands between two dollar signs is a formula and not a sum of money. `typed`: nobody knows yet what comes after it. */
export const isTex = (text: string, typed = false): boolean =>
  (/\\/u.test(text) || !CJK.test(text)) && !/^\s|\s$/u.test(text) && (!/^\d[^\\^_=+*/<>]*\s/u.test(text) || COUNTED.test(text)) && (!typed || !/^\d/u.test(text) || /[\\^_=+*/<>]/u.test(text));

/**
 * Whether what stands between escaped brackets is TeX: `\[` is also how
 * Markdown says that a bracket is only a bracket.
 */
const isMeant = (text: string): boolean => /^\n[\s\S]*\n[ \t]*$/u.test(text) || /(?<!\\)\\[a-zA-Z]{2,}/u.test(text) || (!CJK.test(text) && !/^\s*\^/u.test(text) && (/[\^_=+<>|]/u.test(text) || text.trim().length <= 2) && !/[[\]\\@!]/u.test(text));

/** No formula in a line is longer, and one bracket after the other that never closes would take long. */
const LONGEST = 4000;

/** `$…$` at the start of `source`. As Pandoc reads it: no space inside its ends, and no number right after. */
export function readInline(source: string): { raw: string; tex: string } | null {
  const [raw, tex] = source.match(/^\$(?!\$)((?:\\[\s\S]|[^$\\\n])+?)\$(?![\d$])/u) ?? source.slice(0, LONGEST).match(/^\\\(((?:(?!\\\))[\s\S])+)\\\)/u) ?? [];
  const said = raw?.startsWith('\\') ? tex!.trim() : tex;
  return raw && said && isTex(said) && (!raw.startsWith('\\') || isMeant(tex!)) ? { raw, tex: said } : null;
}

const LABEL = '(?:[ \\t]*\\{#([\\w:.-]+)\\})?';
const FORMS = [
  new RegExp(`^ {0,3}\\$\\$([\\s\\S]+?)\\$\\$${LABEL}[ \\t]*(?:\\n|$)`, 'u'),
  new RegExp(`^ {0,3}\\\\\\[([\\s\\S]+?)\\\\\\]${LABEL}[ \\t]*(?:\\n|$)`, 'u'),
  /^ {0,3}(\\begin\{(equation|align|gather|multline|alignat|eqnarray|displaymath|math)\*?\}[\s\S]+?\\end\{\2\*?\})[ \t]*(?:\n|$)/u,
];
/** One that stands on lines of its own. */
export function readDisplay(source: string): { raw: string; tex: string; label: string } | null {
  for (const [index, form] of FORMS.entries()) {
    const match = source.match(form);
    if (!match || (index < 2 && /\n[ \t]*\n/u.test(match[1]!.trim())) || (index === 1 && !isMeant(match[1]!))) continue;
    const { tex, label } = plainTex(match[1]!);
    if (tex) return { raw: match[0], tex, label: (index < 2 && match[2]) || label };
  }
  return null;
}

/** Without what LaTeX needs around a formula that stands by itself, and with the name it has there. */
export function plainTex(given: string): { tex: string; label: string } {
  let label = '';
  const tex = given.replace(/\\label\{([^{}]+)\}/gu, (_, name: string) => { label ||= name.trim(); return ''; })
    .replace(/\\(?:notag|nonumber)\b/gu, '')
    .replace(/\\(begin|end)\{(?:equation|displaymath|math)\*?\}/gu, '')
    .replace(/\\(begin|end)\{(?:align|eqnarray|alignat|multline)\*?\}(\{\d+\})?/gu, '\\$1{aligned}')
    .replace(/\\(begin|end)\{gather\*?\}/gu, '\\$1{gathered}')
    .split('\n').map((line) => line.trimEnd()).filter(Boolean).join('\n').trim();
  return { tex, label: label && placed(label, 'equation') };
}

/** The name of a place in a text, which begins with what kind of thing is there. */
export type Kind = 'figure' | 'table' | 'equation' | 'section';
export const SIGNS: Record<Kind, string> = { figure: 'fig', table: 'tbl', equation: 'eq', section: 'sec' };
const KINDS: Record<string, Kind> = { fig: 'figure', figure: 'figure', tbl: 'table', tab: 'table', table: 'table', eq: 'equation', eqn: 'equation', equation: 'equation', sec: 'section', section: 'section' };
export function placed(name: string, usual?: Kind): string {
  const [, sign, rest] = name.trim().match(/^([a-z]+):(.+)$/iu) ?? [];
  const kind = (sign && KINDS[sign.toLowerCase()]) || usual;
  return kind ? `${SIGNS[kind]}:${(sign && KINDS[sign.toLowerCase()] ? rest! : name).replace(/[^\p{L}\p{N}_:.-]+/gu, '-')}` : name.trim();
}
export const kindOf = (name: string): Kind | null => KINDS[name.match(/^([a-z]+):/u)?.[1] ?? ''] ?? null;
