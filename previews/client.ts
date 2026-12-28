// What happens when something is pressed at the door.

import { hasPasskeys, makePasskey, signInWithPasskey } from '@bunizao/sign-in/browser';

const { page, says: told } = document.body.dataset;
const says = JSON.parse(told ?? '{}') as Record<string, string> & { errors: Record<string, string> };
const at = <T extends HTMLElement>(find: string) => document.querySelector<T>(find);
const by = (text: string, name: string) => text.replace('{name}', () => name);

class Refused extends Error {}
async function ask<T>(what: string, said: object = {}): Promise<T> {
  const answer = await fetch(`/api/${what}`, { method: 'POST', body: JSON.stringify(said) });
  const body = await answer.json() as T & { error?: string };
  if (!answer.ok) throw new Refused(body.error ?? 'other');
  return body;
}

/** Where a mistake is told: in the dialog that is open, or on the page. */
const wrongAt = () => at('dialog[open] .wrong') ?? at('main .wrong') ?? at('.note-over');
function wrong(error: unknown): void {
  const name = error instanceof Refused ? error.message : 'other';
  const line = wrongAt();
  if (line) line.textContent = name === 'link' ? says.over ?? '' : says.errors[name] ?? says.errors.other ?? '';
  if (name === 'link') at('form')?.setAttribute('hidden', '');
}
/** One press, one answer. */
async function once(button: HTMLButtonElement | null, work: () => Promise<void> | void): Promise<void> {
  if (button?.disabled) return;
  if (button) button.disabled = true;
  const line = wrongAt();
  if (line) line.textContent = '';
  try { await work(); } catch (error) { wrong(error); } finally { if (button) button.disabled = false; }
}

/** The link that was made, to be sent on. */
async function hand(title: string, link: string): Promise<void> {
  const box = at<HTMLDialogElement>('#hand')!;
  at('#hand-title')!.textContent = title;
  const field = box.querySelector<HTMLInputElement>('input')!;
  field.value = link;
  box.showModal();
  // From its beginning, so that it is seen where it leads.
  field.setSelectionRange(0, link.length, 'backward');
  field.scrollLeft = 0;
  await copy();
}
async function copy(): Promise<void> {
  const [field, button] = [at<HTMLInputElement>('#hand input')!, at('#hand [data-do="copy"]')!];
  // Where it may not, what is to be copied is marked.
  if (!await navigator.clipboard.writeText(field.value).then(() => true, () => false)) { field.select(); return; }
  const word = button.querySelector('span')!;
  button.dataset.done = '';
  word.textContent = says.copied!;
  setTimeout(() => { delete button.dataset.done; word.textContent = says.copy!; }, 2000);
}

const row = (button: HTMLElement) => button.closest<HTMLElement>('[data-id]')!.dataset as { id: string; name: string };
/** Who is meant by the question that stands open. */
let meant = '';
const does: Record<string, (button: HTMLButtonElement) => Promise<void> | void> = {
  in: async () => {
    const done = await signInWithPasskey({ ask: () => ask('ask'), send: (answer) => ask('in', { answer }) });
    if (done !== null) location.replace(says.to!);
  },
  out: async () => { await ask('out'); location.replace('/'); },
  device: async () => {
    at('#account')!.hidePopover();
    await hand(says.deviceTitle!, (await ask<{ link: string }>('device')).link);
  },
  copy,
  close: (button) => button.closest('dialog')!.close(),
  'ask-invite': () => at<HTMLDialogElement>('#invite')!.showModal(),
  sure: (button) => {
    const { id, name } = row(button);
    meant = id;
    at('#sure-title')!.textContent = by(says.sure!, name);
    at<HTMLDialogElement>('#sure')!.showModal();
  },
  remove: async () => { await ask('remove', { id: meant }); location.reload(); },
  revoke: async (button) => { await ask('revoke', { id: row(button).id }); location.reload(); },
};
document.addEventListener('click', (event) => {
  const target = event.target as Element;
  const button = target.closest<HTMLButtonElement>('button[data-do]');
  if (button) void once(button, () => does[button.dataset.do!]!(button));
  // Beside a dialog.
  else if (target instanceof HTMLDialogElement) target.close();
});

const invite = at<HTMLDialogElement>('#invite');
invite?.querySelector('form')!.addEventListener('submit', (event) => {
  event.preventDefault();
  void once(event.submitter as HTMLButtonElement | null, async () => {
    const name = at<HTMLInputElement>('#who')!.value.trim();
    const { link } = await ask<{ link: string }>('invite', { name });
    invite.close();
    await hand(by(says.handTitle!, name), link);
    // Then it stands among those that were invited.
    at('#hand')!.addEventListener('close', () => location.reload(), { once: true });
  });
});

// It hangs on its button.
const menu = at('#account');
menu?.addEventListener('beforetoggle', () => {
  const { bottom, right } = at('.account')!.getBoundingClientRect();
  menu.style.top = `${bottom + 4}px`;
  menu.style.right = `${document.documentElement.clientWidth - right}px`;
});

if (page === 'join') {
  const code = location.hash.slice(1);
  const form = at<HTMLFormElement>('form')!;
  const name = at<HTMLInputElement>('#name')!;
  void once(null, async () => {
    const link = await ask<{ name: string; known: boolean; from: string }>('link', { code });
    name.value = link.name;
    name.readOnly = link.known;
    at('[data-lead]')!.textContent = link.known ? says.again! : by(says.lead!, link.from);
    form.hidden = false;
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
async function look(): Promise<void> {
  if (document.hidden) return;
  const answer = await fetch('/', { redirect: 'manual' });
  if (!answer.ok) return;
  const now = new DOMParser().parseFromString(await answer.text(), 'text/html');
  for (const part of ['[data-live]', '[data-foot]']) {
    const [was, is] = [at(part), now.querySelector(part)];
    // Not under the keys.
    if (was && is && is.innerHTML !== was.innerHTML && !was.contains(document.activeElement)) was.replaceWith(is);
  }
}
if (page === 'list') {
  setInterval(() => void look().catch(() => undefined), 10_000);
  document.addEventListener('visibilitychange', () => void look().catch(() => undefined));
}
