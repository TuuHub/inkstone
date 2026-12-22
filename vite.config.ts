import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

const server = `http://localhost:${process.env.PORT ?? 4680}`;

/** Names what is loaded later in the page, so that a browser has it before an update takes it off the server, and without a network. */
const later: Plugin = {
  name: 'later',
  transformIndexHtml: { order: 'post', handler: (_, { bundle }) => Object.values(bundle ?? {})
    .filter((file) => file.type === 'chunk' && !file.isEntry)
    .map(({ fileName }) => ({ tag: 'link', attrs: { rel: 'prefetch', as: 'script', crossorigin: true, href: `/${fileName}` }, injectTo: 'head' as const })) },
};

export default defineConfig({
  plugins: [react(), later],
  build: { target: 'es2023', cssTarget: ['chrome125', 'safari18', 'firefox128'], assetsInlineLimit: 0, chunkSizeWarningLimit: 900 },
  server: {
    port: 4681,
    // Behind a tunnel the page has another name; the server checks who comes in.
    allowedHosts: true,
    proxy: {
      ...Object.fromEntries(['/api', '/mcp', '/media', '/widget', '/read', '/app.webmanifest'].map((path) => [path, server])),
      '/sync': { target: server.replace('http', 'ws'), ws: true },
    },
  },
});
