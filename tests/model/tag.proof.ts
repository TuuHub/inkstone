// Where a tag ends, in what somebody else wrote for a block: `endOf` in
// shared/blocks/safe.ts, for every text there is and every place in it.
//
// Proved: it is a `>` further on, so that `safeHtml` always gets on; it stands
// outside quotes; no `>` before it does; and where there is none, none is found.
// Quotes are counted wherever they are, as `endOf` means to, and not only after
// a `=` as HTML does: what differs is kept as words by `safeHtml`.
//
// Not here: what `safeHtml` then makes of the tag (tests/safe.test.ts), and the
// paths and addresses, which are read with patterns LemmaScript does not take.

import type { Proof } from '../models.ts';

export default {
  from: 'packages/core/src/shared/blocks/safe.ts',
  edits: [
    // What is made of patterns and tables is no part of this, and LemmaScript reads all of them unless told.
    { right: 'const TAGS', wrong: '//@ skip\nconst TAGS' },
    { right: 'const CASED', wrong: '//@ skip\nconst CASED' },
    { right: 'const VOID', wrong: '//@ skip\nconst VOID' },
    { right: 'const ANYWHERE', wrong: '//@ skip\nconst ANYWHERE' },
    { right: 'const ON', wrong: '//@ skip\nconst ON' },
    { right: 'const SHAPES', wrong: '//@ skip\nconst SHAPES' },
    { right: 'const NAMED', wrong: '//@ skip\nconst NAMED' },
    { right: 'const LINK', wrong: '//@ skip\nconst LINK' },
    { right: 'const SOURCE', wrong: '//@ skip\nconst SOURCE' },
    { right: 'const PAIR', wrong: '//@ skip\nconst PAIR' },
    { right: 'const ROOM', wrong: '//@ skip\nconst ROOM' },
    { right: 'const BAD', wrong: '//@ skip\nconst BAD' },
    { right: 'const GOOD_URL', wrong: '//@ skip\nconst GOOD_URL' },
    {
      right: "function endOf(text: string, from: number): number {\n  let quote = '';\n  for (let index = from; index < text.length; index += 1) {\n",
      wrong: `//@ verify
function endOf(text: string, from: number): number {
  //@ requires 0 <= from && from <= text.length
  //@ ensures TheTagEndsAtTheFirstSignOutsideQuotes(text, from, \\result)
  let quote = '';
  for (let index = from; index < text.length; index += 1) {
    //@ invariant from <= index && index <= text.length
    //@ invariant quote === QuoteOpenAfter(text, from, index)
    //@ invariant NoneEnds(text, from, index)
`,
    },
  ],
  lemmas: `
// The quote that is open once all from \`from\` to before \`to\` is read, or nothing.
function QuoteOpenAfter(text: string, from: int, end: int): string
  requires 0 <= from <= end <= |text|
  decreases end - from
{
  if end == from then ""
  else
    var before, letter := QuoteOpenAfter(text, from, end - 1), [text[end - 1]];
    if before != "" then (if letter == before then "" else before)
    else if letter == "\\"" || letter == "'" then letter else ""
}

predicate Ends(text: string, from: int, at: int)
  requires 0 <= from <= at < |text|
{ text[at] == '>' && QuoteOpenAfter(text, from, at) == "" }

predicate NoneEnds(text: string, from: int, end: int)
  requires 0 <= from <= end <= |text|
{ forall at :: from <= at < end ==> !Ends(text, from, at) }

predicate TheTagEndsAtTheFirstSignOutsideQuotes(text: string, from: int, r: int)
  requires 0 <= from <= |text|
{
  if r == -1 then NoneEnds(text, from, |text|)
  else from <= r < |text| && Ends(text, from, r) && NoneEnds(text, from, r)
}
`,
} satisfies Proof;
