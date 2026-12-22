import * as React from 'react';

import type { Issue } from '../shared/checks.ts';
import type { Post } from '../shared/model.ts';
import { t } from '../shared/words.ts';
import { api, Refused } from './api.ts';
import { Icon } from './icons.tsx';
import { languageName, publicUrl, useLastRelease, useStatus, useWorld, type Reading } from './library.tsx';
import { Dot, useStanding } from './parts.tsx';
import { Button, moment, Pop, say } from './ui/ui.tsx';

export function Issues({ issues, onIssue }: { issues: Issue[]; onIssue: (issue: Issue) => void }) {
  return (
    <ul className="issues">
      {issues.map((issue, index) => (
        <li key={index}>
          <button type="button" data-level={issue.level} onClick={() => onIssue(issue)}><Icon name="warn" size={14} /><span>{issue.message}</span></button>
        </li>
      ))}
    </ul>
  );
}

function Step({ state, children }: { state: 'done' | 'now' | 'next' | 'bad'; children: React.ReactNode }) {
  return (
    <li data-state={state}>
      <span className="step-mark">{state === 'done' ? <Icon name="check" size={14} /> : state === 'bad' ? <Icon name="close" size={14} /> : <i />}</span>
      <span>{children}</span>
    </li>
  );
}

/** From the button to the page a reader gets, said step by step. */
function Progress({ post }: { post: Post }) {
  const release = useLastRelease(post.id);
  if (!release) return null;
  const { state, error, createdAt, liveAt } = release;
  const down = release.kind === 'unpublish';
  const told = state === 'live' || state === 'late' || (state === 'sent' && Date.now() - Date.parse(createdAt) > 400);
  return (
    <ol className="steps">
      <Step state="done">{down ? t('Unpublish') : '发出'}，{moment(createdAt)}</Step>
      <Step state={state === 'failed' ? 'bad' : told ? 'done' : 'now'}>{state === 'failed' ? error : t('Site notified')}</Step>
      <Step state={state === 'live' ? 'done' : state === 'late' ? 'bad' : state === 'failed' ? 'next' : 'now'}>
        {state === 'live' ? `${down ? t('Taken down') : t('Live')}${liveAt ? `，${moment(liveAt)}` : ''}` : state === 'late' ? error : down ? t('Waiting to come down') : t('Waiting to go live')}
      </Step>
    </ol>
  );
}

/** Asks once more, in place: readers lose the page the moment it is done. */
function TakeDown({ disabled, onDone }: { disabled: boolean; onDone: () => void }) {
  const [sure, setSure] = React.useState(false);
  return (
    <Button
      disabled={disabled}
      className={sure ? 'take-down' : undefined}
      onBlur={() => setSure(false)}
      onClick={() => {
        setSure(!sure);
        if (sure) onDone();
      }}
    >
      {sure ? t('Confirm unpublish') : t('Unpublish')}
    </Button>
  );
}

export function Publish({ post, reading, open, onOpen, onIssue }: {
  post: Post;
  reading: Reading;
  open: boolean;
  onOpen: (open: boolean) => void;
  onIssue: (issue: Issue) => void;
}) {
  const world = useWorld();
  const { sync } = world;
  const standing = useStanding(post);
  const status = useStatus();
  const release = useLastRelease(post.id);
  const [busy, setBusy] = React.useState(false);
  const stops = reading.issues.filter((issue) => issue.level === 'stop');
  const langs = Object.entries(reading.texts).filter(([lang, text]) => lang === post.lang || !text.empty).map(([lang]) => lang);

  // The moment it is really out there deserves a word, wherever the eye is by then.
  const last = React.useRef(release?.state);
  React.useEffect(() => {
    if (last.current === 'sent' && release?.state === 'live' && release.kind === 'publish' && !open) {
      say(t('Live'), { action: { label: t('Open'), run: () => void window.open(release.url ?? '', '_blank', 'noopener') } });
    }
    last.current = release?.state;
  }, [release?.state, release?.kind, release?.url, open]);

  const act = async (work: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await work();
    } catch (error) {
      say(error instanceof Refused && error.status === 422 ? t('Not published, something needs fixing') : t('Not published, the server did not answer'), { bad: true });
    } finally {
      setBusy(false);
    }
  };
  const publish = () => act(async () => {
    // What was typed a moment ago has to be there before it is sent out.
    for (let tries = 0; sync.status === 'sending' && tries < 40; tries += 1) await new Promise((resolve) => { window.setTimeout(resolve, 100); });
    await api.publish(post.id);
  });

  const label = { draft: t('Publish'), news: t('Update'), live: t('Live'), going: t('Going live'), trouble: t('Did not go live'), archived: t('Publish') }[standing];
  if (standing === 'archived') return null;
  const canSend = standing === 'draft' || standing === 'news';
  return (
    <Pop
      label={t('Publish')}
      placement="bottom-end"
      className="publish"
      open={open}
      onOpen={onOpen}
      button={(props) => (
        <Button {...props} kind={canSend ? 'main' : 'quiet'} className="publish-button" data-standing={standing} data-asked={post.asked ? '' : undefined}>
          {!canSend && <Dot state={standing} />}
          {label}
        </Button>
      )}
    >
      {(close) => (
        <>
          {post.slug && (
            <p className="publish-url">
              {post.live
                ? <a href={publicUrl(world, post)} target="_blank" rel="noopener">{decodeURIComponent(publicUrl(world, post)).replace(/^https?:\/\//u, '')}<Icon name="out" size={12} /></a>
                : decodeURIComponent(publicUrl(world, post)).replace(/^https?:\/\//u, '')}
            </p>
          )}
          {canSend ? (
            <>
              <p className="publish-what">
                {langs.map(languageName).join('和')}版{post.live ? '会换成现在这一版' : post.visibility === 'unlisted' ? '，不公开：有网址才看得到' : '，所有人都看得到'}
              </p>
              {reading.issues.length > 0 && <Issues issues={reading.issues} onIssue={onIssue} />}
              <div className="publish-foot">
                {post.live && <TakeDown disabled={busy || status === 'offline'} onDone={() => void act(() => api.unpublish(post.id))} />}
                <Button kind="main" disabled={busy || stops.length > 0 || status === 'offline'} onClick={() => void publish()}>
                  {status === 'offline' ? t('Offline') : stops.length ? `${stops.length} 处要改` : post.live ? t('Update') : t('Publish')}
                </Button>
              </div>
            </>
          ) : (
            <>
              <Progress post={post} />
              <div className="publish-foot">
                <TakeDown disabled={busy || status === 'offline'} onDone={() => void act(() => api.unpublish(post.id))} />
                {standing === 'trouble' && <Button kind="main" disabled={busy} onClick={() => void act(() => api.retry(release!.id))}>{t('Try again')}</Button>}
                {standing === 'live' && <Button kind="plain" onClick={() => { close(); window.open(publicUrl(world, post), '_blank', 'noopener'); }}>{t('Open page')}</Button>}
              </div>
            </>
          )}
          {canSend && release && release.kind === 'unpublish' && release.state !== 'live' && release.state !== 'replaced' && <Progress post={post} />}
        </>
      )}
    </Pop>
  );
}
