// A passkey in software, so that the tests can register and sign in: it answers
// as a browser and its authenticator would, with a P-256 key and no attestation.
// What a test wants wrong, it says.

import { createHash, generateKeyPairSync, randomBytes, sign, type KeyObject } from 'node:crypto';

import { isoCBOR } from '@simplewebauthn/server/helpers';

/** What may be other than it should. */
export interface Lie { origin?: string; rpId?: string; type?: string; counter?: number; tamper?: boolean }

const b64 = (bytes: Buffer | string) => Buffer.from(bytes).toString('base64url');
const sha = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest();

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
    const cose = isoCBOR.encode(new Map<number, number | Uint8Array>([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(x, 'base64url')], [-3, Buffer.from(y, 'base64url')]]));
    const authData = Buffer.concat([this.data(0x45, lie.counter ?? this.counter, lie), Buffer.alloc(16), Buffer.from([0, id.length]), id, cose]);
    return {
      id: this.id, rawId: this.id, type: 'public-key', clientExtensionResults: {},
      response: { clientDataJSON: b64(this.client(challenge, 'webauthn.create', lie)), attestationObject: b64(Buffer.from(isoCBOR.encode(new Map<string, string | Uint8Array | Map<string, string>>([['fmt', 'none'], ['attStmt', new Map()], ['authData', authData]])))), transports: ['internal'] },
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
