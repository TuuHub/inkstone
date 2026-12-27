// A board an agent drew without one number, as a reader sees it: every word in
// its box, no box on another, and no line through a box it does not join.

import { expect, test, textOf, type Page } from './page.ts';

const MERMAID = `flowchart TD
  subgraph one [第一阶段：收集需求]
    subgraph two [Interviews with everybody who asked for it]
      a[整理访谈记录，归纳出大家反复提到的问题] --> b{够不够?}
      b -->|不够| a
    end
    c[(问卷)]
  end
  b -->|够了| d[Write what is to be built, and what is not]
  c --> d
  d --> e([评审])
  e -->|打回| d
  e --> f[开发] --> g[测试] --> h[上线]
  g -->|发现问题| f`;
const ITEMS = [
  { id: 'card', kind: 'card', text: 'Internationalization\nWHAT EVERY READER SEES, IN CHINESE TOO: 每一种语言里读者看到的东西' },
  { id: 'list', kind: 'list', text: 'Before it goes out\nThe introduction is read once more by someone else\n更新文档' },
  { id: 'who', kind: 'person', text: '负责审核的值班编辑老师\nSenior editor of the whole magazine' },
  { id: 'count', kind: 'stat', text: '1,234,567\nmonthly readers across all sites' },
  { id: 'press', kind: 'button', text: 'Publish to every subscriber now' },
  // Capitals and other broad letters take more room than most.
  { id: 'caps', kind: 'diamond', text: 'WWWWWWWW MMMMMMMM\nUPPERCASE HEADINGS ARE WIDE 100%' },
  { id: 'words', kind: 'text', text: 'WWWWWWWW MMMMMMMM' },
  { id: 'number', kind: 'stat', text: 'Internationalization of everything there is\n每一种语言' },
  { id: 'mail', kind: 'field', text: 'The address that notices are sent to whenever anything at all changes\nada@example.com' },
  { id: 'tell', kind: 'switch', text: 'Send me an email whenever somebody comments on a post of mine' },
  { id: 'when', kind: 'bars', text: 'January: 12\nFebruary: 30\nSeptember: 18' },
  { id: 'from', kind: 'funnel', text: 'Visitors 10000\nSubscribers who confirmed their address 1200\n付费用户 80' },
  { id: 'label', kind: 'tag', text: 'NEEDS A SECOND LOOK' },
  { id: 'x', kind: 'line', from: 'h', to: 'card' },
  { id: 'y', kind: 'line', from: 'card', to: 'list' },
  { id: 'z', kind: 'line', from: 'card', to: 'who' },
];

/** A post with a board in it that an agent attached and wrote, and the board as it is stored. */
const drawnByAgent = (page: Page, board: object) => page.evaluate(async (board) => {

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
    const { code } = await (await fetch(`/api/widgets/${(made.address as string).split('/').at(-1)}`)).json() as { code: string };
    return { post, stored: (JSON.parse(code) as { items: { id: string; kind: string; h?: number; from?: string; to?: string }[] }).items };
}, board);

test('what was drawn without places has no box on another and no line through one', async ({ inside: page }) => {
  const { post, stored } = await drawnByAgent(page, { board: 1, mermaid: MERMAID, items: ITEMS });
  await page.goto(`/p/${post}`);
  const shown = textOf(page).locator('.ed-widget iframe:not([data-next])').contentFrame();
  await expect(shown.locator('.x6-node')).toHaveCount(stored.filter(({ kind }) => kind !== 'line').length);
  await expect(shown.locator('.x6-edge')).toHaveCount(stored.filter(({ kind }) => kind === 'line').length);

  const wrong = () => shown.locator('.x6-graph').evaluate((graph, stored) => {
    const byId = new Map(stored.map((item) => [item.id, item]));
    const boxes = [...graph.querySelectorAll('.x6-node')].map((node) => {
      const id = node.getAttribute('data-cell-id')!;
      return { id, frame: byId.get(id)!.kind === 'frame', node, box: node.getBoundingClientRect() };
    });
    const solid = boxes.filter(({ frame }) => !frame);
    const out: string[] = [];
    solid.forEach((a, at) => {
      for (const b of solid.slice(at + 1)) {
        if (a.box.right > b.box.left + 1 && b.box.right > a.box.left + 1 && a.box.bottom > b.box.top + 1 && b.box.bottom > a.box.top + 1) out.push(`${a.id} on ${b.id}`);
      }
    });
    for (const { id, node, box } of solid) {
      // Words that are cut short, or that stand outside their box.
      const range = document.createRange();
      const words = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
      for (let text = words.nextNode(); text; text = words.nextNode()) {
        range.selectNodeContents(text);
        if ([...range.getClientRects()].some((line) => line.left < box.left - 1 || line.right > box.right + 1 || line.top < box.top - 1 || line.bottom > box.bottom + 1)) out.push(`words out of ${id}`);
      }
    }
    for (const edge of graph.querySelectorAll('.x6-edge')) {
      const id = edge.getAttribute('data-cell-id')!;
      const path = edge.querySelectorAll('path')[1] as SVGPathElement;
      const matrix = path.getScreenCTM()!;
      for (let along = 0; along <= path.getTotalLength(); along += 3) {
        const point = path.getPointAtLength(along).matrixTransform(matrix);
        const hit = solid.find(({ id: other, box }) => other !== byId.get(id)!.from && other !== byId.get(id)!.to && point.x > box.left + 3 && point.x < box.right - 3 && point.y > box.top + 3 && point.y < box.bottom - 3);
        if (hit) { out.push(`${id} through ${hit.id}`); break; }
      }
    }
    for (const label of graph.querySelectorAll('.x6-edge-label')) {
      const said = label.getBoundingClientRect();
      if (solid.some(({ box }) => said.right > box.left + 1 && said.left < box.right - 1 && said.bottom > box.top + 1 && said.top < box.bottom - 1)) out.push(`"${label.textContent}" under a box`);
    }
    return out;
  }, stored);
  await expect.poll(wrong).toEqual([]);
  // Nothing grew past the size it was stored with to hold its words.
  const heights = await shown.locator('.x6-node foreignObject').evaluateAll((all) => Object.fromEntries(all.map((one) => [one.closest('.x6-node')!.getAttribute('data-cell-id')!, Number(one.getAttribute('height'))])));
  expect(stored.filter(({ id, h }) => h !== undefined && (heights[id] ?? 0) > h + 1).map(({ id }) => id)).toEqual([]);
});

// Lines that go out of one thing together, and others that go back: their words had lain on one another.
const BRANCHES = `flowchart LR
  idle([空闲]) -->|收到请求| busy[处理中]
  busy -->|成功完成| done((完成))
  busy -->|出错了需要重试| retry[重试队列]
  retry -->|退避之后| busy
  retry -->|超过三次，写了整整两句话的连线说明，好让它必须分成几行才放得下| dead[死信队列]
  done -->|清理| idle
  dead -->|人工处理| idle`;

test('the words of one line are not put on those of another', async ({ inside: page }) => {
  const { post, stored } = await drawnByAgent(page, { board: 1, mermaid: BRANCHES });
  await page.goto(`/p/${post}`);
  const shown = textOf(page).locator('.ed-widget iframe:not([data-next])').contentFrame();
  await expect(shown.locator('.x6-edge')).toHaveCount(stored.filter(({ kind }) => kind === 'line').length);
  const wrong = () => shown.locator('.x6-graph').evaluate((graph) => {
    const all = [...graph.querySelectorAll('.x6-edge-label')].map((label) => ({ words: label.textContent, box: label.getBoundingClientRect() }));
    return all.flatMap((a, at) => all.slice(at + 1)
      .filter((b) => a.box.right > b.box.left + 1 && b.box.right > a.box.left + 1 && a.box.bottom > b.box.top + 1 && b.box.bottom > a.box.top + 1)
      .map((b) => `"${a.words}" on "${b.words}"`));
  });
  await expect.poll(wrong).toEqual([]);
});

test('a line finds its own way once a person moves a thing so that the sides it was given do not fit', async ({ inside: page }) => {
  const { post } = await drawnByAgent(page, { board: 1, mermaid: 'flowchart TD\n  a[Collect] --> b[Draft] --> c[Publish]' });
  await page.goto(`/p/${post}`);
  const card = textOf(page).locator('.ed-widget').last();
  await card.hover();
  await card.getByRole('button', { name: 'Edit', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Board' });
  const publish = dialog.locator('.x6-node').filter({ hasText: 'Publish' });
  const [from, draft] = [(await publish.boundingBox())!, (await dialog.locator('.x6-node').filter({ hasText: 'Draft' }).boundingBox())!];
  // Beside the one it follows, a little lower: from the foot of that one there is no way down into its top.
  await page.mouse.move(from.x + from.width * 0.3, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(draft.x + draft.width * 1.8, draft.y + draft.height * 0.7, { steps: 8 });
  await page.mouse.up();
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  const code = page.getByRole('textbox', { name: 'Code or description' });
  // The code is read as it is when the box is opened: opened until what was drawn has been stored.
  await expect.poll(async () => {
    await card.hover();
    await card.getByRole('button', { name: 'Code', exact: true }).click();
    const { items } = JSON.parse(await code.inputValue()) as { items: { id: string; kind: string; fromSide?: string; toSide?: string }[] };
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    return items.filter(({ kind }) => kind === 'line').map(({ id, fromSide, toSide }) => [id, fromSide ?? null, toSide ?? null]);
  }).toEqual([['a-b', 'bottom', 'top'], ['b-c', null, null]]);
});
