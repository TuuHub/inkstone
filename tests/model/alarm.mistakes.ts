import type { Mistakes } from '../models.ts';

const PLAN = 'tests/model/alarm.tla.ts';
const EDGE_JOURNEY = 'alarm.tear.ts';
const EDGE = 'packages/core/src/server/edge.ts';
const SCHEDULE = 'packages/core/src/server/schedule.ts';
const RELEASE = 'packages/core/src/server/release.ts';

export default {
  mistakes: [
    // As it was: an alarm that found a wrong setting was used up.
    { model: 'alarm.tla.ts', file: PLAN, right: "  if (isWrong) {\n    alarm = 'soon';\n    return;", wrong: "  if (isWrong) {\n    return;", finds: 'aPostThatWaitsHasAnAlarm' },
    // As it was: a job that throws takes the alarm with it, once the platform has given up.
    { model: 'alarm.tla.ts', file: PLAN, right: "if (isOtherBroken) alarm = 'soon';", wrong: "if (isOtherBroken) {\n    retried += 1;\n    if (retried < 3) alarm = 'soon';\n    return;\n  }", finds: 'aPostThatWaitsHasAnAlarm' },
    // As it was: publishing that goes wrong for good is tried for ever, and nobody hears of it.
    { model: 'alarm.tla.ts', file: PLAN, right: "else if (tries >= 2) post = 'told';\n    else {\n      tries += 1;", wrong: "else {\n      tries = 1;", finds: 'emporal propert' },
    // The tries counted in memory, which sleep takes.
    { model: 'alarm.tla.ts', file: PLAN, right: "  isAsleep = true;\n};\nexport const visit", wrong: "  isAsleep = true;\n  tries = 0;\n};\nexport const visit", finds: 'emporal propert' },

    { model: EDGE_JOURNEY, file: EDGE, right: "if (this.trouble) return this.arm(Date.now() + AGAIN_MS);", wrong: 'if (this.trouble) return;', finds: 'a-post-that-waits-has-an-alarm' },
    { model: EDGE_JOURNEY, file: RELEASE, right: '? this.atHome : null;', wrong: '? null : null;', finds: 'a-release-ends-live' },
    { model: EDGE_JOURNEY, file: SCHEDULE, right: "if (wait === undefined) return fail('failed');", wrong: 'if (wait === undefined) return 60_000;', finds: 'what-is-due-goes-out-or-is-told' },
    { model: EDGE_JOURNEY, file: RELEASE, right: "if (release.state === 'sent') this.alone(", wrong: 'if (!release) this.alone(', finds: 'a-release-ends-live' },
  ],
} satisfies Mistakes;
