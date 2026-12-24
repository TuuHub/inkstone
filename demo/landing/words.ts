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
    about: '和朋友、AI 一起写，发到你自己的网站',
    /** The headline and the line under it can be written over. Then the way in goes on with that. */
    empty: '写点什么', goOn: '接着写',
    go: '开始体验', going: '正在打开', further: '继续下滑', full: '现在人太多了，请稍后再试', failed: '无法打开，请重试',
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
    advice: { who: 'Claude', why: '去三公里，回三公里，加起来是六公里', take: '接受', taken: '已接受' },
    /** What they say beside their hands: at first, and once the mistake is mended. */
    says: { bea: '结尾我来写', dot: '两碗？不止吧', claude: '这里算错了', chatgpt: '我也算了，是六', first: '我先看出来的', too: '我也看出来了', press: '快按！' },
    you: '你', readers: ['墨尔本', '东京', '里斯本', '成都', '蒙特利尔'],
    publish: '发布', published: '已发布',
    site: { address: '你的网站.com', nav: ['文章', '关于'], by: '阿檐、桃子和可乐', photo: '雾里露出的一座山' },
    kinds: { title: ['一条笔记', '一篇论文'], about: '博客、日记、作业、请柬，都在这里写' },
    /** 1360 J for each cubic metre, to evaporate it, and 50 W on each square metre. */
    paper: {
      title: '山谷里的雾什么时候散', by: '阿檐 · Wren',
      about: '夜里的雾，要等太阳把山谷晒暖了才散。雾越厚，等得越久。',
      leads: [['雾厚 '], ['h', 1], ['，每立方米要 '], ['Q', 1], [' 的热才散，阳光每秒带来 '], ['F', 1], ['。要等的时间是']] as [string, 1?][],
      table: [['雾的厚度', '50 m', '100 m', '200 m'], ['要等多久', '23 分钟', '45 分钟', '91 分钟']],
    },
    privacy: '隐私政策', maker: '由 {maker} 创造',
  },
  en: {
    other: ['zh', '中文'],
    title: ['Where writing', 'begins'], stays: 2,
    about: 'Write with friends and AI agents. Publish to your own site.',
    empty: 'Write something', goOn: 'Write on',
    go: 'Try it', going: 'Opening', further: 'Keep scrolling', full: 'Too many visitors right now, try again later', failed: 'Did not open, try again',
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
    advice: { who: 'Claude', why: 'Three up and three back make six', take: 'Accept', taken: 'Accepted' },
    says: { bea: 'I’ll take the ending', dot: 'Two? No way', claude: 'Doesn’t add up', chatgpt: 'Checked. It’s six', first: 'I saw it first', too: 'So did I', press: 'Press it!' },
    you: 'You', readers: ['Melbourne', 'Tokyo', 'Lisbon', 'Chengdu', 'Montréal'],
    publish: 'Publish', published: 'Published',
    site: { address: 'yoursite.com', nav: ['Posts', 'About'], by: 'Yan, Bea and Dot', photo: 'A mountain that shows through the fog' },
    kinds: { title: ['From a note', 'to a paper'], about: 'Posts, diaries, homework, invitations' },
    paper: {
      title: 'When the Fog Lifts from a Valley', by: 'Yan · Wren',
      about: 'Fog that came at night stays until the sun has warmed the valley. The deeper it is, the longer it stays.',
      leads: [['Fog of depth '], ['h', 1], [' needs a heat '], ['Q', 1], [' for each cubic metre, and the sun brings '], ['F', 1], [' each second. It stays for']] as [string, 1?][],
      table: [['Depth of the fog', '50 m', '100 m', '200 m'], ['It stays for', '23 min', '45 min', '91 min']],
    },
    privacy: 'Privacy policy', maker: 'An open-source project by {maker}',
  },
};
export type Words = (typeof WORDS)['zh'];

/** What is set in the serifs, which come with only these letters in them: see letters.py. `large` comes inside the page, `text` after it. */
export const serif = (of: Words): { large: string; text: string } => ({
  large: [...of.title, ...Object.values(of.acts).flatMap(({ title }) => title), of.text.title, ...of.kinds.title, of.paper.title, of.go, of.going].join(''),
  text: [of.text.title, ...of.text.lines.flat().map((part) => (Array.isArray(part) ? part[1] : part.wrong + part.right)), of.paper.by, of.paper.about, ...of.paper.leads.map(([said]) => said), ...of.paper.table.flat()].join(''),
});
