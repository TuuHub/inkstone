// Widgets, for agents: made, read and made again. One is put into a text and
// taken out of it like anything else in there, with edit_post. A board that is
// in a text is changed where it stands, since people may be on it.

import { WidgetError } from '../../../widgets/src/notes.ts';
import { widgetGuide } from '../shared/text/widget-guide.ts';
import { widgetName, widgetPage } from '../shared/text/widgets.ts';
import { said } from '../shared/words.ts';
import { bodyId, type Post } from '../shared/model.ts';
import { noted } from '../../../board/src/place/notes.ts';
import { checkChange, checkedCode, placedCode } from './board-asked.ts';
import { changeBoard, readBoard, wordsOf, type Known, type Reader } from './boards.ts';
import type { Config } from './config.ts';
import { Mistake, missing } from './mistake.ts';
import type { Texts } from './text.ts';
import { flag, string, type Input, type Tool } from './tool.ts';
import type { Store } from './store.ts';
import type { UnreadEdits } from './unread.ts';
import type { Widgets } from './widgets.ts';
import { boardFrom, isBoard, LAYOUTS, PARTS, SIDES, TONES } from '../../../board/src/board.ts';

/** A change to a board, or what a new one begins with. Made from what a board takes, so that the two agree. */
const BOARD = {
  type: 'object',
  description: `Changes its board: see read. items: id, kind (${PARTS.join(' ')} html line or its own), text, tone (${TONES.join(' ')}), in (a frame), from, to, fromSide, toSide (${SIDES.join(' ')}). x, y, w, h may be left out.`,
  properties: {
    id: { type: 'string' },
    items: { type: 'array', items: { type: 'object' } },
    parts: { type: 'object' },
    layout: string('Also of a frame.', { enum: [...LAYOUTS] }),
    mermaid: string('A flowchart.'),
    svg: string('Any picture, as items.'),
    arrange: flag('Lays all out anew.'),
  },
};

/** What it takes to get at a board in a post, as this agent may. */
interface InPosts {
  store: Store;
  unread: UnreadEdits;
  /** The post that is meant and the language, when this agent sees it. */
  post: (input: Input) => Post;
  lang: (input: Input, post: Post) => string;
  /** The same for one whose text it may change. */
  owned: (input: Input) => Post;
  /** The one that is meant, where it may still be shown it after a wait. By its id then: its name may mean another by now. */
  shown: (input: Input) => Post;
  writing: (post: string) => void;
  /** What it last read of a text now says `to` where it said one of `from`, by its own doing. */
  renamed: (body: string, from: string[], to: string) => void;
  why: (input: Input) => string;
  /** What it last had before it of the words on boards. */
  reader: Reader;
  /** It has had before it the code in this file, with these words on its board. */
  drew: (file: string, words: Known) => void;
}

export function widgetTools(widgets: Widgets, texts: Texts, config: Config, by: string, { store, unread, post: found, lang: langOf, owned, shown, writing, renamed, why, reader, drew }: InPosts): Tool[] {
  const boards = { store, texts, widgets };
  /** What it writes on the board of this code later goes on top of these words. */
  const had = (address: string, code: string) => {
    const file = widgetName(address);
    if (!file || !isBoard(code)) return;
    // One that no board can be made of has no words to go by.
    try { drew(file, wordsOf(boardFrom(code))); } catch { /* as never read */ }
  };
  return [
    {
      name: 'how_to_make_a_widget',
      description: 'How to write something interactive for one article: a chart, a small simulation, a drawing that moves. Read it before the first make_widget.',
      needs: 'read',
      properties: {},
      run: () => widgetGuide(config.origin),
    },
    {
      name: 'make_widget',
      description: 'Turns a React component (JSX), HTML or a board into a widget and gives the Markdown that puts it in a text, for edit_post. It is made for one place in one text; for something with a form that is used again and again, see save_block. To change one, make it again with from, and put the new address in its place; a board that is already in a post, change with edit_board.',
      needs: 'write',
      properties: { code: string('All of the code. A board\'s items may leave out x, y, w, h.'), title: string('What it is, in a few words, in the language of the text. Read out to whoever cannot see it, and the words of the link in feeds and mail.'), from: string('The address of the widget this one replaces. What a person changed on that one is carried over.') },
      required: ['code', 'title'],
      run: async ({ code, title, from }) => {
        const before = from ? await widgets.code(String(from)) : '';
        if (before === null) throw missing('There is no widget at the address in from.');
        try {
          const drawn = placedCode(String(code), before);
          const written = checkedCode(drawn.code);
          const { src, notes } = await widgets.make(written, String(title).trim(), before);
          had(src, written);
          return { address: src, page: widgetPage(src), markdown: texts.blockMarkdown({ type: 'widget', attrs: { src, title: String(title).trim() } }), ...noted(await widgets.code(src), [...drawn.notes, ...notes.map(said)]) };
        } catch (error) {
          if (error instanceof WidgetError) throw new Mistake(`${error.line ? `Line ${error.line}: ` : ''}${error.message}.`);
          throw error;
        }
      },
    },
    {
      name: 'read_widget',
      description: 'The code of a widget that stands in a text, by the address the text has for it. A comment at its end, inkstone:changes, is what a person moved, wrote or took away on the screen. With post, a board as it is this moment, people\'s changes and all.',
      needs: 'read',
      properties: { address: string('Its src, or with post a board\'s id.'), post: string('The post it stands in: its id, its slug, or its title.'), lang: string('With post: which language of it.') },
      run: async (input) => {
        const code = input.address === undefined ? null : await widgets.code(String(input.address));
        if (input.post !== undefined && (code === null || isBoard(code))) {
          const post = found(input);
          return readBoard(boards, bodyId(post, langOf(input, post)), String(input.address ?? ''), reader, () => void shown({ ...input, post: post.id }));
        }
        if (code === null) throw missing('There is no widget at that address.');
        had(String(input.address), code);
        return code;
      },
    },
    {
      name: 'edit_board',
      description: 'Changes a board that stands in a post, also while people are on it, and they see it at once. board is {"items":[…]} with only what is to be other than it is: an item with a known id changes in the fields named, null takes one back to how it is without, a new one needs kind and is placed for you without x and y, {"id":"…","gone":true} takes one away. With "id" beside items, which board, where a post has several. Read it first, with read_widget and post: words are written on top of what you read, and what others wrote since stays. "now" in the answer is how those stand; where both rewrote the same ones, or you would replace words you have not read, nothing is written and you are told what stands there. "covers" lists what the change made overlap.',
      needs: 'write',
      properties: {
        post: string('The post it stands in: its id, its slug, or its title.'),
        lang: string('Which language of it. The post\'s own when left out.'),
        board: BOARD,
        why: string('What for, in a few words of the owner\'s language.'),
      },
      required: ['post', 'board'],
      run: async (input) => {
        const post = owned(input);
        const body = bodyId(post, langOf(input, post));
        writing(post.id);
        const which = String((input.board as { id?: unknown } | null)?.id ?? '');
        // Taken now: what it asked for before may be answered while the board is read.
        const knew = reader.knows(body);
        // Only for its fields: without the reader, so that the agent is not taken to have seen these words.
        const gone = checkChange(input.board, await readBoard(boards, body, which));
        const { id, src, own, now, covers, notes = [] } = await changeBoard(boards, body, which, input.board, by, () => void owned({ ...input, post: post.id }), reader, knew);
        if (own) {
          unread.noteBody(post.id, body, own.before, own.update, by, why(input), true);
          renamed(body, own.was, src);
        }
        return { changed: own !== undefined, board: id, address: src, ...(now ? { now } : {}), ...(covers ? { covers } : {}), ...noted(await widgets.code(src), [...gone, ...notes]) };
      },
    },
  ];
}
