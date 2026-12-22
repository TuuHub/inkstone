import type { Editor } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import { useEditorState } from '@tiptap/react';
import * as React from 'react';
import { t } from '../../shared/words.ts';

interface Heading { pos: number; level: number; text: string }

/** Short strokes at the edge, one per heading; the names come out on hover. */
export function Outline({ editor, scroller }: { editor: Editor; scroller: HTMLElement | null }) {
  const headings = useEditorState({
    editor,
    selector: ({ editor: ed }): Heading[] => {
      const found: Heading[] = [];
      ed.state.doc.forEach((node, pos) => {
        if (node.type.name === 'heading' && node.textContent.trim()) found.push({ pos, level: node.attrs.level as number, text: node.textContent });
      });
      return found;
    },
  });
  const [active, setActive] = React.useState(-1);

  React.useEffect(() => {
    if (!scroller) return;
    let frame = 0;
    const read = () => {
      frame = 0;
      const line = scroller.getBoundingClientRect().top + scroller.clientHeight * 0.3;
      let current = -1;
      headings.forEach(({ pos }, index) => {
        const dom = editor.view.nodeDOM(pos);
        if (dom instanceof HTMLElement && dom.getBoundingClientRect().top <= line) current = index;
      });
      setActive(current);
    };
    const queue = () => { frame ||= requestAnimationFrame(read); };
    read();
    scroller.addEventListener('scroll', queue, { passive: true });
    return () => {
      scroller.removeEventListener('scroll', queue);
      cancelAnimationFrame(frame);
    };
  }, [editor, headings, scroller]);

  if (headings.length < 2) return null;
  const top = Math.min(...headings.map((heading) => heading.level));
  return (
    <nav className="outline" aria-label={t('Outline')}>
      <ul>
        {headings.map((heading, index) => (
          <li key={`${index}-${heading.level}`} style={{ '--depth': heading.level - top } as React.CSSProperties}>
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
              <span>{heading.text}</span>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
