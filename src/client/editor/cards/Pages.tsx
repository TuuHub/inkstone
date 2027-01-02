import type { NodeViewProps } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer } from '@tiptap/react';
import * as React from 'react';

import { BookmarkNode, EmbedNode, frameStyle, type LinkFace, type Width } from '#text/cards.ts';
import { bareUrl, embedOf, isFrameable, leadsOn } from '#import/embeds.ts';
import { t } from '#core/shared/words.ts';
import { api } from '../../api.ts';
import { Icon } from '#ui/icons.tsx';
import { Button, composing, Hang } from '../../ui/ui.tsx';
import { AddressField, Ask, Caption, isAddress, Tools, useCard, useFile, Widths } from './parts.tsx';
import { Img } from '../../ui/Img.tsx';

const sandbox = 'allow-scripts allow-same-origin allow-popups allow-forms' +
  (typeof document !== 'undefined' && document.createElement('iframe').sandbox?.supports?.('allow-presentation') ? ' allow-presentation' : '');
const hostOf = (url: string) => URL.parse(url)?.hostname.replace(/^www\./u, '') ?? url;
const FACE: { name: keyof LinkFace; label: string }[] = [
  { name: 'title', label: t('Title') }, { name: 'description', label: t('Description') }, { name: 'site', label: t('Site@card') }, { name: 'image', label: t('Image address') },
];

function BookmarkView(props: NodeViewProps) {
  const { node, selected, updateAttributes } = props;
  const { url, ...face } = node.attrs as { url: string } & LinkFace;
  const card = useCard(props);
  const [busy, setBusy] = React.useState(false);
  const [anchor, setAnchor] = React.useState<HTMLElement | null>(null);
  const [editing, setEditing] = React.useState(false);
  const [noIcon, setNoIcon] = React.useState('');
  const image = useFile(face.image);

  const look = async (address: string) => {
    setBusy(true);
    const found = await api.face(address).catch(() => null);
    setBusy(false);
    // What could not be read is still a link, named after where it goes.
    updateAttributes({ url: address, ...(found ?? { title: face.title }) });
  };

  if (!url) {
    return (
      <NodeViewWrapper className="ed-block ed-card ed-bookmark" data-selected={selected ? '' : undefined}>
        <AddressField
          icon={<Icon name="bookmark" />}
          placeholder={t('Paste an address')}
          busy={busy}
          onCancel={() => { if (!busy) card.drop(); }}
          onDone={(address) => { void look(address).then(card.leave); return null; }}
        />
      </NodeViewWrapper>
    );
  }
  return (
    <NodeViewWrapper as="figure" className="ed-block ed-card ed-bookmark" data-selected={selected ? '' : undefined}>
      <div className="ed-media" contentEditable={false}>
        <div className="ed-link-card" data-small={face.description || image.url ? undefined : ''} onMouseDown={(event) => { if (event.button === 0) { event.preventDefault(); card.select(); } }} onDoubleClick={() => setEditing(true)}>
          <span className="ed-link-text">
            <b>{face.title || bareUrl(url)}</b>
            {face.description && <span>{face.description}</span>}
            <small>
              {face.icon && face.icon !== noIcon ? <img src={face.icon} alt="" width="16" height="16" referrerPolicy="no-referrer" onError={() => setNoIcon(face.icon)} /> : <Icon name="globe" />}
              <span>{[face.site || (face.title || face.description || image.url ? hostOf(url) : ''), face.author].filter(Boolean).join(' · ')}</span>
            </small>
          </span>
          {image.url && <Img className="ed-link-image" src={image.url} alt="" referrerPolicy="no-referrer" onError={(event) => { event.currentTarget.hidden = true; }} />}
        </div>
        {card.live && (
          <Tools>
            <Button ref={setAnchor} icon="pencil" label={t('Edit@verb')} aria-expanded={editing} onClick={() => setEditing(!editing)} />
            <Button icon="loop" label={t('Reload')} disabled={busy} onClick={() => void look(url)} />
            <Button icon="link" label={t('Convert to link')} onClick={() => card.become({ type: 'paragraph', content: [{ type: 'text', text: face.title || url, marks: [{ type: 'link', attrs: { href: url } }] }] })} />
            <Button icon="out" label={t('Open')} onClick={() => window.open(url, '_blank', 'noopener,noreferrer')} />
          </Tools>
        )}
        {editing && anchor && (
          <Hang anchor={anchor} label={t('Link card')} placement="bottom-end" className="ed-form" onClose={() => setEditing(false)}>
            <label>{t('Address')}<Field value={url} check={isAddress} onSave={(next) => { if (next) updateAttributes({ url: next }); }} onDone={() => setEditing(false)} /></label>
            {FACE.map(({ name, label }) => (
              <label key={name}>{label}<Field value={face[name]} auto={name === 'title'} onSave={(next) => updateAttributes({ [name]: next })} onDone={() => setEditing(false)} /></label>
            ))}
          </Hang>
        )}
      </div>
      <Caption node={node} live={card.live} />
    </NodeViewWrapper>
  );
}

function Field({ value, onSave, onDone, check, auto }: { value: string; onSave: (value: string) => void; onDone: () => void; check?: (value: string) => string | null; auto?: boolean }) {
  const [draft, setDraft] = React.useState(value);
  const save = () => { const text = draft.trim(); if (text !== value && !(text && check?.(text))) onSave(text); };
  return (
    <input
      className="field"
      value={draft}
      autoFocus={auto}
      aria-invalid={draft.trim() && check?.(draft.trim()) ? true : undefined}
      spellCheck={false}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={save}
      onKeyDown={(event) => { if (event.key === 'Enter' && !composing(event)) { event.preventDefault(); save(); onDone(); } }}
    />
  );
}

export const Bookmark = BookmarkNode.extend({ addNodeView: () => ReactNodeViewRenderer(BookmarkView) });

const styleOf = (text: string) => Object.fromEntries(text.split(';').map((rule) => rule.split(':') as [string, string]).map(([name, value]) => [name.replace(/-(\w)/gu, (_, letter: string) => letter.toUpperCase()), value]));

function EmbedView(props: NodeViewProps) {
  const { node, selected, updateAttributes } = props;
  const { src, title, w, h, width } = node.attrs as { src: string; title: string; w: number | null; h: number | null; width: Width };
  const card = useCard(props);
  /** An address nobody lets be framed may still be fine as a card. */
  const take = (address: string): string | null => {
    const known = embedOf(address);
    if (!known && !isFrameable(address)) return t('Needs an https address');
    updateAttributes(known ? { src: known.src, w: known.w, h: known.h } : { src: address, w: null, h: 420 });
    return null;
  };
  /** One that only says what it leads to when it is asked. */
  const look = async (address: string): Promise<string | null> => {
    const player = await api.player(address).catch(() => null);
    if (!player) return t('Cannot be embedded');
    card.become(player);
    return null;
  };
  if (!src) {
    return (
      <NodeViewWrapper className="ed-block ed-card ed-embed" data-selected={selected ? '' : undefined}>
        <AddressField icon={<Icon name="frame" />} placeholder={t('Paste a link to embed')} onCancel={card.drop} onDone={(address) => { if (leadsOn(address)) return look(address); const wrong = take(address); if (!wrong) window.setTimeout(card.leave, 0); return wrong; }} />
      </NodeViewWrapper>
    );
  }
  // A page of the app's own would share its session.
  const safe = isFrameable(src) && URL.parse(src)!.origin !== window.location.origin;
  return (
    <NodeViewWrapper as="figure" className={`ed-block ed-card ed-embed ed-${width}`} data-selected={selected ? '' : undefined}>
      <div className="ed-media" contentEditable={false} onMouseDown={(event) => { if (event.button === 0) { event.preventDefault(); card.select(); } }}>
        {safe
          ? <iframe src={src} title={title || hostOf(src)} style={styleOf(frameStyle({ src, w, h }))} loading="lazy" sandbox={sandbox} allow="autoplay; encrypted-media; fullscreen; picture-in-picture" referrerPolicy="strict-origin-when-cross-origin" />
          : <div className="ed-broken"><p><strong>{t('Cannot be embedded')}</strong> {src}</p></div>}
        {card.live && (
          <Tools>
            <Widths value={width} onChange={(next) => updateAttributes({ width: next })} />
            <Ask label={t('Address@link')} value={src} onSave={(next) => void take(next)} check={(text) => (isFrameable(text) ? null : t('Needs an https address'))} button={(more) => <Button {...more} icon="pencil" label={t('Change address')} />} />
            <Button icon="out" label={t('Open')} onClick={() => window.open(src, '_blank', 'noopener,noreferrer')} />
          </Tools>
        )}
      </div>
      <Caption node={node} live={card.live} />
    </NodeViewWrapper>
  );
}

export const Embed = EmbedNode.extend({ addNodeView: () => ReactNodeViewRenderer(EmbedView) });
