import { startAuthentication } from '@simplewebauthn/browser';
import * as React from 'react';

import { newLook } from '#core/shared/face/address.ts';
import { chooseTongue, chosenTongue, t, tongue, TONGUES } from '#core/shared/words.ts';
import { api, patiently, Refused, type Me } from './api.ts';
import { FacePicker, Portrait } from './face/FacePicker.tsx';
import { calmly, glides } from './keyboard.ts';
import { Maker } from './Maker.tsx';
import { Logo } from './Marks.tsx';
import { addPasskey, hasPasskeys } from './passkey.ts';
import { go, to } from './route.ts';
import { callTab, markTab } from './tab.ts';
import { FILLS, Stone } from './ui/Stone.tsx';
import { Button, Unfold } from './ui/ui.tsx';
import { Rich } from './ui/Rich.tsx';

/** What the door asks, on one page: `link` waits for the one the server printed, `in` is for whoever has an account, `you` makes one, and `demo` lets anybody in. */
type Step = 'link' | 'in' | 'you' | 'demo';
/** How dark the water is, and once it is sent. */
const INK: Record<Step, number> = { link: 0.3, in: 0.95, you: 0.3, demo: 0.16 };
const INK_SENT = 0.95;
const LEAST_PASSWORD = 8;
const LANDED_IN_DOCS = window.location.pathname.startsWith('/docs');
/** As high as a field, beside which it stands. */
const FACE_PX = 40;
/** For a title in its own letters. After that the machine's own will do. */
const TITLE_WAIT_MS = 600;
const TITLE_FACE = '500 34px "Source Serif 4 Variable", "Noto Serif SC Variable"';
/** The size of a name in the title: up to so many letters, of which a Chinese one is as wide as two. */
const SIZES = [[14, 40], [24, 32], [Infinity, 26]] as const;
const LEAVES_MS = 1500;
const GLIDES = { duration: 320, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' };
/** A copy is made in no time. This is for the ink to spread. */
const MAKING_MS = 900;
/** For so long an update of the demo may keep it from being made. */
const MAKING_MOST_MS = 30_000;
/** The ring in the logo's drawing, as a part of its width. */
const RING = 28 / 32;
const COMMAND = <code>bun run link</code>;
/** No business of a password manager's, each of which wants to be told in its own words. */
const NO_SECRET = { 'data-1p-ignore': '', 'data-bwignore': '', 'data-lpignore': 'true', 'data-form-type': 'other', 'data-protonpass-ignore': 'true' };

/** Whoever was invited needs a name and nothing else to begin: a way to come back with can wait. */
const isReady = (me: Me) => (me.in && !me.owner && !me.demo ? !me.person?.isNew : Boolean(me.person?.name) && ((me.ways ?? me.passkeys) > 0 || me.person!.password));
/** Somebody is in, but there is no account to come back with yet. */
export const isNew = (me: Me) => me.in && !isReady(me);

function firstStep(me: Me): Step {
  if (!me.in && me.demo) return 'demo';
  if (!me.in) return me.passkeys > 0 || me.passwords ? 'in' : 'link';
  return 'you';
}

/** What was typed before the page was loaded anew in another language. A password is typed again. */
const KEPT = 'door';
interface Typed { name: string; email: string; avatar: string }
function typedBefore(): Partial<Typed> {
  try {
    return JSON.parse(sessionStorage.getItem(KEPT) ?? '{}') as Partial<Typed>;
  } catch {
    return {};
  }
}

const wideness = (name: string) => [...name].reduce((sum, letter) => sum + (letter > '\u2e80' ? 2 : 1), 0);

/** Comes once the letters for `of` are there, so that they are not seen to change. */
function Title({ of, children = of }: { of: string; children?: React.ReactNode }) {
  const [here, setHere] = React.useState(false);
  React.useEffect(() => {
    const show = () => setHere(true);
    const timer = window.setTimeout(show, TITLE_WAIT_MS);
    void import('./fonts/font-serif.css').then(() => document.fonts.load(TITLE_FACE, of)).then(show, show);
    return () => window.clearTimeout(timer);
  }, [of]);
  return <h1 id="door-title" tabIndex={-1} data-here={here || undefined}>{children}</h1>;
}
const Large = ({ children }: { children: string }) => <b style={{ fontSize: SIZES.find(([most]) => wideness(children) <= most)![1] }}>{children}</b>;

/** What went wrong, and at which field. `all` is said over the button. */
interface Wrong { at: 'name' | 'email' | 'password' | 'all'; words: React.ReactNode }

/** Read out as it comes, and there until it is out of sight. */
function Mistake({ id, children }: { id?: string; children: React.ReactNode }) {
  const last = React.useRef(children);
  if (children) last.current = children;
  return <Unfold open={Boolean(children)} className="door-mistake"><p id={id} role="alert">{last.current}</p></Unfold>;
}

function Field({ label, hint, wrong, type, ...rest }: { label: string; hint?: string; wrong?: React.ReactNode } & React.InputHTMLAttributes<HTMLInputElement>) {
  const id = React.useId();
  const [shown, setShown] = React.useState(false);
  const secret = type === 'password';
  return (
    <div className="door-field">
      <label htmlFor={id}>{label}</label>
      <div className="door-box">
        <input
          id={id} type={secret && shown ? 'text' : type} required spellCheck={false} autoCapitalize="off"
          aria-invalid={wrong ? true : undefined} aria-describedby={[wrong && `${id}-wrong`, hint && `${id}-hint`].filter(Boolean).join(' ') || undefined} {...calmly} {...rest}
        />
        {secret && <Button icon={shown ? 'hidden' : 'eye'} label={t('Show the password')} aria-pressed={shown} onClick={() => setShown(!shown)} />}
      </div>
      {/* What was asked for and is not so yet stands there already. */}
      <Mistake id={`${id}-wrong`}>{wrong === hint ? null : wrong}</Mistake>
      {hint && <p id={`${id}-hint`} data-wrong={wrong === hint || undefined} role={wrong === hint ? 'alert' : undefined}>{hint}</p>}
    </div>
  );
}

/**
 * The way in, and on the first day the way to an account. `open` once the app
 * lies behind it: the stone then goes to where the logo is, and is the logo.
 */
export function Login({ me, open, onIn, onGone }: { me: Me; open: boolean; onIn: () => void; onGone: () => void }) {
  const code = React.useRef(window.location.pathname === '/login' ? window.location.hash.slice(1) : '');
  const [before] = React.useState(typedBefore);
  React.useEffect(() => sessionStorage.removeItem(KEPT), []);
  const step = firstStep(me);
  const [name, setName] = React.useState(before.name || (me.person?.name ?? ''));
  const [email, setEmail] = React.useState(me.person?.email || (before.email ?? ''));
  const [picked, setPicked] = React.useState(before.avatar);
  const [first] = React.useState(() => newLook());
  const avatar = picked ?? me.person?.avatar ?? first;
  const [password, setPassword] = React.useState('');
  const able = hasPasskeys();
  const [busy, setBusy] = React.useState(Boolean(code.current));
  const [wrong, setWrong] = React.useState<Wrong | null>(null);
  const [lost, setLost] = React.useState(false);
  const form = React.useRef<HTMLFormElement>(null);
  // Somebody without a passkey can only have a password, or a link.
  const byPassword = me.passwords || !able || me.passkeys === 0;
  const well = React.useRef<HTMLDivElement>(null);

  // Signed in since: what was typed to get there is not what makes an account.
  React.useEffect(() => { setBusy(false); if (me.in) { setPassword(''); setName((typed_) => typed_ || (me.person?.name ?? '')); setEmail((typed_) => me.person?.email || typed_); } }, [me]);
  React.useEffect(() => {
    if (!code.current) return;
    const secret = code.current;
    code.current = '';
    setBusy(true);
    // Good once, so it should not stay in the address or the history.
    go(to.shelf(), 'replace');
    api.useLink(secret).then(onIn, () => { setBusy(false); setWrong({ at: 'all', words: <Rich of="The link has expired. Ask for a new one, or run {command}" with={{ command: COMMAND }} /> }); });
  }, [onIn]);

  // A demo is found by what Inkstone is, so its title stays as it came.
  React.useEffect(() => { if (open) return; markTab(me); if (me.demo) callTab(LANDED_IN_DOCS ? 'Inkstone' : ''); else callTab(me.in ? '' : t('Sign in'), me.name); }, [me, open]);

  // A keyboard comes or goes: what is asked glides to its new place.
  React.useEffect(() => glides(form, GLIDES), []);

  // Where to go on: the first thing to fill in. On a phone the keyboard would
  // cover half of it before anything was read, so there it is the question,
  // unless the keyboard is there from the one before.
  const asked = React.useRef<Step | null>(null);
  React.useEffect(() => {
    if (busy || open || asked.current === step) return;
    const first_ = asked.current === null;
    asked.current = step;
    if (window.matchMedia('(min-width: 861px)').matches || document.documentElement.hasAttribute('data-keys')) {
      const input = [...form.current!.querySelectorAll('input')].find((one) => !one.value && !one.hidden);
      if (input) return input.focus({ preventScroll: true });
    }
    if (!first_) form.current!.querySelector('h1')?.focus({ preventScroll: true });
  }, [step, busy, open]);
  // To what is to be put right.
  React.useEffect(() => { if (wrong) form.current!.querySelector<HTMLInputElement>(`[name='${wrong.at === 'all' ? 'password' : wrong.at}']:not([hidden])`)?.focus(); }, [wrong]);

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
      const words = said.error === 'password' && step === 'in' ? t('Wrong email or password')
        : said.error === 'wait' ? t('Too many tries. Wait {n} second|Too many tries. Wait {n} seconds', { n: Number(said.seconds) })
        : said.error === 'passkey' ? t('Unknown passkey')
        : said.error === 'full' ? t('Too many visitors right now, try again later')
        : said.error === 'email' ? t('Check the email address')
        : t('Failed, try again');
      setWrong({ at: said.error === 'email' ? 'email' : 'all', words });
    }
  };
  /** The owner has no way to come back yet. */
  const asksWay = step === 'you' && Boolean(me.owner) && !me.ways && !me.person?.password;
  const missing = (byKey = false): Wrong | null => {
    if (step === 'you' && !name.trim()) return { at: 'name', words: t('Enter your name') };
    if ((step === 'in' || (step === 'you' && me.owner)) && !email.trim()) return { at: 'email', words: t('Enter your email') };
    if (step === 'in' && !password) return { at: 'password', words: t('Enter your password') };
    if (asksWay && !byKey && password.length < LEAST_PASSWORD) return { at: 'password', words: t('At least {n} characters', { n: LEAST_PASSWORD }) };
    return null;
  };
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    const first_ = missing();
    if (first_) return setWrong(first_);
    void attempt(async () => {
      if (step === 'demo') {
        await Promise.all([patiently(() => api.makeDemo({ name, avatar, lang: tongue }), MAKING_MOST_MS), new Promise((resolve) => { window.setTimeout(resolve, MAKING_MS); })]);
      } else if (step === 'you') {
        await saveMe();
        if (asksWay) await api.setPassword(password);
      } else {
        await api.loginWith(email, password);
      }
      onIn();
    });
  };
  const saveMe = () => api.saveAccount({ name, email, avatar, ...(chosenTongue() ? { lang: tongue } : {}) });
  const passkey = () => {
    if (busy) return;
    const first_ = step === 'you' ? missing(true) : null;
    if (first_) return setWrong(first_);
    void attempt(async () => {
      if (step === 'you') {
        await saveMe();
        if (!await addPasskey()) return setBusy(false);
      } else {
        await api.login(await startAuthentication({ optionsJSON: await api.loginOptions() }));
      }
      onIn();
    });
  };

  const typing = (on: (value: string) => void) => (event: React.ChangeEvent<HTMLInputElement>) => { setWrong(null); on(event.target.value); };
  const at = (field: Wrong['at']) => (wrong?.at === field ? wrong.words : null);
  const secret = (label: string, use: string, hint?: string) => <Field label={label} hint={hint} wrong={at('password')} type="password" name="password" autoComplete={use} value={password} onChange={typing(setPassword)} />;
  const whoIs = (instead?: string) => (
    <div className="door-you">
      <FacePicker look={avatar} size={FACE_PX} files={me.in} onChange={setPicked} />
      <Field label={t('Your name')} wrong={at('name')} name="name" maxLength={80} autoComplete="name" {...NO_SECRET} autoCapitalize="words" value={name} onChange={typing(setName)} {...(instead ? { required: false, placeholder: instead } : {})} />
    </div>
  );
  const address = (hint?: string) => <Field label={t('Email')} hint={hint} wrong={at('email')} type="email" name="email" placeholder="name@example.com" inputMode="email" autoComplete="username" value={email} onChange={typing(setEmail)} />;
  // Not `disabled`, or the keyboard would lose its place while something is sent.
  const main = (words: string) => <Button kind="main" type="submit" aria-disabled={busy || undefined}>{words}</Button>;
  const key = (words: string, only = false) => <Button kind={only ? 'main' : 'quiet'} className={only ? 'door-only' : 'door-other'} icon="key" aria-disabled={busy || undefined} onClick={passkey}>{words}</Button>;
  const less = (words: string, does: () => void, more?: React.AriaAttributes) => <Button className="door-less" aria-disabled={busy || undefined} onClick={() => { if (!busy) does(); }} {...more}>{words}</Button>;
  const host = me.people?.owner;
  // How far they may go in the one thing they were invited to.
  const reads = me.invited ? Object.values(me.places ?? {}).every(({ may }) => may !== 'write') : me.may === 'read' || me.may === 'suggest';
  const what = me.invited?.name || (me.invited?.kind === 'post' ? t('Untitled') : me.name);

  return (
    <main className="door" data-open={open || undefined}>
      <p className="door-brand"><Logo of={{ logo: '', logoInk: false }} size={22} />Inkstone</p>
      <div className="door-tongue tabs" role="group" aria-label={t('Interface language')}>
        {TONGUES.map(([id, own]) => (
          <button key={id} type="button" lang={id} aria-pressed={id === tongue} disabled={busy} onClick={() => {
            if (id === tongue) return;
            sessionStorage.setItem(KEPT, JSON.stringify({ name, email, avatar } satisfies Typed));
            chooseTongue(id);
          }}>{own}</button>
        ))}
      </div>
      <div className="door-well" ref={well} aria-hidden="true"><Stone ink={busy && step !== 'link' ? INK_SENT : INK[step]} mark={open} /></div>
      <form className="door-ask" ref={form} onSubmit={submit} noValidate aria-labelledby="door-title" key={step}>
        {step === 'demo' && (
          <>
            <header>
              <Title of={t('Keep your site. Change where you write')} />
              <p>{t('Write with others and with AI, also offline. Runs serverless or on your own server')}</p>
            </header>
            {whoIs(t('Optional'))}
            <Mistake>{at('all')}</Mistake>
            <footer>{main(busy ? t('Opening') : t('Try it'))}<p>{t('A demo that only you see, deleted once you are away for {n} hour|A demo that only you see, deleted once you are away for {n} hours', { n: me.demo!.hours })}</p></footer>
          </>
        )}
        {step === 'you' && (
          <>
            {me.owner
              ? <header><Title of={t('Create your account')} /><p>{t('Your name goes on posts')}</p></header>
              : <header><p className="door-host">{host && <Portrait look={me.faces?.owner} size={24} />}{!host ? t('You are invited') : reads ? t('{name} shared this with you', { name: host }) : t('{name} invites you to write', { name: host })}</p><Title of={what}><Large>{what}</Large></Title></header>}
            {whoIs()}
            {me.owner && address(t('Only to sign in with. Nothing is sent to it'))}
            {asksWay && secret(t('Choose a password'), 'new-password', t('At least {n} characters', { n: LEAST_PASSWORD }))}
            <Mistake>{at('all')}</Mistake>
            <footer>
              {main(me.owner ? t('Start writing') : reads ? t('Open') : t('Start writing'))}
              {asksWay && able && key(t('Use a passkey instead'))}
              {!me.owner && <p>{t('This link works only once, so add a way to sign in under Settings before you change devices')}</p>}
            </footer>
          </>
        )}
        {step === 'in' && (
          <>
            <header>{me.logo && <Logo of={me} size={40} />}<Title of={me.name}><Rich of="Sign in to {name}" with={{ name: <Large>{me.name}</Large> }} /></Title></header>
            {byPassword && <>{address()}{secret(t('Password'), 'current-password')}</>}
            <Mistake>{at('all')}</Mistake>
            <footer>
              {byPassword && main(t('Sign in'))}
              {able && me.passkeys > 0 && key(t('Sign in with a passkey'), !byPassword)}
              {less(t('Trouble signing in?'), () => setLost(!lost), { 'aria-expanded': lost })}
              <Unfold open={lost}><p><Rich of="Ask whoever invited you for a link, or run {command} on the server" with={{ command: COMMAND }} /></p></Unfold>
            </footer>
          </>
        )}
        {step === 'link' && (
          <header>{me.logo && <Logo of={me} size={40} />}<Title of={me.name}><Large>{me.name}</Large></Title>{!wrong && <p>{busy ? t('Signing in') : t('Open the sign-in link from the server')}</p>}</header>
        )}
        {step === 'link' && <Mistake>{at('all')}</Mistake>}
      </form>
      <Maker />
    </main>
  );
}
