// What posts and files are called in an address, and what an address calls them.

/** An address made from a title: the words that can stand in one, joined. */
export const slugify = (title: string) =>
  // An apostrophe is no gap between words, and the dot a Turkish İ leaves behind
  // no part of one. Thai and Lao write their am as one sign.
  (title.normalize('NFKC').toLowerCase().normalize('NFKC').replace(/(?<=\p{L})['’](?=\p{L})|\u0307/gu, '').replaceAll('\u0e4d\u0e32', '\u0e33').replaceAll('\u0ecd\u0eb2', '\u0eb3').match(/(?:[\p{Ll}\p{Lo}\p{N}]\p{M}*)+/gu) ?? []).join('-').slice(0, 120).replace(/[\uD800-\uDBFF]$/, '').replace(/-+$/u, '');

export const endingOf = (name: string): string => name.match(/\.(\w+)$/u)?.[1]?.toLowerCase() ?? '';

/** The name a file has at an address: the one said there, or the last step of the way to it. */
export function nameAt(address: string): string {
  const url = URL.parse(address, 'https://nowhere.invalid');
  const last = url?.searchParams.get('name') || url?.pathname.split('/').at(-1) || '';
  try { return decodeURIComponent(last); } catch { return last; }
}

/** What a file is called by people: without its ending, and with spaces. */
export const titleFrom = (name: string): string => name.replace(/\.\w+$/u, '').replace(/[_-]+/gu, ' ').trim();
