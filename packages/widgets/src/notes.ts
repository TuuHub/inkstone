// What there is to say about a widget to whoever wrote it. The words stay apart
// from what they are filled with, so that they can be said in another language.

export type Saying =
  | 'Larger than 1 MB'
  | 'Not a component or HTML'
  | 'No library {name}. Available: {names}'
  | 'No icon called {names}'
  | '{what} is unavailable, left out'
  | 'Widgets cannot load data, put it in the code';
export interface Note { say: Saying; with?: Record<string, string> }

/** In English. */
export const told = ({ say, with: values = {} }: Note): string => say.replace(/\{(\w+)\}/gu, (whole, name: string) => values[name] ?? whole);

/** What is wrong with a widget. `note`: words of the compiler's are a string. `line`: of the code, from 1. */
export class WidgetError extends Error {
  override name = 'WidgetError';
  constructor(readonly note: Note | string, readonly line?: number) { super(typeof note === 'string' ? note : told(note)); }
}
