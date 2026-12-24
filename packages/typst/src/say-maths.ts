// A formula of LaTeX's in the way Typst says it, for `write-maths.ts` and for
// whoever goes on writing one there.

import { symbolMap, tex2typst } from 'tex2typst';

const FUNCTIONS = ['frac', 'binom', 'sqrt', 'root', 'mat', 'vec', 'cases', 'op', 'upright', 'italic', 'bold', 'sans', 'mono', 'cal', 'scr', 'frak', 'bb', 'hat', 'tilde', 'macron', 'arrow', 'dot', 'dot.double', 'dot.triple', 'acute', 'grave', 'breve', 'caron', 'circle', 'overline', 'underline', 'overbrace', 'underbrace', 'overbracket', 'underbracket', 'limits', 'scripts', 'cancel', 'abs', 'norm', 'floor', 'ceil', 'lr', 'mid', 'display', 'inline', 'thin', 'med', 'thick', 'quad', 'wide', 'space', 'dif', 'delim', 'align', 'augment', 'arccos', 'arcsin', 'arctan', 'arg', 'cos', 'cosh', 'cot', 'coth', 'csc', 'csch', 'ctg', 'deg', 'det', 'dim', 'exp', 'gcd', 'lcm', 'hom', 'id', 'im', 'inf', 'ker', 'lg', 'lim', 'liminf', 'limsup', 'ln', 'log', 'max', 'min', 'mod', 'Pr', 'sec', 'sech', 'sin', 'sinc', 'sinh', 'sup', 'tan', 'tanh', 'tg', 'tr'];
let known: Set<string> | undefined;
const isKnown = (word: string) => (known ??= new Set([...FUNCTIONS, ...[...symbolMap.values()].filter((name) => /^[A-Za-z][\w.]*$/u.test(name))])).has(word);

/** A formula in LaTeX as somebody would write it in Typst. Null where that says something Typst does not know. */
export function typstOf(tex: string): string | null {
  if (tex.includes('"')) return null;
  try {
    // Lines and blanks say nothing in LaTeX, `x^10` raises only the 1 there, and `limits` goes around a sign and not behind it.
    const said = tex2typst(tex.replace(/(?<!\\)%.*$/gmu, '').replace(/\s+/gu, ' ').replace(/([_^]) ?(\d)(?=\d)/gu, '$1$2 ').replace(/\\(begin|end)\{(?:gathered|split)\}/gu, '\\$1{aligned}').replace(/\\[lr]Vert\b/gu, '\\|').replace(/\\[lr]vert\b/gu, '|')).trim().replace(/(\S+) limits(?=[_^])/gu, 'limits($1)').replace(/(\S+) nolimits(?=[_^])/gu, 'scripts($1)')
      .replace(/\bmiddle (\S+)/gu, 'mid($1)')
      // `f''` and `x'^2`, as one writes them.
      .replace(/\^\(((?:'\s?)+)([\p{L}\d]*)\)/gu, (_, primes: string, more: string) => primes.replace(/\s/gu, '') + (more && `^${more}`));
    const words = said.replace(/"(?:\\.|[^"\\])*"/gu, ' ').replace(/#(?:none|true|left|center|right|\d+)/gu, ' ').match(/\p{L}[\p{L}.]*\p{L}/gu) ?? [];
    // What is quoted stays as it is, and the rest may not leave the formula, or hang on nothing.
    return said && !/^[_^&]/u.test(said) && words.every(isKnown) && !/[$\n](?<!\\\$)|\/\/|\/\*|\\$|#(?!none|true|left|center|right|\d)(?<!\\#)/u.test(said.replace(/"(?:\\.|[^"\\])*"/gu, '')) ? said : null;
  } catch {
    return null;
  }
}
