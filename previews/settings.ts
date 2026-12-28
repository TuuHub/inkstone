// What the server it runs on says, for both of the programs.

const said = (name: string, otherwise?: string): string => {
  const value = process.env[name] || otherwise;
  if (!value) throw new Error(`${name} is missing. compose.yaml says what it is.`);
  return value;
};

export interface Settings { /** Where people sign in. */ door: string; /** The address of a preview, with * for the number. */ address: string; repo: string; image: string; most: number }

export const settings = (): Settings => ({
  door: new URL(said('DOOR')).origin,
  address: new URL(said('ADDRESS')).origin,
  repo: said('REPO', 'TuuHub/inkstone'),
  image: said('IMAGE', 'ghcr.io/tuuhub/inkstone-preview'),
  most: Number(said('MOST', '12')),
});

export const addressOf = ({ address }: Settings, pr: number): string => address.replace('*', String(pr));
/** Which one is asked for by this name, or null when it is none of them. */
export const prAt = ({ address }: Settings, host: string): number | null => {
  const [before, after] = new URL(address).host.split('*') as [string, string];
  const number = host.startsWith(before) && host.endsWith(after) ? host.slice(before.length, host.length - after.length) : '';
  return /^[1-9]\d{0,8}$/u.test(number) ? Number(number) : null;
};

/** What `keep.ts` writes down and `door.ts` shows. */
export interface Shown { pr: number; title: string; author: string; /** What is running, or null while nothing is. */ commit: string | null; /** When that was built. */ at: string | null; /** `building`: there is no image yet. `failed`: the newest did not start, and the one before runs on if there was one. `resting`: there are newer ones than fit. */ state: 'up' | 'building' | 'failed' | 'resting' }
export const STATE = 'previews.json';
