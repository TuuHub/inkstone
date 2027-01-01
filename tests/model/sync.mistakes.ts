import type { Mistakes } from '../models.ts';

const SYNC = 'src/client/sync/sync.ts';
const APP = 'packages/core/src/server/app.ts';
const OUTBOX = 'tests/model/outbox.tla.ts';

export default {
  mistakes: [
    // What came on its own was put in before the text as it stood here was kept.
    { model: 'first-answer.exhaust.ts', file: SYNC, right: 'if (!text.level && isDirty(this.meta.get(body))) this.meetServer', wrong: 'if (text.level && isDirty(this.meta.get(body))) this.meetServer', finds: 'words-run-together' },
    // The new words came ahead of what they replaced and became part of the copy kept here.
    { model: 'first-answer.exhaust.ts', file: SYNC, right: 'text.first?.before ?? Y.encodeStateAsUpdate(text.doc)', wrong: 'Y.encodeStateAsUpdate(text.doc)', finds: 'missing-alternative' },
    // The line goes between the two halves and with it the wording from before either.
    { model: 'first-answer.exhaust.ts', file: SYNC, right: 'if (text.first) {', wrong: 'if (!text.first) {', finds: 'snapshot-not-restored' },
    // Taking out letters already gone made no change here.
    { model: 'first-answer.exhaust.ts', file: SYNC, right: 'if (news || both)', wrong: 'if (news)', finds: 'words-run-together' },
    // A word changed while the question is away is compared as it used to read.
    { model: 'first-answer.exhaust.ts', file: SYNC, right: 'update && text?.first ? writeOn', wrong: 'update && text?.first && meta.before ? writeOn', finds: 'later-words-run-together' },
    // The rest of the other writer's words, still half a change, come in with the ones we needed.
    { model: 'first-answer.exhaust.ts', file: SYNC, right: 'if (!copy.store.pendingStructs && !copy.store.pendingDs) break;', wrong: 'if (false) break;', finds: 'later-words-run-together' },
    // The deletion came only in the answer, after the other writer's insertion.
    { model: 'first-answer.exhaust.ts', file: SYNC, right: 'text.waiting.some((update) => takenByBoth(update, data))', wrong: 'false', finds: 'missing-alternative' },
    // Letters added to a new word were put beside the other wording.
    { model: 'first-answer.exhaust.ts', file: 'packages/merge/src/reconcile.ts', right: 'const follows = !atA', wrong: 'const follows = false && !atA', finds: 'words-run-together' },
    // Two changes that take out different words are taken for a change of the same words.
    { model: 'first-answer.exhaust.ts', file: 'packages/merge/src/lost.ts', right: 'if (!ds.clients.size) return false;', wrong: 'if (ds.clients.size) return true;', finds: 'unneeded-comparison' },
    // The first writer is credited for every passage, even one rewritten since.
    { model: 'rewrites.exhaust.ts', file: 'packages/core/src/server/store.ts', right: 'return latest ?? change;', wrong: 'return change;', finds: 'wrong-time' },
    // Alternatives from two authors are both credited to the first.
    { model: 'rewrites.exhaust.ts', file: 'packages/core/src/server/remarks.ts', right: 'by: writer.by', wrong: 'by: last', finds: 'wrong-author' },
    // A correction to incoming letters made both versions part of our snapshot.
    { model: 'first-answer.exhaust.ts', file: SYNC, right: 'clock < (known.get(client) ?? 0)', wrong: 'clock >= 0', finds: 'missing-alternative' },
    // The server forgets that it had a change already.
    { model: 'outbox.tla.ts', file: OUTBOX, right: '  if (has(log, id)) {', wrong: '  if (has(log, id) && id === 3) {', finds: 'nothingIsAppliedTwice' },
    // The queue lets go of a change when it is sent, not when the server has it.
    { model: 'outbox.tla.ts', file: OUTBOX, right: '  up = [...up, next[0]!];', wrong: '  up = [...up, next[0]!];\n  queue = queue.filter((id) => id !== next[0]);', finds: 'nothingIsLost' },
    // After a cut only the latest is told.
    { model: 'outbox.tla.ts', file: OUTBOX, right: '  for (let at = number + 1; at <= log.length; at += 1) down = [...down, at];', wrong: '  if (log.length > number) down = [...down, log.length];', finds: 'noNumberIsPassedOver' },
    // Not a mistake: the journey with an answer that was lost, and the change sent again, is among those visited.
    { model: 'outbox.tla.ts', file: OUTBOX, right: '// Reached:', wrong: 'export const nothingIsEverSentAgain = () => !again;', finds: 'nothingIsEverSentAgain' },
    // What was on its way when the line was cut is taken to be on its way still.
    { model: 'sync.tear.ts', file: SYNC, right: '    this.inFlight.clear();\n    this.behind.clear();', wrong: '    this.behind.clear();', finds: 'all-gets-sent' },
    // What was written while away goes back only where the server has something new.
    { model: 'sync.tear.ts', file: SYNC, right: 'if (missing.length > 2 && (', wrong: 'if ((frame.data.length > 2 || !frame.rev) && missing.length > 2 && (', finds: 'nothing-is-lost' },
    // Whoever sees a post is let write in it.
    { model: 'sync.tear.ts', file: APP, right: "if (there && kind !== BODY.ask && !writes) line.send", wrong: "if (there && kind !== BODY.ask && !takes) line.send", finds: 'a-right-taken-away-stays-taken' },
    // A change of words goes without the revision it was written on.
    { model: 'rewrites.exhaust.ts', file: SYNC, right: 'rev: text.began.rev, at: meta?.at', wrong: 'rev: 0, at: meta?.at', finds: 'words-run-together' },
    // The server does not notice that somebody else wrote in the meantime.
    { model: 'rewrites.exhaust.ts', file: APP, right: 'frame.rev < store.revOf(body)', wrong: 'frame.rev > store.revOf(body)', finds: 'missing-alternative' },
    // The earlier wording is overlooked while it is still waiting for the disk.
    { model: 'rewrites.exhaust.ts', file: 'packages/core/src/server/ink.ts', right: 'if (at && this.wells.has(body))', wrong: 'if (!at && this.wells.has(body))', finds: 'words-run-together' },
    // The disk forgets when the first wording was written.
    { model: 'rewrites.exhaust.ts', file: 'packages/core/src/server/ink.ts', right: 'from, by, at, parts: []', wrong: 'from, by, parts: []', finds: 'wrong-time' },
    // Only the beginning of one of the two stretches is checked.
    { model: 'rewrites.exhaust.ts', file: 'packages/core/src/server/store.ts', right: 'beginsIn(ds, other) || beginsIn(other, ds)', wrong: 'beginsIn(ds, other)', finds: 'missing-alternative' },
    // A deletion already known on all sides is taken for a new one.
    { model: 'rewrites.exhaust.ts', file: 'packages/core/src/server/store.ts', right: 'ds = Y.decodeUpdate(added).ds;', wrong: 'ds = Y.decodeUpdate(data).ds;', finds: 'old-deletion' },
    // The last person to write anywhere gets credit for the words that gave way.
    { model: 'rewrites.exhaust.ts', file: APP, right: 'me.id, line, other ?? undefined)', wrong: 'me.id, line)', finds: 'wrong-author' },
  ],
} satisfies Mistakes;
