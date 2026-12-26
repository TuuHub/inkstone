// What somebody may do, for every grant there can be.
//
// Proved: what was taken away is not there; reading always is; a higher level and
// less taken out never give less; deleting and managing take the highest level; `way` says 'do' exactly when `may` holds, and
// 'ask' only for what may be asked for; leave lets through that one thing and
// changes nothing else.
// Bounds: none, but that the level is one of the four there are.
// Not here: where they may (`mayIn`, `mayAt`), which asks `Object.hasOwn`.
// tests/may.test.ts goes through every small reach for that.
//
// `Filter` is what `Array.filter` does, written down below since Dafny has it
// only in its standard library, which the runner does not load.

import type { Proof } from '../models.ts';

export default {
  from: 'packages/core/src/shared/may.ts',
  edits: [
    // LemmaScript has no name for what is one of either.
    { right: "export type Permission = 'read' | 'suggest' | 'write' | 'publish';", wrong: "export type Permission = 'read' | 'suggest' | 'write' | 'publish' | 'delete' | 'manage';" },
    { right: "export type Ability = Exclude<Permission, 'read'> | 'delete' | 'manage';", wrong: 'export type Ability = Permission;' },
    { right: "const reaches = (grant: Pick<Grant, 'may'>, level: Permission) =>", wrong: '//@ verify\nconst reaches = (grant: Grant, level: Permission) =>' },
    { right: 'export const may = (grant: Grant, need: Permission | Ability): boolean =>', wrong: '//@ verify\nexport const may = (grant: Grant, need: Permission): boolean =>' },
    { right: 'export const way = (grant: Grant, need: Permission | Ability): Way => {', wrong: '//@ verify\nexport const way = (grant: Grant, need: Permission): Way => {' },
    { right: 'export const withLeave = <Of extends Grant>(grant: Of, need: Ability): Of =>', wrong: '//@ verify\nexport const withLeave = (grant: Grant, need: Permission): Grant =>' },
  ],
  lemmas: `
module Std { module Collections { module Seq {
  function Filter<T(==,!new)>(f: T -> bool, s: seq<T>): (r: seq<T>)
    ensures forall x :: x in r <==> x in s && f(x)
  {
    if |s| == 0 then [] else (if f(s[0]) then [s[0]] else []) + Filter(f, s[1..])
  }
} } }

predicate Level(may: Permission) { may in LEVELS }
function Rank(may: Permission): int { SeqIndexOf(LEVELS, may) }

lemma Ranks()
  ensures Rank(Permission.read) == 0 && Rank(Permission.suggest) == 1 && Rank(Permission.write) == 2 && Rank(Permission.publish) == 3
{}

lemma TakenAwayIsGone(grant: Grant, need: Permission)
  requires need != Permission.read && need in grant.without
  ensures !may(grant, need) // TakenAwayIsGone
{}

lemma ReadingIsAlwaysThere(grant: Grant)
  requires Level(grant.may)
  ensures may(grant, Permission.read) // ReadingIsAlwaysThere
{ Ranks(); }

lemma TheRestComesWithPublishing(grant: Grant, need: Permission)
  requires Level(grant.may) && (need == Permission.delete || need == Permission.manage)
  requires may(grant, need)
  ensures grant.may == Permission.publish // TheRestComesWithPublishing
{ Ranks(); }

lemma MoreIsNeverLess(less: Grant, more: Grant, need: Permission)
  requires Level(less.may) && Level(more.may) && Rank(less.may) <= Rank(more.may)
  requires forall one :: one in more.without ==> one in less.without
  requires may(less, need)
  ensures may(more, need) // MoreIsNeverLess
{}

lemma DoExactlyWhenMay(grant: Grant, need: Permission)
  ensures way(grant, need).do? <==> may(grant, need) // DoExactlyWhenMay
{}

lemma AskOnlyWhatMayBeAskedFor(grant: Grant, need: Permission)
  requires way(grant, need).ask?
  ensures grant.asks.Value? ==> need in grant.asks.value // AskOnlyWhatMayBeAskedFor
  ensures !grant.asks.Value? ==> need == Permission.publish && may(grant, Permission.write) // AskOnlyWhatMayBeAskedFor
{}

lemma LeaveIsForThatOneThing(grant: Grant, need: Permission, other: Permission)
  requires Level(grant.may) && need != Permission.read
  ensures may(withLeave(grant, need), other) <==> other == need || may(grant, other) // LeaveIsForThatOneThing
{ Ranks(); }
`,
} satisfies Proof;
