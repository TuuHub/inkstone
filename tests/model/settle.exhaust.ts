// `settled` in cloudflare/get.js over configs put together at random: which of the keys of yours stay, give way or are said to.
const root = process.env.ROOT ?? new URL('../..', import.meta.url).pathname;
const { settled } = await import(`${root}/cloudflare/get.js`);
const INK = { name: 'INKSTONE', class_name: 'Inkstone' };
// What a release holds, as src/parts/edge.ts makes it from wrangler.jsonc.
const its = { main: 'edge.js', compatibility_date: '2026-12-01', compatibility_flags: ['nodejs_compat'], assets: { directory: 'dist' }, durable_objects: { bindings: [INK] }, migrations: [{ tag: 'v1' }], observability: { enabled: true }, no_bundle: true, find_additional_modules: false };
const values: Record<string, unknown[]> = {
  name: ['x'], keep_vars: [true, false], vars: [{ CONFIG: {} }, { INKSTONE_VERSION: '9' }], r2_buckets: [[{ binding: 'MEDIA' }]], routes: [['a']], kv_namespaces: [[{ binding: 'K' }]],
  compatibility_date: ['2026-12-01', '2020-01-01'], compatibility_flags: [['mine']], assets: [{ directory: 'mine' }], migrations: [[{ tag: 'mine' }]], main: ['app/edge.js'], observability: [{ enabled: false }],
  durable_objects: [{ bindings: [INK] }, { bindings: [{ name: 'MINE', class_name: 'M' }] }, { bindings: [INK, { name: 'MINE', class_name: 'M' }] }, { bindings: [{ name: 'INKSTONE', class_name: 'Other' }] }],
};
let seed = 3;
const next = (n: number) => ((seed = (Math.imul(seed, 1103515245) + 12345) >>> 0) >>> 16) % n;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const broke = new Map<string, string>();
const gaveWay = new Set<string>();
for (let run = 0; run < 20_000; run += 1) {
  const yours: any = {};
  for (const [key, of] of Object.entries(values)) if (next(2)) yours[key] = of[next(of.length)];
  const { config, dropped } = settled(yours, its, '1') as { config: any; dropped: string[] };
  const note = (rule: string) => { if (!broke.has(rule)) broke.set(rule, JSON.stringify(yours)); };
  for (const [key, value] of Object.entries(yours)) {
    if (key === 'vars') { for (const [name, one] of Object.entries(value as object)) if (name !== 'INKSTONE_VERSION' && !same(config.vars[name], one)) note('a-variable-of-yours-is-lost'); continue; }
    if (key === 'durable_objects') { for (const one of (value as any).bindings) if (one.name !== 'INKSTONE' && !config.durable_objects.bindings.some((other: unknown) => same(other, one))) note('a-binding-of-yours-is-lost'); }
    else if (key === 'observability' && !same(config[key], value)) note('what-you-observe-is-lost');
    else if (!same(config[key], value) && key !== 'main') { gaveWay.add(key); if (!dropped.includes(key)) note('nothing-is-dropped-unsaid'); }
  }
  for (const [key, value] of Object.entries(its)) if (!['observability', 'durable_objects'].includes(key) && !same(config[key], value)) note('what-the-version-needs-stands');
  if (!config.durable_objects.bindings.some((one: unknown) => same(one, INK))) note('what-the-version-needs-stands');
}
console.log(`20000 configs; gave way and said: ${[...gaveWay].sort()}; ${broke.size} rules broken`);
for (const [rule, yours] of broke) console.log(`${rule}: ${yours}`);
process.exit(broke.size ? 1 : 0);
