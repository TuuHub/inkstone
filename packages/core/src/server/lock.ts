// Keys that somebody enters in the app lie in the database locked. What opens
// them lies outside it, so the database alone, wherever a copy of it ends up,
// gives none away. Whoever has the whole server has both: it has to use them.

import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const KIND = 'aes-256-gcm';
const NONCE = 12;
const TAG = 16;
export const LOCK_BYTES = 32;

export interface Lock {
  seal(said: string): string;
  /** Null for what was locked with another. */
  open(sealed: string): string | null;
}

/** `opener`: 32 bytes. `make` is false when there is nothing to lock yet, and none has to be made for it. */
export const lockWith = (opener: (make: boolean) => Uint8Array | null): Lock => ({
  seal(said) {
    const nonce = randomBytes(NONCE);
    const cipher = createCipheriv(KIND, opener(true)!, nonce, { authTagLength: TAG });
    const locked = Buffer.concat([cipher.update(said, 'utf8'), cipher.final()]);
    return Buffer.concat([nonce, cipher.getAuthTag(), locked]).toString('base64url');
  },
  open(sealed) {
    try {
      const all = Buffer.from(sealed, 'base64url');
      const decipher = createDecipheriv(KIND, opener(false)!, all.subarray(0, NONCE), { authTagLength: TAG });
      decipher.setAuthTag(all.subarray(NONCE, NONCE + TAG));
      return Buffer.concat([decipher.update(all.subarray(NONCE + TAG)), decipher.final()]).toString('utf8');
    } catch { return null; }
  },
});
