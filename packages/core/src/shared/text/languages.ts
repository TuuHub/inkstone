// The languages code can be written in here, by the names people give them.
// On its own, as the grammars are large: see code.ts.

const NAMES: [id: string, name: string, ...also: string[]][] = [
  ['bash', 'Shell', 'sh', 'shell', 'zsh', 'console', 'shellscript'], ['c', 'C', 'h'], ['cpp', 'C++', 'c++', 'cc', 'hpp'], ['csharp', 'C#', 'cs', 'c#'],
  ['css', 'CSS'], ['dart', 'Dart'], ['diff', 'Diff', 'patch'], ['dockerfile', 'Dockerfile', 'docker'], ['elixir', 'Elixir', 'ex', 'exs'],
  ['go', 'Go', 'golang'], ['graphql', 'GraphQL', 'gql'], ['haskell', 'Haskell', 'hs'], ['xml', 'HTML', 'html', 'xhtml', 'svg', 'vue', 'svelte', 'astro'],
  ['ini', 'INI', 'toml', 'conf', 'properties'], ['java', 'Java'], ['javascript', 'JavaScript', 'js', 'jsx', 'mjs', 'cjs', 'node'], ['json', 'JSON', 'jsonc', 'json5'],
  ['kotlin', 'Kotlin', 'kt'], ['latex', 'LaTeX', 'tex'], ['lua', 'Lua'], ['makefile', 'Makefile', 'make', 'mk'], ['markdown', 'Markdown', 'md', 'mdx'],
  ['nginx', 'Nginx'], ['objectivec', 'Objective-C', 'objc', 'obj-c', 'mm'], ['perl', 'Perl', 'pl'], ['php', 'PHP'], ['powershell', 'PowerShell', 'ps1', 'pwsh'],
  ['python', 'Python', 'py', 'python3'], ['r', 'R'], ['ruby', 'Ruby', 'rb'], ['rust', 'Rust', 'rs'], ['scala', 'Scala'], ['scss', 'SCSS', 'sass'], ['sql', 'SQL', 'postgres', 'mysql', 'sqlite'],
  ['swift', 'Swift'], ['typescript', 'TypeScript', 'ts', 'tsx', 'mts'], ['yaml', 'YAML', 'yml'],
];

const byName = new Map(NAMES.flatMap(([id, name, ...also]) => [id, name.toLowerCase(), ...also].map((one) => [one, id] as const)));
/** What a text calls some of them where the grammar has another name. */
const SAID: Record<string, string> = { html: 'HTML', svg: 'SVG', vue: 'Vue', svelte: 'Svelte', astro: 'Astro', toml: 'TOML', jsx: 'JSX', tsx: 'TSX', mdx: 'MDX' };

/** The grammar for what stands after the three marks, if there is one. */
export const languageOf = (said: unknown): string | null => byName.get(String(said ?? '').trim().split(/[\s{,:]/u)[0]!.toLowerCase()) ?? null;
/** What it is called, as its own people write it. */
export const languageTitle = (said: string): string => SAID[said.toLowerCase()] ?? NAMES.find(([id]) => id === languageOf(said))?.[1] ?? said;

/** Those to choose from, and what else each is found by. `id` is what goes into the text. */
export const LANGUAGES: { id: string; name: string; words: string[] }[] = [
  ...NAMES.map(([id, name, ...also]) => ({ id: id === 'xml' ? 'html' : id, name, words: also })),
  ...['jsx', 'tsx', 'toml'].map((id) => ({ id, name: SAID[id]!, words: [] })),
].sort((a, b) => a.name.localeCompare(b.name, 'en'));
