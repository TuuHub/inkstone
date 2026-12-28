// What the server it runs on says, for both of the programs.

const said = (name: string, otherwise?: string): string => {
  const value = process.env[name] || otherwise;
  if (!value) throw new Error(`${name} is missing. compose.yaml says what it is.`);
  return value;
};

export interface Settings { /** Where people sign in, and where the list is. */ door: string; /** Where the owner signs in: the authorization endpoint of their own site. */ owner: string; /** The address of a preview, with * for what it is called. */ address: string; repo: string; image: string; most: number; /** After so many minutes without anybody a preview is stopped until it is opened again. 0 is never. */ sleep: number }

/** The title of a pull request must not be able to spell the name of something else there, such as `mail`. */
export function addressIn(text: string): string {
  const { origin, host } = new URL(text);
  if (!/^(?:[a-z0-9-]+-\*|\*-[a-z0-9-]+)\.[^*]+$/u.test(host)) throw new Error(`${text}: * stands for the title, and needs a word of its own beside it, such as https://*-preview.example.com.`);
  return origin;
}

export const settings = (): Settings => ({
  door: new URL(said('DOOR')).origin,
  owner: new URL(said('OWNER')).href,
  address: addressIn(said('ADDRESS')),
  repo: said('REPO', 'TuuHub/inkstone'),
  image: said('IMAGE', 'ghcr.io/tuuhub/inkstone-preview'),
  most: Number(said('MOST', '12')),
  sleep: Number(said('SLEEP', '30')),
});

export const addressOf = ({ address }: Settings, place: string): string => address.replaceAll('*', place);
/** What the preview under this host would be called, or null when it is no address of one. */
export const placeAt = ({ address, door }: Settings, host: string): string | null => {
  const [before, after] = new URL(address).host.split('*') as [string, string];
  if (host === new URL(door).host || !host.startsWith(before) || !host.endsWith(after)) return null;
  const place = host.slice(before.length, host.length - after.length);
  return /^[a-z0-9-]+$/u.test(place) ? place : null;
};

/** What `keep.ts` writes down and `door.ts` shows. */
export interface Shown { pr: number; /** What it is called in its address, for as long as it is open. */ place: string; title: string; author: string; /** Their picture at GitHub. */ face: string | null; branch: string; /** The newest commit of it. */ head: string; draft: boolean; /** What is running, or null while nothing is. */ commit: string | null; /** When that was built. */ at: string | null; /** Nobody was there for a while, so it was stopped. It starts when somebody comes. */ asleep: boolean; /** `waiting`: there is no image yet. `starting`: there is one. `failed`: the newest did not start, and the one before runs on if there was one. `resting`: there are newer ones than fit. */ state: 'up' | 'waiting' | 'starting' | 'failed' | 'resting' }
export const STATE = 'previews.json';
/** What `door.ts` writes down for `keep.ts`: when somebody last came to one that is asleep, by what it is called. */
export type Asked = Record<string, number>;
export const ASKED = 'asked.json';
