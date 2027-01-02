// Where pictures, sound and film lie: with Inkstone itself, or in a bucket that
// speaks S3. Texts name them the same either way.

import { useQuery } from '@tanstack/react-query';
import * as React from 'react';

import { sizeOf } from '#core/shared/attachments.ts';
import { t } from '#core/shared/words.ts';
import { ask, heard } from '../answers.ts';
import { api, Refused, type BucketForm, type Storage as Kept } from '../api.ts';
import { Ask } from '../Docs.tsx';
import { Choose, Group, NoAnswer, SetRow as Row } from '../parts.tsx';
import { Button, say, Unfold } from '../ui/ui.tsx';
import { failed, showWhole } from './parts.tsx';

const EMPTY: BucketForm = { endpoint: '', bucket: '', key: '', secret: '', public: '', prefix: '', region: '' };

/** Its address without what every address has. */
const shortly = (address: string) => address.replace(/^https?:\/\//u, '');

function formOf(bucket: Kept['bucket']): BucketForm {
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
  if (trouble === 'public') return { field: 'public', said: t('Files cannot be opened at this address') };
  if (trouble === 'denied') return { field: 'key', said: t('This key cannot read and write here') };
  return { field: 'endpoint', said: trouble === 'unreachable' ? t('No answer from this address') : t('The bucket answered {code}', { code: code ?? '' }) };
}

function Connect({ bucket, onDone, onLeave }: { bucket: Kept['bucket']; onDone: (storage: Kept) => void; onLeave: () => void }) {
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
          autoComplete="off" data-1p-ignore=""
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
      say(t('Connected, new files go there'));
    } catch (error) {
      const known = troubleOf(error);
      if (known) { setTrouble(known); if (/^(?:public|prefix|region)$/u.test(known.field)) setMore(true); } else failed();
      setBusy(false);
    }
  };
  return (
    <form className="set-key" ref={showWhole} onSubmit={(event) => void connect(event)}>
      {field('endpoint', t('Endpoint'), 'https://….r2.cloudflarestorage.com', { autoFocus: true, inputMode: 'url' })}
      {field('bucket', t('Bucket'))}
      {field('key', t('Access key'))}
      {field('secret', t('Secret key'), bucket ? t('Unchanged') : '', { type: 'password', autoComplete: 'new-password' })}
      <Unfold open={more} className="set-more">
          {field('public', t('Public address'), 'https://img.example.com', { inputMode: 'url' })}
          {field('prefix', t('Folder'), t('Optional'))}
          {field('region', t('Region'), t('Automatic'))}
      </Unfold>
      {!more && <div><Button type="button" icon="down" onClick={() => setMore(true)}>{t('More options')}</Button></div>}
      <div>
        <Button type="button" disabled={busy} onClick={onLeave}>{t('Cancel')}</Button>
        <Button kind="main" type="submit" disabled={busy}>{busy ? t('Testing') : t('Connect@bucket')}</Button>
      </div>
    </form>
  );
}

/** By what they are, in colours of their own that are no more than told apart. */
export const KINDS: [keyof Kept['kinds'], string, string][] = [['image', t('Pictures'), '#7d8f9c'], ['video', t('Videos'), '#b98a5e'], ['audio', t('Audio'), '#8a9a7b'], ['other', t('Other files'), 'var(--ink-3)']];

function Room({ storage: { files, bytes, kinds, most } }: { storage: Kept }) {
  const those = KINDS.filter(([kind]) => kinds[kind] > 0);
  return (
    <div className="space-used">
      <p><b>{sizeOf(bytes)}{most ? ` / ${sizeOf(most)}` : ''}</b>{t('{n} file|{n} files', { n: files })}</p>
      <div aria-hidden="true">{those.map(([kind, , colour]) => <i key={kind} style={{ flexGrow: kinds[kind], background: colour }} />)}</div>
      {those.length > 0 && <p>{those.map(([kind, name, colour]) => <span key={kind}><i style={{ background: colour }} />{name} {sizeOf(kinds[kind])}</span>)}</p>}
    </div>
  );
}

const HERE = 'here';

export function Storage() {
  const asked = useQuery(ask.storage);
  /** The form for one: another bucket, or the one in use put right. */
  const [form, setForm] = React.useState<'new' | 'same' | null>(null);
  const storage = asked.data;
  if (!storage) return <NoAnswer to={asked} />;
  const setStorage = (next: Kept) => void heard(ask.storage, next);
  const { bucket, buckets, elsewhere, moving: under, failed: left, leaning } = storage;
  const here = storage.here === 'r2' ? 'Cloudflare R2' : t('Server');
  const nameOf = ({ address, prefix }: { address: string; prefix: string }) => shortly(`${address}/${prefix}`).replace(/\/$/u, '');
  const use = (id: string) => void (id === HERE ? api.leaveBucket() : api.useBucket(id)).then(setStorage, (error: unknown) => {
    const known = troubleOf(error);
    if (known) say(known.said, { bad: true }); else failed();
  });
  return (
    <Group name={t('Storage')} about={<Ask of="storage" />}>
      <Room storage={storage} />
      <Row name={t('Store files in')} icon="disk">
        {bucket?.fixed ? <><span className="set-aside">{nameOf(bucket)}</span><span className="set-aside">{t('Set by the server')}</span></> : (
          <Choose
            label={t('Store files in')}
            value={buckets.find(({ used }) => used)?.id ?? HERE}
            options={[[HERE, here], ...buckets.map((one): [string, string] => [one.id, nameOf(one)])]}
            onChange={use}
            more={[
              ...(bucket ? [{ id: 'change', label: t('Edit bucket'), icon: 'pencil' as const, apart: true, run: () => setForm('same') }] : []),
              { id: 'add', label: t('Add bucket'), icon: 'plus', apart: !bucket, run: () => setForm('new') },
            ]}
          />
        )}
      </Row>
      <Unfold open={form !== null}><Connect key={form} bucket={form === 'same' ? bucket : null} onDone={(next) => { setStorage(next); setForm(null); }} onLeave={() => setForm(null)} /></Unfold>
      {(elsewhere > 0 || under) && (
        <Row name={t('Files elsewhere')} icon="folder">
          <span className="set-aside">{under ? `${under.done}/${under.of}` : left ? t('{n} could not be moved', { n: left }) : t('{n} file|{n} files', { n: elsewhere })}</span>
          {!under && <Button kind="plain" disabled={leaning !== null} onClick={() => void api.moveFiles().then(setStorage, failed)}>{t('Move here')}</Button>}
        </Row>
      )}
    </Group>
  );
}
