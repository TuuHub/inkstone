import { Extension, type Editor } from '@tiptap/core';
import { Plugin, PluginKey, NodeSelection, TextSelection, type EditorState } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import { useQuery } from '@tanstack/react-query';
import * as React from 'react';

import type { Blocks } from '#core/shared/blocks/draw.ts';
import { LINED } from '#text/cards.ts';
import { t } from '#core/shared/words.ts';
import { Icon, type IconName } from '#ui/icons.tsx';
import { asLast } from '../prefs.ts';
import { KEYS } from '../shortcuts.ts';
import { matchItems } from './matches.ts';
import { setAlign, SIDES } from './align.ts';
import { newBoard } from '../Hand.tsx';
import { insertBlock, insertPaywall } from './blocks.ts';
import { addReferences } from './cite.ts';
import { asking, PIECES } from './Pieces.ts';
import { useMore } from '../ui/ui.tsx';
import { TO_WRITE_OVER, useFloating } from './floating.ts';
import { beginNote } from './Lint.ts';

// The insert menu. Own plugin rather than a stock suggestion because of what a
// Chinese keyboard does: `/` arrives as 、, the query arrives as half-typed
// pinyin, and Enter belongs to the input method until it lets go.

export interface SlashItem {
  id: string;
  label: string;
  hint?: string;
  /** Latin and pinyin spellings, lower case. */
  words: string[];
  icon: React.ReactElement;
  run: (editor: Editor) => void;
  /** Turns the line the caret is on into something, rather than adding a block. */
  turns?: boolean;
  /** One of the site's: what it is called there goes before what it is close to here. */
  own?: boolean;
  /** One of so many that it is only there for whoever asks for it. */
  rest?: boolean;
  /** Not needed in most texts: behind More, until it is used or asked for by name. */
  far?: boolean;
  /** Somebody left it out. */
  out?: boolean;
  /** The first after those used last. */
  apart?: boolean;
}

export const icon = (name: IconName) => <Icon name={name} />;
export const glyph = (text: string) => <span className="glyph" aria-hidden="true">{text}</span>;

/** A `[^n]` here and its note at the end, with the caret in the note. */
function addFootnote(editor: Editor): void {
  const used = new Set([...editor.state.doc.textContent.matchAll(/\[\^([^\]]+)\]/gu)].map((match) => match[1]));
  let label = 1;
  while (used.has(String(label))) label += 1;
  // The blank before the slash was for the menu: the number stands right behind the word.
  const { from, $from } = editor.state.selection;
  const blank = /\S\s$/u.test($from.parent.textBetween(0, $from.parentOffset, undefined, '\ufffc')) ? 1 : 0;
  editor.chain().insertContentAt({ from: from - blank, to: from }, `[^${label}]`).command(({ tr, state }) => {
    tr.insert(tr.doc.content.size, state.schema.nodes.paragraph!.create(null, state.schema.text(`[^${label}]: `)));
    return true;
  }).focus('end').run();
  beginNote(editor, String(label));
}

/** Every kind of block that has a name: the library's, the ones built in and the site's own. */
function ownItems({ all, grammar, code }: Blocks): SlashItem[] {
  const mark = (name: string) => (all.get(name)?.icon ? <span className="emoji" aria-hidden="true">{all.get(name)!.icon}</span> : icon('block'));
  const languages = Object.entries(code).flatMap(([language, { label, words = [], start = '' }]): SlashItem[] => (label ? [{
    id: `code-${language}`, own: true, far: true, label, words: [language, ...words], icon: mark(language),
    run: (editor) => editor.chain().command(insertBlock(editor.schema.nodes.codeBlock!.create({ language }, start ? editor.schema.text(start) : null))).command(({ tr }) => {
      // On from what it starts with.
      tr.setSelection(TextSelection.create(tr.doc, tr.selection.$from.end()));
      return true;
    }).run(),
  }] : []));
  const marks = Object.entries(grammar).flatMap(([name, { label, words = [], kind, attributes = {} }]): SlashItem[] => {
    if (!label) return [];
    const needs = Object.entries(attributes).filter(([, rule]) => rule.required).map(([attribute]) => ` ${attribute}=`);
    const block = all.get(name);
    // With fields it asks for them in a form, and nothing has to be typed out.
    const asks = block?.form === 'mark' && block.fields.length > 0;
    const opening = `[!${name}${asks ? '' : needs[0] ?? ''}`;
    return [{
      id: `mark-${name}`, own: true, far: true, label, words: [name, ...words], icon: mark(name),
      run: (editor) => {
        const { paragraph, blockquote } = editor.schema.nodes;
        // A quote says nothing of what goes into it, so it begins as its example, and the first letter typed takes the place of that.
        const shown = kind === 'inline' && !needs.length ? block?.example?.match(/^(\[![^\]\n]*\] ?)([^]+)/u) : null;
        if (shown) {
          const { hardBreak } = editor.schema.nodes;
          const lines = shown[2]!.trim().split('\n').flatMap((said, index) => [...(index ? [hardBreak!.create()] : []), ...(said ? [editor.schema.text(said)] : [])]);
          editor.chain().command(insertBlock(blockquote!.create(null, paragraph!.create(null, [editor.schema.text(shown[1]!), ...lines])))).command(({ tr }) => {
            const { $from } = tr.selection;
            tr.setSelection(TextSelection.create(tr.doc, $from.start() + shown[1]!.length, $from.end())).setMeta(TO_WRITE_OVER, true);
            return true;
          }).run();
          return;
        }
        const line = paragraph!.create(null, editor.schema.text(`${opening}${asks ? '' : needs.slice(1).join('')}]`));
        const node = kind === 'inline' ? blockquote!.create(null, line) : line;
        editor.chain().command(insertBlock(node)).command(({ tr }) => {
          if (asks) { tr.setMeta(PIECES, asking(tr.selection.$from.before())); return true; }
          const { $from } = tr.selection;
          // There is nothing to say about it: on to the next line.
          if (kind === 'block' && !needs.length) { tr.setSelection(TextSelection.near(tr.doc.resolve($from.after()), 1)); return true; }
          // The caret goes where the first answer goes, or after the mark.
          tr.setSelection(TextSelection.create(tr.doc, $from.start() + opening.length + (needs.length ? 0 : 1)));
          return true;
        }).run();
      },
    }];
  });
  return [...languages, ...marks];
}

/** Puts a block here and leaves the caret in it. */
const block = (name: string, attrs: object = {}) => (editor: Editor) => { editor.commands.command(insertBlock(editor.schema.nodes[name]!.createAndFill(attrs)!)); };
const table = (editor: Editor) => {
  const row = (type: string) => ({ type: 'tableRow', content: [1, 2, 3].map(() => ({ type, content: [{ type: 'paragraph' }] })) });
  editor.commands.command(insertBlock(editor.schema.nodeFromJSON({ type: 'table', content: [row('tableHeader'), row('tableCell'), row('tableCell')] })));
};

export function slashItems(actions: { pickImage: () => void; pickGallery: () => void; credit: () => void; help: () => void }, blocks: Blocks): SlashItem[] {
  return [
    { id: 'image', label: t('Picture'), words: ['image', 'picture', 'photo', 'tupian', 'tp', 'zhaopian', '照片'], icon: icon('image'), run: () => actions.pickImage() },
    { id: 'gallery', label: t('Gallery'), words: ['gallery', 'album', 'tuji', 'tj', 'zutu', '组图'], icon: icon('gallery'), run: () => actions.pickGallery() },
    { id: 'video', label: t('Video'), words: ['video', 'movie', 'film', 'mp4', 'shipin', 'sp'], icon: icon('video'), run: block('video') },
    { id: 'board', label: t('Board'), words: ['board', 'whiteboard', 'canvas', 'draw', 'diagram', 'huaban', 'hb', 'baiban', 'bb', '画板', '白板'], icon: icon('board'), run: (editor) => void newBoard(editor) },
    { id: 'music', far: true, label: t('Music'), words: ['music', 'song', 'apple', 'yinyue', 'yy', 'ge', 'gequ', '歌'], icon: icon('music'), run: (editor) => editor.commands.insertMusic() },
    { id: 'audio', far: true, label: t('Audio'), words: ['audio', 'sound', 'mp3', 'podcast', 'yinpin', 'yp', 'luyin', '录音', '播客'], icon: icon('audio'), run: block('audio') },
    { id: 'file', far: true, label: t('File@paper'), words: ['file', 'attachment', 'pdf', 'download', 'document', 'word', 'excel', 'wenjian', 'wj', 'fujian', 'fj', 'xiazai', '附件', '下载', '文档'], icon: icon('file'), run: block('file') },
    { id: 'bookmark', far: true, label: t('Link card'), words: ['bookmark', 'link', 'card', 'lianjie', 'lj', 'ljkp', 'kapian', '网址'], icon: icon('bookmark'), run: block('bookmark') },
    { id: 'embed', far: true, label: t('Embed'), words: ['embed', 'iframe', 'youtube', 'bilibili', 'vimeo', 'spotify', 'qianru', 'qr', '嵌入'], icon: icon('frame'), run: block('embed') },
    { id: 'widget', far: true, label: t('Widget'), words: ['widget', 'artifact', 'jsx', 'react', 'interactive', 'claude', 'xiaozujian', 'xzj', 'zujian', 'zj', 'jiaohu', '组件', '交互'], icon: icon('widget'), run: block('widget') },
    { id: 'h2', turns: true, label: t('Heading 1'), hint: '##', words: ['h2', 'heading', 'title', 'dabiaoti', 'biaoti', 'dbt', 'bt', '标题'], icon: glyph('H1'), run: (editor) => editor.commands.setNode('heading', { level: 2 }) },
    { id: 'h3', turns: true, label: t('Heading 2'), hint: '###', words: ['h3', 'heading', 'subtitle', 'xiaobiaoti', 'biaoti', 'xbt', 'bt', '标题'], icon: glyph('H2'), run: (editor) => editor.commands.setNode('heading', { level: 3 }) },
    { id: 'h4', far: true, turns: true, label: t('Heading 3'), hint: '####', words: ['h4', 'heading', 'xiaobiaoti', 'biaoti', 'bt', '标题'], icon: glyph('H3'), run: (editor) => editor.commands.setNode('heading', { level: 4 }) },
    { id: 'quote', turns: true, label: t('Quote'), hint: '>', words: ['quote', 'blockquote', 'poem', 'yinyong', 'yy', 'shi', '诗'], icon: icon('quote'), run: (editor) => editor.commands.setBlockquote() },
    { id: 'bullet', turns: true, label: t('Bulleted list'), hint: '-', words: ['list', 'bullet', 'ul', 'liebiao', 'lb', 'wuxu'], icon: icon('bullet'), run: (editor) => editor.commands.toggleBulletList() },
    { id: 'ordered', turns: true, label: t('Numbered list'), hint: '1.', words: ['ordered', 'number', 'ol', 'list', 'bianhao', 'bhlb', 'youxu', '有序'], icon: icon('ordered'), run: (editor) => editor.commands.toggleOrderedList() },
    { id: 'task', turns: true, label: t('To-do'), hint: '[ ]', words: ['task', 'todo', 'check', 'checklist', 'list', 'daiban', 'db', 'renwu', '任务', '清单'], icon: icon('task'), run: (editor) => editor.commands.toggleTaskList() },
    ...SIDES.map(({ id, label, icon: name, words, align }): SlashItem => ({ id, turns: true, rest: true, label, words, icon: icon(name), run: (editor) => { setAlign(editor, align); } })),
    { id: 'callout', label: t('Callout'), words: ['callout', 'note', 'tip', 'info', 'tishi', 'tsk', 'ts', '提示'], icon: icon('bulb'), run: block('callout') },
    { id: 'toggle', label: t('Toggle'), words: ['toggle', 'details', 'collapse', 'accordion', 'zhedie', 'zd'], icon: icon('toggle'), run: block('toggle') },
    { id: 'table', label: t('Table'), words: ['table', 'grid', 'biaoge', 'bg'], icon: icon('table'), run: table },
    { id: 'button', far: true, label: t('Button'), words: ['button', 'cta', 'anniu', 'an'], icon: icon('press'), run: block('button') },
    { id: 'code', turns: true, label: t('Code block'), hint: '```', words: ['code', 'pre', 'daima', 'dm'], icon: icon('code'), run: (editor) => editor.commands.setCodeBlock(asLast()) },
    { id: 'note', far: true, label: t('Footnote'), hint: '[^1]', words: ['footnote', 'note', 'jiaozhu', 'jz', 'zhushi', '注释'], icon: glyph('1'), run: addFootnote },
    { id: 'math', far: true, label: t('Formula'), hint: '$$', words: ['formula', 'equation', 'math', 'latex', 'tex', 'gongshi', 'gs', 'shuxue', '数学', '方程'], icon: icon('sum'), run: block('equation') },
    { id: 'inline-math', far: true, label: t('Inline formula'), hint: '$x$', words: ['formula', 'math', 'latex', 'tex', 'inline', 'gongshi', 'hngs', 'hangneigongshi', '数学'], icon: icon('sum'), run: (editor) => editor.commands.command(({ tr, dispatch }) => {
      const at = tr.selection.from;
      if (dispatch) tr.replaceSelectionWith(editor.schema.nodes.math!.create(), false).setSelection(NodeSelection.create(tr.doc, at));
      return true;
    }) },
    { id: 'references', far: true, label: t('References@works'), hint: 'BibTeX', words: ['references', 'bibliography', 'bibtex', 'citation', 'cite', 'cankaowenxian', 'ckwx', 'wenxian', 'wx', 'yinyong', '文献', '引用'], icon: icon('works'), run: addReferences },
    { id: 'rule', turns: true, label: t('Divider'), hint: '---', words: ['rule', 'divider', 'hr', 'line', 'fengexian', 'fgx'], icon: icon('rule'), run: (editor) => editor.commands.setHorizontalRule() },
    { id: 'paywall', far: true, label: t('Paywall'), words: ['paywall', 'paid', 'premium', 'members', 'subscribe', 'divider', 'fufei', 'ff', 'fengexian', 'huiyuan', 'hy', 'zhuce', '付费', '收费', '会员', '注册'], icon: icon('lock'), run: (editor) => { editor.commands.command(insertPaywall); } },
    { id: 'credit', far: true, label: t('AI credits'), words: ['ai', 'credit', 'authors', 'model', 'shengming', 'sm', 'moxing', '模型', '声明'], icon: glyph('AI'), run: () => actions.credit() },
    { id: 'html', far: true, label: 'HTML', words: ['html', 'code', 'script', 'svg', 'daima'], icon: icon('code'), run: block('htmlBlock') },
    ...ownItems(blocks),
    { id: 'help', label: t('Writing help'), hint: KEYS.help, words: ['help', 'syntax', 'ask', 'bangzhu', 'yufa', 'wen', '怎么写', '语法', '问'], icon: icon('help'), run: () => actions.help() },
  ];
}

export interface SlashState {
  open: boolean;
  from: number;
  to: number;
  query: string;
}

const CLOSED: SlashState = { open: false, from: 0, to: 0, query: '' };
const SLASH = new PluginKey<SlashState>('slash');

/** What sits before the caret, when it is a `/…` that may open or keep the menu. */
function readTrigger(state: EditorState): Omit<SlashState, 'open'> | null {
  const { $from, empty } = state.selection;
  if (!empty || !$from.parent.isTextblock || $from.parent.type.spec.code || LINED.has($from.parent.type.name)) return null;
  if ($from.marks().some((mark) => mark.type.name === 'code')) return null;
  const text = $from.parent.textBetween(0, $from.parentOffset, undefined, '\ufffc');
  // 、 is a comma in the middle of a sentence; only on an empty line is it a slash.
  const match = text.match(/(?:^|[\s\u3000-\u30FF\u4E00-\u9FFF\uFF00-\uFFEF\ufffc])([/／]((?!\s)[^/／\n]{0,24}))$/u)
    ?? text.match(/^(、((?!\s)[^、，。\n]{0,24}))$/u);
  if (!match) return null;
  const to = $from.pos;
  return { from: to - match[1]!.length, to, query: match[2]! };
}

/** Those used last come first, in the order they always have: they would change places with every use otherwise. */
export function usedFirst(items: SlashItem[], recent: readonly string[]): SlashItem[] {
  const near = items.filter(({ id, out }) => recent.includes(id) && !out).map((item) => ({ ...item, rest: false, far: false }));
  if (!near.length) return items;
  const others = items.filter((item) => !near.some(({ id }) => id === item.id));
  const first = others.find(({ rest }) => !rest);
  return [...near, ...others.map((item) => (item === first ? { ...item, apart: true } : item))];
}

const MORE = 'more';
/** What most texts need, and a row that opens the others where it stood. The help stays last. */
export function nearFirst(items: SlashItem[], whole: boolean): SlashItem[] {
  const far = items.filter((item) => item.far);
  // A row for one or two would take the place of them.
  if (far.length < 3) return items;
  const last = items.filter(({ id }) => id === 'help');
  const near = items.filter((item) => !item.far && item.id !== 'help');
  return [...near, ...(whole ? far : [{ id: MORE, label: t('More'), words: [], icon: icon('more'), run: () => undefined }]), ...last];
}

// --- Leaving some out ----------------------------------------------------------------

/** Without those somebody has no use for, except for whoever asks for them by name. The help always stays. */
export const without = (items: SlashItem[], out: readonly string[]): SlashItem[] => (out.length ? items.map((item) => (out.includes(item.id) && item.id !== 'help' ? { ...item, rest: true, out: true } : item)) : items);
type KeyHandler = (event: KeyboardEvent) => boolean;

export interface SlashOptions {
  /** Offered every key while the menu is up; true when the menu used it. */
  onKey: KeyHandler;
}

/** A menu that opens on a letter and is narrowed by what is typed after it. */
export const menuPlugin = (key: PluginKey<SlashState>, read: (state: EditorState) => Omit<SlashState, 'open'> | null, onKey: KeyHandler) => new Plugin<SlashState>({
  key,
  state: {
    init: () => CLOSED,
    apply(tr, previous, _old, state) {
      if (tr.getMeta(key) === 'close') return CLOSED;
      if (!tr.docChanged && !tr.selectionSet) return previous;
      const trigger = read(state);
      if (!trigger) return CLOSED;
      if (previous.open) return trigger.from === tr.mapping.map(previous.from, -1) ? { open: true, ...trigger } : CLOSED;
      // Opens on the keystroke, not when the caret walks past an old slash
      // or when a paste happens to end in one.
      const typed = tr.docChanged && trigger.query === '' && !tr.getMeta('paste') && !tr.getMeta('y-sync$')
        && tr.steps.length === 1;
      return typed ? { open: true, ...trigger } : CLOSED;
    },
  },
  props: {
    handleKeyDown(view, event) {
      if (!key.getState(view.state)?.open) return false;
      // The input method is still using this key.
      if (view.composing || event.isComposing || event.keyCode === 229) return false;
      return onKey(event);
    },
    handleDOMEvents: {
      blur(view) {
        if (key.getState(view.state)?.open) closeMenu(view, key);
        return false;
      },
    },
  },
});

export const Slash = Extension.create<SlashOptions>({
  name: 'slash',
  // Above the list and paragraph keymaps: while the menu is up, Enter is its own.
  priority: 1000,

  addOptions() {
    return { onKey: () => false };
  },

  addProseMirrorPlugins() { return [menuPlugin(SLASH, readTrigger, this.options.onKey)]; },
});

const closeMenu = (view: EditorView, of: PluginKey<SlashState>) => view.dispatch(view.state.tr.setMeta(of, 'close').setMeta('addToHistory', false));

/** Something that has to be looked up out in the world before it can be put in. */
export interface Asked { meant: (query: string) => boolean; find: (query: string, signal: AbortSignal) => Promise<SlashItem | null> }

/** More than anybody looks through. */
const MOST = 60;

export function SlashMenu({ editor, items: given, onKey, of: key = SLASH, ask }: { editor: Editor; /** Or what makes them, once they are asked for. */ items: SlashItem[] | ((editor: Editor) => SlashItem[]); onKey: React.RefObject<KeyHandler | null>; of?: PluginKey<SlashState>; ask?: Asked }) {
  const [state, setState] = React.useState<SlashState>(CLOSED);
  const [active, setActive] = React.useState(0);
  /** All of them, and not only what most texts need. */
  const [whole, setWhole] = React.useState(false);
  const listId = React.useId();

  React.useEffect(() => {
    const read = () => {
      const next = key.getState(editor.state) ?? CLOSED;
      setState((previous) => {
        if (previous.open === next.open && previous.query === next.query && previous.from === next.from) return previous;
        if (previous.query !== next.query || !previous.open) setActive(0);
        if (!next.open || !previous.open) setWhole(false);
        return next;
      });
    };
    editor.on('transaction', read);
    return () => { editor.off('transaction', read); };
  }, [editor, key]);

  const items = React.useMemo(() => (typeof given !== 'function' ? given : state.open ? given(editor) : []), [given, editor, state.open]);
  const listed = React.useMemo(() => {
    if (!state.open) return [];
    const all = matchItems(items, state.query);
    return (state.query ? all : nearFirst(all, whole)).slice(0, MOST);
  }, [items, state, whole]);
  const asks = state.open && Boolean(ask?.meant(state.query));
  const asked = useQuery({
    queryKey: ['asked', state.query], enabled: asks, retry: false, staleTime: Infinity,
    queryFn: async ({ signal }) => {
      // Typed by hand, it is not whole at every letter.
      await new Promise((then) => { setTimeout(then, 300); });
      signal.throwIfAborted();
      return await ask!.find(state.query, signal);
    },
  });
  const found = React.useMemo(() => (asks ? asked.data ? [asked.data] : [] : listed), [asks, asked.data, listed]);
  const open = state.open && (asks || found.length > 0);

  const choose = (item: SlashItem) => {
    // The first of the others is where that row was.
    if (item.id === MORE) { setWhole(true); return; }
    const range = key.getState(editor.state) ?? state;
    // The text already has the focus. Asking for it again would land a frame
    // later and take it back from a block that opened to ask something.
    editor.commands.deleteRange({ from: range.from, to: range.to });
    item.run(editor);
  };

  React.useEffect(() => {
    onKey.current = (event) => {
      if (event.key === 'Escape') {
        closeMenu(editor.view, key);
        return true;
      }
      if (!open) return false;
      // Not there yet, or nothing: a line of its own is not what was meant.
      if (!found.length) return event.key === 'Enter' || event.key === 'Tab';
      if (event.key === 'ArrowDown' || (event.ctrlKey && event.key === 'n')) setActive((index) => (index + 1) % found.length);
      else if (event.key === 'ArrowUp' || (event.ctrlKey && event.key === 'p')) setActive((index) => (index - 1 + found.length) % found.length);
      else if (event.key === 'Enter' || event.key === 'Tab') choose(found[Math.min(active, found.length - 1)]!);
      else return false;
      return true;
    };
    return () => { onKey.current = null; };
  });

  // Screen readers follow the highlighted row while focus stays in the text.
  React.useEffect(() => {
    const { dom } = editor.view;
    if (open) {
      dom.setAttribute('aria-controls', listId);
      dom.setAttribute('aria-activedescendant', `${listId}-${active}`);
    } else {
      dom.removeAttribute('aria-controls');
      dom.removeAttribute('aria-activedescendant');
    }
  }, [editor, open, active, listId]);

  const panel = useFloating<HTMLUListElement>({
    open,
    context: editor.view.dom,
    gap: 8,
    watch: `${state.from}:${found.length}:${found[0]?.id}`,
    anchor: () => {
      const size = editor.state.doc.content.size;
      const at = editor.view.coordsAtPos(Math.min(state.from, size));
      return new DOMRect(at.left, at.top, 0, at.bottom - at.top);
    },
  });

  useMore(panel, open);

  React.useEffect(() => {
    panel.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [active, panel]);

  if (!open) return null;
  return (
    <ul ref={panel} id={listId} className="menu ed-floating" role="listbox" aria-label={t('Insert')}>
      {asks && !found.length && <li className="row" role="option" aria-selected={false} aria-disabled="true"><span className="row-label row-wait">{asked.isFetching ? t('Searching') : t('No results')}</span></li>}
      {found.map((item, index) => (
        <li
          key={item.id}
          id={`${listId}-${index}`}
          role="option"
          aria-selected={index === active}
          className="row"
          data-apart={(item.apart && !state.query) || undefined}
          // pointermove, not enter: a menu that opens under a resting mouse
          // must not take its highlight from it.
          onPointerMove={() => setActive(index)}
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => choose(item)}
        >
          {item.icon}
          <span className="row-label">{item.label}</span>
          {item.hint && <span className="row-hint">{item.hint}</span>}
        </li>
      ))}
    </ul>
  );
}
