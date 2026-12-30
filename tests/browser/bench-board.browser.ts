// The scorer of the drawing benchmark (bench/board): a board with nothing wrong,
// boards broken in one way each, and it says exactly that. It needs no page of
// the app: it draws in a Chromium of its own, which is why it is here.

import { expect, test } from '@playwright/test';

import { CHECKS, followUp, noLetters, openScorer, type Check, type Scorer, type Task } from '../../bench/board/score.ts';
import tasks from '../../bench/board/tasks.json' with { type: 'json' };
import { DONE, line, node, type Said } from './boards-done.ts';
import { LINUX, onlyWith } from './page.ts';
import { SCENES } from './scenes-done.ts';

const TASKS = tasks as unknown as Task[];
const taskOf = (id: string) => TASKS.find((task) => task.id === id)!;

const code = (items: Said[]) => JSON.stringify({ board: 1, items });

/** A frame with two steps in it, a branch and a note of somebody's: nothing wrong with it. */
const CLEAN: Said[] = [
  { id: 'f', kind: 'frame', x: 0, y: 0, w: 480, h: 160, text: '接入层' },
  node('a', 40, 56, '提交', { tone: 'red' }),
  node('b', 280, 56, '审批'),
  node('c', 280, 232, '打款 1,200 元'),
  line('ab', 'a', 'b', { text: '好' }),
  line('bc', 'b', 'c'),
  { id: 'n', kind: 'note', x: 40, y: 237, text: '别忘了' },
];
const TASK: Task = {
  id: 't', title: 't', ask: '',
  seed: [{ id: 'a', kind: 'rect', x: 40, y: 56, w: 160, h: 72, text: '提交' }],
  loose: ['n'],
  may: { a: ['tone'] },
  words: ['提交', '审批', '打款', '1200', '好'],
  links: [['提交', '审批'], ['审批', '打款']],
  unlinked: [['提交', '打款']],
  tones: { a: 'red' },
  inside: { 接入层: ['提交', '审批'] },
  order: ['提交', '审批'],
};
const changed = (id: string, more: object) => CLEAN.map((item) => (item.id === id ? { ...item, ...more } : item));
const without = (...ids: string[]) => CLEAN.filter((item) => !ids.includes(item.id));

// A frame is given no way by libavoid: with so little room between two, what X6 finds is knotted.
const KNOTTED: Said[] = [164, 284].map((y, at) => node(['d', 'e'][at]!, 640, y, '', { kind: 'frame', w: 160, h: 72 }));

const FIELD: Said = { id: 'code', kind: 'field', x: 640, y: 400, w: 160, text: '验证码\n请输入' };

const BROKEN: [string, Check[], Said[]][] = [
  ['two things overlap', ['overlap'], [...CLEAN, node('d', 640, 0, ''), node('e', 720, 40, '')]],
  ['a thing sticks out of its frame', ['overlap'], [...CLEAN, { id: 'g', kind: 'frame', x: 640, y: 0, w: 240, h: 160 }, node('d', 800, 56, '')]],
  ['words outgrow their shape', ['clipped'], [...CLEAN, node('d', 640, 400, '一\n二\n三\n四\n五')]],
  ['words are cut off', ['clipped'], [...CLEAN, { id: 'd', kind: 'bars', x: 640, y: 400, text: `${'很长的标签'.repeat(12)}: 3\n乙: 5` }]],
  ['a line runs through a thing', ['through'], [...CLEAN, node('d', 640, 0, ''), line('l', [600, 36], [840, 36])]],
  ['a line runs along the edge of a thing', ['through'], [...CLEAN, node('d', 640, 0, ''), line('l', [600, 72], [840, 72])]],
  // It leaves by the left for what is to the right, and goes straight there.
  ['a line runs under the thing it joins', ['through'], [...CLEAN, node('d', 640, 400, ''), line('l', 'd', [900, 436], { fromSide: 'left' })]],
  // Words are moved off things, and off other lines where there is room. Between two that run close by there is none.
  ['a label is covered', ['label'], [...CLEAN, line('l', [640, 36], [840, 36], { text: '好' }), line('m', [640, 29], [840, 29]), line('o', [640, 43], [840, 43])]],
  // Painted last, so nothing covers them: with a line close on each side, no place is clear, and they hide both.
  // In letters that come with the board: a computer that has no Chinese ones draws a narrow box for them.
  ['a label lies across the lines that run beside its own', ['label'], [...CLEAN, line('l', [640, 31], [840, 31]), line('o', [640, 41], [840, 41]), line('m', [640, 36], [840, 36], { text: 'approved' })]],
  ['lines lie on each other', ['lines'], [...CLEAN, line('l', [640, 0], [840, 0]), line('m', [700, 0], [900, 0])]],
  ['a line is curled up on itself', ['lines'], [...CLEAN, ...KNOTTED, line('l', 'd', 'e', { fromSide: 'bottom', toSide: 'top' })]],
  ['edges miss by a little', ['align'], [...CLEAN, node('d', 640, 0, ''), node('e', 645, 136, '')]],
  ['a word is missing', ['words'], changed('c', { text: '打款' })],
  ['a connection is missing', ['links'], without('bc')],
  ['what was to go is there', ['links'], [...CLEAN, line('ac', 'a', 'c', { fromSide: 'bottom', toSide: 'left' })]],
  ['a thing in a frame touches its edge', ['overlap'], [...CLEAN, { id: 'g', kind: 'frame', x: 640, y: 0, w: 240, h: 160 }, node('d', 720, 56, '')]],
  // Level with the middle of the field and its name together, and so not with what one types in.
  ['a button beside a field is not level with its box', ['align'], [...CLEAN, FIELD, { id: 'get', kind: 'button', x: 820, y: 412, text: '获取' }]],
  // The first line is taken for the title, and the next has no date.
  ['a timeline begins with an event that has no date', ['asked'], [...CLEAN, { id: 'd', kind: 'timeline', x: 640, y: 400, text: '时间线\n筹备\n3 月 | 立项' }]],
  ['something was moved that was not to be', ['kept'], changed('a', { w: 176, x: 32 })],
  ['something was not done', ['asked'], changed('a', { tone: 'blue' })],
  ['html cannot be measured', ['board'], [...CLEAN, { id: 'h', kind: 'html', x: 640, y: 400, code: '<p>x</p>' }]],
];

test.describe('the scorer of boards', () => {
  // One scorer for all of them, one after another.
  test.describe.configure({ mode: 'default' });
  test.skip(({ browserName }) => browserName !== 'chromium', 'the scorer draws in Chromium whatever BROWSER says, so the run in Chromium holds it');

  let scorer: Scorer;
  test.beforeAll(async () => { scorer = await openScorer(); });
  test.afterAll(() => scorer?.close());

  const wrong = async (task: Task, codes: string[]) => {
    const { found } = await scorer.score(task, codes);
    return Object.fromEntries(CHECKS.flatMap((check) => (found[check]?.length ? [[check, found[check]]] : [])));
  };

  test('nothing is wrong with a board that is right', async () => expect(await wrong(TASK, [code(CLEAN)])).toEqual({}));
  for (const [name, checks, items] of BROKEN) {
    test(name, async () => expect(Object.keys(await wrong(TASK, [code(items)]))).toEqual(checks));
  }

  test('a connection may go by way of a thing that no link names, such as a question', async () => {
    const by = [...without('bc'), node('q', 560, 144, '多吗'), line('bq', 'b', 'q', { fromSide: 'right', toSide: 'top' }), line('qc', 'q', 'c', { fromSide: 'bottom', toSide: 'right' })];
    expect(await wrong(TASK, [code(by)])).toEqual({});
  });

  test('a knot in a line under its own words is not seen', async () => {
    const joined = (more: object) => code([...CLEAN, ...KNOTTED, line('l', 'd', 'e', { fromSide: 'bottom', toSide: 'top', ...more })]);
    expect(Object.keys(await wrong(TASK, [joined({})]))).toEqual(['lines']);
    expect(await wrong(TASK, [joined({ text: '正常' })])).toEqual({});
  });

  const found = async (...more: Said[]) => wrong(TASK, [code([...CLEAN, ...more])]);

  test('a miss of two px is not seen, and one of three is', async () => {
    expect(await found(node('d', 640, 0, ''), node('e', 642, 136, ''))).toEqual({});
    expect(await found(node('d', 640, 0, ''), node('e', 643, 136, ''))).toEqual({ align: ['d and e are 3px off in x'] });
  });

  // A heading has no border: of its box, what is seen is where its words are.
  test('the edge of a heading that no word reaches lines up with nothing', async () => {
    const heading: Said = { id: 'h', kind: 'heading', x: 640, y: 0, w: 292, text: '经过' };
    expect(await found(heading, node('d', 768, 120, ''))).toEqual({});
    expect(await found(heading, node('d', 644, 120, ''))).toEqual({ align: ['h and d are 4px off in x'] });
  });

  test('one line in a pill given less than it takes is no growth to see, two lines are', async () => {
    const pill = (text: string) => node('d', 640, 400, text, { kind: 'rounded', h: 32 });
    expect(await found(pill('启动资金 35 万'))).toEqual({});
    expect(Object.keys(await found(pill('启动资金\n35 万')))).toEqual(['clipped']);
  });

  // With too little room between two for libavoid to give a way, what X6 finds can be a hook along the side of each.
  test('a line that runs along the sides of the things it joins goes into neither', async () => {
    const joined = (y: number) => found(node('d', 640, 0, ''), node('e', 720, y, ''), line('l', 'd', 'e', { fromSide: 'bottom', toSide: 'top' }));
    expect(await joined(208)).toEqual({});
    expect(await joined(80)).toEqual({ through: ['line l runs along the side of d, which it joins', 'line l runs along the side of e, which it joins'] });
  });

  // A title stands in one line however long it is, unlike the words of a line, and is gone around to its end.
  test('a line is found a way that crosses no part of a long title of a frame', async () => {
    const frame: Said = { id: 'g', kind: 'frame', x: 640, y: 100, w: 640, h: 260, text: 'The services that take a request from outside and pass it on to the others' };
    expect(await found(frame, node('d', 840, 0, ''), node('e', 840, 260, ''), line('l', 'd', 'e'))).toEqual({});
  });

  test('a button level with the box of the field it stands beside', async () => {
    expect(await wrong(TASK, [code([...CLEAN, FIELD, { id: 'get', kind: 'button', x: 820, y: 424, text: '获取' }])])).toEqual({});
  });

  test('the middle of a frame is nothing that what stands beside it has to line up with', async () => {
    const beside = [{ id: 'g', kind: 'frame', x: 640, y: 0, w: 240, h: 150 }, node('d', 920, 46, '')];
    expect(await wrong(TASK, [code([...CLEAN, ...beside])])).toEqual({});
  });

  // A word that a line break parts is on the screen all the same.
  test('words broken over two lines are seen, and not those of two things, nor two numbers as one', async () => {
    const note = node('m', 720, 0, '「我也该\n动一动了」\n3\n280\nRelease\nplan', { kind: 'note', w: 200, h: 200 });
    const items = [...CLEAN, note, node('d', 720, 224, '蓝牙芯片'), node('e', 720, 320, '晚到一周')];
    const seen = (words: string[]) => wrong({ ...TASK, words }, [code(items)]);
    expect(await seen(['我也该动一动了', 'release plan', '280'])).toEqual({});
    expect(await seen(['3280', '蓝牙芯片晚到一周'])).toEqual({ words: ['"3280" is not to be seen', '"蓝牙芯片晚到一周" is not to be seen'] });
    expect(await wrong({ ...TASK, order: ['提交', '我也该动一动了'] }, [code(items)])).toEqual({});
  });

  // A line that only crosses the words of another leaves no doubt which they name.
  test('a line that crosses under a label leaves it clear whose it is', async () => {
    const crossed = [line('l', [600, 100], [900, 100]), line('m', [700, 0], [700, 200], { text: '审核不通过' })];
    expect(await found(...crossed)).toEqual({});
  });

  test('a blank between two numbers keeps them two', async () => {
    const said = [...CLEAN, node('d', 640, 0, '版本 5.2 7天')];
    const seen = (words: string[]) => wrong({ ...TASK, words }, [code(said)]);
    expect(await seen(['版本5.2', '7天'])).toEqual({});
    expect(await seen(['5.27天'])).toEqual({ words: ['"5.27天" is not to be seen'] });
  });

  test('a digit in a circle is not the digit', async () => {
    const said = [...CLEAN, node('d', 640, 0, '① 3天')];
    const seen = (words: string[]) => wrong({ ...TASK, words }, [code(said)]);
    expect(await seen(['①3天', '3天'])).toEqual({});
    expect(await seen(['13天'])).toEqual({ words: ['"13天" is not to be seen'] });
  });

  test('the two lines of the words on a line are one word, and two numbers stay two', async () => {
    const said = [...changed('ab', { text: '审\n核' }), node('d', 640, 0, ''), node('e', 640, 232, ''), line('de', 'd', 'e', { text: '3\n280' })];
    const seen = (words: string[]) => wrong({ ...TASK, words }, [code(said)]);
    expect(await seen(['审核', '280'])).toEqual({});
    expect(await seen(['3280'])).toEqual({ words: ['"3280" is not to be seen'] });
  });

  test('a thing nobody sees overlaps nothing, lines up with nothing and is in the way of nothing', async () => {
    for (const unseen of [{ opacity: 0 }, { fill: 'none', stroke: 'none' }]) {
      expect([unseen, await found(node('d', 640, 0, ''), node('e', 725, 8, '', unseen), line('l', [810, 60], [900, 60]))]).toEqual([unseen, {}]);
      expect([unseen, await found(node('d', 640, 0, ''), node('e', 645, 136, '', unseen))]).toEqual([unseen, {}]);
    }
    // A picture has neither words nor paint of its own, and is seen all the same.
    expect((await found(node('d', 640, 0, '/media/a.png', { kind: 'image' }), node('e', 720, 40, ''))).overlap).toEqual(['d and e overlap']);
  });

  test('of several things with a word in them, the one that is called that is meant', async () => {
    const task = { ...TASK, links: [['Center', 'Notifier']], unlinked: [], words: [], order: [], inside: {} };
    const items = [node('x', 640, 0, 'Center'), node('y', 1000, 0, 'Notifier'), node('z', 1000, 200, 'EmailNotifier')];
    expect(await wrong(task, [code([...CLEAN, ...items, line('xy', 'x', 'y')])])).toEqual({});
    expect(await wrong(task, [code([...CLEAN, ...items, line('xz', 'x', 'z')])])).toEqual({ links: ['no line from Center to Notifier'] });
  });

  test('what does not fit and is not seen is not told of', async () => {
    const cut = { id: 'd', kind: 'bars', x: 640, y: 400, text: `${'很长的标签'.repeat(12)}: 3\n乙: 5` };
    expect((await found(cut)).clipped).not.toBeUndefined();
    expect(await found({ ...cut, opacity: 0 })).toEqual({});
  });

  test('a line from a point on the side of a thing that slants does not run through it', async () => {
    const slanted = node('d', 640, 400, '', { kind: 'parallelogram', w: 176, h: 72 });
    expect(await found(slanted, line('l', [648, 436], [540, 436]))).toEqual({});
    expect((await found(slanted, line('l', [648, 436], [900, 436]))).through).not.toBeUndefined();
  });

  test('a line from a point on the one thing to a point on the other connects them', async () => {
    const bc = (from: number[], to: number[]) => wrong(TASK, [code(changed('bc', { from, to }))]);
    expect(await bc([360, 128], [360, 232])).toEqual({});
    expect(await bc([360, 128], [360, 200])).toEqual({ links: ['no line from 审批 to 打款'] });
    expect(await found(line('l', [200, 92], [280, 260]))).toEqual({ links: ['提交 still leads straight to 打款'] });
    // Inside a frame and on nothing in it is not on the frame.
    const framed = { ...TASK, links: [...TASK.links!, ['接入层', '审批']] };
    expect(await wrong(framed, [code([...CLEAN, line('l', [240, 112], [280, 112])])])).toEqual({ links: ['no line from 接入层 to 审批'] });
    expect(await wrong(framed, [code([...CLEAN, line('l', [360, 0], [360, 56])])])).toEqual({});
  });

  test('a line of the given board that can no longer be seen is not kept', async () => {
    const task = { ...TASK, seed: [...TASK.seed!, { id: 'b', kind: 'rect', x: 280, y: 56, w: 160, h: 72, text: '审批' }, { id: 'c', kind: 'rect', x: 280, y: 232, w: 160, h: 72, text: '打款 1,200 元' }, { id: 'bc', kind: 'line', from: 'b', to: 'c' }] as Task['seed'], links: [] };
    expect(await wrong(task, [code(CLEAN)])).toEqual({});
    expect(await wrong(task, [code(changed('bc', { opacity: 0 }))])).toEqual({ kept: ['bc: it cannot be seen now'] });
  });

  test('a raised or lowered figure is not the figure', async () => {
    const said = [...CLEAN, node('d', 640, 0, 'y = x² H₂O')];
    const seen = (words: string[]) => wrong({ ...TASK, words }, [code(said)]);
    expect(await seen(['x²', 'H₂O'])).toEqual({});
    expect(await seen(['x2', 'H2O'])).toEqual({ words: ['"x2" is not to be seen', '"H2O" is not to be seen'] });
  });

  test('a height said on a board that is not scored is said of no other', async () => {
    const long = node('d', 640, 0, Array.from({ length: 6 }, () => '一行').join('\n'), { kind: 'card' });
    const other = [node('d', 0, 0, '', { kind: 'card', h: 94 })];
    expect(Object.keys(await wrong(TASK, [code([...CLEAN, long]), code(other)]))).toEqual(['board']);
  });

  test('words in a colour that shows nothing are not there', async () => {
    const task = { ...TASK, words: ['隐形'] };
    expect(await wrong(task, [code([...CLEAN, node('d', 640, 0, '隐形', { color: 'transparent' })])])).toEqual({ words: ['"隐形" is not to be seen'] });
  });

  test('a computer without the Chinese letters a reader is shown is told of', async ({ browser }) => {
    for (const [font, lacks] of [['Noto Sans CJK SC', false], ['', true]] as const) {
      const context = await browser.newContext({ userAgent: LINUX });
      await onlyWith(context, font);
      expect(await noLetters(await context.newPage()), font).toBe(lacks);
      await context.close();
    }
  });

  test('a follow-up is scored on the changed board, with the words of the first drawing still there', async () => {
    const task = followUp({ ...TASK, then: { ask: '', words: ['归档'], links: [['打款', '归档']], absent: ['好'] } });
    const more = [node('z', 280, 408, '归档'), line('cz', 'c', 'z')];
    const changedBoard = [...changed('ab', { text: '' }), ...more];
    expect(await wrong(task, [code(changedBoard)])).toEqual({});
    expect(Object.keys(await wrong(task, [code(CLEAN)]))).toEqual(['words', 'links', 'asked']);
    expect(await wrong(task, [code(changedBoard.filter((item) => item.id !== 'b' && item.id !== 'ab' && item.id !== 'bc'))])).toEqual({ words: ['"审批" is not to be seen'], asked: ['审批 is not in the frame 接入层'] });
  });

  test('words that cannot be seen are not there', async () => {
    const task = { ...TASK, words: ['隐形'] };
    expect(await wrong(task, [code([...CLEAN, node('d', 640, 0, '隐形')])])).toEqual({});
    expect(await wrong(task, [code([...CLEAN, node('d', 640, 0, '隐形', { opacity: 0 })])])).toEqual({ words: ['"隐形" is not to be seen'] });
  });

  test('a line nobody sees connects nothing and runs through nothing', async () => {
    for (const unseen of [{ opacity: 0 }, { stroke: 'transparent' }, { stroke: 'none' }, { strokeWidth: 0 }]) {
      expect([unseen, await wrong(TASK, [code(changed('bc', unseen))])]).toEqual([unseen, { links: ['no line from 审批 to 打款'] }]);
    }
    expect(await found(node('d', 640, 0, ''), line('l', [600, 36], [840, 36], { opacity: 0 }))).toEqual({});
  });

  test('of a thing nobody sees nothing is said but that it is not there', async () => {
    expect((await found(node('d', 640, 400, '一\n二\n三\n四\n五', { opacity: 0 }))).clipped).toBeUndefined();
    expect((await found({ id: 'd', kind: 'timeline', x: 640, y: 400, text: '时间线\n筹备\n3 月 | 立项', opacity: 0 })).asked).toBeUndefined();
    const chart = { id: 'd', kind: 'bars', x: 640, y: 400, text: '甲: 3\n乙: 5' };
    const asked = async (more: object) => (await wrong({ ...TASK, kinds: ['bars'] }, [code([...CLEAN, { ...chart, ...more }])])).asked;
    expect(await asked({})).toBeUndefined();
    expect(await asked({ opacity: 0 })).toEqual(['there is no bars']);
  });

  test('a thing that is painted by a picture alone is in the way like any other', async () => {
    const parts = { sky: { html: '<div style="width:100%;height:100%;background:linear-gradient(red,blue)"></div>', w: 160, h: 72 } };
    const board = JSON.stringify({ board: 1, parts, items: [...CLEAN, { id: 'd', kind: 'sky', x: 640, y: 0, w: 160, h: 72 }, line('l', [600, 36], [840, 36])] });
    expect(Object.keys(await wrong(TASK, [board]))).toEqual(['through']);
  });

  test('a card that is called as a column is no column', async () => {
    const task: Task = { id: 'k', title: 'k', ask: '', words: [], columns: { 待办: ['写文档'], 进行中: ['开发'] } };
    const column = (id: string, x: number, text: string) => ({ id, kind: 'kanban', x, y: 0, text });
    expect((await wrong(task, [code([column('a', 0, '待办\n写文档'), column('b', 320, '进行中\n开发')])])).asked).toBeUndefined();
    expect((await wrong(task, [code([column('a', 0, '待办\n写文档\n进行中\n开发')])])).asked).toEqual(['开发 is not in the column 进行中']);
  });

  test('a number is not found in one with more places, but a year is in a date', async () => {
    const seen = (words: string[]) => wrong({ ...TASK, words }, [code([...CLEAN, node('d', 640, 0, '订单 120.5 单\n2027.03.01')])]);
    expect(await seen(['120.5', '2027'])).toEqual({});
    expect(await seen(['120'])).toEqual({ words: ['"120" is not to be seen'] });
  });

  test('a shape that is turned has not grown', async () => {
    for (const rotate of [0, 90, 30]) expect(await found(node('d', 720, 440, '', { rotate }))).toEqual({});
  });

  // The one name is part of the other, so that both ends go by the first.
  test('a line into the thing a connection names is seen, though its name has that of the other in it', async () => {
    const task = { ...TASK, links: [['患者', '患者小程序']] };
    const two = [...CLEAN, node('d', 720, 0, '患者'), node('e', 720, 232, '患者小程序')];
    expect(await wrong(task, [code([...two, line('de', 'd', 'e')])])).toEqual({});
    expect(await wrong(task, [code(two)])).toEqual({ links: ['no line from 患者 to 患者小程序'] });
    expect(await wrong(task, [code([...two, line('ed', 'e', 'd')])])).toEqual({ links: ['no line from 患者 to 患者小程序'] });
  });

  /** A circle of this radius about a point, and words with no ground about one. */
  const ring = (id: string, x: number, y: number, r: number, more: object = {}): Said => node(id, x - r, y - r, '', { kind: 'oval', w: r * 2, h: r * 2, ...more });
  const label = (id: string, x: number, y: number, text: string): Said => ({ id, kind: 'text', x: x - 30, y: y - 12, w: 60, h: 24, text });
  const overlaps = async (...items: Said[]) => (await wrong({ ...TASK, words: [], links: [], unlinked: [], inside: {}, order: undefined, tones: {}, seed: undefined }, [code(items)])).overlap ?? [];

  test('circles of a Venn diagram that show one another, with words in their parts, lie on each other on purpose', async () => {
    const see = { opacity: 0.5 };
    expect(await overlaps(ring('a', 200, 200, 150, see), ring('b', 380, 200, 150, see), label('l', 110, 200, '热爱'), label('r', 470, 200, '擅长'), label('m', 290, 200, '热情'))).toEqual([]);
    expect(await overlaps(ring('a', 200, 200, 150, { fill: 'none' }), ring('b', 380, 200, 150, { fill: 'rgba(0, 0, 255, 0.2)' }))).toEqual([]);
    // Painted solid, the one hides a part of the other.
    expect(await overlaps(ring('a', 200, 200, 150), ring('b', 380, 200, 150))).toEqual(['a and b overlap']);
    expect(await overlaps(ring('a', 200, 200, 150, see), ring('b', 380, 200, 150, see), label('m', 350, 200, '压在线上'))).toEqual(['a and m overlap']);
  });

  test('rings around one middle lie on each other on purpose, but not over words or one another whole', async () => {
    const rings = [ring('a', 300, 300, 240), ring('b', 300, 300, 160), ring('c', 300, 300, 80, { text: 'Why' })];
    expect(await overlaps(...rings, label('x', 300, 100, 'What'), label('y', 300, 180, 'How'))).toEqual([]);
    expect(await overlaps(...rings.toReversed())).toEqual(['c and b overlap', 'c and a overlap', 'b and a overlap']);
    expect(await overlaps(ring('a', 300, 300, 240, { text: 'What' }), ring('b', 300, 300, 80))).toEqual(['a and b overlap']);
    expect(await overlaps(ring('a', 300, 300, 240), label('x', 300, 60, 'What'))).toEqual(['a and x overlap']);
  });

  test('things with words on a ground of their own still overlap', async () => {
    expect(await overlaps(node('a', 0, 0, '甲'), node('b', 80, 40, '乙'))).toEqual(['a and b overlap']);
    expect(await overlaps(node('a', 0, 0, '甲', { kind: 'ellipse' }), node('b', 120, 0, '乙', { kind: 'ellipse' }))).toEqual(['a and b overlap']);
    expect(await overlaps(ring('a', 200, 200, 150), node('b', 160, 180, '乙', { w: 80, h: 40 }))).toEqual(['a and b overlap']);
  });

  test('no board, one that cannot be read, an empty one', async () => {
    for (const codes of [[], ['{"board":1,"items":[{"id":"a"}]}'], [code([])]]) {
      const { found } = await scorer.score(TASK, codes);
      expect(found.board).toHaveLength(1);
      expect(CHECKS.filter((check) => found[check] !== null)).toEqual(['board']);
    }
  });

  const all = { ...DONE, ...SCENES };
  for (const [id, done] of Object.entries(all)) {
    test(`${id}: done well, it passes`, async () => expect(await wrong(taskOf(id), [code(done(taskOf(id)))])).toEqual({}));
  }

  test('each edit, each hard task and each scene can be passed', () => {
    expect(TASKS.filter((task) => task.seed || task.set).map((task) => task.id).filter((id) => !all[id])).toEqual([]);
  });

  // Or a run could fail for words that nobody asked it to write.
  test('what a scene is to show, its asking says', () => {
    const bare = (said: string) => said.replace(/\s/gu, '');
    for (const task of TASKS.filter((one) => one.set === 'scenes')) {
      expect([task.id, task.words.flat().filter((word) => !bare(task.ask).includes(bare(word)))]).toEqual([task.id, []]);
    }
  });

  // Or the scorer could take one thing for another, and pass a line that was never drawn.
  test('a name a connection goes by is said by one thing only', () => {
    for (const task of TASKS.filter((one) => one.set === 'hard')) {
      const things = DONE[task.id]!(task).filter((item) => item.kind !== 'line' && item.kind !== 'frame');
      const names = [...new Set([...task.links ?? [], ...task.unlinked ?? []].flat())];
      expect([task.id, names.filter((name) => things.filter((item) => String(item.text).includes(name)).length !== 1)]).toEqual([task.id, []]);
    }
  });

  // Or a run could not pass without changing what it was not asked to.
  test('before an edit nothing is wrong but what is to be done, and for tidying the mess', async () => {
    for (const task of TASKS.filter((one) => one.seed)) {
      const found = Object.keys(await wrong(task, [code(task.seed as unknown as Said[])]));
      const mess = task.id === 'tidy' ? ['overlap', 'through', 'lines', 'align'] : ['words', 'links', 'asked'];
      expect([task.id, found.filter((check) => !mess.includes(check))]).toEqual([task.id, []]);
      expect([task.id, found.length > 0]).toEqual([task.id, true]);
    }
  });
});
