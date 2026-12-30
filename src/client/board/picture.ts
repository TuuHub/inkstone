// What readers get of a board is a picture of it in the text: the code of what
// the shared map then says. It is taken a moment after the last change made
// here, by whoever made it, and put where the board stands. Closing the canvas
// does not stop that.

import * as Y from 'yjs';

import { widgetName } from '#core/shared/text/widgets.ts';
import { t } from '#core/shared/words.ts';
import { textIn } from '#text/yjs.ts';
import { baseOf, begunIn, joinLive, liveName, readLive, tookLive } from '#widgets/board-live.ts';
import { boardCode, boardFrom, boardIds, isBoard } from '#widgets/board.ts';
import { api, Refused } from '../api.ts';
import { say } from '../ui/ui.tsx';
import { makeWidget } from '../widgets.ts';

/** So long after the last change the picture is taken, and up to so much later, so that two who stop at once need not both take it. */
const AFTER_MS = 2000;
const SPREAD_MS = 600;
/** And so long after it could not be. */
const AGAIN_MS = 5000;

/** Where the board stands. */
export interface Place {
  /** The picture that stands there now, by name. Null when the board is not in the text any more. */
  now: () => string | null;
  /** The code of that picture. */
  holds: () => Promise<string | null>;
  /** Once all that came to stand there from elsewhere was told of (`watch`). Fails where it cannot be read. */
  heard: () => Promise<void>;
  /** Makes the picture of this code and puts it there in place of `over`. False when another stands there by then, so that it has to be looked at again. */
  put: (code: string, over: string | null) => Promise<boolean>;
  /** Tells of every picture that comes to stand there from elsewhere, by its code. */
  watch: (came: (code: string) => void) => () => void;
}

/** What is to be said to whoever is there. */
const told = (message: string) => Object.assign(new Error(message), { name: 'Said' });

function widgetsIn(within: Y.XmlFragment, found: Y.XmlElement[] = []): Y.XmlElement[] {
  for (const child of within.toArray()) {
    if (!(child instanceof Y.XmlElement)) continue;
    if (child.nodeName === 'widget') found.push(child); else widgetsIn(child, found);
  }
  return found;
}
const nameIn = (element: Y.XmlElement) => widgetName(String(element.getAttribute('src') ?? ''));
const reads = (code: string): boolean => { try { return isBoard(code) && Boolean(boardFrom(code)); } catch { return false; } };

/**
 * In the shared document of a text, which is written to directly, whether or not
 * an editor shows it. `name`, `opened`: the picture it was opened by, and its
 * code. Says also which board that is, counted as the server counts them.
 */
export async function inText(doc: Y.Doc, name: string, opened: string): Promise<{ id: string; place: Place }> {
  const text = textIn(doc);
  /** The picture that was last heard of here. */
  let known = name;
  let elements = widgetsIn(text).filter((element) => nameIn(element) === name);
  /** By name, which a code never changes under. */
  const codes = new Map([[name, opened]]);
  const codeOf = async (of: string) => {
    const code = codes.get(of) ?? await api.widgetCode(of);
    codes.set(of, code);
    return code;
  };
  const there = () => {
    const still = elements.filter((element) => !element._item!.deleted);
    // Moved, a block is taken out and put in anew.
    return (elements = still.length ? still : widgetsIn(text).filter((element) => nameIn(element) === known));
  };
  const begun = begunIn(doc);
  /** The boards of the text, each with which it is (`boardIds`, board.ts). */
  const boards = async () => {
    const all = await Promise.all(widgetsIn(text).map(async (element) => {
      const of = nameIn(element) ?? '';
      // One that is gone is no board, as the server counts them. Without a line it could be one, and which the others are hangs on it.
      const gone = (error: unknown) => { if (error instanceof Refused && error.status === 404) return ''; throw error; };
      return { element, name: of, code: of ? await codeOf(of).catch(gone) : '' };
    }));
    const some = all.filter(({ code }) => reads(code));
    const ids = boardIds(some, begun);
    return some.map((board, index) => ({ ...board, id: ids[index]! }));
  };
  const found = await boards();
  const id = found.find((board) => board.name === name)?.id ?? boardIds([{ code: opened, name }])[0]!;
  /** The names other boards have been seen to stand under, beside this one. */
  const others = new Set(found.filter((board) => board.id !== id).map((board) => board.name));
  /** The blocks of all other widgets, as they stood last. */
  let beside = widgetsIn(text).filter((element) => !elements.includes(element));
  /**
   * Blocks that came in the very change that took the last of this board's out: it was moved, and may say something else by
   * then. None where that change took out another too, as it could be that one.
   */
  let moved: Y.XmlElement[] = [];
  doc.transact(() => {
    for (const board of found) {
      // One that cannot go by the id it says is begun at once: it is known by this one from now on.
      const said = boardFrom(board.code);
      if (said.id !== undefined && said.id !== board.id && !begun(board.id)) joinLive(doc.getMap(liveName(board.id)), boardCode({ ...said, id: board.id }));
    }
  });
  /** Every block of it: also one of several that was moved, and one that was both moved and pictured anew. */
  const find = async () => {
    // Moved, one of several is another element while the others are still the same.
    if (there().length) return (elements = [...new Set([...elements, ...widgetsIn(text).filter((element) => nameIn(element) === known)])]);
    return (elements = (await boards()).filter((board) => board.id === id && (isLast(board.code) || (moved.includes(board.element) && !others.has(board.name)))).map((board) => board.element));
  };
  /**
   * Whether this is the picture the map was last brought together with, which
   * whoever puts one in the text says in the same stroke (`tookLive`). Another
   * board that has only come to have the id, as after this one was deleted, is not.
   */
  const isLast = (code: string) => boardCode({ ...boardFrom(code), id }) === baseOf(doc.getMap(liveName(id)));
  const now = () => { const [first] = there(); return first ? nameIn(first) : null; };
  let tell: ((code: string) => void) | null = null;
  let looking: Promise<void> | null = null;
  /** Tells of what stands there now, if that is not known yet. */
  const look = (): Promise<void> => (looking ??= (async () => {
    let name = now();
    if (name === null && (await find()).length) name = now();
    while (name !== null && name !== known) {
      const code = await codeOf(name);
      const still = now();
      if (still === name) { known = name; if (isBoard(code)) tell?.(code); }
      name = still;
    }
  })().finally(() => { looking = null; }));
  const place: Place = {
    now,
    holds: async () => { const name = now(); return name === null ? null : codeOf(name); },
    heard: async () => {
      while (tell) {
        const name = now();
        if (name === null ? !(await find()).length : name === known) return;
        await look();
      }
    },
    put: async (code, over) => {
      await find();
      if (now() !== over) return false;
      const outcome = await makeWidget(code, String(elements[0]?.getAttribute('title') ?? t('Board')));
      if ('wrong' in outcome) throw told(outcome.wrong.message);
      const found = await find();
      if (now() !== over) return false;
      // Another block of it may show something else by now, written into that one alone: it keeps that.
      const all = found.filter((element) => nameIn(element) === over);
      const { src, title } = outcome.made;
      known = widgetName(src)!;
      codes.set(known, code);
      elements = all;
      doc.transact(() => {
        // Two blocks with one picture are one board, and stay so.
        for (const element of all) if (element.getAttribute('src') !== src) element.setAttribute('src', src);
        if (!all.length) {
          // Somebody took it out. What was done to it is not lost.
          const element = new Y.XmlElement('widget');
          element.setAttribute('src', src);
          element.setAttribute('title', title);
          text.push([element]);
          say(t('It was removed meanwhile, so yours was put back'));
        }
        tookLive(doc.getMap(liveName(id)), code);
      });
      return true;
    },
    watch: (came) => {
      // Also once nobody listens any more: a picture that is still owed is to hold it too.
      tell = came;
      // Without a line it cannot be read. The next change to the text asks again, and so does the next picture.
      const tellOf = () => void look().catch(() => undefined);
      const heard = (_: unknown, { beforeState }: Y.Transaction) => {
        // Before anything else looks for them, which lets go of those that are gone.
        const all = widgetsIn(text);
        if (elements.length && elements.every((element) => element._item!.deleted)) moved = beside.some((element) => element._item!.deleted) ? [] : all.filter(({ _item }) => _item!.id.clock >= (beforeState.get(_item!.id.client) ?? 0));
        else {
          const mine = new Set([known, ...elements.map(nameIn)]);
          for (const element of all) if (!mine.has(nameIn(element))) others.add(nameIn(element) ?? '');
        }
        beside = all.filter((element) => !elements.includes(element) && !moved.includes(element));
        tellOf();
      };
      text.observeDeep(heard);
      tellOf();
      return () => text.unobserveDeep(heard);
    },
  };
  return { id, place };
}

export interface Picture {
  /** Something was done here to the board. */
  changed: () => void;
  /** The text holds this code from elsewhere, which may lack what was done here. */
  came: (code: string) => void;
  /** The text may hold an older picture than the board: one is taken if so. */
  check: () => void;
  /** Somebody else did something: theirs is the later change, and one picture is to hold both. */
  heard: () => void;
  /** Takes it now, if one is owed. */
  take: () => Promise<void>;
  /** The canvas is gone. Settles when no picture is owed any more. */
  close: () => Promise<void>;
}

/** `id`: which board it is, which every picture of it says. */
export function keepPicture(map: Y.Map<unknown>, id: string, place: Place): Picture {
  let [owed, mine, closed, failed] = [false, false, false, false];
  let timer = 0;
  let going: Promise<void> | null = null;
  let free = () => {};
  const done = new Promise<void>((resolve) => { free = resolve; });
  const now = () => { const board = readLive(map); return board && boardCode({ ...board, id }); };
  /** Whether a code says the board as it now is, however it is written. One that says another's id does not: it is to say its own. */
  const says = (held: string, code: string) => { try { const board = boardFrom(held); return boardCode({ ...board, id: board.id ?? id }) === code; } catch { return false; } };
  const later = (ms: number) => { window.clearTimeout(timer); timer = window.setTimeout(() => void take(), ms); };

  async function once(): Promise<void> {
    try {
      await place.heard();
      // Both in one stroke: what the board says holds what stands there, and nothing that comes to stand there later.
      const [code, over] = [now(), place.now()];
      if (!code) return;
      const held = await place.holds();
      if (held !== null && says(held, code)) return;
      if (!await place.put(code, over)) { owed = true; later(Math.random() * SPREAD_MS); }
      failed = false;
    } catch (error) {
      // The same code would be refused again.
      if (error instanceof Error && error.name === 'Said') return void say(error.message, { bad: true });
      if (!failed) say(t('Failed, try again'), { bad: true });
      failed = true;
      owed = true;
      later(AGAIN_MS);
    }
  }
  async function take(): Promise<void> {
    window.clearTimeout(timer);
    while (going) await going;
    if (owed) {
      owed = false;
      going = once();
      await going;
      going = null;
    }
    if (closed && !owed && !going) free();
  }
  const changed = () => { owed = true; mine = true; later(AFTER_MS + Math.random() * SPREAD_MS); };
  return {
    changed,
    check: () => { owed = true; later(AFTER_MS + Math.random() * SPREAD_MS); },
    // Behind the one who did it, so that two do not put a picture there at once.
    heard: () => { if (owed) later(AFTER_MS + SPREAD_MS * (1 + Math.random() * 2)); },
    came: (code) => { const board = now(); if (mine && board && !says(code, board)) changed(); },
    take,
    close: () => { closed = true; void take(); return done; },
  };
}
