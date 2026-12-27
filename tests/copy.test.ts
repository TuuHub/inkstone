// What is said here, in the interface, the manual, the privacy policy and the made-up
// posts: how it is set, what a thing is called, and how long it may be.

import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';

import { readDoc, SHELF } from '../src/client/docs.ts';
import { ja } from '#core/shared/words/ja.ts';
import { zh } from '#core/shared/words/zh.ts';

/** A name for where it stands, and what is said there. */
type Said = [where: string, words: string];

const inWords = (book: Record<string, string>): Said[] => Object.entries(book).map(([key, said]) => [key, said]);
/** The keys are the English words. A form for one and for many stand in one, and `@` tells apart what only looks the same. */
const ENGLISH: Said[] = Object.keys(zh).flatMap((key) => key.replace(/@\w+$/u, '').split('|').map((said): Said => [key, said]));
const CHINESE = inWords(zh);
const EVERY = [...ENGLISH, ...CHINESE, ...inWords(ja)];

/** A page of Markdown as somebody reads it: no fields before it, no code, and nothing of the marks. */
function read(file: string, text: string): Said[] {
  const blank = (said: string) => said.replaceAll(/[^\n]/gu, '');
  return text.replace(/^---\n[\s\S]*?\n---$/mu, blank).replaceAll(/^( *)(`{3,})[\s\S]*?^\1\2/gmu, blank)
    .split('\n').map((line): Said => [`${file}`, line
      .replaceAll(/`{2,}.*?`{2,}|`[^`]*`/gu, 'x')
      .replaceAll(/!?\[([^\]]*)\]\([^)]*\)/gu, '$1')
      .replaceAll(/https?:\/\/\S+|\{[^{}]*\}/gu, ' ')
      // A number that is filled in, such as 第 2 节.
      .replaceAll(/@\w+:[\w-]+/gu, '节')
      // Only read, and never shown to a browser, so what is left of a tag does no harm.
      .replaceAll('</b>', ' ').split(/<\/?\w[^>]*>|(?<=\p{P})\*\* |[*_~]/u).join('')])
    .map(([where, said], line): Said => [`${where}:${line + 1}`, said])
    .filter(([, said]) => said.trim());
}
const pages = async (...places: string[]): Promise<Said[]> => (await Promise.all(places.flatMap((place) => [...new Bun.Glob(place).scanSync()]).toSorted().map(async (file) => read(file, await Bun.file(file).text())))).flat();

const MANUAL = await pages('src/manual/zh/*.md', 'demo/privacy/zh.md');
/** Lines with kana are Japanese and have other rules, and some English ones speak of a Chinese word. */
const POSTS = (await pages('demo/posts/**/*.md', 'demo/bench/*.md', 'packages/theme/src/examples/**/*.md')).filter(([, said]) => (said.match(/\p{Script=Han}/gu)?.length ?? 0) > (said.match(/\p{Script=Latin}+/gu)?.length ?? 0) && !/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(said));

/** What is not said, where, why not, and what is said instead. It has to find `bad`, and nothing in `good`. */
const RULES: Record<string, { of: Said[]; finds: RegExp; why: string; bad: string[]; good: string[] }> = {
  'an arrow': { of: EVERY, finds: /[\u2190-\u21FF\u27F0-\u27FF]/u, why: 'Say where to go in words, or draw an icon.', bad: ['Settings → Sites'], good: ['Settings, Sites'] },
  'three points': { of: [...EVERY, ...MANUAL], finds: /\.\.\.|。。/u, why: 'One sign: “…”, in Chinese too.', bad: ['Saving...'], good: ['Saving…'] },
  'an apology': { of: ENGLISH, finds: /\b(?:please|sorry|oops|successfully)\b/iu, why: 'Say what happened and what to do.', bad: ['Oops, please try again'], good: ['Failed, try again'] },
  '您': { of: [...CHINESE, ...MANUAL], finds: /您/u, why: '用「你」，或者不写主语。', bad: ['您的文章'], good: ['你的文章'] },
  '弯引号': { of: [...CHINESE, ...MANUAL, ...POSTS], finds: /[“”‘’]/u, why: '引号用「」，里面一层用『』。', bad: ['点“新建”'], good: ['点「新建」'] },
  '半角标点': { of: [...CHINESE, ...MANUAL, ...POSTS], finds: /[\p{Script=Han}][,;:!?()]|[,;:!?()][\p{Script=Han}]/u, why: '汉字旁边用全角标点。', bad: ['保存失败,重试'], good: ['保存失败，重试'] },
  '汉字挨着字母': { of: [...CHINESE, ...MANUAL, ...POSTS], finds: /\p{Script=Han}[A-Za-z0-9]|[A-Za-z0-9%]\p{Script=Han}/u, why: '汉字和字母、数字之间空一格。', bad: ['导出为PDF', '共 3篇'], good: ['导出为 PDF', '共 3 篇', '「PDF」格式'] },
  '全角标点旁的空格': { of: [...CHINESE, ...MANUAL], finds: /[，。、；：！？」』）] [\p{Script=Han}A-Za-z0-9]|[\p{Script=Han}A-Za-z0-9] [，。、；：！？「『（]/u, why: '全角标点自己带空，旁边不再空格。', bad: ['打开设置， 再点数据', '导出为 PDF 。'], good: ['打开设置，再点数据'] },
  '大白话': { of: CHINESE, finds: /进不去|没响应|搞定|在改$|在写$/u, why: '用书面、简短的说法，例如「无法登录」「修改中」。', bad: ['进不去了'], good: ['无法登录'] },
};

describe('what is not said', () => {
  for (const [name, { of, finds, why, bad, good }] of Object.entries(RULES)) {
    test(name, () => {
      expect([bad.map((said) => finds.test(said)), good.map((said) => finds.test(said))]).toEqual([bad.map(() => true), good.map(() => false)]);
      expect(of.length).toBeGreaterThan(0);
      const said = of.filter(([, words]) => finds.test(words));
      if (said.length) throw new Error(`${why}\n  ${said.map(([where, words]) => `${where}  ${words}`).join('\n  ')}`);
    });
  }
});

/** One thing has one name. On the right what it was also called once, or what others call it. */
const NAMES: Record<string, RegExp> = {
  '账号': /[账帐]户|帐号|帐/u,
  '登录': /登陆|登入/u,
  '侧栏': /侧边栏/u,
  '网站': /站点(?!地图)/u,
  'Agent': /智能体|代理人/u,
  '其他': /其它/u,
  '撤销': /撤消/u,
  '加载': /载入/u,
  '回收站': /垃圾[箱桶]|废纸篓/u,
  '小组件': /小部件|微件|挂件/u,
  '标签': /标记词|分类标签/u,
  '点（按钮）': /点击|单击/u,
};
test('one thing has one name in Chinese', () => {
  const said = Object.entries(NAMES).flatMap(([name, finds]) => [...CHINESE, ...MANUAL].filter(([, words]) => finds.test(words)).map(([where, words]) => `${name}: ${where}  ${words}`));
  expect(said).toEqual([]);
});

describe('short and plain', () => {
  /** What somebody says in the demo, or is said to a model, is not the interface speaking. */
  const SPOKEN = new Set([
    'Listen for the comments I put to you in Inkstone, and answer each as it comes.', 'Warm and natural at a moderate pace, as if talking with a friend.',
    'Calm in tone and unhurried, with short pauses between sentences.', 'Clearly articulated, slightly fast, neutral in tone.', 'In a low, gentle voice, the way a story is told.',
    'Every drop of rain is a million times of not having missed each other.', 'Everything below was done on one afternoon.', 'Only at noon. Come early.', 'Yes! When do we leave?',
    'Going up the hill on Saturday?', 'Li Bai', 'Use half-width marks: [!{name} …]',
  ]);
  const OURS = ENGLISH.filter(([, said]) => !SPOKEN.has(said));
  const wrong = (all: Said[], is: (said: string) => boolean) => all.filter(([, said]) => is(said)).map(([, said]) => said);

  test('nothing takes longer to say than the longest does now', () => {
    // Only ever lower these. Whoever needs more says it in the manual, where a question mark opens it.
    const MOST = [['English', ENGLISH, 105], ['Chinese', CHINESE, 38], ['Japanese', inWords(ja).flatMap(([key, said]) => said.split('|').map((one): Said => [key, one])), 61]] as const;
    for (const [tongue, all, most] of MOST) expect([tongue, wrong(all as Said[], (said) => said.length > most)]).toEqual([tongue, []]);
  });
  test('two sentences are the most', () => expect(wrong(OURS, (said) => (said.match(/[.!?] \p{Lu}/gu)?.length ?? 0) > 1)).toEqual([]));
  test('one ends without a full stop, and nothing is shouted', () => expect(wrong(OURS, (said) => /\.$|!/u.test(said))).toEqual([]));
  test('only the first word has a capital, and what is a name', () => {
    const CALLED = new Set('English LINK_KEY Monday Apple Music HTTPS Safari AI Home Screen Unsplash Access Key HEIC JPEG I Inkstone PDF TuuHub MB HTML Ghost GitHub Gitea Forgejo Admin API Settings ID JSON QR LaTeX Typst DOI BibTeX Markdown Edit'.split(' '));
    expect(wrong(OURS, (said) => [...said.matchAll(/(?<=[^.?!…:“] )\p{Lu}[\p{L}\p{N}_-]*/gu)].some(([word]) => !CALLED.has(word)))).toEqual([]);
  });
  test('a button has a few words', async () => {
    const said: string[] = [];
    for (const file of new Bun.Glob('src/client/**/*.tsx').scanSync()) for (const [, words] of (await Bun.file(file).text()).matchAll(/<Button\b(?:[^<>]|=>)*>(?:<Icon[^>]*>)?\{t\('([^']+)'\)\}/gu)) said.push(words!.replace(/@\w+$/u, ''));
    expect(said.length).toBeGreaterThan(40);
    expect(said.filter((words) => words.length > 24)).toEqual([]);
  });
});

describe('the manual', () => {
  const bold = (text: string) => [...text.replaceAll(/^( *)(`{3,})[\s\S]*?^\1\2/gmu, '').matchAll(/\*\*([^*\n]+)\*\*/gu)].map(([, said]) => said!.replace(/[.:。：]$/u, ''));
  const files = [...new Bun.Glob('*.md').scanSync('src/manual/en')].toSorted();
  /** What is bold and not a word of the interface: names of others, what they call their own buttons, and what a paragraph begins with. */
  const ELSE = new Set([
    'With Docker', 'On Cloudflare', 'On Coolify', 'Anywhere else', 'Anything else', 'Access Key', 'Apply for Production', 'T', 'LaTeX or Typst', 'Brackets', 'Numbers', 'Headings count themselves', 'The look on paper',
    'Add custom integration', 'API URL', 'Admin API key', 'Ghost', 'Hugo', 'Any chat', 'AI', 'Translate', 'Have AI translate it', 'Answer', 'Make blocks and widgets', 'A connected agent', 'A coding agent', 'In Inkstone itself', 'Paste its code', 'Say what you want',
    'Reads the posts', 'Says which version it shows', 'Checks who calls', 'Vary', 'Only select repositories', 'Contents', 'Read and write', 'Something keeps programs out', 'The page is only made in the browser', 'Slack, Discord, Feishu, Lark',
    'Add to Home Screen', 'Bark', 'Webhook', 'PDF', 'Word', 'Typst', 'Markdown', 'Dropbox and OneDrive', 'Google Drive', 'Desktop app', 'WebDAV', 'S3', 'Claude', 'ChatGPT', 'Claude Code',
    'Aa', 'Watch, Custom, Releases', 'Settings, Builds, Deploy Hooks', 'Settings, Integrations', 'Copy Link with Highlight', 'Copy link to highlight',
  ]);
  /** `Publish … as well` in a page is `Publish {language} as well` in the interface. */
  const open = (said: string) => said.replaceAll(/ ?\{\w+\} ?/gu, '…');
  const chinese = Map.groupBy(Object.entries(zh).flatMap(([key, said]) => key.replace(/@\w+$/u, '').split('|').map((one) => [open(one), open(said)] as const)), ([one]) => one);

  test('calls everything what the interface calls it, in both languages', async () => {
    const wrong: string[] = [];
    for (const file of files) {
      const [en, other] = await Promise.all(['en', 'zh'].map((tongue) => Bun.file(`src/manual/${tongue}/${file}`).text()));
      const theirs = new Set(bold(other!).flatMap((said) => said.split(' › ')).map((said) => said.replaceAll(/ ?… ?/gu, '…')));
      for (const said of new Set(bold(en!).filter((one) => !ELSE.has(one)))) {
        for (const name of chinese.has(said) ? [said] : said.replaceAll(/ ?… ?/gu, '…').split(', ').filter((one) => !ELSE.has(one))) {
          const called = chinese.get(name.replace(/^\p{Ll}/u, (first) => first.toUpperCase()))?.map(([, one]) => one);
          if (!called) wrong.push(`${file}: “${name}” is not in the interface`);
          else if (!called.some((one) => theirs.has(one))) wrong.push(`${file}: “${name}” is ${called.join(' or ')} there, and not in the Chinese page`);
        }
      }
    }
    expect(wrong).toEqual([]);
  });

  test('every page of it is in the list, and begins with its name', () => {
    expect(SHELF.flatMap(({ docs }) => docs.map(([id]) => `${id}.md`)).toSorted()).toEqual(files);
    for (const file of files) expect(readDoc(readFileSync(`src/manual/en/${file}`, 'utf8')).title).not.toBe('');
  });

  test('every page of settings has its question mark', async () => {
    const [route, settings] = await Promise.all(['route.ts', 'Settings.tsx'].map((file) => Bun.file(`src/client/${file}`).text()));
    const sections = [...route!.match(/SECTIONS = \[([^\]]+)\]/u)![1]!.matchAll(/'(\w+)'/gu)].map(([, name]) => name!);
    const told = settings!.match(/const TOLD[^=]*= \{(.*)\};/u)![1]!;
    // Data has one at each of its groups, and what is under Appearance says so itself.
    expect(sections.filter((name) => !new RegExp(`\\b${name}: \\{ of:`, 'u').test(told))).toEqual(['look', 'data']);
  });
});
