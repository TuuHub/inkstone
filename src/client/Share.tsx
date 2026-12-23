// Handing out one post or one space: to people who come in by name, and to
// whoever has a link. The same here for both, so that it is learned once.

import { useQuery } from '@tanstack/react-query';
import * as React from 'react';

import { LENDS, seesPost, seesSpace, type Permission } from '#core/shared/may.ts';
import { below, isByHand, isLent, OWNER, type Post, type Shared, type ShareHow, type Space } from '#core/shared/model.ts';
import { t } from '#core/shared/words.ts';
import { ask, askAgain, useAskAgain } from './answers.ts';
import { api, Refused, type Member } from './api.ts';
import { Ask } from './Docs.tsx';
import { Icon } from '#ui/icons.tsx';
import { allows, useKind, usePosts, useWorld } from './library.tsx';
import { ByMark } from './Marks.tsx';
import { Copied, MAY, NoAnswer, type Level } from './parts.tsx';
import { spaceName, useSpaces } from './spaces.tsx';
import { sure } from '#ui/Over.tsx';
import { Button, Dialog, Menu, Pop, say, Switch, type MenuItem } from './ui/ui.tsx';

const failed = () => say(t('That did not work, try again'), { bad: true });
/** People say what they think in words. Only agents suggest a change as such. */
export const PERSON_MAY: Record<Level, string> = { ...MAY, suggest: t('Comment@ability') };
export const calledOf = ({ name, email }: Pick<Member, 'name' | 'email'>): string => name || email;

/** A link that lets one person in, to be sent in whatever way they talk. */
export function Handed({ link }: { link: string }) {
  return (
    <>
      <Copied name={t('Link')} text={link} />
      <p>{t('Works once, within 7 days, however you send it')}</p>
    </>
  );
}

/** How far somebody may go in one place, and the way to take it back. */
export function LentLevel({ value, label, more = [], onChange }: { value: Permission; label: string; more?: MenuItem[]; onChange: (value: Permission) => void }) {
  return (
    <Pop label={label} placement="bottom-end" button={(props) => <Button className="lend-may" aria-label={`${label} ${PERSON_MAY[value]}`} {...props}>{PERSON_MAY[value]}<Icon name="down" size={12} /></Button>}>
      {(close) => <Menu onDone={close} items={[...LENDS.map((level) => ({ id: level, label: PERSON_MAY[level], checked: level === value, run: () => onChange(level) })), ...more]} />}
    </Pop>
  );
}

/** Takes a place back from somebody. With nothing else of theirs here, they are out, so that is asked. */
export async function takeBack(person: Member, place: string): Promise<void> {
  const last = person.spaces?.length === 0 && Object.keys(person.places).every((id) => id === place);
  if (last && !await sure(t('Remove {name}?', { name: calledOf(person) }), t('Remove'), person.seenAt ? t('They are signed out at once. What they wrote stays') : undefined)) return;
  await api.lend(place, person.id, null).then(() => askAgain(ask.people), failed);
}

/** Who sees it, and one more. For the owner alone, as only they let anybody in. */
function WithPeople({ place, isIn, sees }: { place: string; /** Whether they see the whole space it is in. */ isIn: (person: Member) => boolean; sees: (person: Member) => boolean }) {
  const { library } = useWorld();
  const people = useQuery(ask.people);
  // Heard of as soon as somebody comes in, or calls themselves something else.
  useAskAgain(ask.people, library.people);
  const [who, setWho] = React.useState('');
  const [level, setLevel] = React.useState<Permission>('write');
  const [wrong, setWrong] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [made, setMade] = React.useState<{ id: string; link: string } | null>(null);
  const all = people.data ?? [];
  const here = all.filter(sees);
  const words = who.trim().toLowerCase();
  const others = all.filter((person) => !sees(person) && (!words || `${person.name}\n${person.email}`.toLowerCase().includes(words)));

  const invite = (whom: string) => {
    if (busy || !whom) return;
    setBusy(true);
    setWrong('');
    api.shareWith(place, whom, level).then(({ person, link }) => {
      setWho('');
      setMade(link ? { id: person.id, link } : null);
      askAgain(ask.people);
      if (!link) say(t('Shared with {name}', { name: calledOf(person) }));
    }, (error: unknown) => setWrong(error instanceof Refused && error.data.error === 'who' ? t('Check the name or email') : t('That did not work, try again'))).finally(() => setBusy(false));
  };
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    // Somebody of that name who is here already is who is meant.
    const same = all.filter((person) => [person.name, person.email].some((name) => name && name.toLowerCase() === words));
    if (same.length === 1 && sees(same[0]!)) return setWrong(t('{name} sees it already', { name: calledOf(same[0]!) }));
    invite(same.length === 1 ? same[0]!.id : who.trim());
  };
  const change = (person: Member, may: Permission) => void api.lend(place, person.id, may).then(() => askAgain(ask.people), failed);
  const again = (person: Member) => void api.linkFor(person.id).then((link) => { setMade({ id: person.id, link }); askAgain(ask.people); }, failed);

  return (
    <>
      <form className="lend-ask" onSubmit={submit} noValidate>
        <input className="field" value={who} placeholder={t('Name or email')} aria-label={t('Name or email')} aria-invalid={wrong ? true : undefined} maxLength={120} autoComplete="off" autoCapitalize="off" spellCheck={false} onChange={(event) => { setWrong(''); setWho(event.target.value); }} />
        <LentLevel value={level} label={t('Permission')} onChange={setLevel} />
        <Button kind="main" type="submit" disabled={busy || !words}>{t('Invite')}</Button>
      </form>
      {wrong && <p role="alert">{wrong}</p>}
      {others.length > 0 && (
        <ul className="lend-known" aria-label={t('Already here')}>
          {others.slice(0, 4).map((person) => <li key={person.id}><button type="button" disabled={busy} onClick={() => invite(person.id)}><ByMark by={person.id} size={18} /><span>{calledOf(person)}</span></button></li>)}
        </ul>
      )}
      <NoAnswer to={people} />
      <ul className="lend-people">
        <li><div className="lend-one"><ByMark by={OWNER} size={24} /><span className="lend-name">{library.person?.name}</span><span className="lend-fixed">{t('Owner')}</span></div></li>
        {here.map((person) => {
          const lent = person.places[place];
          const more: MenuItem[] = [
            ...(person.seenAt ? [] : [{ id: 'link', label: t('New link'), icon: 'link' as const, apart: true, run: () => again(person) }]),
            { id: 'off', label: t('Remove'), icon: 'close', danger: true, apart: Boolean(person.seenAt), run: () => void takeBack(person, place) },
          ];
          const note = person.seenAt ? (isIn(person) ? t('Sees the whole space') : '') : person.waits ? t('Not here yet') : t('Link expired');
          return (
            <li key={person.id}>
              <div className="lend-one">
                <ByMark by={person.id} size={24} />
                <span className="lend-name">{calledOf(person)}{note && <span>{note}</span>}</span>
                {lent ? <LentLevel value={lent.may} label={calledOf(person)} more={more} onChange={(may) => change(person, may)} /> : <span className="lend-fixed">{person.without.length ? t('Custom@may') : PERSON_MAY[person.may]}</span>}
              </div>
              {made?.id === person.id && !person.seenAt && <div className="lend-made"><b>{t('Send this link to {name}', { name: calledOf(person) })}</b><Handed link={made.link} /></div>}
            </li>
          );
        })}
      </ul>
    </>
  );
}

type Open = 'off' | 'read' | 'suggest';
type How = { open: boolean } & ShareHow;
/** Hands a post, or a whole space, to whoever has its link, until it is taken back. */
function WithLink({ shared, onSend, under = false, onHelp }: { shared: Shared | null; onSend: (how: How) => Promise<unknown>; /** Whether there is something under it to take along. */ under?: boolean; onHelp: () => void }) {
  const { library } = useWorld();
  const id = React.useId();
  const [busy, setBusy] = React.useState(false);
  const send = (how: How) => {
    if (busy) return;
    setBusy(true);
    onSend(how).catch(failed).finally(() => setBusy(false));
  };
  const set = (open: Open) => send({ open: open !== 'off', remarks: open === 'suggest' });
  const now: Open = !shared ? 'off' : shared.remarks ? 'suggest' : 'read';
  const names: Record<Open, string> = { off: t('Off@link'), read: PERSON_MAY.read, suggest: PERSON_MAY.suggest };
  const address = shared && `${library.origin}/n/${shared.key}`;
  return (
    <div className="lend-link">
      <div className="lend-one">
        <span className="lend-mark"><Icon name="link" size={14} /></span>
        <span className="lend-name lend-what">{t('Anyone with the link@who')}<Ask of="notes" at={t('Share by link')} onOpen={onHelp} /></span>
        <Pop label={t('Anyone with the link@who')} placement="bottom-end" button={(props) => <Button className="lend-may" aria-label={`${t('Anyone with the link@who')} ${names[now]}`} disabled={busy} {...props}>{names[now]}<Icon name="down" size={12} /></Button>}>
          {(close) => <Menu onDone={close} items={(['off', 'read', 'suggest'] as const).map((id) => ({ id, label: names[id], checked: id === now, run: () => set(id) }))} />}
        </Pop>
      </div>
      {address && (
        <>
          <div className="lend-address"><code>{address.replace(/^https?:\/\//u, '')}</code><Button onClick={() => void navigator.clipboard.writeText(address).then(() => say(t('Copied')))}>{t('Copy')}</Button></div>
          {under && <div className="lend-one lend-under"><label className="lend-name" htmlFor={`${id}under`}>{t('Include all pages under it')}</label><Switch id={`${id}under`} label={t('Include all pages under it')} on={shared.under === true} onChange={(on) => send({ open: true, under: on })} /></div>}
          <div className="lend-one lend-under">
            <label className="lend-name" htmlFor={`${id}code`}>{t('Access code')}</label>
            {shared.code && <button type="button" className="lend-code" aria-label={t('Copy {name}', { name: t('Access code') })} onClick={() => void navigator.clipboard.writeText(shared.code!).then(() => say(t('Copied')))}>{shared.code}</button>}
            <Switch id={`${id}code`} label={t('Access code')} on={Boolean(shared.code)} onChange={(on) => send({ open: true, code: on })} />
          </div>
        </>
      )}
    </div>
  );
}

/** On a post: everything there is to sharing it. Who may publish but does not own this has the link alone. */
export function Share({ post }: { post: Post }) {
  const { may, out, word } = useShared(post);
  if (!may) return null;
  return (
    <Pop label={t('Share')} placement="bottom-end" className="lend" button={(props) => <Button aria-pressed={out} {...props}>{word}</Button>}>
      {(close) => <Sharers post={post} onHelp={close} />}
    </Pop>
  );
}

/** Whether a post can be shared from here, and whether it is by now. */
export function useShared(post: Post): { may: boolean; out: boolean; word: string } {
  const world = useWorld();
  const { library } = world;
  const { data } = useQuery({ ...ask.people, enabled: library.owner });
  const note = useKind(post) === 'notes';
  const out = Boolean(post.shared) || (data ?? []).some(({ places }) => Object.hasOwn(places, post.id));
  return { may: (allows(world, 'publish', post) || library.owner) && !isLent(post.space), out, word: note && out ? t('Shared') : t('Share') };
}

/** What sharing one post takes, for whatever it hangs on. */
export function Sharers({ post, onHelp }: { post: Post; onHelp: () => void }) {
  const { library } = useWorld();
  const posts = usePosts();
  return (
    <>
      {library.owner && <WithPeople place={post.id} isIn={(person) => seesSpace(person, post.space)} sees={(person) => seesPost(person, post)} />}
      <WithLink shared={post.shared} onSend={(how) => api.share(post.id, how)} under={post.shared?.under === true || below(posts, post.id).length > 0} onHelp={onHelp} />
    </>
  );
}

/** The space that is being shared. Its menu opens this from more than one place. */
let sharing: string | null = null;
const sharers = new Set<() => void>();
export function shareSpace(id: string | null): void {
  sharing = id;
  for (const listener of sharers) listener();
}
export function Sharing() {
  const id = React.useSyncExternalStore((listener) => { sharers.add(listener); return () => sharers.delete(listener); }, () => sharing);
  const space = useSpaces().find((one) => one.id === id);
  return space ? <ShareSpace space={space} onClose={() => shareSpace(null)} /> : null;
}

/** A whole space, with all that will be in it. */
function ShareSpace({ space, onClose }: { space: Space; onClose: () => void }) {
  return (
    <Dialog onClose={onClose} className="dialog-sure dialog-lend" label={t('Share')}>
      <h2>{t('Share {name}', { name: spaceName(space) })}</h2>
      <div className="lend-all">
        <WithPeople place={space.id} isIn={() => false} sees={(person) => seesSpace(person, space.id)} />
        {(isByHand(space) || space.shared) && <WithLink shared={space.shared ?? null} onSend={(how) => api.shareAll(space.id, how)} onHelp={onClose} />}
      </div>
    </Dialog>
  );
}
