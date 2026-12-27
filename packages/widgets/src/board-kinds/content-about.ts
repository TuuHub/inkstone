// Apart from what draws them, which needs large libraries: the editor reads this.

/** What agents are told: how large each is and what it makes of its `text`. */
export const CONTENT_ABOUT = [
  '`checklist` (240×128): a line `[x] done` or `[ ] to do`; a line without a mark is unchecked. A first line without a mark is the title.',
  '`table` (360×160): a line a row, cells split by `|`, the first row is the header. Markdown tables work; `---|---` rows are skipped.',
  '`class` (220×120): a class of UML, or an entity of a data model: its name, then, each after a line `---`, its fields and its methods, one a line. A word over the name, such as `«interface»`, is a line before it.',
  '`code` (360×160): the first line the language (`js`, `python`, `text`…), the rest the code, coloured.',
  '`formula` (280×72): TeX, without `$`. Not markdown.',
  '`quote` (280×88): the lines of the quote; a last line beginning with `—` or `--` says who said it.',
  '`qr` (144×144): a QR code of the whole text, such as an address.',
  '`image` (320×200): the first line the picture’s address (`https:` or a path on this site beginning with `/`), the second its alt text. It is fitted into the box, never cropped.',
].join('\n');
