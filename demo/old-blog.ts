// An old blog that is nowhere, so that a visitor can bring one over: the demo
// asks no address they name. It answers as WordPress does, with a feed of ten
// posts to a page, and in the language it is asked in.

/** Belongs to nobody, by RFC 2606. */
export const OLD_BLOG = 'example.com';
const HOME = `https://${OLD_BLOG}`;
const PAGE = 10;
const ABOUT = { zh: ['雨量日记', '每个月记一次，量杯放在窗台上。'], en: ['Rain Diary', 'Once a month, from a cup on the windowsill.'] } as const;
const TAGS: Record<string, [zh: string, en: string]> = { gauge: ['量杯', 'The cup'], roof: ['屋顶', 'The roof'], street: ['街上', 'In the street'] };

/** Title and text, first in Chinese and then in English. */
type Entry = [day: string, slug: string, tag: keyof typeof TAGS, zh: [string, string], en: [string, string]];
const ENTRIES: Entry[] = [
  ['2019-02-17', 'a-cup-on-the-windowsill', 'gauge', ['窗台上的杯子', '今天把一只量杯放到窗台上。没有别的打算，只想知道一场雨到底有多少。'], ['A cup on the windowsill', 'Today I put a measuring cup on the windowsill. No plan behind it. I only want to know how much a rain is.']],
  ['2019-03-24', 'eleven-millimetres', 'gauge', ['十一毫米', '一夜的雨，听起来像要把街冲走，早上一看，十一毫米。声音和水是两回事。'], ['Eleven millimetres', 'It rained all night and sounded as if the street would go with it. In the morning there were eleven millimetres. The noise and the water are two things.']],
  ['2019-04-14', 'the-cat-drinks', 'gauge', ['猫喝了一口', '这个月的数字不准。隔壁的猫喝过，喝了多少它不说。'], ['The cat had some', 'This month’s number is wrong. The cat from next door drank from the cup, and does not say how much.']],
  ['2019-05-19', 'under-the-bridge', 'street', ['桥下', '桥下站了七个人，谁也不认识谁。雨小了以后，大家还是多站了一会儿。'], ['Under the bridge', 'Seven of us stood under the bridge, and nobody knew anybody. When it let up we stayed a little longer all the same.']],
  ['2019-06-23', 'first-leak', 'roof', ['第一处漏', '屋顶漏了。找到的办法是躺在地板上，等下一滴落下来。'], ['The first leak', 'The roof leaks. The way to find the place is to lie on the floor and wait for the next drop.']],
  ['2019-07-21', 'ninety-six', 'gauge', ['九十六', '九十六毫米，杯子满了，后面的都没有量到。下个月换一只大的。'], ['Ninety-six', 'Ninety-six millimetres, and the cup was full. What came after was not measured. A bigger one next month.']],
  ['2019-08-18', 'a-bigger-cup', 'gauge', ['大一点的杯子', '换了大杯子，然后整个月没有下雨。'], ['A bigger cup', 'I got the bigger cup, and then it did not rain all month.']],
  ['2019-09-15', 'the-umbrella-seller', 'street', ['卖伞的人', '地铁口卖伞的人告诉我，他看的不是天气预报，是大家出门时抬不抬头。'], ['The umbrella seller', 'The man who sells umbrellas by the station does not read the forecast. He watches whether people look up as they leave.']],
  ['2019-10-20', 'smell', 'street', ['气味', '雨前的气味有个名字，雨后的没有。我更喜欢后一种。'], ['The smell', 'The smell before rain has a name. The one after it has none, and it is the one I like.']],
  ['2019-11-17', 'gutters', 'roof', ['檐沟', '清了一次檐沟：树叶、一只羽毛球、一把钥匙。钥匙不是我的。'], ['Gutters', 'I cleared the gutter: leaves, a shuttlecock, a key. The key is not mine.']],
  ['2019-12-22', 'a-year-almost', 'gauge', ['快一年了', '加起来八百二十四毫米，差不多到我的腰。'], ['Almost a year', 'It comes to eight hundred and twenty-four millimetres, about up to my waist.']],
  ['2020-01-19', 'snow-counts', 'gauge', ['雪也算', '雪要等它化了再量。十厘米的雪，杯子里只剩下八毫米。'], ['Snow counts too', 'Snow has to melt before it is measured. Ten centimetres of it leave eight millimetres in the cup.']],
  ['2020-02-16', 'the-key', 'roof', ['那把钥匙', '檐沟里的钥匙，试了楼里所有的信箱。它打开的是一个空的。'], ['The key', 'I tried the key from the gutter on every letterbox in the house. The one it opens is empty.']],
  ['2020-03-22', 'rain-on-tin', 'roof', ['铁皮上的雨', '对面换了铁皮屋顶，现在每场雨我都能提前两秒听见。'], ['Rain on tin', 'The house across the street has a tin roof now, so I hear every rain two seconds early.']],
  ['2020-04-19', 'nobody-out', 'street', ['街上没有人', '下了一整天，街上没有人，水洼第一次平得像玻璃。'], ['Nobody out', 'It rained all day with nobody in the street, and for once the puddles lay as flat as glass.']],
  ['2020-05-17', 'letters', 'roof', ['信', '往那个空信箱里放了一张纸条，写着这个月的毫米数。'], ['A letter', 'I put a note into the empty letterbox, with this month’s millimetres on it.']],
  ['2020-06-21', 'an-answer', 'roof', ['有回信', '信箱里多了一张纸条：「我这边量到的比你多两毫米。」'], ['An answer', 'There was a note in the letterbox: “I have two millimetres more than you.”']],
  ['2020-07-19', 'two-cups', 'gauge', ['两只杯子', '原来四楼也有人在量雨。我们商量了一下，差的两毫米是风。'], ['Two cups', 'Somebody on the fourth floor measures the rain as well. We talked it over: the two millimetres are the wind.']],
  ['2020-08-23', 'the-long-one', 'gauge', ['最长的一场', '下了三天。第二天开始没有人再说「等雨停了」。'], ['The long one', 'It went on for three days. From the second on, nobody said “when it stops” any more.']],
  ['2020-09-20', 'lent', 'street', ['借出去的伞', '把伞借给一个在门口等雨停的人，没有问名字。'], ['Lent', 'I lent my umbrella to somebody who was waiting in the doorway. I did not ask for a name.']],
  ['2020-10-18', 'returned', 'street', ['还回来的伞', '伞挂在门把手上，干的，叠得比我自己叠的好。'], ['Returned', 'The umbrella hung on the door handle, dry, and folded better than I ever do it.']],
  ['2020-11-15', 'dry-month', 'gauge', ['没有雨的一个月', '零。写下来以后觉得，零也是一个数字，照样要每天去看一眼。'], ['A dry month', 'Nought. Having written it down I find that it is a number too, and has to be looked at every day like the others.']],
  ['2020-12-20', 'moving-out', 'roof', ['搬走之前', '要搬家了。量杯留在窗台上，纸条留在信箱里，这本日记我想带走。'], ['Before I move', 'I am moving. The cup stays on the windowsill and the notes stay in the letterbox. This diary I would like to take along.']],
];
export const OLD_POSTS = ENTRIES.length;

const safe = (text: string) => text.replace(/&/gu, '&amp;').replace(/</gu, '&lt;');

export function oldBlog(address: URL, headers: Headers): Response | null {
  if (address.origin !== HOME) return null;
  const at = /^zh\b/iu.test(headers.get('accept-language') ?? '') ? 0 : 1;
  const lang = (['zh', 'en'] as const)[at]!;
  const [name, about] = ABOUT[lang];
  const path = address.pathname.replace(/\/$/u, '');
  if (path === '') return new Response(`<!doctype html><html lang="${lang}"><head><title>${name}</title><meta property="og:site_name" content="${name}"><meta name="description" content="${about}"><meta name="generator" content="WordPress 6.9"><link rel="alternate" type="application/rss+xml" href="${HOME}/feed/"></head><body></body></html>`, { headers: { 'Content-Type': 'text/html;charset=utf-8' } });
  const page = Number(address.searchParams.get('paged') ?? 1);
  const posts = path === '/feed' ? [...ENTRIES].reverse().slice((page - 1) * PAGE, page * PAGE) : [];
  if (!posts.length) return new Response(null, { status: 404 });
  const items = posts.map(([day, slug, tag, ...said]) => `<item><title>${safe(said[at]![0])}</title><link>${HOME}/${day.slice(0, 7).replace('-', '/')}/${slug}/</link><pubDate>${new Date(`${day}T08:00:00Z`).toUTCString()}</pubDate><category>${TAGS[tag]![at]}</category><content:encoded><![CDATA[<p>${safe(said[at]![1])}</p>]]></content:encoded></item>`);
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel><title>${name}</title><link>${HOME}</link><generator>https://wordpress.org/?v=6.9</generator>${items.join('')}</channel></rss>`, { headers: { 'Content-Type': 'application/rss+xml;charset=utf-8' } });
}
