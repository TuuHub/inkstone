// Which part of one version is still there in another.

/** Pairs beyond which nobody looks which one is which. */
const MOST = 9_000_000;

/** For each of `was`, which of `now` it still is. */
export function align(was: readonly string[], now: readonly string[]): (number | null)[] {
  let start = 0;
  while (start < was.length && start < now.length && was[start] === now[start]) start += 1;
  let end = 0;
  while (end < was.length - start && end < now.length - start && was[was.length - 1 - end] === now[now.length - 1 - end]) end += 1;
  const [a, b] = [was.slice(start, was.length - end), now.slice(start, now.length - end)];
  const found: (number | null)[] = was.map((_, index) => (index < start ? index : index >= was.length - end ? index - was.length + now.length : null));
  if (a.length * b.length > MOST) return found;
  const longest = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i -= 1) for (let j = b.length - 1; j >= 0; j -= 1) longest[i]![j] = a[i] === b[j] ? longest[i + 1]![j + 1]! + 1 : Math.max(longest[i + 1]![j]!, longest[i]![j + 1]!);
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (a[i] === b[j]) { found[start + i] = start + j; i += 1; j += 1; } else if (longest[i + 1]![j]! >= longest[i]![j + 1]!) i += 1; else j += 1;
  }
  return found;
}
