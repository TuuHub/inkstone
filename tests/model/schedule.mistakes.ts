import type { Known, Mistakes } from '../models.ts';

const SCHEDULE = 'packages/core/src/server/schedule.ts';
const RELEASE = 'packages/core/src/server/release.ts';
const USAGE = 'packages/core/src/server/usage.ts';
const PLAN = 'tests/model/schedule.tla.ts';
const COURSE = 'tests/model/release.tla.ts';

const known = (model: string, finds: string, why: string): Known => ({ model, finds, why });

export default {
  mistakes: [
    // The last look, after others were asked, left out: as the code is today.
    { model: 'schedule.tla.ts', file: PLAN, right: "if (due !== 'now' || !mayPublish) return;", wrong: "if (due !== 'now') return;", finds: 'nothingGoesOutWithoutRight' },
    { model: 'schedule.tla.ts', file: PLAN, right: "if (due !== 'now' || !mayPublish || isHeld) {", wrong: "if (due !== 'now' || !mayPublish) {", finds: 'nothingUnseenGoesOut' },
    // It can get out at all, or the rules above would hold of nothing.
    { model: 'schedule.tla.ts', file: PLAN, right: 'export const nothingUnseenGoesOut = () => !wentUnseen;', wrong: "export const nothingUnseenGoesOut = () => !wentUnseen;\nexport const itNeverGetsOut = () => phase !== 'out';", finds: 'itNeverGetsOut' },

    { model: 'schedule.tear.ts', file: SCHEDULE, right: 'if (post?.due) this.touched(post, by);\n    });\n    this.count();', wrong: '});\n    this.count();', finds: 'nothing-unseen-goes-out' },
    { model: 'schedule.tear.ts', file: SCHEDULE, right: "if (this.store.get('post', id)?.due) this.store.set('post', id, { due: null }, by);", wrong: '', finds: 'taken-back-has-no-time' },
    // Another time chosen, and the one there was is kept.
    { model: 'schedule.tear.ts', file: SCHEDULE, right: 'const due = { at: new Date(time).toISOString(), by, held: [], trouble: null };', wrong: 'const due = { at: post.due?.at ?? new Date(time).toISOString(), by, held: [], trouble: null };', finds: 'last-time-counts' },
    { model: 'schedule-lost.tear.ts', file: SCHEDULE, right: "if (!this.lets(due.by, space)) return fail('right');", wrong: '', finds: 'nothing-goes-out-without-right' },

    { model: 'release.tla.ts', file: COURSE, right: 'if (turn !== 1) return;', wrong: '', finds: 'takenBackStaysBack' },
    { model: 'release.tla.ts', file: COURSE, right: "if (releaseOfFirst !== 'sent') return;", wrong: "if (releaseOfFirst === 'none') return;", finds: 'whatWasReplacedStaysReplaced' },
    { model: 'release.tla.ts', file: COURSE, right: 'export const takenBackStaysBack = () => !isTakenBack || readers === 0;', wrong: "export const takenBackStaysBack = () => !isTakenBack || readers === 0;\nexport const theSecondNeverGetsOut = () => readers !== 2;", finds: 'theSecondNeverGetsOut' },

    // What was had before the wait, taken again after it: half of one and half of the next.
    { model: 'release.tear.ts', file: RELEASE, right: 'await this.ready(post, texts);\n    // While', wrong: 'await this.ready(post, texts);\n    texts.splice(0, texts.length, ...this.read(post));\n    // While', finds: 'readers-have-one-whole-version' },
    { model: 'release.tear.ts', file: RELEASE, right: "this.store.db.query('DELETE FROM published WHERE post = ?').run(id);", wrong: '', finds: 'the-post-says-what-readers-have' },
    { model: 'release.tear.ts', file: RELEASE, right: "this.settle(earlier.id, 'replaced', null);", wrong: '', finds: 'one-at-a-time-is-on-its-way' },

    { model: 'files.tear.ts', file: USAGE, right: 'for (const { body, names } of this.versions.values()) add(past, postOfBody(body), names);', wrong: '', finds: 'no-file-in-use-is-taken-away' },
    { model: 'files.tear.ts', file: USAGE, right: "for (const { post, content } of all<{ post: string; content: string }>('SELECT post, content FROM published')) add(now, post, namesIn(content));", wrong: '', finds: 'no-file-in-use-is-taken-away' },
  ],
  known: [
    known('schedule-unseen.tear.ts', 'nothing-unseen-goes-out', 'a later post is judged as it stood when the run began'),
    known('schedule-back.tear.ts', 'taken-back-stays-in', 'one taken back while the run is under way goes out'),
    known('schedule-time.tear.ts', 'last-time-counts', 'one given another time while the run is under way goes out'),
    known('schedule-right.tear.ts', 'nothing-goes-out-without-right', 'a right lost while others are asked is not looked at again'),
    known('schedule-tag.tear.ts', 'no-new-name-unseen', 'a tag renamed by an agent goes out unseen'),
    known('schedule-trouble.tear.ts', 'taken-back-has-no-time', 'trouble is written back over one that was taken back'),
    known('schedule-choosing.tear.ts', 'nothing-unseen-goes-out', 'what an agent writes while a time is chosen counts as agreed'),
    known('release-back.tear.ts', 'taken-back-stays-back', 'a publish on its way brings back what was taken back'),
    known('release-order.tear.ts', 'readers-have-what-was-sent-last', 'a publish that takes long undoes one asked for after it'),
    known('release-replaced.tear.ts', 'what-was-replaced-stays-replaced', 'a replaced release is failed, late or live once it is heard of'),
  ],
} satisfies Mistakes;
