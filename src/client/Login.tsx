import { startAuthentication } from '@simplewebauthn/browser';
import * as React from 'react';

import { t } from '../shared/words.ts';
import { api, type Me } from './api.ts';
import { Logo } from './Marks.tsx';
import { addPasskey, hasPasskeys } from './passkey.ts';
import { Button } from './ui/ui.tsx';
import { Rich } from './ui/Rich.tsx';

/** The way in: the link the server printed, or a passkey once there is one. */
export function Login({ me, onIn }: { me: Me; onIn: () => void }) {
  const code = React.useRef(window.location.pathname === '/login' ? window.location.hash.slice(1) : '');
  const [state, setState] = React.useState<'idle' | 'busy' | 'link' | 'passkey' | 'offer' | 'again'>(code.current ? 'busy' : 'idle');

  React.useEffect(() => {
    if (!code.current) return;
    const secret = code.current;
    code.current = '';
    // Good once, so it should not stay in the address or the history.
    window.history.replaceState(null, '', '/');
    api.useLink(secret).then(() => { if (me.passkeys || !hasPasskeys()) onIn(); else setState('offer'); }, () => setState('link'));
  }, [onIn, me.passkeys]);

  const usePasskey = async () => {
    setState('busy');
    try {
      await api.login(await startAuthentication({ optionsJSON: await api.loginOptions() }));
      onIn();
    } catch (error) {
      // Closing the browser's own sheet is a change of mind, not a failure.
      setState(error instanceof Error && error.name === 'NotAllowedError' ? 'idle' : 'passkey');
    }
  };

  // In by a link, and the next time without one.
  if (state === 'offer' || state === 'again') {
    return (
      <main className="login">
        <Logo of={me} size={44} />
        <h1>{t('Sign in with a fingerprint or face next time')}</h1>
        <Button kind="main" icon="key" onClick={() => void addPasskey().then((added) => { if (added) onIn(); }, () => setState('again'))}>{t('Add a passkey')}</Button>
        <Button onClick={onIn}>{t('Later')}</Button>
        {state === 'again' && <p role="alert">{t('That did not work, try again')}</p>}
      </main>
    );
  }
  return (
    <main className="login">
      <Logo of={me} size={44} />
      <h1>{me.name}</h1>
      {me.passkeys > 0
        ? <Button kind="main" icon="key" disabled={state === 'busy'} onClick={() => void usePasskey()}>{t('Sign in with a passkey')}</Button>
        : state === 'busy' ? <p>{t('Signing in')}</p> : <p>{t('Open the sign-in link from the server')}</p>}
      {state === 'link' && <p role="alert"><Rich of="The link has expired. Run {command} for another" with={{ command: <code>bun run link</code> }} /></p>}
      {state === 'passkey' && <p role="alert"><Rich of="Not recognised. Try again, or run {command}" with={{ command: <code>bun run link</code> }} /></p>}
    </main>
  );
}
