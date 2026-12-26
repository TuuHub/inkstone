import type { Mistakes } from '../models.ts';

const AUTH = 'packages/core/src/server/auth.ts';
const OAUTH = 'packages/core/src/server/oauth.ts';

export default {
  mistakes: [
    // Her row is not looked at again: the session that was written late would do.
    { model: 'entry.tla.ts', file: 'tests/model/entry.tla.ts', right: 'if (!session || left) return;\n  answered', wrong: 'if (!session) return;\n  answered', finds: 'whoIsPutOutIsServedNothing' },
    // The line keeps what it remembered of her.
    { model: 'entry.tla.ts', file: 'tests/model/entry.tla.ts', right: "level = 'read';\n  remembered = 'nothing';\n  line = 'none';", wrong: "level = 'read';", finds: 'noLineWritesAboveItsLevel' },
    // Whether the state the first mistake needs is ever come to.
    { model: 'entry.tla.ts', file: 'tests/model/entry.tla.ts', right: 'export const aLinkLetsInOnce', wrong: 'export const noSessionIsEverWrittenLate = () => !(left && session);\nexport const aLinkLetsInOnce', finds: 'noSessionIsEverWrittenLate' },

    // A code that was waiting is taken without looking whether the agent is still there.
    { model: 'grant.tla.ts', file: 'tests/model/grant.tla.ts', right: "code = 'spent';\n  if (!agent) return;", wrong: "code = 'spent';", finds: 'noTokenWithoutAnAgent' },
    { model: 'grant.tla.ts', file: 'tests/model/grant.tla.ts', right: 'export const aCodeIsGoodOnce', wrong: 'export const noCodeOutlivesItsAgent = () => !(code === \'fresh\' && !agent);\nexport const aCodeIsGoodOnce', finds: 'noCodeOutlivesItsAgent' },

    // A link is looked up and not taken: it lets in again and again.
    { model: 'entry.tear.ts', file: AUTH, right: "'DELETE FROM links WHERE hash = ? AND expires_at > ? RETURNING person'", wrong: "'SELECT person FROM links WHERE hash = ? AND expires_at > ?'", finds: 'a-link-lets-in-once' },
    // Her lines are looked for after her sessions are gone, so none is found and none is closed.
    { model: 'entry.tear.ts', file: 'packages/core/src/server/doors/people.ts', right: 'const lines = linesOf(id);\n    if (!everybody.remove(id)) return false;', wrong: 'if (!everybody.remove(id)) return false;\n    const lines = linesOf(id);', finds: 'who-is-out-hears-nothing' },
    // Signing out leaves the line open.
    { model: 'entry.tear.ts', file: 'packages/core/src/server/doors/account.ts', right: 'hangUp(here);\n', wrong: '\n', finds: 'who-is-out-hears-nothing' },

    { model: 'grant.tear.ts', file: OAUTH, right: 'DELETE FROM oauth_codes WHERE hash = ? RETURNING client, redirect, challenge, agent, expires_at AS until', wrong: 'SELECT client, redirect, challenge, agent, expires_at AS until FROM oauth_codes WHERE hash = ?', finds: 'a-code-is-good-once' },
    { model: 'grant.tear.ts', file: OAUTH, right: 'if (proof !== code.challenge)', wrong: 'if (!proof)', finds: 'only-the-one-that-asked' },
    { model: 'grant.tear.ts', file: OAUTH, right: 'return this.auth.agents().some((agent) => agent.id === code.agent) ?', wrong: 'return code.agent ?', finds: 'sent-away-is-given-nothing' },
  ],
} satisfies Mistakes;
