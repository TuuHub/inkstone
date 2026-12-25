// A passkey in software, so that the tests can register and sign in: it answers
// as a browser and its authenticator would, with a P-256 key, no attestation,
// and the little CBOR that takes. What a test wants wrong, it says.

import { createHash, generateKeyPairSync, randomBytes, sign, type KeyObject } from 'node:crypto';

/** What may be other than it should. */
export interface Lie { origin?: string; rpId?: string; type?: string; counter?: number; tamper?: boolean }

const b64 = (bytes: Buffer | string) => Buffer.from(bytes).toString('base64url');
const sha = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest();

/** The head of one CBOR item: its kind, and a number that fits it. */
const head = (kind: number, n: number) => Buffer.from(n < 24 ? [kind << 5 | n] : n < 256 ? [kind << 5 | 24, n] : [kind << 5 | 25, n >> 8, n & 255]);
type Cbor = number | string | Buffer | Map<number | string, Cbor>;
const cbor = (value: Cbor): Buffer => {
  if (typeof value === 'number') return value < 0 ? head(1, -1 - value) : head(0, value);
  if (typeof value === 'string') return Buffer.concat([head(3, Buffer.byteLength(value)), Buffer.from(value)]);
  if (Buffer.isBuffer(value)) return Buffer.concat([head(2, value.length), value]);
  return Buffer.concat([head(5, value.size), ...[...value].flatMap(([key, one]) => [cbor(key), cbor(one)])]);
};

export class Authenticator {
  readonly id = b64(randomBytes(16));
  /** How often it has signed, which only goes up in one that was not copied. */
  counter = 0;
  private key: { publicKey: KeyObject; privateKey: KeyObject } = generateKeyPairSync('ec', { namedCurve: 'P-256' });

  constructor(private origin: string) {}

  private client(challenge: string, type: string, lie: Lie): Buffer {
    return Buffer.from(JSON.stringify({ type: lie.type ?? type, challenge, origin: lie.origin ?? this.origin, crossOrigin: false }));
  }

  /** The start of what is signed: for which site, that somebody was there, and the count. */
  private data(flags: number, count: number, lie: Lie): Buffer {
    const counter = Buffer.alloc(4);
    counter.writeUInt32BE(count);
    return Buffer.concat([sha(lie.rpId ?? new URL(this.origin).hostname), Buffer.from([flags]), counter]);
  }

  register({ challenge }: { challenge: string }, lie: Lie = {}) {
    const { x, y } = this.key.publicKey.export({ format: 'jwk' }) as { x: string; y: string };
    const id = Buffer.from(this.id, 'base64url');
    const cose = cbor(new Map<number, Cbor>([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(x, 'base64url')], [-3, Buffer.from(y, 'base64url')]]));
    const authData = Buffer.concat([this.data(0x45, lie.counter ?? this.counter, lie), Buffer.alloc(16), Buffer.from([0, id.length]), id, cose]);
    return {
      id: this.id, rawId: this.id, type: 'public-key', clientExtensionResults: {},
      response: { clientDataJSON: b64(this.client(challenge, 'webauthn.create', lie)), attestationObject: b64(cbor(new Map<string, Cbor>([['fmt', 'none'], ['attStmt', new Map()], ['authData', authData]]))), transports: ['internal'] },
    };
  }

  login({ challenge }: { challenge: string }, lie: Lie = {}) {
    this.counter = lie.counter ?? this.counter + 1;
    const [client, data] = [this.client(challenge, 'webauthn.get', lie), this.data(0x05, this.counter, lie)];
    const signature = sign('sha256', Buffer.concat([data, sha(client)]), this.key.privateKey);
    if (lie.tamper) signature[signature.length - 1]! ^= 1;
    return {
      id: this.id, rawId: this.id, type: 'public-key', clientExtensionResults: {},
      response: { clientDataJSON: b64(client), authenticatorData: b64(data), signature: b64(signature) },
    };
  }
}
