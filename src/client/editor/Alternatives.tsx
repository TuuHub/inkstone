// The ways to say a sentence, side by side, while the pointer rests on the number
// after it. A press on the number shows the next one. A finger cannot rest, so
// there a press opens this.

import type { Editor } from '@tiptap/core';
import * as React from 'react';
import { createPortal } from 'react-dom';

import { plainText } from '#text/markdown.ts';
import { t } from '#core/shared/words.ts';
import { Icon } from '#ui/icons.tsx';
import { choiceOf, leave, turnBy, turnTo } from './asides.ts';
import { useRest } from './rest.ts';

export function Alternatives({ editor, lang }: { editor: Editor; lang: string }) {
  const text = editor.view.dom;
  const { kept: number, show, box } = useRest<HTMLElement>({
    text,
    on: (target) => target.closest<HTMLElement>('.ed-nth'),
    keep: (element) => element,
    beside: (element) => element.getBoundingClientRect(),
  });

  React.useEffect(() => {
    const click = (event: MouseEvent) => {
      const on = event.target instanceof Element ? event.target.closest<HTMLElement>('.ed-nth') : null;
      if (!on) return;
      if ((event as PointerEvent).pointerType === 'touch') { show(on); return; }
      const choice = choiceOf(editor.view, on);
      if (choice) turnBy(editor.view, choice, 1);
    };
    text.addEventListener('click', click);
    return () => text.removeEventListener('click', click);
  }, [editor, text, show]);

  const choice = number && choiceOf(editor.view, number);
  if (!choice) return null;
  const { all, at } = choice;
  const does = (then: () => void) => () => { show(null); then(); };
  return createPortal(
    // The text keeps the caret.
    <div ref={box} className="hang alternatives" onMouseDown={(event) => event.preventDefault()}>
      <div role="menu" className="menu" aria-label={t('Alternatives')}>
        {all.map((one, index) => (
          <button key={index} type="button" role="menuitemradio" aria-checked={index === at} className="row" onClick={does(() => turnTo(editor.view, choice, index))}>
            <span className="row-label" lang={lang}>{plainText({ content: one })}</span>
            {index === at && <Icon name="check" />}
          </button>
        ))}
        <button type="button" role="menuitem" className="row" data-apart onClick={does(() => leave(editor.view, choice, 'this'))}><span className="row-label">{t('Keep only this one')}</span></button>
        <button type="button" role="menuitem" className="row" onClick={does(() => leave(editor.view, choice, 'others'))}><span className="row-label">{t('Delete this alternative')}</span></button>
      </div>
    </div>,
    document.body,
  );
}
