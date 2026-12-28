// What happens when something is pressed at the door.

import { hasPasskeys, makePasskey, signInWithPasskey } from '@bunizao/sign-in/browser';

const { page, says: told } = document.body.dataset;
const says = JSON.parse(told ?? '{}') as Record<string, string> & { errors: Record<string, string> };
const at = <T extends HTMLElement>(find: string) => document.querySelector<T>(find);

class Refused extends Error {}
async function ask<T>(what: string, said: object = {}): Promise<T> {
  const answer = await fetch(`/api/${what}`, { method: 'POST', body: JSON.stringify(said) });
  const body = await answer.json() as T & { error?: string };
  if (!answer.ok) throw new Refused(body.error ?? 'other');
  return body;
}

const say = (find: string, text: string) => { const line = at(find); if (line) line.textContent = text; };
const wrong = (error: unknown) => {
  const name = error instanceof Refused ? error.message : 'other';
  say('.wrong', name === 'link' ? says.over ?? '' : says.errors[name] ?? says.errors.other ?? '');
  if (name === 'link') at('form')?.setAttribute('hidden', '');
};
/** One press, one answer. */
async function once(button: HTMLButtonElement | null, work: () => Promise<void>): Promise<void> {
  if (button?.disabled) return;
  if (button) button.disabled = true;
  say('.wrong', '');
  try { await work(); } catch (error) { wrong(error); } finally { if (button) button.disabled = false; }
}

/** It stands there too, for whoever cannot paste. */
async function hand(link: string): Promise<void> {
  const line = at('.said')!;
  const copied = await navigator.clipboard.writeText(link).then(() => true, () => false);
  line.textContent = copied ? says.copied! : says.copy!;
  if (copied) return;
  const field = Object.assign(document.createElement('input'), { value: link, readOnly: true });
  field.setAttribute('aria-label', says.copy!);
  line.append(field);
  field.select();
}

document.addEventListener('click', (event) => {
  const button = (event.target as Element).closest<HTMLButtonElement>('button[data-do]');
  if (!button) return;
  void once(button, async () => {
    const what = button.dataset.do!;
    if (what === 'in') {
      const done = await signInWithPasskey({ ask: () => ask('ask'), send: (answer) => ask('in', { answer }) });
      // The same address, which now leads on.
      if (done !== null) location.reload();
    } else if (what === 'out') {
      await ask('out');
      location.reload();
    } else if (what === 'remove') {
      if (button.dataset.sure === undefined) { button.dataset.sure = ''; button.textContent = says.sure!; return; }
      await ask('remove', { id: button.dataset.id });
      location.reload();
    } else await hand((await ask<{ link: string }>(what)).link);
  });
});

if (page === 'join') {
  const code = location.hash.slice(1);
  const form = at<HTMLFormElement>('form')!;
  const name = at<HTMLInputElement>('#name')!;
  void once(null, async () => {
    const known = await ask<{ name: string | null }>('link', { code });
    if (known.name !== null) { name.value = known.name; name.readOnly = true; say('[data-lead]', says.again!); }
    form.hidden = false;
    if (known.name === null) name.focus();
  });
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    void once(form.querySelector('button'), async () => {
      const made = await makePasskey({ ask: () => ask('join-ask', { code, name: name.value }), send: (answer) => ask('join', { code, name: name.value, answer }) });
      if (made === 'had') throw new Refused('had');
      if (made !== null) location.replace('/');
    });
  });
}
if (page === 'in' && !hasPasskeys()) at<HTMLButtonElement>('[data-do="in"]')!.disabled = true;

// How they stand, without a reload.
if (page === 'list') setInterval(() => {
  if (document.hidden) return;
  void fetch(location.href).then(async (answer) => {
    const now = new DOMParser().parseFromString(await answer.text(), 'text/html').querySelector('[data-live]');
    const live = at('[data-live]');
    if (now && live && now.innerHTML !== live.innerHTML) live.replaceWith(now);
  }).catch(() => undefined);
}, 10_000);
