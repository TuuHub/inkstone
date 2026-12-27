// What readers get of a board is a picture of it in the text: the code of what
// the shared map then says. It is taken a moment after the last change made
// here, by whoever made it, and put where the board stands. Closing the canvas
// does not stop that.

import * as Y from 'yjs';

import { widgetName } from '#core/shared/text/widgets.ts';
import { t } from '#core/shared/words.ts';
import { textIn } from '#text/yjs.ts';
import { liveName, readLive, tookLive } from '#widgets/board-live.ts';
import { boardCode, boardFrom, boardIds, isBoard } from '#widgets/board.ts';
import { api } from '../api.ts';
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
  /** Makes the picture of this code and puts it there. False when another got one there meanwhile, so that it has to be looked at again. */
  put: (code: string) => Promise<boolean>;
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
  /** The boards of the text, each with which it is (`boardIds`, board.ts). */
  const boards = async () => {
    const all = await Promise.all(widgetsIn(text).map(async (element) => {
      const of = nameIn(element) ?? '';
      return { element, name: of, code: of ? await codeOf(of).catch(() => '') : '' };
    }));
    const some = all.filter(({ code }) => reads(code));
    const ids = boardIds(some);
    return some.map((board, index) => ({ ...board, id: ids[index]! }));
  };
  const id = (await boards()).find((board) => board.name === name)?.id ?? boardIds([{ code: opened, name }])[0]!;
  /** Also when it was both moved and pictured anew. */
  const find = async () => (there().length ? elements : (elements = (await boards()).filter((board) => board.id === id).map((board) => board.element)));
  const now = () => { const [first] = there(); return first ? nameIn(first) : null; };
  const place: Place = {
    now,
    holds: async () => { const name = now(); return name === null ? null : codeOf(name); },
    put: async (code) => {
      await find();
      const before = now();
      const outcome = await makeWidget(code, String(elements[0]?.getAttribute('title') ?? t('Board')));
      if ('wrong' in outcome) throw told(outcome.wrong.message);
      const all = await find();
      if (now() !== before) return false;
      const { src, title } = outcome.made;
      known = widgetName(src)!;
      codes.set(known, code);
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
      let going = false;
      const look = async () => {
        if (going) return;
        going = true;
        try {
          let name = now();
          if (name === null && (await find()).length) name = now();
          while (name !== null && name !== known) {
            const code = await codeOf(name);
            const still = now();
            if (still === name) { known = name; if (isBoard(code)) came(code); }
            name = still;
          }
        } catch {
          // Without a line it cannot be read. The next change to the text asks again.
        } finally {
          going = false;
        }
      };
      const heard = () => void look();
      text.observeDeep(heard);
      heard();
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
  /** Whether a code says the board as it now is, however it is written. */
  const says = (held: string, code: string) => { try { return boardCode({ ...boardFrom(held), id }) === code; } catch { return false; } };
  const later = (ms: number) => { window.clearTimeout(timer); timer = window.setTimeout(() => void take(), ms); };

  async function once(): Promise<void> {
    const code = now();
    if (!code) return;
    try {
      const held = await place.holds();
      if (held !== null && says(held, code)) return;
      if (!await place.put(code)) { owed = true; later(Math.random() * SPREAD_MS); }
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
