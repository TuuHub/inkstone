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

/** The commands that have a character of their own. */
const LETTERS: Record<string, string> = Object.fromEntries((
  'alpha α beta β gamma γ delta δ epsilon ε varepsilon ε zeta ζ eta η theta θ vartheta ϑ iota ι kappa κ lambda λ mu μ nu ν xi ξ pi π rho ρ sigma σ tau τ upsilon υ phi φ varphi φ chi χ psi ψ omega ω '
  + 'Gamma Γ Delta Δ Theta Θ Lambda Λ Xi Ξ Pi Π Sigma Σ Phi Φ Psi Ψ Omega Ω '
  + 'times × cdot · div ÷ pm ± mp ∓ ast * star ⋆ circ ∘ approx ≈ sim ∼ simeq ≃ equiv ≡ propto ∝ ne ≠ neq ≠ le ≤ leq ≤ ge ≥ geq ≥ ll ≪ gg ≫ '
  + 'in ∈ notin ∉ subset ⊂ subseteq ⊆ cup ∪ cap ∩ emptyset ∅ forall ∀ exists ∃ neg ¬ land ∧ lor ∨ to → rightarrow → leftarrow ← Rightarrow ⇒ Leftrightarrow ⇔ implies ⇒ iff ⇔ mapsto ↦ '
  + 'sum ∑ prod ∏ int ∫ oint ∮ partial ∂ nabla ∇ infty ∞ hbar ℏ ell ℓ degree ° prime ′ dots … ldots … cdots … angle ∠ perp ⊥ parallel ∥ mid | vert | langle ⟨ rangle ⟩ lfloor ⌊ rfloor ⌋ lceil ⌈ rceil ⌉'
).split(' ').map((one, at, all) => (at % 2 ? [] : [one, all[at + 1]!])).filter((pair) => pair.length));
const NAMED = /\\(?:arg|cos|cosh|cot|csc|deg|det|dim|exp|gcd|inf|ker|lg|lim|ln|log|max|min|Pr|sec|sin|sinh|sup|tan|tanh)(?![a-zA-Z])/gu;
const HIGH = new Map([...'0123456789+-=()ni'].map((one, at) => [one, [...'⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ⁿⁱ'][at]!]));
const LOW = new Map([...'0123456789+-=()aehijklmnoprstuvx'].map((one, at) => [one, [...'₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎ₐₑₕᵢⱼₖₗₘₙₒₚᵣₛₜᵤᵥₓ'][at]!]));
const small = (sign: '^' | '_', text: string) => {
  const signs = sign === '^' ? HIGH : LOW;
  return [...text].every((one) => signs.has(one)) ? [...text].map((one) => signs.get(one)).join('') : `${sign === '^' ? '\u0003' : '\u0004'}${/^[\p{L}\p{N}]+$/u.test(text) ? text : `(${text})`}`;
};
const joined = (text: string) => (/^[\p{L}\p{N}\p{No}.√\u0003\u0004]*$/u.test(text.trim()) ? text.trim() : `(${text.trim()})`);
/**
 * A formula in a line of plain words, such as the first line of a text in a
 * list: `\tfrac{1}{2} \rho v^2` is `1/2 ρ v²`. An ellipsis for what cannot be
 * said in one line.
 */
export function saidMaths(tex: string): string {
  if (tex.length > 200) return '…';
  let text = tex.replace(/\\(?:left|right|[bB]ig+[lrm]?|displaystyle|textstyle|limits|nolimits)(?![a-zA-Z])\.?/gu, '').replace(/\\(?:[,:;!> ]|quad|qquad)|~/gu, ' ')
    .replace(NAMED, (name) => ` ${name.slice(1)} `).replace(/ (?=\s*[\^_])/gu, '').replace(/\\([{}])/gu, (_, brace: string) => (brace === '{' ? '\u0001' : '\u0002'));
  text = text.replace(/\\([a-zA-Z]+)(?![a-zA-Z])/gu, (command, name: string) => LETTERS[name] ?? command);
  // From the inside out: what is left of a group has no braces.
  for (let before = ''; before !== text;) {
    before = text;
    text = text.replace(/([\^_])\s*(?:\{([^{}]*)\}|([^\s{}\\^_]))/gu, (_, sign: '^' | '_', group: string | undefined, one: string | undefined) => small(sign, (group ?? one)!.trim()))
      .replace(/\\(?:text|textbf|textit|textrm|math[a-z]+|operatorname|boldsymbol|bm|bar|hat|tilde|vec|dot|overline|underline)\*?\s*\{([^{}]*)\}/gu, '$1')
      .replace(/\\[dtc]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/gu, (_, over: string, under: string) => `${joined(over)}/${joined(under)}`)
      .replace(/\\[dt]?frac\s*(\d)\s*(\d)/gu, '$1/$2')
      .replace(/\\sqrt\s*\{([^{}]*)\}/gu, (_, root: string) => `√${/^(?:[\d.]+|\p{L}[\p{Lm}\p{No}]*)$/u.test(root.trim()) ? root.trim() : `(${root.trim()})`}`)
      .replace(/(?<![\^_]\s*|\\[a-zA-Z]*\s*(?:\[[^\]]*\])?(?:\{[^{}]*\})?)\{([^{}\\]*)\}/gu, '$1');
  }
  if (/[\\{}&]/u.test(text)) return '…';
  return text.replace(/\u0001/gu, '{').replace(/\u0002/gu, '}').replace(/\u0003∘|\u0003\(∘\)/gu, '°').replace(/\u0003/gu, '^').replace(/\u0004/gu, '_').replace(/\s+/gu, ' ').trim();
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
