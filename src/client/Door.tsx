// What stands before anything here opens: the stone on the left, and one thing
// asked on the right. The sign-in door and the pages of a shared link are made of it.

import * as React from 'react';

import { chooseTongue, t, tongue, TONGUES } from '#core/shared/words.ts';
import { FacePicker, Portrait } from './face/FacePicker.tsx';
import { calmly, glides } from './keyboard.ts';
import { Maker } from './Maker.tsx';
import { Logo } from './Marks.tsx';
import { titles } from './titles.ts';
import { Stone } from './ui/Stone.tsx';
import { Button, Unfold } from './ui/ui.tsx';

/** In the field, so with a little room round it: `--face` in the styles. */
const FACE_PX = 30;
/** For a title in its own letters. After that the machine's own will do. */
const TITLE_WAIT_MS = 600;
/** Whether a name has letters that are not among them. */
const isFar = (words: string) => tongue !== 'ja' && /[\u2e80-\uffff]/u.test(words);
/** A Mac has those itself, elsewhere they are fetched. */
const lettersOf = async (words: string) => {
  const own = await new FontFace('Here', 'local("Songti SC Regular"), local("STSongti-SC-Regular"), local("Songti SC")').load().catch(() => null);
  if (own) return;
  await import('./fonts/font-serif.css');
  await document.fonts.load('500 34px "Noto Serif SC Variable"', words);
};
/** The size of a name in the title: up to so many letters, of which a Chinese one is as wide as two. */
const SIZES = [[14, 40], [24, 32], [Infinity, 26]] as const;
const GLIDES = { duration: 320, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)' };
/** No business of a password manager's, each of which wants to be told in its own words. */
export const NO_SECRET = { 'data-1p-ignore': '', 'data-bwignore': '', 'data-lpignore': 'true', 'data-form-type': 'other', 'data-protonpass-ignore': 'true' };

/** `ink`: how dark the water is, and `open` once the app lies behind it. `onTongue`: before the page is loaded anew in another language. */
export function Door({ ink, open = false, busy, well, form, onTongue, children }: { ink: number; open?: boolean; busy?: boolean; well?: React.Ref<HTMLDivElement>; form?: React.RefObject<HTMLElement | null>; onTongue?: () => void; children: React.ReactNode }) {
  // A keyboard comes or goes: what is asked glides to its new place.
  React.useEffect(() => (form ? glides(form, GLIDES) : undefined), [form]);
  return (
    <main className="door" data-open={open || undefined}>
      <p className="door-brand"><Logo of={{ logo: '', logoInk: false }} size={22} />Inkstone</p>
      <div className="door-tongue tabs" role="group" aria-label={t('Interface language')}>
        {TONGUES.map(([id, own]) => (
          <button key={id} type="button" lang={id} aria-pressed={id === tongue} disabled={busy} onClick={() => {
            if (id === tongue) return;
            onTongue?.();
            chooseTongue(id);
          }}>{own}</button>
        ))}
      </div>
      <div className="door-well" ref={well} aria-hidden="true"><Stone ink={ink} mark={open} /></div>
      {children}
      <Maker />
    </main>
  );
}

const wideness = (name: string) => [...name].reduce((sum, letter) => sum + (letter > '\u2e80' ? 2 : 1), 0);

/** Comes once its letters are there, so that they are not seen to change. With `children`, `of` is a name, which can have any letters. */
export function Title({ of, children }: { of: string; children?: React.ReactNode }) {
  const named = children !== undefined;
  const [here, setHere] = React.useState(titles.drawn && !(named && isFar(of)));
  React.useEffect(() => {
    const show = () => setHere(true);
    const timer = window.setTimeout(show, TITLE_WAIT_MS);
    void Promise.all([titles.load(), named && isFar(of) && lettersOf(of)]).then(show, show);
    return () => window.clearTimeout(timer);
  }, [of, named]);
  return <h1 id="door-title" tabIndex={-1} data-here={here || undefined}>{children ?? of}</h1>;
}
export const Large = ({ children }: { children: string }) => <b style={{ fontSize: SIZES.find(([most]) => wideness(children) <= most)![1] }}>{children}</b>;

/** Whose it is, over the title. */
export const Host = ({ look, children }: { look?: string; children: React.ReactNode }) => <p className="door-host">{look && <Portrait look={look} size={24} />}{children}</p>;

/** Read out as it comes, and there until it is out of sight. */
export function Mistake({ id, children }: { id?: string; children: React.ReactNode }) {
  const last = React.useRef(children);
  if (children) last.current = children;
  return <Unfold open={Boolean(children)} className="door-mistake"><p id={id} role="alert">{last.current}</p></Unfold>;
}

export function Field({ label, hint, wrong, type, ...rest }: { label: string; hint?: string; wrong?: React.ReactNode } & React.InputHTMLAttributes<HTMLInputElement>) {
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

/** What somebody is called, and what they look like. */
export const You = ({ name, wrong, onName, avatar, files, onAvatar }: { name: string; wrong?: React.ReactNode; onName: (name: string) => void; avatar: string; /** Whether a picture of their own can be kept here yet. */ files: boolean; onAvatar: (avatar: string) => void }) => (
  <div className="door-you">
    <FacePicker look={avatar} size={FACE_PX} files={files} onChange={onAvatar} />
    <Field label={t('Your name')} wrong={wrong} name="name" maxLength={80} autoComplete="name" {...NO_SECRET} autoCapitalize="words" value={name} onChange={(event) => onName(event.target.value)} />
  </div>
);
