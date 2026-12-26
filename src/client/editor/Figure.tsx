import type { NodeViewProps } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer } from '@tiptap/react';
import * as React from 'react';

import { FigureNode } from '#text/nodes.ts';
import type { Width } from '#text/cards.ts';
import { t } from '#core/shared/words.ts';
import { api } from '../api.ts';
import { redraw } from '../board/open.tsx';
import { canCrop, Crop } from '../Crop.tsx';
import { Pictures } from '../Pictures.tsx';
import { isDrawing } from '../sync/files.ts';
import { Button } from '../ui/ui.tsx';
import type { GalleryOptions } from './cards/Gallery.tsx';
import { Alt, Ask, Caption, isAddress, Numbered, State, Tools, useCard, useFile, Widths } from './cards/parts.tsx';
import { Img } from '../ui/Img.tsx';

/** `draws`: whether a drawing may be taken apart on a board, which takes somewhere to keep it. */
type FigureOptions = GalleryOptions & { draws: boolean };

function FigureView(props: NodeViewProps) {
  const { editor, getPos, node, selected, updateAttributes, extension } = props;
  const { src, alt, width, w, h, href } = node.attrs as { src: string; alt: string; width: Width; w: number | null; h: number | null; href: string };
  const { take, keep, onTrouble, draws } = extension.options as FigureOptions;
  const card = useCard(props);
  const file = useFile(src);
  const drawn = draws && card.live && isDrawing(src) && Boolean(file.url);
  const draw = () => redraw(editor, getPos()!, src, keep);
  const [broken, setBroken] = React.useState<string | null>(null);
  const [picking, setPicking] = React.useState<'more' | 'other' | null>(null);
  const [cropping, setCropping] = React.useState(false);
  const one = { src, alt, w, h };
  /** Next to another one, a picture is a gallery. */
  const join = (more: { src: string; alt: string; w: number | null; h: number | null }[]) => card.become({
    type: 'gallery', attrs: { pictures: [one, ...more], width: width === 'full' ? 'full' : 'wide' }, ...(node.content.size ? { content: node.content.toJSON() as object[] } : {}),
  });
  const swap = (next: { src: string; w: number | null; h: number | null; alt?: string }) => updateAttributes({ alt: '', ...next });

  return (
    <NodeViewWrapper as="figure" className={`ed-block ed-card ed-figure ed-${width}`} data-selected={selected ? '' : undefined}>
      <div className="ed-media" contentEditable={false} style={w && h ? { '--w': `${w}px`, '--ratio': w / h } as React.CSSProperties : undefined}>
        {!file.url || broken === file.url
          ? <div className="ed-broken" onMouseDown={card.select}><p><strong>{file.trouble ?? (src ? t('Cannot open the picture') : t('No picture'))}</strong>{file.waiting ? '' : ` ${src}`}</p></div>
          : (
            <Img
              src={file.url}
              alt={alt}
              width={w ?? undefined}
              height={h ?? undefined}
              referrerPolicy="no-referrer"
              draggable={false}
              onError={() => setBroken(file.url)}
              onMouseDown={(event) => { if (event.button === 0) { event.preventDefault(); card.select(); } }}
              onDoubleClick={drawn ? draw : undefined}
            />
          )}
        <State of={file} />
        {card.live && (
          <Tools>
            {drawn && <Button icon="pencil" label={t('Edit board')} onClick={draw} />}
            <Widths value={width} onChange={(next) => updateAttributes({ width: next })} />
            <Numbered {...props} />
            <Alt value={alt} onSave={(next) => updateAttributes({ alt: next })} />
            <Ask label={t('Link')} placeholder={t('Paste a link')} value={href} check={isAddress} onSave={(next) => updateAttributes({ href: next })} button={(more) => <Button {...more} icon="link" label={t('Link')} aria-pressed={Boolean(href)} />} />
            {canCrop(src) && !isDrawing(src) && file.url && <Button icon="crop" label={t('Crop')} onClick={() => setCropping(true)} />}
            <Button icon="swap" label={t('Replace')} onClick={() => setPicking('other')} />
            <Button icon="gallery" label={t('Add pictures')} onClick={() => setPicking('more')} />
          </Tools>
        )}
      </div>
      <Caption node={node} live={card.live} />
      {cropping && <Crop src={src} keep={keep} onClose={() => setCropping(false)} onCut={(cut) => { updateAttributes({ ...cut }); card.select(); }} />}
      {picking && (
        <Pictures
          label={picking === 'more' ? t('Add picture') : t('Replace picture')}
          many={picking === 'more'}
          onClose={() => setPicking(null)}
          onFiles={(files) => void Promise.all(files.map(take)).then((taken) => (picking === 'more' ? join(taken.map((next) => ({ ...next, alt: '' }))) : swap(taken[0]!)), () => onTrouble(t('Cannot open the picture')))}
          onAddress={(next) => (picking === 'more' ? join([{ alt: '', ...next }]) : swap(next))}
          onPhoto={({ src: address, alt: said, w: wide, h: high }) => {
            const next = { src: address, alt: said, w: wide, h: high };
            if (picking === 'more') join([next]);
            else swap(next);
            void api.usePhoto(address).catch(() => undefined);
          }}
        />
      )}
    </NodeViewWrapper>
  );
}

export const Figure = FigureNode.extend<FigureOptions>({
  addOptions: () => ({ take: () => Promise.reject(new Error('nowhere to put it')), keep: () => Promise.reject(new Error('nowhere to put it')), onTrouble: () => undefined, draws: false }),
  addNodeView: () => ReactNodeViewRenderer(FigureView),
});
