// What was done here beside the text, one thing after another, so that it can
// be taken back: a cover, a tag, a name, a setting, something deleted. The text
// keeps a history of its own; `at` is what puts the two in one order.
//
// Only what still stands as it was left is taken back. What somebody else has
// changed since is theirs.

type Fields = Record<string, unknown>;

/** `set` is null for what comes along by the server's doing: it goes back to `was` wherever it is by then. */
export interface Change { model: string; id: string; was: Fields; set: Fields | null; /** The post it stands beside, where it is none itself. */ post?: string }
export interface Step {
  at: number;
  changes: Change[];
  /** For what is more than fields. Says whether there was still something to be done, or that it `waits` for a line. */
  back?: () => boolean | 'waits';
  /** The post that is about. */
  post?: string;
  /** Typed, so the next letters belong to it as well. */
  typed?: boolean;
}

export interface Records {
  read: (model: string, id: string) => Fields | undefined;
  write: (model: string, id: string, set: Fields) => void;
}

const MOST = 100;
/** Letters this close together are one step. */
const PAUSE_MS = 1000;

/** Letters in a field, or in one of several with a name each. */
const isTyped = (was: unknown, set: unknown) => (typeof was === 'string' && typeof set === 'string')
  || (Array.isArray(was) && Array.isArray(set) && was.length === set.length && set.every((one: unknown) => typeof one === 'object' && one !== null && 'value' in one));
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** What a field that was never filled in stands for. */
const blankLike = (value: unknown) => (typeof value === 'string' ? '' : typeof value === 'boolean' ? false : Array.isArray(value) ? [] : null);
/** One that is empty on purpose goes back to that, and not to a blank word, which the server would not take. */
const inside = (record: Fields, key: string, like: unknown) => (record[key] === undefined ? blankLike(like) : record[key]);

export class Steps {
  private done: Step[] = [];
  private undone: Step[] = [];
  /** What is noted now belongs to the step before: one press did it all. */
  private going = false;
  private taking = false;

  constructor(private records: Records, private now: () => number = Date.now) {}

  /** `record`: how it stood before `set` went in. */
  note(model: string, id: string, record: Fields, set: Fields): void {
    const change: Change = { model, id, set, ...(typeof record.post === 'string' ? { post: record.post } : {}), was: Object.fromEntries(Object.entries(set).map(([key, value]) => [key, inside(record, key, value)])) };
    if (this.taking) { this.forget(change); return; }
    this.undone = [];
    const last = this.done.at(-1);
    const keys = Object.keys(set);
    const typed = keys.length === 1 && isTyped(change.was[keys[0]!], set[keys[0]!]);
    const [before] = last?.changes ?? [];
    const goesOn = typed && last?.typed && this.now() - last.at < PAUSE_MS && last.changes.length === 1 && before!.model === model && before!.id === id && Object.keys(before!.set!)[0] === keys[0];
    if (goesOn) before!.set = set;
    else if (this.going && last && !last.back) { last.changes.push(change); last.typed = false; }
    else { this.push({ at: 0, changes: [change], typed }); this.together(); }
    this.done.at(-1)!.at = this.now();
  }

  /** What the last step takes along without saying so. */
  along(changes: { model: string; id: string; was: Fields }[]): void {
    this.done.at(-1)?.changes.push(...changes.map((change) => ({ ...change, set: null })));
  }

  /** Something that is not a change of fields, such as a post that was deleted. `post`: the one it is about.
   * `again`: it could not be undone and is put back, so that what was undone since can still be redone. */
  add(back: NonNullable<Step['back']>, post?: string, again = false): Step {
    if (!again) this.undone = [];
    const step: Step = { at: this.now(), changes: [], back, post };
    this.push(step);
    return step;
  }
  drop(step: Step): void { this.done = this.done.filter((other) => other !== step); }

  /** Changes made in `run` take back the step they undo, and are none themselves. */
  takingBack(run: () => void): void {
    this.taking = true;
    try { run(); } finally { this.taking = false; }
  }

  /** New words in the text: what was taken back before them stays so. */
  wrote(): void { this.undone = []; }

  /** The latest there is to undo or redo. `of`: only where it has to do with this post. */
  last(way: 'undo' | 'redo', of?: string): Step | undefined {
    const step = (way === 'undo' ? this.done : this.undone).at(-1);
    return step && (!of || step.post === of || step.changes.some(({ id, post }) => id === of || post === of)) ? step : undefined;
  }

  /** Gives back what was undone, or null when there was nothing. Steps that others have written over are passed by.
   * One that waits stays where it is, and so does what was done before it. `of`: as with `last`.
   * `since`: when the text was last changed. What is older than that waits for the text to go back first. */
  undo(of?: string, since = 0): Step | 'waits' | null {
    for (let step = this.last('undo', of); step && step.at >= since; step = this.last('undo', of)) {
      this.done.pop();
      const went = step.back ? step.back() : this.apply(step, 'was', 'set');
      if (went === 'waits') { this.done.push(step); return went; }
      if (went) {
        if (!step.back) this.undone.push({ ...step, at: this.now(), typed: false });
        return step;
      }
    }
    return null;
  }
  redo(of?: string, since = 0): Step | null {
    for (let step = this.last('redo', of); step && step.at >= since; step = this.last('redo', of)) {
      this.undone.pop();
      if (this.apply(step, 'set', 'was')) {
        this.push({ ...step, at: this.now(), typed: false });
        return step;
      }
    }
    return null;
  }

  /** The text of a paste was already removed remotely. Only the title is left to undo. */
  fieldOnly(change: Change, way: 'undo' | 'redo'): void {
    const step: Step = { at: this.now(), changes: [change] };
    if (way === 'undo') {
      if (this.apply(step, 'was', 'set')) this.undone.push(step);
    } else if (this.apply(step, 'set', 'was')) this.push(step);
  }

  private apply({ changes }: Step, to: 'was' | 'set', from: 'was' | 'set'): boolean {
    let any = false;
    // Parents must move before their children in both directions. Only edits
    // to the same record unwind in reverse order.
    const order = to === 'was'
      ? [...Map.groupBy(changes, ({ model, id }) => `${model}:${id}`).values()].flatMap((group) => group.reverse())
      : changes;
    for (const change of order) {
      const record = this.records.read(change.model, change.id);
      const [next, left] = [change[to], change[from]];
      if (!record || !next) continue;
      const set = Object.fromEntries(Object.entries(next).filter(([key, value]) => {
        const stands = inside(record, key, value);
        return !same(stands, value) && (!left || same(stands, left[key]));
      }));
      if (!Object.keys(set).length) continue;
      this.records.write(change.model, change.id, set);
      any = true;
    }
    return any;
  }

  private forget({ model, id, set }: Change): void {
    const step = this.done.findLast(({ changes }) => changes.some((change) => change.model === model && change.id === id && change.set && Object.keys(set!).some((key) => key in change.set!)));
    if (step) this.drop(step);
  }
  private push(step: Step): void { this.done = [...this.done, step].slice(-MOST); }
  private together(): void {
    this.going = true;
    // Whatever one press sets off runs before this does.
    queueMicrotask(() => { this.going = false; });
  }
}
