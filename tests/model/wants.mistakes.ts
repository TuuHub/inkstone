import type { Mistakes } from '../models.ts';

const SERVER = 'packages/core/src/server';
const WANTS = `${SERVER}/wants.ts`;
const ONCE = `${SERVER}/once.ts`;
const HOOKS = `${SERVER}/hooks.ts`;
const LIVE = `${SERVER}/live.ts`;

export default {
  mistakes: [
    { model: 'wants.tla.ts', file: 'tests/model/wants.tla.ts', right: "if (row !== 'waits' || !isAgentThere", wrong: "if ((row !== 'waits' && row !== 'doing') || !isAgentThere", finds: 'oneRunAtATime' },
    { model: 'wants.tla.ts', file: 'tests/model/wants.tla.ts', right: "  if (row === 'doing') row = 'waits';\n", wrong: '', finds: 'nothingStaysDoing' },
    // It can be done twice at all, with a stop in between: that is not ruled out by how it is written.
    { model: 'wants.tla.ts', file: 'tests/model/wants.tla.ts', right: 'export const nothingStaysDoing', wrong: 'export const neverTwice = () => effects < 2;\nexport const nothingStaysDoing', finds: 'neverTwice' },
    { model: 'goback.tla.ts', file: 'tests/model/goback.tla.ts', right: "  file = before;\n  before = 'none';", wrong: "  before = 'none';", finds: 'theLibraryIsNeverLost' },
    { model: 'goback.tla.ts', file: 'tests/model/goback.tla.ts', right: 'export const theLibraryIsNeverLost', wrong: "export const neverGoesBack = () => file !== 'new';\nexport const theLibraryIsNeverLost", finds: 'neverGoesBack' },

    { model: 'wants.tear.ts', file: WANTS, right: '    db.query("UPDATE wants SET state = \'waits\' WHERE state = \'doing\'").run();\n', wrong: '', finds: 'nothing-stays-doing' },
    { model: 'wants.tear.ts', file: WANTS, right: "WHERE id = ? AND state = 'waits' RETURNING id", wrong: "WHERE id = ? AND state IN ('waits', 'doing') RETURNING id", finds: 'no-no-once-it-is-being-done' },
    { model: 'wants.tear.ts', file: WANTS, right: "WHERE id = ? AND state = 'waits' RETURNING *", wrong: 'WHERE id = ? RETURNING *', finds: 'one-run-at-a-time' },

    { model: 'once.tear.ts', file: ONCE, right: "if (this.doing.has(mark)) return 'busy';", wrong: '', finds: 'one-at-a-time' },
    { model: 'once.tear.ts', file: ONCE, right: "return known.asked === asked ? { value: JSON.parse(known.said) as unknown } : 'other';", wrong: 'return { value: JSON.parse(known.said) as unknown };', finds: 'a-key-stands-for-one-thing' },
    { model: 'once.tear.ts', file: ONCE, right: "if ('value' in done && !done.waits) ", wrong: "if (!('waits' in done && done.waits)) ", finds: 'what-was-not-done-can-be-tried-again' },

    { model: 'hooks.tear.ts', file: HOOKS, right: 'if (next.at > hook.told) this.db', wrong: 'if (next.at > hook.told && !next.event) this.db', finds: 'told-once' },
    { model: 'hooks.tear.ts', file: HOOKS, right: 'if (tries >= this.waits.length) return false;', wrong: 'if (tries > this.waits.length) return false;', finds: 'tried-as-often-as-it-says' },

    { model: 'goback.tear.ts', file: LIVE, right: '      move(this.before, this.file);\n', wrong: '', finds: 'a-broken-copy-leaves-the-library' },
    { model: 'goback.tear.ts', file: LIVE, right: '    carryOver(this.file, path);\n', wrong: '', finds: 'it-goes-by-a-new-name' },
  ],
} satisfies Mistakes;
