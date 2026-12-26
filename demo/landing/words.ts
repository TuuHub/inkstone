// What the first page says. One small text runs through all of it: somebody
// writes it, those who are in it come and say their own lines, an agent finds what
// does not add up, and it goes out. It is the one that the demo opens with
// (posts/lake.md, colleague.ts), so whoever comes in goes on where this ends.

import type { Tongue } from '#core/shared/words.ts';

export type { Tongue };
export type Who = 'you' | 'mate' | 'guest';
/** What is written in one go, and by whom. `wrong` is what the agent finds, and `right` what it puts there. */
export type Part = [who: Who, words: string] | { wrong: string; right: string };

export const WORDS = {
  zh: {
    /** Its first `stays` lines stay where they are when the writing begins. */
    title: ['随心记下', '随手发布'], stays: 1,
    about: '笔记和博客，叫上朋友和 AI 一起写',
    /** The headline and the line under it can be written over. Then the way in goes on with that. */
    empty: '写点什么', goOn: '接着写',
    go: '开始体验', going: '正在打开', further: '继续下滑', full: '现在人太多了，请稍后再试', failed: '无法打开，请重试',
    docs: '文档', host: '自己部署',
    acts: {
      write: { title: ['随心记下'], about: '打开就能写，断网也不丢字' },
      friends: { title: ['和喜欢的人写'], about: '发个链接，就能一起写' },
      agents: { title: ['和 AI Agent 写'], about: '它提建议，改不改由你决定' },
      publish: { title: ['随手发布'], about: '按一下，就在你自己的网站上' },
    },
    /** From 張岱, 陶庵夢憶. He went alone, he says, and there are two or three in the boat. */
    text: {
      title: '湖心亭看雪',
      lines: [
        [['you', '大雪三日，湖中人鸟声俱绝。余拏一小舟，'], { wrong: '独', right: '同' }, ['you', '往湖心亭看雪。']],
        [['you', '湖上影子，惟长堤一痕、湖心亭一点，与余舟一芥、舟中人两三粒而已。']],
        [['you', '到亭上，有两人铺毡对坐，见余，大喜曰：'], ['guest', '「湖中焉得更有此人！」']],
        [['you', '及下船，舟子喃喃曰：'], ['mate', '「莫说相公痴，更有痴似相公者！」']],
      ] as Part[][],
    },
    /** What whoever reads this may put under it. */
    yours: '你也写一句',
    names: { mate: '船夫', guest: '金陵人' },
    advice: { who: 'Claude', why: '舟中人有两三粒，不止他一个', take: '接受', taken: '已接受', leave: '不改' },
    /** What they say beside their hands: when they come, and once it is settled. */
    says: {
      mate: '独往？那我呢？', guest: '来，喝一杯', claude: '「独往」好像不对', chatgpt: '船夫也算一个人', press: '快按！',
      taken: { mate: '这还差不多', claude: '改好了', chatgpt: '严谨' },
      left: { mate: '行，我不是人', claude: '听你的', chatgpt: '也对，他写的是心境' },
      barred: { mate: '不让我写？', guest: '那我看看', friend: '那我看看' }, friend: '我来了',
    },
    /** `follows` and `stands`: the other device, while there is a net and while there is none. */
    net: { name: '网络', on: '在线', off: '离线', kept: '{n} 个字存在本机', synced: '已同步', phone: '你的手机', laptop: '你的电脑', follows: '同步更新', stands: '停在断网前' },
    share: { open: '共享', me: '张岱' },
    /** Hangzhou is where the lake is. */
    you: '你', readers: ['墨尔本', '杭州', '里斯本', '东京', '蒙特利尔'],
    publish: '发布', published: '已发布',
    site: { address: '你的网站.com', path: '/湖心亭看雪', name: '西湖小记', nav: ['文章', '关于'], by: ['张岱、船夫和金陵人', '刚刚'], excerpt: '天与云与山与水，上下一白。', about: '你的域名，你的主题', looks: { essay: '随笔', blog: '博客', photos: '摄影' }, photo: '雾里露出的一座山' },
    kinds: { title: ['一条笔记', '一篇博客'], about: '随手记的，排好版就能发' },
    /** What whoever is written about has to say to that, as a note and as a post. */
    piece: {
      title: '船上有三个人', by: '船夫 · 刚刚',
      about: '张岱说他「独往」。船是我划的，我补充两句。',
      table: [['张岱', '看雪'], ['书童', '喊冷'], ['我', '划船']],
      says: '下船的时候我说了一句，他倒是记下来了：', quote: '莫说相公痴，更有痴似相公者！',
    },
    privacy: '隐私政策', /** `{maker}` leads to who made it, and what else stands in braces to its source. */
    maker: '由 {maker} 创造并{开源}',
  },
  ja: {
    title: ['思うまま書く', 'そのまま届く'], stays: 1,
    about: '仲間やAIと一緒に書く、ノートとブログ',
    empty: '何か書く', goOn: '続きを書く',
    go: '試してみる', going: '開いています', further: 'さらにスクロール', full: 'ただいま混み合っています。しばらくしてからお試しください', failed: '開けませんでした。もう一度お試しください',
    docs: '使い方', host: 'セルフホスト',
    acts: {
      write: { title: ['思うまま書く'], about: 'すぐ書けて、オフラインでも消えない' },
      friends: { title: ['仲間と書く'], about: 'リンクを送れば、一緒に書ける' },
      agents: { title: ['AIと書く'], about: '提案はAI、決めるのはあなた' },
      publish: { title: ['そのまま届く'], about: 'ひと押しで、自分のサイトに公開' },
    },
    /** From 鴨長明, 方丈記. He plays and sings alone in his hut, he says, and the boy from the foot of the hill is his friend. */
    text: {
      title: '方丈記',
      lines: [
        [['you', 'いま、'], { wrong: 'ひとり', right: 'ふたり' }, ['you', '日野山の奥に庵をむすぶ。']],
        [['you', '広さはわづかに方丈、高さは七尺がうちなり。']],
        [['you', '琵琶はつたなけれど、人に聞かせむとにはあらず。'], ['guest', '「ふもとまで聞こえておるぞ。」']],
        [['you', 'かしこに小童あり、ときどき来たりて友とす。'], ['mate', '「毎日なり。」']],
      ] as Part[][],
    },
    yours: 'あなたも一言',
    names: { mate: '小童', guest: '山守' },
    advice: { who: 'Claude', why: '小童が毎日来ているので、ひとりではありません', take: '承認', taken: '承認済み', leave: 'このまま' },
    says: {
      mate: 'ひとり？ぼくは？', guest: '差し入れ、持ってきた', claude: '「ひとり」は変かも', chatgpt: '小童も1人に数えます', press: '早く押して！',
      taken: { mate: 'よろしい', claude: '直しました', chatgpt: '正確です' },
      left: { mate: 'もう遊んであげない', claude: 'おまかせします', chatgpt: '心はひとり、ですね' },
      barred: { mate: '書けないの？', guest: 'では、拝見', friend: '見てるね' }, friend: '来たよ',
    },
    net: { name: 'ネットワーク', on: 'オンライン', off: 'オフライン', kept: '{n}文字を端末に保存', synced: '同期済み', phone: 'あなたのスマホ', laptop: 'あなたのパソコン', follows: 'すぐに同期', stands: '切れる前のまま' },
    share: { open: '共有', me: '鴨長明' },
    /** Hino, where the hut stood, is in Kyoto. */
    you: 'あなた', readers: ['メルボルン', '京都', 'リスボン', '成都', 'モントリオール'],
    publish: '公開', published: '公開済み',
    site: { address: 'あなたのサイト.jp', path: '/方丈記', name: '日野山だより', nav: ['記事', 'プロフィール'], by: ['鴨長明、小童、山守', 'たった今'], excerpt: 'ゆく河の流れは絶えずして、しかももとの水にあらず。', about: '自分のドメイン、自分のテーマ', looks: { essay: '随筆', blog: 'ブログ', photos: '写真' }, photo: '霧の中に姿を見せる山' },
    kinds: { title: ['メモから', 'ブログへ'], about: '走り書きも、整えればそのまま公開' },
    /** He writes of a boy of ten, and that the two of them have the same joy of it. */
    piece: {
      title: 'この庵、ふたりです', by: '小童・たった今',
      about: '長明さんは「ひとり」と書くけれど、ぼくは毎日行っています。いくつか補足します。',
      table: [['春', 'つばなを抜く'], ['秋', '落穂を拾う'], ['毎日', '琵琶を聴かされる']],
      says: 'でも、ここはちゃんと書いてくれました。', quote: 'かれは十歳、これは六十。心をなぐさむること、これ同じ。',
    },
    privacy: 'プライバシー', maker: '{maker}の{オープンソース}プロジェクト',
  },
  en: {
    title: ['Where writing', 'begins'], stays: 2,
    about: 'Notes and a blog, written with friends and AI',
    empty: 'Write something', goOn: 'Write on',
    go: 'Try it', going: 'Opening', further: 'Keep scrolling', full: 'Too many visitors right now, try again later', failed: 'Did not open, try again',
    docs: 'Docs', host: 'Host it yourself',
    acts: {
      write: { title: ['Where writing', 'begins'], about: 'Open it and write. Offline, nothing is lost' },
      friends: { title: ['With friends'], about: 'Send a link and write together' },
      agents: { title: ['With AI agents'], about: 'They suggest, you decide' },
      publish: { title: ['For the world'], about: 'One press, and it is on your own site' },
    },
    /** From Thoreau, Walden. He lived alone, he says, and his washing was done out of the house. */
    text: {
      title: 'Walden',
      lines: [
        [['you', 'I lived '], { wrong: 'alone', right: 'near Mom' }, ['you', ', in the woods, a mile from any neighbor, on the shore of Walden\u00a0Pond.']],
        [['you', 'I had three chairs in my house; one for solitude, two for friendship, three for society.']],
        [['you', 'The timber, stones and sand I claimed by squatter’s right,'], ['guest', ' on my land.']],
        [['you', 'Washing and mending were done out of the house,'], ['mate', ' by me. You’re welcome.']],
      ] as Part[][],
    },
    yours: 'Add a line of your own',
    names: { mate: 'Mom', guest: 'Emerson' },
    advice: { who: 'Claude', why: 'His washing was done out of the house, so somebody did it', take: 'Accept', taken: 'Accepted', leave: 'Leave it' },
    says: {
      mate: 'Alone? I did your laundry', guest: 'Nice cabin', claude: 'Alone doesn’t add up', chatgpt: 'Mom counts too', press: 'Press it!',
      taken: { mate: 'Thank you', claude: 'Fixed', chatgpt: 'More accurate' },
      left: { mate: 'Wash your own shirts', claude: 'Your call', chatgpt: 'He felt alone. Fair' },
      barred: { mate: 'I can’t write?', guest: 'Just looking, then', friend: 'Just looking, then' }, friend: 'I’m here',
    },
    net: { name: 'Network', on: 'Online', off: 'Offline', kept: '{n} letters saved', synced: 'Synced', phone: 'Your phone', laptop: 'Your laptop', follows: 'Up to date', stands: 'Waiting for the rest' },
    share: { open: 'Share', me: 'Thoreau' },
    /** Concord is where the pond is. */
    you: 'You', readers: ['Melbourne', 'Concord', 'Lisbon', 'Tokyo', 'Montréal'],
    publish: 'Publish', published: 'Published',
    site: { address: 'yoursite.com', path: '/walden', name: 'Notes from the Woods', nav: ['Posts', 'About'], by: ['Thoreau, Mom and Emerson', 'Just now'], excerpt: 'I went to the woods because I wished to live deliberately.', about: 'Your domain, your theme', looks: { essay: 'Essay', blog: 'Blog', photos: 'Photos' }, photo: 'A mountain that shows through the fog' },
    kinds: { title: ['From a note', 'to a post'], about: 'Rough notes turn into finished posts' },
    piece: {
      title: 'He Was Not Alone', by: 'Mom · Just now',
      about: 'Henry says that he lived alone in the woods. I have a few things to add.',
      table: [['Monday', 'his shirts'], ['Wednesday', 'a pie'], ['Sunday', 'dinner at ours']],
      says: 'The chairs, though, he counted right:', quote: 'One for solitude, two for friendship, three for society.',
    },
    privacy: 'Privacy policy', maker: 'An {open-source} project by {maker}',
  },
};
export type Words = (typeof WORDS)['zh'];

/** What is set in the serifs, which come with only these letters in them: see letters.py. `large` comes inside the page, `text` after it. */
export const serif = (of: Words): { large: string; text: string } => ({
  large: [...of.title, ...Object.values(of.acts).flatMap(({ title }) => title), of.text.title, ...of.kinds.title, of.piece.title, of.go, of.going].join(''),
  text: [of.site.excerpt, of.yours, of.text.title, ...of.text.lines.flat().map((part) => (Array.isArray(part) ? part[1] : part.wrong + part.right)), of.piece.by, of.piece.about, of.piece.says, of.piece.quote, ...of.piece.table.flat()].join(''),
});
