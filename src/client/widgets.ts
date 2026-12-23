// Widgets on this side: made by the server, looked at once by this browser to
// know how tall they are, and known from then on.

import * as React from 'react';

import { said, type Note } from '#core/shared/text/widget-code.ts';
import type { WidgetWish } from '#core/shared/text/widget-guide.ts';
import { WIDGET_WIDTHS, widgetName } from '#core/shared/text/widgets.ts';
import { api, Refused } from './api.ts';
import { measure } from './widget-host.ts';

export interface Made { src: string; title: string; notes: Note[]; sizes: number[] | null }
export interface Wrong { message: string; line?: number }
export type Outcome = { made: Made } | { wrong: Wrong };

const rooms = new Map<string, number[] | null>();
const asked = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();
const know = (name: string, sizes: number[] | null) => { rooms.set(name, sizes); for (const listener of listeners) listener(); };
const pageAt = (name: string) => `/widget/${name}`;

/** Has a look at one, and tells the server for everybody after. */
function look(name: string): Promise<void> {
  const going = asked.get(name);
  if (going) return going;
  const work = measure(pageAt(name), WIDGET_WIDTHS).then(async (sizes) => {
    know(name, sizes);
    await api.widgetSizes(name, sizes);
  }).catch((error: unknown) => { console.warn('widget', name, error); }).finally(() => { asked.delete(name); });
  asked.set(name, work);
  return work;
}

/** How tall it is: nothing yet, or a list that is empty when it takes what it is given. `mine`: this browser may look for itself. */
export function useRoom(src: string, mine: boolean): number[] | null {
  const name = widgetName(src);
  const sizes = React.useSyncExternalStore((listener) => { listeners.add(listener); return () => { listeners.delete(listener); }; }, () => (name ? rooms.get(name) ?? null : null));
  React.useEffect(() => {
    if (!name || rooms.get(name)) return;
    let gone = false;
    void fetch(`${pageAt(name)}?room`).then((response) => (response.ok ? response.json() as Promise<{ sizes: number[] | null }> : { sizes: null })).then(({ sizes: known }) => {
      if (known) know(name, known);
      else if (mine && !gone) void look(name);
    }, () => undefined);
    return () => { gone = true; };
  }, [name, mine]);
  return sizes;
}

/** Those an agent made and put away while nobody was here. */
export async function lookAtNew(): Promise<void> {
  for (const name of (await api.widgetsWaiting()).slice(0, 20)) await look(name);
}

const outcome = async (work: Promise<Made>): Promise<Outcome> => {
  try {
    const made = await work;
    const name = widgetName(made.src)!;
    if (made.sizes) know(name, made.sizes);
    // In at its height at once, unless it takes its time.
    else await Promise.race([look(name), new Promise((done) => { setTimeout(done, 2500); })]);
    return { made };
  } catch (error) {
    if (!(error instanceof Refused) || error.data.error !== 'code') throw error;
    const { note, line } = error.data as { note: Note | string; line?: number };
    return { wrong: { message: typeof note === 'string' ? note : said(note), ...(line ? { line } : {}) } };
  }
};
export const makeWidget = (code: string, title = ''): Promise<Outcome> => outcome(api.makeWidget(code, title));
/** By the model behind the server. */
export const designWidget = (wish: WidgetWish, title = ''): Promise<Outcome> => outcome(api.designWidget({ ...wish, title }));
