import type { Mistakes } from '../models.ts';

const SYNC = 'src/client/sync/sync.ts';
const APP = 'packages/core/src/server/app.ts';
const OUTBOX = 'tests/model/outbox.tla.ts';

export default {
  mistakes: [
    // What came on its own was put in before the text as it stood here was kept.
    { model: 'first-answer.exhaust.ts', file: SYNC, right: 'if (!text.level && isDirty(this.meta.get(body))) this.meetServer', wrong: 'if (text.level && isDirty(this.meta.get(body))) this.meetServer', finds: 'words-run-together' },
    // The new words came ahead of what they replaced and became part of the copy kept here.
    { model: 'first-answer.exhaust.ts', file: SYNC, right: 'text.first ?? Y.encodeStateAsUpdate(text.doc)', wrong: 'Y.encodeStateAsUpdate(text.doc)', finds: 'missing-alternative' },
    // The line goes between the two halves and with it the wording from before either.
    { model: 'first-answer.exhaust.ts', file: SYNC, right: 'if (text.first) {', wrong: 'if (!text.first) {', finds: 'words-run-together' },
    // Taking out letters already gone made no change here.
    { model: 'first-answer.exhaust.ts', file: SYNC, right: 'if (news || both)', wrong: 'if (news)', finds: 'words-run-together' },
    // Two changes that take out different words are taken for a change of the same words.
    { model: 'first-answer.exhaust.ts', file: 'packages/merge/src/lost.ts', right: 'if (!ds.clients.size) return false;', wrong: 'if (ds.clients.size) return true;', finds: 'unneeded-comparison' },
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
  ],
} satisfies Mistakes;
