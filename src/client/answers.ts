// What the server is asked while somebody looks at it, and is not part of the
// library: who may come in, where files lie, what a search finds. An answer is
// shown at once the next time, and asked for again behind that. The library
// itself is kept by `sync/`, and nothing of it goes through here.

import { focusManager, infiniteQueryOptions, onlineManager, QueryClient, queryOptions, useMutation, type DataTag, type InfiniteData, type Query } from '@tanstack/react-query';
import * as React from 'react';

import type { Photo } from '#core/shared/outside.ts';
import { api, Refused, type Backups } from './api.ts';
import { useLatest } from './ui/ui.tsx';

export const answers: QueryClient = new QueryClient({
  defaultOptions: {
    queries: {
      // The server may be on this very machine, so it is asked without a network too.
      networkMode: 'offlineFirst',
      // One that said no will say so the next time.
      retry: (times, error) => times < 2 && !(error instanceof Refused),
      // Nothing is gained by waiting before it is said that there is no network.
      retryDelay: (times) => (onlineManager.isOnline() ? 1000 * 2 ** times : 0),
      // While a change is on its way, the answer would be the one from before it.
      refetchOnWindowFocus: ({ queryKey }): boolean => answers.isMutating({ mutationKey: queryKey }) === 0,
    },
    mutations: { networkMode: 'always' },
  },
});
// Somebody may have come in while the owner was in another window, sending them the link.
focusManager.setEventListener((look) => {
  const hear = () => look();
  window.addEventListener('focus', hear);
  document.addEventListener('visibilitychange', hear);
  return () => { window.removeEventListener('focus', hear); document.removeEventListener('visibilitychange', hear); };
});
// It only hears of a change, and takes a page opened without a network for one that has it.
onlineManager.setOnline(navigator.onLine);

/** Found by somebody else and the same tomorrow, so it is asked for once. One who does not answer is not asked over and over. */
const ONCE = { staleTime: Infinity, retry: false } as const;
/** What was found stays while somebody types on, and goes when they look for something else. */
const typedOn = <T>(found: T | undefined, before: Query<T, Error, T, string[]> | undefined, words: string): T | undefined => {
  const last = before?.queryKey[1] ?? '';
  return words.startsWith(last) || last.startsWith(words) ? found : undefined;
};

export class NoPhotos extends Error {
  constructor(readonly reason: 'key' | 'limit' | 'unavailable') { super(reason); }
}
/** All pages as one, and each picture once: a page may begin with the end of the one before. */
const inOne = ({ pages }: InfiniteData<{ photos: Photo[] }>): Photo[] => [...new Map(pages.flatMap(({ photos }) => photos).map((photo) => [photo.src, photo])).values()];

export const ask = {
  me: queryOptions({ queryKey: ['me'], queryFn: () => api.me().then(({ person }) => person ?? null) }),
  devices: queryOptions({ queryKey: ['devices'], queryFn: api.devices }),
  reminders: queryOptions({ queryKey: ['reminders'], queryFn: api.reminders }),
  /** The key of its link, which is there before it opens to anybody. */
  linkTo: (what: 'post' | 'space', id: string) => queryOptions({ queryKey: ['link to', id], queryFn: () => api.linkTo(what, id) }),
  people: queryOptions({ queryKey: ['people'], queryFn: api.people }),
  agents: queryOptions({ queryKey: ['agents'], queryFn: api.agents }),
  sites: queryOptions({ queryKey: ['sites'], queryFn: api.sites }),
  /** One that is not here yet, by its address. */
  site: (address: string) => queryOptions({ queryKey: ['site', address], queryFn: ({ signal }) => api.lookAt(address, signal), ...ONCE }),
  /** What it says of itself now. The space hears of that too, so this is only whether it was well said. */
  says: (space: string) => queryOptions({ queryKey: ['says', space], queryFn: () => api.hearSite(space), staleTime: 60_000 }),
  look: (space: string) => queryOptions({ queryKey: ['look', space], queryFn: () => api.look(space), staleTime: 60_000 }),
  speech: queryOptions({ queryKey: ['speech'], queryFn: api.speech }),
  /** Again and again while something is made. */
  reading: (body: string) => queryOptions({ queryKey: ['reading', body], queryFn: () => api.reading(body), refetchInterval: ({ state }) => (state.data?.making ? 1000 : false) }),
  /** Again and again while files move, to say how far along they are. */
  storage: queryOptions({ queryKey: ['storage'], queryFn: api.storage, refetchInterval: ({ state }) => (state.data?.moving || state.data?.leaning ? 1000 : false) }),
  /** What takes the room there. Read anew each time somebody comes to look. */
  usage: queryOptions({ queryKey: ['usage'], queryFn: api.usage, staleTime: 0 }),
  /** Again and again while a newer version is brought here, also while nobody answers because of it. */
  runs: queryOptions({ queryKey: ['runs'], queryFn: api.runs, staleTime: 5 * 60_000, refetchInterval: ({ state }) => (state.data?.update === 'under way' && state.data.newer ? 3000 : false) }),
  backups: queryOptions({ queryKey: ['backups'], queryFn: api.backups }),
  beside: (post: string) => queryOptions({ queryKey: ['beside', post], queryFn: () => api.beside(post), staleTime: 60_000,
    // A post that has just been begun is on its way there.
    retry: (times, error) => times < 4 && (!(error instanceof Refused) || error.status === 404) }),
  linked: (post: string) => queryOptions({ queryKey: ['linked', post], queryFn: () => api.linked(post) }),
  oldLooks: (block: string) => queryOptions({ queryKey: ['old looks', block], queryFn: () => api.oldLooks(block) }),
  /** As they were when they were opened, and anew each time they are. */
  versions: (body: string) => queryOptions({ queryKey: ['versions', body], queryFn: () => api.versions(body), staleTime: Infinity, gcTime: 0 }),
  version: (id: number) => queryOptions({ queryKey: ['version', id], queryFn: () => api.version(id), staleTime: Infinity }),
  model: (id: string) => queryOptions({ queryKey: ['model', id], queryFn: () => api.model(id), ...ONCE, gcTime: Infinity }),
  models: (words: string) => queryOptions({
    queryKey: ['models', words], queryFn: ({ signal }) => api.searchModels(words, signal), ...ONCE, placeholderData: (found, before) => typedOn(found, before, words),
  }),
  songs: (words: string) => queryOptions({
    queryKey: ['songs', words], queryFn: ({ signal }) => api.searchSongs(words, signal), ...ONCE, placeholderData: (found, before) => typedOn(found, before, words),
  }),
  modelSettings: queryOptions({ queryKey: ['model-settings'], queryFn: api.modelSettings }),
  photoKey: queryOptions({ queryKey: ['photo-key'], queryFn: api.photoKey }),
  photos: (words: string) => infiniteQueryOptions({
    queryKey: ['photos', words],
    queryFn: async ({ pageParam, signal }) => {
      const answer = await api.photos(words, pageParam, signal);
      if (!answer.ok) throw new NoPhotos(answer.reason);
      return answer;
    },
    initialPageParam: 1,
    getNextPageParam: ({ more }, all) => (more ? all.length + 1 : undefined),
    select: inOne,
    ...ONCE,
    gcTime: Infinity,
    // The last ones stay, paler, until the next are there.
    placeholderData: (found) => found,
  }),
};

/** One of the questions above, by what it is about. */
interface Asked { queryKey: readonly unknown[] }
export const askAgain = ({ queryKey }: Asked): void => void answers.invalidateQueries({ queryKey });

/** Said by the server along with something else. What is still on its way is older. */
export async function heard<T>({ queryKey }: { queryKey: DataTag<readonly unknown[], T, Error> }, said: T): Promise<void> {
  if (answers.isFetching({ queryKey })) await answers.cancelQueries({ queryKey });
  answers.setQueryData<T>(queryKey, said as never);
}

/** Asked again so long after something that the answer hangs on has changed. */
export function useAskAgain(of: Asked, on: unknown, ms = 0): void {
  const again = useLatest(() => askAgain(of));
  const last = React.useRef(on);
  React.useEffect(() => {
    if (last.current === on) return;
    const wait = window.setTimeout(() => { last.current = on; again(); }, ms);
    return () => window.clearTimeout(wait);
  }, [on, ms, again]);
}

/**
 * Changes one entry of a list the server keeps. It is seen at once, and stands
 * as the server has it when the last of several changes is through.
 */
export function useChange<One extends { id: string }, Set extends Partial<One>>({ queryKey }: Asked, send: (id: string, set: Set) => Promise<unknown>, failed: () => void) {
  const { mutate } = useMutation({
    mutationKey: queryKey,
    mutationFn: ({ id, set }: { id: string; set: Set }) => send(id, set),
    onMutate: async ({ id, set }) => {
      // An answer on its way knows nothing of this yet.
      await answers.cancelQueries({ queryKey });
      answers.setQueryData<One[]>(queryKey, (known) => known?.map((one) => (one.id === id ? { ...one, ...set } : one)));
    },
    onError: failed,
    onSettled: () => { if (answers.isMutating({ mutationKey: queryKey }) === 1) askAgain({ queryKey }); },
  });
  return React.useCallback((id: string, set: Set) => mutate({ id, set }), [mutate]);
}

/** What was typed, once the typing stops for so long. Nothing typed is known at once. */
export function useSettled(words: string, ms: number): string {
  const [settled, setSettled] = React.useState(words);
  React.useEffect(() => {
    const timer = window.setTimeout(() => setSettled(words), words ? ms : 0);
    return () => window.clearTimeout(timer);
  }, [words, ms]);
  return settled;
}

/** How many backups there are in the place that has the most. With fewer to be kept, the oldest go. */
export const copiesIn = ({ copies, drive }: Backups): number => Math.max(copies.length, drive?.copies.length ?? 0);
