import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vite-plus';

const server = `http://localhost:${process.env.PORT ?? 4680}`;

/**
 * Names what is loaded later in the page, so that it is kept before an update takes it off the server, and for when there is no network.
 * `keepApp` fetches it. The browser does not do it by itself (`prefetch`): Cloudflare answers that with 503 for what it does not hold yet.
 */
const later: Plugin = {
  name: 'later',
  transformIndexHtml: { order: 'post', handler: (_, { bundle }) => Object.values(bundle ?? {})
    .filter((file) => (file.type === 'chunk' ? !file.isEntry : file.fileName.endsWith('.js')))
    .map(({ fileName }) => ({ tag: 'link', attrs: { rel: 'later', href: `/${fileName}` }, injectTo: 'head' as const })) },
};

/**
 * Every size of letters in the interface goes by `--type`, which is larger or smaller where somebody
 * wants it so. Said in one place, so that the styles can say what they mean. Texts have sizes of their own.
 * However small somebody wants them, letters stay as large as Apple's smallest.
 */
const LEAST = 11;
const typed = (name: string, value: string): string => {
  // In a `font` the letters come first, and what is after them is the height of a line.
  let letters = name !== 'line-height';
  return value.replaceAll(/([\d.]+)px/gu, (_, px: string) => {
    const size = `calc(${px}px * var(--type))`;
    const held = letters && Number(px) >= LEAST;
    letters = false;
    return held ? `max(${LEAST}px, ${size})` : size;
  });
};
export const scaled: Plugin = {
  name: 'scaled',
  enforce: 'pre',
  transform: (code, id) => (id.split('?')[0]!.endsWith('/client/styles.css')
    ? code.replaceAll(/(?<=[\s{;])(font|font-size|line-height):([^;{}]*\dpx[^;{}]*);/gu, (all, name: string, value: string) => (/calc|!important/u.test(value) ? all : `${name}:${typed(name, value)};`))
    : undefined),
};

/** All of it by name, for a device that is to work without a network (`src/client/sync/offline.ts`). */
const files: Plugin = {
  name: 'files',
  // After what is empty has been left out.
  generateBundle: { order: 'post', handler(_, bundle) {
    const names = Object.keys(bundle).filter((name) => name.startsWith('assets/')).map((name) => `/${name}`);
    this.emitFile({ type: 'asset', fileName: 'files.json', source: JSON.stringify([...names, '/theme.js', '/icon.svg', '/icon-180.png', '/icon-512.png', '/app.webmanifest']) });
  } },
};

/** The face of every page is asked for with it: words that change their face after they are there jump. */
const face: Plugin = {
  name: 'face',
  transformIndexHtml: { order: 'post', handler: (_, { bundle }) => Object.keys(bundle ?? {})
    .filter((name) => /inter-latin-wght-normal-[\w-]+\.woff2$/u.test(name))
    .map((name) => ({ tag: 'link', attrs: { rel: 'preload', as: 'font', type: 'font/woff2', crossorigin: true, href: `/${name}` }, injectTo: 'head-prepend' as const })) },
};

export default defineConfig({
  // Only what may be a mistake. How the code looks is up to who writes it, so nothing is formatted.
  check: { fmt: false },
  // `bunx vp staged` looks only at what is to be committed.
  staged: { '*.{ts,tsx,js}': 'vp check --deny-warnings --no-error-on-unmatched-pattern' },
  // `vp run ready` does what CI asks of the code, and leaves out what nothing has changed for since.
  run: { tasks: {
    page: 'vp build',
    beside: { command: ['bun src/parts/build.ts', 'bun src/parts/letters.ts', 'bun src/parts/licences.ts'], dependsOn: ['page'] },
    ready: { command: 'vp check --deny-warnings', dependsOn: ['beside'] },
  } },
  lint: {
    // Both have packages of their own. `astro check` looks at the one, and the kit at the other.
    ignorePatterns: ['packages/theme/**', 'packages/astro/**'],
    plugins: ['oxc', 'typescript', 'unicorn', 'react', 'jsx-a11y', 'import', 'promise'],
    options: { typeAware: true, typeCheck: true },
    rules: {
      'array-callback-return': 'error',
      'no-constructor-return': 'error',
      'no-self-compare': 'error',
      'no-unreachable-loop': 'error',
      'import/no-self-import': 'error',
      'promise/no-return-in-finally': 'error',
      'react/rules-of-hooks': 'error',
      'typescript/no-misused-promises': 'error',
      'typescript/only-throw-error': 'error',
      'typescript/return-await': ['error', 'error-handling-correctness-only'],

      'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_$', ignoreRestSiblings: true }],
      // Control characters are looked for on purpose.
      'no-control-regex': 'off',
      // `this.timer ||= …` reads it too, which the rule does not see.
      'no-unused-private-class-members': 'off',
      // A copy is gone through where the first is changed on the way.
      'unicorn/no-useless-spread': 'off',
      'unicorn/no-new-array': 'off',
      'unicorn/no-thenable': 'off',
      'unicorn/prefer-string-starts-ends-with': 'off',
      // Letters are counted as code points on purpose.
      'typescript/no-misused-spread': 'off',
      'typescript/no-base-to-string': 'off',
      'typescript/unbound-method': 'off',
      // `'gone' | string` tells a reader more than `string`.
      'typescript/no-redundant-type-constituents': 'off',
      // `void row.offsetWidth` has the browser lay the page out.
      'typescript/no-meaningless-void-operator': 'off',
      // `await null` lets others go first.
      'unicorn/no-unnecessary-await': 'off',
      // Some of what is called one after another answers at once, and some later.
      'typescript/await-thenable': 'off',

      // `then` of ours takes three things, and `resolve` and `done` are not Node's.
      'promise/valid-params': 'off',
      'promise/no-callback-in-promise': 'off',
      'promise/no-multiple-resolved': 'off',
      // Where an effect does not name all it uses. Each of the 25 places would have to be tried first.
      'react/exhaustive-deps': 'off',
      // For the React Compiler, which is not used here.
      'react/immutability': 'off', 'react/memo-dependencies': 'off', 'react/preserve-manual-memoization': 'off', 'react/purity': 'off', 'react/refs': 'off', 'react/set-state-in-effect': 'off', 'react/use-memo': 'off', 'react/hooks': 'off', 'react/exhaustive-effect-dependencies': 'off',
      // A pair of a name and an element, and not a list of elements.
      'react/jsx-key': 'off',
      // What these guess from one tag, tests/browser/access.browser.ts asks of the page itself.
      'jsx-a11y/alt-text': 'off', 'jsx-a11y/anchor-has-content': 'off', 'jsx-a11y/click-events-have-key-events': 'off', 'jsx-a11y/control-has-associated-label': 'off', 'jsx-a11y/interactive-supports-focus': 'off', 'jsx-a11y/media-has-caption': 'off', 'jsx-a11y/no-autofocus': 'off', 'jsx-a11y/no-noninteractive-element-interactions': 'off', 'jsx-a11y/no-noninteractive-element-to-interactive-role': 'off', 'jsx-a11y/no-noninteractive-tabindex': 'off', 'jsx-a11y/no-static-element-interactions': 'off', 'jsx-a11y/prefer-tag-over-role': 'off',
    },
    overrides: [
      // It reads a file of its own that has comments in it.
      { files: ['cloudflare/get.js'], rules: { 'typescript/no-implied-eval': 'off' } },
      { files: ['**/tests/**'], rules: { 'typescript/no-implied-eval': 'off', 'typescript/require-array-sort-compare': 'off', 'typescript/no-this-alias': 'off', 'typescript/restrict-template-expressions': 'off' } },
      // Playwright's `use` is no hook, and what the router calls `component` is one.
      { files: ['tests/browser/**', 'src/client/App.tsx'], rules: { 'react/rules-of-hooks': 'off' } },
      // The tools of the models look for names by themselves.
      { files: ['tests/model/**'], rules: { 'no-unused-vars': 'off' } },
    ],
  },
  plugins: [react(), later, files, scaled, face],
  build: {
    target: 'es2023', cssTarget: ['chrome125', 'safari18', 'firefox128'], assetsInlineLimit: 0, chunkSizeWarningLimit: 900,
    rolldownOptions: {
      // The reader's faces keep their names, since no page of the build speaks of them.
      input: { index: 'index.html', ...Object.fromEntries(['sans', 'serif', 'kai', 'maths'].map((face) => [`face-${face}`, `src/client/fonts/reader/${face}.css`])) },
      output: { assetFileNames: ({ names }) => (/^face-\w+\.css$/u.test(names[0] ?? '') ? 'faces/[name][extname]' : 'assets/[name]-[hash][extname]') },
    },
  },
  server: {
    port: 4681,
    // Behind a tunnel the page has another name; the server checks who comes in.
    allowedHosts: true,
    proxy: {
      ...Object.fromEntries(['/api', '/mcp', '/v1', '/takeout', '/media', '/widget', '/read', '/app.webmanifest'].map((path) => [path, server])),
      '/sync': { target: server.replace('http', 'ws'), ws: true },
    },
  },
});
