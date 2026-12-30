// What lies on what on a board: the number each thing gets in `writeLive`
// (widgets/board-live.ts), for every list there can be and every number that
// its things had before.
//
// The two lines that reckon are taken out of the file each time this runs, and put into a
// function that LemmaScript can read, with names for what they ask of a thing.
//
// Proved: read back by number and then by id, as `readLive` does, the things lie in the order
// they were given in; and a list that already lies so keeps every number, so that writing a
// board again changes nothing and two who write it have nothing to disagree on.
// Bounds: none; ids are numbers here, of which only the order counts, and so are the numbers of
// things, which the code only makes whole. Not here: two who put things in at once
// (board.tear.ts), and that a number past 2^53 is not exact.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { Proof } from '../models.ts';

const LIVE = 'packages/widgets/src/board-live.ts';
const code = readFileSync(join(import.meta.dirname, '../..', LIVE), 'utf8');
const line = (pattern: RegExp): string => {
  const one = pattern.exec(code)?.[1];
  if (one === undefined) throw new Error(`the code is not of this shape any more: ${pattern}`);
  return one.replaceAll("typeof was?.z === 'number'", 'hasNumber').replaceAll('was.z > top', '(!begun || had > top)').replaceAll('was.z === top', '(begun && had === top)')
    .replaceAll('was.z as number', 'had').replaceAll('Number.isFinite(top)', 'begun').replaceAll('Math.floor(top)', 'top').replaceAll('item.id', 'id');
};
const holds = line(/\n    const holds = (.*);\n/u);
const z = line(/\n    const z = (.*);\n/u);

export default {
  from: LIVE,
  edits: [{
    right: code,
    wrong: `//@ verify
function numberFor(begun: boolean, top: number, under: number, hasNumber: boolean, had: number, id: number): number {
  const holds = ${holds};
  return ${z};
}
`,
  }],
  lemmas: `
datatype Thing = Thing(hasNumber: bool, had: int, id: int)

function Numbers(things: seq<Thing>, begun: bool, top: int, under: int): seq<int>
  decreases |things|
{
  if |things| == 0 then []
  else
    var t := things[0];
    var z := numberFor(begun, top, under, t.hasNumber, t.had, t.id);
    [z] + Numbers(things[1..], true, z, t.id)
}

// How \`readLive\` puts them: by number, and by id where that is the same.
predicate Below(z: int, id: int, other: int, otherId: int) { z < other || (z == other && id < otherId) }

lemma OneForEach(things: seq<Thing>, begun: bool, top: int, under: int)
  ensures |Numbers(things, begun, top, under)| == |things|
  decreases |things|
{ if |things| > 0 { var t := things[0]; OneForEach(things[1..], true, numberFor(begun, top, under, t.hasNumber, t.had, t.id), t.id); } }

lemma AllLieAbove(things: seq<Thing>, top: int, under: int, at: int)
  requires 0 <= at < |things|
  ensures |Numbers(things, true, top, under)| == |things|
  ensures Below(top, under, Numbers(things, true, top, under)[at], things[at].id) // TheyLieAsGiven
  decreases |things|
{
  OneForEach(things, true, top, under);
  var t := things[0];
  var z := numberFor(true, top, under, t.hasNumber, t.had, t.id);
  if at > 0 { AllLieAbove(things[1..], z, t.id, at - 1); }
}

lemma TheyLieInTheOrderTheyWereGivenIn(things: seq<Thing>, begun: bool, top: int, under: int, low: int, high: int)
  requires 0 <= low < high < |things|
  ensures |Numbers(things, begun, top, under)| == |things|
  ensures var n := Numbers(things, begun, top, under); Below(n[low], things[low].id, n[high], things[high].id) // TheyLieAsGiven
  decreases |things|
{
  OneForEach(things, begun, top, under);
  var t := things[0];
  var z := numberFor(begun, top, under, t.hasNumber, t.had, t.id);
  if low == 0 { AllLieAbove(things[1..], z, t.id, high - 1); }
  else { TheyLieInTheOrderTheyWereGivenIn(things[1..], true, z, t.id, low - 1, high - 1); }
}

lemma OneThatLiesRightKeepsIt(begun: bool, top: int, under: int, t: Thing)
  requires t.hasNumber && (begun ==> Below(top, under, t.had, t.id))
  ensures numberFor(begun, top, under, t.hasNumber, t.had, t.id) == t.had // NothingIsWrittenTwice
{}

lemma WhatLiesRightKeepsItsNumber(things: seq<Thing>, begun: bool, top: int, under: int)
  requires forall at :: 0 <= at < |things| ==> things[at].hasNumber
  requires forall low, high :: 0 <= low < high < |things| ==> Below(things[low].had, things[low].id, things[high].had, things[high].id)
  requires begun && |things| > 0 ==> Below(top, under, things[0].had, things[0].id)
  ensures |Numbers(things, begun, top, under)| == |things|
  ensures forall at :: 0 <= at < |things| ==> Numbers(things, begun, top, under)[at] == things[at].had
  decreases |things|
{
  OneForEach(things, begun, top, under);
  if |things| > 0 {
    var t := things[0];
    OneThatLiesRightKeepsIt(begun, top, under, t);
    WhatLiesRightKeepsItsNumber(things[1..], true, t.had, t.id);
  }
}
`,
} satisfies Proof;
