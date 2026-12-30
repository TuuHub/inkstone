// What went wrong here more than once, and can be seen by reading the code. Each of these
// was looked for by hand before, some of them five or six times. What is said to people is in
// copy.test.ts, what a screen looks like in browser/looks.browser.ts, and what there is only
// on purpose in asked.test.ts. What a linter knows by itself is in oxlint.config.ts.

import { expect, test } from 'bun:test';

type Rule = {
  /** Where to look. */
  in: string[];
  not?: string[];
  finds: RegExp;
  /** What went wrong, and what to write in its place. */
  why: string;
  /** How many are left from before. Only ever lower a number. */
  left?: number;
  /** It has to find these, and none of those: a rule that finds nothing any more looks just like one that is kept. */
  bad: string[];
  good: string[];
};

const APP = ['src/client/**/*.{ts,tsx}', 'packages/{ui,widgets,tiptap}/src/**/*.{ts,tsx}'];
const SHEETS = ['src/client/**/*.css', 'packages/{ui,widgets,theme}/**/*.css', 'demo/**/*.css'];

const RULES: Record<string, Rule> = {
  'the browser’s own tip': {
    in: APP,
    finds: /<(?!iframe\b)[a-z][\w-]*\b(?:[^<>]|=>|<(?=[\s=]))*?\stitle=/gu,
    why: 'It comes late, looks like nothing else here and a finger never sees it. Use `tip()` or `signOf()`, and `data-whole` for a name that may be cut off.',
    bad: ['<button type="button" title={t(\'Undo\')}>', '<span\n  onClick={() => go()}\n  title="x">'],
    good: ['<iframe title="Preview" />', '<SetRow title={t(\'Theme\')}>', '<button {...tip(t(\'Undo\'))}><Dialog title="x" />'],
  },
  'a button that copies by itself': {
    in: ['src/client/**/*.tsx', 'packages/{ui,widgets,tiptap}/src/**/*.tsx'],
    finds: /onClick=\{(?:(?!\/>|<[A-Za-z/])[\s\S]){0,600}?clipboard\.writeText/gu,
    why: 'A line at the bottom of the page is missed there, and lies in the dark under a dialog. `CopyButton` of packages/ui says on the button itself that it was copied.',
    // Calling an agent over says at length what to do next, and a page of the manual has one for all its code until the app is there.
    left: 2,
    bad: ['<Button onClick={() => {\n  void navigator.clipboard.writeText(link);\n}} />', '<Button icon="copy" onClick={() => void navigator.clipboard.writeText(link)} />'],
    good: ['<CopyButton text={link} />', '<Button onClick={() => go()} />\nnavigator.clipboard.writeText(link)', 'const copy = () => navigator.clipboard.writeText(prompt());'],
  },
  'the browser’s own calendar': {
    in: APP,
    finds: /type="(?:date|time|datetime-local|month|week)"/gu,
    why: 'Each browser draws another one, in its own language. Use `Calendar` or `WhenField` of packages/ui.',
    bad: ['<input type="datetime-local" />'],
    good: ['<input type="text" />'],
  },
  'the browser’s own smooth scrolling': {
    in: APP,
    finds: /behavior: 'smooth'/gu,
    why: 'It misses its aim when the text grows on the way, and stops when somebody else scrolls. Use `glide` or `glideTo` of src/client/scroll.ts.',
    left: 1,
    bad: ['element.scrollTo({ top: 0, behavior: \'smooth\' })'],
    good: ['element.scrollTo({ top: 0 })', 'glideTo(element)'],
  },
  'a listener of its own for scrolling': {
    in: ['src/client/**/*.{ts,tsx}'],
    not: ['src/client/scroll.ts'],
    finds: /addEventListener\('scroll'/gu,
    why: 'What reads a measure on each of them makes the page jerk. `onScroll` of src/client/scroll.ts asks once a frame.',
    left: 3,
    bad: ['window.addEventListener(\'scroll\', place)'],
    good: ['onScroll(node, place)'],
  },
  'a shortcut read while the module loads': {
    in: APP,
    finds: /^(?:export )?const (?:(?!=>)[^;])*?\bKEYS\./gmu,
    why: 'The reader’s own shortcuts are not there yet, so it shows the first ones for good. Read it where it is drawn.',
    bad: ['const LIST = [\n  { keys: KEYS.save },\n];'],
    good: ['const list = () => [KEYS.save];', 'function Row() {\n  const keys = KEYS.save;\n}'],
  },
  'the focus given a frame late': {
    in: ['src/client/**/*.{ts,tsx}'],
    finds: /\.commands\.focus\(\)/gu,
    why: 'Tiptap waits a frame, and what is typed in between goes elsewhere. `editor.view.focus()` does it at once.',
    left: 6,
    bad: ['editor.commands.focus();'],
    good: ['editor.view.focus();', 'editor.commands.focus(\'end\')'],
  },
  'languages in one `:lang()`': {
    in: SHEETS,
    finds: /:lang\([^)]*,/gu,
    why: 'Chrome does not know it, and drops the whole rule. Write `:is(:lang(zh), :lang(ja))`.',
    bad: ['p:lang(zh, ja) { }'],
    good: ['p:is(:lang(zh), :lang(ja)) { }'],
  },
  'an easing drawn with `linear()`': {
    in: SHEETS,
    finds: /(?<![\w-])linear\(/gu,
    why: 'Safari moves what has one on its main thread, and it jerks. `sprung` of packages/ui makes keyframes instead.',
    bad: ['a { transition: opacity 1s linear(0, 0.5, 1) }'],
    good: ['a { background: linear-gradient(red, blue) }', 'a { transition: opacity 1s linear }'],
  },
  'the height of the screen': {
    in: ['src/client/**/*.css'],
    // `:root` says what they are, and after a comma it is the answer where that is not known.
    finds: /(?<!--[\w-]+:[^;{}]*|var\(--[\w-]+,[^;{}]*)(?:\b100d?vh\b|env\(safe-area-inset-bottom)/gu,
    why: 'With the keyboard open, an iPhone’s are not true. Use `--tall`, `--room` and `--foot`.',
    left: 3,
    bad: ['a { height: 100dvh }', 'a { bottom: env(safe-area-inset-bottom) }'],
    good: [':root { --foot: env(safe-area-inset-bottom) }', 'a { height: var(--tall, 100dvh) }', 'a { max-height: 60dvh }'],
  },
  'how lines are broken': {
    in: ['src/client/**/*.css'],
    finds: /text-wrap(?:-style)?: (?:balance|pretty)/gu,
    why: 'Even lines are right for one language and wrong for another: Chinese ends far from the edge. packages/ui/src/base.css sets it by language.',
    left: 11,
    bad: ['h1 { text-wrap: balance }'],
    good: ['h1 { text-wrap: nowrap }'],
  },
  'Chinese between Regular and Medium': {
    in: ['packages/{widgets,theme}/**/*.css', 'demo/**/*.css'],
    finds: /font-weight: 4(?!00)\d\d\b|(?<=font: )4(?!00)\d\d\b/gu,
    why: 'Chrome draws PingFang in Medium for anything over 400, so all of the text looks bold. Only the app’s own letters know better.',
    bad: ['p { font-weight: 420 }', 'p { font: 450 13px/20px serif }'],
    good: ['p { font-weight: 400 }', 'p { font: 500 13px/20px serif }'],
  },
  'a row copied by the order of its columns': {
    in: ['packages/core/src/**/*.ts'],
    finds: /INSERT (?:OR \w+ )?INTO [\w.]+ SELECT/gu,
    why: 'A library that was updated has them in another order than a new one. Name the columns on both sides.',
    left: 3,
    bad: ['INSERT OR IGNORE INTO ways SELECT * FROM old.ways'],
    good: ['INSERT INTO ways (id, person) SELECT id, person FROM old.ways'],
  },
  'a request that may go into the server’s own network': {
    in: ['packages/core/src/server/**/*.ts'],
    not: ['packages/core/src/server/{face,hooks}.ts'],
    finds: /(?<![\w.])fetch\((?!request\b|c\.req)/gu,
    why: 'An address somebody typed goes through `fetchOut`, `askOut` or `sendOut`, which look where it leads. Where yours is fixed, or `leadsOut` saw it before it was kept, say so in the pull request and raise the number.',
    left: 21,
    bad: ['const page = await fetch(address)'],
    good: ['await fetchOut(address)', 'app.fetch(request)'],
  },
  'a cover that is cut': {
    in: ['{src,packages}/**/*.css', 'packages/core/src/server/**/*.ts'],
    finds: /(?<![\w-])\.cover\b[^{}]*\bimg\b[^{}]*\{[^}]*(?:object-fit:\s*cover|aspect-ratio:\s*\d)/gu,
    why: 'A cover is shown whole, as it was made. Whoever wants less of it presses Crop. A row in a list may show a part, under another name.',
    bad: ['.cover img { width: 100%; aspect-ratio: 2.35; }', '.prose .cover img{display:block;object-fit:cover}'],
    good: ['.cover img { aspect-ratio: var(--shape); object-fit: contain; }', '.entry-cover { object-fit: cover; }', '.hover-cover img { object-fit: cover; }'],
  },
  'what a merge left behind': {
    in: ['{src,packages,demo,tests}/**/*.{ts,tsx,css,md,json}', '*.{md,json}'],
    not: ['**/node_modules/**'],
    finds: /^(?:<{7}|>{7}) /gmu,
    why: 'A sheet with these in it is read on without a word, and loses the rule after them.',
    bad: ['<<<<<<< HEAD\n'],
    good: ['a << 7'],
  },
  'a change put together after it was made': {
    in: ['packages/*/src/**/*.{ts,tsx}', 'src/**/*.{ts,tsx}'],
    // Where two are compared after they were apart. What was thrown out unseen is put by before.
    not: ['src/client/sync/sync.ts'],
    finds: /encodeStateAsUpdate\((?:[^(),]|\((?:[^()]|\([^()]*\))*\))*,/gu,
    why: 'It says of all that is gone from the text that it was taken out by this one, also of words nobody has read yet, and they are lost without a word. Use `changeIn` of packages/merge.',
    bad: ['Y.encodeStateAsUpdate(doc, before)', 'write(body, Y.encodeStateAsUpdate(this.without(post, body)!, now), by)'],
    good: ['listen({ data: Y.encodeStateAsUpdate(doc), all: true })', 'changeIn(doc, () => write(doc, next))'],
  },
  'an image that takes something from beside node_modules': {
    in: ['Dockerfile', '*/Dockerfile'],
    finds: /^COPY --from=build (?:--\S+ )*\/(?:app\/)?[^/\s]+ /gmu,
    why: 'Docker reads the whole folder that a thing stands in and keeps the list in memory: beside node_modules that was 50 MB for each build on a server. Move it to /made first.',
    bad: ['COPY --from=build /app/dist dist', 'COPY --from=build --chown=bun:bun /data /data'],
    good: ['COPY --from=build /made/dist dist', 'COPY --from=build /app/build/previews .', 'COPY --from=drives / /usr/local/'],
  },
};

/** Comments say what not to do, and are none of it. The lines stay where they are. */
const bare = (code: string) => code.replaceAll(/(?<=^|[\s{(,;])\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gmu, (said) => said.replaceAll(/[^\n]/gu, ' '));

async function found({ in: places, not = [], finds }: Rule): Promise<string[]> {
  const files = [...new Set(places.flatMap((place) => [...new Bun.Glob(place).scanSync()]))].filter((file) => !/node_modules|\/dist\//u.test(file) && !not.some((one) => new Bun.Glob(one).match(file))).toSorted();
  if (!files.length) throw new Error(`There is no file at ${places.join(', ')} any more`);
  const all = await Promise.all(files.map(async (file) => {
    const code = bare(await Bun.file(file).text());
    return [...code.matchAll(finds)].map(({ index, 0: said }) => `${file}:${code.slice(0, index + said.length).split('\n').length}`);
  }));
  return all.flat();
}

for (const [name, rule] of Object.entries(RULES)) {
  test(`${name} is found`, () => {
    for (const code of rule.bad) expect([code, bare(code).match(rule.finds)?.length ?? 0]).toEqual([code, 1]);
    for (const code of rule.good) expect([code, bare(code).match(rule.finds)]).toEqual([code, null]);
  });
  test(`${name} is not used`, async () => {
    const { left = 0, why } = rule;
    const now = await found(rule);
    if (now.length > left) throw new Error(`${name}: ${now.length}, and there ${left === 1 ? 'was' : 'were'} ${left}. ${why}\n  ${now.join('\n  ')}`);
  });
}

test('no two of these files listen at one port', async () => {
  const taken = new Map<string, string[]>();
  for (const file of [...new Bun.Glob('tests/*.test.ts').scanSync()].toSorted()) {
    for (const [, port] of (await Bun.file(file).text()).matchAll(/^const port = (\d{4});/gmu)) taken.set(port!, [...taken.get(port!) ?? [], file]);
  }
  // `PORT: '0'` takes a free one, as in tests/may-grants.test.ts.
  expect([...taken].filter(([, files]) => files.length > 1)).toEqual([]);
});
