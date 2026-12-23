// The works a text refers to: the list as readers get it, over its BibTeX.

import type { NodeViewProps } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer, useEditorState } from '@tiptap/react';
import * as React from 'react';

import { ReferencesNode } from '#core/shared/text/paper.ts';
import { lineOf, placeOf, readBibtex, withWork, type Work } from '#core/shared/text/works.ts';
import { t } from '#core/shared/words.ts';
import { api } from '../api.ts';
import { Button, composing } from '../ui/ui.tsx';
import { Tools, useCard } from './cards/parts.tsx';
import { paperOf } from './maths.ts';

function Entry({ work }: { work: Work }) {
  const { before, title, href, venue, after } = lineOf(work);
  return <>{before}{href ? <a href={href} target="_blank" rel="noreferrer">{title}</a> : title}. {venue && <em>{venue}</em>}{venue ? after : after.replace(/^, /u, '')}{(venue || after) && '.'}</>;
}

function ReferencesView(props: NodeViewProps) {
  const { node, selected, updateAttributes, editor } = props;
  const card = useCard(props);
  const source = String(node.attrs.bibtex);
  const [open, setOpen] = React.useState(!source.trim());
  const [draft, setDraft] = React.useState(source);
  const [asking, setAsking] = React.useState<'going' | 'nothing' | null>(null);
  const field = React.useRef<HTMLTextAreaElement>(null);
  const paper = useEditorState({ editor, selector: ({ editor: now }) => paperOf(now.state), equalityFn: Object.is });
  React.useEffect(() => { if (open && card.live) { const frame = requestAnimationFrame(() => field.current?.focus({ preventScroll: true })); return () => cancelAnimationFrame(frame); } }, [open, card.live]);
  /** Addresses and DOIs, one on each line, come in as what is behind them. False when it is something else. */
  const lookUp = (text: string, typed = false): boolean => {
    const places = text.trim().split(/\s*\n\s*/u);
    if (!places.every(placeOf)) return false;
    setAsking('going');
    void Promise.all(places.map((place) => api.work(place).catch(() => null))).then((all) => {
      const found = all.filter((one) => one !== null);
      if (found.length) setDraft((had) => found.reduce(withWork, typed ? '' : had));
      setAsking(found.length < all.length ? 'nothing' : null);
    });
    return true;
  };
  const save = () => { if (draft !== source) updateAttributes({ bibtex: draft }); };

  if (open && card.live) {
    const none = draft.trim() !== '' && !placeOf(draft) && !readBibtex(draft).length;
    return (
      <NodeViewWrapper className="ed-block ed-card ed-html ed-html-source ed-references-source">
        <textarea
          ref={field}
          className="area"
          value={draft}
          rows={3}
          placeholder={t('BibTeX, DOI or link')}
          aria-label="BibTeX"
          aria-invalid={none || undefined}
          spellCheck={false}
          autoCapitalize="off"
          readOnly={asking === 'going'}
          onPaste={(event) => { if (lookUp(event.clipboardData.getData('text/plain'))) event.preventDefault(); }}
          onChange={(event) => { setDraft(event.target.value); setAsking(null); }}
          onBlur={() => { if (asking === 'going' || lookUp(draft, true)) return; save(); if (draft.trim() && !none) setOpen(false); }}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (composing(event)) return;
            // Written by hand, one is asked for by Enter.
            if (event.key === 'Enter' && !event.shiftKey && placeOf(draft)) { event.preventDefault(); lookUp(draft, true); return; }
            if (event.key === 'Escape' || (event.key === 'Enter' && (event.metaKey || event.ctrlKey))) {
              event.preventDefault();
              if (!draft.trim()) card.drop();
              else { save(); setOpen(false); card.leave(); }
            } else if (event.key === 'Backspace' && !draft) { event.preventDefault(); card.drop(); }
          }}
        />
        {asking && <p className="ed-piece-note" role="status">{asking === 'going' ? t('Searching') : t('No results')}</p>}
        {none && !asking && <p className="ed-piece-note" data-bad="" role="status">{t('No BibTeX entry found')}</p>}
      </NodeViewWrapper>
    );
  }
  const works = readBibtex(source);
  const { list } = paper;
  // One that nothing refers to is not for readers. Whoever writes sees that it is there.
  const rest = works.filter(({ key }) => !list.some((work) => work.key === key));
  const { style } = node.attrs as { style: string };
  const Tag = style === 'authors' ? 'ul' : 'ol';
  return (
    <NodeViewWrapper className="ed-block ed-card ed-html ed-references" data-selected={selected ? '' : undefined}>
      <div contentEditable={false}>
        {list.length > 0 && <Tag className="references">{list.map((work) => <li key={work.key}><Entry work={work} /></li>)}</Tag>}
        {rest.length > 0 && card.live && <div className="ed-uncited"><p>{t('Not cited, not published')}</p>{rest.map((work) => <p key={work.key}><Entry work={work} /></p>)}</div>}
      </div>
      {card.live && (
        <Tools>
          <Button kind="plain" label={t('Cite by author and year')} aria-pressed={style === 'authors'} onClick={() => updateAttributes({ style: style === 'authors' ? 'numbers' : 'authors' })}>{t('Author, year')}</Button>
          <Button icon="code" label={t('Edit BibTeX')} onClick={() => { setDraft(source); setOpen(true); }} />
        </Tools>
      )}
    </NodeViewWrapper>
  );
}

export const References = ReferencesNode.extend({ addNodeView: () => ReactNodeViewRenderer(ReferencesView) });
