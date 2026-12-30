// Copies of the library, here and in a drive elsewhere, and the way back to one.

import { useQuery } from '@tanstack/react-query';
import * as React from 'react';

import { t } from '#core/shared/words.ts';
import { download } from '../actions.ts';
import { ask, heard } from '../answers.ts';
import { api, Refused, type Backups as Plan, type Drive, type DriveField, type DriveForm, type DriveKind, type DriveTrouble } from '../api.ts';
import { Ask } from '../Docs.tsx';
import { Icon } from '#ui/icons.tsx';
import { Choose, Comes, Copied, Group, SetRow as Row, Tabs } from '../parts.tsx';
import { sure, sureForGood } from '#ui/Over.tsx';
import { Button, Menu, type MenuItem, moment, Pop, say } from '../ui/ui.tsx';
import { failed, showWhole } from './parts.tsx';

const EVERY: [Plan['every'], string][] = [['day', t('Daily')], ['week', t('Weekly')], ['off', t('Off')]];
const ALL = 'all';
const KEEPS = [14, 30];
const POLL_MS = 1500;

export const DRIVES: Record<DriveKind, string> = { dropbox: 'Dropbox', onedrive: 'OneDrive', google: 'Google Drive', webdav: 'WebDAV', s3: 'S3' };
const TROUBLE: Record<DriveTrouble, string> = {
  full: t('The drive is full'), denied: t('Signed out by the drive'), unreachable: t('No answer from this address'), key: t('Wrong recovery key'), found: t('There are backups here, enter their recovery key'),
  none: t('No backups in this folder'), damaged: t('Some backups are damaged'), busy: t('Try again in a moment'), code: t('Check this'), media: t('Pictures are stored here, choose another'), other: t('Last backup failed'),
};
const signsIn = (kind: DriveKind) => kind === 'dropbox' || kind === 'onedrive' || kind === 'google';

/** Fields of each, by whether they are there from the start. */
type Field = [name: DriveField, label: string, rest?: React.InputHTMLAttributes<HTMLInputElement>];
const secret = { type: 'password', autoComplete: 'new-password' } as const;
const FIELDS: Record<DriveKind, Field[]> = {
  dropbox: [], onedrive: [],
  google: [['client', t('Client ID')], ['clientSecret', t('Client secret'), secret]],
  webdav: [['address', t('Address'), { placeholder: 'https://', inputMode: 'url' }], ['user', t('User name')], ['password', t('App password'), secret]],
  s3: [['endpoint', t('Endpoint'), { placeholder: 'https://', inputMode: 'url' }], ['bucket', t('Bucket')], ['access', t('Access key')], ['secret', t('Secret key'), secret]],
};

function Connect({ kind, folder = '', again, onDone, onLeave }: { kind: DriveKind; folder?: string; /** It is known already, and only lets nobody in any more. */ again?: boolean; onDone: (next: Plan, key: string | null) => void; onLeave: () => void }) {
  const [form, setForm] = React.useState<DriveForm>({ kind, folder });
  const [busy, setBusy] = React.useState(false);
  /** Whether the drive's own page was opened. */
  const [asked, setAsked] = React.useState(false);
  const [more, setMore] = React.useState(false);
  const [trouble, setTrouble] = React.useState<{ field?: DriveField; said: string } | null>(null);
  const id = React.useId();
  const refused = (error: unknown) => {
    const { trouble: what, field } = (error instanceof Refused ? error.data : {}) as { trouble?: DriveTrouble; field?: DriveField };
    if (!what) return failed();
    if (field === 'key' || field === 'folder') setMore(true);
    setTrouble({ field, said: what === 'other' ? (field ? t('Check this') : t('Failed, try again')) : TROUBLE[what] });
  };
  const connect = async (now = form) => {
    setBusy(true);
    setTrouble(null);
    try { const { key, ...next } = await api.connectDrive(now); onDone(next, key); } catch (error) { refused(error); setBusy(false); }
  };
  const signIn = async () => {
    // Opened by the press itself, or the browser would not let it.
    const page = window.open('about:blank', '_blank');
    setBusy(true);
    setTrouble(null);
    try {
      const { address } = await api.driveSignIn(form);
      if (!address) { page?.close(); return await connect(); }
      if (page) { page.opener = null; page.location.replace(address); } else window.location.assign(address);
      setAsked(true);
    } catch (error) { page?.close(); refused(error); }
    setBusy(false);
  };
  const field = ([name, label, rest]: Field) => {
    const bad = trouble?.field === name ? trouble.said : null;
    return (
      <label key={name}>
        <span>{label}{bad && <span className="set-bad" id={`${id}-${name}`}>{bad}</span>}</span>
        <input
          className="field" value={form[name] ?? ''} aria-invalid={bad ? true : undefined} aria-describedby={bad ? `${id}-${name}` : undefined}
          autoComplete="off" data-1p-ignore="" autoCapitalize="off" spellCheck={false}
          onChange={(event) => { setForm({ ...form, [name]: event.target.value }); if (bad) setTrouble(null); }}
          {...rest}
        />
      </label>
    );
  };
  const waits = signsIn(kind) && !asked;
  return (
    <form ref={showWhole} className="set-key" onSubmit={(event) => { event.preventDefault(); void (waits ? signIn() : connect()); }}>
      {trouble && !trouble.field && <p className="set-bad" role="alert">{trouble.said}</p>}
      {!asked && FIELDS[kind].map(field)}
      {asked && field(['came', t('Address of the page after signing in'), { placeholder: 'http://localhost:53682/?code=…', autoFocus: true, inputMode: 'url' }])}
      {more && !again ? <>{field(['folder', t('Folder'), { placeholder: 'Inkstone' }])}{field(['key', t('Recovery key'), { placeholder: t('Only for backups that are there already') }])}</>
        : !again && <div><Button type="button" icon="down" onClick={() => setMore(true)}>{t('More options')}</Button></div>}
      <div>
        <Button type="button" disabled={busy} onClick={onLeave}>{t('Cancel')}</Button>
        <Button kind="main" type="submit" disabled={busy}>{busy ? t('Testing') : waits ? t('Sign in to {name}@drive', { name: DRIVES[kind] }) : t('Connect@bucket')}</Button>
      </div>
    </form>
  );
}

/** Shown once, for whoever loses the server also loses what is written on it. */
function RecoveryKey({ of, drive, onSafe }: { of: string; drive: NonNullable<Drive['drive']>; onSafe: () => void }) {
  const file = () => {
    const text = [t('Recovery key'), of, '', `${DRIVES[drive.kind]}  ${drive.at}`.trim(), `${t('Folder')}  ${drive.folder}`, '', `${window.location.origin}/docs/backups`, ''].join('\n');
    const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([text], { type: 'text/plain' })), download: 'inkstone-recovery-key.txt' });
    link.click();
    URL.revokeObjectURL(link.href);
  };
  return (
    <div className="set-key drive-key" ref={showWhole}>
      <Copied name={t('Recovery key')} text={of} />
      <div>
        <Button kind="plain" icon="lower" onClick={file}>{t('Download')}</Button>
        <Button kind="main" onClick={onSafe}>{t('Saved it')}</Button>
      </div>
    </div>
  );
}

/** The latest one, behind which are the others and what can be done with each. */
function Made({ label, copies, doing }: { label: string; copies: { id: string; at: string; does: MenuItem[] }[]; doing?: string }) {
  return (
    <Pop label={label} placement="bottom-end" button={(props) => <Button kind="plain" {...props}>{doing ?? moment(copies[0]!.at)}<Icon name="down" small /></Button>}>
      {(close) => <Menu onDone={close} items={copies.length === 1 ? copies[0]!.does : copies.map(({ id, at, does }) => ({ id, label: moment(at), more: does }))} />}
    </Pop>
  );
}

export function Backups() {
  const [going, setGoing] = React.useState<number | null>(null);
  const asked = useQuery({ ...ask.backups, refetchInterval: ({ state: { data } }) => (going !== null || data?.drive?.busy ? POLL_MS : false) });
  const { data } = asked;
  const [form, setForm] = React.useState<DriveKind | 'again' | null>(null);
  const [key, setKey] = React.useState<string | null>(null);
  const [working, setWorking] = React.useState(false);
  const busy = data?.drive?.busy ?? null;
  // Everything on this page is of the library that was here before.
  const since = data?.since;
  React.useEffect(() => { if (going !== null && since !== undefined && since !== going) window.location.reload(); }, [going, since]);
  React.useEffect(() => {
    if (going === null || busy || since !== going || !data?.drive?.trouble) return;
    setGoing(null);
    say(t('Could not go back to this backup'), { bad: true });
  }, [going, busy, since, data?.drive?.trouble]);
  // At the edge the platform keeps its own.
  if (!data) return <Comes of={asked} />;
  const { every, keep, copies, restores, drive } = data;
  const take = (next: Plan) => void heard(ask.backups, next);
  const plan = (set: Partial<Pick<Plan, 'every' | 'keep'>>) => void api.planBackups(set).then(take, failed);
  const goBack = async (at: string, begin: () => Promise<unknown>) => {
    if (!await sureForGood(t('Restore the backup of {time}?', { time: moment(at) }), t('Restore'), t('It replaces everything that is here now'))) return;
    setGoing(data.since);
    begin().then(() => asked.refetch(), () => { setGoing(null); failed(); });
  };
  const work = (task: () => Promise<Plan>) => { setWorking(true); void task().then(take, failed).finally(() => setWorking(false)); };
  /** Fewer than there are: the next one takes the others along. */
  const keepOnly = async (n: number | null) => {
    const most = Math.max(copies.length, drive?.copies.length ?? 0);
    if (n !== null && most > n && !await sureForGood(t('Keep {n} copy?|Keep {n} copies?', { n }), t('Keep'), t('Older backups are deleted'))) return;
    plan({ keep: n });
  };
  const newKey = async () => {
    // One that is written down somewhere is worth nothing from then on.
    if (drive!.keySafe && !await sure(t('Make a new recovery key?'), t('Make'), t('The one before stops working'))) return;
    setWorking(true);
    void api.newDriveKey().then(({ key: made, ...next }) => { take(next); setKey(made); }, failed).finally(() => setWorking(false));
  };
  const leave = async () => { if (await sure(t('Disconnect {name}?@drive', { name: DRIVES[drive!.drive!.kind] }), t('Disconnect'), t('Backups that are there stay'))) { setKey(null); work(api.leaveDrive); } };
  const part = busy && busy.part !== null ? ` ${Math.floor(busy.part * 100)}%` : '';
  const still = working || Boolean(busy) || going !== null;
  return (
    <Group name={t('Backups')} about={<Ask of="backups" />}>
      <Row name={t('Back up')} icon="loop"><Tabs label={t('Back up')} value={every} options={EVERY} onChange={(next) => plan({ every: next })} /></Row>
      <Row name={t('Keep@copies')} icon="archive">
        <Choose
          label={t('Keep@copies')}
          value={keep === null ? ALL : String(keep)}
          options={[...[...new Set([...KEEPS, ...(keep === null ? [] : [keep])])].sort((a, b) => a - b).map((n): [string, string] => [String(n), t('{n} copy|{n} copies', { n })]), [ALL, t('All@copies')]]}
          onChange={(next) => void keepOnly(next === ALL ? null : Number(next))}
        />
      </Row>
      <Row name={t('On this server')} icon="clock">
        {copies.length > 0 ? (
          <Made
            label={t('On this server')}
            copies={copies.map(({ name, at }) => ({
              id: name, at, does: [
                { id: 'take', label: t('Download'), icon: 'down-tray', run: () => download(`/api/backups/${name}`) },
                ...(restores ? [{ id: 'back', label: t('Restore'), icon: 'again', disabled: still, run: () => void goBack(at, () => api.goBackTo(name)) }] satisfies MenuItem[] : []),
              ],
            }))}
          />
        ) : <span className="set-aside">{t('None yet')}</span>}
      </Row>
      {drive && !drive.drive && (
        <Row name={t('Cloud drive')} icon="cloud">
          <Pop label={t('Cloud drive')} placement="bottom-end" button={(props) => <Button kind="plain" {...props}>{t('Add a drive')}<Icon name="down" small /></Button>}>
            {(close) => <Menu onDone={close} items={drive.kinds.map((kind) => ({ id: kind, label: DRIVES[kind], run: () => setForm(kind) }))} />}
          </Pop>
        </Row>
      )}
      {drive?.drive && (
        <>
          <Row name={t('Cloud drive')} icon="cloud">
            <Pop label={t('Cloud drive')} placement="bottom-end" button={(props) => <Button {...props}><span className="choose">{DRIVES[drive.drive!.kind]}{drive.drive!.at && ` · ${drive.drive!.at}`}</span><Icon name="down" small /></Button>}>
              {(close) => (
                <Menu
                  onDone={close}
                  items={[
                    { id: 'again', label: t('Sign in again'), icon: 'again', disabled: still, run: () => setForm('again') },
                    { id: 'key', label: t('New recovery key'), icon: 'key', disabled: still, run: () => void newKey() },
                    { id: 'leave', label: t('Disconnect'), icon: 'cloud-off', apart: true, danger: true, disabled: still, run: () => void leave() },
                  ]}
                />
              )}
            </Pop>
            <Button kind="plain" disabled={still} onClick={() => work(api.copyToDrive)}>{busy?.what === 'copy' ? `${t('Backing up')}${part}` : t('Back up now')}</Button>
          </Row>
          <Row name={t('In the drive')} icon="cloud-check">
            {drive.trouble && !busy && <span className="set-bad" role="status">{TROUBLE[drive.trouble]}</span>}
            {drive.copies.length > 0 ? (
              <Made
                label={t('In the drive')}
                doing={busy?.what === 'restore' ? `${t('Restoring')}${part}` : undefined}
                copies={drive.copies.map(({ id, at }) => ({ id, at, does: [{ id: 'back', label: t('Restore'), icon: 'again', disabled: still, run: () => void goBack(at, () => api.goBackToDrive(id)) }] }))}
              />
            ) : !drive.trouble && <span className="set-aside">{t('None yet')}</span>}
          </Row>
          {!drive.keySafe && !key && (
            <Row name={t('Recovery key')} icon="key"><span className="set-bad">{t('Not saved')}</span><Button kind="plain" disabled={still} onClick={() => void newKey()}>{t('New recovery key')}</Button></Row>
          )}
          {key && <RecoveryKey of={key} drive={drive.drive} onSafe={() => { setKey(null); work(api.driveKeySafe); }} />}
        </>
      )}
      {form && drive && (
        <Connect
          key={form}
          kind={form === 'again' ? drive.drive!.kind : form}
          folder={form === 'again' ? drive.drive!.folder : ''}
          again={form === 'again'}
          onLeave={() => setForm(null)}
          onDone={(next, made) => { take(next); setForm(null); setKey(made); if (!next.drive?.copies.length) work(api.copyToDrive); else say(t('Connected@drive')); }}
        />
      )}
    </Group>
  );
}
