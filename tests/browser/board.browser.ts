// A board in a text: drawn on, kept as a picture, and taken apart again.

import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { expect, test, textOf, type Page } from './page.ts';

const boardOf = (page: Page) => page.getByRole('dialog', { name: 'Board' });
const saveOf = (page: Page) => boardOf(page).getByRole('button', { name: 'Save', exact: true });

/** A shape pulled out from one point to another, with the tool that has this key. */
async function draw(page: Page, key: string, from: [number, number], to: [number, number]): Promise<void> {
  await page.keyboard.press(key);
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(...to, { steps: 8 });
  await page.mouse.up();
}

/** How wide the picture in the text is. */
const widthOf = (page: Page) => textOf(page).locator('.ed-figure img').evaluate(async (img: HTMLImageElement) => {
  await img.decode();
  return img.naturalWidth;
});

test('a new board is drawn on, saved, and can still be changed', async ({ inside: page }) => {
  await textOf(page).getByRole('paragraph').first().click();
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('/board');
  await expect(page.getByRole('option', { name: 'Board' })).toBeVisible();
  await page.keyboard.press('Enter');

  const board = boardOf(page);
  await expect(board.locator('.excalidraw-container')).toBeVisible();
  await expect(saveOf(page)).toBeDisabled();
  await draw(page, 'r', [400, 300], [600, 400]);
  await page.keyboard.press('Enter');
  await page.keyboard.type('Draft');
  await page.keyboard.press('Escape');
  await saveOf(page).click();
  await expect(board).toBeHidden();
  const picture = textOf(page).locator('.ed-figure img');
  await expect(picture).toBeVisible();
  expect(await widthOf(page)).toBeGreaterThan(200);
  const narrow = await widthOf(page);

  // Kept in this browser, it is there and in pieces after the page is left too.
  await page.reload();
  await picture.dblclick();
  await expect(board.locator('.excalidraw-container')).toBeVisible();
  await expect(saveOf(page)).toBeDisabled();
  // What was drawn is in the middle of the board; a second thing beside it makes the picture wider.
  await draw(page, 'o', [800, 300], [950, 400]);
  await expect(saveOf(page)).toBeEnabled();
  // Leaving with that not saved is asked about.
  await board.getByRole('button', { name: 'Close', exact: true }).click();
  await page.getByRole('button', { name: 'Keep drawing' }).click();
  await expect(board).toBeVisible();
  await page.keyboard.press('ControlOrMeta+s');
  await expect(board).toBeHidden();
  await expect(textOf(page).locator('.ed-figure')).toHaveCount(1);
  await expect.poll(() => widthOf(page)).toBeGreaterThan(narrow);
});

// --- With an agent, in turns ----------------------------------------------------------------
// The demo takes no files, so this has a server of its own, from the same build.

interface Own { origin: string; cookie: string; key: string }
type Told = Record<string, any>;

const freePort = () => new Promise<number>((done) => {
  const probe = createServer().listen(0, () => {
    const { port } = probe.address() as { port: number };
    probe.close(() => done(port));
  });
});

async function ownServer(use: (own: Own) => Promise<void>): Promise<void> {
  const port = await freePort();
  const origin = `http://localhost:${port}`;
  const data = mkdtempSync(join(tmpdir(), 'inkstone-board-'));
  const server = spawn('bun', ['src/server/main.ts'], {
    cwd: fileURLToPath(new URL('../..', import.meta.url)), stdio: ['ignore', 'pipe', 'inherit'],
    env: { ...process.env, NODE_ENV: 'production', ORIGIN: origin, PORT: String(port), DATA_DIR: data },
  });
  try {
    const code = await new Promise<string>((done, failed) => {
      let said = '';
      server.stdout.on('data', (more) => { said += more; const found = /login#([\w-]+)/u.exec(said); if (found) done(found[1]!); });
      server.on('error', failed);
      server.on('exit', () => failed(new Error(`the server stopped: ${said}`)));
    });
    const post = async (path: string, body: object, cookie = '') => {
      const answer = await fetch(`${origin}/api/${path}`, { method: 'POST', headers: { origin, cookie }, body: JSON.stringify(body) });
      if (!answer.ok) throw new Error(`${path}: ${answer.status} ${await answer.text()}`);
      return answer;
    };
    const cookie = (await post('login/link', { code })).headers.get('set-cookie')!.split(';')[0]!;
    await post('account', { name: 'Ada', email: 'ada@example.com' }, cookie);
    // Without a way to sign in again, the app asks for one before anything else.
    await post('account/password', { password: 'correct horse 9' }, cookie);
    const { key } = await (await post('agents', { name: 'Wren', may: 'write' }, cookie)).json() as { key: string };
    await use({ origin, cookie, key });
  } finally {
    server.kill();
    rmSync(data, { recursive: true, force: true });
  }
}

const together = test.extend<{ signedIn: Page }, { own: Own }>({
  // Playwright reads from the braces what a fixture needs: this one needs nothing.
  // oxlint-disable-next-line no-empty-pattern
  own: [async ({}, use) => ownServer(use), { scope: 'worker' }],
  baseURL: async ({ own }, use) => use(own.origin),
  // Tall enough for the whole drawing at its own size, which says where each thing on the board is.
  viewport: { width: 1280, height: 1100 },
  signedIn: async ({ page, own }, use) => {
    const [name, value] = own.cookie.split('=') as [string, string];
    await page.context().addCookies([{ name, value, url: own.origin }]);
    await use(page);
  },
});

/** A call of the agent's, over MCP. */
async function agent({ origin, key }: Own, name: string, input: object): Promise<Told> {
  const answer = await fetch(`${origin}/mcp`, { method: 'POST', headers: { authorization: `Bearer ${key}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: input } }) });
  const { result } = await answer.json() as Told;
  expect(result.isError, result.content[0].text).toBeFalsy();
  return JSON.parse(result.content[0].text) as Told;
}

/** Where the picture in the text is, as the server has it. */
async function addressIn(own: Own, post: string): Promise<string> {
  const { markdown } = await agent(own, 'read', { post });
  const all = [...String(markdown).matchAll(/!\[[^\]]*\]\(([^)\s]+)/gu)];
  expect(all, markdown).toHaveLength(1);
  return all[0]![1]!;
}
/** The same once it is another than `was`, and there: a picture that has just been saved takes a moment. */
async function newAddress(own: Own, post: string, was: string): Promise<string> {
  await expect.poll(() => addressIn(own, post)).toMatch(new RegExp(`^(?!${was}$).*/media/[a-f0-9]+\\.svg$`, 'u'));
  return addressIn(own, post);
}

type Thing = { id: string; type: string; text?: string; x: number; y: number; width: number; height: number; from?: string; to?: string };
const thingsOn = async (own: Own, board: string) => (await agent(own, 'read', { board })).elements as Thing[];
const called = (things: Thing[], text: string): Thing => {
  const found = things.find((thing) => thing.text === text);
  expect(found, `"${text}" is on the board`).toBeDefined();
  return found!;
};
const wordsOf = (things: Thing[]) => things.flatMap(({ text }) => text ?? []);
/** An arrow that holds on to nothing at one end. */
const loose = (things: Thing[]) => things.filter((thing) => thing.type === 'arrow' && !(things.some(({ id }) => id === thing.from) && things.some(({ id }) => id === thing.to)));

/** The outermost of what is on a board: left, top, right, bottom. Its middle stands in the middle of the board. */
type Around = [number, number, number, number];
const around = (things: Thing[]): Around => {
  const boxes = things.filter(({ type }) => type !== 'arrow');
  return [Math.min(...boxes.map((b) => b.x)), Math.min(...boxes.map((b) => b.y)), Math.max(...boxes.map((b) => b.x + b.width)), Math.max(...boxes.map((b) => b.y + b.height))];
};
/** Opens the picture as a board, and says where on the screen a place on it is. */
async function takeApart(page: Page, [left, top, right, bottom]: Around): Promise<(x: number, y: number) => [number, number]> {
  await textOf(page).locator('.ed-figure img').dblclick();
  const canvas = boardOf(page).locator('.excalidraw-container');
  await expect(canvas).toBeVisible();
  // Once it has been measured and moved into the middle.
  await page.waitForTimeout(1000);
  const view = (await canvas.boundingBox())!;
  // 64 and 48 are what the tools cover (CLEAR in Board.tsx).
  return (x, y) => [view.x + view.width / 2 + x - (left + right) / 2, view.y + 64 + (view.height - 112) / 2 + y - (top + bottom) / 2];
}
async function rename(page: Page, at: [number, number], words: string): Promise<void> {
  await page.keyboard.press('Escape');
  await page.mouse.dblclick(...at);
  await expect(page.locator('textarea.excalidraw-wysiwyg')).toBeVisible();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.type(words);
  await page.keyboard.press('Escape');
}

const FLOWCHART = readFileSync(new URL('../board/drawings/flowchart.svg', import.meta.url), 'utf8');
/** Around it as it was drawn. */
const AS_DRAWN: Around = [55, 22, 710, 806];

together('one diagram is changed by an agent and a person in turns, and keeps what both did', async ({ signedIn: page, own }) => {
  // 1. The agent draws.
  const { markdown } = await agent(own, 'attach', { svg: FLOWCHART, shows: 'Review' });
  const { id: post } = await agent(own, 'write', { title: 'Review', markdown });
  const drawn = await addressIn(own, post);
  await page.goto(`/p/${post}`);

  // 2. The person moves a box and renames one.
  let at = await takeApart(page, AS_DRAWN);
  // Inside the box, clear of its words.
  await draw(page, 'v', at(575, 272), at(635, 232));
  await rename(page, at(145, 488), '主编复核');
  await saveOf(page).click();
  await expect(boardOf(page)).toBeHidden();
  const second = await newAddress(own, post, drawn);

  // 3. The agent sees it, adds a box with an arrow and renames another.
  let things = await thingsOn(own, second);
  expect(called(things, '退回作者修改').x).toBeGreaterThan(600);
  expect(wordsOf(things)).not.toContain('编辑人工复核');
  called(things, '主编复核');
  const end = called(things, '流程结束');
  const changed = await agent(own, 'attach', { board: second, shows: 'Review', change: {
    add: [{ type: 'rectangle', id: 'archive', text: '归档', x: end.x + 240, y: end.y, width: 140, height: end.height }, { type: 'arrow', from: end.id, to: 'archive' }],
    set: [{ id: called(things, '定时发布上线').id, text: '按时发布' }],
  } });
  await agent(own, 'write', { post, edits: [{ find: second, replace: changed.address }] });

  // 4. The person has all of it, arrows still joined.
  await expect(textOf(page).locator('.ed-figure img')).toHaveAttribute('src', changed.address);
  things = await thingsOn(own, changed.address);
  at = await takeApart(page, around(things));
  const archive = called(things, '归档');
  await draw(page, 'v', at(archive.x + 20, archive.y + archive.height / 2), at(archive.x + 20, archive.y - 40));
  await saveOf(page).click();
  await expect(boardOf(page)).toBeHidden();
  const fourth = await newAddress(own, post, changed.address);
  things = await thingsOn(own, fourth);
  expect(wordsOf(things)).toEqual(expect.arrayContaining(['主编复核', '按时发布', '归档']));
  expect(called(things, '归档').y).toBeLessThan(archive.y - 40);
  expect(things.filter(({ type }) => type === 'arrow')).toHaveLength(15);
  expect(loose(things)).toEqual([]);

  // 5. Both at once: the agent changes it while the person has it open with changes not saved.
  at = await takeApart(page, around(things));
  const scan = called(things, '敏感内容扫描');
  await rename(page, at(scan.x + scan.width / 2, scan.y + scan.height / 2), '敏感词扫描');
  const meanwhile = await agent(own, 'attach', { board: fourth, shows: 'Review', change: { set: [{ id: called(things, '排入发布队列').id, text: '进入发布队列' }] } });
  await agent(own, 'write', { post, edits: [{ find: fourth, replace: meanwhile.address }] });
  await expect(page.locator('.ed-figure img')).toHaveAttribute('src', meanwhile.address);
  await saveOf(page).click();
  await expect(page.getByText('The board was changed meanwhile. Both changes are in it')).toBeVisible();
  await expect(boardOf(page)).toBeHidden();
  await expect(textOf(page).locator('.ed-figure')).toHaveCount(1);
  const both = await newAddress(own, post, meanwhile.address);
  things = await thingsOn(own, both);
  expect(wordsOf(things)).toEqual(expect.arrayContaining(['敏感词扫描', '进入发布队列', '主编复核', '按时发布', '归档']));
  expect(loose(things)).toEqual([]);
});

together('a board opened while its picture was still on the way replaces it, and a saved one dropped in is a picture', async ({ signedIn: page, own }) => {
  // Words that would make a drawing without a board in it count as one that does something.
  const code = '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="100"><rect x="10" y="10" width="280" height="80" fill="#eef4ff" stroke="#3b82f6"/><text x="150" y="55" text-anchor="middle">@keyframes</text></svg>';
  const { markdown } = await agent(own, 'attach', { svg: code });
  const { id: post } = await agent(own, 'write', { title: 'On the way', markdown });
  const drawn = await addressIn(own, post);
  let arrive = () => {};
  const held = new Promise<void>((done) => { arrive = done; });
  await page.route((url) => url.pathname === '/api/media', async (route) => { await held; await route.continue(); });
  await page.goto(`/p/${post}`);

  let at = await takeApart(page, [10, 10, 290, 90]);
  await rename(page, at(150, 50), 'onload=1');
  await saveOf(page).click();
  await expect(boardOf(page)).toBeHidden();
  await expect(textOf(page).locator('.ed-figure img')).toHaveAttribute('src', /^blob:/u);
  at = await takeApart(page, [10, 10, 290, 90]);
  await rename(page, at(150, 50), '@keyframes onload=2');
  // It gets its address while the board is open.
  arrive();
  await expect(page.locator('.ed-figure img')).toHaveAttribute('src', /\/media\//u);
  const first = await newAddress(own, post, drawn);
  await saveOf(page).click();
  await expect(boardOf(page)).toBeHidden();
  const second = await newAddress(own, post, first);
  expect(wordsOf(await thingsOn(own, second)).join()).toContain('onload=2');

  const svg = await (await fetch(second)).text();
  const { id: other } = await agent(own, 'write', { title: 'Dropped', markdown: 'Below.' });
  await page.goto(`/p/${other}`);
  await expect(textOf(page)).toContainText('Below.');
  await textOf(page).evaluate((element, text) => {
    const data = new DataTransfer();
    data.items.add(new File([text], 'saved.svg', { type: 'image/svg+xml' }));
    const { x, y } = element.querySelector('p')!.getBoundingClientRect();
    for (const type of ['dragenter', 'dragover', 'drop']) element.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: data, clientX: x + 5, clientY: y + 5 }));
  }, svg);
  await expect(textOf(page).locator('.ed-figure img')).toBeVisible();
  await expect(textOf(page).locator('iframe')).toHaveCount(0);
});

together('words with more spaces and line breaks in the drawing than are shown come onto the board whole', async ({ signedIn: page, own }) => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="160">
    <rect x="10" y="10" width="280" height="60" fill="#eef4ff" stroke="#3b82f6"/>
    <text x="150" y="45" text-anchor="middle">
      Visits  100,000
    </text>
    <rect x="10" y="90" width="280" height="60" fill="#eef4ff" stroke="#3b82f6"/>
    <text x="150" y="125" text-anchor="middle">
      <tspan>Signed  up</tspan>
      <tspan>18,000</tspan>
    </text>
  </svg>`;
  const { markdown } = await agent(own, 'attach', { svg });
  const { id: post } = await agent(own, 'write', { title: 'Spaced', markdown });
  const drawn = await addressIn(own, post);
  await page.goto(`/p/${post}`);
  await takeApart(page, [10, 10, 290, 150]);
  // Moved there and back, so that there is something to save.
  for (const key of ['ControlOrMeta+a', 'ArrowRight', 'ArrowLeft']) await page.keyboard.press(key);
  await saveOf(page).click();
  await expect(boardOf(page)).toBeHidden();
  expect(wordsOf(await thingsOn(own, await newAddress(own, post, drawn)))).toEqual(['Visits 100,000', 'Signed up 18,000']);
});
