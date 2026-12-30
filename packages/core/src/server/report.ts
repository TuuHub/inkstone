// Hands on what somebody here wrote about a fault. It goes by way of this
// server, so that nobody but it is seen where it arrives.

import { reportFrom } from '../shared/report.ts';
import type { Config } from './config.ts';
import type { House } from './app.ts';

const TIMEOUT = 10_000;

/** The status to answer with: 200 once it lies there. */
export async function report(to: Config['reports'], said: unknown): Promise<200 | 400 | 404 | 429 | 502> {
  if (!to) return 404;
  const read = reportFrom(said);
  // It becomes public, so it takes their word for that, every time.
  if (!read || (said as { agreed?: unknown }).agreed !== true) return 400;
  const answer = await fetch(to, { method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': 'Inkstone' }, body: JSON.stringify({ ...read, agreed: true }), signal: AbortSignal.timeout(TIMEOUT) })
    .catch((error: unknown) => { console.error('report', error); return null; });
  return answer?.ok ? 200 : answer?.status === 429 ? 429 : 502;
}

/** How this server runs, for its owner to put into a report: of which kind everything is, and no name or address of anything. */
export function runsOn({ config, files, atEdge }: Pick<House, 'config' | 'files' | 'atEdge'>): string {
  if (config.demo) return 'The public demo';
  const kept = { disk: 'files on disk', bucket: 'files in a bucket', r2: 'files in R2' }[files.kept];
  if (atEdge) return `Cloudflare, ${kept}`;
  const { platform, arch } = process;
  return [config.image ? 'Docker' : 'Without Docker', `${platform} ${arch}`, `Bun ${Bun.version}`, config.origin.startsWith('https:') ? 'HTTPS' : 'HTTP', kept].join(', ');
}
