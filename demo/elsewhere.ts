// What the demo's server asks of others. Nobody is asked but those named in
// serve.ts. Three addresses that belong to nobody are answered for here, so that
// a notice and a page for a repository have somewhere to go, and there is an old
// blog to bring over.

import { LISTENER, REPOSITORY } from './library.ts';
import { oldBlog } from './old-blog.ts';

type Answers = (address: URL, method: string, headers: Headers) => Promise<Response | null>;

/** A server that anybody writes on asks nothing of any address they name: only of these hosts or URLs, `.a.example` for all that end so. `own` answers for what is here. */
export function onlyTo(hosts: string[], ...own: Answers[]): void {
  const real = globalThis.fetch;
  globalThis.fetch = Object.assign(async (input: string | URL | Request, init?: RequestInit) => {
    const address = new URL(input instanceof Request ? input.url : input);
    // `askOut` calls the number that a name stood for, and gives the name beside it.
    const name = (init as { tls?: { serverName?: string } } | undefined)?.tls?.serverName;
    if (name) address.hostname = name;
    if (address.protocol === 'https:' && hosts.some((host) => (host.startsWith('.') ? address.host.endsWith(host) : address.host === host || address.href === host))) return real(input, { ...init, redirect: 'manual' });
    for (const one of own) {
      const answer = await one(address, init?.method ?? (input instanceof Request ? input.method : 'GET'), new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined)));
      if (answer) return answer;
    }
    throw new Error(`The demo does not ask ${address.host}`);
  }, { preconnect: real.preconnect }) as typeof fetch;
}

const repository = new URL(REPOSITORY.address);
const API = `/api/v1/repos${repository.pathname}`;

/** Keeps nothing: a repository in which there is never anything yet takes whatever comes. */
export const elsewhere: Answers = (address, method, headers) => {
  const answer = (data: unknown, status = 200) => Promise.resolve(Response.json(data, { status }));
  if (address.href === LISTENER) return answer({ ok: true });
  if (address.origin !== repository.origin || !address.pathname.startsWith(API)) return Promise.resolve(oldBlog(address, headers));
  const [area, ...path] = address.pathname.slice(API.length).split('/').filter(Boolean);
  if (!area) return answer({ default_branch: 'main', html_url: repository.href, permissions: { push: true } });
  if (area === 'branches') return path.join('/') === 'main' ? answer({ commit: { id: '0'.repeat(40) } }) : answer({}, 404);
  if (area === 'contents' && method === 'POST') return answer({}, 201);
  return area === 'contents' && !path.length ? answer([{ name: 'hugo.toml', type: 'file', sha: '' }, { name: 'content', type: 'dir', sha: '' }]) : answer({}, 404);
};
