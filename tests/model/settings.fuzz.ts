// Every shape of CONFIG and of the environment that is listed here, one at a time and then mixed at random.
import { probe } from './settings.world.ts';

console.error = () => undefined;
const odd: unknown[] = [null, 0, 5, true, false, '', 'x', '(', [], [1], [null], {}, { a: 1 }, { post: 5 }];
const source = { key: 'bili', label: 'B', address: 'b', lookup: 'https://x/{id}' };
const cases = new Map<string, Record<string, unknown>>();
for (const text of ['{', 'nul', "{'a':1}", '{}x', '', 'null', '5', '"s"', '[]', 'true']) cases.set(`CONFIG string ${JSON.stringify(text)}`, { CONFIG: text });
for (const value of odd) cases.set(`CONFIG value ${JSON.stringify(value)}`, { CONFIG: value });
for (const key of ['directives', 'code', 'preview', 'draft', 'songSources', 'site']) for (const value of odd) cases.set(`CONFIG.${key}=${JSON.stringify(value)}`, { CONFIG: { [key]: value } });
for (const [name, value] of [['bad regex', { ...source, address: '(' }], ['no address', { ...source, address: undefined }], ['number address', { ...source, address: 5 }], ['number key', { ...source, key: 5 }], ['no lookup', { key: 'b', label: 'B', address: 'b' }], ['good', source]] as const) cases.set(`songSources[0] ${name}`, { CONFIG: { songSources: [value] } });
const keys = ['UNSPLASH_ACCESS_KEY', 'UNSPLASH_ACCESS_KEY_BASE64', 'UNSPLASH_ADDRESS', 'ASK_URL', 'ASK_KEY', 'ASK_MODEL', 'SITE_HOOK', 'SITE_TOKEN', 'S3_ENDPOINT', 'UPDATES', 'SPEECH_GEMINI_URL', 'SPEECH_OPENAI_URL', 'SPEECH_INSIDE', 'LINK_KEY', 'ORIGIN', 'PORT'];
const S3 = { S3_ENDPOINT: 'https://s3.example.com', S3_BUCKET: 'bkt', S3_ACCESS_KEY_ID: 'k', S3_SECRET_ACCESS_KEY: 's' };
// A variable of type JSON at Cloudflare comes as what it holds, not as a string.
for (const key of keys) for (const value of odd) cases.set(`${key}=${JSON.stringify(value)}`, { [key]: value });
for (const key of ['S3_ENDPOINT', 'S3_BUCKET', 'S3_REGION', 'S3_PREFIX', 'S3_ACCESS_KEY_ID', 'S3_SECRET_ACCESS_KEY', 'S3_PUBLIC_URL']) for (const value of [...odd, '::', 'ftp://x', 'https://a b', '..']) cases.set(`${key}=${JSON.stringify(value)} with a bucket`, { ...S3, [key]: value });

const found = new Map<string, string[]>();
const note = (how: string, name: string) => { if (how !== 'runs' && how !== 'says') found.set(how, [...found.get(how) ?? [], name]); };
for (const [name, env] of cases) note(await probe(env), name);
// Mixed: a few at a time, from a fixed seed.
let seed = 7;
const next = (n: number) => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) >>> 16) % n;
const all = [...cases.values()];
const RANDOM = Number(process.env.RANDOM_RUNS ?? 300);
for (let run = 0; run < RANDOM; run += 1) {
  const env = Object.assign({}, all[next(all.length)], all[next(all.length)], all[next(all.length)]);
  note(await probe(env), `random ${run}: ${JSON.stringify(env)}`);
}
console.log(`${cases.size} listed cases and ${RANDOM} mixed; ${found.size} ways out, ${[...found.values()].flat().length} inputs`);
for (const [how, names] of found) console.log(`${names.length}\t${how}\n\t\te.g. ${names.slice(0, 5).join(' | ')}`);
process.exit(found.size ? 1 : 0);
