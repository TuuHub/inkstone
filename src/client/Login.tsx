import { startAuthentication } from '@simplewebauthn/browser';
import * as React from 'react';

import { api, type Me } from './api.ts';
import { Button } from './ui/ui.tsx';

/** The way in: the link the server printed, or a passkey once there is one. */
export function Login({ me, onIn }: { me: Me; onIn: () => void }) {
  const code = React.useRef(window.location.pathname === '/login' ? window.location.hash.slice(1) : '');
  const [state, setState] = React.useState<'idle' | 'busy' | 'link' | 'passkey'>(code.current ? 'busy' : 'idle');

  React.useEffect(() => {
    if (!code.current) return;
    const secret = code.current;
    code.current = '';
    // Good once, so it should not stay in the address or the history.
    window.history.replaceState(null, '', '/');
    api.useLink(secret).then(onIn, () => setState('link'));
  }, [onIn]);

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

  return (
    <main className="login">
      <h1>{me.name}</h1>
      {me.passkeys > 0
        ? <Button kind="main" icon="key" disabled={state === 'busy'} onClick={() => void usePasskey()}>用通行密钥登录</Button>
        : state === 'busy' ? <p>正在登录</p> : <p>打开服务器启动时打印的那条链接，就能进来</p>}
      {state === 'link' && <p role="alert">这条链接用过了或过期了。在服务器上运行 <code>bun run link</code> 拿一条新的</p>}
      {state === 'passkey' && <p role="alert">没认出这把通行密钥，再试一次，或在服务器上运行 <code>bun run link</code></p>}
    </main>
  );
}
