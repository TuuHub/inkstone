// Telling the people who make this that something is wrong. It becomes a public
// issue on GitHub, without an account there (demo/issues.ts). Nothing goes
// before somebody presses, and nothing they were not shown. Where this Inkstone
// sends none, or cannot now, the same opens as a filled-in form on GitHub.

import * as React from 'react';

import { HOME, REPORTS } from '#core/shared/version.ts';
import { MOST, type Report as What } from '#core/shared/report.ts';
import { t } from '#core/shared/words.ts';
import { Dialog } from '#ui/Dialog.tsx';
import { Button } from '#ui/Button.tsx';
import { Icon } from '#ui/icons.tsx';
import { Unfold } from '#ui/Unfold.tsx';
import about from '../../package.json' with { type: 'json' };
import { api } from './api.ts';
import { deviceNow } from './device.ts';
import { logText, shorter } from './log.ts';
import { Area } from './parts.tsx';
import { leaveReport } from './route.ts';
import { say } from '#ui/Notes.tsx';

/** GitHub turns longer addresses away (414) from some 8,000 on. */
const LONGEST = 7500;

/** Until it is known, it is tried. */
let sends = true;
let server = '';
export const reportsFrom = (library: { reports?: boolean; runsOn?: string }): void => { sends = library.reports !== false; server = library.runsOn ?? ''; };
const PRIVACY = `${new URL(REPORTS).origin}/privacy`;

let open: { log: boolean } | null = null;
const listeners = new Set<() => void>();
const set = (next: typeof open) => { open = next; for (const listener of listeners) listener(); };
/** `log`: something just broke, and what led there is worth having. */
export const openReport = (log = false): void => set({ log });
export const closeReport = (): void => set(null);

/** With so much of the log as still fits into an address. */
export function formAt({ what, where, log }: What): string {
  const at = (part: string) => `${HOME}/issues/new?${new URLSearchParams({ template: 'bug.yml', what, where, ...(part && { log: part }) })}`;
  return at(shorter(log, (part) => at(part).length <= LONGEST));
}

export function Report() {
  const now = React.useSyncExternalStore((listener) => { listeners.add(listener); return () => listeners.delete(listener); }, () => open);
  return now && <Form withLog={now.log} />;
}

function Form({ withLog }: { withLog: boolean }) {
  const [what, setWhat] = React.useState('');
  const [device, setDevice] = React.useState('');
  const [log] = React.useState(() => shorter(logText(), ({ length }) => length <= MOST.log));
  const [along, setAlong] = React.useState({ device: true, server: true, log: withLog });
  const [agreed, setAgreed] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [wrong, setWrong] = React.useState(false);
  React.useEffect(() => { void deviceNow().then(setDevice); }, []);
  const close = () => { closeReport(); leaveReport(); };
  const where = [`Inkstone ${about.version}`, along.device && device && `Device: ${device}`, along.server && server && `Server: ${server}`].filter(Boolean).join('\n');
  const report = { what: what.trim(), where, log: along.log ? log : '' };
  const send = async () => {
    setBusy(true);
    setWrong(false);
    try {
      await api.report({ ...report, agreed: true });
      close();
      say(t('Sent. It will be public on GitHub soon'), { action: { label: t('View'), run: () => void window.open(`${HOME}/issues`, '_blank', 'noopener') } });
    } catch {
      setWrong(true);
      setBusy(false);
    }
  };
  const byHand = () => { window.open(formAt(report), '_blank', 'noopener'); close(); };
  return (
    <Dialog label={t('Report a problem')} className="dialog-sure dialog-report" onClose={close}>
      <h2>{t('Report a problem')}</h2>
      <section className="field">
        <Area label={t('What happened')} placeholder={t('What happened, and what you expected')} value={what} onChange={setWhat} lines />
        <div className="report-along">
          <p>Inkstone {about.version}</p>
          <Unfold open={along.device && Boolean(device)}><p>{device}</p></Unfold>
          <Unfold open={along.server && Boolean(server)}><p>{server}</p></Unfold>
          <Unfold open={along.log && Boolean(log)}>
            <pre tabIndex={0}>{log.split(/^/mu).map((line, at) => <span key={at} data-level={/^\S+ (WARN|ERROR) /u.exec(line)?.[1]}>{line}</span>)}</pre>
          </Unfold>
        </div>
      </section>
      <div className="pills">
        {([['device', t('Device'), device], ['server', t('Deployment'), server], ['log', t('Log'), log]] as const).map(([id, name, has]) => has && (
          <button key={id} type="button" className="pill" aria-pressed={along[id]} onClick={() => setAlong((before) => ({ ...before, [id]: !before[id] }))}><Icon name={along[id] ? 'check' : 'plus'} small />{name}</button>
        ))}
      </div>
      {sends && <label className="agree"><input type="checkbox" checked={agreed} onChange={(event) => setAgreed(event.target.checked)} />{t('Make this public on GitHub')}</label>}
      {wrong && <p role="alert">{t('Not sent. Try again, or continue on GitHub')}</p>}
      <div>
        {sends && <a href={PRIVACY} target="_blank" rel="noopener">{t('Privacy policy')}</a>}
        <Button kind={sends ? undefined : 'main'} disabled={!report.what} onClick={byHand}>{t('Continue on GitHub')}</Button>
        {sends && <Button kind="main" disabled={busy || !agreed || !report.what} onClick={() => void send()}>{busy ? t('Sending@report') : t('Send')}</Button>}
      </div>
    </Dialog>
  );
}
