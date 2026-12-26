// The rules that tests/model/escape.fst proves of what is written in place of the signs that mean something in
// HTML, XML and Typst, asked of each of our own. They are taken out of the files they stand in, which keep them to themselves.

import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const HTML = /&(?:amp|lt|gt|quot|#39);/gu;
const FEED = /&#(?:38|60|62|34);/gu;
const PLAIN: Record<string, string> = { '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&#39;': "'", '&#38;': '&', '&#60;': '<', '&#62;': '>', '&#34;': '"' };

const HERE: [file: string, name: string, kind: 'html' | 'either' | 'feed' | 'typst'][] = [
  ['packages/text/src/html.ts', 'escape', 'html'], ['packages/text/src/paper.ts', 'escape', 'html'], ['packages/typst/src/html.ts', 'escape', 'html'], ['packages/widgets/src/make.ts', 'escape', 'html'],
  ['packages/core/src/shared/caption.ts', 'escape', 'html'], ['packages/core/src/server/reader.ts', 'escape', 'html'], ['packages/core/src/shared/text/code.ts', 'safe', 'html'],
  ['packages/core/src/shared/blocks/safe.ts', 'escapeHtml', 'either'], ['packages/core/src/server/feed.ts', 'escape', 'feed'], ['packages/typst/src/write.ts', 'quoted', 'typst'],
];

function taken(file: string, name: string): (text: string) => string {
  const code = readFileSync(join(import.meta.dir, '..', file), 'utf8');
  const [said] = code.match(new RegExp(`^(?:export )?const ${name} = \\(text: string\\) => [^;]*(?:;[^\\n]*)?(?:\\n  [^\\n]*)*$`, 'mu')) ?? [];
  if (!said) throw new Error(`${file} has no ${name}`);
  const [entities = ''] = code.match(/^const ENTITIES.*$/mu) ?? [];
  const plain = new Bun.Transpiler({ loader: 'ts' }).transformSync(`${entities}\n${said.replace(/^export /u, '')}\nglobalThis.taken = ${name};`);
  return new Function(`const globalThis = {};\n${plain}\nreturn globalThis.taken;`)() as (text: string) => string;
}

// Each sign there is before and after each other, and what may be taken for a reference already.
const SIGNS = [...'&<>"\'\\ \n;#ax雨😀', '\u0000', '\u000B', '\u001F', '\uFFFE', '&amp;', '&#39;', '&#38;', '\\"'];
const TEXTS = ['', ...SIGNS, ...SIGNS.flatMap((one) => SIGNS.map((other) => one + other)), ...SIGNS.flatMap((one) => SIGNS.map((other) => `a${one}b${other}c`))];

for (const [file, name, kind] of HERE) {
  test(`${name} in ${file}`, () => {
    const say = taken(file, name);
    for (const text of TEXTS) {
      const said = say(text);
      if (kind === 'typst') {
        // Nothing ends it before its end, and what is read is the text, its lines in one.
        expect(said).toMatch(/^"(?:[^"\\]|\\["\\])*"$/u);
        expect(said.slice(1, -1).replace(/\\(["\\])/gu, '$1')).toBe(text.replace(/\s+/gu, ' '));
        continue;
      }
      const references = kind === 'feed' ? FEED : HTML;
      const rest = said.replace(references, '');
      expect([text, /[&<>"]/u.test(rest) || (kind === 'either' && rest.includes("'"))]).toEqual([text, false]);
      expect(said.replace(references, (one) => PLAIN[one]!)).toBe(kind === 'feed' ? text.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/gu, '') : text);
    }
  });
}
