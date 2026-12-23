// The TeX of the formula that is picked. It is drawn in its place as it is typed.

import type { Editor } from '@tiptap/core';
import { NodeSelection, Selection } from '@tiptap/pm/state';
import { useEditorState } from '@tiptap/react';
import * as React from 'react';

import { isMaths, plainTex } from '#core/shared/text/maths.ts';
import { t } from '#core/shared/words.ts';
import { Button, composing, Hang, useLatest } from '../ui/ui.tsx';
import { nameFor, paperOf } from './maths.ts';

interface Asked { pos: number; tex: string; label: string; display: boolean }

function Field({ editor, asked }: { editor: Editor; asked: Asked }) {
  const { pos, tex, label, display } = asked;
  const [draft, setDraft] = React.useState(tex);
  const sent = React.useRef(tex);
  const [anchor, setAnchor] = React.useState<HTMLElement | null>(null);
  React.useLayoutEffect(() => { const dom = editor.view.nodeDOM(pos); setAnchor(dom instanceof HTMLElement ? dom : null); }, [editor, pos]);
  const field = React.useRef<HTMLTextAreaElement>(null);
  // It is there as soon as the mouse goes down, and the text takes the focus back when it comes up.
  React.useEffect(() => {
    const focus = () => field.current?.focus({ preventScroll: true });
    anchor?.addEventListener('click', focus);
    return () => anchor?.removeEventListener('click', focus);
  }, [anchor]);
  // Somebody else changed it.
  React.useEffect(() => { if (tex !== sent.current) { sent.current = tex; setDraft(tex); } }, [tex]);

  const set = (attrs: object) => {
    const { tr } = editor.state;
    tr.setNodeMarkup(pos, undefined, { ...tr.doc.nodeAt(pos)!.attrs, ...attrs });
    editor.view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, pos)));
  };
  const write = (next: string) => {
    setDraft(next);
    sent.current = display ? next : next.replace(/\s*\n\s*/gu, ' ');
    set({ tex: sent.current });
  };
  const leave = useLatest((to: 'before' | 'after' | 'away' | 'gone') => {
    const { tr, schema } = editor.state;
    const node = tr.doc.nodeAt(pos);
    if (!node || (node.type.name !== 'math' && node.type.name !== 'equation')) return;
    const whole = display ? plainTex(String(node.attrs.tex)) : { tex: String(node.attrs.tex).trim(), label: '' };
    if (to === 'gone' || !whole.tex) {
      if (display) { tr.replaceWith(pos, pos + node.nodeSize, schema.nodes.paragraph!.create()); tr.setSelection(Selection.near(tr.doc.resolve(pos + 1))); }
      else { tr.delete(pos, pos + node.nodeSize); tr.setSelection(Selection.near(tr.doc.resolve(pos))); }
    } else {
      if (whole.tex !== node.attrs.tex) tr.setNodeMarkup(pos, undefined, { ...node.attrs, tex: whole.tex, label: node.attrs.label || whole.label });
      const after = pos + node.nodeSize;
      if (display && to !== 'before' && !tr.doc.nodeAt(after)) tr.insert(after, schema.nodes.paragraph!.create());
      tr.setSelection(Selection.near(tr.doc.resolve(to === 'before' ? pos : after), to === 'before' ? -1 : 1));
    }
    editor.view.dispatch(tr);
    if (to !== 'away') editor.view.focus();
  });

  if (!anchor) return null;
  const bad = draft.trim() !== '' && !isMaths(display ? plainTex(draft).tex : draft);
  return (
    <Hang anchor={anchor} label={t('Formula')} className="ed-formula" onClose={() => leave('away')}>
      <textarea
        ref={field}
        autoFocus
        className="area"
        value={draft}
        rows={1}
        placeholder={display ? '\\sum_{i=1}^{n} x_i' : 'e^{i\\pi} + 1 = 0'}
        aria-label={t('Formula in LaTeX')}
        aria-invalid={bad || undefined}
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
        onFocus={(event) => event.target.setSelectionRange(draft.length, draft.length)}
        onChange={(event) => write(event.target.value)}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (composing(event)) return;
          const { selectionStart: from, selectionEnd: to } = event.currentTarget;
          const go = (where: 'before' | 'after' | 'gone') => { event.preventDefault(); leave(where); };
          if (event.key === 'Escape' || (event.key === 'Enter' && !(display && event.shiftKey))) go('after');
          else if (event.key === 'Backspace' && !draft) go('gone');
          else if (event.key === 'ArrowRight' && from === draft.length && !event.shiftKey) go('after');
          else if (event.key === 'ArrowLeft' && to === 0 && !event.shiftKey) go('before');
        }}
      />
      {display && <Button icon="number" label={t('Number')} aria-pressed={Boolean(label)} onMouseDown={(event) => event.preventDefault()} onClick={() => set({ label: label ? '' : nameFor('equation', '', paperOf(editor.state)) })} />}
      {bad && <p role="status">{t('This formula cannot be drawn')}</p>}
    </Hang>
  );
}

export function Formula({ editor }: { editor: Editor }) {
  const asked = useEditorState({
    editor,
    selector: ({ editor: { state: { selection } } }): Asked | null => {
      const node = selection instanceof NodeSelection ? selection.node : null;
      return node && (node.type.name === 'math' || node.type.name === 'equation')
        ? { pos: selection.from, tex: String(node.attrs.tex), label: String(node.attrs.label ?? ''), display: node.type.name === 'equation' } : null;
    },
  });
  return asked ? <Field key={asked.display ? 'equation' : 'math'} editor={editor} asked={asked} /> : null;
}
