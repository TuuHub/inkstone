// What the theme says by itself. Another language is another entry.

const WORDS = {
  zh: {
    locale: 'zh-Hans', all: '全部', tags: '标签', more: '更多', bits: '随记', before: '上一篇', after: '下一篇', contents: '目录', notes: '注释', note: '注释', back: '回到正文',
    search: '搜索', find: '找一篇', none: '没有找到', close: '关闭', look: '深色或浅色', play: '播放', pause: '暂停', feed: 'RSS', skip: '跳到正文', home: '回首页',
    blank: '此页空白', minutes: (n: number) => `${n} 分钟`, pictures: (n: number) => `${n} 张`, beforeSet: '上一组', afterSet: '下一组', about: (name: string) => `关于「${name}」`,
    rest: { paid: '以下内容仅付费读者可读', members: '以下内容仅注册读者可读' },
  },
  ja: {
    locale: 'ja', all: 'すべて', tags: 'タグ', more: 'その他', bits: 'メモ', before: '前の記事', after: '次の記事', contents: '目次', notes: '注', note: '注', back: '本文に戻る',
    search: '検索', find: '記事を検索', none: '見つかりません', close: '閉じる', look: 'ダークまたはライト', play: '再生', pause: '一時停止', feed: 'RSS', skip: '本文へ移動', home: 'トップページへ',
    blank: 'このページは空です', minutes: (n: number) => `${n}分`, pictures: (n: number) => `${n}枚`, beforeSet: '前へ', afterSet: '次へ', about: (name: string) => `「${name}」について`,
    rest: { paid: 'この先は有料会員のみ読めます', members: 'この先は登録した方のみ読めます' },
  },
  en: {
    locale: 'en', all: 'All', tags: 'Tags', more: 'More', bits: 'Notes', before: 'Before this', after: 'After this', contents: 'Contents', notes: 'Notes', note: 'Note', back: 'Back to the text',
    search: 'Search', find: 'Find a post', none: 'Nothing found', close: 'Close', look: 'Dark or light', play: 'Play', pause: 'Pause', feed: 'RSS', skip: 'Skip to the text', home: 'Front page',
    blank: 'This page is blank', minutes: (n: number) => `${n} min`, pictures: (n: number) => (n === 1 ? '1 picture' : `${n} pictures`), beforeSet: 'Before this', afterSet: 'After this', about: (name: string) => name,
    rest: { paid: 'The rest is for paying readers', members: 'The rest is for readers who sign up' },
  },
};
export type Words = (typeof WORDS)['zh'];

export const wordsIn = (lang: string): Words => WORDS[lang.split('-')[0] as keyof typeof WORDS] ?? WORDS.en;
/** Plain `zh` leaves it to the browser which characters to draw. */
export const tongue = (lang: string): string => (lang === 'zh' ? 'zh-Hans' : lang);
