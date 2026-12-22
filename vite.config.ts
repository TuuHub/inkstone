import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const server = `http://localhost:${process.env.PORT ?? 4680}`;

export default defineConfig({
  plugins: [react()],
  build: {
    target: 'es2023', cssTarget: ['chrome125', 'safari18', 'firefox128'], assetsInlineLimit: 0, chunkSizeWarningLimit: 900,
    rollupOptions: {
      // The reader's faces keep their names, since no page of the build speaks of them.
      input: { index: 'index.html', ...Object.fromEntries(['sans', 'serif', 'kai'].map((face) => [`face-${face}`, `src/client/fonts/reader/${face}.css`])) },
      output: { assetFileNames: ({ names }) => (/^face-\w+\.css$/u.test(names[0] ?? '') ? 'faces/[name][extname]' : 'assets/[name]-[hash][extname]') },
    },
  },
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
