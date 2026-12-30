// The libraries a widget may use, each as one file that a page can load by
// itself. Whoever makes a widget need not bring them, readers ask nobody else
// for them, and a widget keeps the ones it was made with.
//
//   bun parts/build.ts      into dist/parts, with their licences

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// By its file: the library gives no name for it.
import { content as X6_CSS } from '../../../node_modules/@antv/x6/es/style/raw.js';
import { licenceTexts } from '../../../src/parts/licences.ts';
import { BOARD_CSS } from '../../board/src/draw.ts';
import { ja } from '../../core/src/shared/words/ja.ts';
import { zh } from '../../core/src/shared/words/zh.ts';

/** What a board's page says, taken out of the interface's words: the page has no room for all of them. */
const BOARD_SAYS = ['Open large', 'Smaller', 'Larger', 'Fit the window', 'Close'] as const;
const SAID = JSON.stringify(Object.fromEntries(Object.entries({ zh, ja }).map(([tongue, book]) => [tongue, Object.fromEntries(BOARD_SAYS.map((words) => [words, book[words]]))])));

/** What a board that is drawn already is dressed in: what X6 puts into a page by itself, and what a board says beside that. */
const DRAWN_CSS = JSON.stringify(`${X6_CSS}\n${BOARD_CSS}`);

/** What a file brings, by the names it is asked for with. */
const PARTS: Record<string, { gives: Record<string, string>; needs?: string[] }> = {
  react: { gives: { react: 'react', 'react/jsx-runtime': 'react/jsx-runtime', 'react-dom': 'react-dom', 'react-dom/client': 'react-dom/client' } },
  ui: { gives: { clsx: 'clsx', 'tailwind-merge': 'tailwind-merge', 'class-variance-authority': 'class-variance-authority', '@/lib/utils': './ui.tsx', '@/components/ui': './ui.tsx' }, needs: ['react'] },
  recharts: { gives: { recharts: 'recharts' }, needs: ['react'] },
  motion: { gives: { 'motion/react': 'motion/react', 'framer-motion': 'motion/react' }, needs: ['react'] },
  d3: { gives: { d3: 'd3' } },
  three: { gives: { three: 'three', 'three/addons/controls/OrbitControls.js': 'three/addons/controls/OrbitControls.js', 'three/examples/jsm/controls/OrbitControls': 'three/addons/controls/OrbitControls.js' } },
  chart: { gives: { 'chart.js': 'chart.js/auto', 'chart.js/auto': 'chart.js/auto' } },
  mathjs: { gives: { mathjs: 'mathjs' } },
  lodash: { gives: { lodash: 'lodash' } },
  papaparse: { gives: { papaparse: 'papaparse' } },
};

/** Puts them into a folder, with a list of which file brings which names. */
export async function buildParts(out: string): Promise<void> {
  mkdirSync(out, { recursive: true });

  await Promise.all(Object.entries(PARTS).map(async ([name, { gives, needs = [] }]) => {
    const elsewhere = new Set(needs.flatMap((other) => Object.keys(PARTS[other]!.gives)));
    const names = [...new Set(Object.values(gives))];
    const entry = [
      ...names.map((from, index) => `import * as m${index} from ${JSON.stringify(from)};`),
      'const parts = globalThis.__parts ??= {};',
      // Compiled code asks for the whole of a module, for one name in it, or for its default.
      'const whole = (all) => Object.assign({}, all.default && typeof all.default === "object" ? all.default : null, all, { __esModule: true, default: all.default ?? all });',
      ...Object.entries(gives).map(([asked, from]) => `parts[${JSON.stringify(asked)}] = whole(m${names.indexOf(from)});`),
    ].join('\n');
    const built = await Bun.build({
      entrypoints: ['part:entry'],
      target: 'browser', format: 'iife', minify: true, define: { 'process.env.NODE_ENV': '"production"' },
      plugins: [{
        name: 'parts',
        setup(build) {
          build.onResolve({ filter: /^part:entry$/u }, () => ({ path: 'entry', namespace: 'part' }));
          build.onLoad({ filter: /^entry$/u, namespace: 'part' }, () => ({ contents: entry, loader: 'js' }));
          build.onResolve({ filter: /.*/u }, ({ path, importer }) => (elsewhere.has(path) ? { path, namespace: 'there' }
            : importer.endsWith('entry') ? { path: Bun.resolveSync(path, import.meta.dir) } : undefined));
          build.onLoad({ filter: /.*/u, namespace: 'there' }, ({ path }) => ({ contents: `module.exports = globalThis.__parts[${JSON.stringify(path)}];`, loader: 'js' }));
        },
      }],
    });
    if (!built.success) throw new AggregateError(built.logs, name);
    await Bun.write(join(out, `${name}.js`), built.outputs[0]!);
  }));

  // Not libraries of a widget: what lays a person's changes over one, what they are made with, what draws a board, and what shows one that is drawn.
  await Promise.all(['lay', 'hand', 'board', 'drawn'].map(async (name) => {
    // A board's page takes its colours and its letters with it.
    const built = await Bun.build({ entrypoints: [join(import.meta.dir, `${name}.${name === 'lay' ? 'entry.' : ''}ts`)], target: 'browser', format: 'iife', minify: true, loader: { '.woff2': 'dataurl', '.css': 'text' }, define: { __SAID__: SAID, __DRAWN_CSS__: DRAWN_CSS, 'process.env.NODE_ENV': '"production"' } });
    if (!built.success) throw new AggregateError(built.logs, name);
    await Bun.write(join(out, `${name}.js`), built.outputs[0]!);
  }));

  writeFileSync(join(out, 'index.json'), JSON.stringify(Object.fromEntries(Object.entries(PARTS).map(([name, { gives, needs = [] }]) => [name, { gives: Object.keys(gives), needs }]))));

  // Of the icons only those that are used go into a widget. By their older names too.
  const icons = join(import.meta.dir, '../../../node_modules/lucide-react/dist/esm');
  const names: Record<string, string> = {};
  for (const [, given, file] of readFileSync(join(icons, 'lucide-react.mjs'), 'utf8').matchAll(/export \{([^}]*)\} from '\.\/icons\/([\w-]+)\.mjs'/gu)) {
    for (const [, name] of given!.matchAll(/default as (\w+)/gu)) if (!/^Lucide|Icon$/u.test(name!)) names[name!] = file!;
  }
  const wanted = new Set(Object.values(names));
  const nodes: Record<string, unknown> = {};
  for (const file of readdirSync(join(icons, 'icons'))) {
    const name = file.match(/^([\w-]+)\.mjs$/u)?.[1];
    if (!name || !wanted.has(name)) continue;
    const { __iconData: data } = await import(join(icons, 'icons', file)) as { __iconData?: { node: [string, Record<string, string>][] } };
    if (data) nodes[name] = data.node.map(([tag, { key: _, ...attributes }]) => [tag, attributes]);
  }
  writeFileSync(join(out, 'icons.json'), JSON.stringify({ names, nodes }));

  console.log(readdirSync(out).map((file) => `${file} ${Math.round(Bun.file(join(out, file)).size / 1024)} KB`).join('\n'));
}

/** The licences of all that is in them, word for word. */
export const licencesOfParts = (): string => licenceTexts([
  ...new Set(Object.values(PARTS).flatMap(({ gives }) => Object.values(gives)).filter((name) => !name.startsWith('.')).map((name) => name.split('/').slice(0, name.startsWith('@') ? 2 : 1).join('/'))),
  'lucide-react', '@unocss/reset', '@antv/x6', 'libavoid-js', '@fontsource-variable/inter',
  // What a board draws code, formulas, QR codes, charts and components with.
  'highlight.js', 'temml', 'uqr', 'echarts', 'zrender', 'react', 'react-dom',
]);

if (import.meta.main) {
  const out = join(import.meta.dir, '../dist/parts');
  await buildParts(out);
  writeFileSync(join(out, 'licences.txt'), licencesOfParts());
}
