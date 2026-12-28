// The few things asked of Docker, over its socket.

const VERSION = 'v1.44';

export interface Container { name: string; running: boolean; /** Its own check says so. */ healthy: boolean | null; pr: number; digest: string; commit: string | null; builtAt: string | null }
export interface Making { name: string; image: string; labels: Record<string, string>; env: Record<string, string>; network: string }

const PR = 'inkstone.preview';
const DIGEST = 'inkstone.preview.digest';
const COMMIT = 'org.opencontainers.image.revision';
const BUILT = 'org.opencontainers.image.created';

export class Docker {
  constructor(private socket = '/var/run/docker.sock') {}

  private async ask(method: string, path: string, body?: unknown, fine: number[] = []): Promise<Response> {
    const answer = await fetch(`http://docker/${VERSION}${path}`, { method, unix: this.socket, ...(body === undefined ? {} : { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } }), signal: AbortSignal.timeout(300_000) });
    if (!answer.ok && !fine.includes(answer.status)) throw new Error(`Docker: ${method} ${path}: ${answer.status} ${await answer.text()}`);
    return answer;
  }

  async list(): Promise<Container[]> {
    const filters = encodeURIComponent(JSON.stringify({ label: [PR] }));
    const all = await (await this.ask('GET', `/containers/json?all=true&filters=${filters}`)).json() as { Names: string[]; State: string; Status: string; Labels: Record<string, string> }[];
    return all.map(({ Names, State, Status, Labels }) => ({
      name: Names[0]!.slice(1), running: State === 'running', healthy: Status.includes('(healthy)') ? true : Status.includes('(unhealthy)') ? false : null,
      pr: Number(Labels[PR]), digest: Labels[DIGEST] ?? '', commit: Labels[COMMIT] ?? null, builtAt: Labels[BUILT] ?? null,
    }));
  }

  async pull(image: string): Promise<void> {
    const answer = await this.ask('POST', `/images/create?fromImage=${encodeURIComponent(image)}`);
    // It answers 200 at once, and what goes wrong afterwards stands in a line of its own.
    const wrong = (await answer.text()).split('\n').filter(Boolean).map((line) => (JSON.parse(line) as { error?: string }).error).find(Boolean);
    if (wrong) throw new Error(`Docker: pull ${image}: ${wrong}`);
  }

  /** As shut in as `demo/compose.yaml` has it, and with less: what runs here has been read by nobody yet. It keeps what it writes in memory, so the disk of the machine cannot be filled. */
  async run({ name, image, labels, env, network }: Making): Promise<void> {
    await this.ask('POST', `/containers/create?name=${name}`, {
      Image: image, Labels: labels, Env: Object.entries(env).map(([key, value]) => `${key}=${value}`),
      HostConfig: {
        NetworkMode: network, RestartPolicy: { Name: 'unless-stopped' }, Init: true,
        Memory: 640 * 1024 ** 2, MemorySwap: 640 * 1024 ** 2, NanoCpus: 1e9, PidsLimit: 256,
        ReadonlyRootfs: true, Tmpfs: { '/tmp': 'size=64m', '/data': 'size=256m,mode=1777' },
        CapDrop: ['ALL'], SecurityOpt: ['no-new-privileges:true'], LogConfig: { Type: 'json-file', Config: { 'max-size': '5m', 'max-file': '1' } },
      },
    });
    await this.ask('POST', `/containers/${name}/start`);
  }

  async remove(name: string): Promise<void> {
    const image = (await (await this.ask('GET', `/containers/${name}/json`, undefined, [404])).json() as { Image?: string }).Image;
    await this.ask('DELETE', `/containers/${name}?force=true&v=true`, undefined, [404, 409]);
    // Another may still be made of it.
    if (image) await this.ask('DELETE', `/images/${image}`, undefined, [404, 409]);
  }

  /** Its last words, for the log. */
  async said(name: string): Promise<string> {
    const answer = await this.ask('GET', `/containers/${name}/logs?stdout=true&stderr=true&tail=40`, undefined, [404]);
    // Each line has eight bytes before it that say how long it is.
    return (await answer.text()).replace(/[\0-\x02]\0{3}[\s\S]{4}/gu, '').trim();
  }

  /** A network for the previews, with nothing else in it but what leads to them. */
  async network(name: string, lets: string): Promise<void> {
    const there = await this.ask('GET', `/networks/${name}`, undefined, [404]);
    if (there.status === 404) await this.ask('POST', '/networks/create', { Name: name, Driver: 'bridge' });
    const { Containers = {} } = await (await this.ask('GET', `/networks/${name}`)).json() as { Containers?: Record<string, { Name: string }> };
    if (!Object.values(Containers).some(({ Name }) => Name === lets)) await this.ask('POST', `/networks/${name}/connect`, { Container: lets });
  }
}

export const labelsOf = (pr: number, digest: string): Record<string, string> => ({ [PR]: String(pr), [DIGEST]: digest });
