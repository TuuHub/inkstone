// Pictures and sound that belong to posts. Named after their own content, so an
// address never changes meaning and the same file is kept once.

import { mkdirSync } from 'node:fs';
import { rename, unlink } from 'node:fs/promises';
import { join } from 'node:path';

import { DATA } from './db.ts';

const TYPES: Record<string, string> = {
  'image/webp': 'webp', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/avif': 'avif', 'image/svg+xml': 'svg',
  'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/x-m4a': 'm4a', 'audio/wav': 'wav', 'audio/ogg': 'ogg',
  'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov',
};
/** A phone's film of a few minutes. */
export const MEDIA_LIMIT = 500 * 1024 * 1024;
const FOLDER = join(DATA, 'media');
const NAME = /^[a-f0-9]{32}\.(\w+)$/u;

export async function keepMedia({ headers, body }: Request | Response, limit = MEDIA_LIMIT): Promise<{ url: string; type: string } | { error: string; status: number }> {
  const type = headers.get('content-type')?.split(';')[0]?.trim() ?? '';
  const ending = TYPES[type];
  if (!ending) return { error: 'type', status: 415 };
  if (!body) return { error: 'size', status: 413 };
  mkdirSync(FOLDER, { recursive: true });
  // Straight to the disk: a film does not belong in memory whole.
  const coming = join(FOLDER, `.${crypto.randomUUID()}`);
  const hash = new Bun.CryptoHasher('sha256');
  const writer = Bun.file(coming).writer();
  let size = 0;
  try {
    for await (const chunk of body as unknown as AsyncIterable<Uint8Array>) {
      size += chunk.byteLength;
      if (size > limit) break;
      hash.update(chunk);
      writer.write(chunk);
      await writer.flush();
    }
  } finally {
    await writer.end();
    if (!size || size > limit) await unlink(coming).catch(() => undefined);
  }
  if (!size || size > limit) return { error: 'size', status: 413 };
  const name = `${hash.digest('hex').slice(0, 32)}.${ending}`;
  await rename(coming, join(FOLDER, name));
  return { url: `/media/${name}`, type };
}

export async function serveMedia(name: string, request: Request): Promise<Response> {
  const ending = name.match(NAME)?.[1];
  const type = Object.entries(TYPES).find(([, value]) => value === ending)?.[0];
  const file = type ? Bun.file(join(FOLDER, name)) : null;
  if (!file || !(await file.exists())) return new Response(null, { status: 404 });
  // A film is asked for in parts, and Safari plays none that comes whole.
  const range = request.headers.get('range')?.match(/^bytes=(\d*)-(\d*)$/u);
  const from = range?.[1] ? Number(range[1]) : range?.[2] ? Math.max(0, file.size - Number(range[2])) : 0;
  const to = range?.[1] && range[2] ? Math.min(Number(range[2]), file.size - 1) : file.size - 1;
  if (range && from > to) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${file.size}` } });
  return new Response(range ? file.slice(from, to + 1) : file, {
    status: range ? 206 : 200,
    headers: {
      ...(range ? { 'Content-Range': `bytes ${from}-${to}/${file.size}` } : {}),
      'Accept-Ranges': 'bytes',
      'Content-Type': type === 'video/quicktime' ? 'video/mp4' : type!,
      'Cache-Control': 'public, max-age=31536000, immutable',
      'Access-Control-Allow-Origin': '*',
      'X-Content-Type-Options': 'nosniff',
      // An SVG can hold a script; opened on its own it must not run one here.
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
