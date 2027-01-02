import { defineConfig } from 'oxlint';

// Only what may be a mistake. How the code looks is up to who writes it, so nothing is formatted.
export default defineConfig({
  // These have packages of their own. `astro check` looks at the theme, the kit at what is for Astro,
  // and the film with these same rules once its packages are there: `bun run check` in film/ sets FILM.
  ignorePatterns: ['packages/theme/**', 'packages/astro/**', ...(process.env.FILM ? [] : ['film/**'])],
  jsPlugins: ['./tests/layout-lint.mjs'],
  plugins: ['oxc', 'typescript', 'unicorn', 'react', 'jsx-a11y', 'import', 'promise'],
  options: { typeAware: true, typeCheck: true },
  rules: {
    'layout/effect-inputs': 'error', 'layout/height-feedback': 'error',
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
    // What a browser runs: a warning or an error stands in the log people can send, and anything else was forgotten there.
    { files: ['src/client/**', 'packages/*/src/**'], rules: { 'no-console': ['error', { allow: ['warn', 'error'] }] } },
    // A command answers there.
    { files: ['packages/typst/src/bin.ts'], rules: { 'no-console': 'off' } },
    // It reads a file of its own that has comments in it.
    { files: ['cloudflare/get.js'], rules: { 'typescript/no-implied-eval': 'off' } },
    { files: ['**/tests/**'], rules: { 'typescript/no-implied-eval': 'off', 'typescript/require-array-sort-compare': 'off', 'typescript/no-this-alias': 'off', 'typescript/restrict-template-expressions': 'off' } },
    // Playwright's `use` is no hook, and what the router calls `component` is one.
    { files: ['tests/browser/**', 'src/client/App.tsx'], rules: { 'react/rules-of-hooks': 'off' } },
    // The tools of the models look for names by themselves.
    { files: ['tests/model/**'], rules: { 'no-unused-vars': 'off' } },
  ],
});
