// Pictures and sound that belong to posts. Named after their own content, so an
// address never changes meaning and the same file is kept once.

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';

import { DATA } from './db.ts';

const TYPES: Record<string, string> = {
  'image/webp': 'webp', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/avif': 'avif', 'image/svg+xml': 'svg',
  'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'video/mp4': 'mp4', 'video/webm': 'webm',
};
export const MEDIA_LIMIT = 50 * 1024 * 1024;
const FOLDER = join(DATA, 'media');
const NAME = /^[a-f0-9]{32}\.(\w+)$/u;

export async function keepMedia(request: Request): Promise<{ url: string } | { error: string; status: number }> {
  const type = request.headers.get('content-type')?.split(';')[0]?.trim() ?? '';
  const ending = TYPES[type];
  if (!ending) return { error: 'type', status: 415 };
  const bytes = await request.arrayBuffer();
  if (!bytes.byteLength || bytes.byteLength > MEDIA_LIMIT) return { error: 'size', status: 413 };
  const name = `${new Bun.CryptoHasher('sha256').update(bytes).digest('hex').slice(0, 32)}.${ending}`;
  mkdirSync(FOLDER, { recursive: true });
  const file = Bun.file(join(FOLDER, name));
  if (!(await file.exists())) await Bun.write(file, bytes);
  return { url: `/media/${name}` };
}

export async function serveMedia(name: string): Promise<Response> {
  const ending = name.match(NAME)?.[1];
  const type = Object.entries(TYPES).find(([, value]) => value === ending)?.[0];
  const file = type ? Bun.file(join(FOLDER, name)) : null;
  if (!file || !(await file.exists())) return new Response(null, { status: 404 });
  return new Response(file, {
    headers: {
      'Content-Type': type!,
      'Cache-Control': 'public, max-age=31536000, immutable',
      'Access-Control-Allow-Origin': '*',
      'X-Content-Type-Options': 'nosniff',
      // An SVG can hold a script; opened on its own it must not run one here.
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
