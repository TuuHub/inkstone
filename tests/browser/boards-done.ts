// Each edit and each hard task of the drawing benchmark (bench/board) done well:
// a board the scorer finds nothing wrong with, so that it can be passed. Where a
// thing stands a little off its row, or a line is told its sides, that is what
// keeps the lines clear of the things and of each other.

import type { Side } from '#widgets/board.ts';
import type { Task } from '../../bench/board/score.ts';

export type Said = Record<string, unknown> & { id: string };
export const node = (id: string, x: number, y: number, text: string, more: object = {}): Said => ({ id, kind: 'rect', x, y, text, ...more });
export const line = (id: string, from: string | number[], to: string | number[], more: object = {}): Said => ({ id, kind: 'line', from, to, ...more });

/** A thing whose id is its words, and a frame. */
const box = (name: string, x: number, y: number, more: object = {}) => node(name, x, y, name, more);
const frame = (title: string, x: number, y: number, w: number, h: number): Said => ({ id: title, kind: 'frame', x, y, w, h, text: title });
/** By the line, by which sides it leaves and reaches. */
type Sides = Record<string, [Side?, Side?]>;
const sided = (items: Said[], sides: Sides): Said[] => items.map((item) => {
  const [fromSide, toSide] = sides[item.id] ?? [];
  return { ...item, ...(fromSide ? { fromSide } : {}), ...(toSide ? { toSide } : {}) };
});
const between = (from: string, to: string) => line(`${from}>${to}`, from, to);
/** A line for each connection the task asks for. */
const asked = (task: Task, sides: Sides = {}) => sided(task.links!.map(([from, to]) => between(from!, to!)), sides);

/** The seed with some of it changed, and more. */
const patched = (task: Task, changes: Record<string, object>, ...more: Said[]) => [...(task.seed as unknown as Said[]).map((item) => ({ ...item, ...changes[item.id] })), ...more];

export const DONE: Record<string, (task: Task) => Said[]> = {
  'insert-step': (task) => patched(task, { publish: { y: 408 }, retro: { y: 544 }, b: { to: 'legal' } }, { id: 'legal', kind: 'rounded', x: 0, y: 272, text: '法务审核' }, line('d', 'legal', 'publish')),
  recolour: (task) => patched(task, { pay: { tone: 'red' }, search: { tone: 'red' }, push: { text: '通知中心\n负责人：小李' } }),
  'add-column': (task) => patched(task, { done: { x: 840 } }, { id: 'test', kind: 'kanban', x: 560, y: 0, text: '待测试\n支付回归\n兼容性检查' }),
  tidy: (task) => patched(task, { signup: { x: 0, y: 0 }, verify: { x: 0, y: 136 }, profile: { x: 0, y: 272 }, plan: { x: 0, y: 408 }, start: { x: 0, y: 544 }, note: { x: 280, y: 408 } }),

  'big-flow': (task) => [
    box('用户下单', 0, 0), box('风控校验', 0, 136), box('在线支付', 0, 272), box('检查库存', 32, 408), box('锁定库存', 0, 544),
    box('生成拣货单', 0, 680), box('仓库拣货', -64, 816), box('打包复核', 0, 952), box('称重贴单', -48, 1088), box('交接快递', 0, 1224),
    box('干线运输', 0, 1360), box('末端派送', -96, 1496), box('用户验货', 0, 1616), box('确认收货', -32, 1768), box('提交售后单', 0, 1904),
    box('售后审核', 0, 2040), box('评价晒单', 0, 2176), box('订单归档', 0, 2312),
    box('人工复核', 280, 136), box('取消订单', 560, 232), box('超时关单', 280, 272), box('采购补货', 232, 408),
    box('拒收登记', 280, 1632), box('退货入库', 280, 1768), box('原路退款', 280, 1904),
    ...asked(task, {
      '人工复核>在线支付': ['top', 'top'], '人工复核>取消订单': ['top', 'right'], '在线支付>超时关单': ['bottom', 'bottom'], '检查库存>采购补货': ['bottom', 'right'],
      '打包复核>仓库拣货': ['right'], '称重贴单>交接快递': ['right'], '取消订单>订单归档': ['left', 'top'],
    }),
  ],

  'big-architecture': (task) => [
    frame('接入层', 0, 0, 1120, 320), frame('业务服务', 0, 400, 1120, 200), frame('支撑服务', 0, 720, 1120, 200), frame('数据层', 0, 1040, 1120, 200), frame('外部系统', 1240, 400, 240, 840),
    node('Web', 80, 56, 'Web 端'), box('App', 360, 56), box('小程序', 640, 56), node('网关', 336, 216, 'API 网关'),
    box('用户服务', 80, 464), box('商品服务', 360, 464), box('订单服务', 640, 464), box('支付服务', 920, 464),
    box('推荐服务', 80, 784), box('搜索服务', 360, 784), box('风控服务', 736, 784), box('通知服务', 920, 784),
    box('Redis', 80, 1120), box('Elasticsearch', 360, 1104), box('MySQL', 640, 1104), box('Kafka', 936, 1072),
    box('对象存储', 1280, 464), box('微信支付', 1280, 640), box('物流接口', 1280, 816), box('短信平台', 1280, 1104),
    ...asked(task, {
      'Web>网关': ['left', 'top'], '小程序>网关': ['left', 'left'], '网关>用户服务': [undefined, 'top'], '网关>订单服务': ['right', 'left'],
      '网关>支付服务': [undefined, 'top'], '网关>推荐服务': ['bottom', 'top'], '用户服务>Redis': ['right'], '订单服务>商品服务': ['right', 'top'],
      '订单服务>物流接口': ['right', 'left'], '支付服务>微信支付': ['bottom', 'bottom'], '支付服务>MySQL': ['right', 'top'],
      '推荐服务>Elasticsearch': ['bottom'], 'Kafka>搜索服务': [undefined, 'left'],
    }),
  ],

  'big-org': (task) => {
    const [boss, links] = ['王建国', task.links!];
    const heads = links.filter(([from]) => from === boss).map(([, head]) => head!);
    const roles = ['研发总监', '产品总监', '市场总监', '运营总监'];
    const staff = links.filter(([from]) => from !== boss).map(([head, name]) => [head!, name!] as const);
    return [
      node(boss, 360, 0, `总经理\n${boss}`),
      ...heads.flatMap((head, column) => [
        node(head, column * 240, 160, `${roles[column]}\n${head}`),
        ...staff.filter(([from]) => from === head).map(([, name], row) => box(name, column * 240 + 40, 280 + row * 104)),
      ]),
      ...asked(task, Object.fromEntries([...heads.map((head) => [`${boss}>${head}`, ['bottom', 'top']]), ...staff.map(([head, name]) => [`${head}>${name}`, ['left', 'left']])]) as Sides),
    ];
  },

  swimlane: (task) => {
    const step = (name: string, lane: number, column: number) => box(name, 80 + column * 240, lane * 200 + 56);
    return [
      ...['客户', '销售', '财务', '仓库'].map((name, lane) => frame(name, 0, lane * 200, 2480, 176)),
      step('提出询价', 0, 0), step('确认报价', 0, 2), step('签收货物', 0, 7), step('支付尾款', 0, 8),
      step('整理需求', 1, 0), step('制作报价单', 1, 1), step('修改报价', 1, 2), step('创建订单', 1, 3), step('上门回访', 1, 9),
      step('审核信用', 2, 3), step('催收定金', 2, 4), step('开具发票', 2, 7), step('核销回款', 2, 9),
      step('备货', 3, 4), step('缺货调拨', 3, 5), step('出库发货', 3, 6),
      ...asked(task, { '修改报价>确认报价': ['left', 'top'], '备货>缺货调拨': ['left', 'right'], '备货>出库发货': ['bottom'] }),
    ];
  },

  // Nothing that was there is moved; some of its lines go another way, to make room.
  'grow-architecture': (task) => sided(patched(
    task, {},
    box('推荐服务', 712, 280), box('审核服务', 280, 424), box('对象存储', 528, 664, { kind: 'cylinder' }), box('邮件平台', 1080, 568),
    between('gateway', '推荐服务'), between('推荐服务', 'redis'), between('推荐服务', 'es'), between('content', '审核服务'),
    between('content', '对象存储'), between('审核服务', '对象存储'), between('order', '邮件平台'), between('审核服务', '邮件平台'),
  ), {
    'content-redis': ['left', 'top'], 'order-pay': [undefined, 'bottom'], 'user-sms': ['right', 'right'],
    'content>对象存储': ['left', 'bottom'], 'order>邮件平台': ['bottom', 'left'], '审核服务>邮件平台': ['bottom', 'bottom'],
  }),

  'insert-steps': (task) => {
    const added = ['安全扫描', '合并主干', '构建镜像'];
    const lower = Object.fromEntries(['submit', 'test', 'staging', 'canary', 'release', 'retro', 'note-canary'].map((id) => [id, { y: (task.seed!.find((item) => item.id === id) as unknown as { y: number }).y + 3 * 128 }]));
    return patched(
      task, { ...lower, l7: { to: added[0] } },
      ...added.map((name, at) => box(name, 0, (8 + at) * 128, { kind: 'rounded' })),
      ...added.map((name, at) => between(name, added[at + 1] ?? 'submit')),
    );
  },
};
