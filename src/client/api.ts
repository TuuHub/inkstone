import type { Issue } from '#core/shared/checks.ts';
import type { Ability, Lent, Permission } from '#core/shared/may.ts';
import type { ModelMaker, ModelSettings, ModelTrouble } from '#core/shared/models.ts';
import type { CreditModel, PhotoKey, PhotosAnswer, PieceAnswer, Song, SongAnswer } from '#core/shared/outside.ts';
import type { Block, Part, Shared, ShareHow } from '#core/shared/model.ts';
import type { Past } from '#core/shared/past.ts';
import type { Prefs } from '#core/shared/prefs.ts';
import type { Asks, GuestDoor, GuestNote } from '#core/shared/protocol.ts';
import type { Look, Says } from '#core/shared/says.ts';
import type { Reading as Spoken, SpeechSettings } from '#core/shared/speech.ts';
import type { Maker } from '#speech/voices.ts';
import type { Player } from '#import/embeds.ts';
import type { LinkFace } from '#text/cards.ts';
import type { CodeRule, DirectiveGrammar } from '#core/shared/text/grammar.ts';
import type { WidgetWish } from '#core/shared/text/widget-guide.ts';
import type { Sum, Use } from '#core/shared/usage.ts';
import type { Report } from '#core/shared/report.ts';
import type { Version } from '#core/shared/version.ts';
import type { Room } from './Reach.tsx';
import { warn } from './log.ts';
import type { Made } from './widgets.ts';

export interface Person { id: string; name: string; email: string; /** Whether there is one. */ password: boolean; /** What they look like: shared/face/address.ts. */ avatar: string; /** They were invited, and have not said who they are. */ isNew: boolean }
/** Somebody who was let in, as the owner sees them. */
export interface Member { id: string; /** What the owner called them until they have come in, if anything. */ name: string; /** Empty for somebody who was invited by name. */ email: string; may: Permission; without: Ability[]; spaces: string[] | null; /** Spaces and posts that were shared with them one by one. */ places: Record<string, Lent>; /** Whether they may ask agents that see more than they do. */ agents: boolean; createdAt: string; seenAt: string | null; /** Until when their link is good, while it was not used. */ waits: number | null }
export interface Me {
  /** Whether anybody is signed in. */
  in: boolean;
  /** Whether that is whoever this belongs to. */
  owner: boolean;
  passkeys: number;
  passwords: boolean;
  /** Nobody has an account yet, and whoever knows the key chosen when it was set up makes the first. */
  key?: boolean;
  /** It runs at Cloudflare. For whoever cannot get in: there is another way to ask for a link there. */
  edge?: boolean;
  /** The site was given a name already. */
  named: boolean;
  /** Who is signed in. Null when they have not said yet, absent when nobody is. */
  person?: Person | null;
  /** How many passkeys they have. */
  ways?: number;
  may?: Permission;
  without?: Ability[];
  spaces?: string[] | null;
  places?: Record<string, Lent>;
  /** What somebody was invited to, where that is one thing. */
  invited?: { kind: 'post' | 'space'; name: string } | null;
  /** What everybody who writes here goes by, by id. */
  people?: Record<string, string>;
  faces?: Record<string, string>;
  name: string;
  logo: string;
  logoInk: boolean;
  /** Every visitor has a library of their own here, and it goes when they have been away for so many hours. `first` is the post they begin in. */
  demo?: { hours: number; first?: string; /** The only one it reaches, to try with. */ site: string };
}

export interface Library extends Me {
  directives: DirectiveGrammar;
  code: Record<string, CodeRule>;
  /** Whether a problem can be reported from here. */
  reports: boolean;
  /** How its server runs. Only the owner is told. */
  runsOn?: string;
  /** Whether the site shows pieces of a text on request. */
  previews: boolean;
  /** Whether a question about how to write something can be put to a model. */
  asks: boolean;
  songSources: { key: string; label: string; address: string }[];
  site: { post: string; translation: string };
  /** The first site's page for drafts, where one was named outside. */
  draft: string | null;
  origin: string;
}

export type { Ability, Permission };
export interface Agent { id: string; name: string; may: Permission; /** Taken out of that. */ without: Ability[]; /** Of what is taken out: what it may ask for. Null: to publish, where it writes. */ asks: Ability[] | null; /** null: all of them. */ spaces: string[] | null; createdAt: string; seenAt: string | null }
export interface Device { id: string; device: string; createdAt: string | null; seenAt: string | null; here: boolean }
export interface Passkey { id: string; device: string; createdAt: string }
/** An app at the door: what it calls itself, and where it goes back to. */
export interface Asking { name: string; host: string; local: boolean; may: Permission | null; spaces: string[] | null; rooms: Room[] }
export type Problem = { problem: 'app' | 'address' | 'request' | 'name' };
export interface VersionInfo { id: number; title: string; before: string; at: string; wrote: string | null; name: string | null; still: boolean }

/** How a site is told of a post, and whether it can read them. */
export interface SiteLinks { space: string; hook: string | null; key: boolean; own: { hook: boolean; key: boolean }; outlet: Outlet | null; /** Where its Ghost is. */ ghost: string | null; notices: Listener[] }
/** Whoever is told when a post is out. */
export interface Listener { id: string; name: string; address: string; chat: boolean; at: string | null; trouble: string | null }
/** Where somebody hears of what waits for them. `aside`: what tells it from another one. `here`: this browser. */
export interface Way { id: string; kind: 'push' | 'bark' | 'hook'; name: string; aside: string; here: boolean; trouble: string | null }
export type NewWay = { zone: string; tongue: string } & ({ kind: 'push'; endpoint: string; p256dh: string; auth: string } | { kind: 'bark' | 'hook'; address: string });
/** One that is somewhere already: what it calls itself, what it is built with, and the feed of its posts. */
/** What is wrong with the file a site describes itself in: which part of it, or none for all. */
export interface SaysWrong { name: string; why: string }
export interface SiteFace { address: string; name: string; icon: string; generator: string; feed: string | null; next: string | null; heard: { says: Says; name: string } | { wrong: SaysWrong } | null }
/** The repository of a site that is built from files, and how a page in it is written. */
export interface Outlet { address: string; branch: string; generator: Generator; place: string; front: string }
export type Generator = 'hugo' | 'hexo' | 'other';
export type OutletForm = Omit<Outlet, 'generator'> & { key: string; generator: Generator | '' }

/** Where files lie. Null for a bucket: with Inkstone itself. */
export interface Storage {
  here: 'disk' | 'r2';
  bucket: { address: string; region: string; prefix: string; key: string; public: string; fixed: boolean } | null;
  buckets: { id: string; address: string; prefix: string; used: boolean }[];
  files: number;
  bytes: number;
  /** How many there may be, where more would cost something. */
  most?: number;
  kinds: Record<'image' | 'video' | 'audio' | 'other', number>;
  elsewhere: number;
  moving: { done: number; of: number } | null;
  failed: number;
  /** Pictures that are being made smaller. */
  leaning: { done: number; of: number; saved: number } | null;
  saved: number;
}
/** Copies of the database, and how often another one is made. */
export interface Backups {
  every: 'day' | 'week' | 'off';
  keep: number | null;
  copies: { name: string; bytes: number; at: string }[];
  /** Another one once the library has gone back. */
  since: number;
  /** Whether it can go back to one from here. */
  restores: boolean;
  /** Null where there are no programs for it. */
  drive: Drive | null;
}
/** Copies in a drive elsewhere: server/drive.ts. */
export type DriveKind = 'dropbox' | 'onedrive' | 'google' | 'webdav' | 's3';
export type DriveTrouble = 'full' | 'denied' | 'unreachable' | 'key' | 'found' | 'none' | 'damaged' | 'busy' | 'code' | 'media' | 'other';
export interface Drive {
  kinds: DriveKind[];
  drive: { kind: DriveKind; folder: string; at: string } | null;
  busy: { what: 'copy' | 'restore'; part: number | null } | null;
  last: string | null;
  trouble: DriveTrouble | null;
  copies: { id: string; at: string }[];
  keySafe: boolean;
}
export type DriveField = 'came' | 'client' | 'clientSecret' | 'address' | 'user' | 'password' | 'endpoint' | 'bucket' | 'region' | 'access' | 'secret' | 'folder' | 'key';
export type DriveForm = { kind: DriveKind } & Partial<Record<DriveField, string>>;
export type BucketForm = Record<'endpoint' | 'bucket' | 'key' | 'secret' | 'public' | 'prefix' | 'region', string>;

/** What is said, and what can go into the text as it is. */
export type GuestLibrary = Pick<Library, 'directives' | 'code' | 'songSources'> & { blocks: Block[] };
/** Where in the app a link leads somebody who is in. */
export type Inside = { post: string } | { space: string };
export type AnswerPart = { said: string } | { markdown: string; nodes: object[] };

export class Refused extends Error {
  constructor(readonly status: number, readonly data: Record<string, unknown>) { super(String(data.error ?? status)); }
}

/**
 * Asks again while there is no server to answer, as in the seconds an update
 * takes: at once, and then every few seconds. A no of the server's own is an
 * answer. After `giveUpMs` what went wrong is thrown.
 */
export async function patiently<T>(work: () => Promise<T>, giveUpMs = Infinity, wait = (ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms); })): Promise<T> {
  for (let next = 500, spent = 0; ; spent += next, next = Math.min(4000, next * 2)) {
    try {
      return await work();
    } catch (error) {
      if (error instanceof Refused && (error.status < 500 || error.data.error !== undefined) || spent + next > giveUpMs) throw error;
    }
    await wait(next);
  }
}

let first = () => undefined as void;
/** Done before the server is asked for anything. */
export const beforeAsking = (work: () => void): void => { first = work; };

async function ask<T>(method: string, path: string, body?: unknown, signal?: AbortSignal, cache: RequestCache = 'no-store', keepalive = false): Promise<T> {
  first();
  const since = performance.now();
  // What is asked for may be words, and these two have names of somebody's own in them.
  const tell = (how: string | number) => warn(method, `/api/${path.replace(/\?.*$/u, '').replace(/^(widgets|backups)\/.*/u, '$1/…')}`, how, `after ${Math.round(performance.now() - since)} ms`);
  const response = await fetch(`/api/${path}`, {
    method,
    signal,
    cache,
    keepalive,
    ...(body instanceof Blob ? { body, headers: { 'Content-Type': body.type } }
      : body === undefined ? {} : { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }),
  }).catch((error: unknown) => { if (!signal?.aborted) tell('no answer'); throw error; });
  if (!response.ok) tell(response.status);
  return answerOf<T>(response);
}
/** What was answered, or nothing where there is nothing to say. One that broke off on its way is no answer: whoever took it for an empty one would show that, and keep it. */
export async function answerOf<T>(response: Response): Promise<T> {
  let data: unknown = {};
  try {
    const said = await response.text();
    if (said) data = JSON.parse(said);
  } catch (error) { if (response.ok) throw error; }
  if (!response.ok) throw new Refused(response.status, data as Record<string, unknown>);
  return data as T;
}

const get = <T>(path: string, signal?: AbortSignal) => ask<T>('GET', path, undefined, signal);
const post = <T>(path: string, body?: unknown) => ask<T>('POST', path, body);

/** Where songs are looked up. A guest may only ask for those in the note. */
let songs = 'songs';
export const songsFrom = (path: string) => { songs = path; };

/** One of the pages that a link leads to. Without it, the one that was shared. */
const onPage = (page: string) => (page ? `?page=${encodeURIComponent(page)}` : '');

export const api = {
  me: () => get<Me | Library>('me'),
  useLink: (code: string) => post('login/link', { code }),
  useKey: (key: string) => post('login/key', { key }),
  loginOptions: () => post<never>('login/options'),
  login: (answer: unknown) => post('login/passkey', answer),
  loginWith: (email: string, password: string) => post('login/password', { email, password }),
  saveAccount: (said: { name: string; email: string; avatar?: string; lang?: string }) => post<{ person: Person }>('account', said).then(({ person }) => person),
  keepFace: (picture: Blob) => post<{ url: string }>('account/picture', picture).then(({ url }) => url),
  prefs: () => ask<{ prefs: Prefs }>('GET', 'account/prefs').then(({ prefs }) => prefs),
  savePrefs: (set: Partial<Prefs>) => ask('PATCH', 'account/prefs', set),
  setPassword: (password: string) => post('account/password', { password }),
  dropPassword: () => ask('DELETE', 'account/password'),
  logout: () => post('logout'),
  /** A copy of the demo for this visitor alone. */
  dropDemo: () => ask('DELETE', 'demo'),
  passkeyOptions: () => post<never>('passkey/options'),
  addPasskey: (answer: unknown) => post('passkey/register', answer),
  removePasskey: (id: string) => ask('DELETE', `passkey/${encodeURIComponent(id)}`),
  devices: () => get<{ devices: Device[]; passkeys: Passkey[] }>('devices'),
  signOutDevice: (id: string) => ask('DELETE', `devices/${id}`),
  /** `key`: what a browser knows the server by. */
  reminders: () => get<{ ways: Way[]; key: string }>('reminders'),
  addWay: (way: NewWay) => post<{ id: string; secret?: string | null }>('reminders', way),
  testWay: (id: string) => post<{ trouble: string | null }>(`reminders/${id}/test`),
  dropWay: (id: string) => ask('DELETE', `reminders/${id}`),
  loginLink: () => post<{ link: string }>('devices').then(({ link }) => link),

  people: () => get<{ people: Member[] }>('people').then(({ people }) => people),
  invite: (email: string, leave: Pick<Member, 'may' | 'spaces'>) => post<{ person: Member; link: string }>('people', { email, ...leave }),
  linkFor: (id: string) => post<{ link: string }>(`people/${id}/link`).then(({ link }) => link),
  allowPerson: (id: string, leave: Partial<Pick<Member, 'may' | 'without' | 'spaces' | 'agents'>>) => ask('PATCH', `people/${id}`, leave),
  removePerson: (id: string) => ask('DELETE', `people/${id}`),
  /** `place`: a space or a post. `who`: somebody who is here, by id, or a name or an email. Whoever is new needs the link. */
  shareWith: (place: string, who: string, may: Permission) => post<{ person: Member; link: string | null }>(`places/${place}/people`, { who, may }),
  /** Null takes it back. */
  lend: (place: string, id: string, may: Permission | null) => (may ? ask('PUT', `places/${place}/people/${id}`, { may }) : ask('DELETE', `places/${place}/people/${id}`)),

  askedIn: (asked: Record<string, string>) => post<Asking | Problem>('oauth/look', { asked }),
  letIn: (asked: Record<string, string>, name: string, may: Permission | null, spaces: string[] | null) => post<{ to: string } | Problem>('oauth/allow', { asked, name, may, spaces }),

  agents: () => get<{ agents: Agent[] }>('agents').then(({ agents }) => agents),
  addAgent: (name: string, may: Permission, spaces: string[] | null = null) => post<{ agent: Agent; key: string }>('agents', { name, may, spaces }),
  allowAgent: (id: string, leave: Partial<Pick<Agent, 'may' | 'without' | 'asks' | 'spaces'>>) => ask('PATCH', `agents/${id}`, leave),
  removeAgent: (id: string) => ask('DELETE', `agents/${id}`),
  /** To something an agent wants to do. `why`: it was tried, and did not work. */
  sayYes: (want: string) => post<{ done: true } | { done: false; why: string }>(`wants/${want}/yes`),
  sayNo: (want: string) => post(`wants/${want}/no`),

  sites: () => get<{ sites: SiteLinks[] }>('sites').then(({ sites }) => sites),
  /** What a site that is not here yet says of itself. Null where nobody answers. */
  lookAt: (address: string, signal?: AbortSignal) => ask<SiteFace>('POST', 'sites/look', { address }, signal).catch((error: unknown) => { if (error instanceof Refused && error.status === 404) return null; throw error; }),
  /** The next page of its feed. */
  feedAt: (address: string, signal?: AbortSignal) => ask<{ feed: string | null; next: string | null }>('POST', 'sites/feed', { address }, signal),
  /** Asks a site what it says of itself, by its address or where it said so before. */
  hearSite: (space: string, address?: string) => post<{ says: Says | null; wrong: SaysWrong | null }>(`sites/${space}/says`, { address }),
  /** What its drafts are shown on. */
  look: (space: string) => get<Look>(`sites/${space}/look`),
  forgetSite: (space: string) => ask('DELETE', `sites/${space}/says`),
  setHook: (space: string, hook: string) => ask<SiteLinks>('PATCH', `sites/${space}`, { hook }),
  addListener: (space: string, url: string) => post<{ id: string; secret: string | null }>(`sites/${space}/notices`, { url }),
  testListener: (space: string, id: string) => post<{ trouble: string | null }>(`sites/${space}/notices/${id}/test`),
  dropListener: (space: string, id: string) => ask<SiteLinks>('DELETE', `sites/${space}/notices/${id}`),
  newSiteKey: (space: string) => post<{ key: string }>(`sites/${space}/key`).then(({ key }) => key),
  dropSiteKey: (space: string) => ask<SiteLinks>('DELETE', `sites/${space}/key`),

  connectOutlet: (space: string, form: OutletForm & { host: 'repository' | 'ghost' }) => ask<SiteLinks>('PUT', `sites/${space}/outlet`, form),
  leaveOutlet: (space: string) => ask<SiteLinks>('DELETE', `sites/${space}/outlet`),
  /** Everything that is out, once more. */
  sendAll: (space: string) => post<{ sent: number; error: string | null }>(`sites/${space}/outlet`),

  /** Posts that are out with blocks as they were defined before. */
  oldLooks: (block: string) => get<{ waiting: number }>(`blocks?block=${encodeURIComponent(block)}`).then(({ waiting }) => waiting),
  redraw: (block: string) => post<{ redrawn: number }>(`blocks/redraw?block=${encodeURIComponent(block)}`).then(({ redrawn }) => redrawn),

  /** By the model behind the server, when there is one. Gives the file. */
  designBlock: (wish: string, file?: string) => post<{ file: string }>('blocks/design', { wish, file }).then((made) => made.file),

  makeWidget: (code: string, title: string) => post<Made>('widgets', { code, title }),
  designWidget: (wish: WidgetWish & { title: string }) => post<Made>('widgets/design', wish),
  widgetCode: (name: string) => get<{ code: string }>(`widgets/${name}`).then(({ code }) => code),
  widgetSizes: (name: string, sizes: number[]) => ask<{ ok: true }>('PUT', `widgets/${name}`, { sizes }),
  widgetsWaiting: () => get<{ waiting: string[] }>('widgets').then(({ waiting }) => waiting),

  speech: () => get<SpeechSettings>('speech'),
  chooseSpeech: (set: object) => ask<SpeechSettings>('PATCH', 'speech', set),
  setSpeechKey: (maker: Maker, key: string) => ask<SpeechSettings>('PUT', `speech/key/${maker}`, { key }),
  trySpeech: (said: { text: string; voice: string; style: string }) => post<{ id: number }>('speech/tries', said),
  dropTry: (id: number) => ask('DELETE', `speech/tries/${id}`),
  reading: (body: string) => get<Spoken>(`speech/of/${encodeURIComponent(body)}`),
  changeReading: (body: string, change: { voice?: string; style?: string; part?: { at: number; source: string; own?: string | null; style?: string; skip?: boolean } }) => ask<Spoken>('PATCH', `speech/of/${encodeURIComponent(body)}`, change),
  read: (body: string, how: { only?: number[]; again?: boolean }) => post<Spoken>(`speech/of/${encodeURIComponent(body)}`, how),
  readOut: (body: string) => post<{ ok: boolean }>(`speech/out/${encodeURIComponent(body)}`),

  runs: () => get<Version | null>('version'),
  update: () => post<Version>('version'),
  storage: () => get<Storage>('storage'),
  connectBucket: (form: BucketForm) => ask<Storage>('PUT', 'storage', form),
  leaveBucket: () => ask<Storage>('DELETE', 'storage'),
  /** New files go to one that was connected before. */
  useBucket: (id: string) => post<Storage>(`storage/buckets/${id}`),
  moveFiles: () => post<Storage>('storage/move'),
  usage: () => get<Use>('storage/usage'),
  shrinkPictures: () => post<Storage>('storage/lean'),
  clearUnused: () => ask<Sum>('DELETE', 'storage/unused'),

  /** Null where the server has nowhere to put any. */
  backups: () => get<Backups>('backups').catch((error: unknown) => { if (error instanceof Refused && error.status === 404) return null; throw error; }),
  planBackups: (set: Partial<Pick<Backups, 'every' | 'keep'>>) => ask<Backups>('PATCH', 'backups', set),
  goBackTo: (name: string) => post<unknown>(`backups/${name}/restore`),
  /** Null when there is nowhere to go for it. */
  driveSignIn: (form: DriveForm) => post<{ address: string | null }>('drive/sign-in', form),
  connectDrive: (form: DriveForm) => ask<Backups & { key: string | null }>('PUT', 'drive', form),
  leaveDrive: () => ask<Backups>('DELETE', 'drive'),
  newDriveKey: () => post<Backups & { key: string }>('drive/key'),
  driveKeySafe: () => post<Backups>('drive/key/safe'),
  copyToDrive: () => post<Backups>('drive/copies'),
  goBackToDrive: (id: string) => post<unknown>(`drive/copies/${id}/restore`),

  share: (id: string, how: { open: boolean } & ShareHow) => post<{ shared: Shared | null }>(`posts/${id}/share`, how),
  shareAll: (space: string, how: { open: boolean } & ShareHow) => post<{ shared: Shared | null }>(`spaces/${space}/share`, how),
  /** What makes the link to it, which is there before it opens to anybody. `anew`: another one, and the one before leads nowhere. */
  linkTo: (what: 'post' | 'space', id: string, anew = false) => post<{ key: string }>(`${what}s/${id}/link`, anew ? { anew } : {}).then(({ key }) => key),
  approve: (knock: string, may: Permission) => post<{ person: Member }>(`knocks/${knock}/yes`, { may }),
  decline: (knock: string) => post(`knocks/${knock}/no`),
  /** A note by its link, or where else that leads: into the app, or to a door. Null when it leads nowhere, or no longer does. */
  readNote: (key: string, page: string) => ask<GuestNote & { library: GuestLibrary } | { to: Inside }>('GET', `note/${key}${onPage(page)}`, undefined, undefined, 'no-cache')
    .catch((error: unknown) => { if (error instanceof Refused && error.status === 404) return null; if (error instanceof Refused && error.data.of) return { door: error.data as unknown as GuestDoor }; throw error; }),
  openNote: (key: string, code: string) => post(`note/${key}/open`, { code }),
  joinNote: (key: string, who: { name?: string; avatar?: string } = {}) => post<{ to: Inside }>(`note/${key}/join`, who).then(({ to }) => to),
  askNote: (key: string, who: { name?: string; avatar?: string } = {}) => post<{ asked: Asks }>(`note/${key}/ask`, who).then(({ asked }) => asked),
  sayOnNote: (key: string, page: string, said: object) => post(`note/${key}/remarks${onPage(page)}`, said),
  changeOnNote: (key: string, page: string, id: string, text: string) => ask('PATCH', `note/${key}/remarks/${id}${onPage(page)}`, { text }),
  removeOnNote: (key: string, page: string, id: string) => ask('DELETE', `note/${key}/remarks/${id}${onPage(page)}`),

  /** `seen`: what of it was on the screen, which is what goes out. */
  publish: (post_: string, seen: { sync: number; revisions: Record<string, number> }) => post<{ release: string } | { issues: Issue[] }>(`posts/${post_}/publish`, { seen }),
  schedule: (id: string, at: string) => post<{ at: string } | { issues: Issue[] }>(`posts/${id}/schedule`, { at }),
  /** By the model behind the server. `places`: how many changes it lays beside what is there. */
  translate: (id: string, lang: string) => post<{ done: 'written' } | { done: 'suggested'; places: number; marks: string }>(`posts/${id}/translate`, { lang }),
  unschedule: (id: string) => post(`posts/${id}/unschedule`),
  unpublish: (id: string) => post(`posts/${id}/unpublish`),
  /** Readers get again what they had before that. */
  putBack: (id: string) => post(`posts/${id}/put-back`),
  /** Out of the trash, with what went there along with it. */
  bringBack: (id: string) => post(`trash/${id}`),
  forget: (id: string) => ask('DELETE', `trash/${id}`),
  emptyTrash: () => ask('DELETE', 'trash'),
  /** The address of the post as readers will see it. */
  draft: (id: string, lang: string) => post<{ url: string }>(`posts/${id}/draft`, { lang }).then(({ url }) => url),
  adopt: (id: string) => post<{ ok: boolean }>(`posts/${id}/adopt`),
  dismiss: (id: string) => post(`posts/${id}/dismiss`),
  /** The posts that lead to it. */
  linked: (id: string) => get<{ from: string[] }>(`posts/${id}/links`).then(({ from }) => from),
  /** Who can say something beside it, and so can be asked there. */
  beside: (id: string) => get<{ people: string[] }>(`posts/${id}/beside`).then(({ people }) => people),
  /** What each agent did that nobody has looked at yet. `by`: only what this one did. */
  parts: (id: string) => get<{ parts: Part[] }>(`posts/${id}/parts`).then(({ parts }) => parts),
  /** Gives back what `unkeep` goes by, or null when there was nothing to keep. */
  keep: (id: string, by?: string, why?: string) => post<{ kept: string | null }>(`posts/${id}/keep`, { by, why }).then(({ kept }) => kept),
  unkeep: (id: string, kept: string) => post(`posts/${id}/unkeep`, { kept }),
  /** `by`: of one, or of several together. `last`: the page is about to close. */
  takeBack: (id: string, by?: string | string[], why?: string, last = false) => ask('POST', `posts/${id}/take-back`, { by, why }, undefined, undefined, last),
  without: (id: string, body: string, by?: string) => post<{ doc: object | null }>(`posts/${id}/without`, { body, by }),
  retry: (release: string) => post(`releases/${release}/retry`),

  /** Earlier texts, and what stood in the fields beside it. */
  versions: (body: string) => get<{ versions: VersionInfo[]; past: Past[] }>(`versions/${encodeURIComponent(body)}`),
  /** How a text stood then, as Yjs keeps it. */
  version: async (id: number): Promise<Uint8Array> => {
    const response = await fetch(`/api/versions/${id}`, { cache: 'no-store' });
    if (!response.ok) throw new Refused(response.status, {});
    return response.bytes();
  },
  /** The same text in other blocks, if it still stands at `rev`. */
  restate: (body: string, rev: number, update: Uint8Array<ArrayBuffer>) => post(`restate/${encodeURIComponent(body)}?rev=${rev}`, new Blob([update], { type: 'application/octet-stream' })),
  /** `before`: the version with what stood there until then. */
  restore: (id: number) => post<{ before: number | null }>(`versions/${id}`),
  /** Of a version, or of a text as it is now. Empty: no name any more. */
  nameVersion: (of: number | string, name: string) => ask('PUT', `versions/${encodeURIComponent(of)}`, { name }),

  /** Fetched by the server: a page may not read what is on another site. */
  takeMedia: (url: string) => post<{ url: string }>('media/from', { url }).then((kept) => kept.url),
  /** By the one kind of request that says how far along it is. */
  keepPreview: (name: string, picture: Blob) => ask('PUT', `media/${name}/preview`, picture),
  keepMedia: (file: Blob, onPart?: (part: number) => void) => new Promise<string>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('POST', '/api/media');
    request.setRequestHeader('Content-Type', file.type);
    request.responseType = 'json';
    request.upload.onprogress = ({ loaded, total }) => onPart?.(total ? loaded / total : 0);
    request.onload = () => {
      const data = (request.response ?? {}) as Record<string, unknown>;
      if (request.status < 300 && typeof data.url === 'string') resolve(data.url);
      // Whoever answered, it was not the server, and it has no picture.
      else if (request.status < 300) reject(new Error('answer'));
      else reject(new Refused(request.status, data));
    };
    request.onerror = () => reject(new Error('network'));
    request.send(file);
  }),
  /** Kept here once heard, so a card has its song without a network too. */
  song: async (id: string, source: string | null): Promise<SongAnswer> => {
    const key = `song:${source ?? ''}:${id}`;
    const answer = await get<SongAnswer>(`${songs}/${id}${source ? `?source=${encodeURIComponent(source)}` : ''}`).catch(() => null);
    if (answer?.ok) localStorage.setItem(key, JSON.stringify(answer));
    if (answer && (answer.ok || answer.reason === 'missing')) return answer;
    const kept = localStorage.getItem(key);
    return kept ? JSON.parse(kept) as SongAnswer : { ok: false, reason: 'unavailable' };
  },
  ask: (question: string, more: { around?: string; problem?: string; lang?: string }) => post<{ parts: AnswerPart[] }>('ask', { question, ...more }).then(({ parts }) => parts),
  report: (report: Report) => post('report', report),
  photos: (words: string, page: number, signal?: AbortSignal) => get<PhotosAnswer>(`photos?q=${encodeURIComponent(words)}&page=${page}`, signal),
  modelSettings: () => get<ModelSettings>('model/settings'),
  chooseModel: (set: object) => ask<ModelSettings>('PATCH', 'model/settings', set),
  setModelKey: (maker: ModelMaker, key: string) => ask<ModelSettings>('PUT', `model/key/${maker}`, { key }),
  testModel: () => post<{ trouble: ModelTrouble | null }>('model/test'),
  photoKey: () => get<PhotoKey>('photos/key'),
  setPhotoKey: (key: string) => ask<PhotoKey>('PUT', 'photos/key', { key }),
  /** Unsplash asks to hear which of its pictures end up somewhere. */
  usePhoto: (src: string) => post('photos', { src }),
  /** What a page says about itself, for a link card. */
  face: (url: string) => get<{ face: LinkFace | null }>(`face?url=${encodeURIComponent(url)}`).then(({ face }) => face),
  /** What plays behind an address that does not say so itself. */
  player: (url: string) => get<{ player: Player | null }>(`player?url=${encodeURIComponent(url)}`).then(({ player }) => player),
  /** A work by its DOI, its number at arXiv or an address, as BibTeX. */
  work: (at: string, signal?: AbortSignal) => get<{ work: { bibtex: string } | null }>(`work?at=${encodeURIComponent(at)}`, signal).then(({ work }) => work?.bibtex ?? null),
  piece: (node: object, lang: string) => post<PieceAnswer>('piece', { node, lang }),
  searchSongs: (words: string, signal?: AbortSignal) => get<{ songs: Song[] }>(`songs/search?q=${encodeURIComponent(words)}`, signal).then(({ songs }) => songs),
  searchModels: (words: string, signal?: AbortSignal) => get<{ models: CreditModel[] }>(`models?q=${encodeURIComponent(words)}`, signal).then(({ models }) => models),
  model: (id: string) => get<{ model: CreditModel | null }>(`model?id=${encodeURIComponent(id)}`).then(({ model }) => model),
};
