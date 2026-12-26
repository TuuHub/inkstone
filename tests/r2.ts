// R2 and the two streams of Cloudflare's that are used with it, in memory: the bucket of edge.ts, the mock
// that the other tests of the edge have, by itself.

import { Bucket, Fixed } from './edge.ts';

(globalThis as Record<string, unknown>).FixedLengthStream = Fixed;
export { Bucket as FakeR2 };
