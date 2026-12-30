// Where a site has its posts from: the repository of one that is built from
// files, such as Hugo and Hexo, or its Ghost. Two fields connect either; the
// rest is found out, and can be put right.

import * as React from 'react';

import { relay, t } from '#core/shared/words.ts';
import { answers, ask } from './answers.ts';
import { api, Refused, type Generator, type Outlet, type OutletForm, type SiteLinks } from './api.ts';
import { SetRow as Row, Tabs } from './parts.tsx';
import { showWhole } from './settings/parts.tsx';
import { sure } from '#ui/Over.tsx';
import { Button, say, SENDS, Unfold, useSends } from './ui/ui.tsx';

const failed = () => say(t('Failed, try again'), { bad: true });
type Host = 'repository' | 'ghost';
const HOSTS: Record<Host, string> = { repository: t('Repository'), ghost: 'Ghost' };
const NAMES: Record<Generator, string> = { hugo: 'Hugo', hexo: 'Hexo', other: t('Another') };

function Connect({ space, outlet, ghost, onDone, onLeave }: { space: string; outlet: Outlet | null; ghost: string | null; onDone: () => void; onLeave: () => void }) {
  const [form, setForm] = React.useState<OutletForm>(() => ({ address: ghost ?? '', branch: '', generator: '', place: '', front: '', ...outlet, key: '' }));
  const [host, setHost] = React.useState<Host>(ghost ? 'ghost' : 'repository');
  const [busy, setBusy] = React.useState(false);
  const [trouble, setTrouble] = React.useState<{ field: string; said: string } | null>(null);
  const id = React.useId();
  const connected = Boolean(outlet || ghost);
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
  const connect = async () => {
    if (busy) return;
    setBusy(true);
    setTrouble(null);
    try {
      await api.connectOutlet(space, { ...form, host });
      say(t('Connected, posts are published there'));
      onDone();
    } catch (error) {
      const { field: at, error: said } = (error instanceof Refused && error.status === 400 ? error.data : {}) as { field?: string | null; error?: string };
      if (said) setTrouble({ field: at ?? 'address', said: relay(said) }); else failed();
      setBusy(false);
    }
  };
  const sends = useSends(() => void connect());
  return (
    <form className="set-key" ref={showWhole} onSubmit={(event) => { event.preventDefault(); void connect(); }} onKeyDown={sends.onKeyDown}>
      {!connected && <Tabs label={t('Repository or Ghost')} value={host} options={Object.entries(HOSTS) as [Host, string][]} onChange={(next) => { setHost(next); setTrouble(null); }} />}
      {field('address', host === 'ghost' ? t('Address') : t('Repository'), { autoFocus: !connected, inputMode: 'url', placeholder: host === 'ghost' ? 'https://example.com' : 'https://github.com/ada/blog' })}
      {field('key', host === 'ghost' ? 'Admin API key' : t('Access token'), { type: 'password', autoComplete: 'new-password', placeholder: connected ? t('Unchanged') : '' })}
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
        <Button kind="main" type="submit" shortcut={SENDS} asKeys={sends.asKeys} disabled={busy}>{busy ? t('Testing') : connected ? t('Save') : t('Connect@bucket')}</Button>
      </div>
    </form>
  );
}

const calledBy = (address: string | null | undefined) => address?.replace(/^https?:\/\/(?:github\.com\/)?/u, '') ?? '';

export function OutletRow({ space, links: { outlet, ghost }, onLinks }: { space: string; links: Pick<SiteLinks, 'outlet' | 'ghost'>; onLinks: () => void }) {
  const [open, setOpen] = React.useState(false);
  const [sending, setSending] = React.useState(false);
  const address = outlet?.address ?? ghost;
  const called = calledBy(address);
  const drop = ghost ? t('Disconnect Ghost?') : t('Disconnect the repository?');
  const send = async () => {
    // Another page may have connected something else while it was asked: then that is asked about.
    for (let [to, now] = ['', called]; to !== now;) {
      to = now;
      if (!await sure(t('Send all posts?'), t('Send'), t('Everything published here is written to {name}', { name: to }), undefined, 'main')) return;
      const all = await answers.fetchQuery({ ...ask.sites, staleTime: 0 }).catch(() => null);
      const there = all?.find((one) => one.space === space);
      if (!there) return failed();
      now = calledBy(there.outlet?.address ?? there.ghost);
      if (!now) return;
    }
    setSending(true);
    await api.sendAll(space).then(({ sent, error }) => (error ? say(relay(error), { bad: true }) : say(t('{n} post sent|{n} posts sent', { n: sent }))), failed);
    setSending(false);
  };
  const leave = async () => {
    if (await sure(drop, t('Disconnect'), ghost ? t('Posts already there stay') : t('Files already there stay'))) await api.leaveOutlet(space).then(onLinks, failed);
  };
  return (
    <>
      <Row name={ghost ? 'Ghost' : outlet ? t('Repository') : t('Repository or Ghost')} icon="code">
        {address && <span className="set-aside" data-tip={address}>{called}</span>}
        {!open && <Button kind={address ? 'quiet' : 'plain'} onClick={() => setOpen(true)}>{address ? t('Change@bucket') : t('Connect@bucket')}</Button>}
        {!open && address && <Button kind="plain" disabled={sending} onClick={() => void send()}>{sending ? t('Sending') : t('Send all posts')}</Button>}
        {!open && address && <Button icon="trash" label={drop} onClick={() => void leave()} />}
      </Row>
      <Unfold open={open}><Connect space={space} outlet={outlet} ghost={ghost} onDone={() => { setOpen(false); onLinks(); }} onLeave={() => setOpen(false)} /></Unfold>
    </>
  );
}
