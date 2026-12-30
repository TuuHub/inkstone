// Each scene of the drawing benchmark (bench/board) done well, as boards-done.ts
// does the hard tasks: the scorer finds nothing wrong with them. Each mixes
// several kinds of thing, as what was asked for does.

import { line, node, type Said } from './boards-done.ts';

const at = (id: string, kind: string, x: number, y: number, text: string, more: object = {}) => node(id, x, y, text, { kind, ...more });
/** A thing whose id is its words. */
const say = (kind: string, x: number, y: number, text: string, more: object = {}) => at(text, kind, x, y, text, more);
const frame = (title: string, x: number, y: number, w: number, h: number) => ({ id: `f-${title}`, kind: 'frame', x, y, w, h, text: title });
const head = (text: string, w: number) => at('title', 'heading', 0, 0, text, { w });
const to = (from: string | number[], end: string | number[], more: object = {}) => line(`${String(from)}>${String(end)}`, from, end, more);
const plainly = { head: false };

function incident(): Said[] {
  const stat = (id: string, x: number, text: string) => at(id, 'stat', x, 56, text, { tone: 'red', w: 240 });
  return [
    head('支付故障复盘', 400),
    stat('lasted', 0, '38 分钟\n故障持续'), stat('failed', 276, '2316 笔\n失败订单'), stat('lost', 552, '41.7 万元\n少收'),
    frame('经过', 0, 176, 320, 528),
    at('when', 'timeline', 24, 232, '14:02 | 订单服务发版 v3.8.1\n14:09 | 支付失败告警响了\n14:15 | 陈静确认影响、拉群\n14:31 | 定位到数据库连接池耗尽\n14:38 | 回滚到 v3.8.0\n14:47 | 支付成功率恢复', { w: 272 }),
    frame('出事的链路', 360, 176, 808, 328),
    at('gateway', 'rect', 392, 248, 'API 网关'), at('order', 'rect', 592, 248, '订单服务'), at('pay', 'rect', 792, 248, '支付服务', { tone: 'red' }),
    at('wechat', 'rect', 992, 248, '微信支付'), at('db', 'cylinder', 800, 376, 'MySQL', { tone: 'red' }),
    to('gateway', 'order'), to('order', 'pay'), to('pay', 'wechat'), to('pay', 'db', { tone: 'red', text: '连接池耗尽', fromSide: 'bottom', toSide: 'top' }),
    at('rate', 'trend', 360, 528, '支付错误率\n14:00: 0.3%\n14:10: 18%\n14:20: 42%\n14:30: 47%\n14:40: 12%\n14:50: 0.4%', { w: 808, h: 176, tone: 'red' }),
    at('actions', 'table', 0, 728, '接下来要做的事 | 负责人 | 期限\n给连接池使用率加告警 | 李文博 | 10 月 25 日\n发版前补压测 | 张伟 | 11 月 1 日\n回滚做成一键 | 刘洋 | 11 月 8 日\n事务里不许调外部接口 | 陈静 | 10 月 30 日', { w: 1168 }),
  ];
}

function launch(): Said[] {
  /** By the week, from 1, and how many it takes. */
  const x = (week: number) => 112 + (week - 1) * 232;
  const task = (name: string, week: number, y: number, weeks = 1, more: object = {}) => say('rounded', x(week), y, name, { w: weeks * 232 - 56, h: 56, ...more });
  const risk = (name: string, week: number, y: number) => say('callout', x(week), y, name, { w: 216, tone: 'red' });
  const team = (name: string, y: number, h: number) => frame(name, 0, y, 1512, h);
  return [
    head('随行杯 Pro 发布计划', 480),
    ...[1, 2, 3, 4, 5, 6].map((week) => say('tag', x(week), 56, `第 ${week} 周`, { w: 176, tone: 'gray' })),
    team('产品', 96, 200), team('设计', 312, 136), team('研发', 464, 200), team('市场', 680, 200), team('客服', 896, 136),
    task('定价和卖点', 1, 152), task('灰度名单', 3, 152), task('发布复盘', 6, 152), risk('认证报告可能赶不上', 4, 232),
    task('主视觉和包装', 1, 368, 2), task('详情页', 3, 368),
    task('固件联调', 1, 520, 3), task('压力测试', 4, 520), task('版本冻结', 5, 520), risk('蓝牙芯片晚到一周', 2, 600),
    task('达人寄样', 3, 736), task('预热短视频', 4, 736), task('发布会', 5, 736, 1, { tone: 'blue' }), task('投放加码', 6, 736), risk('发布会场地没签约', 3, 816),
    task('话术培训', 4, 952), task('值班排班', 5, 952),
    to('固件联调', '压力测试'), to('压力测试', '版本冻结'), to('版本冻结', '发布会'),
    to('主视觉和包装', '详情页'), to('详情页', '预热短视频', { fromSide: 'right', toSide: 'left' }),
  ];
}

const STAGES = [
  ['听说', '在朋友圈看到同事打卡', '我也该动一动了', '好奇', '看不出离家最近的店在哪'],
  ['注册', '下载 App、用手机号注册', '怎么要填这么多', '有点烦', '身体信息表有 14 项'],
  ['挑教练', '翻教练主页、看评价', '哪个不会嫌我基础差', '纠结', '评价全是五星、分不出高下'],
  ['约课付款', '选时间、花 99 元买体验课', '万一去不了钱退不退', '犹豫', '退款规则藏在第三层页面'],
  ['到店上课', '前台签到、跟教练练 60 分钟', '别让我太丢人', '紧张', '找不到更衣室'],
  ['课后', '收到训练小结、被推荐 30 节课包', '刚上一节就推销', '满足又有点反感', '小结里没写下次练什么'],
] as const;

function journey(): Said[] {
  const x = (stage: number) => 112 + stage * 224;
  const row = (name: string, y: number) => at(`row-${name}`, 'text', 0, y, name, { w: 80 });
  return [
    head('第一次约私教课', 400),
    row('阶段', 72), row('在做什么', 168), row('心里想', 276), row('心情', 368), row('卡在哪', 471),
    ...STAGES.flatMap(([stage, does, thinks, feels, stuck], n) => [
      at(`s${n}`, 'terminal', x(n), 56, stage, { w: 176, h: 56, tone: 'blue' }),
      at(`d${n}`, 'rect', x(n), 144, does, { w: 176 }),
      at(`t${n}`, 'quote', x(n), 248, thinks, { w: 176, h: 80 }),
      at(`e${n}`, 'tag', x(n), 368, feels, { w: 176, tone: n === 0 ? 'green' : 'orange' }),
      at(`p${n}`, 'card', x(n), 424, `卡在\n${stuck}`, { w: 176, h: 118, tone: 'red' }),
    ]),
    ...STAGES.slice(1).map((_, n) => to(`s${n}`, `s${n + 1}`)),
    at('mood', 'trend', 112, 560, '心情起伏（满分 5 分）\n听说: 4\n注册: 2\n挑教练: 3\n约课付款: 2\n到店上课: 3\n课后: 4', { w: 1296, h: 200 }),
  ];
}

function screens(): Said[] {
  const phone = (name: string, x: number, y: number) => frame(name, x, y, 272, 552);
  const inside = (id: string, kind: string, x: number, y: number, text: string, more: object = {}) => at(id, kind, x + 16, y, text, { w: 240, ...more });
  const [left, middle, right, low] = [0, 440, 880, 640];
  return [
    phone('记一笔', left, 0), phone('首页', middle, 0), phone('我的', right, 0), phone('统计', middle, low),
    inside('spent', 'stat', middle, 56, '3280 元\n本月支出'), inside('left', 'stat', middle, 160, '1720 元\n预算还剩', { tone: 'green' }),
    inside('recent', 'list', middle, 264, '最近三笔\n午饭 32 元\n地铁 6 元\n超市 158.5 元', { h: 168 }),
    inside('add', 'button', middle, 440, '记一笔', { h: 40 }), inside('tabs', 'segments', middle, 496, '首页\n统计\n我的'),
    inside('money', 'field', left, 56, '金额\n0.00'), inside('kind', 'segments', left, 136, '餐饮\n交通\n购物\n娱乐'),
    inside('remark', 'field', left, 208, '备注\n写点什么'), inside('save', 'button', left, 296, '保存', { h: 40 }),
    inside('me', 'person', right, 56, '小林\n昵称'), inside('budget', 'field', right, 136, '月预算\n5000 元'),
    inside('alert', 'switch', right, 216, '超支提醒'), inside('export', 'button', right, 296, '导出账单', { h: 40 }), inside('out', 'button', right, 352, '退出登录', { h: 40, tone: 'red' }),
    inside('share', 'pie', middle, low + 56, '本月分类占比\n餐饮: 42%\n交通: 13%\n购物: 31%\n娱乐: 14%'),
    inside('weeks', 'bars', middle, low + 296, '每周支出\n第1周: 620\n第2周: 980\n第3周: 760\n第4周: 920'),
    to('f-首页', 'f-记一笔', { text: '点「记一笔」', fromSide: 'left', toSide: 'right' }),
    to('f-记一笔', 'f-首页', { text: '保存后', fromSide: 'right', toSide: 'left' }),
    to('f-首页', 'f-我的', { text: '点「我的」', fromSide: 'right', toSide: 'left' }),
    to('f-我的', 'f-首页', { text: '改完预算', fromSide: 'left', toSide: 'right' }),
    to('f-首页', 'f-统计', { text: '点「统计」', fromSide: 'bottom', toSide: 'top' }),
  ];
}

function review(): Said[] {
  const stat = (n: number, text: string, tone: string) => at(`k${n}`, 'stat', n * 296, 56, text, { w: 272, tone });
  return [
    head('三季度经营回顾', 400),
    stat(0, '1860 万元\n营收，同比增长 23%', 'green'), stat(1, '1590 万元\n回款', 'blue'), stat(2, '412 家\n付费客户', 'blue'), stat(3, '108%\n净续费率', 'green'),
    at('months', 'bars', 0, 176, '营收按月（万元）\n7月: 560\n8月: 610\n9月: 690', { w: 368, h: 240 }),
    at('from', 'pie', 392, 176, '钱从哪来（万元）\n订阅: 1240\n实施服务: 430\n其他: 190', { w: 368, h: 240 }),
    at('sales-name', 'text', 784, 176, '销售每一步还剩多少', { w: 376 }),
    at('sales', 'funnel', 784, 216, '线索: 3200\n有效商机: 860\n方案报价: 310\n签约: 96', { w: 376, h: 200 }),
    at('projects', 'quadrant', 0, 448, '价值高 · 投入小\n价值高 · 投入大\n价值低 · 投入小\n价值低 · 投入大\n@1 发票自动开具\n@1 续费提醒\n@2 数据中台\n@2 移动端重做\n@3 帮助中心改版\n@4 私有化定制', { w: 564, h: 320 }),
    at('goals', 'progress', 596, 448, '年度目标\n营收（万元）: 1860/2800\n新签客户（家）: 96/130', { w: 564 }),
    at('next', 'table', 596, 592, '下季度三件事 | 负责人\n续费提醒上线 | 周敏\n数据中台一期 | 李文博\n华南渠道招募 | 朱琳', { w: 564, h: 176 }),
  ];
}

const SHOP: [string, string[]][] = [
  ['选址', ['人流量', '租金', '周边竞品', '转让费']],
  ['证照', ['营业执照', '食品经营许可', '消防检查', '健康证']],
  ['装修', ['动线', '水电改造', '排烟', '座位区', '招牌灯箱']],
  ['设备', ['意式咖啡机', '磨豆机', '净水器', '制冰机', '收银系统']],
  ['产品', ['招牌拿铁', '手冲单品', '季节特调', '甜点供应', '定价']],
  ['人员', ['招咖啡师', '排班', '培训', '薪资']],
  ['营销', ['开业活动', '会员卡', '小红书', '邻里社群']],
  ['资金', ['启动资金 35 万', '备用金', '18 个月回本', '每天保本 120 杯']],
];

function mindmap(): Said[] {
  const tones = ['blue', 'green', 'orange', 'yellow'];
  /** One half: its branches from the top down, each beside the middle of its leaves. */
  const half = (branches: typeof SHOP, side: 1 | -1) => {
    let y = 0;
    return branches.flatMap(([branch, leaves], n) => {
      const top = y;
      y += leaves.length * 48 + 24;
      const [out, back] = side === 1 ? ['right', 'left'] as const : ['left', 'right'] as const;
      return [
        at(branch, 'rounded', side * 240 - 56, top + (leaves.length - 1) * 24 - 8, branch, { w: 112, h: 56, tone: tones[n] }),
        ...leaves.map((leaf, row) => at(leaf, 'terminal', side * 472 - 88, top + row * 48, leaf, { w: 176, h: 40, tone: tones[n] })),
        ...leaves.map((leaf) => to(branch, leaf, { ...plainly, fromSide: out, toSide: back })),
        to('shop', branch, { ...plainly, fromSide: out, toSide: back }),
      ];
    });
  };
  return [at('shop', 'ellipse', -80, 416, '社区咖啡店', { tone: 'red' }), ...half(SHOP.slice(0, 4), -1), ...half(SHOP.slice(4), 1)];
}

const PARTIES = [['phone', 'actor', '顾客手机'], ['till', 'rect', '收银台'], ['gate', 'hexagon', '支付网关'], ['risk', 'rect', '风控服务'], ['bank', 'cylinder', '银行']] as const;
/** From which party to which, and what is sent. */
const SENT = [
  [0, 1, '1. 出示付款码'], [1, 2, '2. 扣款：订单号、58 元'], [2, 3, '3. 风险评估'], [3, 2, '4. 风险分 12，放行'],
  [2, 4, '5. 扣款指令'], [4, 2, '6. 扣款成功'], [2, 1, '7. 支付成功'], [2, 0, '8. 推送账单'],
] as const;

function payment(): Said[] {
  const middle = (party: number) => 80 + party * 240;
  return [
    head('扫码付款的一笔请求', 400),
    // Before the messages, so that their words lie over these.
    ...PARTIES.map((_, n) => to([middle(n), 192], [middle(n), 680], { ...plainly, tone: 'gray' })),
    ...PARTIES.map(([id, kind, name], n) => at(id, kind, middle(n) - (kind === 'actor' ? 32 : kind === 'cylinder' ? 72 : kind === 'hexagon' ? 88 : 80), kind === 'actor' || kind === 'cylinder' ? 64 : 80, name,
      kind === 'actor' ? { h: 112 } : kind === 'cylinder' ? { h: 112 } : { h: 80 })),
    ...SENT.map(([from, end, text], n) => line(`m${n}`, [middle(from), 232 + n * 56], [middle(end), 232 + n * 56], { text })),
    at('over', 'callout', 160, 704, '例外：风险分超过 80，要顾客输支付密码才继续', { w: 400, tone: 'orange' }),
    at('slow', 'callout', 600, 704, '例外：银行 3 秒没回，网关主动查一次结果', { w: 400, tone: 'orange' }),
  ];
}

export const SCENES: Record<string, () => Said[]> = {
  'scene-incident': incident, 'scene-launch': launch, 'scene-journey': journey, 'scene-screens': screens,
  'scene-review': review, 'scene-mindmap': mindmap, 'scene-payment': payment,
};
