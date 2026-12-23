// A colour as a hand finds it: a hue, how much of it, how light. `h` in
// degrees, `s` and `v` from 0 to 1.

export interface Hsv { h: number; s: number; v: number }

const part = (n: number) => Math.round(n * 255).toString(16).padStart(2, '0');

export function toHex({ h, s, v }: Hsv): string {
  const of = (n: number) => {
    const k = (n + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return `#${part(of(5))}${part(of(3))}${part(of(1))}`;
}

export function toHsv(hex: string): Hsv {
  const [r = 0, g = 0, b = 0] = (/^#?(..)(..)(..)$/u.exec(hex) ?? []).slice(1).map((two) => parseInt(two, 16) / 255);
  const v = Math.max(r, g, b);
  const c = v - Math.min(r, g, b);
  const h = c === 0 ? 0 : v === r ? ((g - b) / c + 6) % 6 : v === g ? (b - r) / c + 2 : (r - g) / c + 4;
  return { h: h * 60, s: v === 0 ? 0 : c / v, v };
}

/** What somebody typed or pasted, with or without the #, in three figures or six. Null when it is no colour yet. */
export function readHex(text: string): string | null {
  const digits = /^#?([\da-f]{3}|[\da-f]{6})$/iu.exec(text.trim())?.[1]?.toLowerCase();
  if (!digits) return null;
  return `#${digits.length === 3 ? digits.replace(/./gu, '$&$&') : digits}`;
}
