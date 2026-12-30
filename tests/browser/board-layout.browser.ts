// A board an agent drew without one number, as a reader sees it: every word in
// its box, no box on another, and no line through a box it does not join.

import { boardNotes, standing } from '../../packages/board/src/place/notes.ts';
import { boardFrom } from '../../packages/board/src/board.ts';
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
  { id: 'when', kind: 'chart', text: 'January: 12\nFebruary: 30\nSeptember: 18' },
  { id: 'from', kind: 'chart', text: 'funnel\nVisitors: 10000\nSubscribers who confirmed their address: 1200\n付费用户: 80' },
  { id: 'label', kind: 'tag', text: 'NEEDS A SECOND LOOK' },
  { id: 'x', kind: 'line', from: 'h', to: 'card' },
  { id: 'y', kind: 'line', from: 'card', to: 'list' },
  { id: 'z', kind: 'line', from: 'card', to: 'who' },
];

/** A post with a board in it, after `before`, that an agent attached and wrote, and the board as it is stored. */
const drawnByAgent = (page: Page, board: object, before = 'Before.\n\n') => page.evaluate(async ({ board, before }) => {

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
    const post = (await call('write', { title: 'Drawn', markdown: `${before}${made.markdown}` })).id as string;
    const { code } = await (await fetch(`/api/widgets/${(made.address as string).split('/').at(-1)}`)).json() as { code: string };
    return { post, stored: (JSON.parse(code) as { items: { id: string; kind: string; h?: number; from?: string; to?: string }[] }).items };
}, { board, before });

test('a text that is only a board has nothing to write written over it', async ({ inside: page }) => {
  const { post } = await drawnByAgent(page, { board: 1, mermaid: 'flowchart LR\n  a --> b' }, '');
  await page.goto(`/p/${post}`);
  const card = textOf(page).locator('.ed-widget');
  await expect(card.locator('iframe:not([data-next])')).toHaveCount(1);
  // The board's line holds its caption, which asks for one in its own words.
  await expect(textOf(page).locator('[data-placeholder="Write, or press / to insert"]')).toHaveCount(0);
  // With the board gone there is a line to write in, which says it.
  await card.locator('.ed-caption').click();
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('ControlOrMeta+a');
  await page.keyboard.press('Backspace');
  await expect(textOf(page).locator('p[data-placeholder="Write, or press / to insert"]')).toHaveCount(1);
});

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
  expect(stored.filter(({ id, h }) => h !== undefined && !(heights[id]! <= h + 1)).map(({ id }) => id)).toEqual([]);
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
  // Until it is known for a board, "Edit" on it is for words to an agent: the sign for those is its own once it is.
  await expect(card.getByRole('button', { name: 'Describe the change', exact: true })).toBeVisible();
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

/** One of each kind that grows with its words, in the widths agents give them. */
const GROWING: [kind: string, w: number, text: string, more?: object][] = [
  ['stat', 94, '3280 元\n本月支出'], ['stat', 292, '约 41.7 万元\n少收金额'], ['list', 196, '最近三笔\n午饭 32 元\n地铁 6 元\n超市 158.5 元'],
  ['switch', 196, '超支提醒'], ['field', 196, '金额\n0.00'], ['segments', 196, '餐饮\n交通'], ['button', 60, '首页'], ['tag', 88, 'NEEDS A SECOND LOOK'],
  ['card', 160, 'Internationalization\nWHAT EVERY READER SEES, IN CHINESE TOO: 每一种语言里读者看到的东西'], ['person', 196, '负责审核的值班编辑老师\nSenior editor of the whole magazine'], ['person', 196, '王芳'],
  ['callout', 280, '故障点：支付服务 → MySQL，连接池耗尽，要让人一眼看出坏在哪里'], ['text', 160, '10 月 18 日 · 订单服务发版后支付失败，回滚后恢复'], ['heading', 240, '记账 App 的四个页面和跳转'],
  ['text', 160, 'https://example.com/a/very/long/address/that/has/no/room'], ['heading', 160, 'Internationalizationalization'],
  ['box', 120, '身体信息表有 14 项，看不出离家最近的店在哪'], ['box', 160, 'Publish to every subscriber now', { radius: 48 }], ['box', 160, 'Publish to every subscriber now', { radius: 32 }], ['parallelogram', 176, '下载 App、用手机号注册'], ['hexagon', 176, '前台签到、跟教练练 60 分钟'],
  ['oval', 196, '订单服务发版后支付失败回滚后恢复连接池耗尽要能看出先后'], ['diamond', 160, '风险分超过 80？'], ['cylinder', 132, '内容数据库'], ['document', 160, '收到训练小结、被推荐 30 节课包'], ['note', 176, '「哪个不会嫌我基础差」'], ['actor', 64, '值班的陈静'],
  ['list', 240, '[x] 1\n[ ] 2\n[ ] 3'], ['list', 240, '发版前\n[x] 补压测\n[ ] 给连接池使用率加告警，回滚做成一键，事务里不许调外部接口'], ['code', 240, 'ts\nconst paid = await gateway.charge(order, { amount: 58 });'],
  ['quote', 240, '万一去不了钱退不退\n—— 一个健身新手'], ['kanban', 200, '待办\n给连接池使用率加告警\n发版前补压测'], ['kanban', 240, `Later\n${Array.from({ length: 12 }, (_, at) => `Card ${at + 1}`).join('\n')}`], ['table', 360, '要做的事|负责人|什么时候前\n给连接池使用率加告警|李文博|10 月 25 日\n事务里不许调外部接口，也不许在事务里等别人|陈静|10 月 30 日'],
  ['timeline', 280, '14:02 | 订单服务发版 v3.8.1\n14:31 | 定位到支付服务的数据库连接池耗尽'], ['class', 220, '«interface»\nNotifier\n---\n- retries: int\n---\n+ send(message: Message, to: Address): boolean'], ['chart', 320, 'radar: 期中\n | 小明 | 小红\n语文 | 82 | 93\n数学 | 95 | 72\n英语 | 70 | 96'], ['steps', 280, '听说\n注册\n挑教练\n约课付款\n到店上课\n课后'], ['steps', 480, '[x] 收集每个渠道的反馈\n灰度\n全量上线'], ['steps', 200, '1\n2\n3\n4\n5\n6\n7'],
  ['list', 196, '这一周\n把连接池使用率加到告警里，再把阈值写进手册\n地铁'], ['callout', 280, '合并之前\n先在预发环境跑一遍迁移，再看一眼锁表的时间'], ['field', 160, '验证码\n请输入手机上收到的六位数字，五分钟内有效'], ['progress', 200, '开发: 60'], ['progress', 200, '把所有的历史订单迁到新的库里: 60%\n测试: 3/5'], ['chart', 280, 'funnel: 本季每一步还剩多少\n线索（条）: 3200\n签约（家）: 96'],
  ['quadrant', 440, '价值高投入小\n价值高投入大\n价值低投入小\n价值低投入大\n@1 发票自动开具\n@1 续费提醒\n@2 数据中台\n@3 帮助中心改版'],
  ['progress', 280, '年度目标\n营收（万元）: 1860/2800\n新签客户（家）: 96/130'], ['chart', 296, 'pie: 本月分类占比\n餐饮: 42%\n交通: 13%\n购物: 31%\n娱乐: 14%\n看不出是哪一类的那些零零碎碎的开销: 1%'],
  ['chart', 296, '每周花费（元）\n第 1 周: 620\n第 2 周: 980'], ['chart', 432, 'line\n14:00 到 14:50 的支付错误率\n14:00: 0.3%\n14:10: 18%'],
];

test('what the server takes a thing to be tall is what it is drawn', async ({ inside: page }) => {
  // Each as tall as its words alone make it, in rows with room between them.
  const items = GROWING.map(([kind, w, text, more], at) => ({ id: `n${at}`, kind, x: (at % 4) * 480, y: Math.floor(at / 4) * 480, w, h: 1, text, ...more }));
  const made = await page.request.post('/api/widgets', { headers: { origin: new URL(page.url()).origin }, data: { code: JSON.stringify({ board: 1, items }), title: 'Tall' } });
  expect(made.status(), await made.text()).toBe(201);
  await page.goto(((await made.json()) as { src: string }).src.replace('/media/', '/widget/'));
  await expect(page.locator('.x6-node')).toHaveCount(items.length);
  await expect.poll(async () => {
    const drawn = await page.locator('.x6-node foreignObject').evaluateAll((all) => Object.fromEntries(all.map((one) => [one.closest('.x6-node')!.getAttribute('data-cell-id')!, Number(one.getAttribute('height'))])));
    // Never less, or the notes miss what lies on what; and no more, or they tell of what is not there.
    return items.flatMap((item) => {
      const [taken, is] = [standing({ ...item, h: 0 }).h, drawn[item.id]!];
      return !(Math.abs(is - taken) <= 4) ? [`${item.kind} ${item.w}: drawn ${is}, taken for ${taken}`] : [];
    });
  }).toEqual([]);
});

/** Two things level with each other, `gap` apart, with a line each way, and a wall close above and below. */
const walled = (gap: number) => [
  { id: 'a', kind: 'box', x: 0, y: 0, w: 100, h: 40, text: 'a' }, { id: 'b', kind: 'box', x: 100 + gap, y: 0, w: 100, h: 40, text: 'b' },
  { id: 'up', kind: 'box', x: 40, y: -64, w: 120 + gap, h: 60, text: ' ' }, { id: 'down', kind: 'box', x: 40, y: 44, w: 120 + gap, h: 60, text: ' ' },
  { id: 'go', kind: 'line', from: 'a', to: 'b', text: '收到' }, { id: 'back', kind: 'line', from: 'b', to: 'a', text: '收到' },
];
/** Lines whose words the drawing has to move off one another, and lines whose words have nowhere to go. */
const WORDS_OF_LINES: [name: string, items: object[]][] = [
  ['two that leave one side', [
    { id: 'pay', kind: 'box', x: 404, y: 660, w: 132, h: 64, text: '支付服务' }, { id: 'db', kind: 'cylinder', x: 736, y: 608, w: 132, h: 92, text: 'MySQL' }, { id: 'wx', kind: 'box', x: 736, y: 736, w: 132, h: 60, text: '微信支付' },
    { id: 'c3', kind: 'line', from: 'pay', to: 'db', fromSide: 'right', toSide: 'left', text: '✕ 连接池耗尽' }, { id: 'c4', kind: 'line', from: 'pay', to: 'wx', fromSide: 'right', toSide: 'left', text: '调用' },
  ]],
  ['two straight ones on small things', [
    { id: 'a', kind: 'tag', x: 0, y: 0, text: 'a' }, { id: 'b', kind: 'tag', x: 400, y: 0, text: 'b' },
    { id: 'go', kind: 'line', from: 'a', to: 'b', text: '发出' }, { id: 'back', kind: 'line', from: 'b', to: 'a', text: '收到' },
  ]],
  ['two with no room but the way between', walled(80)],
];

for (const [name, items] of WORDS_OF_LINES) {
  test(`the server says words of lines are printed over each other where they are drawn so: ${name}`, async ({ inside: page }) => {
    const made = await page.request.post('/api/widgets', { headers: { origin: new URL(page.url()).origin }, data: { code: JSON.stringify({ board: 1, items }), title: 'Words' } });
    expect(made.status(), await made.text()).toBe(201);
    await page.goto(((await made.json()) as { src: string }).src.replace('/media/', '/widget/'));
    await expect(page.locator('.x6-edge-label')).toHaveCount(2);
    const said = boardNotes(boardFrom(JSON.stringify({ board: 1, items }))).filter((note) => note.includes('printed over'));
    await expect.poll(() => page.locator('.x6-edge-label').evaluateAll(([one, other]) => {
      const [a, b] = [one!.getBoundingClientRect(), other!.getBoundingClientRect()];
      return a.right > b.left + 1 && b.right > a.left + 1 && a.bottom > b.top + 1 && b.bottom > a.top + 1;
    })).toBe(said.length > 0);
  });
}
