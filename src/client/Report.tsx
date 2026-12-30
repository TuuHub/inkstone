// Telling the people who make this that something is wrong. It becomes a public
// issue on GitHub, without an account there (demo/issues.ts). Nothing goes
// before somebody presses, and nothing they were not shown. Where this Inkstone
// sends none, or cannot now, the same opens as a filled-in form on GitHub.

import * as React from 'react';

import { HOME } from '#core/shared/version.ts';
import { t } from '#core/shared/words.ts';
import { Dialog } from '#ui/Dialog.tsx';
import { Button } from '#ui/Button.tsx';
import { SwitchRow } from '#ui/Rows.tsx';
import { Unfold } from '#ui/Unfold.tsx';
import about from '../../package.json' with { type: 'json' };
import { api } from './api.ts';
import { logText } from './log.ts';
import { Area } from './parts.tsx';
import { say } from '#ui/Notes.tsx';

/** GitHub turns longer addresses away (414) from some 8,000 on. */
const LONGEST = 7500;

/** Until it is known, it is tried. */
let sends = true;
export const reportsFrom = (library: { reports?: boolean }): void => { sends = library.reports !== false; };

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
  const [busy, setBusy] = React.useState(false);
  const [wrong, setWrong] = React.useState(false);
  const close = () => set(null);
  const report = { what: what.trim(), where, log: along ? log : '' };
  const send = async () => {
    setBusy(true);
    setWrong(false);
    try {
      await api.report(report);
      close();
      say(t('Sent. It will be public on GitHub soon'), { action: { label: t('View'), run: () => void window.open(`${HOME}/issues`, '_blank', 'noopener') } });
    } catch {
      setWrong(true);
      setBusy(false);
    }
  };
  const byHand = () => { window.open(formAt(report.what, report.log), '_blank', 'noopener'); close(); };
  return (
    <Dialog label={t('Report a problem')} className="dialog-sure dialog-report" onClose={close}>
      <h2>{t('Report a problem')}</h2>
      <Area label={t('What happened')} placeholder={t('What happened, and what you expected')} value={what} onChange={setWhat} lines className="field" />
      <p>{t('Public on GitHub, with {where}', { where })}</p>
      {log && <section>
        <SwitchRow name={t('Include the log')} on={along} onChange={setAlong} />
        <Unfold open={along}><pre tabIndex={0}>{log}</pre></Unfold>
      </section>}
      {wrong && <p role="alert">{t('Not sent. Try again, or continue on GitHub')}</p>}
      <div>
        <Button kind={sends ? undefined : 'main'} disabled={!report.what} onClick={byHand}>{t('Continue on GitHub')}</Button>
        {sends && <Button kind="main" disabled={busy || !report.what} onClick={() => void send()}>{busy ? t('Sending@report') : t('Send')}</Button>}
      </div>
    </Dialog>
  );
}
