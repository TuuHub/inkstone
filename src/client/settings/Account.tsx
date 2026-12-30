// Who is here: what they go by, how they get in, and where they are signed in.

import { useQuery } from '@tanstack/react-query';
import * as React from 'react';

import type { Author } from '#core/shared/model.ts';
import { sentence, t } from '#core/shared/words.ts';
import { ask, askAgain, heard } from '../answers.ts';
import { api, Refused, type Device, type Passkey, type Person } from '../api.ts';
import { FacePicker } from '../face/FacePicker.tsx';
import { Icon } from '#ui/icons.tsx';
import { allows, useSettings, useWorld } from '../library.tsx';
import { Comes, Group, Line, NoAnswer, SetRow as Row } from '../parts.tsx';
import { addPasskey } from '../passkey.ts';
import { forgetPlaces } from '../places.ts';
import { forgetPrefs } from '../prefs.ts';
import { forgetOffline } from '../sync/offline.ts';
import { filesWaiting } from '../sync/files.ts';
import { late } from '../sync/renew.ts';
import { sure, sureForGood } from '#ui/Over.tsx';
import { Ago, ago, Button, Dialog, Menu, Pop, say } from '../ui/ui.tsx';
import { linkCheck, newAuthor } from './Authors.tsx';
import { forgetHere } from '../reminders.ts';
import { failed } from './parts.tsx';

const LEAST_PASSWORD = 8;
/** As many as are listed before the rest is folded away. */
const SHOWN = 6;

/** For a phone in the other hand: scan, and it is in. */
function LinkDialog({ onClose }: { onClose: () => void }) {
  const [link, setLink] = React.useState('');
  const [code, setCode] = React.useState('');
  React.useEffect(() => {
    api.loginLink().then(async (made) => {
      const { renderSVG } = await late(() => import('uqr'));
      setCode(URL.createObjectURL(new Blob([renderSVG(made, { border: 0, blackColor: '#1c1b1a', whiteColor: 'transparent' })], { type: 'image/svg+xml' })));
      setLink(made);
    }, () => { failed(); onClose(); });
  }, [onClose]);
  React.useEffect(() => () => { if (code) URL.revokeObjectURL(code); }, [code]);
  return (
    <Dialog onClose={onClose} className="dialog-link" label={t('Sign in on another device')}>
      <h2>{t('Sign in on another device')}</h2>
      <div className="link-code">{code && <img src={code} alt={t('QR code of the sign-in link')} />}</div>
      <p>{t('Scan with the other device within 10 minutes')}</p>
      <div className="dialog-foot">
        <Button onClick={onClose}>{t('Done')}</Button>
        <Button kind="plain" icon="copy" disabled={!link} onClick={() => void navigator.clipboard.writeText(link).then(() => say(t('Copied')))}>{t('Copy link')}</Button>
      </div>
    </Dialog>
  );
}

function PasswordDialog({ person, onClose, onDone }: { person: Person; onClose: () => void; onDone: () => void }) {
  const [password, setPassword] = React.useState('');
  const [short, setShort] = React.useState(false);
  const save = (event: React.FormEvent) => {
    event.preventDefault();
    if (password.length < LEAST_PASSWORD) return setShort(true);
    void api.setPassword(password).then(() => { say(t('Saved')); onDone(); }, failed);
  };
  return (
    <Dialog onClose={onClose} className="dialog-sure" label={t('Password')}>
      <h2>{t('Password')}</h2>
      <form className="dialog-password" onSubmit={save} noValidate>
        <input hidden type="email" autoComplete="username" value={person.email} readOnly />
        <input className="field" type="password" autoComplete="new-password" autoFocus aria-label={t('Password')} value={password} onChange={(event) => { setShort(false); setPassword(event.target.value); }} />
        <p role={short ? 'alert' : undefined}>{t('At least {n} characters', { n: LEAST_PASSWORD })}</p>
        <div><Button onClick={onClose}>{t('Cancel')}</Button><Button kind="main" type="submit">{t('Save')}</Button></div>
      </form>
    </Dialog>
  );
}

/** What readers are told of them, where they are one of those posts are by. */
function AsAuthor({ person }: { person: Person }) {
  const world = useWorld();
  const { authors } = useSettings();
  const mine = authors.find((author) => author.person === person.id);
  if (!allows(world, 'manage', 'all')) return null;
  const save = (set: Partial<Author>) => world.sync.set({
    authors: mine ? authors.map((author) => (author === mine ? { ...author, ...set } : author)) : [...authors, { ...newAuthor(person), ...set }],
  });
  return (
    <>
      <Row name={t('About')} icon="start"><Line label={t('About')} placeholder={t('Not set')} value={mine?.bio ?? ''} onSave={(bio) => save({ bio: bio.slice(0, 500) })} /></Row>
      <Row name={t('Link')} icon="link"><Line label={t('Link')} placeholder={t('Not set')} value={mine?.url ?? ''} check={linkCheck} onSave={(url) => save({ url })} /></Row>
    </>
  );
}

const nameOf = ({ device }: Pick<Device, 'device'>) => sentence(device.split(' · ').reverse());
const isPhone = ({ device }: Device) => /iPhone|iPad|Android/u.test(device);

export function Account() {
  const me = useQuery(ask.me);
  const person = me.data;
  const { sync, library } = useWorld();
  const known = useQuery(ask.devices);
  const { data: seen } = known;
  const [dialog, setDialog] = React.useState<'password' | 'link' | null>(null);
  const [all, setAll] = React.useState(false);
  const setPerson = (next: Person) => void heard(ask.me, next);
  const load = React.useCallback(() => askAgain(ask.devices), []);
  const close = React.useCallback(() => { setDialog(null); load(); }, [load]);
  const rename = (set: Partial<Pick<Person, 'name' | 'email' | 'avatar'>>) => {
    if (!person) return;
    api.saveAccount({ name: person.name, email: person.email, ...set }).then(setPerson, (error) => {
      if (error instanceof Refused && error.data.error === 'email') say(t('Check the email address'), { bad: true });
      else failed();
    });
  };
  const needed = (text: string) => (text ? { good: text } : { bad: t('Required') });

  const passkeys = seen?.passkeys ?? [];
  const addKey = () => void addPasskey().then((added) => { if (added === 'had') say(t('This device has a passkey already')); else if (added) { say(t('Added')); load(); } }, failed);
  const dropKey = async (key: Passkey) => {
    if (await sure(t('Remove {name}?', { name: nameOf(key) || t('Passkey') }), t('Remove'), t('It no longer signs you in'))) await api.removePasskey(key.id).then(() => { load(); say(t('Removed')); }, failed);
  };
  const dropPassword = async () => {
    if (await sure(t('Remove the password?'), t('Remove'), t('It no longer signs you in'))) await api.dropPassword().then(() => { askAgain(ask.me); say(t('Removed')); }, failed);
  };

  const devices = seen?.devices ?? [];
  // The one in hand first, then by when they were last here.
  const sorted = [...devices.filter(({ here }) => here), ...devices.filter(({ here }) => !here)];
  const others = devices.filter(({ here }) => !here);
  const shown = all || sorted.length <= SHOWN ? sorted : sorted.slice(0, SHOWN - 1);
  const end = async (gone: Device[]) => {
    const [one] = gone;
    if (!await sure(gone.length > 1 ? t('Sign out {n} other devices?', { n: gone.length }) : t('Sign out {name}?', { name: nameOf(one!) || t('Unknown device') }), t('Sign out'))) return;
    await Promise.all(gone.map(({ id }) => api.signOutDevice(id))).then(() => { load(); say(t('Signed out')); }, failed);
  };
  const leave = async () => {
    // What was written just now is on its way, and no reason to ask.
    await sync.handedOver();
    const waits = sync.status !== 'synced' || (await Promise.all([sync.unsent(), filesWaiting()]).catch(() => [true])).some(Boolean);
    if (waits && !await sureForGood(t('Sign out?'), t('Sign out'), t('Unsynced changes will be lost'))) return;
    // Invited by a link that is good once, and with nothing to come back with.
    if (person && seen && !person.password && !passkeys.length && !await sure(t('Sign out?'), t('Sign out'), t('You have no way to sign in yet, so you would need a new link'))) return;
    // While they still are who they are: whoever comes next in this browser is somebody else.
    void forgetHere().catch(() => undefined).then(api.logout).catch(() => undefined).then(() => sync.signOut()).then(() => {
      localStorage.removeItem('library');
      forgetPrefs();
      forgetPlaces();
      return forgetOffline().catch(() => undefined);
    }).then(() => {
      window.location.assign('/');
    });
  };

  return (
    <>
      <NoAnswer to={me} />
      {person && (
        <>
          <Group name={t('Profile')}>
            <Row name={t('Face')} icon="image"><FacePicker look={person.avatar} size={40} onChange={(avatar) => { setPerson({ ...person, avatar }); rename({ avatar }); }} /></Row>
            <Row name={t('Name')} icon="user"><Line label={t('Name')} value={person.name} check={needed} onSave={(name) => rename({ name })} /></Row>
            <AsAuthor person={person} />
          </Group>
          <Group name={t('Sign-in')}>
            <Row name={t('Email')} icon="mail"><Line label={t('Email')} value={person.email} placeholder={t('Not set')} check={(email) => (email || !(person.password || library.owner) ? { good: email } : { bad: t('Required') })} onSave={(email) => rename({ email })} /></Row>
            <Row name={t('Password')} icon="lock">
              {person.password && passkeys.length > 0 && <Button onClick={() => void dropPassword()}>{t('Remove')}</Button>}
              <Button kind="plain" onClick={() => (person.email ? setDialog('password') : say(t('Fill in your email first'), { bad: true }))}>{person.password ? t('Change@password') : t('Set@password')}</Button>
            </Row>
            <Row name={t('Passkey')} icon="key">
              {passkeys.length > 0 && (
                <Pop label={t('Passkey')} placement="bottom-end" button={(props) => <Button {...props}><span className="choose">{passkeys.length > 1 ? t('{n} passkey|{n} passkeys', { n: passkeys.length }) : nameOf(passkeys[0]!) || t('Set')}</span><Icon name="down" small /></Button>}>
                  {(done) => <Menu onDone={done} items={passkeys.map((key) => ({ id: key.id, label: t('Remove {name}', { name: nameOf(key) || t('Passkey') }), hint: ago(key.createdAt), icon: 'trash' as const, danger: true, run: () => void dropKey(key) }))} />}
                </Pop>
              )}
              <Button kind="plain" onClick={addKey}>{t('Add')}</Button>
            </Row>
          </Group>
        </>
      )}
      <Comes of={known} />
      <Group name={t('Devices')} tail={others.length > 1 && <Button onClick={() => void end(others)}>{t('Sign out others')}</Button>}>
        {shown.map((device) => (
          <div key={device.id} className="set-row set-tall">
            <Icon name={isPhone(device) ? 'phone' : 'screen'} />
            <span className="set-who"><b>{nameOf(device) || t('Unknown device')}</b><small>{device.here ? t('This device') : device.seenAt && <Ago at={device.seenAt} />}</small></span>
            <Button kind="plain" onClick={() => void (device.here ? leave() : end([device]))}>{t('Sign out@other')}</Button>
          </div>
        ))}
        {shown.length < sorted.length && <button type="button" className="set-row" onClick={() => setAll(true)}><Icon name="more" /><span>{t('{n} more', { n: sorted.length - shown.length })}</span></button>}
        <Row name={t('New device')} icon="grid"><Button kind="plain" onClick={() => setDialog('link')}>{t('Show QR code')}</Button></Row>
      </Group>
      {dialog === 'link' && <LinkDialog onClose={close} />}
      {dialog === 'password' && person && <PasswordDialog person={person} onClose={() => setDialog(null)} onDone={() => { setDialog(null); askAgain(ask.me); }} />}
    </>
  );
}
