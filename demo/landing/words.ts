// What the first page says. One small text runs through all of it: somebody
// writes it, friends finish it, an agent finds the mistake in it, and it goes
// out. It is the one that the demo opens with (posts/fog.md, colleague.ts), so
// whoever comes in goes on where this ends.

export type Tongue = 'en' | 'zh';
export type Who = 'you' | 'bea' | 'dot';
/** What is written in one go, and by whom. `wrong` is what the agent finds, and `right` what it puts there. */
export type Part = [who: Who, words: string] | { wrong: string; right: string };

export const WORDS = {
  zh: {
    other: ['en', 'English'],
    /** Its first `stays` lines stay where they are when the writing begins. */
    title: ['随心记下', '随手发布'], stays: 1,
    about: '和喜欢的人写，和 AI Agent 写，写给全世界',
    go: '开始体验', going: '正在打开', full: '现在人太多了，请稍后再试', failed: '无法打开，请重试',
    docs: '文档', host: '自己部署',
    acts: {
      write: { title: ['随心记下'], about: '打开就能写，断网也能写' },
      friends: { title: ['和喜欢的人写'], about: '你起个头，朋友接着写' },
      agents: { title: ['和 AI Agent 写'], about: '它提建议，改不改由你决定' },
      publish: { title: ['随手发布'], about: '按一下，就在你自己的网站上' },
    },
    text: {
      title: '进山的第一天',
      lines: [
        [['you', '早上六点，雾还没散。我们沿着溪水上山，谁都没说话，只听见松针在脚下响。']],
        [['you', '单程三公里，原路返回，一共'], { wrong: '五', right: '六' }, ['you', '公里。']],
        [['you', '山顶有一家小店，卖热豆浆，烫得拿不住。年糕喝了两碗。'], ['dot', '其实是三碗。']],
        [['you', '下山的时候，'], ['bea', '雾散了，原来山一直都在。']],
      ] as Part[][],
    },
    names: { bea: '桃子', dot: '可乐' },
    advice: { who: 'Claude', why: '去三公里，回三公里，加起来是六公里', taken: '已接受' },
    publish: '发布', published: '已发布',
    site: { address: '你的网站.com', nav: ['文章', '关于'], by: '阿檐、桃子和可乐', photo: '雾里露出的一座山' },
    kinds: { title: ['一条笔记', '一篇论文'], about: '博客、日记、作业、请柬，都在这里写', paper: '在 Inkstone 里写的论文，排好版的第一页' },
    yours: { title: ['写下的', '都是你的'], about: '代码开源，可以放在自己的服务器上' },
    privacy: '隐私政策', maker: '由 {maker} 创造',
  },
  en: {
    other: ['zh', '中文'],
    title: ['Where writing', 'begins'], stays: 2,
    about: 'With friends, with AI agents, for the world',
    go: 'Try it', going: 'Opening', full: 'Too many visitors right now, try again later', failed: 'Did not open, try again',
    docs: 'Docs', host: 'Host it yourself',
    acts: {
      write: { title: ['Where writing', 'begins'], about: 'Open it and write, also offline' },
      friends: { title: ['With friends'], about: 'You begin, they go on' },
      agents: { title: ['With AI agents'], about: 'They suggest, you decide' },
      publish: { title: ['For the world'], about: 'One press, and it is on your own site' },
    },
    text: {
      title: 'First Day in the Hills',
      lines: [
        [['you', 'Six in the morning, and the fog had not lifted. We followed the stream up without a word, only pine needles underfoot.']],
        [{ wrong: 'Five', right: 'Six' }, ['you', ' kilometres in all, three up and the\u00a0same\u00a0way\u00a0back.']],
        [['you', 'A stall at the top sells hot soy milk. Mags had two bowls.'], ['dot', ' Three, in fact.']],
        [['you', 'By the time we came down,'], ['bea', ' the fog was gone. And there was the mountain.']],
      ] as Part[][],
    },
    names: { bea: 'Bea', dot: 'Dot' },
    advice: { who: 'Claude', why: 'Three up and three back make six', taken: 'Accepted' },
    publish: 'Publish', published: 'Published',
    site: { address: 'yoursite.com', nav: ['Posts', 'About'], by: 'Yan, Bea and Dot', photo: 'A mountain that shows through the fog' },
    kinds: { title: ['From a note', 'to a paper'], about: 'Posts, diaries, homework, invitations', paper: 'The first page of a paper written in Inkstone, typeset' },
    yours: { title: ['Yours', 'to keep'], about: 'Open source, on a server of your own' },
    privacy: 'Privacy policy', maker: 'An open-source project by {maker}',
  },
};
export type Words = (typeof WORDS)['zh'];

/** What is set in the serif, which comes with only these letters in it: see letters.py. `large` comes inside the page, `text` after it. */
export const serif = (of: Words): { large: string; text: string } => ({
  large: [...of.title, ...Object.values(of.acts).flatMap(({ title }) => title), of.text.title, ...of.kinds.title, ...of.yours.title].join(''),
  text: [of.text.title, ...of.text.lines.flat().map((part) => (Array.isArray(part) ? part[1] : part.wrong + part.right))].join(''),
});
