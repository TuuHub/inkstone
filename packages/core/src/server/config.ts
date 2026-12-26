// How this Inkstone meets the site it writes for: read once, from `config.json`
// and the environment. What the owner likes is a record like the others,
// changed under settings.

import { grammarFor, type CodeRule, type DirectiveGrammar } from '../shared/text/grammar.ts';
import type { Photo } from '../shared/outside.ts';
import type { SongSource } from '../../../text/src/songs.ts';
import type { Reach } from '../../../speech/src/makers.ts';
import { leadsOut } from './face.ts';
import { bucketFrom, type Bucket } from './s3.ts';

export interface ConfigFile {
  /** Marks of the site's own that a text may hold. */
  directives?: DirectiveGrammar;
  /** Code languages that the site draws as something of its own. */
  code?: Record<string, CodeRule>;
  /** Shows a piece of a text the way the site will. */
  preview?: string;
  /** The site's page for a post that is not out yet: `https://example.com/draft/{key}/{lang}`. */
  draft?: string;
  songSources?: { key: string; label: string; address: string; lookup: string }[];
  site?: {
    /** Where a post ends up: `https://example.com/blog/{slug}`. */
    post: string;
    /** The same for a translation: `https://example.com/{lang}/blog/{slug}`. */
    translation?: string;
  };
}

export interface Config {
  directives: DirectiveGrammar;
  grammar: DirectiveGrammar;
  code: Record<string, CodeRule>;
  preview: string | null;
  draft: string | null;
  songSources: (SongSource & { lookup: string })[];
  site: { post: string; translation: string } | null;
  /** Where the picture search asks, and as whom. The key may also be entered in the app. `ask` answers in place of the network. */
  unsplash: { key: string; address: string; ask?: (address: string) => Promise<Response> };
  /** Who answers questions about how to write something. */
  ask: { address: string; key: string; model: string } | null;
  /** Whether the address of a model that somebody typed in may be asked. */
  mayAsk: (address: string) => Promise<boolean>;
  /** Called when something goes out or comes back in. A deploy hook will do. */
  hook: string | null;
  /** Signs calls to the hook, and lets the site read what is published. */
  siteToken: string | null;
  /** Where files go, unless another is chosen in the app. */
  bucket: Bucket | null;
  /** Whether it may be asked if there is a newer version. */
  updates: boolean;
  /** Who brings a newer version here when the owner says so: an address that is called, or a file that is made for somebody outside to find. */
  updater: { address: string; token: string | null } | { file: string } | null;
  /** Who reads texts out, and what in this network may be asked to. */
  speech: Reach & Required<Pick<Reach, 'mayAsk'>>;
  /** Lets its owner in on the first day, and gives out links to sign in with, where there is no command line to ask. */
  linkKey: string | null;
  /** Where browsers reach this server. */
  origin: string;
  port: number;
  /** Where everybody who comes by has a library of their own: for how many hours it waits for them, the post they are shown first, and which site they can take in. */
  demo?: { hours: number; first?: string; site: string };
  /** What lies ready in place of services that are not asked here. */
  ready?: Ready;
}

export interface Ready {
  /** A reading of these words by this voice. Any other is not to be had. */
  read(said: string, voice: string): { mp3: Uint8Array; seconds: number } | null;
  /** The only pictures a search finds, with the words that find them. */
  photos: (Photo & { words: string })[];
}

export function unsplashKey(env: Record<string, string | undefined>): string {
  const key = env.UNSPLASH_ACCESS_KEY?.trim();
  const encoded = env.UNSPLASH_ACCESS_KEY_BASE64?.trim();
  if (key || !encoded) return key ?? '';
  try {
    const decoded = atob(encoded).trim();
    return /^[A-Za-z0-9_-]+$/u.test(decoded) ? decoded : '';
  } catch {
    return '';
  }
}

export function configFrom(file: ConfigFile, env: Record<string, string | undefined>): Config {
  const songSources = (file.songSources ?? []).map((source) => ({ ...source, address: new RegExp(source.address, 'iu') }));
  const port = Number(env.PORT ?? 4680);
  return {
    directives: file.directives ?? {},
    grammar: grammarFor(file.directives, songSources),
    code: file.code ?? {},
    preview: file.preview ?? null,
    draft: file.draft ?? null,
    songSources,
    site: file.site ? { post: file.site.post, translation: file.site.translation ?? file.site.post } : null,
    unsplash: { key: unsplashKey(env), address: bare(env.UNSPLASH_ADDRESS) || 'https://api.unsplash.com' },
    ask: env.ASK_URL && env.ASK_MODEL ? { address: env.ASK_URL, key: env.ASK_KEY ?? '', model: env.ASK_MODEL } : null,
    mayAsk: outOr((env.ASK_INSIDE ?? '').split(',').map(bare).filter(Boolean)),
    hook: env.SITE_HOOK || null,
    siteToken: env.SITE_TOKEN || null,
    bucket: env.S3_ENDPOINT ? fromEnvironment(env) : null,
    updates: !/^(?:off|no|false|0)$/iu.test(env.UPDATES?.trim() ?? ''),
    updater: updaterFrom(env.UPDATE_HOOK?.trim(), env.UPDATE_TOKEN?.trim()),
    speech: {
      gemini: bare(env.SPEECH_GEMINI_URL) || undefined, openai: bare(env.SPEECH_OPENAI_URL) || undefined,
      mayAsk: outOr((env.SPEECH_INSIDE ?? '').split(',').map(bare).filter(Boolean)),
    },
    linkKey: keyFrom(env.LINK_KEY),
    origin: originFrom(env.ORIGIN, port),
    port,
  };
}

/** Something in the environment that whoever set it has to put right. */
export class WrongSetting extends Error {}

/** Links, sign-ins and passkeys all hang on it, so with a wrong one it is better not to start. */
function originFrom(said: string | undefined, port: number): string {
  const address = said?.trim();
  if (!address) return `http://localhost:${port}`;
  const wrong = (what: string) => new WrongSetting(`ORIGIN ${what}, such as https://write.example.com. It is ${address}`);
  if (!/^https?:\/\//iu.test(address) || !URL.canParse(address)) throw wrong('has to be the whole address that is opened in the browser');
  const { origin, pathname, search, hash, username } = new URL(address);
  if (/[^/]/u.test(pathname) || search || hash || username) throw wrong('has to be a host of its own, without a path');
  return origin;
}

/** Anybody can try it, and it lets in as the owner. */
export const LEAST_KEY = 12;
function keyFrom(said: string | undefined): string | null {
  const key = said?.trim();
  if (key && key.length < LEAST_KEY) throw new WrongSetting(`LINK_KEY has to be ${LEAST_KEY} characters or more`);
  return key || null;
}

function updaterFrom(said: string | undefined, token: string | undefined): Config['updater'] {
  if (!said) return null;
  if (said.startsWith('/')) return { file: said };
  if (!/^https?:\/\//iu.test(said) || !URL.canParse(said)) throw new WrongSetting('UPDATE_HOOK has to be an address that begins with https://, or a file such as /data/update');
  return { address: said, token: token || null };
}

const bare = (address = '') => address.trim().replace(/\/+$/u, '');
/** Out in the world, or named by whoever runs this server. */
const outOr = (inside: string[]) => async (address: string): Promise<boolean> =>
  inside.some((known) => address === known || address.startsWith(`${known}/`)) || (/^https:/u.test(address) && await leadsOut(address));

function fromEnvironment(env: Record<string, string | undefined>): Bucket {
  const bucket = bucketFrom({ endpoint: env.S3_ENDPOINT, bucket: env.S3_BUCKET, region: env.S3_REGION, prefix: env.S3_PREFIX, key: env.S3_ACCESS_KEY_ID, secret: env.S3_SECRET_ACCESS_KEY, public: env.S3_PUBLIC_URL });
  // Better not to start than to put files where nobody looks for them.
  if (typeof bucket === 'string') throw new WrongSetting(`The bucket in the environment lacks something, or has it wrong: ${bucket}`);
  return bucket;
}
