import type { NodeViewProps } from '@tiptap/core';
import { NodeSelection, TextSelection } from '@tiptap/pm/state';
import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer } from '@tiptap/react';
import * as React from 'react';

import { ButtonNode, CALLOUT_COLORS, CalloutNode, ToggleNode, type CalloutColor } from '#text/cards.ts';
import { t } from '#core/shared/words.ts';
import { Icon } from '#ui/icons.tsx';
import { isShownFirst, openPost } from '../../route.ts';
import { Emojis } from '#ui/Emojis.tsx';
import { Button, composing, Hang } from '../../ui/ui.tsx';
import { Ask, isAddress, Tools, useCard } from './parts.tsx';

// --- Callouts ----------------------------------------------------------------------

const EMOJI = ['💡', '📌', '⚠️', '❗', 'ℹ️', '✅', '❌', '❓', '💬', '📝', '🔗', '📎', '🎉', '🔥', '⭐', '❤️', '🚧', '🧪', '🗓️', '🎧', '📷', '🌊', '☕', '🍃'];
const COLOR_NAMES: Record<CalloutColor, string> = { grey: t('Grey'), blue: t('Blue'), green: t('Green'), yellow: t('Yellow'), red: t('Red'), pink: t('Pink'), purple: t('Purple') };

function CalloutView(props: NodeViewProps) {
  const { node, selected, updateAttributes } = props;
  const { emoji, color } = node.attrs as { emoji: string; color: CalloutColor };
  const { live } = useCard(props);
  const [anchor, setAnchor] = React.useState<HTMLElement | null>(null);
  const [open, setOpen] = React.useState(false);
  return (
    <NodeViewWrapper className={`ed-block ed-callout ed-tint-${color}`} data-selected={selected ? '' : undefined}>
      <button ref={setAnchor} type="button" className="ed-emoji" contentEditable={false} aria-label={t('Icon and colour')} aria-expanded={open} disabled={!live} onMouseDown={(event) => event.preventDefault()} onClick={() => setOpen(!open)}>
        {emoji || <Icon name="bulb" />}
      </button>
      {open && anchor && (
        <Hang anchor={anchor} label={t('Icon and colour')} className="ed-looks" onClose={() => setOpen(false)}>
          <div className="ed-colors" role="group" aria-label={t('Colour')}>
            {CALLOUT_COLORS.map((name) => <button key={name} type="button" className={`ed-tint-${name}`} aria-label={COLOR_NAMES[name]} aria-pressed={name === color} onClick={() => updateAttributes({ color: name })} />)}
          </div>
          <Emojis of={EMOJI} value={emoji} onPick={(one) => updateAttributes({ emoji: one })} onDone={() => setOpen(false)} />
        </Hang>
      )}
      <NodeViewContent className="ed-callout-text" />
    </NodeViewWrapper>
  );
}

export const Callout = CalloutNode.extend({ addNodeView: () => ReactNodeViewRenderer(CalloutView) });

// --- Toggles -------------------------------------------------------------------------

function ToggleView(props: NodeViewProps) {
  const { node, editor, getPos, selected, updateAttributes } = props;
  const { live } = useCard(props);
  const summary = String(node.attrs.summary);
  // The post a demo begins with says the short of it first. Everywhere else what is folded lies open to be written in.
  const [open, setOpen] = React.useState(() => !node.textContent || !isShownFirst(openPost()));
  const title = React.useRef<HTMLInputElement>(null);
  const [draft, setDraft] = React.useState<string | null>(null);

  // One just put in starts with its title.
  const fresh = React.useRef(live && !summary && node.textContent === '');
  React.useEffect(() => { if (fresh.current && editor.isFocused) title.current?.focus({ preventScroll: true }); }, [editor]);

  const enter = () => {
    const pos = getPos();
    if (pos === undefined) return;
    setOpen(true);
    editor.view.focus();
    editor.view.dispatch(editor.state.tr.setSelection(TextSelection.near(editor.state.doc.resolve(pos + 1), 1)).scrollIntoView());
  };
  const out = () => {
    const pos = getPos();
    if (pos === undefined) return;
    editor.view.focus();
    const { doc, tr } = editor.state;
    editor.view.dispatch(tr.setSelection(pos ? TextSelection.near(doc.resolve(pos), -1) : NodeSelection.create(doc, pos)).scrollIntoView());
  };
  return (
    <NodeViewWrapper className="ed-block ed-toggle" data-selected={selected ? '' : undefined} data-open={open || undefined}>
      <div className="ed-toggle-top" contentEditable={false}>
        <button type="button" aria-label={open ? t('Collapse') : t('Expand')} aria-expanded={open} onMouseDown={(event) => event.preventDefault()} onClick={() => setOpen(!open)}><Icon name="right" /></button>
        <input
          ref={title}
          value={draft ?? summary}
          readOnly={!live}
          placeholder={t('Title')}
          aria-label={t('Toggle title')}
          onFocus={() => setOpen(true)}
          onCompositionStart={(event) => setDraft(event.currentTarget.value)}
          onCompositionEnd={(event) => { setDraft(null); updateAttributes({ summary: event.currentTarget.value }); }}
          onChange={(event) => (draft === null ? updateAttributes({ summary: event.target.value }) : setDraft(event.target.value))}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (composing(event) || (event.shiftKey && event.key.startsWith('Arrow'))) return;
            if (event.key === 'Enter' || event.key === 'ArrowDown') enter();
            else if (event.key === 'ArrowUp') out();
            else if (event.key === 'Backspace' && !summary) {
              // Without a title it is only what was in it.
              const pos = getPos();
              if (pos === undefined) return;
              const { tr } = editor.state;
              tr.replaceWith(pos, pos + node.nodeSize, node.content);
              editor.view.dispatch(tr.setSelection(TextSelection.near(tr.doc.resolve(pos + 1), 1)));
              editor.view.focus();
            } else return;
            event.preventDefault();
          }}
        />
      </div>
      <NodeViewContent className="ed-toggle-in" />
    </NodeViewWrapper>
  );
}

export const Toggle = ToggleNode.extend({ addNodeView: () => ReactNodeViewRenderer(ToggleView) });

// --- Buttons ---------------------------------------------------------------------------

function PressView(props: NodeViewProps) {
  const { node, selected, updateAttributes } = props;
  const { href, align } = node.attrs as { href: string; align: 'left' | 'center' };
  const { live } = useCard(props);
  return (
    <NodeViewWrapper className="ed-block ed-card ed-press" data-align={align} data-selected={selected ? '' : undefined}>
      <NodeViewContent className="ed-press-text" onClick={() => { if (href && isShownFirst(openPost())) window.open(href, '_blank', 'noopener,noreferrer'); }} data-empty={node.content.size === 0 ? '' : undefined} data-placeholder={live ? t('Button text') : ''} data-bad={href ? undefined : ''} />
      {live && (
        <Tools>
          <Ask label={t('Link')} placeholder={t('Paste a link')} value={href} check={isAddress} onSave={(next) => updateAttributes({ href: next })} button={(more) => <Button {...more} icon="link" aria-pressed={Boolean(href)}>{href ? '' : t('Add link')}</Button>} />
          <Button icon={align === 'center' ? 'center' : 'start'} label={align === 'center' ? t('Align left') : t('Align centre')} onClick={() => updateAttributes({ align: align === 'center' ? 'left' : 'center' })} />
        </Tools>
      )}
    </NodeViewWrapper>
  );
}

export const Press = ButtonNode.extend({ addNodeView: () => ReactNodeViewRenderer(PressView) });
