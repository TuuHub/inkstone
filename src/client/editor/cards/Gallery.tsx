import type { NodeViewProps } from '@tiptap/core';
import { NodeViewWrapper, ReactNodeViewRenderer } from '@tiptap/react';
import * as React from 'react';

import { atWidth } from '../../../shared/pictures.ts';
import { GalleryNode, rowsOf, type Picture, type Width } from '../../../shared/text/cards.ts';
import { t } from '../../../shared/words.ts';
import { canCrop, Crop } from '../../Crop.tsx';
import { Pictures } from '../../Pictures.tsx';
import { Button } from '../../ui/ui.tsx';
import { whyNot } from '../../sync/files.ts';
import { api } from '../../api.ts';
import { Alt, Ask, Caption, Numbered, State, Tools, useCard, useFile, Widths } from './parts.tsx';
import { Img } from '../../ui/Img.tsx';

export interface GalleryOptions {
  take: (file: File) => Promise<{ src: string; w: number; h: number }>;
  /** Keeps a picture that was made here. */
  keep: (picture: Blob) => Promise<string>;
  onTrouble: (message: string) => void;
}

/** Where a picture on the move would land: before the one under the pointer or after it. */
interface Move { from: number; x: number; y: number; dx: number; dy: number; at: number; side: 'before' | 'after' }

function Cell({ picture, live, moving, mark, onDown, onAlt, onSaid, onCrop, onRemove, only }: {
  picture: Picture;
  live: boolean;
  moving: boolean;
  mark: 'before' | 'after' | null;
  only: boolean;
  onDown: (event: React.PointerEvent<HTMLElement>) => void;
  onAlt: (alt: string) => void;
  onSaid: (said: string) => void;
  onCrop: () => void;
  onRemove: () => void;
}) {
  const file = useFile(picture.src);
  const [size, setSize] = React.useState<number | null>(null);
  const [bad, setBad] = React.useState<string | null>(null);
  const ratio = picture.w && picture.h ? picture.w / picture.h : size ?? 1.5;
  return (
    <div className="ed-spot" style={{ flex: `${ratio} 1 0` }}>
    <div className="ed-cell" style={{ aspectRatio: String(ratio) }} data-moving={moving || undefined} data-mark={mark ?? undefined}>
      {file.url && bad !== file.url ? (
        <Img
          src={atWidth(file.url, 1200)}
          alt={picture.alt}
          referrerPolicy="no-referrer"
          draggable={false}
          onPointerDown={onDown}
          onLoad={({ currentTarget: { naturalWidth: w, naturalHeight: h } }) => { if (!picture.w && w && h) setSize(w / h); }}
          onError={() => setBad(file.url)}
        />
      ) : <span className="ed-cell-bad" title={picture.src} onPointerDown={onDown}>{file.trouble ?? t('The picture will not open')}</span>}
      <State of={file} />
      {live && (
        <span className="ed-cell-tools" onMouseDown={(event) => { event.preventDefault(); event.stopPropagation(); }}>
          <Alt value={picture.alt} onSave={onAlt} />
          {!picture.said && <Ask label={t('Caption')} value="" onSave={onSaid} button={(props) => <Button {...props} icon="letter" label={t('Caption')} />} />}
          {canCrop(picture.src) && file.url && <Button icon="crop" label={t('Crop')} onClick={onCrop} />}
          {!only && <Button icon="close" label={t('Remove')} onClick={onRemove} />}
        </span>
      )}
    </div>
    {picture.said && (live
      ? <span className="ed-said" onMouseDown={(event) => { event.preventDefault(); event.stopPropagation(); }}><Ask label={t('Caption')} value={picture.said} onSave={onSaid} button={({ ref, ...props }) => <button type="button" ref={ref} {...props}>{picture.said}</button>} /></span>
      : <span className="ed-said">{picture.said}</span>)}
    </div>
  );
}

function GalleryView(props: NodeViewProps) {
  const { node, selected, updateAttributes, extension } = props;
  const { pictures, width } = node.attrs as { pictures: Picture[]; width: Width };
  const { take, keep, onTrouble } = extension.options as GalleryOptions;
  const card = useCard(props);
  const { live } = card;
  const box = React.useRef<HTMLDivElement>(null);
  const [picking, setPicking] = React.useState(false);
  const [cropping, setCropping] = React.useState<Picture | null>(null);
  const [move, setMove] = React.useState<Move | null>(null);
  const [over, setOver] = React.useState(false);
  const latest = React.useRef(pictures);
  React.useLayoutEffect(() => { latest.current = pictures; });
  const set = (next: Picture[]) => updateAttributes({ pictures: next });

  const add = async (files: File[]) => {
    for (const file of files) {
      try {
        const { src, w, h } = await take(file);
        set(latest.current = [...latest.current, { src, alt: '', w, h }]);
      } catch {
        onTrouble(whyNot(file, t('This picture')));
      }
    }
  };

  const lift = (from: number) => (event: React.PointerEvent<HTMLElement>) => {
    if (event.button !== 0 || !live) return;
    event.preventDefault();
    card.select();
    if (pictures.length < 2 || event.pointerType === 'touch') return;
    const [x, y] = [event.clientX, event.clientY];
    const cells = [...box.current!.querySelectorAll<HTMLElement>('.ed-cell')];
    let now: Move | null = null;
    const go = (next: PointerEvent) => {
      const [dx, dy] = [next.clientX - x, next.clientY - y];
      if (!now && Math.hypot(dx, dy) < 5) return;
      const middle = (cell: HTMLElement) => { const r = cell.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, r }; };
      const near = cells.map((cell, index) => ({ index, ...middle(cell) })).sort((a, b) => {
        const out = ({ r }: { r: DOMRect }) => Math.hypot(Math.max(r.left - next.clientX, 0, next.clientX - r.right), Math.max(r.top - next.clientY, 0, next.clientY - r.bottom));
        return out(a) - out(b);
      })[0]!;
      now = { from, x, y, dx, dy, at: near.index, side: next.clientX < near.x ? 'before' : 'after' };
      setMove(now);
    };
    const stop = (commit: boolean) => {
      window.removeEventListener('pointermove', go);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('keydown', escape, true);
      setMove(null);
      if (!commit || !now) return;
      const rest = [...latest.current];
      const [taken] = rest.splice(from, 1);
      const target = now.at + (now.side === 'after' ? 1 : 0);
      rest.splice(target > from ? target - 1 : target, 0, taken!);
      if (rest.some((picture, index) => picture !== latest.current[index])) set(rest);
    };
    const up = () => stop(true);
    const cancel = () => stop(false);
    const escape = (key: KeyboardEvent) => { if (key.key === 'Escape') { key.stopPropagation(); stop(false); } };
    window.addEventListener('pointermove', go);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', escape, true);
  };

  const rows = rowsOf(pictures.map((picture, index) => ({ picture, index })));
  const lifted = move && pictures[move.from];
  return (
    <NodeViewWrapper as="figure" className={`ed-block ed-card ed-gallery ed-${width}`} data-selected={selected ? '' : undefined}>
      <div
        ref={box}
        className="ed-media"
        contentEditable={false}
        data-over={over || undefined}
        onDragOver={(event) => { if (live && event.dataTransfer.types.includes('Files')) { event.preventDefault(); setOver(true); } }}
        onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false); }}
        onDrop={(event) => {
          setOver(false);
          const files = [...event.dataTransfer.files].filter((file) => file.type.startsWith('image/'));
          if (!live || !files.length) return;
          event.preventDefault();
          event.stopPropagation();
          void add(files);
        }}
      >
        {pictures.length === 0 && <div className="ed-broken" data-quiet=""><p>{t('No picture')}</p><Button kind="plain" icon="plus" onClick={() => setPicking(true)}>{t('Add picture')}</Button></div>}
        {rows.map((row, line) => (
          <div key={line} className="ed-row">
            {row.map(({ picture, index }) => (
              <Cell
                key={`${index}:${picture.src}`}
                picture={picture}
                live={live}
                only={pictures.length === 1}
                moving={move?.from === index}
                mark={move && move.at === index && move.from !== index ? move.side : null}
                onDown={lift(index)}
                onAlt={(alt) => set(pictures.map((other, at) => (at === index ? { ...other, alt } : other)))}
                onSaid={(said) => {
                  set(pictures.map((other, at) => { if (at !== index) return other; const { said: _, ...rest } = other; return said ? { ...rest, said } : rest; }));
                  // What was pressed may be gone with the words, and an undo has to reach the text.
                  requestAnimationFrame(card.select);
                }}
                onCrop={() => setCropping(picture)}
                onRemove={() => set(pictures.filter((_, at) => at !== index))}
              />
            ))}
          </div>
        ))}
        {lifted && <Ghost picture={lifted} move={move} />}
        {live && pictures.length > 0 && (
          <Tools>
            <Widths value={width} onChange={(next) => updateAttributes({ width: next })} />
            <Numbered {...props} />
            <Button icon="plus" label={t('Add picture')} onClick={() => setPicking(true)} />
            <Button
              icon="apart"
              label={t('Split into pictures')}
              onClick={() => {
                const caption = node.content.size ? node.content.toJSON() as object[] : null;
                const last = pictures.at(-1)!;
                card.become([
                  ...pictures.map((picture) => {
                    const { src, alt, w, h, said } = picture;
                    const content = said ? [{ type: 'text', text: said }] : picture === last ? caption : null;
                    return { type: 'figure', attrs: { src, alt, w, h, width: 'regular' }, ...(content ? { content } : {}) };
                  }),
                  // What was said of them all, where the last has words of its own.
                  ...(caption && last.said ? [{ type: 'paragraph', content: caption }] : []),
                ]);
              }}
            />
          </Tools>
        )}
      </div>
      <Caption node={node} live={live} />
      {cropping && <Crop src={cropping.src} keep={keep} onClose={() => setCropping(null)} onCut={(cut) => { set(latest.current.map((other) => (other === cropping ? { ...other, ...cut } : other))); card.select(); }} />}
      {picking && (
        <Pictures
          label={t('Add picture')}
          many
          onClose={() => setPicking(false)}
          onFiles={(files) => void add(files)}
          onAddress={({ src, w, h, alt = '' }) => set([...pictures, { src, alt, w, h }])}
          onPhoto={(photo) => {
            set([...pictures, { src: photo.src, alt: photo.alt, w: photo.w, h: photo.h }]);
            void api.usePhoto(photo.src).catch(() => undefined);
          }}
        />
      )}
    </NodeViewWrapper>
  );
}

function Ghost({ picture, move }: { picture: Picture; move: Move }) {
  const { url } = useFile(picture.src);
  return url ? <img className="ed-ghost" src={atWidth(url, 480)} alt="" referrerPolicy="no-referrer" style={{ left: move.x, top: move.y, translate: `calc(${move.dx}px - 50%) calc(${move.dy}px - 50%)` }} /> : null;
}

export const Gallery = GalleryNode.extend<GalleryOptions>({
  addOptions: () => ({ take: () => Promise.reject(new Error('nowhere to put it')), keep: () => Promise.reject(new Error('nowhere to put it')), onTrouble: () => undefined }),
  addNodeView: () => ReactNodeViewRenderer(GalleryView),
});
