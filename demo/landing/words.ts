// What the first page says. One small text runs through all of it: somebody
// writes it, those who are in it come and say their own lines, an agent finds what
// does not add up, and it goes out. It is the one that the demo opens with
// (posts/lake.md, colleague.ts), so whoever comes in goes on where this ends.

import type { Tongue } from '#core/shared/words.ts';

export type { Tongue };
export type Who = 'you' | 'mate' | 'guest';
/** What is written in one go, and by whom, and whether it leads to another page. `wrong` is what the agent finds, and `right` what it puts there. */
export type Part = [who: Who, words: string, links?: 'links'] | { wrong: string; right: string };
/** A page, or one with more of them inside. */
export type Leaf = string | [name: string, inside: Leaf[]];

export const WORDS = {
  zh: {
    /** Its first `stays` lines stay where they are when the writing begins. */
    title: ['随心记下', '随手发布'], stays: 1,
    /** What follows changes all the time: one for each of the screens below. */
    about: { stays: '写下的一切，', turns: ['归你所有。', '自成知识库。', '与好友共创。', '与 AI 共创。', '即刻发布。'] },
    /** The headline and the line under it can be written over. Then the way in goes on with that. */
    empty: '开始书写', goOn: '继续写作',
    go: '开始体验', going: '正在打开', further: '继续下滑', full: '访问人数已满，请稍后再试', failed: '无法打开，请重试',
    docs: '文档',
    acts: {
      write: { title: ['随心记下'], facts: [['离线模式', '没有网络，写作从不中断'], ['实时同步', '所有设备，始终如一'], ['完整版本历史', '每一次改动，随时还原']] },
      library: { title: ['自成知识库'], facts: [['无限层级', '从一个念头，到一座知识库'], ['双向链接', '让每一篇彼此相连'], ['全文搜索', '每一个字，瞬间直达']] },
      friends: { title: ['与好友共创'], facts: [['链接即邀请', '无需注册，打开即可协作'], ['精细权限', '编辑、批注、只读，逐人设定'], ['实时协作', '每个光标，每处改动，同步呈现']] },
      agents: { title: ['与 AI 共创'], facts: [['原生支持 MCP', '懂你的 AI 直连你的知识库'], ['独立权限', '只读、建议、编辑，逐个设定'], ['逐条审阅', '每一处改动，由你定夺']] },
      publish: { title: ['随手发布'], facts: [['自有域名', '一键上线，即刻面世'], ['兼容现有网站', 'Ghost、Hugo、Hexo、Astro、Next.js'], ['精心设计的主题', '开箱即用，亦可完全自定义']] },
      yours: { title: ['归你所有'], facts: [['开放源代码', '每一行，公开透明'], ['私有部署', 'Cloudflare 一键部署，服务器一行命令'], ['自由导出', 'Markdown、Word、PDF，随时带走']] },
    },
    /** From 張岱, 陶庵夢憶. He went alone, he says, and there are two or three in the boat. */
    text: {
      title: '湖心亭看雪',
      lines: [
        [['you', '大雪三日，湖中人鸟声俱绝。余拏一小舟，'], { wrong: '独', right: '同' }, ['you', '往'], ['you', '湖心亭', 'links'], ['you', '看雪。']],
        [['you', '湖上影子，惟长堤一痕、湖心亭一点，与余舟一芥、舟中人两三粒而已。']],
        [['you', '到亭上，有两人铺毡对坐，见余，大喜曰：'], ['guest', '「湖中焉得更有此人！」']],
        [['you', '及下船，舟子喃喃曰：'], ['mate', '「莫说相公痴，更有痴似相公者！」']],
      ] as Part[][],
    },
    /** What whoever reads this may put under it. */
    yours: '在此写下一行',
    names: { mate: '船夫', guest: '金陵人' },
    advice: '下文“舟中人两三粒”，并非独往',
    /** What they say beside their hands, and ChatGPT in the margin: when they come, and once it is settled. */
    says: {
      mate: '独往？那我呢？', guest: '来，喝一杯', chatgpt: '同意，舟中另有船夫', press: '可以发布了',
      taken: { mate: '这还差不多', claude: '已修改', chatgpt: '前后一致' },
      left: { mate: '行，我不是人', claude: '保留原文', chatgpt: '“独”是心境，合理' },
      barred: { mate: '不让我写？', guest: '那我看看', friend: '那我看看' }, friend: '我来了',
    },
    /** All that he wrote, as it could lie in Inkstone: his memories, his encyclopedia and his guide to the lake. `finds`: what is looked for, and what those pages say. */
    library: {
      tree: [['陶庵梦忆', ['湖心亭看雪', '龙山雪', '西湖七月半', '柳敬亭说书']], ['夜航船', [['天文', ['雪霜', '风云']], '地理', '考古']], ['西湖梦寻', ['湖心亭', '断桥', '孤山', '岳王坟']]] as Leaf[],
      linked: '西湖七月半',
      finds: '雪', pages: [['湖心亭看雪', '大雪三日，湖中人鸟声俱绝'], ['西湖七月半', '止可看看七月半之人'], ['龙山雪', '天启六年十二月，大雪深三尺许'], ['雪霜', '凡草木花多五出，雪花独六出']],
    },
    /** What the app itself says in its window. `versions`: the newest first. */
    net: { kept: '离线，{n} 字待同步' },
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
    about: { stays: '書いたものすべてが、', turns: ['あなたのもの。', '知識になる。', '仲間と育つ。', 'AIと育つ。', '世界に届く。'] },
    empty: '何か書く', goOn: '続きを書く',
    go: '試してみる', going: '開いています', further: 'さらにスクロール', full: '現在、定員に達しています。しばらくしてからお試しください', failed: '開けませんでした。もう一度お試しください',
    docs: '使い方',
    acts: {
      write: { title: ['思うまま書く'], facts: [['オフラインモード', '接続がなくても、執筆は止まらない'], ['リアルタイム同期', 'すべてのデバイスに、常に最新を'], ['完全なバージョン履歴', 'あらゆる変更を、いつでも復元']] },
      library: { title: ['知を、つなぐ'], facts: [['無制限の階層', 'ひとつの着想から、ひとつの知識体系へ'], ['双方向リンク', 'すべてのページが、互いにつながる'], ['全文検索', 'あらゆる言葉に、一瞬で到達']] },
      friends: { title: ['共に、書く'], facts: [['リンクひとつで招待', 'アカウント登録は不要'], ['きめ細かな権限', '編集、コメント、閲覧を一人ずつ設定'], ['リアルタイム共同編集', 'すべてのカーソルと変更を、その場で共有']] },
      agents: { title: ['AIと、書く'], facts: [['MCPにネイティブ対応', 'あなたを知るAIが、あなたの知識に直結'], ['独立した権限', '閲覧、提案、編集を個別に設定'], ['変更を一件ずつ承認', '決定権は、常にあなたに']] },
      publish: { title: ['そのまま届く'], facts: [['独自ドメイン', 'ワンクリックで、世界に公開'], ['既存サイトに対応', 'Ghost、Hugo、Hexo、Astro、Next.js'], ['洗練されたテーマ', 'すぐに使えて、自由に作り込める']] },
      yours: { title: ['ずっと手元に'], facts: [['オープンソース', 'すべてのコードを公開'], ['セルフホスト', 'Cloudflareはワンクリック、サーバーは1行'], ['自由なエクスポート', 'Markdown、Word、PDFに対応']] },
    },
    /** From 鴨長明, 方丈記. He plays and sings alone in his hut, he says, and the boy from the foot of the hill is his friend. */
    text: {
      title: '方丈記',
      lines: [
        [['you', 'いま、'], { wrong: 'ひとり', right: 'ふたり' }, ['you', '日野山', 'links'], ['you', 'の奥に庵をむすぶ。']],
        [['you', '広さはわづかに方丈、高さは七尺がうちなり。']],
        [['you', '琵琶はつたなけれど、人に聞かせむとにはあらず。'], ['guest', '「ふもとまで聞こえておるぞ。」']],
        [['you', 'かしこに小童あり、ときどき来たりて友とす。'], ['mate', '「毎日なり。」']],
      ] as Part[][],
    },
    yours: 'ここに一行',
    names: { mate: '小童', guest: '山守' },
    advice: '小童が毎日訪れており、「ひとり」と矛盾します',
    says: {
      mate: 'ひとり？ぼくは？', guest: '差し入れ、持ってきた', chatgpt: '同意。小童がいます', press: '公開できます',
      taken: { mate: 'よろしい', claude: '修正しました', chatgpt: '一貫しています' },
      left: { mate: 'もう遊んであげない', claude: '原文を維持', chatgpt: '心境としては妥当です' },
      barred: { mate: '書けないの？', guest: 'では、拝見', friend: '見てるね' }, friend: '来たよ',
    },
    library: {
      tree: [['山の暮らし', ['方丈記', '庵のまわり', '琵琶', '四季の眺め']], ['都の記録', [['災い', ['大火', '辻風']], '遷都', '飢饉']], ['場所', ['日野山', '賀茂川', '宇治川', '岩間寺']]] as Leaf[],
      linked: '庵のまわり',
      finds: '水', pages: [['方丈記', 'しかももとの水にあらず'], ['大火', '火の光に映じて、あまねく紅なる中に'], ['庵のまわり', '岩をたたみて水をためたり'], ['琵琶', '水の音に流泉の曲をあやつる']],
    },
    net: { kept: 'オフライン、{n}文字が同期待ち' },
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
    about: { stays: 'A writing workspace ', turns: ['of your own.', 'for what you know.', 'for collaboration.', 'with AI.', 'for publishing.'] },
    empty: 'Write something', goOn: 'Keep writing',
    go: 'Try it', going: 'Opening', further: 'Keep scrolling', full: 'At capacity. Please try again later', failed: 'Could not open. Please try again',
    docs: 'Docs',
    acts: {
      write: { title: ['Where writing', 'begins'], facts: [['Offline mode', 'No connection, no interruption'], ['Real-time sync', 'Every device, always current'], ['Full version history', 'Every change, kept and reversible']] },
      library: { title: ['Knowledge,', 'connected'], facts: [['Infinite nesting', 'From a single thought to an entire library'], ['Bidirectional links', 'Every page knows what leads to it'], ['Full-text search', 'Every word, in an instant']] },
      friends: { title: ['Multiplayer', 'by design'], facts: [['One link invites anyone', 'No account required'], ['Granular permissions', 'Edit, comment or read, person by person'], ['Live collaboration', 'Every cursor and change, in real time']] },
      agents: { title: ['Built for', 'AI agents'], facts: [['Native MCP', 'The AI that knows you, connected to all you know'], ['Scoped permissions', 'Read, suggest or edit, agent by agent'], ['You have the final say', 'Every change awaits your approval']] },
      publish: { title: ['Live in', 'one click'], facts: [['Your own domain', 'From draft to the world, instantly'], ['Your existing site', 'Ghost, Hugo, Hexo, Astro, Next.js'], ['Crafted themes', 'Beautiful by default, yours to customize']] },
      yours: { title: ['Entirely', 'yours'], facts: [['Open source', 'Every line, in public'], ['Self-hosted', 'One click on Cloudflare, one command on a server'], ['No lock-in', 'Export to Markdown, Word or PDF']] },
    },
    /** From Thoreau, Walden. He lived alone, he says, and his washing was done out of the house. */
    text: {
      title: 'Walden',
      lines: [
        [['you', 'I lived '], { wrong: 'alone', right: 'near Mom' }, ['you', ', in the woods, a mile from any neighbor, on the shore of '], ['you', 'Walden\u00a0Pond', 'links'], ['you', '.']],
        [['you', 'I had three chairs in my house; one for solitude, two for friendship, three for society.']],
        [['you', 'The timber, stones and sand I claimed by squatter’s right,'], ['guest', ' on my land.']],
        [['you', 'Washing and mending were done out of the house,'], ['mate', ' by me. You’re welcome.']],
      ] as Part[][],
    },
    yours: 'Add a line of your own',
    names: { mate: 'Mom', guest: 'Emerson' },
    advice: 'The last line has somebody else doing his washing',
    says: {
      mate: 'Alone? I did your laundry', guest: 'Nice cabin', chatgpt: 'Agreed. Mom was there', press: 'Ready to publish',
      taken: { mate: 'Thank you', claude: 'Updated', chatgpt: 'Consistent now' },
      left: { mate: 'Wash your own shirts', claude: 'Kept as written', chatgpt: 'Fair. A state of mind' },
      barred: { mate: 'I can’t write?', guest: 'Just looking, then', friend: 'Just looking, then' }, friend: 'I’m here',
    },
    library: {
      tree: [['The woods', ['Walden', 'The pond in winter', 'The bean-field', 'Winter visitors']], ['Accounts', [['The house', ['Boards', 'Nails']], 'Beans', 'Rice']], ['Places', ['Walden Pond', 'Concord', 'Fair Haven Hill', 'Baker Farm']]] as Leaf[],
      linked: 'The pond in winter',
      finds: 'pond', pages: [['Walden', 'On the shore of Walden Pond'], ['Boards', 'Mostly shanty boards'], ['The pond in winter', '…surface of the pond'], ['The bean-field', '…this field, to the pond']],
    },
    net: { kept: 'Offline, {n} letters to sync' },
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
