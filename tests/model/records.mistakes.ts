import type { Mistakes } from '../models.ts';

const SERVER = 'packages/core/src/server';
/** Does the same, but each write holds by itself. */
const APART = '((work: () => void) => work)(';
const STOPPED = 'stopped.exhaust.ts';
const LOOKED = "    if (address && !this.config.ready && !await this.config.speech.mayAsk(address)) return 'inside';\n";
const READ = '    // Read after the address was looked up: something else may have been chosen meanwhile.\n    const { choice } = this;\n';

export default {
  mistakes: [
    { model: 'avif.exhaust.ts', file: `${SERVER}/machine.ts`, right: 'if (last?.key === key) return last.made;', wrong: 'if (last) return last.made;', finds: 'wrong-picture' },
    { model: 'avif.exhaust.ts', file: `${SERVER}/machine.ts`, right: 'if (last?.key === key) return last.made;', wrong: '', finds: 'written-twice' },
    { model: 'agent-words.tear.ts', file: `${SERVER}/unread.ts`, right: 'Y.applyUpdate(doc, row.data!, AGENT);', wrong: 'Y.applyUpdate(doc, row.data!);', finds: 'undo-leaves-the-owners-words' },
    // What was read in a piece of work that was undone is kept as if it held.
    { model: STOPPED, file: `${SERVER}/db.ts`, right: 'return () => { try { return make(); } catch (error) { lost(); throw error; } };', wrong: 'return make;', finds: 'what-was-undone-is-still-shown' },
    { model: STOPPED, file: `${SERVER}/machine.ts`, right: 'db.transaction(() => { prepare(db as unknown as Database); }).immediate();', wrong: 'prepare(db as unknown as Database);', finds: 'an-upgrade-is-half-done' },
    // What came in was not put by, and is said all the same.
    { model: STOPPED, file: `${SERVER}/machine.ts`, right: '    takeBack();\n    // One by one', wrong: '    // One by one', finds: 'said-of-what-did-not-hold' },
    { model: 'restore.exhaust.ts', file: `${SERVER}/backup.ts`, right: 'this.restoring || ', wrong: '', finds: 'wrong-copy' },
    { model: 'restore.exhaust.ts', file: `${SERVER}/backup.ts`, right: 'this.restoring = false;', wrong: 'this.restoring = true;', finds: 'cannot-try-again' },
    // The old copy is let go, and the new one is not all there.
    { model: STOPPED, file: `${SERVER}/packed.ts`, right: 'this.db.transaction(() => this.write(what, upTo, it))();', wrong: 'this.write(what, upTo, it);', finds: 'what-is-put-by-is-half-there' },
    // What was undone is there again, and is taken for gone.
    { model: STOPPED, file: `${SERVER}/packed.ts`, right: 'watched.onUndone(() => { this.there = null; });', wrong: '', finds: 'what-is-put-by-is-half-there' },
    // A text counts as read before the posts it leads to are written down.
    { model: STOPPED, file: `${SERVER}/words.ts`, right: 'db.transaction(() => {\n      for (; at', wrong: `${APART}() => {\n      for (; at`, finds: 'a-link-is-lost' },
    { model: STOPPED, file: `${SERVER}/people.ts`, right: "db.transaction(() => {\n      for (const table of ['sessions'", wrong: `${APART}() => {\n      for (const table of ['sessions'`, finds: 'a-removal-is-half-done' },
    // Somebody who left keeps their passkey.
    { model: STOPPED, file: `${SERVER}/people.ts`, right: "'links', 'passkeys', 'ways'", wrong: "'links', 'ways'", finds: 'whoever-was-removed-has-a-way-in' },
    // The new address is kept while the key for the old one is still there.
    { model: STOPPED, file: `${SERVER}/model.ts`, right: "this.db.transaction(() => {\n      this.db.query('DELETE FROM model').run();", wrong: `${APART}() => {\n      this.db.query('DELETE FROM model').run();`, finds: 'a-key-is-sent-to-another-place' },
    { model: STOPPED, file: `${SERVER}/speech/index.ts`, right: "this.db.transaction(() => {\n      this.db.query('DELETE FROM speech').run();", wrong: `${APART}() => {\n      this.db.query('DELETE FROM speech').run();`, finds: 'a-key-is-sent-to-another-place' },
    // The pieces of what went out are cleared before the new ones are there.
    { model: STOPPED, file: `${SERVER}/home.ts`, right: "db.transaction(() => { db.query('UPDATE published SET content = ? WHERE post = ?').run(inPieces(db, post, next), post); })();", wrong: "db.query('UPDATE published SET content = ? WHERE post = ?').run(inPieces(db, post, next), post);", finds: 'what-went-out-is-lost' },
    { model: STOPPED, file: `${SERVER}/outlets.ts`, right: 'db.transaction(() => {\n        for (const [path, text] of changes) {', wrong: `${APART}() => {\n        for (const [path, text] of changes) {`, finds: 'half-of-the-pages-are-remembered' },
    // Two sendings at once, and each goes by what was there before either.
    { model: 'outlet-turns.tear.ts', file: `${SERVER}/outlets.ts`, right: 'const next = (this.last.get(space) ?? Promise.resolve()).then(work, work);', wrong: 'const next = work();', finds: 'what-is-out-is-on-its-page' },
    // What was chosen is taken from before the address was looked up, as it once was.
    { model: 'voice-turns.tear.ts', file: `${SERVER}/speech/index.ts`, right: LOOKED + READ, wrong: READ + LOOKED, finds: 'a-choice-is-undone' },
    { model: 'copies.exhaust.ts', file: `${SERVER}/backup.ts`, right: "if (!named || !db.query('SELECT id FROM about').get()) return false;", wrong: '', finds: 'short-copy' },
    { model: 'copies.exhaust.ts', file: `${SERVER}/backup.ts`, right: "error.code === 'SQLITE_CORRUPT'", wrong: 'false', finds: 'could-not-read' },
    // The same line asked for while it is being made is made again.
    { model: 'voice-turns.tear.ts', file: `${SERVER}/speech/index.ts`, right: 'if (under) return under;', wrong: '', finds: 'a-line-is-paid-for-twice' },
    // What the agent gives back takes the place of all that is there, also of what was written since it read.
    { model: 'agent-words.tear.ts', file: `${SERVER}/agents.ts`, right: 'if (JSON.stringify(known) === JSON.stringify(here)) return { text: said, wish: null };', wrong: 'return { text: said, wish: null };', finds: 'a-word-of-the-owners-is-lost' },
  ],
} satisfies Mistakes;
