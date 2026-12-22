import { startRegistration } from '@simplewebauthn/browser';

import { api } from './api.ts';

export const hasPasskeys = () => typeof window.PublicKeyCredential === 'function';

/** False when the browser's own sheet was closed, which is a change of mind and no failure. */
export async function addPasskey(): Promise<boolean> {
  try {
    await api.addPasskey(await startRegistration({ optionsJSON: await api.passkeyOptions() }));
    return true;
  } catch (error) {
    if (error instanceof Error && error.name === 'NotAllowedError') return false;
    throw error;
  }
}
