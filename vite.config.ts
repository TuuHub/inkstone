import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const server = `http://localhost:${process.env.PORT ?? 4680}`;

/**
 * What only the board loads (src/client/board) lies in a folder of its own: it is large, and whoever
 * never draws is not to fetch it. The service worker and `renew.ts` read the page for what to fetch
 * with a pattern that no folder passes, so naming it there keeps what was used and fetches nothing.
 */
const ON_USE = 'assets/on-use/';
const EXCALIDRAW = 'node_modules/@excalidraw/excalidraw';
/** Its letters are not all named after what is in them, so a newer one gets another folder. */
const excalidraw = (): string => (JSON.parse(readFileSync(new URL(`./${EXCALIDRAW}/package.json`, import.meta.url), 'utf8')) as { version: string }).version;

/** What is written otherwise in Excalidraw as it is built into the app. Each has to be found, or the build stops. */
const changes: [RegExp, string][] = [
  // A board can carry a page of its own, which it shows in a frame, scripts and all. Whoever made the file writes it,
  // so no page is taken from a board: from a file, pasted or dropped. Only what was made here by asking a model, which is off.
  [/(\w+)\.customData\?\.generationData\?\?this\.magicGenerations\.get\(\1\.id\)/gu, 'this.magicGenerations.get($1.id)'],
  // Where a letter does not come, it asks a server of others for it. It is to ask nobody.
  [/`https:\/\/esm\.sh\//gu, '`${self.location.origin}/not-from-elsewhere/'],
  // Chrome allows no page to listen for this any more, and says so as an error.
  [/"unload",this\.onUnload/gu, '"pagehide",this.onUnload'],
  // What cuts its typefaces down to the letters used writes two functions out as text,
  // which the page's rules let nothing run. Without them every picture carries its typefaces whole.
  [/new Function\("body",`return function \$\{\w+\}\(\) \{[^`]*`\)\((\w+)\)/gu, 'function(){return $1.apply(this,arguments)}'],
  [/new Function\("dynCall","rawFunction",\w+\)\((\w+),(\w+)\)/gu, '((call,raw)=>function(...given){return call(raw,...given)})($1,$2)'],
  // The third is made for each thing the typefaces are asked for. This does the same without being written out.
  [/function xg\(A,g,C,Q,B\)\{[\s\S]*?"runDestructors","retType","classParam"\],\w=\[(\w+),Q,B,(\w+),[\s\S]*?\.apply\(null,\w+\)\}/gu, `function xg(A,g,C,Q,B){
    const count=g.length-2,method=g[1]!==null&&C!==null,stack=g.slice(1).some(t=>t!==null&&t.destructorFunction===void 0),returns=g[0].name!=="void";
    return function(...given){
      if(given.length!==count)$1("function "+A+" called with "+given.length+" arguments, expected "+count+" args!");
      const undo=stack?[]:null,wired=method?[g[1].toWireType(undo,this)]:[];
      for(let i=0;i<count;i++)wired.push(g[i+2].toWireType(undo,given[i]));
      const made=Q(B,...wired);
      if(stack)$2(undo);else wired.forEach((one,i)=>{const type=g[i+(method?1:2)];if(type.destructorFunction!==null)type.destructorFunction(one)});
      if(returns)return g[0].fromWireType(made);
    };
  }`],
];

const board = (): Plugin => {
  /** The modules that nothing but the board asks for. */
  const own = new Set<string>();
  const missing = new Set(changes);
  return {
    name: 'board',
    // Before Vite resolves and reads by itself.
    enforce: 'pre',
    config: (_, { command }) => ({
      // The development server has the letters where the package has them.
      define: { __BOARD_ASSETS__: JSON.stringify(command === 'serve' ? `/${EXCALIDRAW}/dist/prod/` : `/${ON_USE}excalidraw-${excalidraw()}/`) },
      resolve: { alias: { '@excalidraw/mermaid-to-excalidraw': fileURLToPath(new URL('./src/client/board/no-mermaid.ts', import.meta.url)) } },
      build: { rolldownOptions: { output: {
        chunkFileNames: ({ moduleIds }) => (moduleIds.length && moduleIds.every((id) => own.has(id)) ? `${ON_USE}[name]-[hash].js` : 'assets/[name]-[hash].js'),
      } } },
    }),
    // Of the languages of Excalidraw, only those the app speaks.
    resolveId: (source, importer) => (importer?.includes('/@excalidraw/excalidraw/') && /^\.\/locales\/(?!en-|zh-CN-|ja-JP-|percentages-)/u.test(source) ? '\0no-locale' : null),
    load: (id) => (id === '\0no-locale' ? 'export default {};' : null),
    transform(code, id) {
      if (!id.includes('/@excalidraw/excalidraw/dist/')) return null;
      return changes.reduce((now, change) => {
        const next = now.replace(change[0], change[1]);
        if (next !== now) missing.delete(change);
        return next;
      }, code);
    },
    renderStart() {
      if (missing.size) this.error(`Excalidraw is written otherwise than it was: ${[...missing].map(([found]) => String(found)).join(' ')} (vite.config.ts)`);
      const shared = new Set<string>();
      const next = [...this.getModuleIds()].filter((id) => this.getModuleInfo(id)!.isEntry);
      for (let id = next.pop(); id !== undefined; id = next.pop()) {
        if (shared.has(id) || id.endsWith('/client/board/Board.tsx')) continue;
        shared.add(id);
        const { importedIds, dynamicallyImportedIds } = this.getModuleInfo(id)!;
        next.push(...importedIds, ...dynamicallyImportedIds);
      }
      own.clear();
      for (const id of this.getModuleIds()) if (!shared.has(id)) own.add(id);
    },
    generateBundle() {
      const from = fileURLToPath(new URL(`./${EXCALIDRAW}/dist/prod/fonts`, import.meta.url));
      if (!existsSync(from)) this.error('The letters of Excalidraw are not there');
      // Those of its own face come with its styles.
      for (const family of readdirSync(from)) if (family !== 'Assistant') for (const name of readdirSync(`${from}/${family}`)) {
        this.emitFile({ type: 'asset', fileName: `${ON_USE}excalidraw-${excalidraw()}/fonts/${family}/${name}`, source: readFileSync(`${from}/${family}/${name}`) });
      }
    },
  };
};

/**
 * Names what is loaded later in the page, so that it is kept before an update takes it off the server, and for when there is no network.
 * `keepApp` fetches it. The browser does not do it by itself (`prefetch`): Cloudflare answers that with 503 for what it does not hold yet.
 */
const later: Plugin = {
  name: 'later',
  transformIndexHtml: { order: 'post', handler: (_, { bundle }) => Object.values(bundle ?? {})
    .filter((file) => (file.type === 'chunk' ? !file.isEntry : file.fileName.endsWith('.js') || (file.fileName.startsWith(ON_USE) && file.fileName.endsWith('.css'))))
    // What is only for whoever draws is named, so that it is kept once used, and not asked for before that.
    .map(({ fileName }) => ({ tag: 'link', attrs: { rel: fileName.startsWith(ON_USE) ? 'on-use' : 'later', href: `/${fileName}` }, injectTo: 'head' as const })) },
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
    // But for the hand-drawn Chinese of the board, which is 13 MB that hardly anybody wants.
    const names = Object.keys(bundle).filter((name) => name.startsWith('assets/') && !name.includes('/fonts/Xiaolai/')).map((name) => `/${name}`);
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
  plugins: [react(), board(), later, files, scaled, face],
  build: {
    target: 'es2023', cssTarget: ['chrome125', 'safari18', 'firefox128'], assetsInlineLimit: 0, chunkSizeWarningLimit: 900,
    rolldownOptions: {
      // The reader's faces keep their names, since no page of the build speaks of them.
      input: { index: 'index.html', ...Object.fromEntries(['sans', 'serif', 'kai', 'maths'].map((face) => [`face-${face}`, `src/client/fonts/reader/${face}.css`])) },
      output: { assetFileNames: ({ names }) => (/^face-\w+\.css$/u.test(names[0] ?? '') ? 'faces/[name][extname]' : names[0] === 'Board.css' ? `${ON_USE}[name]-[hash][extname]` : 'assets/[name]-[hash][extname]') },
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
