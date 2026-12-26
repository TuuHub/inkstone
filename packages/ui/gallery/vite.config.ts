import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite-plus';

import { scaled } from '../../../vite.config.ts';

// Beside the app's own 4681, and behind a tunnel too.
export default defineConfig({ plugins: [react(), scaled], publicDir: '../../../public', server: { port: 4682, allowedHosts: true } });
