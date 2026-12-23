// An Inkstone of one's own, as somebody installs it, for what the demo has no
// part in: coming back with a way to sign in, people who are let in, agents, and
// readers who come without a cookie. Every test has its own, on a free port.

import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { Browser, BrowserContextOptions, Page } from '@playwright/test';

import { expect, test as base, textOf, watch } from './page.ts';

export { expect, textOf };

export const PASSWORD = 'a long enough password';

export interface House {
  origin: string;
  /** Printed by the server: whoever opens it is the owner. */
  link: string;
  /** Another browser, with nothing of anybody in it. */
  visitor: (options?: BrowserContextOptions) => Promise<Page>;
  /** What a test brings about itself, and the page may well say. */
  excuse: (said: RegExp) => void;
  /** Signs in as the owner, with an account that is all set up. */
  settle: (page: Page) => Promise<void>;
  /** Asks the app's own server as whoever is in this page, and gives what it says. */
  ask: <Answer>(page: Page, method: 'GET' | 'POST' | 'PATCH' | 'DELETE', path: string, data?: unknown) => Promise<{ status: number; body: Answer }>;
}

const freePort = () => new Promise<number>((done) => {
  const taken = createServer().listen(0, () => { const { port } = taken.address() as { port: number }; taken.close(() => done(port)); });
});

/** Once the server has said where to sign in. */
function linkOf(server: ChildProcess): Promise<string> {
  return new Promise((done, failed) => {
    let said = '';
    const hear = (more: Buffer) => {
      said += more.toString();
      const link = /Sign in within ten minutes: (\S+)/u.exec(said)?.[1];
      if (link) done(link);
    };
    server.stdout!.on('data', hear);
    server.stderr!.on('data', hear);
    server.on('exit', (code) => failed(new Error(`The server went away with ${code}: ${said}`)));
  });
}

async function start(browser: Browser, contextOptions: BrowserContextOptions, wrong: string[], excused: RegExp[]) {
  const port = await freePort();
  const origin = `http://localhost:${port}`;
  const folder = mkdtempSync(join(tmpdir(), 'house-'));
  const server = spawn('bun', ['src/server/main.ts'], { cwd: resolve(import.meta.dirname, '../..'), env: { PATH: process.env.PATH, HOME: process.env.HOME, ORIGIN: origin, PORT: String(port), DATA_DIR: folder } });
  const stop = async () => {
    if (server.exitCode === null) await new Promise((gone) => { server.once('exit', gone); server.kill(); });
    rmSync(folder, { recursive: true, force: true });
  };
  const contexts: { close: () => Promise<void> }[] = [];
  const link = await linkOf(server).catch(async (error: unknown) => { await stop(); throw error; });
  const ask: House['ask'] = async (page, method, path, data) => {
    const answer = await page.request.fetch(`${origin}/api/${path}`, { method, headers: { origin }, ...(data === undefined ? {} : { data }) });
    return { status: answer.status(), body: await answer.json().catch(() => null) };
  };
  const house: House = {
    origin, link, ask,
    excuse: (said) => { excused.push(said); },
    async visitor(options) {
      const context = await browser.newContext({ ...contextOptions, baseURL: origin, ...options });
      contexts.push(context);
      const page = await context.newPage();
      await watch(page, origin, wrong);
      return page;
    },
    async settle(page) {
      expect((await ask(page, 'POST', 'login/link', { code: new URL(link).hash.slice(1) })).status).toBe(200);
      expect((await ask(page, 'POST', 'account', { site: 'Rain Check', name: 'Ada', email: 'ada@example.com', avatar: '' })).status).toBe(200);
      expect((await ask(page, 'POST', 'account/password', { password: PASSWORD })).status).toBe(200);
    },
  };
  return { house, close: async () => { await Promise.all(contexts.map((context) => context.close())); await stop(); } };
}

export const test = base.extend<{ house: House; owner: Page }>({
  house: async ({ browser, locale, viewport, contextOptions }, use) => {
    const wrong: string[] = [];
    const excused: RegExp[] = [];
    const { house, close } = await start(browser, { ...contextOptions, locale, viewport }, wrong, excused);
    await use(house);
    await close();
    expect(wrong.filter((said) => !excused.some((pattern) => pattern.test(said)))).toEqual([]);
  },
  /** The owner, in the app of their own house. */
  owner: async ({ house }, use) => {
    const page = await house.visitor();
    await house.settle(page);
    await page.goto('/');
    await page.getByRole('main').waitFor();
    await use(page);
  },
});

/** A new post, with a title and a line, that the server has. Gives its address in the app. */
export async function write(page: Page, title: string, words: string): Promise<string> {
  await page.goto('/drafts');
  await page.getByRole('navigation', { name: 'Posts' }).getByRole('button', { name: 'New post' }).click();
  await page.getByRole('textbox', { name: 'Title', exact: true }).fill(title);
  await textOf(page).click();
  await page.keyboard.type(words);
  await expect(page.getByRole('button', { name: 'Saved', exact: true })).toBeVisible();
  return new URL(page.url()).pathname;
}

/** What is in each line of the text, without the names at the others' carets. */
export const lines = (page: Page) => textOf(page).locator('p').evaluateAll((all) => all.map((line) => {
  const words = line.cloneNode(true) as HTMLElement;
  for (const caret of words.querySelectorAll('.ed-caret')) caret.remove();
  return words.textContent!.replaceAll('\u2060', '');
}));

/** Puts the post on the page out, or its changes, and closes what said so. */
export async function publish(page: Page, how: 'Publish' | 'Update' = 'Publish'): Promise<void> {
  const head = page.locator('.head');
  await head.getByRole('button', { name: how, exact: true }).click();
  await page.getByRole('dialog', { name: 'Publish' }).getByRole('button', { name: how, exact: true }).click();
  const live = head.getByRole('button', { name: 'Live' });
  await expect(live).toBeVisible();
  // Not with Escape, which is not heard here: see keyboard.browser.ts.
  await live.click();
  await expect(page.getByRole('dialog', { name: 'Publish' })).toHaveCount(0);
}
