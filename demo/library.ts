// What stands around the demo's posts: who writes, where things are kept, and
// what an agent and a guest have said. The posts themselves are in `posts`.

import { NEW_SETTINGS, type SettingsFields, type SpaceFields, type TagFields } from '#core/shared/model.ts';
import type { Song } from '#core/shared/outside.ts';
import type { Says } from '#core/shared/says.ts';
import type { Tongue } from '#core/shared/words.ts';

/** Those who write along in the public demo: colleague.ts. Wren in the paper, the three friends in the case, and two out of the text that everybody begins with. */
export const WREN = 'p_0e4a7c52-6b1d-4f38-9c27-5a8e13d0b964';
export const EMMA = 'p_3c1f9a40-7d25-4e8b-a6f1-92b7e04d5c18';
export const GRACE = 'p_8e62b7d1-05f4-4a39-b8c0-1d73f6a2e945';
export const KATE = 'p_b57d0e2c-9a83-4c16-8f4e-60c9d1b3a7f2';
export const FERRYMAN = 'p_cf3f9b60-1de6-4de5-ac62-353023375349';
export const TRAVELLER = 'p_003f3e98-25c6-4f24-9796-92c56b8a769a';
/** Their names say it wherever they stand: at the caret, in the margin, on the face. */
export const PLAYED: Record<string, { author: string; zh: string; en: string; ja?: string; email: string; avatar: string }> = {
  [WREN]: { author: 'demo-wren', zh: 'Wren', en: 'Wren', email: 'wren@example.com', avatar: '/face/7.svg' },
  [EMMA]: { author: 'demo-emma', zh: '小雅', en: 'Emma', email: 'emma@example.com', avatar: '/face/18.svg' },
  [GRACE]: { author: 'demo-grace', zh: '嘉宁', en: 'Grace', email: 'grace@example.com', avatar: '/face/66.svg' },
  [KATE]: { author: 'demo-kate', zh: '晓琳', en: 'Kate', email: 'kate@example.com', avatar: '/face/72.svg' },
  [FERRYMAN]: { author: 'demo-ferryman', zh: '船夫', en: 'Mom', ja: '小童', email: 'ferryman@example.com', avatar: '/face/31.svg' },
  [TRAVELLER]: { author: 'demo-traveller', zh: '金陵人', en: 'Emerson', ja: '山守', email: 'traveller@example.com', avatar: '/face/44.svg' },
};
export const calledIn = (id: string, lang: Tongue): string => PLAYED[id]![lang] ?? PLAYED[id]!.en;
export const nameOf = (id: string, lang: Tongue): string => calledIn(id, lang) + { zh: '（演示）', en: ' (demo)', ja: '（デモ）' }[lang];

export const SETTINGS_HERE: Partial<SettingsFields> = { name: NEW_SETTINGS.name, languages: ['zh', 'en'], music: true, credits: true, comments: true };
export const authorsHere = (lang: 'zh' | 'en'): SettingsFields['authors'] => [
  { id: 'demo-yan', name: OWNER_HERE[lang], url: '', avatar: '', bio: lang === 'zh' ? '写去过的地方和做过的菜。' : 'Writes about places and dinners.', person: 'owner' },
  { id: 'demo-moss', name: 'Moss Keller', url: 'https://example.com/moss', avatar: '', bio: lang === 'zh' ? '每周三跑步。' : 'Runs on Wednesdays.' },
];
export const OWNER_HERE = { zh: '林妍', en: 'Yan', email: 'yan@example.com', avatar: 'cat-face.jpg' };

/** By the folder their posts are in. `en`: its name for whoever reads English. */
export const SPACES: Record<string, { id: string; en?: string; set: Partial<SpaceFields> }> = {
  notes: { id: 'demo-notes', en: 'Notes', set: { name: '笔记', icon: '🗒️', kind: 'notes', order: 1 } },
  diary: { id: 'demo-diary', en: 'Diary', set: { name: '日记', kind: 'notes', sort: 'date', order: 2 } },
  club: { id: 'demo-club', en: 'Wednesday Runners', set: { name: '周三夜跑', icon: '🏃', kind: 'site', order: 3 } },
  guide: { id: 'demo-guide', en: 'House Guide', set: { name: '民宿入住手册', kind: 'site', sort: 'hand', order: 4 } },
};

/** Which page says how things are written in a space, by the space. */
export const CONVENTIONS: Record<string, string> = { default: 'demo-note-conventions' };

/** What the site of the runners says of itself: every week has two answers it shows in a chart. */
export const CLUB_SAYS: Record<'zh' | 'en', Says> = {
  zh: { at: 'https://runners.example.com/.well-known/inkstone.json', fields: [
    { key: 'km', label: '平均距离（公里）', type: 'number', min: 0, required: true },
    { key: 'mood', label: '感受', type: 'choice', options: ['轻松', '刚好', '冷', '不想再跑'] },
  ] },
  en: { at: 'https://runners.example.com/.well-known/inkstone.json', fields: [
    { key: 'km', label: 'Average distance, km', type: 'number', min: 0, required: true },
    { key: 'mood', label: 'How it felt', type: 'choice', options: ['Easy', 'Just right', 'Cold', 'Never again'] },
  ] },
};

export const TAGS: (Partial<TagFields> & { slug: string; name: string })[] = [
  { slug: 'travel', name: '旅行', 'name:en': 'Travel' },
  { slug: 'kitchen', name: '厨房', 'name:en': 'Kitchen' },
  { slug: 'work', name: '工作', 'name:en': 'Work' },
  { slug: 'books', name: '读书', 'name:en': 'Books' },
  { slug: 'home', name: '家', 'name:en': 'Home' },
];

/** Who reads the posts out. What they said lies in `speech`: see speak.ts. */
export const SPEECH_HERE = {
  maker: 'custom', address: 'https://speech.example.com/v1', models: { custom: 'kokoro' }, voices: { custom: 'zf_001' },
  // What a voice would spell out.
  says: [['CNY', 'yuan']],
};
/** Texts there is a reading of. `out`: made already, and heard by readers. The others have it once somebody asks for it. */
export const READINGS: { post: string; lang: string; voice?: string; out?: true }[] = [
  { post: 'demo-trip', lang: 'zh', out: true },
  { post: 'demo-trip', lang: 'en', voice: 'af_maple', out: true },
  { post: 'demo-recipe', lang: 'zh' },
  { post: 'demo-recipe', lang: 'en', voice: 'af_maple' },
];
/** What the settings offer to try a voice with, in both languages. */
export const TRIED = ['你饿不饿？我煮碗面给你吃。', 'Are you hungry? I will make you some noodles.'];
/** A place that hears of each post, and a repository that is given each. Neither is there: demo/elsewhere.ts answers for both. */
export const LISTENER = 'https://hooks.example.com/new-post';
export const REPOSITORY = { address: 'https://git.example.com/inkstone/site', key: 'demo' };

/** What Apple's catalogue says of it, so that nobody has to be asked. */
export const SONGS: Song[] = [{
  id: '1481992568', title: '24 Préludes, Op. 28: No. 15 in D-Flat Major. Sostenuto "Raindrop"', artist: 'Lang Lang', album: 'Piano Book (Encore Edition)', year: '2019',
  artwork: 'https://is1-ssl.mzstatic.com/image/thumb/Music124/v4/e9/36/e6/e936e6db-2f0d-6a89-e12e-f7b116fdbb70/19UMGIM71917.rgb.jpg/200x200bb.jpg',
  preview: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview211/v4/40/f7/42/40f74280-fd24-52c9-47d4-8337c5c58343/mzaf_6389239146424341879.plus.aac.p.m4a',
  url: 'https://music.apple.com/us/album/24-pr%C3%A9ludes-op-28-no-15-in-d-flat-major-sostenuto-raindrop/1481992380?i=1481992568',
}];

/** Whoever comes in for the first time begins in this one, which they know from the first page (demo/landing/words.ts). `demo-start` says what Inkstone does. */
export const FIRST = 'demo-lake';
/** The longest one, with three others writing in it. */
export const CASE = 'demo-case';

/** What an agent does once everything is there, as it would over MCP. */
export const AGENT = 'Drizzle';
/** Others that work on the same texts, so that there is a crowd somewhere. */
export const MORE_AGENTS = ['Puddle', 'Barometer', 'Eaves'];
/** `spoken`: only where whoever comes in reads that. */
export const AGENT_DOES: { by?: string; spoken?: Tongue; name: string; arguments: Record<string, unknown> }[] = [
  // Out already, and changed since by somebody else than the owner.
  { name: 'edit_post', arguments: { post: 'demo-recipe', lang: 'zh', edits: [{ find: '小火炖一个半小时。', replace: '小火炖一个半小时，中途不要开盖。' }] } },
  { name: 'edit_post', arguments: { post: 'demo-recipe', lang: 'en', edits: [{ find: 'simmer for an hour and a half.', replace: 'simmer for an hour and a half with the lid on.' }] } },
  { by: 'Puddle', name: 'set_post', arguments: { post: 'demo-recipe', tags: ['kitchen', 'home'] } },
  // One matter in three posts, to be looked over as one.
  ...([
    ['zh', { 'demo-build': 'Docker 分层、测试分片、少传产物：三处改动，把构建从九分钟降到九十秒。', 'demo-books': '浮生六记、傲慢与偏见、瓦尔登湖、野草：四本旧书，每本一句话。', 'demo-year': '搬家、修屋顶、带爸妈出门：这一年记下来的事。' }],
    ['en', { 'demo-build': 'Docker layers, tests in four parts, fewer uploads: a build from nine minutes to ninety seconds.', 'demo-books': 'Shen Fu, Austen, Thoreau and Eliot, a sentence on each.', 'demo-year': 'A move, a roof and a trip with my parents: one year in short.' }],
  ] as const).flatMap(([spoken, all]) => Object.entries(all).map(([post, seo_description]) => ({ by: 'Barometer', spoken, name: 'set_post', arguments: { post, seo_description, why: { zh: '给草稿补上搜索描述', en: 'Search descriptions for the drafts' }[spoken] } }))),
  { by: 'Eaves', spoken: 'zh', name: 'add_comment', arguments: { post: 'demo-recipe', text: '「二十五分钟」只算切和炒，擦锅的时间要不要也算进去？' } },
  { by: 'Eaves', spoken: 'en', name: 'add_comment', arguments: { post: 'demo-recipe', text: 'Are the twenty-five minutes with or without washing the pot?' } },
  { spoken: 'zh', name: 'add_comment', arguments: { post: 'demo-build', on: '同一个端口', text: '可以写一下端口后来怎么分的，读者多半会遇到。' } },
  { spoken: 'en', name: 'add_comment', arguments: { post: 'demo-build', on: 'they shared a port', text: 'Say how the ports are given out now? Readers will run into the same.' } },
  { spoken: 'zh', name: 'suggest_edits', arguments: { post: 'demo-build', edits: [
    { find: '最慢的是装依赖。', replace: '最慢的是装依赖，占了一半的时间。', why: '图里有这个数，结论里值得说一次' },
    { find: '同一台机器，各跑十次取中位数', replace: '同一台机器，改动前后各跑十次，取中位数' },
  ] } },
  { spoken: 'en', name: 'suggest_edits', arguments: { post: 'demo-build', edits: [
    { find: 'It was the install.', replace: 'It was the install, which took half of the time.', why: 'The chart has the number, and it is worth saying once' },
    { find: 'The same machine, median of ten runs', replace: 'The same machine, median of ten runs before and ten after' },
  ] } },
  { spoken: 'zh', name: 'suggest_edits', arguments: { post: CASE, edits: [{ find: '老周百分之一百二十出轨了。', replace: '老周有事瞒着小雅。', why: '现有证据只能证明他说谎，还不能证明出轨' }] } },
  { spoken: 'en', name: 'suggest_edits', arguments: { post: CASE, edits: [{ find: 'Neil is a hundred and twenty per cent cheating.', replace: 'Neil is hiding something from Emma.', why: 'So far the evidence shows that he lies, not that he cheats' }] } },
  { spoken: 'zh', name: 'suggest_edits', arguments: { post: FIRST, edits: [{ find: '独往湖心亭', replace: '同往湖心亭', why: '舟中人有两三粒，不止他一个' }] } },
  { spoken: 'en', name: 'suggest_edits', arguments: { post: FIRST, edits: [{ find: 'I lived alone', replace: 'I lived near Mom', why: 'His washing was done out of the house, so somebody did it' }] } },
  { spoken: 'ja', name: 'suggest_edits', arguments: { post: FIRST, edits: [{ find: 'ひとり日野山', replace: 'ふたり日野山', why: '小童が毎日来ているので、ひとりではありません' }] } },
  { spoken: 'zh', name: 'publish_post', arguments: { post: 'demo-build', note: '有两处小建议，看过就可以发。' } },
  { spoken: 'en', name: 'publish_post', arguments: { post: 'demo-build', note: 'Two small suggestions. Otherwise ready.' } },
];
/** Another name for the site, made of the one it has. */
export const weekly = (site: string, lang: 'zh' | 'en'): string => (lang === 'zh' ? `${site}周刊` : `${site} Weekly`);
/** What it asks the owner for: these two are done only once somebody says yes. */
export const AGENT_ASKS = [
  { name: 'set_settings', arguments: { name: weekly(NEW_SETTINGS.name, 'en') } },
  { name: 'delete', arguments: { post: 'demo-archived' } },
];
/** What was said in the margin before the visitor came: who, and what the others answered. */
export const THREADS: { post: string; spoken: Tongue; on: string; says: [first: [by: string, text: string], ...answers: [by: string, text: string][]] }[] = [
  { post: FIRST, spoken: 'zh', on: '舟中人两三粒', says: [[FERRYMAN, '两三粒，哪一粒是我？'], [TRAVELLER, '在划船的那粒。']] },
  { post: FIRST, spoken: 'en', on: 'three for society', says: [[FERRYMAN, 'Three chairs, and I always stood.'], [TRAVELLER, 'I was in the third one. Sorry.']] },
  { post: FIRST, spoken: 'ja', on: '広さはわづかに方丈', says: [[FERRYMAN, '三人入るとせまい。'], [TRAVELLER, 'おまえが走りまわるからだ。']] },
  { post: CASE, spoken: 'zh', on: '只有葱油味', says: [[EMMA, '他说过他对葱过敏。'], [GRACE, '可能是隔壁工位的葱。'], [KATE, '嘉宁，你怎么总帮他说话？']] },
  { post: CASE, spoken: 'zh', on: '二十六年前的事', says: [[KATE, '老周今年二十八。二十六年前他两岁，能有什么事？'], [GRACE, '早熟。']] },
  { post: CASE, spoken: 'zh', on: '戴的人是嘉宁。', says: [[KATE, '这一行是谁划掉的？']] },
  { post: CASE, spoken: 'en', on: 'He smells of spring onions.', says: [[EMMA, 'He told me he was allergic.'], [GRACE, 'It could be the person at the next desk.'], [KATE, 'Grace, why do you always take his side?']] },
  { post: CASE, spoken: 'en', on: 'What happened twenty-six years ago', says: [[KATE, 'Neil is twenty-eight. He was two. What can have happened?'], [GRACE, 'He was an early developer.']] },
  { post: CASE, spoken: 'en', on: 'It was Grace.', says: [[KATE, 'Who struck this out?']] },
  { post: CASE, spoken: 'zh', on: '因为他平时戴口罩', says: [[KATE, '两个月，没认出自己的脸？'], [GRACE, '面太好吃，他没抬过头。']] },
  { post: CASE, spoken: 'en', on: 'because of the mask', says: [[KATE, 'Two months, and he did not know his own face?'], [GRACE, 'The noodles are that good. He never looked up.']] },
  { post: 'demo-letter', spoken: 'zh', on: '不开门，也不肯签名', says: [[KATE, '302 很可疑。我申请立案。'], [EMMA, '你先把上一个案子的面吃完。']] },
  { post: 'demo-letter', spoken: 'zh', on: '字迹比较用力', says: [[EMMA, '八次。他说他在加班。']] },
  { post: 'demo-letter', spoken: 'en', on: "Won't open the door, won't sign", says: [[KATE, '302 looks suspicious. I want to open a case.'], [EMMA, 'Finish the noodles from the last one first.']] },
  { post: 'demo-letter', spoken: 'en', on: 'She pressed rather hard.', says: [[EMMA, 'Eight times. He told me he was working late.']] },
  { post: 'demo-invite', spoken: 'zh', on: '负责哭，纸巾自备', says: [[KATE, '为什么我坐过道，猫坐桌子底下？它离鱼更近。'], [EMMA, '它按过爪印，你没有。']] },
  { post: 'demo-invite', spoken: 'zh', on: '空了二十六年，谁也不许坐', says: [[GRACE, '我先去煮碗面。'], [KATE, '她又哭了。']] },
  { post: 'demo-invite', spoken: 'en', on: 'Does the crying. Brings her own tissues', says: [[KATE, 'Why am I on the aisle and the cat under the table? It is closer to the fish.'], [EMMA, 'The cat signed. You did not.']] },
  { post: 'demo-invite', spoken: 'en', on: 'Kept free for twenty-six years. Nobody else sits here', says: [[GRACE, 'I have to go and make some noodles.'], [KATE, 'She is crying again.']] },
];
export const GUEST = {
  post: 'demo-note-lines',
  zh: { name: '小满的妹妹', on: '桌游，选人多能玩的', text: '我带一副扑克，就不用带桌游了。' },
  en: { name: 'Xiaoman’s sister', on: 'A board game for more than two', text: 'I have a pack of cards. That will do for all of us.' },
};
/** Somebody who may comment on the site's posts, and asks its owner something. */
export const FRIEND = {
  post: 'demo-books',
  zh: { name: '小满', on: '谁借走的，请在旁边说一声。', text: '在我这儿，看到一半。春节带去海边还你，可以吗？' },
  en: { name: 'Xiaoman', on: 'If that was you, say so in the margin.', text: 'It was me. I am halfway through. Can I give it back at the sea?' },
};

/** Something long, to scroll through: forty days, a heading each. */
export function fortyDays(): string {
  const skies = ['Grey from edge to edge.', 'A bright line in the west, gone by ten.', 'Low cloud, sitting on the chimneys.', 'It rained before anybody was up, and went on.', 'Drizzle, the kind that you only see against a dark door.'];
  const streets = ['The baker has put a mat out, and then a second mat for the first one.', 'Someone went by under a tablecloth.', 'The bus came with its lights on and nobody in it.', 'Children have given the big puddle a name.', 'The post was wet, and only the ink on the bills held.', 'A chair stood in the road and was let be.', 'Two people shared an umbrella too small for one.'];
  const roofs = ['The leak over the stairs has moved a step down.', 'I emptied the bucket twice.', 'The gutter holds.'];
  const of = (list: string[], day: number) => list[day % list.length]!;
  return Array.from({ length: 40 }, (_, index) => {
    const day = index + 1;
    return [`## Day ${day}`, `${of(skies, day * 2)} ${of(streets, day * 3)}`, `${of(roofs, day)} ${of(streets, day * 3 + 4)} ${(day * 37) % 61} mm since yesterday.`, ...(day % 8 ? [] : ['> Still.'])].join('\n\n');
  }).join('\n\n');
}
