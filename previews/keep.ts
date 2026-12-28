// Keeps a preview running of each open pull request. It asks GitHub what is open and the registry
// what was built, so GitHub has no key to this server, and nothing here can be told what to run.

import { rename } from 'node:fs/promises';
import { join } from 'node:path';

import { Docker, labelsOf, type Container } from './docker.ts';
import { addressOf, settings, STATE, type Settings, type Shown } from './settings.ts';

/** How often it looks whether there is something new. */
const EVERY_MS = 15_000;
/** GitHub answers 60 times an hour whoever does not say who they are. */
const ASK_GITHUB_MS = 90_000;
const STARTS_MS = 90_000;
const PORT = 4680;

export interface Open { pr: number; title: string; author: string }
/** What it needs of the world. */
export interface World {
  /** Newest first, and only those from the repository itself: nobody else's code runs here. */
  open(): Promise<Open[]>;
  /** What the newest image of it is, or null while there is none. */
  digest(pr: number): Promise<string | null>;
  docker: Pick<Docker, 'list' | 'pull' | 'run' | 'remove' | 'said'>;
  /** Has them reached under their addresses. */
  lead(to: { pr: number; name: string }[]): Promise<void>;
  show(all: Shown[]): Promise<void>;
  wait(ms: number): Promise<unknown>;
}

const nameOf = (pr: number, digest: string) => `inkstone-pr-${pr}-${digest.replace('sha256:', '').slice(0, 12)}`;

export class Keeper {
  /** Those that did not start. The same one is not tried again. */
  private failed = new Set<string>();

  constructor(private set: Settings, private world: World) {}

  async look(): Promise<void> {
    const { docker } = this.world;
    const open = await this.world.open();
    const digests = new Map(await Promise.all(open.map(async ({ pr }) => [pr, await this.world.digest(pr)] as const)));
    const built = open.filter(({ pr }) => digests.get(pr));
    const kept = built.slice(0, this.set.most).map(({ pr }) => pr);

    let there = await docker.list();
    // First what is no longer needed, so that there is room.
    for (const { name, pr } of there) if (!kept.includes(pr)) await docker.remove(name);
    there = there.filter(({ pr }) => kept.includes(pr));
    const starting = new Set(kept.filter((pr) => !there.some((one) => one.pr === pr)));
    await this.say(open, digests, kept, there, starting);

    for (const pr of kept) {
      const digest = digests.get(pr)!;
      if (this.failed.has(digest) || there.some((one) => one.pr === pr && one.digest === digest && one.healthy !== false)) continue;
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
  }

  private async start(pr: number, digest: string): Promise<void> {
    const { docker } = this.world;
    const [name, image] = [nameOf(pr, digest), `${this.set.image}@${digest}`];
    await docker.pull(image);
    await docker.run({ name, image, labels: labelsOf(pr, digest), network: NETWORK, env: { ORIGIN: addressOf(this.set, pr), ADDRESS_HEADER: 'CF-Connecting-IP' } });
    for (let waited = 0; waited < STARTS_MS; waited += 1000) {
      await this.world.wait(1000);
      const one = (await docker.list()).find((each) => each.name === name);
      if (one?.healthy) { console.log(`#${pr} runs ${one.commit ?? digest}`); return; }
      if (!one?.running || one.healthy === false) break;
    }
    throw new Error(await docker.said(name));
  }

  private lead = (all: Container[]) => this.world.lead(all.filter(({ running }) => running).map(({ pr, name }) => ({ pr, name })).toSorted((a, b) => a.pr - b.pr));

  private say(open: Open[], digests: Map<number, string | null>, kept: number[], there: Container[], starting: Set<number>): Promise<void> {
    return this.world.show(open.map((one) => {
      const runs = there.find(({ pr, running }) => pr === one.pr && running);
      const digest = digests.get(one.pr);
      const state = !digest || starting.has(one.pr) ? 'building' : !kept.includes(one.pr) ? 'resting' : this.failed.has(digest) ? 'failed' : 'up';
      return { ...one, commit: runs?.commit ?? null, at: runs?.builtAt ?? null, state };
    }));
  }
}

// --- What Traefik reads -----------------------------------------------------------------

const NETWORK = process.env.NETWORK || 'inkstone-previews';
const quoted = (host: string) => host.replaceAll(/[.\\+?()[\]{}|^$]/gu, String.raw`\$&`);

/** In JSON, which is YAML as well. */
export function routes(set: Settings, door: string, certificate: { certFile: string; keyFile: string } | null, all: { pr: number; name: string }[]): string {
  const any = `HostRegexp(\`^${quoted(new URL(set.address).host).replace('*', String.raw`[1-9]\d*`)}$\`)`;
  const [entryPoints, tls] = [['websecure'], {}];
  return `${JSON.stringify({
    http: {
      routers: {
        'previews-door': { rule: `Host(\`${new URL(set.door).host}\`)`, entryPoints, tls, service: 'previews-door' },
        // Those that are not there, or not yet: the door says how it is.
        'previews-none': { rule: any, priority: 1, entryPoints, tls, service: 'previews-door' },
        'previews-http': { rule: `Host(\`${new URL(set.door).host}\`) || ${any}`, entryPoints: ['web'], middlewares: ['previews-https'], service: 'previews-door' },
        ...Object.fromEntries(all.map(({ pr }) => [`preview-${pr}`, { rule: `Host(\`${new URL(addressOf(set, pr)).host}\`)`, entryPoints, tls, middlewares: ['previews-guard', 'previews-plain'], service: `preview-${pr}` }])),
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
  const all = await answer.json() as { number: number; title: string; user: { login: string } | null; head: { repo: { full_name: string } | null } }[];
  return all.filter(({ head }) => head.repo?.full_name.toLowerCase() === repo.toLowerCase()).map(({ number, title, user }) => ({ pr: number, title, author: user?.login ?? '' }));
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
  const { TRAEFIK = 'dokploy-traefik', ROUTES = '/routes/inkstone-previews.yml', DOOR_INSIDE = 'http://inkstone-previews-door:4690', CERT, KEY, STATE_DIR = '/state' } = process.env;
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
    wait: (ms) => Bun.sleep(ms),
  });
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => process.exit(0));
  for (;;) {
    try {
      await docker.network(NETWORK, TRAEFIK);
      await keeper.look();
    } catch (error) { console.error(error); }
    await Bun.sleep(EVERY_MS);
  }
}
