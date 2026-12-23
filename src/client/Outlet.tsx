// The repository of a site that is built from files: Hugo, Hexo and the like.
// Two fields connect it; the rest is found out, and can be put right.

import * as React from 'react';

import { relay, t } from '#core/shared/words.ts';
import { api, Refused, type Generator, type Outlet, type OutletForm } from './api.ts';
import { SetRow as Row, Tabs } from './parts.tsx';
import { showWhole } from './settings/parts.tsx';
import { sure } from './ui/Over.tsx';
import { Button, say, Unfold } from './ui/ui.tsx';

const failed = () => say(t('That did not work, try again'), { bad: true });
const NAMES: Record<Generator, string> = { hugo: 'Hugo', hexo: 'Hexo', other: t('Another') };

function Connect({ space, outlet, onDone, onLeave }: { space: string; outlet: Outlet | null; onDone: () => void; onLeave: () => void }) {
  const [form, setForm] = React.useState<OutletForm>(() => ({ address: '', branch: '', generator: '', place: '', front: '', ...outlet, key: '' }));
  const [busy, setBusy] = React.useState(false);
  const [trouble, setTrouble] = React.useState<{ field: string; said: string } | null>(null);
  const id = React.useId();
  const set = (change: Partial<OutletForm>) => { setForm({ ...form, ...change }); if (trouble && trouble.field in change) setTrouble(null); };
  const field = (name: 'address' | 'key' | 'branch' | 'place' | 'front', label: string, rest: React.InputHTMLAttributes<HTMLInputElement> = {}) => {
    const bad = trouble?.field === name ? trouble.said : null;
    const about = { value: form[name], 'aria-invalid': bad ? true : undefined, 'aria-describedby': bad ? `${id}-${name}` : undefined, autoCapitalize: 'off', spellCheck: false } as const;
    return (
      <label>
        <span>{label}{bad && <span className="set-bad" id={`${id}-${name}`}>{bad}</span>}</span>
        {name === 'front'
          ? <textarea className="field set-code" rows={form.front.split('\n').length} {...about} onChange={(event) => set({ front: event.target.value })} />
          : <input className="field" autoComplete="off" data-1p-ignore="" {...about} onChange={(event) => set({ [name]: event.target.value })} {...rest} />}
      </label>
    );
  };
  const connect = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setTrouble(null);
    try {
      await api.connectOutlet(space, form);
      say(t('Connected, posts go there now'));
      onDone();
    } catch (error) {
      const { field: at, error: said } = (error instanceof Refused && error.status === 400 ? error.data : {}) as { field?: string | null; error?: string };
      if (said) setTrouble({ field: at ?? 'address', said: relay(said) }); else failed();
      setBusy(false);
    }
  };
  return (
    <form className="set-key" ref={showWhole} onSubmit={(event) => void connect(event)}>
      {field('address', t('Repository'), { autoFocus: !outlet, inputMode: 'url', placeholder: 'https://github.com/ada/blog' })}
      {field('key', t('Access token'), { type: 'password', autoComplete: 'new-password', placeholder: outlet ? t('Unchanged') : '' })}
      {outlet && (
        <>
          {field('branch', t('Branch'))}
          <label>
            <span>{t('Built with')}</span>
            {/* Each is written in its own way, so the rest begins anew with it. */}
            <Tabs label={t('Built with')} value={form.generator || null} options={Object.entries(NAMES) as [Generator, string][]} onChange={(generator) => set(generator === outlet.generator ? { ...outlet } : { generator, place: '', front: '' })} />
          </label>
          {form.place || form.generator === outlet.generator ? field('place', t('File')) : null}
          {form.front || form.generator === outlet.generator ? field('front', t('Lines on top')) : null}
        </>
      )}
      <div>
        <Button type="button" disabled={busy} onClick={onLeave}>{t('Cancel')}</Button>
        <Button kind="main" type="submit" disabled={busy}>{busy ? t('Trying it') : outlet ? t('Save') : t('Connect@bucket')}</Button>
      </div>
    </form>
  );
}

export function OutletRow({ space, outlet, onLinks }: { space: string; outlet: Outlet | null; onLinks: () => void }) {
  const [open, setOpen] = React.useState(false);
  const [sending, setSending] = React.useState(false);
  const send = async () => {
    setSending(true);
    await api.sendAll(space).then(({ sent, error }) => (error ? say(relay(error), { bad: true }) : say(t('{n} post is there|{n} posts are there', { n: sent }))), failed);
    setSending(false);
  };
  const leave = async () => {
    if (await sure(t('Stop writing there?'), t('Stop'), t('Pages that are there stay'))) await api.leaveOutlet(space).then(onLinks, failed);
  };
  return (
    <>
      <Row name={t('Repository')} icon="code">
        {outlet && <span className="set-aside" title={outlet.address}>{outlet.address.replace(/^https?:\/\/(?:github\.com\/)?/u, '')}</span>}
        {!open && outlet && <Button disabled={sending} onClick={() => void send()}>{sending ? t('Sending') : t('Send all posts')}</Button>}
        {!open && <Button kind={outlet ? undefined : 'plain'} onClick={() => setOpen(true)}>{outlet ? t('Change@bucket') : t('Connect a repository')}</Button>}
        {!open && outlet && <Button icon="trash" label={t('Stop writing there?')} onClick={() => void leave()} />}
      </Row>
      <Unfold open={open}><Connect space={space} outlet={outlet} onDone={() => { setOpen(false); onLinks(); }} onLeave={() => setOpen(false)} /></Unfold>
    </>
  );
}
