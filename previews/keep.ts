// Keeps a preview running of each open pull request. It asks GitHub what is open and the registry
// what was built, so GitHub has no key to this server, and nothing here can be told what to run.

import { rename } from 'node:fs/promises';
import { join } from 'node:path';

import { Docker, labelsOf, type Container } from './docker.ts';
import { placeFor, type Named } from './names.ts';
import { addressOf, ASKED, settings, STATE, type Asked, type Settings, type Shown } from './settings.ts';

/** How often it looks whether there is something new. */
const EVERY_MS = 15_000;
/** GitHub answers 60 times an hour whoever does not say who they are. */
const ASK_GITHUB_MS = 90_000;
const STARTS_MS = 90_000;
const PORT = 4680;
const MINUTE = 60_000;
/** A page that lies open in the background says less than this in a minute, only to hear whether the line still stands. */
const QUIET = 2048;
/** Whoever waits asks again every few seconds, unless their browser shows the app as it kept it. */
const WAITS_MS = MINUTE;
/** What one may write, as often as it is looked. The demo itself stops far sooner. */
const MOST_WRITTEN = 512 * 1024 ** 2;
const WEIGH_MS = 10 * MINUTE;

export interface Open extends Named { author: string; face: string | null; head: string; draft: boolean }
/** Which container is reached under which address. */
export interface Led { pr: number; place: string; name: string }
/** What it needs of the world. */
export interface World {
  /** Newest first, and only those from the repository itself: nobody else's code runs here. */
  open(): Promise<Open[]>;
  /** What the newest image of it is, or null while there is none. */
  digest(pr: number): Promise<string | null>;
  docker: Pick<Docker, 'list' | 'pull' | 'run' | 'start' | 'stop' | 'remove' | 'said' | 'heard' | 'written'>;
  /** Has them reached under their addresses. */
  lead(to: Led[]): Promise<void>;
  show(all: Shown[]): Promise<void>;
  /** When somebody last came to one that is asleep. */
  asked(): Promise<Asked>;
  now(): number;
  wait(ms: number): Promise<unknown>;
}

const nameOf = (pr: number, digest: string) => `inkstone-pr-${pr}-${digest.replace('sha256:', '').slice(0, 12)}`;

export class Keeper {
  /** Those that did not start. The same one is not tried again. */
  private failed = new Set<string>();
  private places: Map<number, string>;
  private shown: Shown[] = [];
  /** When each was used last, and how much it had heard by then. */
  private used = new Map<string, { at: number; heard: number; looked: number }>();
  private weighed = 0;

  /** `before` is what was shown last, so that no address changes when this starts again. */
  constructor(private set: Settings, private world: World, before: Pick<Shown, 'pr' | 'place'>[] = []) {
    this.places = new Map(before.map(({ pr, place }) => [pr, place]));
  }

  /** What each is called. It stays, however the title is changed: the address is in somebody's tab by then. */
  private name(open: Open[]): void {
    for (const pr of this.places.keys()) if (!open.some((one) => one.pr === pr)) this.places.delete(pr);
    const taken = new Set(this.places.values());
    for (const one of open.toSorted((a, b) => a.pr - b.pr)) {
      if (this.places.has(one.pr)) continue;
      const place = placeFor(one, taken);
      this.places.set(one.pr, place);
      taken.add(place);
    }
  }

  async look(): Promise<void> {
    const { docker } = this.world;
    const open = await this.world.open();
    this.name(open);
    const digests = new Map(await Promise.all(open.map(async ({ pr }) => [pr, await this.world.digest(pr)] as const)));
    const built = open.filter(({ pr }) => digests.get(pr));
    const kept = built.slice(0, this.set.most).map(({ pr }) => pr);

    let there = await docker.list();
    // First what is no longer needed, so that there is room.
    for (const { name, pr } of there) if (!kept.includes(pr)) await docker.remove(name);
    there = there.filter(({ pr }) => kept.includes(pr));
    // And one that was left over, when this was stopped between the two of them.
    for (const { name, pr, digest } of there) {
      if (digest === digests.get(pr) || !there.some((one) => one.pr === pr && one.digest === digests.get(pr) && one.healthy !== false && (one.running || one.asleep))) continue;
      there = there.filter((one) => one.name !== name);
      await this.lead(there);
      await docker.remove(name);
    }
    const starting = new Set(kept.filter((pr) => !there.some((one) => one.pr === pr)));
    await this.say(open, digests, kept, there, starting);

    for (const pr of kept) {
      const digest = digests.get(pr)!;
      if (this.failed.has(digest) || there.some((one) => one.pr === pr && one.digest === digest && one.healthy !== false)) continue;
      await this.wake();
      const before = there.filter((one) => one.pr === pr);
      try {
        for (const { name } of before.filter((one) => one.digest === digest)) await docker.remove(name);
        await this.start(pr, digest);
        there = await docker.list();
        // Whoever is in the one before goes over to the new one without a gap.
        await this.lead(there.filter((one) => one.pr !== pr || one.digest === digest));
        for (const { name } of before.filter((one) => one.digest !== digest)) await docker.remove(name);
      } catch (error) {
        console.error(`#${pr} did not start:`, error);
        this.failed.add(digest);
        await docker.remove(nameOf(pr, digest));
      }
      there = await docker.list();
      starting.delete(pr);
      await this.say(open, digests, kept, there, starting);
    }
    await this.lead(there);
    await this.rest(there);
  }

  /** Stops those that nobody uses. What was written in them stays. */
  private async rest(there: Container[]): Promise<void> {
    const { docker } = this.world;
    const now = this.world.now();
    for (const name of this.used.keys()) if (!there.some((one) => one.name === name && one.running)) this.used.delete(name);
    if (now - this.weighed >= WEIGH_MS) {
      this.weighed = now;
      for (const [name, bytes] of await docker.written()) {
        if (bytes <= MOST_WRITTEN) continue;
        console.warn(`${name} wrote ${bytes} bytes, and is made anew`);
        there = there.filter((one) => one.name !== name);
        await this.lead(there);
        await docker.remove(name);
      }
    }
    if (!this.set.sleep) return;
    for (const { name, pr } of there.filter(({ running }) => running)) {
      const last = this.used.get(name);
      if (last && now - last.looked < MINUTE) continue;
      const heard = await docker.heard(name);
      const used = !last || heard < last.heard || (heard - last.heard) / (now - last.looked) > QUIET / MINUTE;
      const at = used ? now : last.at;
      this.used.set(name, { at, heard, looked: now });
      if (now - at < this.set.sleep * MINUTE) continue;
      // First the door knows, then nobody is led there any more, and then it stops.
      await this.sleeps(pr, true);
      there = there.map((one) => (one.name === name ? { ...one, running: false, asleep: true } : one));
      await this.lead(there);
      await docker.stop(name);
      console.log(`#${pr} sleeps`);
    }
  }

  /** Starts those that somebody is waiting for. */
  async wake(): Promise<void> {
    const { docker } = this.world;
    const asked = await this.world.asked();
    const wanted = this.shown.filter(({ asleep, place }) => asleep && (asked[place] ?? 0) > this.world.now() - WAITS_MS);
    for (const { pr } of wanted) {
      const one = (await docker.list()).find((each) => each.pr === pr && each.asleep);
      if (!one) continue;
      try {
        await docker.start(one.name);
        await this.ready(pr, one.name);
      } catch (error) {
        console.error(`#${pr} did not wake:`, error);
        // As if it had never been there.
        await docker.remove(one.name);
      }
      await this.lead(await docker.list());
      await this.sleeps(pr, false);
    }
  }
  private async sleeps(pr: number, asleep: boolean): Promise<void> {
    this.shown = this.shown.map((one) => (one.pr === pr ? { ...one, asleep } : one));
    await this.world.show(this.shown);
  }

  private async start(pr: number, digest: string): Promise<void> {
    const { docker } = this.world;
    const [name, image] = [nameOf(pr, digest), `${this.set.image}@${digest}`];
    await docker.pull(image);
    await docker.run({ name, image, labels: labelsOf(pr, digest), network: NETWORK, env: { ORIGIN: addressOf(this.set, this.places.get(pr)!), ADDRESS_HEADER: 'CF-Connecting-IP' } });
    await this.ready(pr, name);
  }

  private async ready(pr: number, name: string): Promise<void> {
    const { docker } = this.world;
    for (let waited = 0; waited < STARTS_MS; waited += 1000) {
      await this.world.wait(1000);
      const one = (await docker.list()).find((each) => each.name === name);
      if (one?.healthy) { console.log(`#${pr} runs ${one.commit ?? one.digest}`); return; }
      if (!one?.running || one.healthy === false) break;
    }
    throw new Error(await docker.said(name));
  }

  private lead = (all: Container[]) => this.world.lead(all.filter(({ running }) => running).map(({ pr, name }) => ({ pr, place: this.places.get(pr)!, name })).toSorted((a, b) => a.pr - b.pr));

  private say(open: Open[], digests: Map<number, string | null>, kept: number[], there: Container[], starting: Set<number>): Promise<void> {
    this.shown = open.map(({ pr, title, author, face, branch, head, draft }) => {
      const runs = there.find((one) => one.pr === pr && (one.running || one.asleep));
      const digest = digests.get(pr);
      const state = !digest ? 'waiting' : starting.has(pr) ? 'starting' : !kept.includes(pr) ? 'resting' : this.failed.has(digest) ? 'failed' : 'up';
      return { pr, place: this.places.get(pr)!, title, author, face, branch, head, draft, commit: runs?.commit ?? null, at: runs?.builtAt ?? null, asleep: runs?.asleep ?? false, state };
    });
    return this.world.show(this.shown);
  }
}

// --- What Traefik reads -----------------------------------------------------------------

const NETWORK = process.env.NETWORK || 'inkstone-previews';
const quoted = (host: string) => host.replaceAll(/[.\\+?()[\]{}|^$]/gu, String.raw`\$&`);

/** In JSON, which is YAML as well. */
export function routes(set: Settings, door: string, certificate: { certFile: string; keyFile: string } | null, all: Led[]): string {
  const any = `HostRegexp(\`^${quoted(new URL(set.address).host).replaceAll('*', '[a-z0-9-]+')}$\`)`;
  const [entryPoints, tls] = [['websecure'], {}];
  return `${JSON.stringify({
    http: {
      routers: {
        'previews-door': { rule: `Host(\`${new URL(set.door).host}\`)`, entryPoints, tls, service: 'previews-door' },
        // Those that are not there, or not yet: the door says how it is. Whatever else has a name here goes before.
        'previews-none': { rule: any, priority: 1, entryPoints, tls, service: 'previews-door' },
        'previews-http': { rule: `Host(\`${new URL(set.door).host}\`) || ${any}`, priority: 1, entryPoints: ['web'], middlewares: ['previews-https'], service: 'previews-door' },
        ...Object.fromEntries(all.map(({ pr, place }) => [`preview-${pr}`, { rule: `Host(\`${new URL(addressOf(set, place)).host}\`)`, entryPoints, tls, middlewares: ['previews-guard', 'previews-plain'], service: `preview-${pr}` }])),
      },
      middlewares: {
        'previews-https': { redirectScheme: { scheme: 'https', permanent: true } },
        // `Cookie` is what the door leaves of them.
        'previews-guard': { forwardAuth: { address: `${door}/guard`, authResponseHeaders: ['Cookie'] } },
        // What a server in between kept of one would be there for whoever has no pass.
        'previews-plain': { headers: { customResponseHeaders: { 'CDN-Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } } },
      },
      services: {
        'previews-door': { loadBalancer: { servers: [{ url: door }] } },
        ...Object.fromEntries(all.map(({ pr, name }) => [`preview-${pr}`, { loadBalancer: { servers: [{ url: `http://${name}:${PORT}` }] } }])),
      },
    },
    ...(certificate ? { tls: { certificates: [certificate] } } : {}),
  }, null, 2)}\n`;
}

/** Whole, or as it was before: others read it at any moment. */
async function put(file: string, text: string): Promise<void> {
  if (await Bun.file(file).text().catch(() => null) === text) return;
  await Bun.write(`${file}.new`, text);
  await rename(`${file}.new`, file);
}

// --- GitHub and its registry --------------------------------------------------------------

async function openIn(repo: string): Promise<Open[]> {
  const answer = await fetch(`https://api.github.com/repos/${repo}/pulls?state=open&sort=updated&direction=desc&per_page=100`, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'inkstone-previews' }, signal: AbortSignal.timeout(30_000) });
  if (!answer.ok) throw new Error(`GitHub: ${answer.status}`);
  const all = await answer.json() as { number: number; title: string; draft?: boolean; user: { login: string; avatar_url: string } | null; head: { ref: string; sha: string; repo: { full_name: string } | null } }[];
  return all.filter(({ head }) => head.repo?.full_name.toLowerCase() === repo.toLowerCase()).map(({ number, title, draft, user, head }) => ({ pr: number, title, branch: head.ref, head: head.sha, draft: draft ?? false, author: user?.login ?? '', face: user?.avatar_url ?? null }));
}

const KINDS = ['application/vnd.oci.image.index.v1+json', 'application/vnd.oci.image.manifest.v1+json', 'application/vnd.docker.distribution.manifest.list.v2+json', 'application/vnd.docker.distribution.manifest.v2+json'].join(', ');
async function digestOf(image: string, tag: string): Promise<string | null> {
  const [host, ...name] = image.split('/');
  const path = name.join('/');
  const signal = AbortSignal.timeout(30_000);
  const got = await fetch(`https://${host}/token?scope=repository:${path}:pull`, { signal });
  // Before the first of all was built, there is nothing by that name.
  if (!got.ok) return null;
  const { token } = await got.json() as { token: string };
  const answer = await fetch(`https://${host}/v2/${path}/manifests/${tag}`, { method: 'HEAD', headers: { Authorization: `Bearer ${token}`, Accept: KINDS }, signal });
  if (answer.status === 404) return null;
  if (!answer.ok) throw new Error(`${host}: ${answer.status}`);
  return answer.headers.get('docker-content-digest');
}

if (import.meta.main) {
  const set = settings();
  const { TRAEFIK = 'dokploy-traefik', ROUTES = '/routes/inkstone-previews.yml', DOOR_INSIDE = 'http://inkstone-previews-door:4690', CERT, KEY, STATE_DIR = '/state', ASKED_DIR = '/asked' } = process.env;
  const docker = new Docker();
  let [last, askedAt]: [Open[] | null, number] = [null, 0];
  const keeper = new Keeper(set, {
    docker,
    open: async () => {
      if (!last || Date.now() - askedAt > ASK_GITHUB_MS) {
        askedAt = Date.now();
        // What was open a minute ago goes on, however GitHub is.
        try { last = await openIn(set.repo); } catch (error) { if (!last) throw error; console.warn(String(error)); }
      }
      return last;
    },
    digest: (pr) => digestOf(set.image, `pr-${pr}`),
    lead: (all) => put(ROUTES, routes(set, DOOR_INSIDE, CERT && KEY ? { certFile: CERT, keyFile: KEY } : null, all)),
    show: (all) => put(join(STATE_DIR, STATE), JSON.stringify(all)),
    asked: async () => await Bun.file(join(ASKED_DIR, ASKED)).json().catch(() => ({})) as Asked,
    now: Date.now,
    wait: (ms) => Bun.sleep(ms),
  }, await Bun.file(join(STATE_DIR, STATE)).json().catch(() => []) as Shown[]);
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => process.exit(0));
  for (;;) {
    try {
      await docker.network(NETWORK, TRAEFIK);
      await keeper.look();
      // Whoever waits for one does not wait for all the others as well.
      for (let waited = 0; waited < EVERY_MS; waited += 1000) { await Bun.sleep(1000); await keeper.wake(); }
    } catch (error) { console.error(error); await Bun.sleep(EVERY_MS); }
  }
}
