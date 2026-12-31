import type { Mistakes } from '../models.ts';

const SCHEDULE = 'packages/core/src/server/schedule.ts';
const RELEASE = 'packages/core/src/server/release.ts';
const USAGE = 'packages/core/src/server/usage.ts';
const PLAN = 'tests/model/schedule.tla.ts';
const COURSE = 'tests/model/release.tla.ts';

export default {
  mistakes: [
    // The last look, after others were asked, left out.
    { model: 'schedule.tla.ts', file: PLAN, right: "if (due !== 'now' || !mayPublish || isDoubted) return;", wrong: "if (due !== 'now' || isDoubted) return;", finds: 'nothingGoesOutWithoutRight' },
    { model: 'schedule.tla.ts', file: PLAN, right: "if (due !== 'now' || !mayPublish || isDoubted) return;", wrong: "if (due !== 'now' || !mayPublish) return;", finds: 'nothingDoubtedGoesOut' },
    { model: 'schedule.tla.ts', file: PLAN, right: "if (due !== 'now' || !mayPublish || isHeld) {", wrong: "if (due !== 'now' || !mayPublish) {", finds: 'nothingUnseenGoesOut' },
    // It can get out at all, or the rules above would hold of nothing.
    { model: 'schedule.tla.ts', file: PLAN, right: 'export const nothingUnseenGoesOut = () => !wentUnseen;', wrong: "export const nothingUnseenGoesOut = () => !wentUnseen;\nexport const itNeverGetsOut = () => phase !== 'out';", finds: 'itNeverGetsOut' },

    { model: 'schedule.tear.ts', file: SCHEDULE, right: 'if (post?.due) this.touched(post, by);\n    });\n    this.count();', wrong: '});\n    this.count();', finds: 'nothing-unseen-goes-out' },
    { model: 'schedule.tear.ts', file: SCHEDULE, right: "if (this.store.get('post', id)?.due) this.store.set('post', id, { due: null }, by);\n    else this.forget(id);", wrong: '', finds: 'taken-back-has-no-time' },
    // Another time chosen, and the one there was is kept.
    { model: 'schedule.tear.ts', file: SCHEDULE, right: 'const due = { at: new Date(time).toISOString(), by,', wrong: 'const due = { at: post.due?.at ?? new Date(time).toISOString(), by,', finds: 'last-time-counts' },
    { model: 'schedule-lost.tear.ts', file: SCHEDULE, right: 'return Boolean(is && this.lets(due.by, is.space));', wrong: 'return Boolean(is);', finds: 'nothing-goes-out-without-right' },

    { model: 'release.tla.ts', file: COURSE, right: 'if (turn !== 1) return;', wrong: '', finds: 'takenBackStaysBack' },
    { model: 'release.tla.ts', file: COURSE, right: "if (releaseOfFirst !== 'sent') return;", wrong: "if (releaseOfFirst === 'none') return;", finds: 'whatWasReplacedStaysReplaced' },
    { model: 'release.tla.ts', file: COURSE, right: 'export const takenBackStaysBack = () => !isTakenBack || readers === 0;', wrong: "export const takenBackStaysBack = () => !isTakenBack || readers === 0;\nexport const theSecondNeverGetsOut = () => readers !== 2;", finds: 'theSecondNeverGetsOut' },

    // What was had before the wait, taken again after it: half of one and half of the next.
    { model: 'release.tear.ts', file: RELEASE, right: 'await this.ready(post, texts);\n    // While', wrong: 'await this.ready(post, texts);\n    texts.splice(0, texts.length, ...this.read(post));\n    // While', finds: 'readers-have-one-whole-version' },
    { model: 'release.tear.ts', file: RELEASE, right: "    this.out.drop(id);\n    this.store.set", wrong: '    this.store.set', finds: 'the-post-says-what-readers-have' },
    { model: 'release.tear.ts', file: RELEASE, right: "this.settle(earlier.id, 'replaced', null);", wrong: '', finds: 'one-at-a-time-is-on-its-way' },

    // What went wrong once, each by itself.
    { model: 'schedule-unseen.tear.ts', file: SCHEDULE, right: "if (due.held.length) return fail('changed');", wrong: '', finds: 'nothing-unseen-goes-out' },
    { model: 'schedule-back.tear.ts', file: SCHEDULE, right: '() => same() !== null && may()', wrong: '() => may()', finds: 'taken-back-stays-in' },
    { model: 'schedule-time.tear.ts', file: SCHEDULE, right: 'may() && !this.isChosen(id) && !isDoubted());', wrong: 'may() && !isDoubted());', finds: 'last-time-counts' },
    { model: 'schedule-right.tear.ts', file: SCHEDULE, right: 'same() !== null && may()', wrong: 'same() !== null', finds: 'nothing-goes-out-without-right' },
    { model: 'schedule-tag.tear.ts', file: SCHEDULE, right: 'if (post.due) this.touched(post, by); }', wrong: '}', finds: 'no-new-name-unseen' },
    { model: 'schedule-trouble.tear.ts', file: SCHEDULE, right: '&& !is.trouble ? is : null; };', wrong: '&& !is.trouble ? is : due; };', finds: 'taken-back-has-no-time' },
    { model: 'schedule-choosing.tear.ts', file: SCHEDULE, right: 'this.noted(postOfBody(body), by);', wrong: '', finds: 'nothing-unseen-goes-out' },
    { model: 'schedule-doubt.tear.ts', file: SCHEDULE, right: '!this.isChosen(id) && !isDoubted());', wrong: '!this.isChosen(id));', finds: 'nothing-doubted-goes-out' },
    { model: 'schedule-doubt.tear.ts', file: SCHEDULE, right: 'this.noted(id, by);\n    if (this.going', wrong: 'if (this.going', finds: 'nothing-doubted-goes-out' },
    { model: 'release-back.tear.ts', file: RELEASE, right: 'this.done.set(id, this.asked += 1);\n    const post', wrong: 'const post', finds: 'taken-back-stays-back' },
    { model: 'release-order.tear.ts', file: RELEASE, right: 'if ((this.done.get(id) ?? 0) > turn) return here.live && { release: here.live.release };', wrong: '', finds: 'readers-have-what-was-sent-last' },
    { model: 'release-replaced.tear.ts', file: RELEASE, right: "if (this.store.get('release', release.id)?.state === 'replaced') return;", wrong: '', finds: 'what-was-replaced-stays-replaced' },

    { model: 'files.tear.ts', file: USAGE, right: 'for (const { body, names } of this.versions.values()) add(past, postOfBody(body), names);', wrong: '', finds: 'no-file-in-use-is-taken-away' },
    { model: 'files.tear.ts', file: USAGE, right: "for (const { post, content } of all<{ post: string; content: string }>('SELECT post, content FROM published')) add(now, post, namesIn(contentOf(this.store.db, post, content)));", wrong: '', finds: 'no-file-in-use-is-taken-away' },
    // A time is put by after the owner has taken it back.
    { model: 'schedule-picking.tear.ts', file: SCHEDULE, right: 'if (!this.choosing.has(meanwhile)) return null;', wrong: '', finds: 'taken-back-has-no-time' },
  ],
} satisfies Mistakes;
