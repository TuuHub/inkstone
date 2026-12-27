// Where something new is put on a board: `freeSpot` in widgets/board.ts, for whatever lies there.
//
// The lines that reckon are taken out of the file each time this runs, and put into functions
// that LemmaScript can read.
//
// Proved: a place that is taken for free touches nothing and keeps its distance; and the one past
// all there is is always free, so that there is one to be found, which the code relies on.
// Bounds: none; places and sizes are whole numbers here. Not here: which of the free ones is
// nearest (packages/widgets/tests/board.test.ts).

import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import type { Proof } from '../models.ts';

const BOARD = 'packages/widgets/src/board.ts';
const code = readFileSync(join(import.meta.dirname, '../..', BOARD), 'utf8');
const found = (pattern: RegExp): string => {
  const one = pattern.exec(code)?.[1];
  if (one === undefined) throw new Error(`the code is not of this shape any more: ${pattern}`);
  return one;
};
const [apart, clear] = found(/\nconst \[APART, CLEAR\] = \[(.*)\];/u).split(',').map((one) => one.trim());
const snap = found(/\n  const snap = \(value: number\) => (.*);\n/u).replace('Math.round(value / 10)', 'Math.floor((value + 5) / 10)');
const free = found(/\n  const free = \(x: number, y: number\) => taken\.every\(\(one\) => (.*)\);\n/u);
const past = found(/\n  xs\.add\((.*)\);\n/u).replace('Math.max(...taken.map((one) => one.x + one.w))', 'farthest');

export default {
  from: BOARD,
  edits: [{
    right: code,
    wrong: `interface Area { x: number; y: number; w: number; h: number }
const APART = ${apart};
const CLEAR = ${clear};
//@ verify
function snap(value: number): number {
  //@ requires value >= -1000000
  return ${snap};
}
//@ verify
function free(one: Area, x: number, y: number, w: number, h: number): boolean {
  return ${free};
}
//@ verify
function past(farthest: number): number {
  //@ requires farthest >= -1000000
  return ${past};
}
`,
  }],
  lemmas: `
predicate Meet(one: Area, x: int, y: int, w: int, h: int, room: int)
{ x < one.x + one.w + room && one.x < x + w + room && y < one.y + one.h + room && one.y < y + h + room }

lemma WhatIsFreeKeepsItsDistance(one: Area, x: int, y: int, w: int, h: int)
  ensures free(one, x, y, w, h) <==> !Meet(one, x, y, w, h, CLEAR) // ItTouchesNothing
  ensures free(one, x, y, w, h) && one.w > 0 && one.h > 0 && w > 0 && h > 0 ==> !Meet(one, x, y, w, h, 0) // ItTouchesNothing
{}

lemma PastAllOfThemThereIsRoom(taken: seq<Area>, farthest: int, y: int, w: int, h: int)
  requires farthest >= -1000000
  requires forall one :: one in taken ==> one.x + one.w <= farthest
  ensures forall one :: one in taken ==> free(one, past(farthest), y, w, h) // ThereIsAlwaysRoom
{}
`,
} satisfies Proof;
