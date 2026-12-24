// Files a reader takes away rather than looks at: papers, sheets, books. Told
// by how their names end, since every system has its own idea of their types.

export { endingOf, nameAt, titleFrom } from '../../../import/src/names.ts';
export { aboutFile, sizeOf } from '../../../text/src/files.ts';

export const PAPERS: Record<string, string> = {
  pdf: 'application/pdf',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  odt: 'application/vnd.oasis.opendocument.text', ods: 'application/vnd.oasis.opendocument.spreadsheet', odp: 'application/vnd.oasis.opendocument.presentation',
  rtf: 'application/rtf', txt: 'text/plain', csv: 'text/csv', epub: 'application/epub+zip', zip: 'application/zip',
};
export const PAPER_ENDINGS = Object.keys(PAPERS).map((ending) => `.${ending}`).join(',');

/** Kept here a file is named after its content. Its own name goes along, for whoever takes it. */
export const withName = (src: string, name: string): string => (name && /\/media\/[a-f0-9]{32}\.\w+$/u.test(src) ? `${src}?name=${encodeURIComponent(name.toWellFormed())}` : src);
export const withoutName = (href: string): string => href.replace(/(\/media\/[a-f0-9]{32}\.\w+)\?name=[^&#]*$/u, '$1');
