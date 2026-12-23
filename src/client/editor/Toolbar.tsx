import { posToDOMRect, type Editor } from '@tiptap/core';
import { NodeSelection } from '@tiptap/pm/state';
import { CellSelection } from '@tiptap/pm/tables';
import { useEditorState } from '@tiptap/react';
import * as React from 'react';

import { LINED } from '#core/shared/text/cards.ts';
import { t } from '#core/shared/words.ts';
import { Icon } from '../icons.tsx';
import { Menu, Pop, useTip } from '../ui/ui.tsx';
import { useFloating } from './floating.ts';
import { find, type Targets } from './posts.ts';
import { BOXES, Glyph, kindAt, LISTS, TEXTS, turnInto } from './menu.ts';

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

function LinkField({ editor, targets, onDone }: { editor: Editor; targets: Targets; onDone: () => void }) {
  const current = (editor.getAttributes('link').href as string | undefined) ?? '';
  // A post here goes by its title.
  const [first] = React.useState(() => targets.at(current)?.title ?? current);
  const [value, setValue] = React.useState(first);
  const [active, setActive] = React.useState(0);
  const listId = React.useId();
  const found = React.useMemo(() => (value === first ? [] : find(targets, value)), [targets, value, first]);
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
  const lead = (href: string) => {
    editor.chain().focus().extendMarkRange('link').setLink({ href }).run();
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
        if (current && value === first) {
          editor.commands.focus();
          onDone();
          return;
        }
        const read = readAddress(value);
        // `/rain` can be an address and `Rain 2.0` a title: a title that is there goes first.
        if (found.length && ('message' in read || !/[/:@]/u.test(value))) {
          lead(found[Math.min(active, found.length - 1)]!.address);
          return;
        }
        if ('message' in read) {
          setTrouble(read.message);
          return;
        }
        lead(read.href);
      }}
    >
      <div className="ed-link-row">
        <input
          ref={input}
          value={value}
          placeholder={targets.all().length ? t('Link or title') : t('Paste a link')}
          role="combobox" aria-expanded={found.length > 0} aria-controls={listId} aria-autocomplete="list"
          aria-activedescendant={found.length ? `${listId}-${active}` : undefined}
          aria-label={t('Link address')}
          aria-invalid={trouble ? true : undefined}
          spellCheck={false}
          autoComplete="off" data-1p-ignore=""
          inputMode="url"
          onChange={(event) => {
            setTrouble(null);
            setValue(event.target.value);
            setActive(0);
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (found.length && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
              event.preventDefault();
              setActive((index) => (index + (event.key === 'ArrowDown' ? 1 : found.length - 1)) % found.length);
            }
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
      {found.length > 0 && (
        <ul id={listId} role="listbox" aria-label={t('Posts')}>
          {found.map(({ id, title, hint, address }, index) => (
            <li key={id} id={`${listId}-${index}`} className="row" role="option" aria-selected={index === active} onPointerMove={() => setActive(index)} onClick={() => lead(address)}>
              <Icon name="posts" />
              <span className="row-label">{title}</span>
              {hint && <span className="row-hint">{hint}</span>}
            </li>
          ))}
        </ul>
      )}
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

export function Toolbar({ editor, handle, targets, onRemark }: { editor: Editor; targets: Targets; handle: React.RefObject<ToolbarHandle | null>; onRemark?: () => void }) {
  const [held, setHeld] = React.useState(false);
  const [mode, setMode] = React.useState<'marks' | 'link'>('marks');
  /** Which of the two menus is open. The text has no focus then, and keeps its selection. */
  const [menu, setMenu] = React.useState<'text' | 'list' | null>(null);
  const [dismissed, setDismissed] = React.useState(false);

  const now = useEditorState({
    editor,
    selector: ({ editor: ed }) => {
      const { selection } = ed.state;
      const text = !selection.empty && !(selection instanceof NodeSelection) && !(selection instanceof CellSelection)
        && !ed.isActive('codeBlock') && ed.state.doc.textBetween(selection.from, selection.to, ' ').trim() !== '';
      return {
        text,
        from: selection.from,
        to: selection.to,
        kind: kindAt(ed),
        caption: LINED.has(selection.$from.parent.type.name),
        plain: selection.$from.parent.type.spec.marks === '',
        bold: ed.isActive('bold'),
        italic: ed.isActive('italic'),
        underline: ed.isActive('underline'),
        highlight: ed.isActive('highlight'),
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

  const open = mode === 'link' || (now.text && !now.plain && !held && !dismissed && (now.focused || menu !== null));

  React.useEffect(() => {
    if (!open || mode === 'link') return;
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // A menu closes on its own; the bar goes with the next one.
      if (menu === null) setDismissed(true);
    };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [open, mode, menu]);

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

  const mark = (id: 'bold' | 'italic' | 'underline' | 'highlight' | 'strike' | 'code', label: string, shortcut: string, face: React.ReactNode) => (
    <BarButton label={label} shortcut={shortcut} on={now[id]} onClick={() => editor.chain().focus().toggleMark(id).run()}>{face}</BarButton>
  );

  const turns = (name: 'text' | 'list', label: string, face: React.ReactNode, of: (typeof TEXTS)[]) => (
    <Pop
      label={label}
      className="ed-bar-menu"
      open={menu === name}
      onOpen={(next) => { setMenu(next ? name : null); if (!next) editor.view.focus(); }}
      button={(props) => <button type="button" className="ed-bar-kind" aria-label={label} aria-pressed={of.flat().some(({ id }) => id === now.kind && id !== 'paragraph')} {...props}>{face}<Icon name="down" size={10} /></button>}
    >
      {(close) => (
        <Menu
          onDone={close}
          items={of.flatMap((part, at) => part.map((turn, row) => ({
            id: turn.id, label: turn.label, icon: turn.icon, hint: turn.hint, checked: turn.id === now.kind, apart: at > 0 && row === 0, run: () => turnInto(editor, turn, now.kind),
          })))}
        />
      )}
    </Pop>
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
        <LinkField editor={editor} targets={targets} onDone={() => setMode('marks')} />
      ) : (
        <>
          {!now.caption && (
            <>
              {turns('text', t('Text style'), <Glyph>Aa</Glyph>, [TEXTS, BOXES])}
              {turns('list', t('List'), <Icon name={now.kind === 'ordered' ? 'ordered' : now.kind === 'task' ? 'task' : 'bullet'} />, [LISTS])}
              <i className="ed-bar-line" />
            </>
          )}
          {mark('bold', t('Bold'), '⌘B', <b>B</b>)}
          {mark('italic', t('Italic'), '⌘I', <i>I</i>)}
          {mark('underline', t('Underline'), '⌘U', <u>U</u>)}
          {mark('highlight', t('Highlight'), '⌘⇧H', <Icon name="highlighter" />)}
          {mark('strike', t('Strikethrough'), '⌘⇧X', <s>S</s>)}
          {mark('code', t('Inline code'), '⌘E', <Icon name="code" />)}
          <i className="ed-bar-line" />
          <BarButton label={t('Link')} shortcut="⌘K" on={now.link} onClick={() => setMode('link')}><Icon name="link" /></BarButton>
          {onRemark && <BarButton label={t('Comment@margin')} shortcut="⌘⌥M" on={false} onClick={onRemark}><Icon name="comment" /></BarButton>}
        </>
      )}
    </div>
  );
}
