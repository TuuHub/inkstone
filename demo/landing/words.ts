// What the first page says. One small text runs through all of it: friends finish
// it, an agent finds the mistake in it, and it goes out. It is the one that the
// demo opens with (posts/fog.md, colleague.ts), so whoever comes in goes on where this ends.

export type Tongue = 'en' | 'zh';

/** `[who, words]` is written by one of the friends while somebody looks. */
export type Line = (string | [who: Friend, words: string])[];
export type Friend = 'bea' | 'dot' | 'mags';
export const FACES: Record<Friend | 'you', { face: string; hue: number }> = {
  you: { face: '/face/12.svg', hue: 250 }, bea: { face: '/face/18.svg', hue: 160 }, dot: { face: '/face/66.svg', hue: 330 }, mags: { face: '/face/72.svg', hue: 70 },
};

export const WORDS = {
  zh: {
    other: ['en', 'English'],
    title: '随心记下\n随手发布',
    about: '和喜欢的人写，和 AI Agent 写，写给全世界',
    go: '开始体验', going: '正在打开', again: '重试', full: '现在人太多了，请稍后再试', failed: '无法打开，请重试',
    docs: '文档', host: '自己部署', publish: '发布', live: '已上线',
    names: { bea: '桃子', dot: '可乐', mags: '年糕' } satisfies Record<Friend, string>,
    text: {
      title: '进山的第一天', photo: '雾里的林间小路，两旁是高大的树',
      lines: [
        ['早上六点，雾还没散。我们沿着溪水往上走，谁都没说话，只听见松针在脚下响。'],
        [['bea', '走到半山腰，像走进一张还没干的画。']],
        ['山顶有一家小店，卖热豆浆。年糕喝了两碗。', ['dot', '其实是三碗。']],
      ] as Line[],
    },
    friends: {
      title: '和喜欢的人写', about: '你起个头，朋友接着写。谁写到哪里，都在眼前。',
      line: ['山顶有一家小店，卖热豆浆。', { on: '年糕喝了两碗。' }],
      says: [['dot', '三碗，我数过。'], ['mags', '第三碗是替你喝的。'], ['bea', '你们俩都别改了，留着。']] as [Friend, string][],
    },
    agents: {
      title: '和 AI Agent 写', about: 'Claude 和 ChatGPT 都能加入。它们提建议，改不改由你决定。',
      before: '去的时候走了三公里，原路返回，一共', wrong: '五', right: '六', after: '公里。',
      agent: 'Claude', why: '去三公里，回三公里，加起来是六公里', yes: '接受', no: '忽略', done: '已改好', left: '保持原样',
    },
    world: { title: '写给全世界', about: '按一下发布，就在你自己的网站上。', site: '你的网站.com' },
    kinds: {
      title: '一条笔记，一篇论文', about: '还有博客、日记、作业和请柬，都在这里写。',
      note: { title: '进山要带的', items: ['雨衣，三件', '热水壶', '年糕的豆浆钱', '相机，记得充电'] },
      post: { title: '带爸妈去山里住两天', about: '一间木屋、一条瀑布、一场下了整个上午的雨。' },
      paper: '论文 Attention Is All You Need 排好版的第一页',
    },
    yours: { title: '写下的，都是你的', about: '代码开源，可以放在自己的服务器上。断网也能写。' },
    privacy: '隐私政策', maker: '由 {maker} 创造',
  },
  en: {
    other: ['zh', '中文'],
    title: 'Where writing\nbegins',
    about: 'With friends, with AI agents, for the world',
    go: 'Try it', going: 'Opening', again: 'Try again', full: 'Too many visitors right now, try again later', failed: 'Did not open, try again',
    docs: 'Docs', host: 'Host it yourself', publish: 'Publish', live: 'Live',
    names: { bea: 'Bea', dot: 'Dot', mags: 'Mags' } satisfies Record<Friend, string>,
    text: {
      title: 'First Day in the Hills', photo: 'A path through a misty forest between tall trees',
      lines: [
        ['Six in the morning, and the fog had not lifted. We followed the stream up without a word, only pine needles underfoot.'],
        [['bea', 'Halfway up, it was like walking into a painting that had not dried.']],
        ['A stall at the top sells hot soy milk. Mags had two bowls.', ['dot', ' Three, in fact.']],
      ] as Line[],
    },
    friends: {
      title: 'With friends', about: 'You begin, they go on. You see who writes, and where.',
      line: ['A stall at the top sells hot soy milk. ', { on: 'Mags had two bowls.' }],
      says: [['dot', 'Three. I counted.'], ['mags', 'The third one was for you.'], ['bea', 'Leave it in, both of you.']] as [Friend, string][],
    },
    agents: {
      title: 'With AI agents', about: 'Claude and ChatGPT can join in. They suggest, you decide.',
      before: 'It was three kilometres up and the same way back, ', wrong: 'five', right: 'six', after: ' in all.',
      agent: 'Claude', why: 'Three up and three back make six', yes: 'Accept', no: 'Ignore', done: 'Changed', left: 'Left as it was',
    },
    world: { title: 'For the world', about: 'Press Publish, and it is on your own site.', site: 'yoursite.com' },
    kinds: {
      title: 'From a note to a paper', about: 'Posts, diaries, homework and invitations, too.',
      note: { title: 'For the hills', items: ['Raincoats, three', 'Something hot to drink', 'Soy milk money for Mags', 'Camera, charged'] },
      post: { title: 'Two Days in the Hills with My Parents', about: 'A cabin, a waterfall, and rain all morning.' },
      paper: 'The first page of the paper Attention Is All You Need, typeset',
    },
    yours: { title: 'Yours to keep', about: 'Open source, on a server of your own. It works offline, too.' },
    privacy: 'Privacy policy', maker: 'An open-source project by {maker}',
  },
};
export type Words = (typeof WORDS)['zh'];

/** All that is set in the serif, which comes with only these letters in it: see letters.py. */
export const serif = (of: Words): string => [of.title, of.friends.title, ...of.friends.line.map((part) => (typeof part === 'string' ? part : part.on)), of.agents.title, of.agents.before, of.agents.wrong, of.agents.right, of.agents.after, of.world.title, of.kinds.title, of.yours.title, of.text.title].join('');
