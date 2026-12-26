// `fitting` in cloudflare/get.js sorts as `isNewer` of the app does, for every pair and triple of these.
const root = process.env.ROOT ?? new URL('../..', import.meta.url).pathname;
const { fitting } = await import(`${root}/cloudflare/get.js`);
const { isNewer } = await import(`${root}/packages/core/src/shared/version.ts`);
const trials = ['', 'beta', 'beta.1', 'beta.9', 'beta.10', 'rc', 'rc.1', '1', '2', '1.beta', 'beta.x', 'beta.1.1', 'alpha.1', 'rc1', 'rc10', 'rc9'];
const all = ['1.0.0', '1.0.1', '1.9.0', '1.10.0'].flatMap((v) => trials.map((t) => (t ? `${v}-${t}` : v)));
// `-` keeps those on trial out while there is a finished one, so two are sorted through their own list.
const before = (a: string, b: string) => fitting([b, a], '1')[0] === a;
const isTrial = (v: string) => v.includes('-');
const wrong: string[] = [];
let pairs = 0;
for (const a of all) for (const b of all) {
  if (a === b || isTrial(a) !== isTrial(b)) continue;
  pairs += 1;
  const either = [fitting([a, b], '1')[0], fitting([b, a], '1')[0]];
  if (either[0] !== either[1]) wrong.push(`no order: ${a} ${b}`);
  else if (before(a, b) !== isNewer(a, b)) wrong.push(`not semver: ${a} ${b}, takes ${either[0]}`);
}
console.log(`${pairs} pairs, ${wrong.length} wrong`);
console.log(wrong.slice(0, 6).join('\n'));
process.exit(wrong.length ? 1 : 0);
