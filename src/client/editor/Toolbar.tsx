import { posToDOMRect, type Editor } from '@tiptap/core';
import { NodeSelection, type Transaction } from '@tiptap/pm/state';
import { CellSelection } from '@tiptap/pm/tables';
import { useEditorState } from '@tiptap/react';
import * as React from 'react';

import { LINED } from '#text/cards.ts';
import { t } from '#core/shared/words.ts';
import { Icon } from '#ui/icons.tsx';
import { pressed } from '#ui/keys.ts';
import { KEYS } from '../shortcuts.ts';
import { Menu, Pop, tip, type MenuItem } from '../ui/ui.tsx';
import { alignAt, setAlign, SIDES } from './align.ts';
import { addAlternative, isHidden, toggleHidden } from './asides.ts';
import { TO_WRITE_OVER, useFloating } from './floating.ts';
import { isFromOthers } from './place.ts';
import { find, type Targets } from './posts.ts';
import { BOXES, Glyph, kindAt, LISTS, TEXTS, turnInto } from './menu.ts';

/** Turns what someone types for an address into one, or says why it is not. */
export function readAddress(raw: string): { href: string } | { message: string } {
  const text = raw.trim();
  if (/^(?:https?:\/\/)\S+$/iu.test(text)) {
    try {
      return { href: new URL(text).href };
    } catch {
      return { message: t('Invalid address') };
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

/** What the chosen part is to be kept as. A name that is there already is written over. */
export interface Keep { name: () => string; isTaken: (name: string) => boolean; keep: (name: string) => void }
function NameField({ editor, keep, onDone }: { editor: Editor; keep: Keep; onDone: () => void }) {
  const [name, setName] = React.useState(keep.name);
  const input = React.useRef<HTMLInputElement>(null);
  React.useEffect(() => {
    input.current?.focus({ preventScroll: true });
    input.current?.select();
  }, []);
  const back = () => { editor.commands.focus(); onDone(); };
  return (
    <form
      className="ed-link"
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) onDone(); }}
      onSubmit={(event) => {
        event.preventDefault();
        if (name.trim()) keep.keep(name.trim());
        back();
      }}
    >
      <div className="ed-link-row">
        <input
          ref={input}
          value={name}
          maxLength={200}
          placeholder={t('Name of the snippet')}
          aria-label={t('Name of the snippet')}
          autoComplete="off" data-1p-ignore=""
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || event.key !== 'Escape') return;
            event.preventDefault();
            event.stopPropagation();
            back();
          }}
        />
        <button type="submit" disabled={!name.trim()}>{keep.isTaken(name) ? t('Replace@snippet') : t('Save')}</button>
      </div>
    </form>
  );
}

function BarButton({ label, shortcut, on, onClick, children }: { label: string; shortcut?: string; on: boolean; onClick: () => void; children: React.ReactNode }) {
  return <button type="button" aria-label={label} aria-pressed={on} onClick={onClick} {...tip(label, shortcut)}>{children}</button>;
}

export interface ToolbarHandle {
  /** ⌘K: true when there is something here to link. */
  editLink: () => boolean;
  /** Asks for a name to keep what is chosen under. */
  keepSnippet: () => void;
}

/** Whether words are chosen that can be marked. */
function hasWords(editor: Editor): boolean {
  const { selection, doc } = editor.state;
  return !selection.empty && !(selection instanceof NodeSelection) && !(selection instanceof CellSelection)
    && !editor.isActive('codeBlock') && doc.textBetween(selection.from, selection.to, ' ').trim() !== '';
}

/** `quiet`: it only comes for what is asked for: a link, or the name of a snippet. */
export function Toolbar({ editor, handle, targets, quiet, onRemark, keep }: { editor: Editor; quiet?: boolean; /** Left out where nothing can be kept. */ keep?: Keep; targets: Targets; handle: React.RefObject<ToolbarHandle | null>; onRemark?: () => void }) {
  const [held, setHeld] = React.useState(false);
  const [mode, setMode] = React.useState<'marks' | 'link' | 'name'>('marks');
  /** Which of the two menus is open. The text has no focus then, and keeps its selection. */
  const [menu, setMenu] = React.useState<'text' | 'list' | null>(null);
  const [dismissed, setDismissed] = React.useState(false);

  const now = useEditorState({
    editor,
    selector: ({ editor: ed }) => {
      const { selection } = ed.state;
      return {
        text: hasWords(ed),
        from: selection.from,
        to: selection.to,
        kind: kindAt(ed),
        align: alignAt(ed.state),
        caption: LINED.has(selection.$from.parent.type.name),
        plain: selection.$from.parent.type.spec.marks === '',
        bold: ed.isActive('bold'),
        italic: ed.isActive('italic'),
        underline: ed.isActive('underline'),
        highlight: ed.isActive('highlight'),
        strike: ed.isActive('strike'),
        code: ed.isActive('code'),
        link: ed.isActive('link'),
        hidden: isHidden(ed.state),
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

  /** What is chosen and wants no bar: put here to be written over, or Escape was pressed. It moves along with what others write before it. */
  const alone = React.useRef<{ from: number; to: number } | null>(null);
  React.useEffect(() => {
    const note = ({ transaction: tr }: { transaction: Transaction }) => {
      const { from, to } = tr.selection;
      if (tr.getMeta(TO_WRITE_OVER) || (alone.current && isFromOthers(tr))) alone.current = { from, to };
      else if (alone.current?.from !== from || alone.current.to !== to) alone.current = null;
    };
    editor.on('transaction', note);
    return () => { editor.off('transaction', note); };
  }, [editor]);
  React.useLayoutEffect(() => setDismissed(alone.current !== null), [now.from, now.to]);

  React.useImperativeHandle(handle, () => ({
    editLink: () => {
      // Asked of the text itself: the key can come before the bar has heard of what was chosen.
      if (!hasWords(editor) && !editor.isActive('link')) return false;
      setDismissed(false);
      setMode('link');
      return true;
    },
    keepSnippet: () => { setDismissed(false); setMode('name'); },
  }), [editor]);

  const asks = mode !== 'marks';
  const open = asks || (!quiet && now.text && !now.plain && !held && !dismissed && (now.focused || menu !== null));

  React.useEffect(() => {
    if (!open || asks) return;
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      // A menu closes on its own; the bar goes with the next one.
      if (menu !== null) return;
      const { from, to } = editor.state.selection;
      alone.current = { from, to };
      setDismissed(true);
    };
    document.addEventListener('keydown', escape);
    return () => document.removeEventListener('keydown', escape);
  }, [open, asks, menu]);

  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const bar = useFloating<HTMLDivElement>({
    open,
    context: editor.view.dom,
    // On a phone the system's own copy menu takes the space above.
    placement: coarse ? 'bottom' : 'top',
    gap: 8,
    watch: `${now.from}:${now.to}:${mode}`,
    anchor: () => {
      const { from, to } = editor.state.selection;
      return posToDOMRect(editor.view, from, to);
    },
  });

  if (!open) return null;

  const mark = (id: 'bold' | 'italic' | 'underline' | 'highlight' | 'strike' | 'code', label: string, shortcut: string, face: React.ReactNode) => (
    <BarButton label={label} shortcut={shortcut} on={now[id]} onClick={() => editor.chain().focus().toggleMark(id).run()}>{face}</BarButton>
  );

  const side = SIDES.find(({ align }) => align === now.align);
  const sides: MenuItem[] = !side ? [] : [{
    id: 'align', label: t('Align'), icon: side.icon, apart: true,
    more: SIDES.map(({ id, label, icon, align }) => ({ id, label, icon, checked: align === now.align, run: () => { setAlign(editor, align); editor.view.focus(); } })),
  }];
  const asides: MenuItem[] = [
    { id: 'alternative', label: t('Add alternative'), icon: 'alternatives', keys: '⌥↵', apart: true, run: () => { addAlternative(editor); } },
    { id: 'hidden', label: now.hidden ? t('Show to readers') : t('Hide from readers'), icon: now.hidden ? 'eye' : 'hidden', keys: '⌥⌫', run: () => { toggleHidden(editor); editor.view.focus(); } },
  ];
  const turns = (name: 'text' | 'list', label: string, face: React.ReactNode, of: (typeof TEXTS)[], more: MenuItem[] = []) => (
    <Pop
      label={label}
      className="ed-bar-menu"
      open={menu === name}
      onOpen={(next) => { setMenu(next ? name : null); if (!next) editor.view.focus(); }}
      button={(props) => <button type="button" className="ed-bar-kind" aria-label={label} aria-pressed={of.flat().some(({ id }) => id === now.kind && id !== 'paragraph')} {...props}>{face}<Icon name="down" small /></button>}
    >
      {(close) => (
        <Menu
          onDone={close}
          items={[...of.flatMap((part, at) => part.map((turn, row) => ({
            id: turn.id, label: turn.label, icon: turn.icon, hint: turn.hint, checked: turn.id === now.kind, apart: at > 0 && row === 0, run: () => turnInto(editor, turn, now.kind),
          }))), ...more]}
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
      // The same keys once more lead on to the commands. These give the focus back to where it was, and this field is gone by then.
      onKeyDown={(event) => { if (pressed(KEYS.commands, event.nativeEvent)) editor.view.focus(); }}
    >
      {mode === 'name' && keep ? <NameField editor={editor} keep={keep} onDone={() => setMode('marks')} /> : mode === 'link' ? (
        <LinkField editor={editor} targets={targets} onDone={() => setMode('marks')} />
      ) : (
        <>
          {!now.caption && (
            <>
              {turns('text', t('Text style'), <Glyph>Aa</Glyph>, [TEXTS, BOXES], [...sides, ...asides])}
              {turns('list', t('List'), <Icon name={now.kind === 'ordered' ? 'ordered' : now.kind === 'task' ? 'task' : 'bullet'} />, [LISTS])}
              <i className="ed-bar-line" />
            </>
          )}
          {mark('bold', t('Bold'), KEYS.bold, <b>B</b>)}
          {mark('italic', t('Italic'), KEYS.italic, <i>I</i>)}
          {mark('underline', t('Underline'), KEYS.underline, <u>U</u>)}
          {mark('highlight', t('Highlight'), KEYS.highlight, <Icon name="highlighter" />)}
          {mark('strike', t('Strikethrough'), KEYS.strike, <s>S</s>)}
          {mark('code', t('Inline code'), KEYS.inline, <Icon name="code" />)}
          <i className="ed-bar-line" />
          <BarButton label={t('Link')} shortcut={KEYS.link} on={now.link} onClick={() => setMode('link')}><Icon name="link" /></BarButton>
          {onRemark && <BarButton label={t('Comment@margin')} shortcut={KEYS.comment} on={false} onClick={onRemark}><Icon name="comment" /></BarButton>}
          {keep && !now.caption && <BarButton label={t('Save as snippet')} on={false} onClick={() => setMode('name')}><Icon name="snippet" /></BarButton>}
        </>
      )}
    </div>
  );
}
