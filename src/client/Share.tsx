// Handing out one post or one space: to people who come in by name, and to
// whoever has a link. The same here for both, so that it is learned once.

import { useQuery } from '@tanstack/react-query';
import * as React from 'react';

import { LENDS, levelIn, seesPost, seesSpace, type Permission } from '#core/shared/may.ts';
import { below, isByHand, isLent, OWNER, type Post, type Shared, type ShareHow, type Space } from '#core/shared/model.ts';
import type { Knock } from '#core/shared/protocol.ts';
import { t } from '#core/shared/words.ts';
import { ask, askAgain, useAskAgain } from './answers.ts';
import { api, Refused, type Member } from './api.ts';
import { Ask } from './Docs.tsx';
import { Portrait } from './face/FacePicker.tsx';
import { Icon } from '#ui/icons.tsx';
import { answerKnock, useKnocks } from './Knocks.tsx';
import { allows, useKind, usePosts, useWorld } from './library.tsx';
import { ByMark } from './Marks.tsx';
import { Copied, MAY, NoAnswer, type Level } from './parts.tsx';
import { overSpace, spaceName } from './spaces.tsx';
import { sure } from '#ui/Over.tsx';
import { Button, CopyButton, Dialog, Menu, Pop, say, Switch, type MenuItem } from './ui/ui.tsx';

const failed = () => say(t('Failed, try again'), { bad: true });
/** For what is copied from a line at the bottom, which then says so itself. */
const copy = (text: string) => void navigator.clipboard.writeText(text).then(() => say(t('Copied')), failed);
/** People say what they think in words. Only agents suggest a change as such. */
export const PERSON_MAY: Record<Level, string> = { ...MAY, suggest: t('Comment@ability') };
export const calledOf = ({ name, email }: Pick<Member, 'name' | 'email'>): string => name || email;

/** A link that lets one person in, to be sent in whatever way they talk. */
export function Handed({ link }: { link: string }) {
  return (
    <>
      <Copied name={t('Link')} text={link} />
      <p>{t('Works once, within 7 days')}</p>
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

/** Takes a place back from somebody. With nothing else of theirs here, they are out, so that is asked. `returns`: its link lets everybody in, and them again. */
export async function takeBack(person: Member, place: string, returns = false): Promise<void> {
  const last = person.spaces?.length === 0 && Object.keys(person.places).every((id) => id === place);
  if ((last || returns) && !await sure(t('Remove {name}?', { name: calledOf(person) }), t('Remove'), returns ? t('They can come back with the link while it is set to Edit') : person.seenAt ? t('They are signed out at once. Their writing stays') : undefined)) return;
  await api.lend(place, person.id, null).then(() => askAgain(ask.people), failed);
}

/** Somebody who has the link and asks to be let in. They stand where they will once they are. */
function Asks({ knock, onAnswer }: { knock: Knock; onAnswer: (knock: Knock, may: Permission | null) => Promise<void> }) {
  const [level, setLevel] = React.useState<Permission>('write');
  const [busy, setBusy] = React.useState(false);
  const answer = (may: Permission | null) => { setBusy(true); void onAnswer(knock, may).finally(() => setBusy(false)); };
  return (
    <li className="lend-one lend-knock" aria-label={t('{name} asks to join', { name: knock.name })}>
      <Portrait look={knock.avatar} size={24} />
      <LentName name={knock.name} />
      <LentLevel value={level} label={knock.name} onChange={setLevel} />
      <Button icon="close" label={t('Refuse')} disabled={busy} onClick={() => answer(null)} />
      <Button kind="plain" disabled={busy} onClick={() => answer(level)}>{t('Approve')}</Button>
    </li>
  );
}

/** Whoever has a long name keeps what is said of them. */
const LentName = ({ name, note }: { name: string; note?: string }) => <span className="lend-name"><span>{name}</span>{note && <small>{note}</small>}</span>;

/** Who sees it, and one more. For the owner alone, as only they let anybody in. */
function WithPeople({ place, space, shared, sees }: { place: string; /** The one it stands in. */ space: string; shared: Shared | null; sees: (person: Member) => boolean }) {
  const { library } = useWorld();
  const people = useQuery(ask.people);
  // Heard of as soon as somebody comes in, or calls themselves something else.
  useAskAgain(ask.people, library.people);
  const [who, setWho] = React.useState('');
  const [level, setLevel] = React.useState<Permission>('write');
  const [wrong, setWrong] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [made, setMade] = React.useState<{ id: string; link: string } | null>(null);
  const waiting = useKnocks().filter((knock) => knock.place === place);
  // They no longer wait before the answer says who they are. Until then their row stays, or the list would jump twice.
  const [answered, setAnswered] = React.useState<Knock[]>([]);
  const knocks = [...waiting, ...answered.filter(({ id }) => !waiting.some((knock) => knock.id === id))].sort((a, b) => (a.at < b.at ? -1 : 1));
  const answer = async (knock: Knock, may: Permission | null) => {
    setAnswered((all) => [...all, knock]);
    await answerKnock(knock.id, may);
    setAnswered((all) => all.filter(({ id }) => id !== knock.id));
  };
  const all = people.data ?? [];
  // Whoever came last stands first, under the owner: who asked stays where they are when they are let in.
  const here = all.filter(sees).reverse();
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
    }, (error: unknown) => setWrong(error instanceof Refused && error.data.error === 'who' ? t('Check the name or email') : t('Failed, try again'))).finally(() => setBusy(false));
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
        <ul className="lend-found" aria-label={t('People')}>
          {others.slice(0, 4).map((person) => <li key={person.id}><button type="button" className="lend-one" disabled={busy} onClick={() => invite(person.id)}><ByMark by={person.id} size={24} /><LentName name={calledOf(person)} /></button></li>)}
        </ul>
      )}
      {sent && <div className="lend-made"><b>{t('Send this link to {name}', { name: calledOf(sent) })}</b><Handed link={made!.link} /></div>}
      <NoAnswer to={people} />
      <ul className="lend-people">
        <li><div className="lend-one"><ByMark by={OWNER} size={24} /><LentName name={library.person?.name ?? ''} /><span className="lend-fixed">{t('Owner')}</span></div></li>
        {knocks.map((knock) => <Asks key={knock.id} knock={knock} onAnswer={answer} />)}
        {here.map((person) => {
          const lent = person.places[place];
          const more: MenuItem[] = [
            ...(person.seenAt ? [] : [{ id: 'link', label: t('New link'), icon: 'link' as const, apart: true, run: () => again(person) }]),
            { id: 'off', label: t('Remove'), icon: 'close', danger: true, apart: Boolean(person.seenAt), run: () => void takeBack(person, place, lent?.link === true && shared?.write === true) },
          ];
          const note = person.seenAt ? lent?.link ? t('Via the link') : '' : person.waits ? t('Not here yet') : t('Link expired');
          return (
            <li key={person.id}>
              <div className="lend-one" data-tip={place !== space && seesSpace(person, space) ? t('Sees the whole space') : undefined}>
                <ByMark by={person.id} size={24} />
                <LentName name={calledOf(person)} note={note} />
                {lent ? <LentLevel value={lent.may} label={calledOf(person)} more={more} onChange={(may) => change(person, may)} /> : <span className="lend-fixed">{person.without.length && person.spaces?.length !== 0 ? t('Custom@may') : PERSON_MAY[levelIn(person, space)]}</span>}
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
}

type Open = 'ask' | 'read' | 'suggest' | 'write';
type How = { open: boolean } & ShareHow;
const OPENS: Record<Open, string> = { ask: t('Needs approval@link'), read: PERSON_MAY.read, suggest: PERSON_MAY.suggest, write: PERSON_MAY.write };

const Turns = ({ name, on, disabled, onTurn, children }: { name: string; on: boolean; disabled: boolean; onTurn: (on: boolean) => void; children?: React.ReactNode }) => (
  <div className="lend-one lend-turn"><span className="lend-name">{name}</span>{children}<Switch label={name} on={on} onChange={(next) => { if (!disabled) onTurn(next); }} /></div>
);

/** What its link does for whoever has it. The link stays the same whatever that is, until another one is asked for. */
function WithLink({ what, id, shared, onSend, under = false, onHelp }: { what: 'post' | 'space'; id: string; shared: Shared | null; onSend: (how: How) => Promise<unknown>; /** Whether there is something under it to take along. */ under?: boolean; onHelp: () => void }) {
  const { library } = useWorld();
  const known = useQuery(ask.linkTo(what, id));
  const [busy, setBusy] = React.useState(false);
  const run = (work: Promise<unknown>) => { setBusy(true); work.catch(failed).finally(() => setBusy(false)); };
  const send = (how: How) => { if (!busy) run(onSend(how)); };
  const set = (open: Open) => send({ open: open !== 'ask', remarks: open === 'suggest' || open === 'write', write: open === 'write' });
  const now: Open = !shared ? 'ask' : shared.write ? 'write' : shared.remarks ? 'suggest' : 'read';
  const key = shared?.key ?? known.data;
  const addressOf = (by: string) => `${library.origin}/n/${by}`;
  const reset = async () => {
    if (await sure(t('Reset the link?'), t('Reset link'), t('The old link stops working. People already in stay'))) run(api.linkTo(what, id, true).then((next) => {
      askAgain(ask.linkTo(what, id));
      // The question took the place of the panel.
      say(t('Link reset'), { action: { label: t('Copy link'), run: () => copy(addressOf(next)) } });
    }));
  };
  // Only the owner lets people in.
  const levels = (['ask', 'read', 'suggest', 'write'] as const).filter((level) => level !== 'write' || library.owner || level === now);
  const who = t('Anyone with the link@who');
  return (
    <div className="lend-link">
      <div className="lend-one">
        <span className="lend-mark"><Icon name="link" /></span>
        <span className="lend-name lend-what">{who}<Ask of="notes" at="Share by link" onOpen={onHelp} /></span>
        <Pop label={who} placement="bottom-end" button={(props) => <Button className="lend-may" aria-label={`${who} ${OPENS[now]}`} disabled={busy} {...props}>{OPENS[now]}<Icon name="down" small /></Button>}>
          {(close) => <Menu onDone={close} items={levels.map((level) => ({ id: level, label: OPENS[level], checked: level === now, run: () => set(level) }))} />}
        </Pop>
      </div>
      {shared && (
        <Turns name={t('Access code')} on={Boolean(shared.code)} disabled={busy} onTurn={(code) => send({ open: true, code })}>
          {shared.code && <CopyButton className="lend-code" icon={null} aria-label={t('Copy {name}', { name: t('Access code') })} text={shared.code}>{shared.code}</CopyButton>}
        </Turns>
      )}
      {shared && !shared.write && under && <Turns name={t('Include all pages under it')} on={shared.under === true} disabled={busy} onTurn={(on) => send({ open: true, under: on })} />}
      <div className="lend-foot">
        <Button disabled={busy || !key} onClick={() => void reset()}>{t('Reset link')}</Button>
        <CopyButton kind="main" icon="link" disabled={!key} text={() => addressOf(key!)}>{t('Copy link')}</CopyButton>
      </div>
    </div>
  );
}

/** On a post: everything there is to sharing it. Who may publish but does not own this has the link alone. */
export function Share({ post }: { post: Post }) {
  const { may, out, word } = useShared(post);
  const asked = useKnocks().filter(({ place }) => place === post.id).length;
  if (!may) return null;
  return (
    <Pop label={t('Share')} placement="bottom-end" className="lend" button={(props) => <Button aria-pressed={out} {...props}>{word}{asked > 0 && <b className="lend-asked">{asked}</b>}</Button>}>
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
      {library.owner && <WithPeople place={post.id} space={post.space} shared={post.shared} sees={(person) => seesPost(person, post)} />}
      <WithLink what="post" id={post.id} shared={post.shared} onSend={(how) => api.share(post.id, how)} under={post.shared?.under === true || below(posts, post.id).length > 0} onHelp={onHelp} />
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
        <WithPeople place={space.id} space={space.id} shared={space.shared ?? null} sees={(person) => seesSpace(person, space.id)} />
        {(isByHand(space) || space.shared) && <WithLink what="space" id={space.id} shared={space.shared ?? null} onSend={(how) => api.shareAll(space.id, how)} onHelp={onClose} />}
      </div>
    </Dialog>
  );
}
