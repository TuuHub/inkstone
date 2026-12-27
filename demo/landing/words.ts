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
      write: { title: ['随心记下'], facts: [['断网照样写', '字先存在本机，有网了自动同步'], ['换台设备接着写', '手机和电脑上是同一篇'], ['哪一版都找得回', '改过什么都留着，随时能恢复']] },
      friends: { title: ['和喜欢的人写'], facts: [['一个链接就能进来', '不用注册，留个名字就行'], ['谁能做什么，你说了算', '可编辑、可批注，或者只读'], ['谁写的，一眼看清', '每个人都有自己的颜色']] },
      agents: { title: ['和 AI Agent 写'], facts: [['用你自己的 AI', 'Claude、ChatGPT，支持 MCP 的都能接'], ['权限一个一个给', '只读、仅建议，或者直接改'], ['改不改，你点头', '每处改动都标出来，等你接受']] },
      publish: { title: ['随手发布'], facts: [['用你自己的域名', '写完按一下，文章就在那里'], ['已有的网站也能接', 'Ghost、Hugo、Hexo、Astro、Next.js'], ['样子随你挑', '自带几套主题，也可以用自己的']] },
      yours: { title: ['都是你的'], facts: [['代码公开', '全在 GitHub 上，谁都能看，也能改'], ['装在自己那里', 'Cloudflare 上点一下，服务器上一行命令'], ['随时能搬走', '导出成 Markdown、Word 或 PDF']] },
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
    advice: '舟中人有两三粒，不止他一个',
    /** What they say beside their hands: when they come, and once it is settled. */
    says: {
      mate: '独往？那我呢？', guest: '来，喝一杯', claude: '「独往」好像不对', chatgpt: '船夫也算一个人', press: '快按！',
      taken: { mate: '这还差不多', claude: '改好了', chatgpt: '严谨' },
      left: { mate: '行，我不是人', claude: '听你的', chatgpt: '也对，他写的是心境' },
      barred: { mate: '不让我写？', guest: '那我看看', friend: '那我看看' }, friend: '我来了',
    },
    /** What the app itself says in its window. `versions`: the newest first. */
    net: { kept: '{n} 个字存在本机' },
    versions: ['现在', '10 分钟前', '半小时前'],
    linked: 'MCP 已连接',
    me: '张岱',
    /** Hangzhou is where the lake is. */
    you: '你', readers: ['墨尔本', '杭州', '里斯本', '东京', '蒙特利尔'],
    published: '已发布',
    site: { address: '你的网站.com', path: '/湖心亭看雪', name: '西湖小记', nav: ['文章', '关于'], by: ['张岱、船夫和金陵人', '刚刚'], excerpt: '天与云与山与水，上下一白。', looks: { essay: '随笔', blog: '博客', photos: '摄影' }, photo: '雾里露出的一座山' },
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
      write: { title: ['思うまま書く'], facts: [['オフラインでも書ける', 'まず端末に保存、つながれば自動で同期'], ['別の端末で続きを', 'スマホでもパソコンでも、同じ原稿'], ['どの版にも戻せる', '変更はすべて履歴に残る']] },
      friends: { title: ['仲間と書く'], facts: [['リンクひとつで参加', '登録は不要、名前を入れるだけ'], ['権限はあなたが決める', '編集、コメント、または閲覧のみ'], ['誰が書いたか、すぐわかる', '一人ひとりに色がつく']] },
      agents: { title: ['AIと書く'], facts: [['使い慣れたAIで', 'Claude、ChatGPT、MCP対応ならどれでも'], ['権限はひとつずつ', '閲覧のみ、提案のみ、または直接編集'], ['決めるのはあなた', '変更箇所はすべて表示、承認を待つ']] },
      publish: { title: ['そのまま届く'], facts: [['自分のドメインで', 'ひと押しで、記事はもうそこに'], ['今あるサイトにも', 'Ghost、Hugo、Hexo、Astro、Next.js'], ['見た目も選べる', '付属のテーマでも、自分のものでも']] },
      yours: { title: ['ずっと手元に'], facts: [['コードは公開', 'GitHubで誰でも読めて、直せる'], ['自分の場所に置ける', 'Cloudflareはひと押し、サーバーは1行'], ['いつでも持ち出せる', 'Markdown、Word、PDFに書き出し']] },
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
    advice: '小童が毎日来ているので、ひとりではありません',
    says: {
      mate: 'ひとり？ぼくは？', guest: '差し入れ、持ってきた', claude: '「ひとり」は変かも', chatgpt: '小童も1人に数えます', press: '早く押して！',
      taken: { mate: 'よろしい', claude: '直しました', chatgpt: '正確です' },
      left: { mate: 'もう遊んであげない', claude: 'おまかせします', chatgpt: '心はひとり、ですね' },
      barred: { mate: '書けないの？', guest: 'では、拝見', friend: '見てるね' }, friend: '来たよ',
    },
    net: { kept: '{n}文字を端末に保存' },
    versions: ['現在', '10分前', '30分前'],
    linked: 'MCP接続済み',
    me: '鴨長明',
    /** Hino, where the hut stood, is in Kyoto. */
    you: 'あなた', readers: ['メルボルン', '京都', 'リスボン', '成都', 'モントリオール'],
    published: '公開済み',
    site: { address: 'あなたのサイト.jp', path: '/方丈記', name: '日野山だより', nav: ['記事', 'プロフィール'], by: ['鴨長明、小童、山守', 'たった今'], excerpt: 'ゆく河の流れは絶えずして、しかももとの水にあらず。', looks: { essay: '随筆', blog: 'ブログ', photos: '写真' }, photo: '霧の中に姿を見せる山' },
    privacy: 'プライバシー', maker: '{maker}の{オープンソース}プロジェクト',
  },
  en: {
    title: ['Where writing', 'begins'], stays: 2,
    about: 'Notes and a blog, written with friends and AI',
    empty: 'Write something', goOn: 'Write on',
    go: 'Try it', going: 'Opening', further: 'Keep scrolling', full: 'Too many visitors right now, try again later', failed: 'Did not open, try again',
    docs: 'Docs', host: 'Host it yourself',
    acts: {
      write: { title: ['Where writing', 'begins'], facts: [['Offline is fine', 'Words stay on your device and sync once you’re back'], ['Go on anywhere', 'The same page on your phone and your laptop'], ['Every version is kept', 'See what changed, and go back at any time']] },
      friends: { title: ['With friends'], facts: [['A link is all it takes', 'No account, just a name'], ['Who may do what is up to you', 'Edit, comment or only read'], ['You see who wrote what', 'Everybody has a color of their own']] },
      agents: { title: ['With AI agents'], facts: [['Bring your own AI', 'Claude, ChatGPT and whatever else speaks MCP'], ['Each has its own limits', 'Only read, only suggest, or edit'], ['Nothing changes without you', 'Every edit is marked and waits for your yes']] },
      publish: { title: ['For the world'], facts: [['On your own domain', 'One press, and there it is'], ['Or on the site you have', 'Ghost, Hugo, Hexo, Astro, Next.js'], ['Looks the way you like', 'With one of its themes or your own']] },
      yours: { title: ['Yours to keep'], facts: [['The code is open', 'All of it is on GitHub, to read and to change'], ['Run it where you like', 'One press on Cloudflare, one line on a server'], ['Leave whenever you want', 'Export to Markdown, Word or PDF']] },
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
    advice: 'His washing was done out of the house, so somebody did it',
    says: {
      mate: 'Alone? I did your laundry', guest: 'Nice cabin', claude: 'Alone doesn’t add up', chatgpt: 'Mom counts too', press: 'Press it!',
      taken: { mate: 'Thank you', claude: 'Fixed', chatgpt: 'More accurate' },
      left: { mate: 'Wash your own shirts', claude: 'Your call', chatgpt: 'He felt alone. Fair' },
      barred: { mate: 'I can’t write?', guest: 'Just looking, then', friend: 'Just looking, then' }, friend: 'I’m here',
    },
    net: { kept: '{n} letters kept here' },
    versions: ['Now', '10 minutes ago', 'Half an hour ago'],
    linked: 'Connected by MCP',
    me: 'Thoreau',
    /** Concord is where the pond is. */
    you: 'You', readers: ['Melbourne', 'Concord', 'Lisbon', 'Tokyo', 'Montréal'],
    published: 'Published',
    site: { address: 'yoursite.com', path: '/walden', name: 'Notes from the Woods', nav: ['Posts', 'About'], by: ['Thoreau, Mom and Emerson', 'Just now'], excerpt: 'I went to the woods because I wished to live deliberately.', looks: { essay: 'Essay', blog: 'Blog', photos: 'Photos' }, photo: 'A mountain that shows through the fog' },
    privacy: 'Privacy policy', maker: 'An {open-source} project by {maker}',
  },
};
export type Words = (typeof WORDS)['zh'];

/** What is set in the serifs, which come with only these letters in them: see letters.py. `large` comes inside the page, `text` after it. */
export const serif = (of: Words): { large: string; text: string } => ({
  large: [...of.title, ...Object.values(of.acts).flatMap(({ title }) => title), of.text.title, of.go, of.going].join(''),
  text: [of.site.excerpt, of.yours, ...of.text.lines.flat().map((part) => (Array.isArray(part) ? part[1] : part.wrong + part.right))].join(''),
});
