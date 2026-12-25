// What the formula that is picked was written as, in LaTeX or in Typst. It is
// drawn in its place as it is typed.

import type { Editor } from '@tiptap/core';
import { NodeSelection, Selection } from '@tiptap/pm/state';
import { useEditorState } from '@tiptap/react';
import * as React from 'react';

import { drawMaths, isMaths, plainTex } from '#text/maths.ts';
import { t } from '#core/shared/words.ts';
import { prefer, prefs } from '../prefs.ts';
import { Button, composing, Hang, useLatest } from '../ui/ui.tsx';
import { bare, endOf, pressed, type Edit, type Written } from './brackets.ts';
import { ledIn, nameFor, paperOf, wrongIn } from './maths.ts';
import { bringTypst, typstHere } from './typst.ts';

interface Asked { pos: number; tex: string; typst: string | null; label: string; display: boolean }

/** How long somebody has to pause before they are told that it is not right yet. */
const PAUSE_MS = 700;
const EXAMPLES: Record<Written, [inLine: string, alone: string]> = {
  tex: ['e^{i\\pi} + 1 = 0', '\\sum_{i=1}^{n} x_i'],
  typst: ['e^(i pi) + 1 = 0', 'sum_(i=1)^n x_i'],
};

/** The letters and figures of a formula, which are the same in either way of writing it. */
const lettersOf = (tex: string) => (drawMaths(tex, true) ?? '').replace(/<annotation[\s\S]*?<\/annotation>|<[^>]*>|&#?\w+;/gu, '').replace(/[^\p{L}\p{N}]/gu, '');

/** Through the browser, so that ⌘Z in the field takes it back. */
function edit(area: HTMLTextAreaElement, { from, to, put, start, end }: Edit): void {
  if (from !== to || put) {
    area.setSelectionRange(from, to);
    document.execCommand(put ? 'insertText' : 'delete', false, put);
  }
  area.setSelectionRange(start, end);
}

function Field({ editor, asked }: { editor: Editor; asked: Asked }) {
  const { pos, tex, typst, label, display } = asked;
  const [written, setWritten] = React.useState<Written>(() => (typst !== null || (!tex.trim() && prefs().maths === 'typst') ? 'typst' : 'tex'));
  const [draft, setDraft] = React.useState(typst ?? tex);
  const [trouble, setTrouble] = React.useState('');
  const sent = React.useRef(tex);
  const [anchor, setAnchor] = React.useState<HTMLElement | null>(null);
  React.useLayoutEffect(() => { const dom = editor.view.nodeDOM(pos); setAnchor(dom instanceof HTMLElement ? dom : null); }, [editor, pos]);
  const field = React.useRef<HTMLTextAreaElement>(null);
  const buttons = React.useRef<HTMLSpanElement>(null);
  const led = React.useRef<string | null>(null);
  led.current ??= ledIn();
  /** It was chosen by the key that deletes, which takes it away the second time. */
  const goes = React.useRef(led.current === 'Backspace' || led.current === 'Delete');
  // It is there as soon as the mouse goes down, and the text takes the focus back when it comes up.
  React.useEffect(() => {
    const focus = () => field.current?.focus({ preventScroll: true });
    anchor?.addEventListener('click', focus);
    return () => anchor?.removeEventListener('click', focus);
  }, [anchor]);

  const set = (attrs: object) => {
    const { tr } = editor.state;
    tr.setNodeMarkup(pos, undefined, { ...tr.doc.nodeAt(pos)!.attrs, ...attrs });
    editor.view.dispatch(tr.setSelection(NodeSelection.create(tr.doc, pos)));
  };
  const send = (next: string, as = written) => {
    const said = display ? next : next.replace(/\s*\n\s*/gu, ' ');
    if (as === 'tex') { sent.current = said; set({ tex: said, typst: null }); return; }
    const reads = typstHere();
    // It is on its way, and what was written until then is sent once it is here.
    if (!reads) return;
    sent.current = reads.texOf(said);
    set({ tex: sent.current, typst: said });
  };
  const write = (next: string) => { goes.current = false; setTrouble(''); setDraft(next); send(next); };

  const read = useLatest(() => {
    const reads = typstHere();
    // Somebody changed the LaTeX since, or said it in a way that is read otherwise now.
    if (reads && typst !== null && reads.texOf(typst) !== tex) { setWritten('tex'); setDraft(tex); } else if (reads && draft !== (typst ?? '')) send(draft);
  });
  React.useEffect(() => { if (written === 'typst') void bringTypst().then(() => { if (field.current) read(); }); }, [written, read]);
  // Somebody else changed it.
  React.useEffect(() => {
    if (tex === sent.current) return;
    sent.current = tex;
    const isTypst = typst !== null && typstHere()?.texOf(typst) === tex;
    setWritten(isTypst ? 'typst' : 'tex');
    setDraft(isTypst ? typst : tex);
  }, [tex, typst]);

  const change = async () => {
    const next = written === 'tex' ? 'typst' : 'tex';
    const reads = await bringTypst();
    if (!field.current || !reads) return;
    let said = draft;
    if (draft.trim()) {
      const whole = display ? plainTex(tex).tex : tex.trim();
      if (next === 'tex') said = tex;
      else {
        const typed = isMaths(whole) ? reads.typstOf(whole) : null;
        // Not everything can be said there.
        if (typed === null || lettersOf(reads.texOf(typed)) !== lettersOf(whole)) { setTrouble(t('This formula cannot be written in Typst')); field.current.focus(); return; }
        said = display ? typed.replace(/ \\ /gu, ' \\\n') : typed;
      }
      setDraft(said);
      send(said, next);
    }
    setTrouble('');
    setWritten(next);
    prefer({ maths: next });
    field.current.focus();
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

  const whole = display ? plainTex(tex).tex : tex;
  const bad = draft.trim() !== '' && !isMaths(whole);
  React.useEffect(() => {
    if (!bad) return;
    const timer = window.setTimeout(() => {
      const wrong = written === 'tex' ? wrongIn(whole) : null;
      setTrouble(!wrong ? t('This formula cannot be drawn') : 'unknown' in wrong ? t('Unknown command: {name}', { name: wrong.unknown }) : t('Missing {sign}', { sign: wrong.missing }));
    }, PAUSE_MS);
    return () => { window.clearTimeout(timer); };
  }, [bad, whole, written]);

  if (!anchor) return null;
  const isTypst = written === 'typst';
  return (
    <Hang anchor={anchor} label={t('Formula')} className={display ? 'ed-formula ed-formula-alone' : 'ed-formula'} onClose={() => leave('away')}>
      <textarea
        ref={field}
        autoFocus
        className="area"
        value={draft}
        rows={1}
        placeholder={EXAMPLES[written][display ? 1 : 0]}
        aria-label={isTypst ? t('Formula in Typst') : t('Formula in LaTeX')}
        aria-invalid={(bad && trouble !== '') || undefined}
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
        onFocus={({ target }) => {
          // In at the side somebody came from, and all of it where it is about to go.
          const fromLeft = led.current === 'ArrowRight' || led.current === 'ArrowDown';
          target.setSelectionRange(fromLeft || goes.current ? 0 : draft.length, fromLeft ? 0 : draft.length);
        }}
        onChange={(event) => write(event.target.value)}
        onPaste={(event) => {
          const text = bare(event.clipboardData.getData('text/plain'));
          if (text) { event.preventDefault(); document.execCommand('insertText', false, text); }
        }}
        onKeyDown={(event) => {
          event.stopPropagation();
          led.current = '';
          if (composing(event)) return;
          const area = event.currentTarget;
          const { selectionStart: from, selectionEnd: to } = area;
          const { key } = event;
          const go = (where: 'before' | 'after' | 'gone') => { event.preventDefault(); leave(where); };
          const isMod = event.metaKey || event.ctrlKey;
          if (goes.current) {
            if (key === 'Backspace' || key === 'Delete') { go('gone'); return; }
            // Any other key, and nothing is lost.
            if (key.length === 1 && !isMod) { goes.current = false; area.setSelectionRange(draft.length, draft.length); return; }
          }
          if (key === 'Escape' || (key === 'Enter' && !(display && event.shiftKey))) go('after');
          else if (key === 'Tab' && !event.shiftKey) {
            // Out of one after the other, and at last out of the formula.
            const end = endOf(draft, to, written);
            if (end === null) go('after'); else { event.preventDefault(); area.setSelectionRange(end, end); }
          } else if (key === 'Tab') { event.preventDefault(); buttons.current?.querySelector('button')?.focus(); }
          else if (key === 'Backspace' && !draft) go('gone');
          else if ((key === 'ArrowRight' || key === 'ArrowDown') && from === draft.length && !event.shiftKey) go('after');
          else if ((key === 'ArrowLeft' || key === 'ArrowUp') && to === 0 && !event.shiftKey) go('before');
          else if (key === '$' && !draft.slice(to).trim() && endOf(draft, to, written) === null && !/\\$/u.test(draft.slice(0, from))) {
            // The sign that ends it where it is typed in the text. One on its own line has two.
            if (!display) go('after');
            else if (draft[from - 1] === '$') { edit(area, { from: from - 1, to, put: '', start: from - 1, end: from - 1 }); go('after'); }
          } else if (!isMod && !event.altKey) {
            const made = pressed(key, draft, from, to, written);
            if (made) { event.preventDefault(); edit(area, made); }
          }
        }}
      />
      <span ref={buttons} className="ed-formula-tools">
        <Button className="ed-formula-as" data-tip={isTypst ? t('Write in LaTeX') : t('Write in Typst')} onMouseDown={(event) => event.preventDefault()} onClick={() => { void change(); }}>{isTypst ? 'Typst' : 'TeX'}</Button>
        {display && <Button icon="number" label={t('Number')} aria-pressed={Boolean(label)} onMouseDown={(event) => event.preventDefault()} onClick={() => set({ label: label ? '' : nameFor('equation', '', paperOf(editor.state)) })} />}
      </span>
      {trouble && <p role="status">{trouble}</p>}
    </Hang>
  );
}

export function Formula({ editor }: { editor: Editor }) {
  const asked = useEditorState({
    editor,
    selector: ({ editor: { state: { selection } } }): Asked | null => {
      const node = selection instanceof NodeSelection ? selection.node : null;
      return node && (node.type.name === 'math' || node.type.name === 'equation')
        ? { pos: selection.from, tex: String(node.attrs.tex), typst: typeof node.attrs.typst === 'string' ? node.attrs.typst : null, label: String(node.attrs.label ?? ''), display: node.type.name === 'equation' } : null;
    },
  });
  return asked ? <Field key={asked.display ? 'equation' : 'math'} editor={editor} asked={asked} /> : null;
}
