import type { Mistakes } from '../models.ts';

const GET = 'cloudflare/get.js';
const CONFIG = 'packages/core/src/server/config.ts';

export default {
  mistakes: [
    { model: 'template.exhaust.ts', file: 'src/client/templates.ts', right: ' || wordsIn(editor.getJSON()) !== was', wrong: '', finds: 'open-draft-lost' },
    { model: 'template.exhaust.ts', file: 'src/client/templates.ts', right: 'if (expected !== undefined && wordsIn(read(held.doc).toJSON()) !== expected) return;', wrong: '', finds: 'shared-draft-lost' },
    { model: 'insertion.exhaust.ts', file: 'src/client/editor/pending.ts', right: 'if (start.deleted || end.deleted || end.pos < start.pos) return null;', wrong: 'if (start.deleted || end.deleted) return tr.selection;', finds: 'wrong-insertion' },
    { model: 'title-paste.exhaust.ts', file: 'src/client/title-paste.ts', right: "if ((post[field] ?? '') !== expected) return null;", wrong: '', finds: 'title-out-of-step' },
    { model: 'paste.exhaust.ts', file: 'src/client/editor/pending.ts', right: 'if (node === original) found = at;', wrong: 'if (node.eq(original)) found = at;', finds: 'lost-unmodified-child' },
    { model: 'update.exhaust.ts', file: 'packages/core/src/server/updates.ts', right: 'this.bringing ??= this.request()', wrong: 'this.request()', finds: 'asked-twice' },
    { model: 'resize.exhaust.ts', file: 'src/client/editor/resize.ts', right: 'if (height === feedback) return;', wrong: '', finds: 'resize-never-stops' },
    // `beta.10` is taken for older than `beta.9`.
    { model: 'order.exhaust.ts', file: 'packages/core/src/shared/version.ts', right: 'if (isNumber && isOther) return Number(a) - Number(b);', wrong: 'if (isNumber && isOther) return a < b ? -1 : 1;', finds: 'not semver' },
    { model: 'renew.exhaust.ts', file: 'packages/core/src/server/reminders.ts', right: 'if (who === person) left -= 1;', wrong: '', finds: 'a-browser-keeps-its-place' },
    { model: 'settle.exhaust.ts', file: GET, right: "'durable_objects', 'vars'].includes(key)", wrong: "'durable_objects', 'vars', 'assets'].includes(key)", finds: 'nothing-is-dropped-unsaid' },
    { model: 'settle.exhaust.ts', file: GET, right: 'config.vars = { ...yours.vars, ...its.vars,', wrong: 'config.vars = { ...its.vars,', finds: 'a-variable-of-yours-is-lost' },
    { model: 'settle.exhaust.ts', file: GET, right: 'bindings: [...bound, ...more]', wrong: 'bindings: [...bound]', finds: 'a-binding-of-yours-is-lost' },
    // February 30 comes back as a day in March.
    { model: 'deferral.exhaust.ts', file: 'packages/core/src/shared/model.ts', right: 'new Date(value).toJSON()?.slice(0, 10) === value', wrong: '!Number.isNaN(Date.parse(value))', finds: 'only-days-on-the-calendar' },
    // What is no regular expression gets through, and throws where nobody expects it.
    { model: 'settings.fuzz.ts', file: CONFIG, right: "try { new RegExp(said, flags); } catch {", wrong: "try { void flags; } catch {", finds: 'throws at' },
  ],
} satisfies Mistakes;
