// The few things asked of Docker, over its socket.

const VERSION = 'v1.44';

export interface Container { name: string; running: boolean; /** It was stopped, and has all that it had. */ asleep: boolean; /** Its own check says so. */ healthy: boolean | null; pr: number; digest: string; commit: string | null; builtAt: string | null }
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
      name: Names[0]!.slice(1), running: State === 'running', asleep: State === 'exited', healthy: Status.includes('(healthy)') ? true : Status.includes('(unhealthy)') ? false : null,
      pr: Number(Labels[PR]), digest: Labels[DIGEST] ?? '', commit: Labels[COMMIT] ?? null, builtAt: Labels[BUILT] ?? null,
    }));
  }

  async pull(image: string): Promise<void> {
    const answer = await this.ask('POST', `/images/create?fromImage=${encodeURIComponent(image)}`);
    // It answers 200 at once, and what goes wrong afterwards stands in a line of its own.
    const wrong = (await answer.text()).split('\n').filter(Boolean).map((line) => (JSON.parse(line) as { error?: string }).error).find(Boolean);
    if (wrong) throw new Error(`Docker: pull ${image}: ${wrong}`);
  }

  /** As shut in as `demo/compose.yaml` has it, and with less: what runs here has been read by nobody yet. What it writes is in a volume that the image asks for, and goes with it. */
  async run({ name, image, labels, env, network }: Making): Promise<void> {
    await this.ask('POST', `/containers/create?name=${name}`, {
      Image: image, Labels: labels, Env: Object.entries(env).map(([key, value]) => `${key}=${value}`),
      HostConfig: {
        NetworkMode: network, RestartPolicy: { Name: 'unless-stopped' }, Init: true,
        Memory: 640 * 1024 ** 2, MemorySwap: 640 * 1024 ** 2, NanoCpus: 1e9, PidsLimit: 256,
        ReadonlyRootfs: true, Tmpfs: { '/tmp': 'size=64m' },
        CapDrop: ['ALL'], SecurityOpt: ['no-new-privileges:true'], LogConfig: { Type: 'json-file', Config: { 'max-size': '5m', 'max-file': '1' } },
      },
    });
    await this.ask('POST', `/containers/${name}/start`);
  }

  start = async (name: string): Promise<void> => { await this.ask('POST', `/containers/${name}/start`); };
  /** It starts again with what it has written, also when the server did in between. */
  stop = async (name: string): Promise<void> => { await this.ask('POST', `/containers/${name}/stop?t=5`); };

  /** How many bytes came to it since it was started. Its own check goes no way over the network. */
  async heard(name: string): Promise<number> {
    const { networks = {} } = await (await this.ask('GET', `/containers/${name}/stats?stream=false&one-shot=true`)).json() as { networks?: Record<string, { rx_bytes: number }> };
    return Object.values(networks).reduce((sum, { rx_bytes: bytes }) => sum + bytes, 0);
  }

  /** How many bytes each has written to its volume. */
  async written(): Promise<Map<string, number>> {
    const filters = encodeURIComponent(JSON.stringify({ label: [PR] }));
    const [all, { Volumes }] = await Promise.all([
      this.ask('GET', `/containers/json?all=true&filters=${filters}`).then((answer) => answer.json() as Promise<{ Names: string[]; Mounts: { Name?: string }[] }[]>),
      this.ask('GET', '/system/df?type=volume').then((answer) => answer.json() as Promise<{ Volumes: { Name: string; UsageData?: { Size: number } }[] | null }>),
    ]);
    const sizes = new Map((Volumes ?? []).map(({ Name, UsageData }) => [Name, UsageData?.Size ?? 0]));
    return new Map(all.map(({ Names, Mounts }) => [Names[0]!.slice(1), Mounts.reduce((sum, { Name }) => sum + (sizes.get(Name ?? '') ?? 0), 0)]));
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
