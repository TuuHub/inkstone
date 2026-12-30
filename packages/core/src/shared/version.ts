/** Where the code of this is, and its releases. */
export const HOME = 'https://github.com/TuuHub/inkstone';
/** Where a problem is taken in, to become an issue there. What that server answers stands in demo/issues.ts. */
export const REPORTS = 'https://inkstone.tuuhub.com/reports';

export interface Version {
  /** The one that runs here. */
  now: string;
  /** One that came out after it, and where it says what is new. */
  newer: { version: string; url: string } | null;
  /** Whether that was found out lately. Otherwise nothing is known. */
  asked: boolean;
  /** Whether somebody stands ready to bring the newer one here, or is at it. Null: it has to be done by hand. */
  update: 'ready' | 'under way' | null;
  /** Where the owner can install a release when there is no updater. */
  manual?: 'docker' | 'cloudflare' | 'source';
}

const read = (version: string) => /^(\d+)\.(\d+)\.(\d+)(?:-(.+))?$/u.exec(version);
/** The number in package.json until there is a release. */
export const isReleased = (version: string): boolean => read(version) !== null && version !== '0.0.0';

/** One such as 1.2.0-beta.1, for those who ask for it by name. */
export const isTrial = (version: string): boolean => Boolean(read(version)?.[4]);

/** 'beta.10' and 'beta.9': numbers count as numbers, and come before words. */
function trialStep(one: string, other: string): number {
  const [ones, others] = [one.split('.'), other.split('.')];
  for (let at = 0; at < Math.max(ones.length, others.length); at += 1) {
    const [a, b] = [ones[at], others[at]];
    if (a === b) continue;
    if (a === undefined || b === undefined) return a === undefined ? -1 : 1;
    const [isNumber, isOther] = [/^\d+$/u.test(a), /^\d+$/u.test(b)];
    if (isNumber && isOther) return Number(a) - Number(b);
    if (isNumber !== isOther) return isNumber ? -1 : 1;
    return a < b ? -1 : 1;
  }
  return 0;
}

/** 1.2.0-beta.1 comes before 1.2.0-beta.2, and both before 1.2.0. */
export function isNewer(version: string, than: string): boolean {
  const [one, other] = [read(version), read(than)];
  if (!one || !other) return false;
  const step = [1, 2, 3].map((at) => Number(one[at]) - Number(other[at])).find(Boolean) ?? 0;
  if (step) return step > 0;
  return one[4] && other[4] ? trialStep(one[4], other[4]) > 0 : !one[4] && Boolean(other[4]);
}
