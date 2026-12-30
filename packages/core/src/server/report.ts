// Hands on what somebody here wrote about a fault. It goes by way of this
// server, so that nobody but it is seen where it arrives.

import { reportFrom } from '../shared/report.ts';
import type { Config } from './config.ts';

const TIMEOUT = 10_000;

/** The status to answer with: 200 once it lies there. */
export async function report(to: Config['reports'], said: unknown): Promise<200 | 400 | 404 | 429 | 502> {
  if (!to) return 404;
  const read = reportFrom(said);
  if (!read) return 400;
  const answer = await fetch(to, { method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': 'Inkstone' }, body: JSON.stringify(read), signal: AbortSignal.timeout(TIMEOUT) })
    .catch((error: unknown) => { console.error('report', error); return null; });
  return answer?.ok ? 200 : answer?.status === 429 ? 429 : 502;
}
