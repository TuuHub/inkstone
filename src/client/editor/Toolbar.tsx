import { posToDOMRect, type Editor } from '@tiptap/core';
import { NodeSelection } from '@tiptap/pm/state';
import { useEditorState } from '@tiptap/react';
import * as React from 'react';

import { Icon } from '../icons.tsx';
import { keys } from '../ui/ui.tsx';
import { useFloating } from './floating.ts';

const BLOCKS = [
  { id: 'paragraph', label: '正文', run: (editor: Editor) => editor.chain().focus().setParagraph().run() },
  { id: 'h2', label: '大标题', run: (editor: Editor) => editor.chain().focus().setHeading({ level: 2 }).run() },
  { id: 'h3', label: '小标题', run: (editor: Editor) => editor.chain().focus().setHeading({ level: 3 }).run() },
  { id: 'h4', label: '更小的标题', run: (editor: Editor) => editor.chain().focus().setHeading({ level: 4 }).run() },
  { id: 'quote', label: '引用', run: (editor: Editor) => editor.chain().focus().toggleBlockquote().run() },
  { id: 'bullet', label: '列表', run: (editor: Editor) => editor.chain().focus().toggleBulletList().run() },
  { id: 'ordered', label: '编号列表', run: (editor: Editor) => editor.chain().focus().toggleOrderedList().run() },
  { id: 'code', label: '代码', run: (editor: Editor) => editor.chain().focus().setCodeBlock().run() },
] as const;

/** Turns what someone types for an address into one, or says why it is not. */
export function readAddress(raw: string): { href: string } | { message: string } {
  const text = raw.trim();
  if (/^(?:https?:\/\/)\S+$/iu.test(text)) {
    try {
      return { href: new URL(text).href };
    } catch {
      return { message: '这个地址不对，检查一下' };
    }
  }
  if (/^(?:mailto:)?[^\s@/]+@[^\s@/]+\.[a-z]{2,}$/iu.test(text)) return { href: text.startsWith('mailto:') ? text : `mailto:${text}` };
  if (/^(?:\/(?!\/)|#)\S+$/u.test(text)) return { href: text };
  if (/^[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+(?:[/?#]\S*)?$/u.test(text)) return { href: `https://${text}` };
  return { message: '这不是一个链接' };
}

function LinkField({ editor, onDone }: { editor: Editor; onDone: () => void }) {
  const current = (editor.getAttributes('link').href as string | undefined) ?? '';
  const [value, setValue] = React.useState(current);
  const [trouble, setTrouble] = React.useState<string | null>(null);
  const input = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => {
    input.current?.focus({ preventScroll: true });
    input.current?.select();
  }, []);
  const remove = () => {
    editor.chain().focus().extendMarkRange('link').unsetLink().run();
    onDone();
  };
  return (
    <form
      className="ed-link"
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) onDone();
      }}
      onSubmit={(event) => {
        event.preventDefault();
        if (!value.trim()) {
          if (current) remove();
          else {
            editor.commands.focus();
            onDone();
          }
          return;
        }
        const read = readAddress(value);
        if ('message' in read) {
          setTrouble(read.message);
          return;
        }
        editor.chain().focus().extendMarkRange('link').setLink({ href: read.href }).run();
        onDone();
      }}
    >
      <div className="ed-link-row">
        <input
          ref={input}
          value={value}
          placeholder="粘贴链接"
          aria-label="链接地址"
          aria-invalid={trouble ? true : undefined}
          spellCheck={false}
          autoComplete="off"
          inputMode="url"
          onChange={(event) => {
            setTrouble(null);
            setValue(event.target.value);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              event.stopPropagation();
              editor.commands.focus();
              onDone();
            }
          }}
        />
        {current && <button type="button" onClick={remove}>去掉</button>}
      </div>
      {trouble && <p role="status">{trouble}</p>}
    </form>
  );
}

export interface ToolbarHandle {
  /** ⌘K: true when there is something here to link. */
  editLink: () => boolean;
}

export function Toolbar({ editor, handle }: { editor: Editor; handle: React.RefObject<ToolbarHandle | null> }) {
  const [held, setHeld] = React.useState(false);
  const [mode, setMode] = React.useState<'marks' | 'blocks' | 'link'>('marks');
  const [dismissed, setDismissed] = React.useState(false);

  const now = useEditorState({
    editor,
    selector: ({ editor: ed }) => {
      const { selection } = ed.state;
      const text = !selection.empty && !(selection instanceof NodeSelection)
        && !ed.isActive('codeBlock') && ed.state.doc.textBetween(selection.from, selection.to, ' ').trim() !== '';
      const block = ed.isActive('heading', { level: 2 }) ? 'h2' : ed.isActive('heading', { level: 3 }) ? 'h3'
        : ed.isActive('heading', { level: 4 }) ? 'h4' : ed.isActive('bulletList') ? 'bullet' : ed.isActive('orderedList') ? 'ordered'
          : ed.isActive('blockquote') ? 'quote' : 'paragraph';
      return {
        text,
        from: selection.from,
        to: selection.to,
        block,
        caption: ed.isActive('figure'),
        bold: ed.isActive('bold'),
        italic: ed.isActive('italic'),
        strike: ed.isActive('strike'),
        code: ed.isActive('code'),
        link: ed.isActive('link'),
        focused: ed.isFocused,
      };
    },
  });

  // While the button is down the selection is still being made; a bar that
  // follows the pointer around is in the way of the text being picked.
  React.useEffect(() => {
    const down = (event: PointerEvent) => {
      if (event.pointerType === 'mouse' && editor.view.dom.contains(event.target as globalThis.Node)) setHeld(true);
    };
    const up = () => setHeld(false);
    document.addEventListener('pointerdown', down);
    document.addEventListener('pointerup', up);
    document.addEventListener('pointercancel', up);
    return () => {
      document.removeEventListener('pointerdown', down);
      document.removeEventListener('pointerup', up);
      document.removeEventListener('pointercancel', up);
    };
  }, [editor]);

  React.useEffect(() => {
    setDismissed(false);
    setMode((previous) => (previous === 'link' ? previous : 'marks'));
  }, [now.from, now.to]);

  React.useImperativeHandle(handle, () => ({
    editLink: () => {
      if (!now.text && !now.link) return false;
      setDismissed(false);
      setMode('link');
      return true;
    },
  }), [now.text, now.link]);

  const open = mode === 'link' || (now.text && !held && !dismissed && now.focused);

  React.useEffect(() => {
    if (!open || mode === 'link') return;
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (mode === 'blocks') setMode('marks');
      else setDismissed(true);
    };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [open, mode]);

  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const bar = useFloating<HTMLDivElement>({
    open,
    context: editor.view.dom,
    // On a phone the system's own copy menu takes the space above.
    placement: coarse ? 'bottom' : 'top',
    gap: 8,
    watch: `${now.from}:${now.to}:${mode === 'link'}`,
    anchor: () => {
      const { from, to } = editor.state.selection;
      return posToDOMRect(editor.view, from, to);
    },
  });

  if (!open) return null;

  const mark = (id: 'bold' | 'italic' | 'strike' | 'code', label: string, shortcut: string, face: React.ReactNode) => (
    <button
      key={id}
      type="button"
      aria-label={label}
      aria-pressed={now[id]}
      title={`${label} ${keys(shortcut)}`}
      onClick={() => editor.chain().focus().toggleMark(id).run()}
    >
      {face}
    </button>
  );

  return (
    <div
      ref={bar}
      className="ed-bar ed-floating"
      role="toolbar"
      aria-label="文字格式"
      data-mode={mode}
      // The selection stays put while the bar is used; only the link field takes focus.
      onMouseDown={(event) => {
        if (!(event.target instanceof HTMLInputElement)) event.preventDefault();
      }}
    >
      {mode === 'link' ? (
        <LinkField editor={editor} onDone={() => setMode('marks')} />
      ) : (
        <>
          {!now.caption && (
            <button
              type="button"
              className="ed-bar-kind"
              aria-label="换成别的段落"
              aria-expanded={mode === 'blocks'}
              onClick={() => setMode(mode === 'blocks' ? 'marks' : 'blocks')}
            >
              {BLOCKS.find((block) => block.id === now.block)?.label}
              <Icon name="down" size={12} />
            </button>
          )}
          {mark('bold', '加粗', '⌘B', <b>B</b>)}
          {mark('italic', '强调', '⌘I', <i>I</i>)}
          {mark('strike', '删除线', '⌘⇧X', <s>S</s>)}
          {mark('code', '行内代码', '⌘E', <Icon name="code" />)}
          <button type="button" aria-label="链接" aria-pressed={now.link} title={`链接 ${keys('⌘K')}`} onClick={() => setMode('link')}>
            <Icon name="link" />
          </button>
          {mode === 'blocks' && (
            <div className="ed-bar-blocks">
              {BLOCKS.map((block) => (
                <button
                  key={block.id}
                  type="button"
                  aria-pressed={now.block === block.id}
                  onClick={() => {
                    block.run(editor);
                    setMode('marks');
                  }}
                >
                  {block.label}
                </button>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
