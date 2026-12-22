import { posToDOMRect, type Editor } from '@tiptap/core';
import { NodeSelection } from '@tiptap/pm/state';
import { CellSelection } from '@tiptap/pm/tables';
import { useEditorState } from '@tiptap/react';
import * as React from 'react';

import { LINED } from '../../shared/text/cards.ts';
import { t } from '../../shared/words.ts';
import { Icon } from '../icons.tsx';
import { useTip } from '../ui/ui.tsx';
import { useFloating } from './floating.ts';

const BLOCKS = [
  { id: 'paragraph', label: t('Text'), run: (editor: Editor) => editor.chain().focus().setParagraph().run() },
  { id: 'h2', label: t('Heading 1'), run: (editor: Editor) => editor.chain().focus().setHeading({ level: 2 }).run() },
  { id: 'h3', label: t('Heading 2'), run: (editor: Editor) => editor.chain().focus().setHeading({ level: 3 }).run() },
  { id: 'h4', label: t('Heading 3'), run: (editor: Editor) => editor.chain().focus().setHeading({ level: 4 }).run() },
  { id: 'quote', label: t('Quote'), run: (editor: Editor) => editor.chain().focus().toggleBlockquote().run() },
  { id: 'bullet', label: t('Bulleted list'), run: (editor: Editor) => editor.chain().focus().toggleBulletList().run() },
  { id: 'ordered', label: t('Numbered list'), run: (editor: Editor) => editor.chain().focus().toggleOrderedList().run() },
  { id: 'task', label: t('To-do'), run: (editor: Editor) => editor.chain().focus().toggleTaskList().run() },
  { id: 'code', label: t('Code block'), run: (editor: Editor) => editor.chain().focus().setCodeBlock().run() },
] as const;

/** Turns what someone types for an address into one, or says why it is not. */
export function readAddress(raw: string): { href: string } | { message: string } {
  const text = raw.trim();
  if (/^(?:https?:\/\/)\S+$/iu.test(text)) {
    try {
      return { href: new URL(text).href };
    } catch {
      return { message: t('Bad address') };
    }
  }
  if (/^(?:mailto:)?[^\s@/]+@[^\s@/]+\.[a-z]{2,}$/iu.test(text)) return { href: text.startsWith('mailto:') ? text : `mailto:${text}` };
  if (/^(?:\/(?!\/)|#)\S+$/u.test(text)) return { href: text };
  if (/^[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)+(?:[/?#]\S*)?$/u.test(text)) return { href: `https://${text}` };
  return { message: t('Not a link') };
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
          placeholder={t('Paste a link')}
          aria-label={t('Link address')}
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
        {current && <button type="button" onClick={remove}>{t('Remove')}</button>}
      </div>
      {trouble && <p role="status">{trouble}</p>}
    </form>
  );
}

function BarButton({ label, shortcut, on, onClick, children }: { label: string; shortcut: string; on: boolean; onClick: () => void; children: React.ReactNode }) {
  const { props, tip } = useTip(label, shortcut);
  return <><button type="button" aria-label={label} aria-pressed={on} onClick={onClick} {...props}>{children}</button>{tip}</>;
}

export interface ToolbarHandle {
  /** ⌘K: true when there is something here to link. */
  editLink: () => boolean;
}

export function Toolbar({ editor, handle, onRemark }: { editor: Editor; handle: React.RefObject<ToolbarHandle | null>; onRemark?: () => void }) {
  const [held, setHeld] = React.useState(false);
  const [mode, setMode] = React.useState<'marks' | 'blocks' | 'link'>('marks');
  const [dismissed, setDismissed] = React.useState(false);

  const now = useEditorState({
    editor,
    selector: ({ editor: ed }) => {
      const { selection } = ed.state;
      const text = !selection.empty && !(selection instanceof NodeSelection) && !(selection instanceof CellSelection)
        && !ed.isActive('codeBlock') && ed.state.doc.textBetween(selection.from, selection.to, ' ').trim() !== '';
      const block = ed.isActive('heading', { level: 2 }) ? 'h2' : ed.isActive('heading', { level: 3 }) ? 'h3'
        : ed.isActive('heading', { level: 4 }) ? 'h4' : ed.isActive('bulletList') ? 'bullet' : ed.isActive('orderedList') ? 'ordered' : ed.isActive('taskList') ? 'task'
          : ed.isActive('blockquote') ? 'quote' : 'paragraph';
      return {
        text,
        from: selection.from,
        to: selection.to,
        block,
        caption: LINED.has(selection.$from.parent.type.name),
        plain: selection.$from.parent.type.spec.marks === '',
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

  const open = mode === 'link' || (now.text && !now.plain && !held && !dismissed && now.focused);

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
    <BarButton label={label} shortcut={shortcut} on={now[id]} onClick={() => editor.chain().focus().toggleMark(id).run()}>{face}</BarButton>
  );

  return (
    <div
      ref={bar}
      className="ed-bar ed-floating"
      role="toolbar"
      aria-label={t('Formatting')}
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
              aria-label={t('Text style')}
              aria-expanded={mode === 'blocks'}
              onClick={() => setMode(mode === 'blocks' ? 'marks' : 'blocks')}
            >
              {BLOCKS.find((block) => block.id === now.block)?.label}
              <Icon name="down" size={12} />
            </button>
          )}
          {mark('bold', t('Bold'), '⌘B', <b>B</b>)}
          {mark('italic', t('Italic'), '⌘I', <i>I</i>)}
          {mark('strike', t('Strikethrough'), '⌘⇧X', <s>S</s>)}
          {mark('code', t('Inline code'), '⌘E', <Icon name="code" />)}
          <BarButton label={t('Link')} shortcut="⌘K" on={now.link} onClick={() => setMode('link')}><Icon name="link" /></BarButton>
          {onRemark && <BarButton label={t('Comment@margin')} shortcut="⌘⌥M" on={false} onClick={onRemark}><Icon name="comment" /></BarButton>}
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
