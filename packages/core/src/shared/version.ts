/** Where the code of this is, and its releases. */
export const HOME = 'https://github.com/TuuHub/inkstone';

export interface Version {
  /** The one that runs here. */
  now: string;
  /** One that came out after it, and where it says what is new. */
  newer: { version: string; url: string } | null;
  /** Whether that was found out lately. Otherwise nothing is known. */
  asked: boolean;
}

const read = (version: string) => /^(\d+)\.(\d+)\.(\d+)(-.+)?$/u.exec(version);
/** The number in package.json until there is a release. */
export const isReleased = (version: string): boolean => read(version) !== null && version !== '0.0.0';

/** `than`: may be one on trial, such as 1.2.0-beta.1, which comes before 1.2.0. */
export function isNewer(version: string, than: string): boolean {
  const [one, other] = [read(version), read(than)];
  if (!one || !other) return false;
  const step = [1, 2, 3].map((at) => Number(one[at]) - Number(other[at])).find(Boolean) ?? 0;
  return step ? step > 0 : !one[4] && Boolean(other[4]);
}
