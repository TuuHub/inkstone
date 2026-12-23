// The people who write here: letting somebody in, and what each may do and see.
// Nothing is mailed. The owner hands the link over in whatever way they talk.

import { useQuery } from '@tanstack/react-query';
import * as React from 'react';

import { OWNER } from '#core/shared/model.ts';
import { t } from '#core/shared/words.ts';
import { Abilities } from './Agents.tsx';
import { ask, askAgain, useChange } from './answers.ts';
import { api, Refused, type Member } from './api.ts';
import { Icon } from '#ui/icons.tsx';
import { titleOf, usePosts, useWorld } from './library.tsx';
import { ByMark } from './Marks.tsx';
import { Group, Levels, NoAnswer, type Level } from './parts.tsx';
import { Reach } from './Reach.tsx';
import { Link, to } from './route.ts';
import { calledOf, Handed, LentLevel, PERSON_MAY, takeBack } from './Share.tsx';
import { SpaceIcon, spaceName, useSpaces } from './spaces.tsx';
import { sure } from '#ui/Over.tsx';
import { ago, Button, Dialog, say, Switch } from './ui/ui.tsx';

const failed = () => say(t('That did not work, try again'), { bad: true });
type Change = Partial<Pick<Member, 'may' | 'without' | 'spaces' | 'agents'>>;

function Invite({ onClose, onMade }: { onClose: () => void; onMade: (id: string) => void }) {
  const spaces = useSpaces();
  const [email, setEmail] = React.useState('');
  const [level, setLevel] = React.useState<Level>('write');
  const [reach, setReach] = React.useState<string[] | null>(null);
  const [wrong, setWrong] = React.useState('');
  const [link, setLink] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const make = (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    api.invite(email, { may: level, spaces: reach }).then(({ person, link: made }) => { setLink(made); onMade(person.id); }, (error: unknown) => {
      const said = error instanceof Refused ? error.data.error : '';
      setWrong(said === 'email' ? t('Check the email address') : said === 'taken' ? t('Already here') : t('That did not work, try again'));
    }).finally(() => setBusy(false));
  };
  return (
    <Dialog onClose={onClose} className="dialog-sure dialog-invite" label={t('Invite')}>
      <h2>{link ? t('Send this link to {name}', { name: email.trim() }) : t('Invite')}</h2>
      {link ? (
        <div className="invite">
          <Handed link={link} />
          <div className="invite-end"><Button kind="main" onClick={onClose}>{t('Done')}</Button></div>
        </div>
      ) : (
        <form className="invite" onSubmit={make} noValidate>
          <label>{t('Email')}<input className="field" type="email" inputMode="email" autoComplete="off" data-1p-ignore="" autoFocus spellCheck={false} aria-invalid={wrong ? true : undefined} value={email} onChange={(event) => { setWrong(''); setEmail(event.target.value); }} /></label>
          {wrong && <p role="alert">{wrong}</p>}
          <Levels value={level} names={PERSON_MAY} onChange={setLevel} />
          {spaces.length > 1 && <div className="invite-reach"><span>{t('Spaces')}</span><Reach rooms={spaces} value={reach} onChange={setReach} /></div>}
          <div className="invite-end"><Button onClick={onClose}>{t('Cancel')}</Button><Button kind="main" type="submit" disabled={busy || !email.trim()}>{t('Create link')}</Button></div>
        </form>
      )}
    </Dialog>
  );
}

/** What was shared with somebody one by one, each to be changed where it stands. */
function Places({ person }: { person: Member }) {
  const spaces = useSpaces();
  const posts = usePosts();
  const all = Object.entries(person.places).flatMap(([id, { may }]) => {
    const [space, post] = [spaces.find((one) => one.id === id), posts.find((one) => one.id === id)];
    return space ? [{ id, may, name: spaceName(space), icon: <SpaceIcon space={space} />, at: to.shelf('all', id) }] : post ? [{ id, may, name: titleOf(post), icon: <Icon name="posts" />, at: to.post(id) }] : [];
  });
  if (!all.length) return null;
  return (
    <ul className="agent-places" aria-label={t('Shared with them')}>
      {all.map(({ id, may, name, icon, at }) => (
        <li key={id}>
          {icon}
          <Link to={at}>{name}</Link>
          <LentLevel
            value={may}
            label={name}
            more={[{ id: 'off', label: t('Remove'), icon: 'close', danger: true, apart: true, run: () => void takeBack(person, id) }]}
            onChange={(level) => void api.lend(id, person.id, level).then(() => askAgain(ask.people), failed)}
          />
        </li>
      ))}
    </ul>
  );
}

function One({ person, open, onOpen, onChange, onRemove, onLink }: { person: Member; open: boolean; onOpen: () => void; onChange: (change: Change) => void; onRemove: () => void; onLink: () => void }) {
  const spaces = useSpaces();
  const inside = React.useId();
  const [link, setLink] = React.useState('');
  const level = person.without.length ? null : person.may;
  const lent = Object.keys(person.places).length;
  // Without a whole space the level has nothing to hold for.
  const whole = person.spaces?.length !== 0;
  const active = person.seenAt ? t('Active {when}', { when: ago(person.seenAt) }) : '';
  const again = () => void api.linkFor(person.id).then((made) => { setLink(made); onLink(); }, failed);
  return (
    <li className="agent" data-open={open || undefined}>
      <button type="button" className="agent-top" aria-expanded={open} aria-controls={inside} onClick={onOpen}>
        <ByMark by={person.id} size={34} />
        <span className="set-who"><b>{calledOf(person)}</b><small>{!person.seenAt ? (person.waits ? t('Invited') : t('Link expired')) : (person.name && person.email) || active}</small></span>
        <span className="agent-may">{!whole ? t('{n} shared', { n: lent }) : level ? PERSON_MAY[level] : t('Custom@may')}</span>
        <Icon name="down" size={12} />
      </button>
      {open && (
        <div id={inside} className="agent-in">
          {whole && <Levels value={level} names={PERSON_MAY} onChange={(may) => onChange({ may, without: [] })} />}
          {whole && <Abilities grant={person} says={{ suggest: t('Comments') }} onChange={onChange} />}
          <Places person={person} />
          {person.spaces && (
            <div className="agent-asks">
              <span>{t('Ask any agent')}<span>{t('An agent that sees more could tell them of it')}</span></span>
              <Switch label={t('Ask any agent')} on={person.agents} onChange={(agents) => onChange({ agents })} />
            </div>
          )}
          {link && <div className="agent-link"><Handed link={link} /></div>}
          <footer>
            {(spaces.length > 1 || !whole) && <Reach rooms={spaces} value={person.spaces} none={lent > 0} onChange={(open_) => onChange({ spaces: open_ })} />}
            <span>{person.name && person.email && active}</span>
            <Button onClick={again}>{person.seenAt ? t('Sign-in link') : t('New link')}</Button>
            <Button className="agent-off" onClick={onRemove}>{t('Remove')}</Button>
          </footer>
        </div>
      )}
    </li>
  );
}

/** Everybody who was let in, with what each may do and where. */
export function Members() {
  const { library } = useWorld();
  const people = useQuery(ask.people);
  const change = useChange<Member, Change>(ask.people, api.allowPerson, failed);
  const [open, setOpen] = React.useState<string | null>(null);
  const [inviting, setInviting] = React.useState(false);
  const load = React.useCallback(() => askAgain(ask.people), []);
  const remove = async (person: Member) => {
    if (!await sure(t('Remove {name}?', { name: calledOf(person) }), t('Remove'), person.seenAt ? t('They are signed out at once. What they wrote stays') : undefined)) return;
    api.removePerson(person.id).then(() => { load(); say(t('Removed')); }, failed);
  };
  const close = React.useCallback(() => setInviting(false), []);

  return (
    <Group name={t('Members')} tail={<Button icon="plus" onClick={() => setInviting(true)}>{t('Invite')}</Button>}>
      <ul className="agents">
        <li className="agent">
          <div className="agent-top">
            <ByMark by={OWNER} size={34} />
            <span className="set-who"><b>{library.person?.name}</b><small>{library.person?.email}</small></span>
            <span className="agent-may">{t('Owner')}</span>
          </div>
        </li>
        {people.data?.map((person) => (
          <One
            key={person.id}
            person={person}
            open={open === person.id}
            onOpen={() => setOpen(open === person.id ? null : person.id)}
            onChange={(set) => change(person.id, set)}
            onRemove={() => void remove(person)}
            onLink={load}
          />
        ))}
      </ul>
      <NoAnswer to={people} />
      {inviting && <Invite onClose={close} onMade={load} />}
    </Group>
  );
}
