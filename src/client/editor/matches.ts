// Which of what can be put into a text somebody means, by what they typed after
// the slash: its name, another word for it, or how it sounds.

/** `rest`: only shown to whoever asks for it by name. `own`: made here, and not one of ours. */
interface Offered { id: string; label: string; words: string[]; rest?: boolean; own?: boolean }

/** What Japanese names sound like, which is how they stand there while they are typed. Those in katakana need none. */
const SOUNDS: Record<string, string[]> = {
  image: ['がぞう', 'しゃしん'], video: ['どうが'], music: ['おんがく', 'きょく'], audio: ['おんせい'], embed: ['うめこみ'], h2: ['みだし'], h3: ['みだし'], h4: ['みだし'],
  quote: ['いんよう'], bullet: ['かじょうがき', 'りすと'], ordered: ['ばんごう', 'りすと'], task: ['たすく', 'ちぇっく'], left: ['ひだり'], center: ['ちゅうおう'], right: ['みぎ'],
  toggle: ['おりたたみ', 'とぐる'], table: ['ひょう', 'てーぶる'], note: ['きゃくちゅう'], math: ['すうしき'], 'inline-math': ['すうしき'], references: ['さんこうぶんけん', 'ぶんけん'],
  rule: ['くぎりせん'], help: ['かきかた'],
};
const asHiragana = (text: string) => text.replace(/[ァ-ヶ]/gu, (sign) => String.fromCharCode(sign.charCodeAt(0) - 0x60));

export function matchItems<Item extends Offered>(items: Item[], raw: string): Item[] {
  // An input method shows pinyin with spaces or apostrophes between syllables, and the last sound of a Japanese word as the letters it has so far.
  const query = asHiragana(raw.toLowerCase().replace(/[\s\u2006'’]/gu, '')).replace(/(?<=[ぁ-ゖー])[a-z]{1,3}$/u, '');
  if (!query) return items.filter(({ rest }) => !rest);
  const score = (item: Item) => {
    const names = [asHiragana(item.label.toLowerCase().replace(/\s/gu, '')), ...item.words, ...SOUNDS[item.id] ?? []];
    if (names.some((name) => name === query)) return 0;
    if (names.some((name) => name.startsWith(query))) return 1;
    return names.some((name) => name.length > 2 && name.includes(query)) ? 2 : 3;
  };
  return items
    .map((item, index) => ({ item, index, rank: score(item) }))
    .filter((entry) => entry.rank < 3)
    .sort((a, b) => a.rank - b.rank || Number(b.item.own ?? false) - Number(a.item.own ?? false) || a.index - b.index)
    .map((entry) => entry.item);
}
