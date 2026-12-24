// Handing out one post or one space: to people who come in by name, and to
// whoever has a link. The same here for both, so that it is learned once.

import { useQuery } from '@tanstack/react-query';
import * as React from 'react';

import { LENDS, levelIn, seesPost, seesSpace, type Permission } from '#core/shared/may.ts';
import { below, isByHand, isLent, OWNER, type Post, type Shared, type ShareHow, type Space } from '#core/shared/model.ts';
import { t } from '#core/shared/words.ts';
import { ask, askAgain, useAskAgain } from './answers.ts';
import { api, Refused, type Member } from './api.ts';
import { Ask } from './Docs.tsx';
import { Icon } from '#ui/icons.tsx';
import { allows, useKind, usePosts, useWorld } from './library.tsx';
import { ByMark } from './Marks.tsx';
import { Copied, MAY, NoAnswer, type Level } from './parts.tsx';
import { overSpace, spaceName } from './spaces.tsx';
import { sure } from '#ui/Over.tsx';
import { Button, Dialog, Menu, Pop, say, type MenuItem } from './ui/ui.tsx';

const failed = () => say(t('That did not work, try again'), { bad: true });
const copy = (text: string) => void navigator.clipboard.writeText(text).then(() => say(t('Copied')), failed);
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
    <Pop label={label} placement="bottom-end" button={(props) => <Button className="lend-may" aria-label={`${label} ${PERSON_MAY[value]}`} {...props}>{PERSON_MAY[value]}<Icon name="down" small /></Button>}>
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
function WithPeople({ place, space, sees }: { place: string; /** The one it stands in. */ space: string; sees: (person: Member) => boolean }) {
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
  // Until they have come in by it. Over the list, where it is seen however long that is.
  const sent = made && here.find((person) => person.id === made.id && !person.seenAt);
  // Those who are let in elsewhere, once somebody is looked for.
  const others = !words ? [] : all.filter((person) => !sees(person) && `${person.name}\n${person.email}`.toLowerCase().includes(words));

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
      <form className="lend-ask field" onSubmit={submit} noValidate>
        <input value={who} placeholder={t('Invite by name or email')} aria-label={t('Name or email')} aria-invalid={wrong ? true : undefined} maxLength={120} autoComplete="off" autoCapitalize="off" spellCheck={false} onChange={(event) => { setWrong(''); setWho(event.target.value); }} />
        {words && <LentLevel value={level} label={t('Permission')} onChange={setLevel} />}
        {words && <Button kind="main" type="submit" disabled={busy}>{t('Invite')}</Button>}
      </form>
      {wrong && <p role="alert">{wrong}</p>}
      {others.length > 0 && (
        <ul className="lend-found" aria-label={t('Already here')}>
          {others.slice(0, 4).map((person) => <li key={person.id}><button type="button" className="lend-one" disabled={busy} onClick={() => invite(person.id)}><ByMark by={person.id} size={24} /><span className="lend-name">{calledOf(person)}</span></button></li>)}
        </ul>
      )}
      {sent && <div className="lend-made"><b>{t('Send this link to {name}', { name: calledOf(sent) })}</b><Handed link={made!.link} /></div>}
      <NoAnswer to={people} />
      <ul className="lend-people">
        <li><div className="lend-one"><ByMark by={OWNER} size={24} /><span className="lend-name">{library.person?.name}</span><span className="lend-fixed">{t('Owner')}</span></div></li>
        {here.map((person) => {
          const lent = person.places[place];
          const more: MenuItem[] = [
            ...(person.seenAt ? [] : [{ id: 'link', label: t('New link'), icon: 'link' as const, apart: true, run: () => again(person) }]),
            { id: 'off', label: t('Remove'), icon: 'close', danger: true, apart: Boolean(person.seenAt), run: () => void takeBack(person, place) },
          ];
          const note = person.seenAt ? '' : person.waits ? t('Not here yet') : t('Link expired');
          return (
            <li key={person.id}>
              <div className="lend-one" title={place !== space && seesSpace(person, space) ? t('Sees the whole space') : undefined}>
                <ByMark by={person.id} size={24} />
                <span className="lend-name">{calledOf(person)}{note && <span>{note}</span>}</span>
                {lent ? <LentLevel value={lent.may} label={calledOf(person)} more={more} onChange={(may) => change(person, may)} /> : <span className="lend-fixed">{person.without.length && person.spaces?.length !== 0 ? t('Custom@may') : PERSON_MAY[levelIn(person, space)]}</span>}
              </div>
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
  const [busy, setBusy] = React.useState(false);
  const send = (how: How) => {
    if (busy) return;
    setBusy(true);
    onSend(how).catch(failed).finally(() => setBusy(false));
  };
  const set = (open: Open) => send({ open: open !== 'off', remarks: open === 'suggest' });
  const now: Open = !shared ? 'off' : shared.remarks ? 'suggest' : 'read';
  const names: Record<Open, string> = { off: t('No access'), read: PERSON_MAY.read, suggest: PERSON_MAY.suggest };
  const address = shared && `${library.origin}/n/${shared.key}`;
  return (
    <div className="lend-link">
      <div className="lend-one">
        <span className="lend-mark"><Icon name="link" /></span>
        <span className="lend-name lend-what">{t('Anyone with the link@who')}<Ask of="notes" at={t('Share by link')} onOpen={onHelp} /></span>
        <Pop label={t('Anyone with the link@who')} placement="bottom-end" button={(props) => <Button className="lend-may" aria-label={`${t('Anyone with the link@who')} ${names[now]}`} disabled={busy} {...props}>{names[now]}<Icon name="down" small /></Button>}>
          {(close) => (
            <Menu
              onDone={close}
              items={[
                ...(['off', 'read', 'suggest'] as const).map((id) => ({ id, label: names[id], checked: id === now, run: () => set(id) })),
                ...(shared && under ? [{ id: 'under', label: t('Include all pages under it'), checked: shared.under === true, many: true, apart: true, run: () => send({ open: true, under: !shared.under }) }] : []),
                ...(shared ? [{ id: 'code', label: t('Access code'), checked: Boolean(shared.code), many: true, apart: !under, run: () => send({ open: true, code: !shared.code }) }] : []),
              ]}
            />
          )}
        </Pop>
      </div>
      {address && (
        <div className="lend-foot">
          {shared.code && <Button aria-label={t('Copy {name}', { name: t('Access code') })} onClick={() => copy(shared.code!)}>{t('Access code')}<b>{shared.code}</b></Button>}
          <Button icon="link" onClick={() => copy(address)}>{t('Copy link')}</Button>
        </div>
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
      {library.owner && <WithPeople place={post.id} space={post.space} sees={(person) => seesPost(person, post)} />}
      <WithLink shared={post.shared} onSend={(how) => api.share(post.id, how)} under={post.shared?.under === true || below(posts, post.id).length > 0} onHelp={onHelp} />
    </>
  );
}

export const [shareSpace, useSharing] = overSpace();
export function Sharing() {
  const space = useSharing();
  return space ? <ShareSpace space={space} onClose={() => shareSpace(null)} /> : null;
}

/** A whole space, with all that will be in it. */
function ShareSpace({ space, onClose }: { space: Space; onClose: () => void }) {
  return (
    <Dialog onClose={onClose} className="dialog-sure dialog-lend" label={t('Share')}>
      <h2>{t('Share {name}', { name: spaceName(space) })}</h2>
      <div className="lend-all">
        <WithPeople place={space.id} space={space.id} sees={(person) => seesSpace(person, space.id)} />
        {(isByHand(space) || space.shared) && <WithLink shared={space.shared ?? null} onSend={(how) => api.shareAll(space.id, how)} onHelp={onClose} />}
      </div>
    </Dialog>
  );
}
