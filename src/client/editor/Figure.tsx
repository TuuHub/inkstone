import type { NodeViewProps } from '@tiptap/core';
import { Plugin, TextSelection } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer } from '@tiptap/react';
import * as React from 'react';

import { FigureNode, type FigureWidth } from '../../shared/text/nodes.ts';
import { isLocal, pictureTrouble, pictureUrl, subscribeFiles } from '../sync/files.ts';
import { composing } from '../ui/ui.tsx';
import { insertBlock } from './blocks.ts';

const WIDTHS: { value: FigureWidth; label: string }[] = [
  { value: 'regular', label: '正文宽' },
  { value: 'wide', label: '加宽' },
  { value: 'full', label: '铺满' },
];

function FigureView({ node, editor, getPos, selected, updateAttributes }: NodeViewProps) {
  const { src, alt, width, w, h } = node.attrs as { src: string; alt: string; width: FigureWidth; w: number | null; h: number | null };
  const url = React.useSyncExternalStore(subscribeFiles, () => pictureUrl(src));
  const trouble = React.useSyncExternalStore(subscribeFiles, () => pictureTrouble(src));
  const [broken, setBroken] = React.useState(false);
  React.useEffect(() => setBroken(false), [url]);
  const waiting = isLocal(src);
  const issue = trouble ?? (broken ? '图片打不开' : waiting && !url ? '图片还在另一台设备上，等它连上网传过来' : null);
  const live = editor.isEditable;
  return (
    <NodeViewWrapper as="figure" className={`ed-block ed-figure ed-figure-${width}`} data-selected={selected ? '' : undefined} data-issue={issue ?? undefined}>
      {!url || broken ? (
        <div className="ed-broken" contentEditable={false}><p><strong>{issue}</strong>{waiting ? '' : ` ${src}`}</p></div>
      ) : (
        <div className="ed-picture" contentEditable={false}>
          <img
            src={url}
            alt={alt}
            width={w ?? undefined}
            height={h ?? undefined}
            referrerPolicy="no-referrer"
            draggable={false}
            onError={() => setBroken(true)}
            onMouseDown={(event) => {
              if (event.button !== 0 || !live) return;
              event.preventDefault();
              const pos = getPos();
              if (pos !== undefined) editor.chain().focus().setNodeSelection(pos).run();
            }}
          />
          {waiting && <span className="ed-picture-state">{trouble ?? (navigator.onLine ? '正在上传' : '联网后上传')}</span>}
          {selected && live && (
            <div className="ed-figure-tools">
              {WIDTHS.map((option) => (
                <button key={option.value} type="button" aria-pressed={width === option.value} onMouseDown={(event) => event.preventDefault()} onClick={() => updateAttributes({ width: option.value })}>
                  {option.label}
                </button>
              ))}
              <input
                value={alt}
                placeholder="替代文字：图上是什么"
                aria-label="替代文字：图上是什么"
                onChange={(event) => updateAttributes({ alt: event.target.value })}
                onKeyDown={(event) => {
                  event.stopPropagation();
                  if (!composing(event) && (event.key === 'Enter' || event.key === 'Escape')) editor.commands.focus();
                }}
              />
            </div>
          )}
        </div>
      )}
      <NodeViewContent as={'figcaption' as 'div'} className="ed-caption" data-empty={node.content.size === 0 ? '' : undefined} data-placeholder={live ? '写图注' : ''} />
    </NodeViewWrapper>
  );
}

const pictures = (list: FileList | undefined | null) => [...(list ?? [])].filter((file) => file.type.startsWith('image/'));

export interface FigureOptions {
  /** Takes a picture in; the attributes to show it by. */
  take: (file: File) => Promise<{ src: string; w: number; h: number }>;
  onTrouble: (message: string) => void;
}

export async function insertPictures(view: EditorView, files: File[], { take, onTrouble }: FigureOptions): Promise<void> {
  for (const file of files) {
    try {
      const node = view.state.schema.nodes.figure!.create(await take(file));
      const { tr } = view.state;
      insertBlock(node)({ tr, dispatch: () => undefined } as never);
      view.dispatch(tr);
    } catch {
      onTrouble(`${file.name || '这张图'} 打不开，可能不是浏览器认识的格式`);
    }
  }
}

export const Figure = FigureNode.extend<FigureOptions>({
  addOptions() {
    return { take: () => Promise.reject(new Error('nowhere to put it')), onTrouble: () => undefined };
  },

  addNodeView() {
    return ReactNodeViewRenderer(FigureView);
  },

  addKeyboardShortcuts() {
    return {
      // Enter in a caption leaves the picture; a caption is one line.
      Enter: ({ editor }) => {
        const { $from, empty } = editor.state.selection;
        if (!empty || $from.parent.type !== this.type) return false;
        const after = $from.after();
        return editor.chain().insertContentAt(after, { type: 'paragraph' })
          .command(({ tr }) => { tr.setSelection(TextSelection.create(tr.doc, after + 1)); return true; })
          .scrollIntoView().run();
      },
      Backspace: ({ editor }) => {
        const { $from, empty } = editor.state.selection;
        if (!empty || $from.parent.type !== this.type || $from.parentOffset > 0) return false;
        return editor.commands.setNodeSelection($from.before());
      },
    };
  },

  addProseMirrorPlugins() {
    const { options } = this;
    return [
      new Plugin({
        props: {
          handlePaste(view, event) {
            const files = pictures(event.clipboardData?.files);
            // Word and Pages also put a picture of the text on the clipboard.
            const written = event.clipboardData?.getData('text/html').replace(/<img\b[^>]*>|<meta\b[^>]*>/giu, '').replace(/<[^>]+>/gu, '').trim();
            if (!files.length || written) return false;
            void insertPictures(view, files, options);
            return true;
          },
          handleDrop(view, event, _slice, moved) {
            if (moved) return false;
            const files = pictures(event.dataTransfer?.files);
            if (!files.length) return false;
            event.preventDefault();
            const at = view.posAtCoords({ left: event.clientX, top: event.clientY });
            if (at) view.dispatch(view.state.tr.setSelection(TextSelection.near(view.state.doc.resolve(at.pos))));
            void insertPictures(view, files, options);
            return true;
          },
        },
      }),
    ];
  },
});
