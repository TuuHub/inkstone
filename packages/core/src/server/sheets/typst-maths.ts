// A formula for Typst. It is said the way somebody would write it there, where
// every word in it is known; one with anything else in it is put together from
// what the page draws, so that whatever can be read on a page can be printed.

import { symbolMap, tex2typst } from 'tex2typst';

import { attr, byTag, has, isElement, wordsOf, type Element } from './plain.ts';

const FUNCTIONS = ['frac', 'binom', 'sqrt', 'root', 'mat', 'vec', 'cases', 'op', 'upright', 'italic', 'bold', 'sans', 'mono', 'cal', 'scr', 'frak', 'bb', 'hat', 'tilde', 'macron', 'arrow', 'dot', 'dot.double', 'dot.triple', 'acute', 'grave', 'breve', 'caron', 'circle', 'overline', 'underline', 'overbrace', 'underbrace', 'overbracket', 'underbracket', 'limits', 'scripts', 'cancel', 'abs', 'norm', 'floor', 'ceil', 'lr', 'mid', 'display', 'inline', 'thin', 'med', 'thick', 'quad', 'wide', 'space', 'dif', 'delim', 'align', 'augment', 'arccos', 'arcsin', 'arctan', 'arg', 'cos', 'cosh', 'cot', 'coth', 'csc', 'csch', 'ctg', 'deg', 'det', 'dim', 'exp', 'gcd', 'lcm', 'hom', 'id', 'im', 'inf', 'ker', 'lg', 'lim', 'liminf', 'limsup', 'ln', 'log', 'max', 'min', 'mod', 'Pr', 'sec', 'sech', 'sin', 'sinc', 'sinh', 'sup', 'tan', 'tanh', 'tg', 'tr'];
let known: Set<string> | undefined;
const isKnown = (word: string) => (known ??= new Set([...FUNCTIONS, ...[...symbolMap.values()].filter((name) => /^[A-Za-z][\w.]*$/u.test(name))])).has(word);

/** As it would be written by hand. Null where that says something Typst does not know. */
function byHand(tex: string): string | null {
  if (tex.includes('"')) return null;
  try {
    const said = tex2typst(tex.replace(/\\(begin|end)\{gathered\}/gu, '\\$1{aligned}').replace(/\\[lr]Vert\b/gu, '\\|').replace(/\\[lr]vert\b/gu, '|')).trim();
    const words = said.replace(/"(?:\\.|[^"\\])*"/gu, ' ').replace(/#(?:none|left|center|right|\d+)/gu, ' ').match(/\p{L}[\p{L}.]*\p{L}/gu) ?? [];
    // What is quoted stays as it is, and the rest may not leave the formula, or hang on nothing.
    return said && !/^[_^&]/u.test(said) && words.every(isKnown) && !/[$\n](?<!\\\$)|\/\/|\/\*|\\$|#(?!none|left|center|right|\d)(?<!\\#)/u.test(said.replace(/"(?:\\.|[^"\\])*"/gu, '')) ? said : null;
  } catch {
    return null;
  }
}

const quoted = (text: string) => JSON.stringify(text).replace(/\\u([\da-f]{4})/giu, '\\u{$1}');
const sign = (text: string) => [...text].map((letter) => (/[\s\w\p{Script=Greek}\p{Script=Han}]/u.test(letter) || letter.codePointAt(0)! > 0x2000 ? letter : `\\${letter}`)).join('');

const OVER: Record<string, string> = { ˆ: 'hat', '^': 'hat', '~': 'tilde', '˜': 'tilde', '‾': 'overline', ˉ: 'macron', '¯': 'macron', '→': 'arrow', '⃗': 'arrow', '˙': 'dot', '¨': 'dot.double', '´': 'acute', '`': 'grave', '˘': 'breve', ˇ: 'caron', '⏞': 'overbrace', '⎴': 'overbracket' };
const UNDER: Record<string, string> = { '⏟': 'underbrace', '⎵': 'underbracket', '_': 'underline', '‾': 'underline', '̲': 'underline' };

/** From MathML. */
function drawn(element: Element): string {
  const parts = element.childNodes.filter(isElement);
  const row = (all = parts) => all.map(drawn).filter(Boolean).join(' ');
  const of = (index: number) => (parts[index] ? drawn(parts[index]) : '') || '""';
  const words = wordsOf(element).trim();
  switch (element.tagName) {
    case 'annotation': case 'annotation-xml': case 'mphantom': return '';
    case 'mi': return !words ? '' : [...words].length > 1 ? `op(${quoted(words)})` : sign(words);
    case 'mn': return /^\d+(?:\.\d+)?$/u.test(words) ? words : quoted(words);
    case 'mtext': return words || wordsOf(element) ? quoted(wordsOf(element).replace(/\u00A0/gu, ' ')) : '';
    case 'mo': return !words || /^[\u2061-\u2064]$/u.test(words) ? '' : sign(words);
    case 'mspace': { const width = Number.parseFloat(attr(element, 'width')); return width >= 1.5 ? 'wide' : width >= 0.9 ? 'quad' : width >= 0.25 ? 'thick' : width > 0.1 ? 'thin' : ''; }
    case 'mfrac': return attr(element, 'linethickness').startsWith('0') ? `mat(delim: #none, ${of(0)}; ${of(1)})` : `frac(${of(0)}, ${of(1)})`;
    case 'msqrt': return `sqrt(${row()})`;
    case 'mroot': return `root(${of(1)}, ${of(0)})`;
    case 'msub': return `${held(of(0))}_(${of(1)})`;
    case 'msup': return `${held(of(0))}^(${of(1)})`;
    case 'msubsup': return `${held(of(0))}_(${of(1)})^(${of(2)})`;
    case 'mover': { const mark = OVER[wordsOf(parts[1]!).trim()]; return mark ? `${mark}(${of(0)})` : `limits(${of(0)})^(${of(1)})`; }
    case 'munder': {
      const mark = UNDER[wordsOf(parts[1]!).trim()];
      if (mark) return `${mark}(${of(0)})`;
      return `limits(${of(0)})_(${of(1)})`;
    }
    case 'munderover': return `limits(${of(0)})_(${of(1)})^(${of(2)})`;
    case 'mtable': {
      const rows = parts.map((line) => line.childNodes.filter(isElement));
      // The number somebody gave it by hand.
      const [first] = parts;
      if (first && has(first, 'tml-tageqn')) return `${rows[0]!.map(drawn).filter(Boolean).join(' quad ')}`;
      const cells = rows.map((line) => line.map((cell) => cell.childNodes.filter(isElement).map(drawn).filter(Boolean).join(' ')));
      if (rows[0]?.[0] && has(rows[0][0], 'tml-right')) return cells.map((line) => line.join(' & ')).join(' \\ ');
      const side = rows[0]?.[0] && has(rows[0][0], 'tml-left') ? 'left' : 'center';
      return `mat(delim: #none, align: #${side}, ${cells.map((line) => line.map((cell) => cell || '""').join(', ')).join('; ')})`;
    }
    case 'mrow': case 'mpadded': case 'mstyle': case 'semantics': case 'math': case 'merror': {
      const [from, to] = [parts[0], parts.at(-1)];
      const grows = (one?: Element) => one?.tagName === 'mo' && attr(one, 'stretchy') === 'true' && attr(one, 'fence') === 'true';
      const inside = parts.length > 1 && (grows(from) || grows(to)) ? `lr(${row()})` : row();
      return /border:\s*1px/u.test(attr(element, 'style')) ? `#box(stroke: .5pt, inset: 3pt, $${inside}$)` : inside;
    }
    default: return row();
  }
}
const held = (said: string) => (!said.replace(/""/gu, '').trim() ? '""' : /^(?:[^\s\\]|\d+|\w+\([^()]*\))$/u.test(said) ? said : `lr(${said})`);

/** A `<math>` as Typst says it, without the dollar signs around it. */
export function mathsOf(math: Element): string {
  const tex = byTag(math, 'annotation');
  return (tex && byHand(wordsOf(tex))) || drawn(math) || '""';
}
