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
  lint: {
    ignorePatterns: [
      // Has packages of its own, and `astro check`.
      'packages/theme/**',
    ],
    options: { typeAware: true },
    rules: {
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
    },
    overrides: [
      // It reads a file of its own that has comments in it.
      { files: ['cloudflare/get.js'], rules: { 'typescript/no-implied-eval': 'off' } },
      { files: ['**/tests/**'], rules: { 'typescript/no-implied-eval': 'off', 'typescript/require-array-sort-compare': 'off', 'typescript/no-this-alias': 'off', 'typescript/restrict-template-expressions': 'off' } },
    ],
  },
  plugins: [react(), later, files, scaled, face],
  build: {
    target: 'es2023', cssTarget: ['chrome125', 'safari18', 'firefox128'], assetsInlineLimit: 0, chunkSizeWarningLimit: 900,
    rollupOptions: {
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
