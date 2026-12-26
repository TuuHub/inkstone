import type { Mistakes } from '../models.ts';

const MAY = 'packages/core/src/shared/may.ts';
// Written down again in F*, so the mistake is made there. lists.test.ts holds the code to the same rules.
const LISTS = 'tests/model/may_lists.fst';
const RECORD = 'packages/merge/src/record.ts';
const WANTS = 'packages/core/src/server/wants.ts';

export default {
  mistakes: [
    { model: 'may.proof.ts', file: MAY, right: "(need === 'read' || !grant.without.includes(need))", wrong: "(need === 'manage' || !grant.without.includes(need))", finds: 'TakenAwayIsGone' },
    // Managing is taken for something that writing is enough for.
    { model: 'may.proof.ts', file: MAY, right: "need === 'manage' ? 'publish' : need", wrong: "need === 'manage' ? 'write' : need", finds: 'TheRestComesWithPublishing' },
    // Whoever may not write is told to ask for a post to go out all the same.
    { model: 'may.proof.ts', file: MAY, right: "grant.asks ?? (may(grant, 'write') ? ['publish'] : [])", wrong: "grant.asks ?? ['publish']", finds: 'AskOnlyWhatMayBeAskedFor' },
    // The highest level, less what was taken out before: all that was only above their own level comes with it.
    { model: 'may.proof.ts', file: MAY, right: 'without: ABILITIES.filter((ability) => ability !== need && !may(grant, ability))', wrong: 'without: grant.without.filter((ability) => ability !== need)', finds: 'LeaveIsForThatOneThing' },
    // What one threw out stays when the writer still has it.
    { model: 'may_lists.fst', file: LISTS, right: '  else false\n', wrong: '  else mem x mine\n', finds: 'NothingLostNothingMade' },
    // Somebody new in both is put in once more.
    { model: 'may_lists.fst', file: LISTS, right: 'else if mem x order then weave was', wrong: 'else if false then weave was', finds: 'NamesOnce' },
    // The order of the one who did not change it counts.
    { model: 'may_lists.fst', file: LISTS, right: 'then theirs else mine\nlet other_of (#a: eqtype) (was mine theirs: list a) : list a = if both was mine was = both was mine mine then mine else theirs', wrong: 'then mine else theirs\nlet other_of (#a: eqtype) (was mine theirs: list a) : list a = if both was mine was = both was mine mine then theirs else mine', finds: 'OrderOfOneStands' },
    // What only the other one has put in a list is taken for thrown out.
    { model: 'may-records.tear.ts', file: RECORD, right: 'return mine.has(name) || theirs.has(name);', wrong: 'return mine.has(name);', finds: 'nobodys-tag-is-lost' },
    // Only my own words are said to have given way, and theirs go without a word.
    { model: 'may-records.tear.ts', file: RECORD, right: 'if (written && lost.trim() &&', wrong: 'if (written && yields && lost.trim() &&', finds: 'no-word-goes-unsaid' },
    // Answered already or not: a yes from a second screen, or after a no, does it all the same.
    { model: 'may-grants.tear.ts', file: WANTS, right: "WHERE id = ? AND state = 'waits' RETURNING *", wrong: 'WHERE id = ? RETURNING *', finds: 'a-yes-is-taken-once' },
    // What may be asked for is simply done.
    { model: 'may-grants.tear.ts', file: MAY, right: "? 'ask' : 'no';", wrong: "? 'do' : 'no';", finds: 'nothing-goes-without-a-yes' },
  ],
} satisfies Mistakes;
