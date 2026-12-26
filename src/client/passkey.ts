import { hasPasskeys, makePasskey, signInWithPasskey } from '@bunizao/sign-in/browser';

import { api } from './api.ts';

export { hasPasskeys };

/** `had` where this device holds one already, null when the browser's own sheet was closed: a change of mind, and no failure. */
export const addPasskey = () => makePasskey({ ask: api.passkeyOptions, send: api.addPasskey });

/** Null when the sheet was closed. */
export const loginWithPasskey = () => signInWithPasskey({ ask: api.loginOptions, send: api.login });
