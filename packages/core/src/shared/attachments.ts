// Files a reader takes away rather than looks at: papers, sheets, books. Told
// by how their names end, since every system has its own idea of their types.

export const PAPERS: Record<string, string> = {
  pdf: 'application/pdf',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  odt: 'application/vnd.oasis.opendocument.text', ods: 'application/vnd.oasis.opendocument.spreadsheet', odp: 'application/vnd.oasis.opendocument.presentation',
  rtf: 'application/rtf', txt: 'text/plain', csv: 'text/csv', epub: 'application/epub+zip', zip: 'application/zip',
};
export const PAPER_ENDINGS = Object.keys(PAPERS).map((ending) => `.${ending}`).join(',');

export const endingOf = (name: string): string => name.match(/\.(\w+)$/u)?.[1]?.toLowerCase() ?? '';

/** The name a file has at an address: the one said there, or the last step of the way to it. */
export function nameAt(address: string): string {
  const url = URL.parse(address, 'https://nowhere.invalid');
  const last = url?.searchParams.get('name') || url?.pathname.split('/').at(-1) || '';
  try { return decodeURIComponent(last); } catch { return last; }
}

/** What a file is called by people: without its ending, and with spaces. */
export const titleFrom = (name: string): string => name.replace(/\.\w+$/u, '').replace(/[_-]+/gu, ' ').trim();

/** Kept here a file is named after its content. Its own name goes along, for whoever takes it. */
export const withName = (src: string, name: string): string => (name && /\/media\/[a-f0-9]{32}\.\w+$/u.test(src) ? `${src}?name=${encodeURIComponent(name.toWellFormed())}` : src);

export const sizeOf = (bytes: number): string => {
  const step = bytes < 1e6 ? 1 : bytes < 1e9 ? 2 : 3;
  const n = bytes / 1000 ** step;
  return `${n >= 10 || !n ? Math.round(n) : n.toFixed(1)} ${['', 'KB', 'MB', 'GB'][step]}`;
};
/** The same read back, as near as it was said. Ghost writes it this way too. */
export const sizeFrom = (said: string): number => {
  const [, n, unit] = said.match(/([\d.]+)\s*(bytes?|[KMG]?B)\b/iu) ?? [];
  return n ? Math.round(Number(n) * 1000 ** Math.max(0, ['B', 'KB', 'MB', 'GB'].indexOf(unit!.toUpperCase()))) : 0;
};

/** `PDF · 1.2 MB`, or as much of it as is known. */
export const aboutFile = ({ src, name, size }: { src: string; name: string; size: number }): string =>
  [(endingOf(name) || endingOf(nameAt(src))).toUpperCase(), size ? sizeOf(size) : ''].filter(Boolean).join(' · ');
