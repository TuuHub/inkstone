import type { Editor } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import { useEditorState } from '@tiptap/react';
import * as React from 'react';
import { t } from '#core/shared/words.ts';
import { frameOf, onScroll } from '../scroll.ts';
import { paperOf } from './maths.ts';

interface Heading { pos: number; level: number; number: string; text: string }

/** Short strokes at the edge, one per heading, close together. The names lie over them once the pointer or the keyboard is there. */
export function Outline({ editor, scroller }: { editor: Editor; scroller: HTMLElement | null }) {
  const headings = useEditorState({
    editor,
    selector: ({ editor: ed }): Heading[] => {
      const found: Heading[] = [];
      const { heads } = paperOf(ed.state);
      let index = 0;
      ed.state.doc.forEach((node, pos) => {
        if (node.type.name !== 'heading') return;
        const { number, after } = heads[index++]!;
        if (number || node.textContent.trim()) found.push({ pos, level: node.attrs.level as number, number: number && `${number}${node.textContent.trim() && after}`, text: node.textContent });
      });
      return found;
    },
  });
  const [active, setActive] = React.useState(-1);
  const names = React.useRef<HTMLUListElement>(null);
  /** A long list opens at the part being read. */
  const show = () => {
    const list = names.current;
    const row = list?.children[active] as HTMLElement | undefined;
    if (list && row) list.scrollTop = row.offsetTop - (list.clientHeight - row.offsetHeight) / 2;
  };

  React.useEffect(() => {
    if (!scroller) return;
    let waits = 0;
    const read = () => {
      waits = 0;
      const frame = frameOf(scroller);
      const line = frame.top + frame.height * 0.3;
      let current = -1;
      headings.forEach(({ pos }, index) => {
        const dom = editor.view.nodeDOM(pos);
        if (dom instanceof HTMLElement && dom.getBoundingClientRect().top <= line) current = index;
      });
      setActive(current);
    };
    const queue = () => { waits ||= requestAnimationFrame(read); };
    read();
    const quit = onScroll(scroller, queue);
    return () => {
      quit();
      cancelAnimationFrame(waits);
    };
  }, [editor, headings, scroller]);

  if (headings.length < 2) return null;
  const top = Math.min(...headings.map((heading) => heading.level));
  return (
    <nav className="outline" aria-label={t('Outline')}>
      <div className="outline-in" onPointerEnter={show} onFocus={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) show(); }}>
      <div className="outline-marks" aria-hidden="true">
        {headings.map((heading, index) => <i key={`${index}-${heading.level}`} style={{ '--depth': Math.min(2, heading.level - top) } as React.CSSProperties} data-on={index === active || undefined} />)}
      </div>
      <ul ref={names}>
        {headings.map((heading, index) => (
          <li key={`${index}-${heading.level}`} style={{ '--depth': Math.min(3, heading.level - top) } as React.CSSProperties}>
            <button
              type="button"
              aria-current={index === active || undefined}
              onClick={() => {
                const dom = editor.view.nodeDOM(heading.pos);
                if (dom instanceof HTMLElement) dom.scrollIntoView({ block: 'start', behavior: 'smooth' });
                editor.view.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, heading.pos + 1 + heading.text.length)));
                editor.view.dom.focus({ preventScroll: true });
              }}
            >
              <span>{heading.number}{heading.text}</span>
            </button>
          </li>
        ))}
      </ul>
      </div>
    </nav>
  );
}
