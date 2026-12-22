import { startAuthentication } from '@simplewebauthn/browser';
import * as React from 'react';

import { newFaces } from '../shared/face.ts';
import { chooseTongue, t, tongue, TONGUES } from '../shared/words.ts';
import { api, Refused, type Me } from './api.ts';
import { FacePicker } from './face/FacePicker.tsx';
import { Logo } from './Marks.tsx';
import { addPasskey, hasPasskeys } from './passkey.ts';
import { go, to } from './route.ts';
import { FILLS, Stone } from './ui/Stone.tsx';
import { Button } from './ui/ui.tsx';
import { Rich } from './ui/Rich.tsx';

/** What the door asks: `link` waits for the one the server printed, `in` is for whoever has an account, the rest make one. In a demo `making` stands for the last of it. */
type Step = 'link' | 'in' | 'site' | 'you' | 'way' | 'making';
/** The water darkens with every answer. */
const INK: Record<Step, number> = { link: 0.3, in: 0.95, site: 0.16, you: 0.5, way: 0.86, making: 0.95 };
const LEAST_PASSWORD = 8;
const LEAVES_MS = 1500;
/** A copy is made in no time. This is for the ink to spread, and to read what is going on. */
const MAKING_MS = 2200;
/** The ring in the logo's drawing, as a part of its width. */
const RING = 28 / 32;
const COMMAND = <code>bun run link</code>;

const isReady = (me: Me) => Boolean(me.person?.name) && ((me.ways ?? me.passkeys) > 0 || me.person!.password);
/** Somebody is in, but there is no account to come back with yet. */
export const isNew = (me: Me) => me.in && !isReady(me);

function firstStep(me: Me): Step {
  if (!me.in && me.demo) return 'site';
  if (!me.in) return me.passkeys > 0 || me.passwords ? 'in' : 'link';
  if (me.person?.name) return 'way';
  // The site is there already for whoever was invited to it.
  return me.named || !me.owner ? 'you' : 'site';
}

/** What was typed before the page was loaded anew in another language. A password is typed again. */
const KEPT = 'door';
interface Typed { went: Step | null; site: string; name: string; email: string; face: number }
function typedBefore(): Partial<Typed> {
  try {
    return JSON.parse(sessionStorage.getItem(KEPT) ?? '{}') as Partial<Typed>;
  } catch {
    return {};
  }
}

function Field({ label, ...rest }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return <label>{label}<input required spellCheck={false} autoCapitalize="off" {...rest} /></label>;
}

/**
 * The way in, and on the first day the way to an account. `open` once the app
 * lies behind it: the stone then goes to where the logo is, and is the logo.
 */
export function Login({ me, open, onIn, onGone }: { me: Me; open: boolean; onIn: () => void; onGone: () => void }) {
  const code = React.useRef(window.location.pathname === '/login' ? window.location.hash.slice(1) : '');
  // Where whoever makes an account has got to, past what `me` says.
  const [before] = React.useState(typedBefore);
  React.useEffect(() => sessionStorage.removeItem(KEPT), []);
  const [went, setWent] = React.useState<Step | null>(me.in || me.demo ? before.went ?? null : null);
  const step = went ?? firstStep(me);
  const [site, setSite] = React.useState(before.site ?? (me.demo ? me.name : ''));
  const [name, setName] = React.useState(before.name || (me.person?.name ?? ''));
  const [email, setEmail] = React.useState(me.person?.email || (before.email ?? ''));
  const [picked, setFace] = React.useState(before.face);
  const [first] = React.useState(() => newFaces(1)[0]!);
  const face = picked ?? me.person?.face ?? first;
  const [password, setPassword] = React.useState('');
  const able = hasPasskeys();
  const [typed, setTyped] = React.useState(!able || (!me.in && me.passkeys === 0));
  const [busy, setBusy] = React.useState(Boolean(code.current));
  const [wrong, setWrong] = React.useState<React.ReactNode>(null);
  const [lost, setLost] = React.useState(false);
  const form = React.useRef<HTMLFormElement>(null);
  const well = React.useRef<HTMLDivElement>(null);

  // Signed in since: what was typed to get there is not what makes an account.
  React.useEffect(() => { setBusy(false); if (me.in) { setTyped(!able); setPassword(''); setName((typed_) => typed_ || (me.person?.name ?? '')); setEmail((typed_) => me.person?.email || typed_); } }, [me, able]);
  React.useEffect(() => {
    if (!code.current) return;
    const secret = code.current;
    code.current = '';
    setBusy(true);
    // Good once, so it should not stay in the address or the history.
    go(to.shelf(), 'replace');
    api.useLink(secret).then(onIn, () => { setBusy(false); setWrong(<Rich of="The link has expired. Ask for a new one, or run {command}" with={{ command: COMMAND }} />); });
  }, [onIn]);

  // On a phone the keyboard would cover half of it before anything was read.
  React.useEffect(() => {
    if (busy || open || !window.matchMedia('(min-width: 861px)').matches) return;
    [...form.current!.querySelectorAll('input')].find((input) => !input.value && !input.hidden)?.focus({ preventScroll: true });
  }, [step, typed, busy, open]);

  React.useLayoutEffect(() => {
    if (!open) return;
    const stone = well.current!.firstElementChild as HTMLElement;
    const from = stone.getBoundingClientRect();
    const to = document.querySelector('.side-name .logo')?.getBoundingClientRect();
    if (to && to.width && to.left >= 0) {
      const scale = (to.width * RING) / (from.width * FILLS);
      stone.style.transform = `translate(${to.left + to.width / 2 - from.left - from.width / 2}px, ${to.top + to.height / 2 - from.top - from.height / 2}px) scale(${scale})`;
    } else {
      stone.style.opacity = '0';
    }
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timer = window.setTimeout(onGone, still ? 0 : LEAVES_MS);
    return () => window.clearTimeout(timer);
  }, [open, onGone]);

  const turn = (next: Step) => { setWrong(null); setWent(next); };
  const attempt = async (work: () => Promise<void>) => {
    setBusy(true);
    setWrong(null);
    try {
      await work();
    } catch (error) {
      setBusy(false);
      // Closing the browser's own sheet is a change of mind, not a failure.
      if (error instanceof Error && error.name === 'NotAllowedError') return;
      const said = error instanceof Refused ? error.data : {};
      setWrong(said.error === 'password' && step === 'in' ? t('Wrong email or password')
        : said.error === 'wait' ? t('Too many tries. Wait {n} second|Too many tries. Wait {n} seconds', { n: Number(said.seconds) })
        : said.error === 'passkey' ? t('This passkey is not known here')
        : said.error === 'full' ? t('Too many people are here right now. Come back in a while')
        : said.error === 'email' ? t('Check the email address')
        : t('That did not work, try again'));
    }
  };
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const empty = [...form.current!.querySelectorAll('input')].find((input) => !input.hidden && !input.value.trim());
    if (empty) return empty.focus();
    if (step === 'site') return turn('you');
    if (step === 'you' && me.demo) return void attempt(async () => {
      setWent('making');
      try {
        await Promise.all([api.makeDemo({ site, name, face }), new Promise((resolve) => { window.setTimeout(resolve, MAKING_MS); })]);
      } catch (error) {
        setWent('you');
        throw error;
      }
      onIn();
    });
    if (step === 'you') return void attempt(async () => {
      await api.saveAccount({ ...(site.trim() ? { site } : {}), name, email, face });
      setBusy(false);
      if (me.ways) onIn(); else turn('way');
    });
    if (step === 'way') {
      if (typed && password.length < LEAST_PASSWORD) return setWrong(t('At least {n} characters', { n: LEAST_PASSWORD }));
      return void attempt(async () => {
        if (typed) await api.setPassword(password);
        else if (!await addPasskey()) return setBusy(false);
        onIn();
      });
    }
    void attempt(async () => {
      if (typed) await api.loginWith(email, password);
      else await api.login(await startAuthentication({ optionsJSON: await api.loginOptions() }));
      onIn();
    });
  };

  const secret = (label: string, use: string) => <Field label={label} type="password" name="password" autoComplete={use} value={password} onChange={(event) => { setWrong(null); setPassword(event.target.value); }} />;
  const address = <Field label={t('Email')} readOnly={me.in && !me.owner} type="email" name="email" inputMode="email" autoComplete="username" value={email} onChange={(event) => { setWrong(null); setEmail(event.target.value); }} />;
  const other = (words: string) => able && (step === 'way' || me.passkeys > 0) && (step === 'way' || me.passwords || !typed)
    && <Button kind="plain" disabled={busy} onClick={() => { setWrong(null); setTyped(!typed); }}>{typed ? t('Use a passkey') : words}</Button>;
  const main = (words: string, key = false) => <Button kind="main" type="submit" icon={key ? 'key' : undefined} disabled={busy}>{words}</Button>;
  const back = (to: Step) => <Button className="door-less" disabled={busy} onClick={() => turn(to)}>{t('Back')}</Button>;
  const called = site.trim() || me.name;

  return (
    <main className="door" data-open={open || undefined}>
      <p className="door-brand"><Logo of={{ logo: '', logoInk: false }} size={22} />Inkstone</p>
      <div className="door-tongue tabs" role="group" aria-label={t('Interface language')}>
        {TONGUES.map(([id, own]) => (
          <button key={id} type="button" lang={id} aria-pressed={id === tongue} disabled={busy} onClick={() => {
            if (id === tongue) return;
            sessionStorage.setItem(KEPT, JSON.stringify({ went, site, name, email, face } satisfies Typed));
            chooseTongue(id);
          }}>{own}</button>
        ))}
      </div>
      <div className="door-well" ref={well}><Stone ink={INK[step]} mark={open} /></div>
      <form className="door-ask" ref={form} onSubmit={submit} noValidate key={step}>
        {step === 'site' && (
          <>
            <header><h1>{t('What is your site called?')}</h1><p>{me.demo ? t('This is a demo, so put in anything. Only you will see it') : t('Readers see this. You can change it later')}</p></header>
            <Field label={t('Site name')} maxLength={80} autoComplete="off" autoCapitalize="on" value={site} onChange={(event) => setSite(event.target.value)} />
            <div>{main(t('Continue'))}</div>
          </>
        )}
        {step === 'you' && (
          <>
            {me.demo ? <header><h1>{t('Who writes {name}?', { name: called })}</h1><p>{t('Your name goes on posts. A demo needs no email and no password')}</p></header> : me.owner
              ? <header><h1>{t('Who writes {name}?', { name: called })}</h1><p>{t('Your name goes on posts, the email is to sign in with')}</p></header>
              : <header><h1>{me.people?.owner ? t('{name} invites you to write {site}', { name: me.people.owner, site: called }) : t('You are invited to write {site}', { site: called })}</h1><p>{t('What should the others call you?')}</p></header>}
            <div className="door-you">
              <FacePicker face={face} onChange={setFace} />
              <Field label={t('Your name')} name="name" maxLength={80} autoComplete="name" autoCapitalize="words" value={name} onChange={(event) => setName(event.target.value)} />
            </div>
            {!me.demo && address}
            <div>{main(t('Continue'))}</div>
            {(me.owner || me.demo) && !me.named && back('site')}
          </>
        )}
        {step === 'way' && (
          <>
            <header><h1>{t('How will you sign in, {name}?', { name })}</h1>{!typed && <p>{t('A passkey is your fingerprint or face, nothing to remember')}</p>}</header>
            {/* For the browser, so that it keeps the password under the address. */}
            {typed && <><input hidden type="email" autoComplete="username" value={email} readOnly />{secret(t('Choose a password'), 'new-password')}</>}
            <div>{typed ? main(t('Done')) : main(t('Add a passkey'), true)}{other(t('Use a password'))}</div>
            {back('you')}
          </>
        )}
        {step === 'making' && me.demo && (
          <header role="status"><h1>{t('Making an Inkstone of your own')}</h1><p>{t('It is deleted once you are away for {n} hour|It is deleted once you are away for {n} hours', { n: me.demo.hours })}</p></header>
        )}
        {step === 'in' && (
          <>
            <header>{me.logo && <Logo of={me} size={40} />}<h1>{me.name}</h1></header>
            {typed && <>{address}{secret(t('Password'), 'current-password')}</>}
            <div>{typed ? main(t('Sign in')) : main(t('Sign in with a passkey'), true)}{me.passwords && other(t('Use email and password'))}</div>
            <Button className="door-less" aria-expanded={lost} onClick={() => setLost(!lost)}>{t('Cannot get in?')}</Button>
            {lost && <p><Rich of="Ask whoever invited you for a link, or run {command} on the server" with={{ command: COMMAND }} /></p>}
          </>
        )}
        {step === 'link' && (
          <header>{me.logo && <Logo of={me} size={40} />}<h1>{me.name}</h1><p>{busy ? t('Signing in') : t('Open the sign-in link from the server')}</p></header>
        )}
        {wrong && <p role="alert">{wrong}</p>}
      </form>
    </main>
  );
}
