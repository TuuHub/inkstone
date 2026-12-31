// A formula of Typst's in the way LaTeX says it.

import { symbolMap } from 'tex2typst';

/** In Typst the parts of a name after the first can stand in any order. */
const sorted = (name: string) => { const [first, ...more] = name.split('.'); return [first, ...more.sort()].join('.'); };
let names: Map<string, string> | undefined;
const nameOf = (name: string): string | undefined => {
  if (!names) {
    names = new Map();
    for (const [tex, typst] of symbolMap) if (/^[a-z]+$/iu.test(tex) && /^[a-z]/iu.test(typst) && !names.has(sorted(typst))) names.set(sorted(typst), `\\${tex}`);
    for (const [typst, tex] of Object.entries(USUAL)) names.set(sorted(typst), tex);
  }
  return names.get(sorted(name));
};
/** Where LaTeX has several, or a function has the name. */
const USUAL: Record<string, string> = {
  'arrow.r': '\\to', arrow: '\\to', 'arrow.r.double': '\\Rightarrow', 'arrow.l': '\\leftarrow', 'arrow.l.r': '\\leftrightarrow', 'arrow.l.r.double': '\\Leftrightarrow', 'arrow.r.bar': '\\mapsto', 'arrow.r.long': '\\longrightarrow', epsilon: '\\varepsilon', 'epsilon.alt': '\\epsilon', phi: '\\varphi', 'phi.alt': '\\phi',
  'dots.h': '\\ldots', dots: '\\ldots', 'dots.h.c': '\\cdots', 'dots.c': '\\cdots', 'dots.v': '\\vdots', dot: '\\cdot', 'dot.op': '\\cdot', 'dot.c': '\\cdot', times: '\\times', plus: '+', minus: '-', eq: '=', lt: '<', gt: '>', 'eq.not': '\\neq', 'lt.eq': '\\leq', 'gt.eq': '\\geq',
  'angle.l': '\\langle', 'angle.r': '\\rangle', 'chevron.l': '\\langle', 'chevron.r': '\\rangle', bar: '|', 'bar.v': '|', 'bar.v.double': '\\|', 'paren.l': '(', 'paren.r': ')', 'bracket.l': '[', 'bracket.r': ']', 'brace.l': '\\{', 'brace.r': '\\}', comma: ',', colon: ':', semi: ';', slash: '/', 'plus.minus': '\\pm', 'minus.plus': '\\mp',
  oo: '\\infty', infinity: '\\infty', diff: '\\partial', partial: '\\partial', nothing: '\\emptyset', emptyset: '\\emptyset', without: '\\setminus', approx: '\\approx', prop: '\\propto', degree: '^\\circ', percent: '\\%', dif: '\\mathrm{d}', Dif: '\\mathrm{D}', prime: '\\prime', hash: '\\#', dollar: '\\$', planck: '\\hbar', 'planck.reduce': '\\hbar', union: '\\cup', sect: '\\cap', inter: '\\cap', 'union.big': '\\bigcup', 'sect.big': '\\bigcap', 'inter.big': '\\bigcap', tilde: '\\sim', 'tilde.op': '\\sim', ell: '\\ell',
  integral: '\\int', 'integral.double': '\\iint', 'integral.triple': '\\iiint', 'integral.cont': '\\oint', sum: '\\sum', product: '\\prod', mod: '\\bmod', quad: '\\quad', wide: '\\qquad', thin: '\\,', med: '\\:', thick: '\\;', space: '\\ ', limsup: '\\limsup', liminf: '\\liminf',
  prod: '\\prod', top: '\\top', gradient: '\\nabla', laplace: '\\Delta', 'planck.bar': '\\hbar', aleph: '\\aleph', beth: '\\beth', 'kappa.alt': '\\varkappa', ohm: '\\Omega', angstrom: '\\AA',
  'plus.circle': '\\oplus', 'plus.o': '\\oplus', 'minus.o': '\\ominus', 'times.o': '\\otimes', 'times.circle': '\\otimes', 'dot.o': '\\odot', 'dot.circle': '\\odot', ast: '\\ast', 'ast.op': '\\ast', star: '\\star', 'star.op': '\\star', compose: '\\circ', convolve: '\\ast', xor: '\\oplus', tack: '\\vdash',
  'angle.right': '∟', square: '\\square', 'square.stroked': '\\square', 'square.filled': '\\blacksquare', 'circle.stroked': '\\bigcirc', 'circle.filled': '●', 'circle.stroked.tiny': '\\circ', 'triangle.filled.t': '\\blacktriangle', 'diamond.stroked': '\\Diamond', 'diamond.filled': '◆', 'star.stroked': '☆', 'star.filled': '\\bigstar', lozenge: '\\lozenge',
  'equiv.not': '\\not\\equiv', 'approx.not': '\\not\\approx', 'tilde.eq.not': '\\not\\simeq', 'in.rev.not': '\\not\\ni', 'arrow.r.double.bar': '⤇', 'arrow.t.bar': '↥', 'arrow.b.bar': '↧', 'arrow.r.dashed': '\\dashrightarrow', 'arrow.l.dashed': '\\dashleftarrow', 'arrow.ccw': '↺', 'arrow.cw': '↻', 'arrow.r.open': '⇾',
  'dots.up': '⋰', 'dots.l': '\\ldots', excl: '!', quest: '?', amp: '\\&', at: '@', hyph: '\\text{-}', 'dash.en': '\\text{–}', 'dash.em': '\\text{—}',
};
const OPERATORS = /^(?:arccos|arcsin|arctan|arg|cosh?|coth?|csc|deg|det|dim|exp|gcd|hom|inf|ker|lg|lim|liminf|limsup|ln|log|max|min|Pr|sec|sinh?|sup|tanh?)$/u;
const OTHER_OPERATORS = /^(?:lcm|id|im|tr|sech|csch|sinc|ctg|tg)$/u;
const SHORT: [string, string][] = [['<==>', '\\Longleftrightarrow'], ['|->', '\\mapsto'], ['<->', '\\leftrightarrow'], ['<=>', '\\Leftrightarrow'], ['-->', '\\longrightarrow'], ['==>', '\\Longrightarrow'], ['...', '\\ldots'], ['~~>', '\\rightsquigarrow'], ['->', '\\to'], ['=>', '\\Rightarrow'], ['<-', '\\leftarrow'], ['<=', '\\leq'], ['>=', '\\geq'], ['!=', '\\neq'], [':=', ':='], ['<<', '\\ll'], ['>>', '\\gg'], ['~>', '\\rightsquigarrow'], ['||', '\\|'], ['[|', '\\llbracket'], ['|]', '\\rrbracket'], ['*', '\\ast'], ['~', '\\sim']];
/** What is written over, under or as another letter, with one thing in it. */
const ONE: Record<string, string> = {
  hat: '\\hat', tilde: '\\tilde', macron: '\\bar', dot: '\\dot', 'dot.double': '\\ddot', 'dot.triple': '\\dddot', acute: '\\acute', grave: '\\grave', breve: '\\breve', caron: '\\check', arrow: '\\vec', circle: '\\mathring', overline: '\\overline', underline: '\\underline', cancel: '\\cancel', sqrt: '\\sqrt',
  bold: '\\boldsymbol', upright: '\\mathrm', italic: '\\mathit', serif: '\\mathrm', sans: '\\mathsf', mono: '\\mathtt', cal: '\\mathcal', scr: '\\mathscr', frak: '\\mathfrak', bb: '\\mathbb', class: '', stretch: '', overbracket: '\\overbracket', underbracket: '\\underbracket',
};
const OPEN: Record<string, string> = { '(': '(', '[': '[', '{': '\\{' };
const CLOSED: Record<string, string> = { ')': ')', ']': ']', '}': '\\}' };
const ENVIRONMENT: Record<string, string> = { '(': 'pmatrix', '[': 'bmatrix', '{': 'Bmatrix', '|': 'vmatrix', '||': 'Vmatrix' };
const words = (text: string) => text.replace(/[\\{}$%&#_^~]/gu, (sign) => ({ '\\': '\\backslash ', '^': '\\^{}', '~': '\\~{}' }[sign] ?? `\\${sign}`));

/** Between lines that stand under a sign, until the rest is read. */
const LINE = '\uE000';
const FIRST = /^(?:[([|]|\\[{|]|\\(?:langle|lfloor|lceil)(?![a-z]))/u;
const LAST = /(?:[)\]|]|\\[}|]|\\(?:rangle|rfloor|rceil))$/u;
/** Brackets as high as what is in them. One may be missing: `x|` in `lr`. */
function tall(tex: string): string {
  if (tex.startsWith('\\left')) return tex;
  const [first, last] = [FIRST.exec(tex)?.[0], LAST.exec(tex)?.[0]];
  if (first && last && tex.length > first.length + last.length) return `\\left${first} ${tex.slice(first.length, -last.length).trim()} \\right${last}`;
  const count = (sign: RegExp) => tex.match(sign)?.length ?? 0;
  const [opened, closed] = [count(/[([]|\\(?:\{|langle|lfloor|lceil)/gu), count(/[)\]]|\\(?:\}|rangle|rfloor|rceil)/gu)];
  const odd = count(/\|/gu) % 2 === 1;
  if (last && (last.endsWith('|') ? odd : closed > opened)) return `\\left. ${tex.slice(0, -last.length).trim()} \\right${last}`;
  if (first && (first.endsWith('|') ? odd : opened > closed)) return `\\left${first} ${tex.slice(first.length).trim()} \\right.`;
  return tex;
}
const held = (tex: string) => (/^[\p{L}\p{N}]$/u.test(tex) ? tex : `{${tex}}`);

interface Part { tex: string; /** Without the brackets it stood in, which a fraction or a raised part leaves off. */ bare?: string }
interface Given { all: string[][]; named: Record<string, string>; raw: string[] }

class Maths {
  private at = 0;
  constructor(private text: string, private know: (name: string) => string | undefined) {}
  private get next() { return this.text[this.at] ?? ''; }
  private takes(pattern: RegExp): string | null {
    pattern.lastIndex = this.at;
    const found = pattern.exec(this.text)?.[0] ?? null;
    if (found !== null) this.at += found.length;
    return found;
  }

  private gap(): boolean {
    const start = this.at;
    while (this.at < this.text.length) {
      this.takes(/\s+/uy);
      if (this.takes(/\/\/[^\n]*/uy)) continue;
      if (!this.text.startsWith('/*', this.at)) break;
      const end = this.text.indexOf('*/', this.at + 2);
      this.at = end < 0 ? this.text.length : end + 2;
    }
    return this.at > start;
  }

  /** As far as one of these signs. */
  row(ends = ''): string {
    const all: string[] = [];
    let part: Part | null = null;
    const settle = (): void => { if (part) all.push(part.tex); part = null; };
    while (this.at < this.text.length) {
      const gap = this.gap();
      if (!this.next || ends.includes(this.next)) break;
      if (this.next === '/' && part) {
        this.at += 1;
        this.takes(/\s+/uy);
        const over: Part = part;
        const under = this.whole(ends);
        part = { tex: `\\frac{${over.bare ?? over.tex}}{${under.bare ?? under.tex}}` };
        continue;
      }
      settle();
      if (this.takes(/\\(?=\s|$)/uy) !== null) { all.push('\\\\'); continue; }
      if (this.takes(/&/uy) !== null) { all.push('&'); continue; }
      const isText = this.next === '"';
      const isDif = /(?:dif|Dif)(?![\p{L}\p{N}.])/uy;
      isDif.lastIndex = this.at;
      // It stands a little apart from what comes before it.
      if (all.length && all.at(-1) !== '&' && isDif.test(this.text)) all.push('\\,');
      part = this.whole(ends);
      // Words keep the space around them.
      if (isText && part.tex.startsWith('\\text{')) part.tex = `\\text{${gap && all.length ? ' ' : ''}${part.tex.slice(6, -1)}${/^\s+(?=[^\s])/u.test(this.text.slice(this.at)) ? ' ' : ''}}`;
    }
    settle();
    return all.join(' ').replace(/\s+/gu, ' ').trim();
  }

  /** One thing with what is raised or lowered at it. */
  private whole(ends: string): Part {
    let base = this.one(ends);
    // `f(x)` and `sin(x)` are one, over or under a line.
    if (/^(?:[a-z]|\\[a-z]+|\\mathrm\{\w+\}|\\operatorname\{\w+\})$/iu.test(base.tex) && this.next === '(' && !ends.includes('(')) base = { tex: base.tex + this.one(ends).tex };
    let marks = '';
    let low: string | null = null;
    let high: string | null = null;
    for (;;) {
      if (this.next === "'") { marks += this.takes(/'+/uy)!; continue; }
      const before = this.at;
      this.takes(/\s+/uy);
      const sign = this.takes(/[_^]/uy);
      if (!sign) { this.at = before; break; }
      this.takes(/\s+/uy);
      const { tex, bare } = this.one(ends);
      const said = (bare ?? tex).replace(/^(?!.*\\begin)(.*\\\\.*)$/su, (lines) => `\\substack{${lines.replaceAll('\\\\', LINE)}}`);
      if (sign === '_') low = said; else high = said;
    }
    if (!marks && low === null && high === null) return base;
    return { tex: `${base.tex}${marks}${low === null ? '' : `_${held(low)}`}${high === null ? '' : `^${held(high)}`}` };
  }

  private one(ends: string): Part {
    const { next } = this;
    if (next === "'") return { tex: this.takes(/'+/uy)!.replaceAll("'", '\\prime ').trim() };
    if (next === '"') {
      const said = this.takes(/"(?:\\.|[^"\\])*"?/suy)!;
      return { tex: `\\text{${words(said.replace(/^"|"$/gu, '').replace(/\\(.)/gsu, '$1'))}}` };
    }
    if (next === '\\') { this.at += 1; const sign = this.takes(/[\s\S]/uy) ?? ''; return { tex: /[{}$%&#_|]/u.test(sign) ? `\\${sign}` : sign }; }
    if (next === '#') {
      this.at += 1;
      const name = this.takes(/[\p{L}_][\p{L}\p{N}_.-]*/uy) ?? '';
      if (this.next === '(') { const { raw } = this.given(); return { tex: `\\text{${words(raw.join(' ').replace(/^["[]|["\]]$/gu, ''))}}` }; }
      return { tex: this.know(name) ?? (nameOf(name.replace(/^sym\./u, '')) || (name ? `\\text{${words(name)}}` : '\\#')) };
    }
    for (const [sign, tex] of SHORT) if (this.text.startsWith(sign, this.at)) { this.at += sign.length; return { tex }; }
    if (OPEN[next]) {
      this.at += 1;
      const inside = this.row(')]}');
      const end = CLOSED[this.next] ?? '';
      this.at += 1;
      const tall = /\\(?:frac|sum|int|prod|begin|binom)/u.test(inside);
      return { tex: end ? (tall ? `\\left${OPEN[next]} ${inside} \\right${end}` : `${OPEN[next]}${inside}${end}`) : `${OPEN[next]}${inside}`, ...(next === '(' && end === ')' ? { bare: inside } : {}) };
    }
    const number = this.takes(/\d+(?:\.\d+)?/uy);
    if (number) return { tex: number };
    const word = this.takes(/\p{L}[\p{L}\p{N}]*(?:\.\p{L}[\p{L}\p{N}]*)*/uy);
    if (word) return this.word(word, ends);
    const sign = this.takes(/[\s\S]/uy) ?? '';
    return { tex: /[{}$%&#_]/u.test(sign) ? `\\${sign}` : sign };
  }

  private word(word: string, _ends: string): Part {
    // A letter by itself is that letter, whatever comes after it.
    if ([...word].length === 1) return { tex: word };
    if (this.next === '(') { const made = this.call(word); if (made !== null) return { tex: made }; }
    if (/^([A-Z])\1$/u.test(word)) return { tex: `\\mathbb{${word[0]}}` };
    if (OPERATORS.test(word)) return { tex: `\\${word}` };
    if (OTHER_OPERATORS.test(word)) return { tex: `\\operatorname{${word}}` };
    const known = this.know(word) ?? nameOf(word);
    if (known) return { tex: known };
    // Letters of another writing stand side by side.
    return { tex: /^[a-z\d.]+$/iu.test(word) ? `\\mathrm{${word}}` : word };
  }

  /** What stands in the brackets of a function: rows of parts, and those with a name. */
  private given(): Given {
    this.at += 1;
    const given: Given = { all: [[]], named: {}, raw: [] };
    while (this.at < this.text.length) {
      this.takes(/\s+/uy);
      const named = /^([a-z][\w-]*)\s*:(?!=)\s*/u.exec(this.text.slice(this.at));
      if (named) {
        this.at += named[0].length;
        const from = this.at;
        this.row(',;)');
        given.named[named[1]!] = this.text.slice(from, this.at).trim();
      } else {
        const from = this.at;
        const said = this.row(',;)');
        if (this.at > from) { given.all.at(-1)!.push(said); given.raw.push(this.text.slice(from, this.at).trim()); }
      }
      const end = this.takes(/[,;)]/uy);
      if (end === ';') given.all.push([]);
      if (end !== ',' && end !== ';') break;
    }
    if (given.all.length > 1 && !given.all.at(-1)!.length) given.all.pop();
    return given;
  }

  private call(name: string): string | null {
    const from = this.at;
    const make = (): string | null => {
      const { all, named, raw } = this.given();
      const [one = '', two = '', ...more] = all[0]!;
      const delim = (named.delim ?? '').replace(/^#/u, '').replace(/^["(]+|["),]+$/gu, '');
      switch (name) {
        case 'frac': return `\\frac{${one}}{${two}}`;
        case 'binom': return `\\binom{${one}}{${[two, ...more].join(', ')}}`;
        case 'root': return two ? `\\sqrt[${one}]{${two}}` : `\\sqrt{${one}}`;
        case 'abs': return `\\left| ${one} \\right|`;
        case 'norm': return `\\left\\| ${one} \\right\\|`;
        case 'floor': return `\\left\\lfloor ${one} \\right\\rfloor`;
        case 'ceil': return `\\left\\lceil ${one} \\right\\rceil`;
        case 'round': return `\\left\\lfloor ${one} \\right\\rceil`;
        case 'lr': return tall(all.map((row) => row.join(' , ')).join(' ; '));
        case 'mid': return `\\mid`;
        case 'op': return `\\operatorname${named.limits === '#true' ? '*' : ''}{${one.replace(/^\\text\{(.*)\}$/su, '$1')}}`;
        case 'text': return one;
        case 'limits': case 'scripts': return `${/^\\[a-z]+$/iu.test(one) ? one : `\\mathop{${one}}`}\\${name === 'limits' ? 'limits' : 'nolimits'}`;
        case 'display': return `\\displaystyle ${one}`;
        case 'inline': return `\\textstyle ${one}`;
        case 'accent': return `${ONE[raw[1]?.replace(/^[a-z.]+\.(?=[a-z])/u, '') ?? ''] || ({ '->': '\\vec', '^': '\\hat', '~': '\\tilde' }[raw[1] ?? ''] ?? '\\vec')}{${one}}`;
        case 'attach': return `${one}${named.b ? `_{${this.other(named.b)}}` : ''}${named.t ? `^{${this.other(named.t)}}` : ''}`;
        case 'overbrace': return `\\overbrace{${one}}${two ? `^{${two}}` : ''}`;
        case 'underbrace': return `\\underbrace{${one}}${two ? `_{${two}}` : ''}`;
        case 'vec': case 'mat': {
          const rows = name === 'vec' ? all[0]!.map((part) => [part]) : all;
          const kind = named.delim === '#none' ? 'matrix' : ENVIRONMENT[delim[0] === '|' ? delim : delim[0] ?? '('] ?? 'pmatrix';
          return `\\begin{${kind}} ${rows.map((row) => row.join(' & ')).join(' \\\\ ')} \\end{${kind}}`;
        }
        case 'cases': return `\\begin{cases} ${all.flat().join(' \\\\ ')} \\end{cases}`;
        case 'ket': return `\\left| ${one} \\right\\rangle`;
        case 'bra': return `\\left\\langle ${one} \\right|`;
        default: return null;
      }
    };
    const made = make();
    if (made !== null) return made;
    this.at = from;
    if (!(name in ONE)) return null;
    const { all } = this.given();
    const said = all.map((row) => row.join(', ')).join('; ');
    // LaTeX has one word for both, in either order.
    const both = name === 'upright' ? /^\\boldsymbol\{([^{}]*)\}$/u.exec(said) : name === 'bold' ? /^\\mathrm\{([^{}]*)\}$/u.exec(said) : null;
    if (both) return `\\mathbf{${both[1]}}`;
    return ONE[name] ? `${ONE[name]}{${said}}` : said;
  }
  private other(text: string): string { return new Maths(text, this.know).row(); }
}

/** `know`: what a name in the document stands for. */
export function texOf(typst: string, know: (name: string) => string | undefined = () => undefined): string {
  const tex = new Maths(typst.trim(), know).row();
  // Matrix rows and columns already have their own alignment.
  let depth = 0;
  let aligned = false;
  for (const [sign] of tex.matchAll(/\\begin\{\w+\}|\\end\{\w+\}|\\\\|\\&|&/gu)) {
    if (sign.startsWith('\\begin')) depth += 1;
    else if (sign.startsWith('\\end')) depth = Math.max(0, depth - 1);
    else if (!depth && sign !== '\\&') { aligned = true; break; }
  }
  const whole = aligned ? `\\begin{aligned} ${tex} \\end{aligned}` : tex;
  return whole.replaceAll(LINE, '\\\\');
}
