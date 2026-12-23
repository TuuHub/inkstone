import type { NodeViewProps } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer } from '@tiptap/react';
import * as React from 'react';

import { HtmlBlockNode } from '#core/shared/text/nodes.ts';
import { t } from '#core/shared/words.ts';
import { Button, composing } from '../ui/ui.tsx';
import { Tools, useCard } from './cards/parts.tsx';
import { cleanHtml } from './clean.ts';

function HtmlView(props: NodeViewProps) {
  const { node, selected, updateAttributes } = props;
  const card = useCard(props);
  const source = node.attrs.html as string;
  const [open, setOpen] = React.useState(!source);
  const [draft, setDraft] = React.useState(source);
  const field = React.useRef<HTMLTextAreaElement>(null);
  const html = React.useMemo(() => cleanHtml(source), [source]);
  React.useEffect(() => { if (open && card.live) { const frame = requestAnimationFrame(() => field.current?.focus({ preventScroll: true })); return () => cancelAnimationFrame(frame); } }, [open, card.live]);
  const save = () => { if (draft !== source) updateAttributes({ html: draft }); };

  if (open && card.live) {
    return (
      <NodeViewWrapper className="ed-block ed-card ed-html ed-html-source">
        <textarea
          ref={field}
          className="area"
          value={draft}
          rows={3}
          placeholder="HTML"
          aria-label="HTML"
          spellCheck={false}
          autoCapitalize="off"
          onChange={(event) => setDraft(event.target.value)}
          onBlur={() => { save(); if (draft.trim()) setOpen(false); }}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (composing(event)) return;
            if (event.key === 'Escape' || (event.key === 'Enter' && (event.metaKey || event.ctrlKey))) {
              event.preventDefault();
              if (!draft.trim()) card.drop();
              else { save(); setOpen(false); card.leave(); }
            } else if (event.key === 'Backspace' && !draft) { event.preventDefault(); card.drop(); }
          }}
        />
      </NodeViewWrapper>
    );
  }
  return (
    <NodeViewWrapper className="ed-block ed-card ed-html" data-selected={selected ? '' : undefined}>
      {html.trim() ? <div className="ed-html-body" dangerouslySetInnerHTML={{ __html: html }} /> : <pre>{source}</pre>}
      {card.live && <Tools><Button icon="code" label={t('Edit code')} onClick={() => { setDraft(source); setOpen(true); }} /></Tools>}
    </NodeViewWrapper>
  );
}

export const HtmlBlock = HtmlBlockNode.extend({ addNodeView: () => ReactNodeViewRenderer(HtmlView) });
