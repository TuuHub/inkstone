// How far along a draft is, and putting one off. One word on the page, one row
// in the properties and two menus everywhere else say the same thing.

import { dayOf, hasSteps, isDeferred, isLent, STAGES, type Post, type Stage } from '#core/shared/model.ts';
import { t } from '#core/shared/words.ts';
import { allows, roomOf, useWorld, type World } from './library.tsx';
import { Dot, stageName, untilWords, useSign, useStandingWords } from './parts.tsx';
import { pickDay } from '#ui/Over.tsx';
import { Button, day, Menu, Pop, say, type MenuItem } from './ui/ui.tsx';
import { undoing } from './undo.ts';

/** Choosing one is going on with it, so what was put off comes back. */
export const setStage = ({ sync }: World, posts: Post[], stage: Stage): void => { for (const post of posts) sync.update('post', post.id, { stage, ...(post.deferred ? { deferred: '' } : {}) }); };

function defer({ sync }: World, posts: Post[], until: string): void {
  for (const { id } of posts) sync.update('post', id, { deferred: until });
  // As they were when the menu opened.
  say(untilWords(until), { action: undoing(sync, () => { for (const { id, deferred } of posts) sync.update('post', id, { deferred }); }) });
}

const inDays = (days: number, now = new Date()) => dayOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() + days));

/** Until when, the nearest first. */
export function deferItems(world: World, posts: Post[]): MenuItem[] {
  const now = new Date();
  const days: [id: string, label: string, day: string][] = [
    ['tomorrow', t('Tomorrow'), inDays(1)],
    ['week', t('Next Monday'), inDays((8 - now.getDay()) % 7 || 7)],
    ['month', t('Next month'), dayOf(new Date(now.getFullYear(), now.getMonth() + 1, 1))],
  ];
  const [first] = posts;
  const until = first && isDeferred(first) && posts.every(({ deferred }) => deferred === first.deferred) ? first.deferred : null;
  return [
    ...days.filter(([, , on], index) => days.findIndex(([, , other]) => other === on) === index)
      .map(([id, label, on]): MenuItem => ({ id, label, hint: day(`${on}T00:00`), checked: on === until, run: () => defer(world, posts, on) })),
    { id: 'day', label: t('Pick a day…'), checked: false, run: () => void pickDay(t('Defer until'), inDays(1), until && until !== 'someday' ? until : '').then((on) => { if (on) defer(world, posts, on); }) },
    { id: 'someday', label: t('No date'), checked: until === 'someday', run: () => defer(world, posts, 'someday') },
    ...(posts.some(({ deferred }) => deferred) ? [{ id: 'resume', label: t('Back to drafts'), icon: 'back', apart: true, run: () => { for (const { id } of posts) world.sync.update('post', id, { deferred: '' }); } }] satisfies MenuItem[] : []),
  ];
}

export const stageItems = (world: World, posts: Post[]): MenuItem[] =>
  STAGES.map((stage) => ({ id: stage, label: stageName(stage, roomOf(world, posts[0]!)), icon: <Dot state={stage} />, checked: posts.every((post) => !isDeferred(post) && post.stage === stage), run: () => setStage(world, posts, stage) }));

/**
 * What there is of both in one menu, for where the word itself is pressed. Only what is to go out can be put off,
 * and not by somebody it was shared with alone.
 */
function items(world: World, post: Post): MenuItem[] {
  const room = roomOf(world, post);
  if (!hasSteps(room)) return deferItems(world, [post]);
  const { sync } = world;
  const off = () => {
    sync.update('space', post.space, { steps: false });
    say(t('Writing status is off'), { action: undoing(sync, () => sync.update('space', post.space, { steps: true })) });
  };
  return [
    ...stageItems(world, [post]),
    ...(room.kind === 'site' && !isLent(post.space) ? [{ id: 'defer', label: t('Defer'), icon: <Dot state="deferred" />, apart: true, more: deferItems(world, [post]) }] satisfies MenuItem[] : []),
    // For all that is in the same space. The switch to have it back is in the settings.
    ...(!isLent(post.space) && allows(world, 'manage', 'all') ? [{ id: 'off', label: t('Turn off status'), icon: 'close', apart: true, run: off }] satisfies MenuItem[] : []),
  ];
}

/** The word for how a draft stands, and behind it the others it could be. */
export function StageWord({ post, fixed, className, plain }: { post: Post; /** Only to be read here. */ fixed?: boolean; className?: string; /** In place of its sign, where it has none. */ plain?: React.ReactNode }) {
  const world = useWorld();
  const sign = useSign(post);
  const words = useStandingWords(post);
  // Where nobody says how far along a draft is, it has no sign of it either.
  const shown = <>{sign !== 'writing' || hasSteps(roomOf(world, post)) ? <Dot state={sign} /> : plain}{words}</>;
  if (fixed) return <span className={className}>{shown}</span>;
  return (
    <Pop label={t('Status')} button={(props) => <button type="button" className={className} {...props}>{shown}</button>}>
      {(close) => <Menu items={items(world, post)} onDone={close} />}
    </Pop>
  );
}

/** At the foot of a draft on the day it is back: go on with it, or put it off again. */
export function BackBar({ post }: { post: Post }) {
  const world = useWorld();
  return (
    <div className="agent-bar" role="region" aria-label={t('Status')}>
      <Dot state="back" />
      <div className="agent-said"><p>{untilWords(post.deferred)}</p></div>
      <Pop label={t('Defer again')} placement="top-end" button={(props) => <Button kind="plain" {...props}>{t('Defer again')}</Button>}>
        {(close) => <Menu items={deferItems(world, [post]).filter(({ id }) => id !== 'resume')} onDone={close} />}
      </Pop>
      <Button kind="main" onClick={() => world.sync.update('post', post.id, { deferred: '' })}>{t('Resume')}</Button>
    </div>
  );
}
