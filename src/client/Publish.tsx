import * as React from 'react';

import type { Issue } from '#core/shared/checks.ts';
import { bodyId, isKeptBack, slugFor, type Post } from '#core/shared/model.ts';
import { BROUGHT, listed, relay, t } from '#core/shared/words.ts';
import { takeDown } from './actions.ts';
import { api, Refused } from './api.ts';
import { Ask } from './Docs.tsx';
import { Icon } from '#ui/icons.tsx';
import { SwitchRow } from '#ui/Rows.tsx';
import { languageName, nameOf, publicUrl, useLastRelease, usePosts, useStatus, useWorld, type Reading } from './library.tsx';
import { Dot, STATE_NAMES, useStanding } from './parts.tsx';
import { Faces, inShort, needItems, useNeeds, type Seeing } from './Waiting.tsx';
import { asLocal, Button, DayTime, moment, Pop, say } from './ui/ui.tsx';

export function Issues({ issues, onIssue }: { issues: Issue[]; onIssue: (issue: Issue) => void }) {
  return (
    <ul className="issues">
      {issues.map((issue, index) => (
        <li key={index}>
          <button type="button" data-level={issue.level} onClick={() => onIssue(issue)}><Icon name="warn" /><span>{issue.message}</span></button>
        </li>
      ))}
    </ul>
  );
}

function Step({ state, children }: { state: 'done' | 'now' | 'next' | 'bad'; children: React.ReactNode }) {
  return (
    <li data-state={state}>
      <span className="step-mark">{state === 'done' ? <Icon name="check" /> : state === 'bad' ? <Icon name="close" /> : <i />}</span>
      <span>{children}</span>
    </li>
  );
}

/** From the button to the page a reader gets, said step by step. */
function Progress({ post }: { post: Post }) {
  const { library } = useWorld();
  const release = useLastRelease(post.id);
  if (!release) return null;
  const { state, error, createdAt, liveAt } = release;
  const down = release.kind === 'unpublish';
  // A page of our own needs nobody to be told, and not every site has said whom to tell.
  const elsewhere = !release.quiet && !release.url?.startsWith(`${library.origin}/`);
  const told = state === 'live' || state === 'late' || (state === 'sent' && Date.now() - Date.parse(createdAt) > 400);
  return (
    <ol className="steps">
      <Step state="done">{down ? t('Unpublished') : t('Sent')} · {moment(createdAt)}</Step>
      {(elsewhere || state === 'failed') && <Step state={state === 'failed' ? 'bad' : told ? 'done' : 'now'}>{state === 'failed' ? relay(error ?? '') : t('Site notified')}</Step>}
      <Step state={state === 'live' ? 'done' : state === 'late' ? 'bad' : state === 'failed' ? 'next' : 'now'}>
        {state === 'live' ? `${down ? t('Taken down') : t('Live')}${liveAt ? ` · ${moment(liveAt)}` : ''}` : state === 'late' ? relay(error ?? '') : down ? t('Waiting to come down') : t('Waiting to go live')}
      </Step>
    </ol>
  );
}

const nextMorning = (now = new Date()) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 9);

/** What somebody still waits for here. It stops nothing, and is good to know before it goes out. */
function Still({ post, seeing, onDone }: { post: Post; seeing: Seeing; onDone: () => void }) {
  const needs = (useNeeds().get(post.id) ?? []).filter(({ kind }) => kind === 'answer' || kind === 'changes');
  const items = needs.flatMap((need) => needItems(post, [need], seeing).map((item) => (need.kind === 'changes' ? { ...item, icon: <Faces of={need.by} />, label: inShort(need) } : item)));
  if (!items.length) return null;
  return (
    <ul className="issues still scroll">
      {items.map(({ id, icon, label, hint, run }) => (
        <li key={id}><button type="button" onClick={() => { onDone(); run?.(); }}>{typeof icon === 'string' ? <Icon name={icon} /> : icon}<span>{label}</span><small>{hint}</small></button></li>
      ))}
    </ul>
  );
}

export function Publish({ post, reading, narrow, open, seeing, onOpen, onIssue }: {
  post: Post;
  reading: Reading;
  /** Then it is a sign, and the word is on what it opens. */
  narrow: boolean;
  open: boolean;
  seeing: Seeing;
  onOpen: (open: boolean) => void;
  onIssue: (issue: Issue) => void;
}) {
  const world = useWorld();
  const { sync } = world;
  const standing = useStanding(post);
  const status = useStatus();
  const release = useLastRelease(post.id);
  const [busy, setBusy] = React.useState(false);
  /** The time that is being chosen. */
  const [at, setAt] = React.useState<string | null>(null);
  // One without an address gets the one shown here as it goes out.
  const posts = usePosts();
  const slug = post.slug || post.live?.fields.slug || (post.title.trim() ? slugFor(post, posts) : '');
  const issues = reading.issues.filter(({ field }) => field !== 'slug');
  const stops = issues.filter((issue) => issue.level === 'stop');
  // Nobody puts out what they have not seen.
  const held = busy || stops.length > 0 || !reading.whole;
  const langs = Object.entries(reading.texts).filter(([lang, text]) => lang === post.lang || !text.empty).map(([lang]) => lang);
  const going = langs.filter((lang) => !isKeptBack(post, lang));
  /** Readers have an older one in this language, and go on having it. */
  const stays = langs.filter((lang) => !going.includes(lang) && post.live?.fields.langs?.includes(lang) && post.live.bodies[bodyId(post, lang)]);
  const send = (lang: string, on: boolean) => sync.update('post', post.id, { keptBack: [...(post.keptBack ?? []).filter((one) => one !== lang), ...(on ? [] : [lang])] });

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
      const status = error instanceof Refused ? error.status : 0;
      say(status === 409 ? t('Not published, it was just edited. Review it first') : status === 422 ? t('Not published, something needs fixing') : t('Not published, the server did not answer'), { bad: true });
    } finally {
      setBusy(false);
    }
  };
  /** What was typed a moment ago has to be there before it is sent out. A page just opened sends nothing until the server greets it. */
  const sent = async () => {
    if (!['starting', 'offline', 'signed-out'].includes(sync.status)) await sync.handedOver(4_000);
    for (let tries = 0; ['starting', 'sending'].includes(sync.status) && tries < 40; tries += 1) await new Promise((resolve) => { window.setTimeout(resolve, 100); });
    if (sync.status === 'starting' || sync.status === 'offline') throw new Error('The server did not answer');
  };
  const publish = () => act(async () => {
    if (!post.slug) sync.update('post', post.id, { slug }, true);
    await sent();
    await api.publish(post.id, sync.sight(post.id));
  });

  if (standing === 'archived') return null;
  const address = publicUrl(world, { ...post, slug });
  const { due } = post;
  /** Sending the same once more would not do. */
  const brought = release?.kind === 'publish' && release.state === 'failed' && release.error === BROUGHT;
  const canSend = !due && (!post.live || standing === 'news');
  const schedule = (at: string) => act(async () => {
    if (!post.slug) sync.update('post', post.id, { slug }, true);
    await sent();
    await api.schedule(post.id, new Date(at).toISOString());
    setAt(null);
  });
  const label = canSend ? (post.live ? t('Update') : t('Publish')) : STATE_NAMES[standing];
  // Broken after a slash rather than in a word, where it has to be.
  const shown = decodeURIComponent(address).replace(/^https?:\/\//u, '').split(/(?<=\/)/u).map((part, at) => <React.Fragment key={at}>{at > 0 && <wbr />}{part}</React.Fragment>);
  const who = post.visibility === 'unlisted' ? t('Anyone with the link can read it') : t('Everyone can read it');
  const what = (
    <p className="publish-what">
      {going.length > 1 && `${listed(going.map(languageName))} · `}{post.live ? t('Replaces what is live now') : reading.texts[post.lang]?.gated ? t('{who}, up to the paywall', { who }) : who}
    </p>
  );
  return (
    <Pop
      label={t('Publish')}
      placement="bottom-end"
      className="publish"
      open={open}
      onOpen={onOpen}
      button={(props) => (
        <Button {...props} kind={canSend ? 'plain' : 'quiet'} icon={narrow && canSend ? 'up' : undefined} label={narrow ? label : undefined} className={`publish-button ${narrow ? 'button-icon' : ''}`} data-standing={standing} data-asked={post.asked ? '' : undefined}>
          {canSend ? (narrow ? undefined : label) : <><Dot state={standing} />{!narrow && label}</>}
        </Button>
      )}
    >
      {(close) => (
        <>
          <div className="publish-top">
            {slug
              ? <p className="publish-url">{post.live ? <a href={address} target="_blank" rel="noopener">{shown}</a> : shown}</p>
              : what}
            <Ask of="publish" onOpen={close} />
          </div>
          {at === null && langs.length > 1 && (
            <div className="publish-langs">
              {langs.filter((lang) => lang !== post.lang).map((lang) => <SwitchRow key={lang} name={t('Publish {language} as well', { language: languageName(lang) })} on={going.includes(lang)} onChange={(on) => send(lang, on)} />)}
              {stays.length > 0 && <p className="publish-held">{t('Readers keep the {languages} they have', { languages: listed(stays.map(languageName)) })}</p>}
            </div>
          )}
          {at !== null ? (
            <form className="publish-time" onSubmit={(event) => { event.preventDefault(); void schedule(at); }}>
              <DayTime label={t('Schedule')} autoFocus min={asLocal(new Date())} value={at} onChange={setAt} />
              <div className="publish-foot">
                <Button onClick={() => setAt(null)}>{t('Cancel')}</Button>
                <Button kind="main" type="submit" disabled={busy || status === 'offline' || !(Date.parse(at) > Date.now())}>{t('Schedule')}</Button>
              </div>
            </form>
          ) : due ? (
            <>
              <p className="publish-what">{due.trouble ? t('Did not go out on time') : t('Goes out {when}', { when: moment(due.at) })}</p>
              {due.trouble === 'failed' && <p className="publish-held">{t('It was tried several times and could not be published')}</p>}
              {due.trouble !== 'failed' && (due.trouble === 'right' || due.held.length > 0) && <p className="publish-held">{due.trouble === 'right' ? t('Whoever chose the time may no longer publish') : due.trouble ? t('{by} changed it', { by: listed(due.held.map((by) => nameOf(world, by))) }) : t('{by} changed it, choose the time again to confirm', { by: listed(due.held.map((by) => nameOf(world, by))) })}</p>}
              {issues.length > 0 && <Issues issues={issues} onIssue={onIssue} />}
              <div className="publish-foot">
                <Button disabled={busy || status === 'offline'} onClick={() => void act(() => api.unschedule(post.id))}>{t('Unschedule')}</Button>
                <Button kind="plain" disabled={held} onClick={() => setAt(asLocal(due.trouble ? nextMorning() : new Date(due.at)))}>{t('Change time')}</Button>
                <Button kind="main" disabled={held || status === 'offline'} onClick={() => void publish()}>{t('Publish now')}</Button>
              </div>
            </>
          ) : canSend ? (
            <>
              {brought ? <p className="publish-what">{relay(BROUGHT)}</p> : slug && what}
              {issues.length > 0 && <Issues issues={issues} onIssue={onIssue} />}
              <Still post={post} seeing={seeing} onDone={close} />
              <div className="publish-foot">
                {post.live && <Button className="take-down" disabled={busy || status === 'offline'} onClick={() => { close(); void takeDown(post); }}>{t('Unpublish')}</Button>}
                <Button kind="plain" disabled={held || status === 'offline'} onClick={() => setAt(asLocal(nextMorning()))}>{t('Schedule')}</Button>
                <Button kind="main" disabled={held || status === 'offline'} onClick={() => void publish()}>
                  {status === 'offline' ? t('Offline') : stops.length ? t('{n} thing to fix|{n} things to fix', { n: stops.length }) : post.live ? t('Update') : t('Publish')}
                </Button>
              </div>
            </>
          ) : (
            <>
              <Progress post={post} />
              <div className="publish-foot">
                <Button className="take-down" disabled={busy || status === 'offline'} onClick={() => { close(); void takeDown(post); }}>{t('Unpublish')}</Button>
                {standing === 'trouble' && (brought
                  ? <Button kind="main" disabled={held} onClick={() => void publish()}>{t('Update')}</Button>
                  : <Button kind="main" disabled={busy} onClick={() => void act(() => api.retry(release!.id))}>{t('Try again')}</Button>)}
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
