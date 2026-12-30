// The measures of the interface are said once, in packages/ui/src/tokens.css. What was
// written by hand before that is counted here, and there may only be less of it.

import { expect, test } from 'bun:test';

const tokens = await Bun.file('packages/ui/src/tokens.css').text();

/** What says each kind of measure, and which names there are to say it with. Only ever lower a number. */
const BY_HAND = {
  corners: [35, '--radius-…, or .nest for what lies inside something round'],
  letters: [100, '--font-…'],
  room: [215, '--space-…'],
  shadows: [28, '--shadow, --shadow-edge, --shadow-lift'],
  layers: [16, '--z-…'],
  time: [58, '--quick, --base, --slow'],
  lines: [9, '--hair, which is as thin as the screen draws. What has to be thicker is a sign, not a line'],
  colours: [71, '--ink, --page, --line, --accent, and `color-mix` of them. One of the app alone gets a name at the top of styles.css'],
} as const satisfies Record<string, readonly [number, string]>;
type Kind = keyof typeof BY_HAND;

/** Whether what a property is set to is a measure of that kind, written by hand. A line of a pixel, a circle and nothing at all are none. */
const KINDS: Record<Kind, [property: RegExp, value: RegExp]> = {
  corners: [/^border(?:-\w+)*-radius$/u, /(?<![\d.])(?!0px|999px)[\d.]+px/u],
  letters: [/^(?:font|font-size)$/u, /[\d.]+px/u],
  room: [/^(?:padding|margin|gap|row-gap|column-gap)(?:-[\w-]+)?$/u, /(?<![\d.])(?!0px|1px)[\d.]+px/u],
  shadows: [/^box-shadow$/u, /\d/u],
  layers: [/^z-index$/u, /^\d{2,}/u],
  time: [/^(?:transition|animation)(?:-duration)?$/u, /(?<![\w.])(?!0m?s|1ms)[\d.]+m?s\b/u],
  lines: [/^(?:border|outline)(?:-[a-z]+)*$/u, /(?<![\d.])(?:0?\.\d+|1)px (?:solid|dashed|dotted)/u],
  // In a mask black and white are no colours.
  colours: [/^(?!mask)/u, /#[\da-f]{3,8}\b|\b(?:rgb|hsl|oklch)a?\((?!from)/iu],
};
/** Not what is inside a name, such as `var(--line-2)`. */
const plain = (css: string) => css.replaceAll(/\/\*[\s\S]*?\*\//gu, '').replaceAll(/--[\w-]+(?!\s*:|[\w-])/gu, '');
const byHand = (css: string, kind: Kind) => {
  const [property, value] = KINDS[kind];
  return [...plain(css).matchAll(/(?<=[{;\s])([\w-]+):\s*([^;{}]+)/gu)].filter(([, name, said]) => property.test(name!) && value.test(said!)).length;
};

test('what is a measure written by hand', () => {
  const count = (css: string) => (Object.keys(KINDS) as Kind[]).filter((kind) => byHand(`a { ${css} }`, kind));
  expect(count('border-radius: 7px')).toEqual(['corners']);
  expect(count('border-radius: 0 0 8px 8px')).toEqual(['corners']);
  expect(count('font: 450 13px/20px var(--sans)')).toEqual(['letters']);
  expect(count('margin: 0 auto 6px')).toEqual(['room']);
  expect(count('box-shadow: 0 0 0 1px var(--line-2)')).toEqual(['shadows']);
  expect(count('z-index: 70')).toEqual(['layers']);
  expect(count('transition: opacity 140ms var(--ease)')).toEqual(['time']);
  expect(count('border-top: 1px solid var(--line)')).toEqual(['lines']);
  expect(count('border: var(--hair) solid var(--line)')).toEqual([]);
  expect(count('border: 2px solid var(--accent)')).toEqual([]);
  expect(count('color: light-dark(#fff, #161615)')).toEqual(['colours']);
  expect(count('mask-image: linear-gradient(#000, transparent); color: color-mix(in oklab, var(--ink), transparent)')).toEqual([]);
  expect(count('border-radius: 50%; margin: -1px 0; z-index: 2; box-shadow: none')).toEqual([]);
  expect(count('border-radius: var(--radius-s); padding: 0 var(--space-3); font: var(--font-ui); box-shadow: var(--shadow-edge); z-index: var(--z-tip); transition: opacity var(--quick)')).toEqual([]);
});

test('less and less is written by hand', async () => {
  const css = await Bun.file('src/client/styles.css').text();
  for (const kind of Object.keys(BY_HAND) as Kind[]) {
    const [most, instead] = BY_HAND[kind];
    const now = byHand(css, kind);
    if (now > most) throw new Error(`${now} ${kind} are written by hand in styles.css, and there were ${most}. Take one from packages/ui/src/tokens.css: ${instead}`);
  }
});

test('a line between things is one point of the screen', async () => {
  for (const file of ['src/client/styles.css', ...new Bun.Glob('packages/ui/src/*.css').scanSync()]) {
    const css = await Bun.file(file).text();
    expect([file, css.match(/[\d.]+px (?:solid|dashed) var\(--(?:line|line-2|edge)\)/gu)?.filter((line) => !line.startsWith('1.5px')) ?? []]).toEqual([file, []]);
  }
});

test('the parts and their page take everything from the tokens', async () => {
  for (const file of new Bun.Glob('packages/ui/{src,gallery}/**/*.css').scanSync()) {
    const css = await Bun.file(file).text();
    for (const kind of Object.keys(KINDS) as Kind[]) if (kind !== 'colours') expect([file, kind, byHand(css, kind)]).toEqual([file, kind, 0]);
    // They are said in the tokens. Of those in the parts there may only be less.
    if (!file.endsWith('/tokens.css')) expect([file, byHand(css, 'colours')]).toEqual([file, file.endsWith('/parts.css') ? 24 : 0]);
    // What a sheet or an element sets for itself, or has an answer for when the page says nothing, is no token.
    for (const [, name] of css.matchAll(/var\((--[\w-]+)\)/gu)) if (!css.includes(`${name}: `) && !['--round', '--pad'].includes(name!)) expect(tokens).toContain(`  ${name}: `);
  }
});

test('no icon has a size of its own', async () => {
  const sheets = await Promise.all(['src/client/styles.css', 'packages/ui/src/parts.css', 'packages/ui/src/base.css'].map((file) => Bun.file(file).text()));
  const drawn = sheets.flatMap((css) => [...plain(css).matchAll(/([^{}]*\.icon[^{}]*)\{([^{}]*)\}/gu)]);
  expect(drawn.length).toBeGreaterThan(20);
  expect(drawn.filter(([, , said]) => /(?:^|[;\s])(?:width|height):\s*[1-9]/u.test(said!)).map(([, name]) => name!.trim())).toEqual([]);
});

test('a button is given its height, and the rest follows', async () => {
  const rules = [...plain(await Bun.file('src/client/styles.css').text()).matchAll(/([^{}]*)\{([^{}]*)\}/gu)].filter(([, name]) => /\.button(?:-icon)?\)?\s*$/u.test(name!));
  expect(rules.length).toBeGreaterThan(20);
  expect(rules.filter(([, , said]) => /(?:^|[;\s])(?:height|font-size|font|border-radius):/u.test(said!)).map(([, name]) => name!.trim())).toEqual([]);
});

/** The buttons with words that are written one under the other, each on a line of its own: how each is drawn. */
const rowsOf = (code: string) => {
  const rows: { at: number; room: string; kinds: string[] }[] = [];
  for (const [at, line] of code.split('\n').entries()) {
    const found = /^(\s*)(?:\{[^?]*&& )?<Button\b(.*)>[^<>]+<\/Button>\}?$/u.exec(line);
    if (!found) continue;
    const kind = /(?:^|\s)kind=(?:"(\w+)"|(\{[^}]*\}))/u.exec(found[2]!);
    const last = rows.at(-1);
    if (last && last.room === found[1] && last.at + last.kinds.length === at) last.kinds.push(kind?.[1] ?? kind?.[2] ?? 'quiet');
    else rows.push({ at, room: found[1]!, kinds: [kind?.[1] ?? kind?.[2] ?? 'quiet'] });
  }
  return rows.filter(({ kinds }) => kinds.length > 1);
};
const outOfOrder = (code: string) => rowsOf(code).filter(({ kinds }) => kinds.some((kind, i) => i > 0 && kind === kinds[i - 1]) || kinds.slice(0, -1).some((kind) => kind === 'main' || kind === 'danger')).map(({ at, kinds }) => `${at + 1}: ${kinds.join(', ')}`);

test('of what can be done side by side one thing stands out, and stands last', async () => {
  const drawn = (...kinds: string[]) => kinds.map((kind) => `  <Button${kind && ` kind="${kind}"`} onClick={() => go()}>{t('Go')}</Button>`).join('\n');
  expect(outOfOrder(drawn('', 'plain', 'main'))).toEqual([]);
  expect(outOfOrder(drawn('', '', 'plain'))).toEqual(['1: quiet, quiet, plain']);
  expect(outOfOrder(drawn('main', ''))).toEqual(['1: main, quiet']);
  let rows = 0;
  for (const file of [...new Bun.Glob('src/client/**/*.tsx').scanSync(), ...new Bun.Glob('packages/ui/src/*.tsx').scanSync()]) {
    const code = await Bun.file(file).text();
    rows += rowsOf(code).length;
    expect([file, outOfOrder(code)]).toEqual([file, []]);
  }
  expect(rows).toBeGreaterThan(20);
});

test('a button that ⌘↵ presses can say so', async () => {
  // Three that close by it and have no button.
  const bare = ['editor/Fill.tsx', 'editor/HtmlBlock.tsx', 'editor/References.tsx'];
  const byHand: string[] = [];
  for (const file of new Bun.Glob('**/*.tsx').scanSync('src/client')) {
    const code = await Bun.file(`src/client/${file}`).text();
    if (/'Enter' && \(event\.(?:metaKey|ctrlKey)/u.test(code)) byHand.push(file);
    expect([file, code.split('useSends(').length]).toEqual([file, code.split('asKeys={sends.asKeys}').length]);
  }
  expect(byHand.sort()).toEqual(bare);
});

test('room and heights go in steps of 4', () => {
  const all = [...tokens.matchAll(/--((?:space|size|radius)-[\w-]+): (\d+)px/gu)];
  expect(all.length).toBeGreaterThan(15);
  for (const [, name, px] of all) if (name !== 'space-half' && name !== 'radius-full') expect([name, Number(px) % 4]).toEqual([name, 0]);
});

test('the pages a server makes have the same colours', async () => {
  const reader = await Bun.file('packages/core/src/server/reader.ts').text();
  const colour = (css: string, name: string) => css.match(new RegExp(`--${name}:\\s*light-dark\\((#\\w+),\\s*(#\\w+)\\)`, 'u'))!.slice(1);
  for (const name of ['page', 'ink', 'ink-2', 'ink-3']) expect([name, ...colour(reader, name)]).toEqual([name, ...colour(tokens, name)]);
});

test('the parts know nothing of the app', async () => {
  for (const file of new Bun.Glob('packages/ui/src/**/*.{ts,tsx}').scanSync()) {
    const asked = [...(await Bun.file(file).text()).matchAll(/from '([^']+)'/gu)].map(([, from]) => from!);
    expect([file, asked.filter((from) => !/^(?:\.\/[\w.]+|react|react-dom|@floating-ui\/dom)$/u.test(from))]).toEqual([file, []]);
  }
});

test('what the parts are called is drawn in their own sheets', async () => {
  const drawn = (await Promise.all(['base', 'parts'].map((name) => Bun.file(`packages/ui/src/${name}.css`).text()))).join('');
  for (const file of new Bun.Glob('packages/ui/src/*.tsx').scanSync()) {
    const names = [...(await Bun.file(file).text()).matchAll(/className="([^"]+)"/gu)].flatMap(([, all]) => all!.split(' '));
    expect([file, names.filter((name) => !new RegExp(`\\.${name}(?![\\w-])`, 'u').test(drawn))]).toEqual([file, []]);
  }
});
