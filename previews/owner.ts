// The owner comes in with the sign-in of their own site, after IndieAuth
// (https://indieauth.spec.indieweb.org): off to it with a question, and back with a code that is
// traded for who came. That site knows nobody but the owner. Those they invite are only known here.

import { createHash } from 'node:crypto';

import { newToken, sameText } from '@bunizao/sign-in';

const MINUTES = 10;

/** What this browser went off with. It is kept there, so an answer meant for another one is worth nothing here. */
interface Gone { state: string; verifier: string; to: string; until: number }

export function askOwner({ door, owner }: { door: string; owner: string }, to: string, now: number): { address: string; gone: string } {
  const gone: Gone = { state: newToken(), verifier: newToken(), to, until: now + MINUTES * 60_000 };
  const address = new URL(owner);
  for (const [name, value] of Object.entries({
    response_type: 'code', client_id: `${door}/`, redirect_uri: `${door}/owner/back`, state: gone.state, scope: 'profile',
    code_challenge: createHash('sha256').update(gone.verifier).digest('base64url'), code_challenge_method: 'S256',
  })) address.searchParams.set(name, value);
  return { address: address.href, gone: Buffer.from(JSON.stringify(gone)).toString('base64url') };
}

/** Who came back and where they were going, or null when it is not the owner. */
export async function ownerBack({ door, owner }: { door: string; owner: string }, kept: string | null, said: URLSearchParams, now: number): Promise<{ name: string; to: string } | null> {
  let gone: Gone;
  try { gone = JSON.parse(Buffer.from(kept ?? '', 'base64url').toString()) as Gone; } catch { return null; }
  const code = said.get('code');
  if (!code || !(gone.until > now) || !sameText(said.get('state') ?? '', gone.state)) return null;
  const answer = await fetch(owner, {
    method: 'POST', headers: { Accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(10_000),
    body: new URLSearchParams({ grant_type: 'authorization_code', code, client_id: `${door}/`, redirect_uri: `${door}/owner/back`, code_verifier: gone.verifier }),
  });
  if (!answer.ok) throw new Error(`${owner}: ${answer.status} ${(await answer.text()).slice(0, 200)}`);
  const { me, profile } = await answer.json() as { me?: string; profile?: { name?: string } };
  if (!me || URL.parse(me)?.origin !== new URL(owner).origin) throw new Error(`${owner} speaks of ${me}`);
  return { name: profile?.name?.trim() || new URL(me).host, to: gone.to };
}
