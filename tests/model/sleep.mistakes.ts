import type { Mistakes } from '../models.ts';

const AUTH = 'packages/core/src/server/auth.ts';
const OAUTH = 'packages/core/src/server/oauth.ts';
const ASLEEP = 'tests/model/sleep.tla.ts';
const TRIES = 'tests/model/tries.tla.ts';

export default {
  mistakes: [
    // What was held in memory only: gone with the object.
    { model: 'sleep.tla.ts', file: ASLEEP, right: 'const KEPT = true;', wrong: 'const KEPT = false;', finds: 'aCeremonyInTimeSucceeds' },
    // Kept in storage, and not taken out of it.
    { model: 'sleep.tla.ts', file: ASLEEP, right: 'refusedInTime = true;\n  there = false;', wrong: 'refusedInTime = true;', finds: 'aChallengeIsGoodOnce' },
    // Kept in storage without looking at the time.
    { model: 'sleep.tla.ts', file: ASLEEP, right: 'const good = there && age < LASTS;', wrong: 'const good = there;', finds: 'nothingLateIsTaken' },
    { model: 'tries.tla.ts', file: TRIES, right: '  if (wrong === 0) return;\n  later();', wrong: '  if (wrong === 0) return;\n  later();\n  wait = 0;', finds: 'aWaitIsNotCutShort' },
    { model: 'tries.tla.ts', file: TRIES, right: '  if (wrong === 0) return;\n  later();', wrong: '  if (wrong === 0) return;\n  later();\n  count = 0;', finds: 'theCountIsNotForgotten' },

    // The question is looked up and not taken.
    { model: 'sleep.tear.ts', file: AUTH, right: "'DELETE FROM challenges WHERE challenge = ? AND expires_at > ? RETURNING 1'", wrong: "'SELECT 1 FROM challenges WHERE challenge = ? AND expires_at > ?'", finds: 'a-ceremony-is-good-once' },
    // Taken whenever it comes.
    { model: 'sleep.tear.ts', file: AUTH, right: '.get(challenge, Date.now()) !== null', wrong: '.get(challenge, 0) !== null', finds: 'nothing-late-is-taken' },
    { model: 'sleep.tear.ts', file: OAUTH, right: "'DELETE FROM oauth_codes WHERE hash = ? RETURNING client, redirect, challenge, agent, expires_at AS until'", wrong: "'SELECT client, redirect, challenge, agent, expires_at AS until FROM oauth_codes WHERE hash = ?'", finds: 'a-code-is-good-once' },
    // The count is kept, and not how long to wait.
    { model: 'sleep.tear.ts', file: AUTH, right: '.run(hash(what), wrong, wrong < FREE_TRIES', wrong: '.run(hash(what), wrong, wrong > 0', finds: 'a-wait-is-not-cut-short' },
  ],
} satisfies Mistakes;
