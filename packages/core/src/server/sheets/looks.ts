// The looks a text can have on pages, for Typst: what stands on top of the
// first one, and how headings and quotes are set. Few, each of them whole.
//
// `letters.ts` in the browser fetches bold letters by where it finds them, so
// words in bold are written `weight: "bold")[…]` or `*…*` here.

import type { Look } from '../../shared/sheet.ts';

/** All as Typst reads it. */
interface Given {
  title: string;
  /** Who and when, in a line. Empty where nobody is to be told. */
  about: string;
  authors: string[];
  date: string;
  description: string;
  facts: { name: string; value: string }[];
  /** The one above the text. */
  picture: string;
  /** Chinese, Japanese or Korean. */
  wide: boolean;
  /** Of the text, in points. Typst makes headings larger by itself, so theirs are said in points too. */
  size: number;
  /** Whether its headings are questions. */
  isAsking: boolean;
}
interface Looked {
  opening: string;
  /** The same on a page of its own. */
  cover: string;
  headings: string;
  quotes: string;
  /** Room at the left of the text, in millimetres. */
  beside?: number;
}

const lines = (...all: (string | false)[]) => all.filter(Boolean).join('\n\n');
const GREY = 'luma(110)';
const pt = (size: number) => `${Number(size.toFixed(1))}pt`;
/** Its facts beside each other, as many as there is room for. */
const inRow = (facts: Given['facts'], gap = '1.8em') => facts.map(({ name, value }) => `#box[#text(fill: ${GREY})[${name}]#h(0.5em)${value}]`).join(` #h(${gap}, weak: true) `);
const onCover = (title: string, { about, authors, date, facts }: Given) => {
  const who = facts.length ? `#grid(columns: 2, column-gutter: 1.2em, row-gutter: 0.9em, align: (right, left), ${facts.map(({ name, value }) => `text(fill: ${GREY})[${name}], [${value}]`).join(', ')})`
    : about && `#text(fill: luma(90))[${authors.join(', ')}${authors.length && date ? ' \\\n  ' : ''}${date}]`;
  return `#align(center)[\n  #v(1fr)\n  ${title}\n\n${who && `  #v(${facts.length ? 2 : 0.6}em)\n  ${who}\n`}  #v(2fr)\n]`;
};
const BARRED = '#show quote.where(block: true): it => block(width: 100%, stroke: (left: 1.5pt + luma(210)), inset: (left: 12pt, y: 2pt), text(fill: luma(80), it.body))';

export const LOOKED: Record<Look, (given: Given) => Looked> = {
  /** As it is in a browser. */
  plain: (given) => {
    const { title, about, facts, picture } = given;
    const head = `#text(21pt, weight: "bold")[${title}]`;
    const under = facts.length ? inRow(facts) : about && `#text(fill: ${GREY})[${about}]`;
    return {
      opening: lines(picture, `${picture && '#v(0.6em)\n'}${head}`, under && `#text(0.88em)[${under}]\n#v(1em)`),
      cover: onCover(head, given),
      headings: `#show heading: set block(above: 1.7em, below: 0.95em, sticky: true)
#show heading.where(level: 1): set text(15pt)
#show heading.where(level: 2): set text(12.5pt)
#show heading.where(level: 3): set text(11pt)`,
      quotes: BARRED,
    };
  },

  /** As a journal has it: all in the middle, and small. */
  academic: (given) => {
    const { title, about, facts, picture, description, wide, size } = given;
    const head = `#text(17pt, weight: "bold")[${title}]`;
    const under = facts.length ? inRow(facts) : about;
    return {
      opening: lines(
        `#align(center)[\n  #v(0.6em)\n  ${head}\n${under && `\n  #v(0.3em)\n  #text(0.95em)[${under}]\n`}]\n#v(1.4em)`,
        description && `#pad(x: 2.4em)[#text(0.92em)[*${wide ? '摘要' : 'Abstract'}*#h(0.8em)${description}]]\n#v(1em)`,
        picture,
      ),
      cover: onCover(head, given),
      headings: `#show heading: set block(above: 1.6em, below: 0.9em, sticky: true)
#show heading.where(level: 1): set text(${pt(size * 1.2)})
#show heading.where(level: 2): set text(${pt(size)})
#show heading.where(level: 3): set text(${pt(size)}, weight: "regular", style: "italic")`,
      quotes: '#show quote.where(block: true): it => pad(x: 2em, text(0.95em, it.body))',
    };
  },

  /** Handed in and marked: who it is from on top, and what each part answers at the side. */
  worksheet: (given) => {
    const { title, about, facts, picture, isAsking, wide, size } = given;
    const head = `#text(20pt, weight: "bold")[${title}]`;
    const who = facts.length ? `#grid(columns: 2, column-gutter: 0.9em, row-gutter: 0.65em, align: (right, left), ${facts.map(({ name, value }) => `text(fill: ${GREY})[${name}], [${value}]`).join(', ')})` : about && `#text(fill: ${GREY})[${about}]`;
    const beside = isAsking ? (wide ? 20 : 26) : 0;
    return {
      opening: lines(`#block(width: 100%, inset: (bottom: 10pt), stroke: (bottom: 1.2pt), outset: (left: ${beside}mm), below: 2em)[
  #${beside ? `move(dx: -${beside}mm, block(width: 100% + ${beside}mm, ` : 'block(width: 100%, '}grid(columns: (1fr, auto), align: (left + bottom, bottom), [${head}], [#set text(9.5pt); ${who}]))${beside ? ')' : ''}
]`, picture),
      cover: onCover(head, given),
      beside,
      headings: `#show heading: set block(above: 1.9em, below: 0.9em, sticky: true)
#show heading.where(level: 1): set text(${pt(isAsking ? size : size * 1.2)})
#show heading.where(level: 2): set text(${pt(size)})
#show heading.where(level: 3): set text(${pt(size)}, fill: luma(90))${isAsking ? `
#show heading: it => {
  let number = if it.numbering != none { counter(heading).display(it.numbering) }
  let beside = place(dx: -${beside}mm, box(width: ${beside - 3}mm, align(if it.level == 1 { left } else { right }, number)))
  let above = if it.level == 1 { 2.6em } else { 1.5em }
  if it.body == [] { block(above: above, below: 0pt, sticky: true, beside) } else { block(above: above, below: 1em, sticky: true, beside + it.body) }
}` : ''}`,
      quotes: BARRED,
    };
  },

  /** As a printed book has it: wide edges, and nothing bold. */
  book: (given) => {
    const { title, about, facts, picture, wide, size } = given;
    const head = `#text(23pt${wide ? ', tracking: 0.12em' : ''})[${title}]`;
    const under = facts.length ? inRow(facts) : about && `#text(fill: luma(90))[${about}]`;
    return {
      opening: lines(`#align(center)[\n  #v(12mm)\n  ${head}\n\n${under && `  #v(0.6em)\n  #text(0.92em)[${under}]\n\n`}  #v(0.8em)\n  #line(length: 14mm, stroke: 0.5pt)\n]\n#v(2.4em)`, picture),
      cover: onCover(head, given),
      headings: `#show heading: set text(weight: "regular")
#show heading: set block(above: 2.2em, below: 1.3em, sticky: true)
#show heading.where(level: 1): set text(${pt(size * 1.35)}${wide ? ', tracking: 0.08em' : ''})
#show heading.where(level: 1): set align(center)
#show heading.where(level: 2): set text(${pt(size * 1.12)})
#show heading.where(level: 3): set text(${pt(size)}, style: "italic")`,
      quotes: '#show quote.where(block: true): it => pad(x: 2em, emph(it.body))',
    };
  },
};
