// Where pictures, sound and film lie: with Inkstone itself, or in a bucket that
// speaks S3. Texts name them the same either way.

import * as React from 'react';

import { t } from '../shared/words.ts';
import { api, Refused, type BucketForm, type Storage } from './api.ts';
import { Group, SetRow as Row } from './parts.tsx';
import { Button, say } from './ui/ui.tsx';

const failed = () => say(t('That did not work, try again'), { bad: true });
const EMPTY: BucketForm = { endpoint: '', bucket: '', key: '', secret: '', public: '', prefix: '', region: '' };

const sizeOf = (bytes: number): string => {
  const step = bytes < 1e6 ? 1 : bytes < 1e9 ? 2 : 3;
  const n = bytes / 1000 ** step;
  return `${n >= 10 || !n ? Math.round(n) : n.toFixed(1)} ${['', 'KB', 'MB', 'GB'][step]}`;
};

/** Its address without what every address has. */
const shortly = (address: string) => address.replace(/^https?:\/\//u, '');

function formOf(bucket: Storage['bucket']): BucketForm {
  if (!bucket) return EMPTY;
  const url = new URL(bucket.address);
  // Named in front of the host or behind it, the server takes it back either way.
  const name = url.pathname.slice(1) || url.hostname.split('.')[0]!;
  return { endpoint: url.origin, bucket: name, key: bucket.key, secret: '', public: bucket.public, prefix: bucket.prefix.replace(/\/$/u, ''), region: bucket.region };
}

type Trouble = { field: keyof BucketForm; said: string };
function troubleOf(error: unknown): Trouble | null {
  if (!(error instanceof Refused) || error.status !== 400) return null;
  const { field, trouble, code } = error.data as { field?: keyof BucketForm; trouble?: string; code?: string };
  if (field) return { field, said: t('Check this') };
  if (trouble === 'public') return { field: 'public', said: t('Files cannot be seen at this address') };
  if (trouble === 'denied') return { field: 'key', said: t('This key may not read and write here') };
  return { field: 'endpoint', said: trouble === 'unreachable' ? t('Nothing answers at this address') : t('The bucket answered {code}', { code: code ?? '' }) };
}

function Connect({ bucket, onDone, onLeave }: { bucket: Storage['bucket']; onDone: (storage: Storage) => void; onLeave: () => void }) {
  const [form, setForm] = React.useState(() => formOf(bucket));
  const [more, setMore] = React.useState(Boolean(bucket?.public || bucket?.prefix));
  const [busy, setBusy] = React.useState(false);
  const [trouble, setTrouble] = React.useState<Trouble | null>(null);
  const id = React.useId();
  const field = (name: keyof BucketForm, label: string, placeholder = '', rest: React.InputHTMLAttributes<HTMLInputElement> = {}) => {
    const bad = trouble?.field === name ? trouble.said : null;
    return (
      <label>
        <span>{label}{bad && <span className="set-bad" id={`${id}-${name}`}>{bad}</span>}</span>
        <input
          className="field"
          value={form[name]}
          placeholder={placeholder}
          aria-invalid={bad ? true : undefined}
          aria-describedby={bad ? `${id}-${name}` : undefined}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          onChange={(event) => { setForm({ ...form, [name]: event.target.value }); if (bad) setTrouble(null); }}
          {...rest}
        />
      </label>
    );
  };
  const connect = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setTrouble(null);
    try {
      onDone(await api.connectBucket(form));
      say(t('Connected, files go there now'));
    } catch (error) {
      const known = troubleOf(error);
      if (known) { setTrouble(known); if (/^(?:public|prefix|region)$/u.test(known.field)) setMore(true); } else failed();
      setBusy(false);
    }
  };
  return (
    <form className="set-key" onSubmit={(event) => void connect(event)}>
      {field('endpoint', t('Endpoint'), 'https://….r2.cloudflarestorage.com', { autoFocus: true, inputMode: 'url' })}
      {field('bucket', t('Bucket'))}
      {field('key', t('Access key'))}
      {field('secret', t('Secret key'), bucket ? t('Unchanged') : '', { type: 'password', autoComplete: 'new-password' })}
      {more ? (
        <>
          {field('public', t('Public address'), 'https://img.example.com', { inputMode: 'url' })}
          {field('prefix', t('Folder'), t('Optional'))}
          {field('region', t('Region'), t('Found by itself'))}
        </>
      ) : <div><Button type="button" icon="down" onClick={() => setMore(true)}>{t('More options')}</Button></div>}
      <div>
        <Button kind="main" type="submit" disabled={busy}>{busy ? t('Trying it') : t('Connect@bucket')}</Button>
        <Button type="button" disabled={busy} onClick={onLeave}>{t('Cancel')}</Button>
      </div>
    </form>
  );
}

export function StoragePage() {
  const [storage, setStorage] = React.useState<Storage | null>(null);
  const [open, setOpen] = React.useState(false);
  React.useEffect(() => { api.storage().then(setStorage, failed); }, []);
  const moving = Boolean(storage?.moving);
  React.useEffect(() => {
    if (!moving) return;
    const again = window.setInterval(() => { api.storage().then(setStorage, () => undefined); }, 1000);
    return () => window.clearInterval(again);
  }, [moving]);
  if (!storage) return null;
  const { bucket, files, bytes, elsewhere, moving: under, failed: left } = storage;
  return (
    <Group>
      <Row name={t('New files go to')}>
        <span className="set-aside" title={bucket?.address}>{bucket ? shortly(`${bucket.address}/${bucket.prefix}`).replace(/\/$/u, '') : storage.here === 'r2' ? 'Cloudflare R2' : t('This server')}</span>
        {!open && <Button kind={bucket ? undefined : 'plain'} onClick={() => setOpen(true)}>{bucket ? t('Change@bucket') : t('Connect a bucket')}</Button>}
        {!open && bucket && !bucket.fixed && <Button icon="trash" label={t('Stop using the bucket')} onClick={() => void api.leaveBucket().then(setStorage, failed)} />}
      </Row>
      {open && <Connect bucket={bucket} onDone={(next) => { setStorage(next); setOpen(false); }} onLeave={() => setOpen(false)} />}
      <Row name={t('Files')}><span className="set-aside">{files}{files > 0 && ` · ${sizeOf(bytes)}`}</span></Row>
      {(elsewhere > 0 || under) && (
        <Row name={t('Elsewhere')}>
          <span className="set-aside">{under ? `${under.done}/${under.of}` : left ? t('{n} could not be moved', { n: left }) : elsewhere}</span>
          {!under && <Button kind="plain" onClick={() => void api.moveFiles().then(setStorage, failed)}>{t('Move@files')}</Button>}
        </Row>
      )}
    </Group>
  );
}
