// A board an agent drew without seeing it, as the owner sees it: no line on
// another, no words under a thing, and what it changed named.

import { expect, test, textOf, type Page } from './page.ts';

const BOARD = {
  board: 1,
  items: [
    { id: 'title', kind: 'heading', x: 0, y: -80, text: 'Inkstone 2.0 产品发布总览' },
    { id: 'draft', kind: 'box', radius: 16, x: 240, y: 0, text: '撰写草稿' },
    { id: 'db', kind: 'cylinder', x: 548, y: -16, text: '内容数据库' },
    { id: 'fix', kind: 'box', radius: 16, x: 520, y: 240, text: '退回修改' },
    { id: 'save', kind: 'line', from: 'draft', to: 'db', text: '自动保存' },
    { id: 'back', kind: 'line', from: 'fix', to: 'draft', fromSide: 'top', toSide: 'right' },
    { id: 'a', kind: 'box', radius: 16, x: 40, y: 160, text: '第一步' },
    { id: 'b', kind: 'box', radius: 16, x: 40, y: 300, text: '第二步' },
    { id: 'c', kind: 'box', radius: 16, x: 40, y: 440, text: '第三步' },
    { id: 'skip', kind: 'line', from: 'a', to: 'c', text: '跳过第二步' },
    { id: 'who', kind: 'actor', x: 720, y: 240, text: '负责审核的值班编辑老师' },
    { id: 'table', kind: 'table', x: 300, y: 400, text: '功能 | 状态 | 负责人\n手机适配：触摸拖动、双指缩放、长按菜单 | 进行中 | 一个名字特别长的负责人甲' },
    { id: 'todo', kind: 'kanban', x: 720, y: 420, text: '待办\n选题会\n封面改版' },
  ],
};

/** An agent with a post of its own that has the board in it. Gives how it calls on the server. */
const letAgentDraw = (page: Page) => page.evaluate(async (board) => {
  const ask = async (to: string, body: object, headers = {}) => (await fetch(to, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body) })).json();
  const { key } = await ask('/api/agents', { name: 'AI', may: 'write', spaces: null });
  const call = async (name: string, args: Record<string, unknown>) => {
    const said = async () => (await ask('/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, { Authorization: `Bearer ${key}` })).result.content[0].text as string;
    let text = await said();
    const version = /conventions_version: \W+(\w+)/u.exec(text)?.[1];
    if (version) { args.conventions_version = version; text = await said(); }
    return JSON.parse(text);
  };
  const made = await call('attach', { code: JSON.stringify(board), title: 'Plan' });
  const post = (await call('write', { title: 'Drawn', markdown: `Before.\n\n${made.markdown}` })).id as string;
  return { key, post };
}, BOARD);

test('lines do not lie on each other, and no words are under a thing', async ({ inside: page }) => {
  const { post } = await letAgentDraw(page);
  await page.goto(`/p/${post}`);
  const shown = textOf(page).locator('.ed-widget iframe:not([data-next])').contentFrame();
  await expect(shown.locator('.x6-edge')).toHaveCount(3);
  const end = (id: string, at: 0 | 1) => shown.locator(`.x6-edge[data-cell-id="${id}"] path`).nth(1).evaluate((path: SVGPathElement, at) => {
    const point = path.getPointAtLength(path.getTotalLength() * at);
    return [Math.round(point.x), Math.round(point.y)];
  }, at);
  // What goes out by the right of the draft and what comes back in there are apart, and both reach the box itself.
  const [out, back] = [await end('save', 0), await end('back', 1)];
  // An arrow head stands where its line stops, a little short.
  expect(out[0]).toBe(400);
  expect(back[0]! - 400).toBeLessThanOrEqual(2);
  expect(back[1]! - out[1]!).toBeGreaterThanOrEqual(12);

  const under = await shown.locator('.x6-graph').evaluate((graph) => {
    const things = [...graph.querySelectorAll('.x6-node')].map((one) => one.getBoundingClientRect());
    return [...graph.querySelectorAll('.x6-edge-label')].filter((label) => {
      const said = label.getBoundingClientRect();
      return things.some((box) => said.right > box.left + 1 && said.left < box.right - 1 && said.bottom > box.top + 1 && said.top < box.bottom - 1);
    }).map((label) => label.textContent);
  });
  expect(under).toEqual([]);

  // The figure is above its name, however long that is.
  const figure = shown.locator('.ink-actor');
  expect((await figure.locator('p').boundingBox())!.y).toBeGreaterThanOrEqual((await figure.locator('svg').boundingBox())!.y + (await figure.locator('svg').boundingBox())!.height - 1);

  // A short column beside long ones is on one line, and no heading leaves one letter alone.
  const height = async (words: string) => shown.getByRole('cell', { name: words }).evaluate((cell) => { const range = document.createRange(); range.selectNodeContents(cell); return range.getClientRects().length; });
  expect(await height('进行中')).toBe(1);
  const lasts = await shown.locator('.ink-heading').evaluate((heading) => {
    const range = document.createRange();
    const text = heading.firstChild!;
    const tops = [...text.textContent!].map((_, at) => { range.setStart(text, at); range.setEnd(text, at + 1); return Math.round(range.getBoundingClientRect().top); });
    return tops.filter((top) => top === tops.at(-1)).length;
  });
  expect(lasts).toBeGreaterThan(1);
});

test('what was drawn apart for the eye is not written into the board', async ({ inside: page }) => {
  const { key, post } = await letAgentDraw(page);
  await page.goto(`/p/${post}`);
  const widget = textOf(page).locator('.ed-widget');
  await widget.hover();
  // Words for an agent say that they are, beside the button that changes the board itself.
  await expect(widget.getByRole('button', { name: 'Describe the change' })).toBeVisible();
  await widget.getByRole('button', { name: 'Edit', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Board' });
  const thing = dialog.locator('.x6-node[data-cell-id="db"]');
  const box = (await thing.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 40, box.y + box.height / 2, { steps: 6 });
  await page.mouse.up();
  const lines = () => page.evaluate(async ({ key, post }) => {
    const answer = await (await fetch('/mcp', { method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'read', arguments: { post, widget: '' } } }) })).json();
    const { items } = JSON.parse(answer.result.content[0].text) as { items: { id: string; kind: string; x?: number }[] };
    return { moved: items.find(({ id }) => id === 'db')!.x, lines: items.filter(({ kind }) => kind === 'line') };
  }, { key, post });
  await expect.poll(async () => (await lines()).moved).toBeGreaterThan(548);
  expect((await lines()).lines).toEqual(BOARD.items.filter(({ kind }) => kind === 'line'));
});

test('what an agent changed on a board is named where changes are looked at', async ({ inside: page }) => {
  const { key, post } = await letAgentDraw(page);
  await page.goto(`/p/${post}`);
  await expect(textOf(page).locator('.ed-widget iframe')).toHaveCount(1);
  await page.evaluate(async ({ key, post }) => {
    const ask = async (args: Record<string, unknown>) => (await (await fetch('/mcp', { method: 'POST', headers: { Authorization: `Bearer ${key}` }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'write', arguments: args } }) })).json()).result.content[0].text as string;
    const change: Record<string, unknown> = { post, why: 'Plan', board: { items: [{ id: 'todo', text: '待办\n选题会\n读者问卷' }] } };
    const version = /conventions_version: \W+(\w+)/u.exec(await ask(change))?.[1];
    if (version) await ask({ ...change, conventions_version: version });
  }, { key, post });
  await page.getByRole('region', { name: 'Agent changes' }).getByRole('button', { name: 'Show changes' }).click();
  await expect(textOf(page).locator('.board-changes li')).toHaveText(['封面改版 → 读者问卷 · 待办 ']);
  await expect(textOf(page)).not.toContainText('Deleted block');
  // No line through it from the block that is gone, and no dot before it.
  await expect(textOf(page).locator('.board-changes')).toHaveCSS('display', 'inline-block');
  await expect(textOf(page).locator('.board-changes li')).toHaveCSS('list-style-type', 'none');
});
