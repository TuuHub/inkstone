// What an agent did for one matter in several posts, as a row over them. It is
// kept or taken back whole, and each post can still be looked at by itself.

import * as React from 'react';

import { sentence, t } from '#core/shared/words.ts';
import { api } from './api.ts';
import { titleOf, useWorld } from './library.tsx';
import { ByMark } from './Marks.tsx';
import type { Whole } from '#core/shared/needs.ts';
import { Icon } from '#ui/icons.tsx';
import { go, to } from './route.ts';
import { sureToRevert } from './Changes.tsx';
import { ago, Button, Menu, moment, Pop, say } from './ui/ui.tsx';
import { keeping } from './undo.ts';

/** Taken back as soon as the notice is gone. */
const leaving = new Set<string>();
const AT_ONCE = 6;

function Row({ job, onLeave }: { job: Whole; onLeave: () => void }) {
  const { by, why, at, posts } = job;
  const { sync } = useWorld();
  const [busy, setBusy] = React.useState(false);
  const n = posts.length;
  const ids = posts.map(({ id }) => id);
  const each = async (one: (id: string) => Promise<unknown>) => {
    try {
      for (let from = 0; from < ids.length; from += AT_ONCE) {
        // All of them, so that nobody goes on while some are still on their way.
        const went = await Promise.allSettled(ids.slice(from, from + AT_ONCE).map(one));
        for (const each of went) if (each.status === 'rejected') throw each.reason;
      }
    } catch {
      say(t('Failed, try again'), { bad: true });
    }
  };
  const keep = () => {
    setBusy(true);
    const all: { post: string; kept: string | null }[] = [];
    // Those that went through can be taken back, even where others did not.
    void each(async (post) => { all.push({ post, kept: await api.keep(post, by, why) }); }).then(() => { setBusy(false); keeping(sync, all); });
  };
  const revert = () => {
    leaving.add(job.key);
    onLeave();
    let decided = false;
    const over = () => { decided = true; window.removeEventListener('pagehide', atEnd); };
    // Whoever closes the page meant what they said.
    const atEnd = () => { over(); for (const id of ids) void api.takeBack(id, by, why, true).catch(() => {}); };
    window.addEventListener('pagehide', atEnd);
    say(t('Reverted {n} post|Reverted {n} posts', { n }), {
      icon: 'undo',
      action: { label: t('Undo'), run: over },
      onGone: () => {
        const work = decided ? Promise.resolve() : each((id) => api.takeBack(id, by, why));
        over();
        void work.then(() => { leaving.delete(job.key); onLeave(); });
      },
    });
  };
  return (
    <li className="want">
      <span className="want-mark"><ByMark by={by} size={34} /></span>
      {/* Which they are decides nothing, so it is no button beside those that do. */}
      <Pop label={why || by} placement="bottom-start" button={(props) => (
        <button type="button" className="want-text want-look" disabled={busy} {...props}>
          <b><span>{why || t('{by} changed {n} post|{by} changed {n} posts', { by, n })}</span><Icon name="down" small /></b>
          <small data-tip={moment(at)}>{sentence([why && t('{by} changed {n} post|{by} changed {n} posts', { by, n }), ago(at)])}</small>
          <span className="unseen">{t('View')}</span>
        </button>
      )}>
        {(close) => <Menu items={posts.map((post) => ({ id: post.id, label: titleOf(post), run: () => go(to.post(post.id)) }))} onDone={close} />}
      </Pop>
      <Button disabled={busy} onClick={() => void sureToRevert([by], n).then((yes) => { if (yes) revert(); })}>{t('Revert all')}</Button>
      <Button kind="plain" disabled={busy} onClick={keep}>{t('Keep all')}</Button>
    </li>
  );
}

export function Jobs({ jobs }: { jobs: Whole[] }) {
  const [, look] = React.useReducer((n: number) => n + 1, 0);
  const shown = jobs.filter(({ key }) => !leaving.has(key));
  if (!shown.length) return null;
  return (
    <section>
      <h2>{t('Agent changes')}</h2>
      <ul className="wants">{shown.map((job) => <Row key={job.key} job={job} onLeave={look} />)}</ul>
    </section>
  );
}
