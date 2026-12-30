// How this Inkstone meets the site it writes for: read once, from `config.json`
// and the environment. What the owner likes is a record like the others,
// changed under settings.

import { z } from 'zod';

import { grammarFor, type CodeRule, type DirectiveGrammar } from '../shared/text/grammar.ts';
import type { Photo } from '../shared/outside.ts';
import { REPORTS } from '../shared/version.ts';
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
  /** Where only the newest of 1, or of 1.2, can be had: that one, so that no other is spoken of. */
  line?: string;
  /** Who brings a newer version here when the owner says so: an address that is called, or a file that is made for somebody outside to find. */
  updater: { address: string; token: string | null } | { file: string } | null;
  /** The address that a problem somebody reports goes to. Null: they are led to GitHub. */
  reports: string | null;
  /** Whether it came as the image for Docker. */
  image: boolean;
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

/** Off, or an address of somebody's own. */
function reportsFrom(said?: string): Config['reports'] {
  if (!said) return REPORTS;
  if (/^(?:off|no|false|0)$/iu.test(said)) return null;
  if (URL.parse(said)?.protocol !== 'https:') throw new WrongSetting('REPORTS is "off", or an address that begins with https://');
  return said;
}

export function configFrom(said: ConfigFile, given: Record<string, string | undefined>): Config {
  const [file, env] = [checked(said), texts(given)];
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
    line: /^v?(\d+(?:\.\d+)?)$/u.exec(env.INKSTONE_VERSION?.trim() ?? '')?.[1],
    reports: reportsFrom(env.REPORTS?.trim()),
    image: Boolean(env.INKSTONE_IMAGE),
    updater: updaterFrom(env.UPDATE_HOOK?.trim(), env.UPDATE_TOKEN?.trim(), env.INKSTONE_VERSION?.trim()),
    speech: {
      gemini: bare(env.SPEECH_GEMINI_URL) || undefined, openai: bare(env.SPEECH_OPENAI_URL) || undefined,
      mayAsk: outOr((env.SPEECH_INSIDE ?? '').split(',').map(bare).filter(Boolean)),
    },
    linkKey: keyFrom(env.LINK_KEY),
    origin: originFrom(env.ORIGIN, port),
    port,
  };
}

/** Something in the environment or the config that whoever set it has to put right. */
export class WrongSetting extends Error {}

/** What is read of the environment. */
const READ = [
  'ASK_INSIDE', 'ASK_KEY', 'ASK_MODEL', 'ASK_URL', 'INKSTONE_IMAGE', 'INKSTONE_VERSION', 'LINK_KEY', 'ORIGIN', 'PORT', 'REPORTS', 'SITE_HOOK', 'SITE_TOKEN', 'SPEECH_GEMINI_URL', 'SPEECH_INSIDE', 'SPEECH_OPENAI_URL',
  'S3_ACCESS_KEY_ID', 'S3_BUCKET', 'S3_ENDPOINT', 'S3_PREFIX', 'S3_PUBLIC_URL', 'S3_REGION', 'S3_SECRET_ACCESS_KEY', 'UNSPLASH_ACCESS_KEY', 'UNSPLASH_ACCESS_KEY_BASE64', 'UNSPLASH_ADDRESS', 'UPDATES', 'UPDATE_HOOK', 'UPDATE_TOKEN',
];

/** At Cloudflare a variable may hold JSON, and then it comes as what that says, not as text. */
function texts(env: Record<string, unknown>): Record<string, string | undefined> {
  const found = Object.fromEntries(Object.entries(env).filter(([, value]) => value !== null));
  for (const name of READ) {
    const value = found[name];
    if (value !== undefined && typeof value !== 'string' && !(name === 'PORT' && typeof value === 'number')) throw new WrongSetting(`${name} has to be text`);
  }
  return found as Record<string, string | undefined>;
}

const text = z.string('text');
const list = <One extends z.ZodType>(one: One) => z.array(one, 'a list');
const map = <One extends z.ZodType>(one: One) => z.record(z.string(), one, 'an object, written { … }');
const pattern = (flags: string) => text.superRefine((said, wrong) => {
  try { new RegExp(said, flags); } catch { wrong.addIssue({ code: 'custom', message: `a regular expression, and ${said} is none` }); }
});
/** What is not known here is left as it is. `null` is as good as left out, but for what has to be there. */
const fields = <Shape extends z.ZodRawShape>(may: Shape, needed: z.ZodRawShape = {}) => z.looseObject({
  ...Object.fromEntries(Object.entries(may).map(([name, one]) => [name, (one as z.ZodType).nullish()])), ...needed,
}, 'an object, written { … }');

/** Each says what has to stand there. */
const FILE = fields({
  directives: map(fields({
    kind: z.unknown(), attributes: map(fields({ pattern: pattern('u'), enum: list(z.unknown()) })), exactlyOneOf: list(list(z.unknown())),
    from: text, stands: list(text), moves: map(text), label: text, words: list(text), about: text,
    // One that only says where it goes never stands in a text, and was called other things too.
  }).refine(({ kind, moves }) => (kind ?? null) === null || moves || kind === 'block' || kind === 'inline', { path: ['kind'], error: 'block or inline' })),
  code: map(fields({ label: text, words: list(text), about: text, start: text })),
  preview: text,
  draft: text,
  songSources: list(fields({}, { key: text, label: text, address: pattern('iu'), lookup: text })),
  site: fields({ translation: text }, { post: text }),
});

/** Whatever does not have the shape of `ConfigFile` would only fail later, wherever it is first used. */
function checked(file: unknown): ConfigFile {
  const { data, error } = FILE.safeParse(file);
  if (!error) return Object.fromEntries(Object.entries(data).filter(([, value]) => value !== null)) as ConfigFile;
  const [{ path, message }] = error.issues as [z.core.$ZodIssue];
  throw new WrongSetting(`The config has it wrong: ${path.length ? z.core.toDotPath(path) : 'all of it'} has to be ${message}`);
}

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

function updaterFrom(said: string | undefined, token: string | undefined, version = ''): Config['updater'] {
  if (!said) return null;
  if (said.startsWith('/')) return { file: said };
  if (!/^https?:\/\//iu.test(said) || !URL.canParse(said)) throw new WrongSetting('UPDATE_HOOK has to be an address that begins with https://, or a file such as /data/update');
  // Where one version is asked for by its whole number, an address that is called brings that one again.
  return /^v?\d+\.\d+\.\d/u.test(version) ? null : { address: said, token: token || null };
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
