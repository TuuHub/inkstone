// What is said about a file a reader takes away.

import { endingOf, nameAt } from '../../import/src/names.ts';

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
