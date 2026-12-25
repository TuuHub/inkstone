// A text on paper, by Typst: what a page is in it, what somebody wrote in it,
// and how the pages are set up. Making a PDF of it is in `@tuuhub/inkstone/typst/browser`.

export { texOf } from './read-maths.ts';
export { typstOf } from './say-maths.ts';
export { fromTypst, type Read } from './read.ts';
export {
  BLANKS, FONTS, isSetup, LOOKS, MARGINS, PAPERS, setUp, settled, SIZES, SPACINGS, usualIn,
  type Blank, type Font, type Look, type PageSetup, type PaperSize,
} from './setup.ts';
export { toTypst, type Fact, type Page, type Source } from './write.ts';
