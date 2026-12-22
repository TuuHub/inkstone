// A drive that speaks WebDAV, with a password, only so much room, and a line
// that can go dead in the middle of a file.

const escape = (text: string) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');

export class WebDav {
  readonly files = new Map<string, Uint8Array>();
  readonly folders = new Set(['/']);
  room = Infinity;
  password = 'right';
  /** How many files it still takes before the line goes dead. */
  takes = Infinity;
  /** What came in, all of it together. */
  sent = 0;
  private server = Bun.serve({ port: 0, hostname: '127.0.0.1', maxRequestBodySize: 1 << 30, fetch: (request) => this.answer(request) });
  readonly address = `http://127.0.0.1:${this.server.port}/dav`;

  get used(): number { return [...this.files.values()].reduce((sum, { length }) => sum + length, 0); }
  stop(): void { void this.server.stop(true); }

  private entry(path: string): string {
    const file = this.files.get(path);
    return `<D:response><D:href>${escape(encodeURI(`/dav${path}${file || path === '/' ? '' : '/'}`))}</D:href><D:propstat><D:prop>${file ? `<D:getcontentlength>${file.length}</D:getcontentlength><D:resourcetype/>` : '<D:resourcetype><D:collection/></D:resourcetype>'}<D:getlastmodified>Mon, 05 Jan 2026 00:00:00 GMT</D:getlastmodified></D:prop><D:status>HTTP/1.1 200 OK</D:status></D:propstat></D:response>`;
  }

  private async answer(request: Request): Promise<Response> {
    if (request.headers.get('authorization') !== `Basic ${btoa(`one:${this.password}`)}`) return new Response(null, { status: 401 });
    const path = decodeURIComponent(new URL(request.url).pathname).replace(/^\/dav/u, '').replace(/\/+$/u, '') || '/';
    const above = path.slice(0, path.lastIndexOf('/')) || '/';
    const file = this.files.get(path);
    switch (request.method) {
      case 'PROPFIND': {
        if (!file && !this.folders.has(path)) return new Response(null, { status: 404 });
        const inside = request.headers.get('depth') === '0' || file ? [] : [...this.folders, ...this.files.keys()].filter((name) => name !== '/' && name !== path && (name.slice(0, name.lastIndexOf('/')) || '/') === path);
        return new Response(`<?xml version="1.0"?><D:multistatus xmlns:D="DAV:">${[path, ...inside].map((name) => this.entry(name)).join('')}</D:multistatus>`, { status: 207, headers: { 'Content-Type': 'application/xml' } });
      }
      case 'MKCOL':
        if (this.folders.has(path)) return new Response(null, { status: 405 });
        if (!this.folders.has(above)) return new Response(null, { status: 409 });
        this.folders.add(path);
        return new Response(null, { status: 201 });
      case 'PUT': {
        if (!this.folders.has(above)) return new Response(null, { status: 409 });
        if ((this.takes -= 1) < 0) return new Response(null, { status: 502 });
        const bytes = await request.bytes();
        this.sent += bytes.length;
        if (this.used + bytes.length > this.room) return new Response('Insufficient Storage', { status: 507 });
        this.files.set(path, bytes);
        return new Response(null, { status: 201 });
      }
      case 'GET': case 'HEAD': {
        if (!file) return new Response(null, { status: 404 });
        const range = request.headers.get('range')?.match(/^bytes=(\d+)-(\d*)$/u);
        const [from, to] = range ? [Number(range[1]), range[2] ? Number(range[2]) : file.length - 1] : [0, file.length - 1];
        return new Response(file.slice(from, to + 1), { status: range ? 206 : 200, headers: range ? { 'Content-Range': `bytes ${from}-${to}/${file.length}` } : {} });
      }
      case 'DELETE':
        for (const name of [...this.files.keys()]) if (name === path || name.startsWith(`${path}/`)) this.files.delete(name);
        for (const name of [...this.folders]) if (name === path || name.startsWith(`${path}/`)) this.folders.delete(name);
        return new Response(null, { status: 204 });
      case 'MOVE': {
        const to = decodeURIComponent(new URL(request.headers.get('destination')!).pathname).replace(/^\/dav/u, '');
        if (!file) return new Response(null, { status: 404 });
        this.files.delete(path);
        this.files.set(to, file);
        return new Response(null, { status: 201 });
      }
      default: return new Response(null, { status: 405 });
    }
  }
}
