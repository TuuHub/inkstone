// Words to a browser that is shut, by way of whoever made it. They are sealed
// for that one browser (RFC 8291), so nobody on the way can read them, and
// signed with a key of this server (RFC 8292), so that nobody else can send any.

import type { Database } from './db.ts';
import type { Send } from './hooks.ts';

type Bytes = Uint8Array<ArrayBuffer>;
/** As a browser gives it: where to, and what to seal it with. */
export interface Subscription { endpoint: string; p256dh: string; auth: string }

/** How long it is kept for a browser that is off. After that it is no news. */
const TTL = 24 * 60 * 60;
const TOKEN_LASTS = 12 * 60 * 60;
/** One record holds all of it. A push service has to take that much, and no more. */
const RECORD = 4096;
const MOST = RECORD - 86 - 17;

const text = new TextEncoder();
const joined = (...parts: Uint8Array[]): Bytes => { const all = Buffer.concat(parts); return new Uint8Array(all.buffer, all.byteOffset, all.length) as Bytes; };
export const from64 = (letters: string): Bytes => joined(Buffer.from(letters, 'base64url'));
export const to64 = (bytes: ArrayBuffer | Uint8Array): string => Buffer.from(bytes as Uint8Array).toString('base64url');

const CURVE = { name: 'ECDH', namedCurve: 'P-256' };
const SIGNS = { name: 'ECDSA', namedCurve: 'P-256' };

async function drawn(salt: Bytes, secret: Bytes, info: Bytes, length: number): Promise<Bytes> {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8));
}

/** Whether something could be sealed for it at all. */
export const isSubscription = async ({ endpoint, p256dh, auth }: Subscription): Promise<boolean> =>
  endpoint.length <= 2000 && URL.parse(endpoint)?.protocol === 'https:' && from64(auth).length === 16
  && crypto.subtle.importKey('raw', from64(p256dh), CURVE, false, []).then(() => true, () => false);

/** `own` and `salt` are new each time. Only a test has any of its own. */
export async function seal(words: string, { p256dh, auth }: Pick<Subscription, 'p256dh' | 'auth'>, own?: CryptoKeyPair, salt: Bytes = crypto.getRandomValues(new Uint8Array(16))): Promise<Bytes> {
  const plain = text.encode(words);
  if (plain.length > MOST) throw new Error('Too long to push');
  const pair = own ?? await crypto.subtle.generateKey(CURVE, true, ['deriveBits']) as CryptoKeyPair;
  const theirs = from64(p256dh);
  const ours = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey) as ArrayBuffer);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', theirs, CURVE, false, []) }, pair.privateKey, 256));
  const secret = await drawn(from64(auth), shared, joined(text.encode('WebPush: info\0'), theirs, ours), 32);
  const [key, nonce] = await Promise.all([drawn(salt, secret, joined(text.encode('Content-Encoding: aes128gcm\0')), 16), drawn(salt, secret, joined(text.encode('Content-Encoding: nonce\0')), 12)]);
  // The 2 says that this is the last record.
  const sealed = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt']), joined(plain, new Uint8Array([2])));
  const head = new Uint8Array(5);
  new DataView(head.buffer).setUint32(0, RECORD);
  head[4] = ours.length;
  return joined(salt, head, ours, new Uint8Array(sealed));
}

/** What went wrong, null when it is on its way, or 'gone' when that browser wants no more of it. */
export type Pushed = string | null | 'gone';

export class Push {
  private keys?: Promise<{ sign: CryptoKey; open: string }>;

  /** `origin`: who a push service could turn to. It wants a real address. */
  constructor(private db: Database, private origin: string, private send: Send) {}

  /** Made the first time it is asked for. A browser knows this server by it, so it stays the same. */
  private ours(): Promise<{ sign: CryptoKey; open: string }> {
    return this.keys ??= (async () => {
      const read = () => this.db.query<{ key: string }, []>('SELECT key FROM push_key').get()?.key;
      if (!read()) {
        const { privateKey } = await crypto.subtle.generateKey(SIGNS, true, ['sign', 'verify']) as CryptoKeyPair;
        const made = JSON.stringify(await crypto.subtle.exportKey('jwk', privateKey));
        if (!read()) this.db.query('INSERT INTO push_key (key) VALUES (?)').run(made);
      }
      const { kty, crv, x, y, d } = JSON.parse(read()!) as JsonWebKey;
      return {
        sign: await crypto.subtle.importKey('jwk', { kty, crv, x, y, d }, SIGNS, false, ['sign']),
        open: to64(joined(new Uint8Array([4]), from64(x!), from64(y!))),
      };
    })().catch((error: unknown) => { delete this.keys; throw error; });
  }

  /** What a browser has to be given to subscribe. */
  key = async (): Promise<string> => (await this.ours()).open;

  /** Says to a push service that it is this server, for half a day. */
  async pass(endpoint: string): Promise<string> {
    const { sign, open } = await this.ours();
    const part = (value: object) => to64(text.encode(JSON.stringify(value)));
    const said = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + TOKEN_LASTS, sub: this.origin.startsWith('https:') ? this.origin : 'https://github.com/TuuHub/inkstone' })}`;
    const signed = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, sign, text.encode(said));
    return `vapid t=${said}.${to64(signed)}, k=${open}`;
  }

  /** `topic`: takes the place of one by the same name that is not there yet. */
  async to(subscription: Subscription, words: string, topic: string): Promise<Pushed> {
    try {
      const { status } = await this.send(subscription.endpoint, {
        TTL: String(TTL), Urgency: 'high', Topic: topic, 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', Authorization: await this.pass(subscription.endpoint),
      }, await seal(words, subscription));
      if (status === 404 || status === 410) return 'gone';
      return status >= 200 && status < 300 ? null : `It answered ${status}`;
    } catch {
      return 'It did not answer';
    }
  }
}
