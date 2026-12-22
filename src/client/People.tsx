// The people who write here: letting somebody in, and what each may do and see.
// Nothing is mailed. The owner hands the link over in whatever way they talk.

import * as React from 'react';

import { OWNER } from '../shared/model.ts';
import { t } from '../shared/words.ts';
import { Abilities } from './Agents.tsx';
import { api, Refused, type Member } from './api.ts';
import { Icon } from './icons.tsx';
import { useWorld } from './library.tsx';
import { ByMark } from './Marks.tsx';
import { Copied, Group, Levels, MAY, type Level } from './parts.tsx';
import { Reach } from './Reach.tsx';
import { useSpaces } from './spaces.tsx';
import { sure } from './ui/Over.tsx';
import { ago, Button, Dialog, say } from './ui/ui.tsx';

const failed = () => say(t('That did not work, try again'), { bad: true });
/** People say what they think in words. Only agents suggest a change as such. */
const NAMES: Record<Level, string> = { ...MAY, suggest: t('Comment@ability') };
type Change = Partial<Pick<Member, 'may' | 'without' | 'spaces'>>;

function Handed({ link }: { link: string }) {
  return (
    <>
      <Copied name={t('Link')} text={link} />
      <p>{t('Works once, within 7 days. Send it any way you like')}</p>
    </>
  );
}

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
          <label>{t('Email')}<input className="field" type="email" inputMode="email" autoComplete="off" autoFocus spellCheck={false} aria-invalid={wrong ? true : undefined} value={email} onChange={(event) => { setWrong(''); setEmail(event.target.value); }} /></label>
          {wrong && <p role="alert">{wrong}</p>}
          <Levels value={level} names={NAMES} onChange={setLevel} />
          {spaces.length > 1 && <div className="invite-reach"><span>{t('Spaces')}</span><Reach rooms={spaces} value={reach} onChange={setReach} /></div>}
          <div className="invite-end"><Button onClick={onClose}>{t('Cancel')}</Button><Button kind="main" type="submit" disabled={busy || !email.trim()}>{t('Create link')}</Button></div>
        </form>
      )}
    </Dialog>
  );
}

function One({ person, open, onOpen, onChange, onRemove, onLink }: { person: Member; open: boolean; onOpen: () => void; onChange: (change: Change) => void; onRemove: () => void; onLink: () => void }) {
  const spaces = useSpaces();
  const inside = React.useId();
  const [link, setLink] = React.useState('');
  const level = person.without.length ? null : person.may;
  const name = person.name || person.email;
  const again = () => void api.linkFor(person.id).then((made) => { setLink(made); onLink(); }, failed);
  return (
    <li className="agent" data-open={open || undefined}>
      <button type="button" className="agent-top" aria-expanded={open} aria-controls={inside} onClick={onOpen}>
        <ByMark by={person.id} size={24} />
        <span className="agent-name">{name}</span>
        <span className="agent-seen">{person.name ? (person.seenAt ? ago(person.seenAt) : '') : person.waits ? t('Invited') : t('Link expired')}</span>
        <span className="agent-may">{level ? NAMES[level] : t('Custom@may')}</span>
        <Icon name="down" size={12} />
      </button>
      {open && (
        <div id={inside} className="agent-in">
          <Levels value={level} names={NAMES} onChange={(may) => onChange({ may, without: [] })} />
          <Abilities grant={person} says={{ suggest: t('Comments') }} onChange={onChange} />
          {link && <div className="agent-link"><Handed link={link} /></div>}
          <footer>
            {spaces.length > 1 && <Reach rooms={spaces} value={person.spaces} onChange={(open_) => onChange({ spaces: open_ })} />}
            <span>{person.name && person.email}</span>
            <Button onClick={again}>{person.name ? t('Sign-in link') : t('New link')}</Button>
            <Button className="agent-off" onClick={onRemove}>{t('Remove')}</Button>
          </footer>
        </div>
      )}
    </li>
  );
}

export function People() {
  const { library } = useWorld();
  const [people, setPeople] = React.useState<Member[] | null>(null);
  const [open, setOpen] = React.useState<string | null>(null);
  const [inviting, setInviting] = React.useState(false);
  const load = React.useCallback(() => { api.people().then(setPeople, () => setPeople((known) => known ?? [])); }, []);
  React.useEffect(() => {
    load();
    // Somebody may have come in while the owner was sending the link.
    window.addEventListener('focus', load);
    return () => window.removeEventListener('focus', load);
  }, [load]);

  const change = (person: Member, set: Change) => {
    setPeople((known) => known?.map((other) => (other.id === person.id ? { ...other, ...set } : other)) ?? null);
    api.allowPerson(person.id, set).catch(() => { failed(); load(); });
  };
  const remove = async (person: Member) => {
    if (!await sure(t('Remove {name}?', { name: person.name || person.email }), t('Remove'), person.name ? t('They are signed out at once. What they wrote stays') : undefined)) return;
    api.removePerson(person.id).then(() => { load(); say(t('Removed')); }, failed);
  };
  const close = React.useCallback(() => setInviting(false), []);

  return (
    <Group>
      <ul className="agents">
        <li className="agent">
          <div className="agent-top">
            <ByMark by={OWNER} size={24} />
            <span className="agent-name">{library.person?.name}</span>
            <span className="agent-seen">{t('Me')}</span>
            <span className="agent-may">{t('Owner')}</span>
          </div>
        </li>
        {people?.map((person) => (
          <One
            key={person.id}
            person={person}
            open={open === person.id}
            onOpen={() => setOpen(open === person.id ? null : person.id)}
            onChange={(set) => change(person, set)}
            onRemove={() => void remove(person)}
            onLink={load}
          />
        ))}
      </ul>
      <Button kind="plain" icon="plus" className="invite-new" onClick={() => setInviting(true)}>{t('Invite')}</Button>
      {inviting && <Invite onClose={close} onMade={load} />}
    </Group>
  );
}
