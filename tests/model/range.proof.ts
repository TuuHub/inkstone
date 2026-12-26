// Which part of a file is served for a Range header: `answerWith` in files.ts, and
// what `BoundBucket.read` in edge.ts asks of R2 for it, for every size and every number.
//
// The lines that reckon are taken out of the two files each time this runs, and put into
// a function that LemmaScript can read, with names for what the header said. So a change
// to them is what is proved, and a change to their shape stops this.
//
// Proved: what is served lies inside the file; the length said is that of what is asked of
// R2, and R2 has that much there; no range is the whole file; `-n` is the last n; `a-` is
// all from a; refused exactly when nothing of the file is asked for, or the end stands before
// the beginning.
// Bounds: none; numbers are integers here. Not here: the pattern that reads the header,
// and that a number past 2^53 is not exact in the code (tests/media.test.ts has both).

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { Proof } from '../models.ts';

const FILES = 'packages/core/src/server/files.ts';
const code = readFileSync(join(import.meta.dirname, '../..', FILES), 'utf8');
const edge = readFileSync(join(import.meta.dirname, '../..', 'packages/core/src/server/edge.ts'), 'utf8');
const found = (text: string, pattern: RegExp): string => {
  const one = pattern.exec(text)?.[1];
  if (one === undefined) throw new Error(`the code is not of this shape any more: ${pattern}`);
  return one;
};
const line = (pattern: RegExp) => found(code, pattern).replaceAll('asked?.[1]', 'hasFrom').replaceAll('Number(asked[1])', 'first').replaceAll('Number(asked[2])', 'last').replaceAll('asked[2]', 'hasTo');
const from = line(/\n  const from = (.*);\n/u);
const to = line(/\n  const to = (.*);\n/u);
const refused = line(/\n  if \((.*)\) return new Response\(null, \{ status: 416/u);
const said = line(/'Content-Length': String\((.*?)\), \.\.\./u);
const offset = found(edge, /range: \{ offset: (.*?), length: /u);
const length = found(edge, /range: \{ offset: .*?, length: (.*?) \} \}/u);
const fixed = found(edge, /return found && measured\(found\.body, part \? (.*) : found\.size\);/u);

export default {
  from: FILES,
  edits: [{
    right: code,
    wrong: `//@ verify
function partOf(size: number, asked: boolean, hasFrom: boolean, first: number, hasTo: boolean, last: number): number[] {
  //@ requires size >= 0 && first >= 0 && last >= 0
  const from = ${from};
  const to = ${to};
  if (${refused}) {
    return [];
  }
  return [from, to, ${said}];
}
//@ verify
function askedOfR2(part: number[]): number[] {
  //@ requires part.length === 3
  return [${offset}, ${length}, ${fixed}];
}
`,
  }],
  lemmas: `
// What R2 hands over for \`{ offset, length }\` of an object of this size.
function Given(size: int, offset: int, length: int): int { if offset + length <= size then length else size - offset }

lemma WhatIsServedLiesInside(size: nat, hasFrom: bool, first: nat, hasTo: bool, last: nat)
  requires hasFrom || hasTo
  ensures var r := partOf(size, true, hasFrom, first, hasTo, last);
    r != [] ==> |r| == 3 && 0 <= r[0] <= r[1] < size // ServedInside
{}

lemma TheLengthsAgree(size: nat, hasFrom: bool, first: nat, hasTo: bool, last: nat)
  requires hasFrom || hasTo
  ensures var r := partOf(size, true, hasFrom, first, hasTo, last);
    r != [] ==> (WhatIsServedLiesInside(size, hasFrom, first, hasTo, last);
      var q := askedOfR2(r);
      q[0] == r[0] && q[1] == r[2] && q[2] == r[2] && r[2] == r[1] - r[0] + 1 && r[2] >= 1 && Given(size, q[0], q[1]) == q[2]) // LengthsAgree
{ WhatIsServedLiesInside(size, hasFrom, first, hasTo, last); }

lemma NoRangeIsTheWholeFile(size: nat)
  ensures partOf(size, false, false, 0, false, 0) == [0, size - 1, size] // WholeFile
{}

lemma ASuffixIsTheLast(size: nat, last: nat)
  requires size > 0 && last > 0
  ensures partOf(size, true, false, 0, true, last) == (if last < size then [size - last, size - 1, last] else [0, size - 1, size]) // SuffixIsTheLast
{}

lemma AnOpenRangeGoesToTheEnd(size: nat, first: nat)
  requires first < size
  ensures partOf(size, true, true, first, false, 0) == [first, size - 1, size - first] // OpenGoesToTheEnd
{}

lemma AClosedRangeStopsAtTheEnd(size: nat, first: nat, last: nat)
  requires first < size && first <= last
  ensures var end := if last < size then last else size - 1;
    partOf(size, true, true, first, true, last) == [first, end, end - first + 1] // ClosedStopsAtTheEnd
{}

lemma RefusedExactlyWhenThereIsNothing(size: nat, hasFrom: bool, first: nat, hasTo: bool, last: nat)
  requires hasFrom || hasTo
  ensures partOf(size, true, hasFrom, first, hasTo, last) == [] <==>
    (hasFrom && (first >= size || (hasTo && last < first))) || (!hasFrom && (last == 0 || size == 0)) // RefusedRightly
{}
`,
} satisfies Proof;
