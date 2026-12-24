// The demo's own blocks in Chinese: what they are called, and what they are shown with.

const CHINESE: Record<string, [english: string, chinese: string][]> = {
  book: [
    ['label: Book', 'label: 书'], ['label: Title', 'label: 书名'], ['label: By', 'label: 作者'], ['label: Year', 'label: 年份'], ['label: Score', 'label: 评分'],
    ['label: Status', 'label: 状态'], ['[Want to read, Reading, Read]', '[想读, 在读, 读过]'], ['label: Tags', 'label: 标签'], ['label: Link', 'label: 链接'], ['label: In a sentence', 'label: 一句话'],
    ['One book, with a word on it.', '一本书，和一句短评。'],
    ['title="A Field Guide to Puddles" by="Moss" year=2024 score=4 status="Read" note="Best read in wet shoes."', 'title="水洼图鉴" by="阿苔" year=2024 score=4 status="读过" note="适合穿着湿鞋读。"'],
    ['{{#if year}}, {{year}}', '{{#if year}}，{{year}}'],
  ],
  hours: [
    ['label: Hours', 'label: 时间线'], ['A day by the hour, one thing a line.', '一天里的事，一行一件。'],
    ['First drops', '落下第一滴'], ['The gutter overflows', '檐沟满了'], ['Birds', '鸟叫了'],
  ],
  letter: [
    ['label: Letter', 'label: 信'], ['label: Written at', 'label: 写于'], ['label: Got wet on the way', 'label: 路上淋湿了'],
    ['A few lines to somebody. The title is who it is to, the last line `— name` who it is from.', '写给某人的几句话。标题是收信人，最后一行 `— 名字` 是写信人。'],
    ['place="Under the bridge"', 'place="桥下"'], ['To whoever has my umbrella', '致拿走我伞的人'], ['Keep it. It is only a dry spell between us.', '伞送你了，反正雨还会再下。'], ['— Moss', '— 阿苔'],
    ['{{#if place}}, {{place}}', '{{#if place}}，{{place}}'],
  ],
  map: [['label: Map', 'label: 地图'], ['label: Corners', 'label: 四角'], ['A piece of the map, by its west, south, east and north.', '一块地图，按西、南、东、北四边取。']],
};

/** The file of a block, in the language the demo is in. */
export function blockIn(spoken: 'en' | 'zh', name: string, file: string): string {
  if (spoken === 'en') return file;
  return (CHINESE[name] ?? []).reduce((text, [english, chinese]) => {
    if (!text.includes(english)) throw new Error(`blocks/${name}.html no longer says ${english}`);
    return text.replace(english, () => chinese);
  }, file);
}

const READ = { Read: '读过', Reading: '在读' } as const;
/** What can be chosen in a block is in one language, so a text in the other one goes without. */
export const chosenIn = (spoken: 'en' | 'zh', lang: string, text: string): string => (lang === 'en' && spoken === 'en' ? text
  : text.replace(/ status="(Read|Reading)"/gu, (_, status: keyof typeof READ) => (lang === spoken ? ` status="${READ[status]}"` : '')));
