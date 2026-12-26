// The app as people use it: the built demo in a real browser. `bun run test:browser`,
// after `bun run build`. Every test gets a copy of the demo of its own.

import { defineConfig } from '@playwright/test';

const port = Number(process.env.PORT ?? 4795);
const origin = `http://localhost:${port}`;
/** `BROWSER=firefox` or `webkit` for another than Chromium. */
const browserName = (process.env.BROWSER ?? 'chromium') as 'chromium' | 'firefox' | 'webkit';

export default defineConfig({
  testDir: 'tests/browser',
  // `bun test` takes everything called `.test.ts`.
  testMatch: '*.browser.ts',
  outputDir: 'data/browser',
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  workers: process.env.CI ? 4 : undefined,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [['list'], ['github']] : 'list',
  use: { browserName, baseURL: origin, locale: 'en-US', viewport: { width: 1280, height: 800 }, contextOptions: { reducedMotion: 'reduce' }, screenshot: 'only-on-failure' },
  webServer: {
    command: 'bun demo/serve.ts', url: `${origin}/docs/start`, timeout: 60_000,
    env: { ORIGIN: origin, PORT: String(port), DATA_DIR: `data/browser-${port}`, ADDRESS_HEADER: 'x-test-from' },
  },
});
