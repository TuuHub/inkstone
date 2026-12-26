// What a shared link shows before it opens: it asks for its code, for a name
// where it lets people in to write, or for the owner's yes.

import * as React from 'react';

import { newLook } from '#core/shared/face/address.ts';
import type { GuestDoor } from '#core/shared/protocol.ts';
import { t } from '#core/shared/words.ts';
import { api, Refused } from './api.ts';
import { Door, Host, Large, Mistake, NO_SECRET, Title, You } from './Door.tsx';
import { goInside, WAITS_MS } from './guest.ts';
import { calmly } from './keyboard.ts';
import { callTab, markTab } from './tab.ts';
import { Button, NARROW, useLatest, useMedia } from './ui/ui.tsx';

/** How many letters a code has. */
const LONG = 6;
/** The same letters whichever way they were typed: large, wide, or with a space between. */
const tidy = (typed: string) => typed.normalize('NFKC').toLowerCase().replace(/[^2-9a-z]/gu, '').slice(0, LONG);
/** How dark the water is while nothing is said yet, and once all of it is. */
const [INK, INK_SENT] = [0.25, 0.95];

export const doorTrouble = (error: unknown): string => {
  const said = error instanceof Refused ? error.data.error : null;
  return said === 'code' ? t('Wrong access code') : said === 'pace' || said === 'full' ? t('Too fast, wait a minute') : said === 'demo' ? t('Not available in the demo') : t('Failed, try again');
};

interface Step { of: string; door: GuestDoor; /** The link is looked at again. */ onAgain: () => void }

export function AtDoor(step: Step) {
  const { door } = step;
  React.useEffect(() => { markTab(door.of); callTab(door.title ?? '', door.of.name); }, [door]);
  if (door.error === 'code') return <Code {...step} />;
  if (door.asked === 'no' && door.error === 'ask') return <Told ink={INK} title={t('Request declined')}>{t('Ask {name} directly', { name: door.host.name })}</Told>;
  if (door.asked === 'waits' && door.error === 'ask') return <Waits {...step} />;
  // Nothing is left to ask of somebody who is in, or was told yes.
  return <Who key={door.error} {...step} known={door.asked === 'yes' || (door.error === 'join' && (door.isIn || door.asked === 'waits'))} />;
}

export function Gone() {
  React.useEffect(() => callTab(t('This link no longer works'), 'Inkstone'), []);
  return <Told ink={0} title={t('This link no longer works')}>{t('Ask for a new link')}</Told>;
}

const Told = ({ ink, title, children }: { ink: number; title: string; children: React.ReactNode }) => (
  <Door ink={ink}><div className="door-ask"><header><Title of={title} /><p>{children}</p></header></div></Door>
);

/** Its letters stand in boxes of their own, over the one field they are typed into, and the last one opens it. */
function Code({ of: key, door, onAgain }: Step) {
  const form = React.useRef<HTMLFormElement>(null);
  const input = React.useRef<HTMLInputElement>(null);
  const [typed, setTyped] = React.useState('');
  const [wrong, setWrong] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const code = tidy(typed);
  const narrow = useMedia(NARROW);
  // On a phone the keyboard would cover the question.
  React.useEffect(() => { if (!narrow) input.current!.focus({ preventScroll: true }); }, []);
  const send = (value: string) => {
    if (busy || value.length < LONG) return;
    setBusy(true);
    api.openNote(key, value).then(onAgain, (error: unknown) => {
      setBusy(false);
      setWrong(doorTrouble(error));
      // Too many tries say nothing about this one.
      if (error instanceof Refused && error.data.error === 'code') setTyped('');
      input.current?.focus({ preventScroll: true });
    });
  };
  const type = (value: string, composing: boolean) => {
    if (busy) return;
    if (value) setWrong('');
    setTyped(composing ? value : tidy(value));
    if (tidy(value) !== code) send(tidy(value));
  };
  return (
    <Door ink={busy ? INK_SENT : INK + (code.length / LONG) * 0.5} form={form} busy={busy}>
      <form className="door-ask" ref={form} noValidate aria-labelledby="door-title" onSubmit={(event) => { event.preventDefault(); send(code); }}>
        <header><Host look={door.host.avatar}>{t('{name} shared this with you', { name: door.host.name })}</Host><Title of={t('Enter the access code')} /></header>
        <div>
          <div className="door-code" data-wrong={wrong ? true : undefined}>
            <input
              ref={input} value={typed} aria-labelledby="door-title" aria-invalid={wrong ? true : undefined} aria-describedby={wrong ? 'code-wrong' : undefined}
              autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} enterKeyHint="go" {...NO_SECRET} {...calmly}
              onChange={(event) => type(event.target.value, (event.nativeEvent as InputEvent).isComposing)}
              onCompositionEnd={(event) => type(event.currentTarget.value, false)}
              // Typed on where it ends, wherever it was pressed.
              onSelect={({ currentTarget: { value }, currentTarget }) => { if (currentTarget.selectionEnd !== value.length) currentTarget.setSelectionRange(value.length, value.length); }}
            />
            {Array.from({ length: LONG }, (_, at) => <span key={at} aria-hidden="true" data-next={at === Math.min(code.length, LONG - 1) || undefined}>{code[at]}</span>)}
          </div>
          <Mistake id="code-wrong">{wrong}</Mistake>
        </div>
      </form>
    </Door>
  );
}

/** Whoever comes to write, or asks to. `known`: they said it before, and only go in. */
function Who({ of: key, door, onAgain, known }: Step & { known: boolean }) {
  const form = React.useRef<HTMLFormElement>(null);
  const joins = known || door.error === 'join';
  const [name, setName] = React.useState(door.me ?? '');
  const [avatar, setAvatar] = React.useState(() => newLook());
  const [wrong, setWrong] = React.useState<{ at: 'name' | 'all'; words: string } | null>(null);
  const [busy, setBusy] = React.useState(known);
  const send = useLatest(() => {
    const who = door.isIn ? {} : { name: name.trim(), avatar };
    setBusy(true);
    setWrong(null);
    (joins ? api.joinNote(key, who).then((at) => goInside(at, true)) : api.askNote(key, who).then(onAgain)).catch((error: unknown) => {
      setBusy(false);
      // Set to something else in the meantime, so it asks for something else.
      if (error instanceof Refused && ['ask', 'join', 'code'].includes(String(error.data.error))) return onAgain();
      setWrong({ at: 'all', words: doorTrouble(error) });
    });
  });
  React.useEffect(() => { if (known) send(); }, [known, send]);
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (door.isIn || name.trim()) return send();
    setWrong({ at: 'name', words: t('Enter your name') });
    form.current!.querySelector<HTMLInputElement>('input[name=name]')?.focus();
  };
  const what = door.title || t('Untitled');
  return (
    <Door ink={busy ? INK_SENT : INK} form={form} busy={busy}>
      <form className="door-ask" ref={form} noValidate aria-labelledby="door-title" onSubmit={submit}>
        <header>
          <Host look={door.host.avatar}>{t(door.error === 'join' ? '{name} invites you to write' : '{name} decides who joins', { name: door.host.name })}</Host>
          {door.error === 'join' ? <Title of={what}><Large>{what}</Large></Title> : <Title of={t('Ask to join')} />}
          {!joins && door.isIn && door.me && <p>{t('Asking as {name}', { name: door.me })}</p>}
        </header>
        {!known && !door.isIn && <You name={name} wrong={wrong?.at === 'name' ? wrong.words : null} onName={(value) => { setWrong(null); setName(value); }} avatar={avatar} files={false} onAvatar={setAvatar} />}
        <Mistake>{wrong?.at === 'all' ? wrong.words : null}</Mistake>
        {(!known || !busy) && <footer><Button kind="main" type="submit" aria-disabled={busy || undefined}>{joins ? t('Start writing') : t('Send request')}</Button></footer>}
      </form>
    </Door>
  );
}

/** It looks again and again, and goes in by itself. */
function Waits({ door, onAgain }: Step) {
  React.useEffect(() => {
    const look = () => { if (document.visibilityState === 'visible') onAgain(); };
    const timer = window.setInterval(look, WAITS_MS);
    document.addEventListener('visibilitychange', look);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', look); };
  }, [onAgain]);
  return (
    <Door ink={0.6}>
      <div className="door-ask" role="status">
        <header><Host look={door.host.avatar}>{t('Sent to {name}', { name: door.host.name })}</Host><Title of={t('Waiting for approval')} /><p>{t('Opens by itself once approved')}</p></header>
      </div>
    </Door>
  );
}
