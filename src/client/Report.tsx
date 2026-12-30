// Telling the people who make this that something is wrong. It becomes a public
// issue on GitHub, without an account there (demo/issues.ts). Nothing goes
// before somebody presses, and nothing they were not shown. Where this Inkstone
// sends none, or cannot now, the same opens as a filled-in form on GitHub.

import * as React from 'react';

import { HOME, REPORTS } from '#core/shared/version.ts';
import { masked, MOST, type Report as What } from '#core/shared/report.ts';
import { t, tongue } from '#core/shared/words.ts';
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

/** Nor does it say whose library this is. */
const unnamed = (text: string): string => masked(window.location.hostname === 'localhost' ? text : text.replaceAll(window.location.hostname, '[site]'));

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
  const [log] = React.useState(() => shorter(unnamed(logText()), ({ length }) => length <= MOST.log));
  const [along, setAlong] = React.useState({ device: true, server: true, log: withLog });
  const [busy, setBusy] = React.useState(false);
  const [wrong, setWrong] = React.useState(false);
  React.useEffect(() => { void deviceNow().then(setDevice); }, []);
  const [mine] = React.useState(open);
  const close = () => { closeReport(); leaveReport(); };
  const where = [`Inkstone ${about.version}`, along.device && device && `Device: ${device}`, along.server && server && `Server: ${server}`].filter(Boolean).join('\n');
  const report = { what: unnamed(what.trim()), where, log: along.log ? log : '' };
  const send = async () => {
    setBusy(true);
    setWrong(false);
    try {
      await api.report(report);
      // By now another one may be open.
      if (open === mine) close();
      say(t('Sent. It will be public on GitHub soon'), { action: { label: t('View'), run: () => void window.open(`${HOME}/issues`, '_blank', 'noopener') } });
    } catch {
      setWrong(true);
      setBusy(false);
    }
  };
  const over = report.what.length - MOST.what;
  const byHand = () => {
    const whole = formAt(report);
    if (whole.length <= LONGEST) { window.open(whole, '_blank', 'noopener'); return close(); }
    // More than an address holds. It stays here too, should the clipboard not take it.
    void navigator.clipboard.writeText(report.what).catch(() => undefined);
    window.open(formAt({ ...report, what: t('Paste it here, it is copied') }), '_blank', 'noopener');
  };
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
      {sends && <p>{t('We make it a public GitHub issue, no sensitive details.')}{tongue === 'en' && ' '}<a href={PRIVACY} target="_blank" rel="noopener">{t('Privacy policy@report')}</a></p>}
      {over > 0 && <p role="alert">{t('{count} characters too many', { count: over })}</p>}
      {wrong && <p role="alert">{t('Not sent. Try again, or continue on GitHub')}</p>}
      <div>
        <Button kind={sends ? undefined : 'main'} disabled={!report.what} onClick={byHand}>{t('Continue on GitHub')}</Button>
        {sends && <Button kind="main" disabled={busy || !report.what || over > 0} onClick={() => void send()}>{busy ? t('Sending@report') : t('Send')}</Button>}
      </div>
    </Dialog>
  );
}
