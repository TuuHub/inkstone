// Telling the people who make this that something is wrong. Nothing is sent
// from here: what somebody wrote opens as a filled-in form on GitHub, or as a
// letter in their own mail app, and goes when they send it there.

import * as React from 'react';

import { HOME } from '#core/shared/version.ts';
import { t } from '#core/shared/words.ts';
import { Dialog } from '#ui/Dialog.tsx';
import { Button } from '#ui/Button.tsx';
import { SwitchRow } from '#ui/Rows.tsx';
import { Unfold } from '#ui/Unfold.tsx';
import about from '../../package.json' with { type: 'json' };
import { logText } from './log.ts';
import { Area } from './parts.tsx';

const MAIL = 'feedback@tuuhub.com';
/** GitHub turns longer addresses away (414) from some 8,000 on. */
const LONGEST = 7500;

let open: { log: boolean } | null = null;
const listeners = new Set<() => void>();
const set = (next: typeof open) => { open = next; for (const listener of listeners) listener(); };
/** `log`: something just broke, and what led there is worth having. */
export const openReport = (log = false): void => set({ log });

const AGENTS: [RegExp, string][] = [[/Edg\/(\d+)/u, 'Edge'], [/Firefox\/(\d+)/u, 'Firefox'], [/Chrome\/(\d+)/u, 'Chrome'], [/Version\/([\d.]+).*Safari/u, 'Safari']];
const SYSTEMS: [RegExp, string][] = [[/iPhone/u, 'iPhone'], [/iPad/u, 'iPad'], [/Android/u, 'Android'], [/Mac OS/u, 'macOS'], [/Windows/u, 'Windows'], [/Linux/u, 'Linux']];
const agent = navigator.userAgent;
const browser = AGENTS.map(([sign, name]) => { const found = sign.exec(agent); return found && `${name} ${found[1]}`; }).find(Boolean);
const system = SYSTEMS.find(([sign]) => sign.test(agent))?.[1];
const where = [`Inkstone ${about.version}`, browser, system].filter(Boolean).join(', ');

/** The latest lines that still fit into an address. */
export function formAt(what: string, log: string): string {
  const lines = log ? log.split('\n') : [];
  for (;;) {
    const url = `${HOME}/issues/new?${new URLSearchParams({ template: 'bug.yml', what, where, ...(lines.length && { log: lines.join('\n') }) })}`;
    if (url.length <= LONGEST || !lines.length) return url;
    lines.shift();
  }
}

export function Report() {
  const now = React.useSyncExternalStore((listener) => { listeners.add(listener); return () => listeners.delete(listener); }, () => open);
  return now && <Form withLog={now.log} />;
}

function Form({ withLog }: { withLog: boolean }) {
  const [what, setWhat] = React.useState('');
  const [log] = React.useState(logText);
  const [along, setAlong] = React.useState(withLog);
  const close = () => set(null);
  const sent = along ? log : '';
  return (
    <Dialog label={t('Report a problem')} className="dialog-sure dialog-report" onClose={close}>
      <h2>{t('Report a problem')}</h2>
      <Area label={t('What happened')} placeholder={t('What happened, and what you expected')} value={what} onChange={setWhat} lines className="field" />
      <p>{where}</p>
      {log && <section>
        <SwitchRow name={t('Include the log')} on={along} onChange={setAlong} />
        <Unfold open={along}><pre tabIndex={0}>{log}</pre></Unfold>
      </section>}
      <div>
        <Button onClick={() => { window.location.href = `mailto:${MAIL}?${new URLSearchParams({ subject: 'Inkstone', body: [what, where, sent].filter(Boolean).join('\n\n') }).toString().replaceAll('+', '%20')}`; close(); }}>{t('Send an email')}</Button>
        <Button kind="main" disabled={!what.trim()} onClick={() => { window.open(formAt(what, sent), '_blank', 'noopener'); close(); }}>{t('Continue on GitHub')}</Button>
      </div>
    </Dialog>
  );
}
