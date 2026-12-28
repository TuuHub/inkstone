// Notes the door writes to itself. Whoever has one can read it, and only the door can write it.

import { createHmac } from 'node:crypto';

import { sameText } from '@bunizao/sign-in';

/** `enter` goes through the address bar once, and `pass` is what the browser keeps afterwards. */
export type Kind = 'enter' | 'pass';
export interface Pass { /** The number of the pull request. It is good for no other. */ pr: number; /** The session it came from, by its hash: when that ends, so does this. */ session: string; /** In milliseconds. */ until: number }

const signed = (secret: string, said: string) => createHmac('sha256', secret).update(said).digest('base64url');

export const writePass = (secret: string, kind: Kind, { pr, session, until }: Pass): string => {
  const said = `${kind}.${pr}.${session}.${until}`;
  // In the letters a cookie of `sessionCookie` may have.
  return Buffer.from(`${said}.${signed(secret, said)}`).toString('base64url');
};

export function readPass(secret: string, kind: Kind, pass: string | null, pr: number, now = Date.now()): Pass | null {
  const all = Buffer.from(pass ?? '', 'base64url').toString();
  const cut = all.lastIndexOf('.');
  if (cut < 0 || !sameText(all.slice(cut + 1), signed(secret, all.slice(0, cut)))) return null;
  const [was, number, session, until] = all.slice(0, cut).split('.');
  return was === kind && Number(number) === pr && Number(until) > now ? { pr, session: session!, until: Number(until) } : null;
}
