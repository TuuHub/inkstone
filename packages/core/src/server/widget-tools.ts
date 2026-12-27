// Widgets, for agents: made, read and made again. One is put into a text and
// taken out of it like anything else in there, with edit_post.

import { WidgetError } from '../../../widgets/src/notes.ts';
import { widgetGuide } from '../shared/text/widget-guide.ts';
import { widgetPage } from '../shared/text/widgets.ts';
import { said } from '../shared/words.ts';
import type { Config } from './config.ts';
import { Mistake, missing } from './mistake.ts';
import type { Texts } from './text.ts';
import { string, type Tool } from './tool.ts';
import type { Widgets } from './widgets.ts';

export function widgetTools(widgets: Widgets, texts: Texts, config: Config): Tool[] {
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
      description: 'Turns a React component (JSX), HTML or a board into a widget and gives the Markdown that puts it in a text, for edit_post. It is made for one place in one text; for something with a form that is used again and again, see save_block. To change one, make it again with from, and put the new address in its place.',
      needs: 'write',
      properties: { code: string('All of the code.'), title: string('What it is, in a few words, in the language of the text. Read out to whoever cannot see it, and the words of the link in feeds and mail.'), from: string('The address of the widget this one replaces. What a person changed on that one is carried over.') },
      required: ['code', 'title'],
      run: async ({ code, title, from }) => {
        const before = from ? await widgets.code(String(from)) : '';
        if (before === null) throw missing('There is no widget at the address in from.');
        try {
          const { src, notes } = await widgets.make(String(code), String(title).trim(), before);
          return { address: src, page: widgetPage(src), markdown: texts.blockMarkdown({ type: 'widget', attrs: { src, title: String(title).trim() } }), ...(notes.length ? { notes: notes.map(said) } : {}) };
        } catch (error) {
          if (error instanceof WidgetError) throw new Mistake(`${error.line ? `Line ${error.line}: ` : ''}${error.message}.`);
          throw error;
        }
      },
    },
    {
      name: 'read_widget',
      description: 'The code of a widget that stands in a text, by the address the text has for it. A comment at its end, inkstone:changes, is what a person moved, wrote or took away on the screen.',
      needs: 'read',
      properties: { address: string('Its src.') },
      required: ['address'],
      run: async ({ address }) => {
        const code = await widgets.code(String(address));
        if (code === null) throw missing('There is no widget at that address.');
        return code;
      },
    },
  ];
}
