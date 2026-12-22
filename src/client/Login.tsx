import { startAuthentication } from '@simplewebauthn/browser';
import * as React from 'react';

import { api, type Me } from './api.ts';
import { Logo } from './Marks.tsx';
import { addPasskey, hasPasskeys } from './passkey.ts';
import { Button } from './ui/ui.tsx';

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
        <h1>下次用指纹或面容登录</h1>
        <Button kind="main" icon="key" onClick={() => void addPasskey().then((added) => { if (added) onIn(); }, () => setState('again'))}>添加通行密钥</Button>
        <Button onClick={onIn}>以后再说</Button>
        {state === 'again' && <p role="alert">没有成功，再试一次</p>}
      </main>
    );
  }
  return (
    <main className="login">
      <Logo of={me} size={44} />
      <h1>{me.name}</h1>
      {me.passkeys > 0
        ? <Button kind="main" icon="key" disabled={state === 'busy'} onClick={() => void usePasskey()}>用通行密钥登录</Button>
        : state === 'busy' ? <p>正在登录</p> : <p>打开服务器给出的登录链接</p>}
      {state === 'link' && <p role="alert">链接已失效，运行 <code>bun run link</code> 换一条</p>}
      {state === 'passkey' && <p role="alert">没有认出，再试一次，或运行 <code>bun run link</code></p>}
    </main>
  );
}
