import type { NodeViewProps } from '@tiptap/core';
import { NodeViewContent, NodeViewWrapper, ReactNodeViewRenderer } from '@tiptap/react';
import * as React from 'react';

import { aboutFile, nameAt, PAPER_ENDINGS, titleFrom, withName } from '#core/shared/attachments.ts';
import { FILES } from '#core/shared/text/nodes.ts';
import { AudioNode, FileNode, VideoNode, type FileFace, type FileOptions, type Width } from '#text/cards.ts';
import { embedOf, leadsOn } from '#import/embeds.ts';
import { api } from '../../api.ts';
import { musicFromAddress } from '#text/songs.ts';
import { t } from '#core/shared/words.ts';
import { Icon } from '#ui/icons.tsx';
import { Pictures } from '../../Pictures.tsx';
import { Button } from '../../ui/ui.tsx';
import { AddressField, Caption, Numbered, State, Tools, useCard, useFile, Widths } from './parts.tsx';

export interface MediaOptions {
  /** A picture for its face. */
  take: (file: File) => Promise<{ src: string }>;
  /** The film or the sound itself. */
  takeOwn: (file: File) => Promise<{ src: string }>;
  onTrouble: (message: string) => void;
}
const nowhere = () => Promise.reject(new Error('nowhere to put it'));
const options = (): MediaOptions => ({ take: nowhere, takeOwn: nowhere, onTrouble: () => undefined });

function VideoView(props: NodeViewProps) {
  const { node, selected, updateAttributes, extension } = props;
  const { src, poster, w, h, width, loop } = node.attrs as { src: string; poster: string; w: number | null; h: number | null; width: Width; loop: boolean };
  const card = useCard(props);
  const file = useFile(src);
  const still = useFile(poster);
  const [bad, setBad] = React.useState<string | null>(null);
  const [picking, setPicking] = React.useState(false);
  const { take, takeOwn, onTrouble } = extension.options as MediaOptions;
  if (!src) {
    return (
      <NodeViewWrapper className="ed-block ed-card ed-video" data-selected={selected ? '' : undefined}>
        <AddressField
          icon={<Icon name="video" />}
          placeholder={t('Paste a video address')}
          upload={{ accept: 'video/*', onFile: (picked) => void takeOwn(picked).then(updateAttributes, () => onTrouble(t('Cannot open the video'))) }}
          onCancel={card.drop}
          onDone={(address) => {
            const known = embedOf(address);
            if (known) card.become({ type: 'embed', attrs: known });
            else updateAttributes({ src: address });
            return null;
          }}
        />
      </NodeViewWrapper>
    );
  }
  return (
    <NodeViewWrapper as="figure" className={`ed-block ed-card ed-video ed-${width}`} data-selected={selected ? '' : undefined}>
      <div className="ed-media" contentEditable={false}>
        {!file.url || bad === file.url
          ? <div className="ed-broken"><p><strong>{file.trouble ?? t('Cannot play here')}</strong> {file.waiting ? '' : src}</p></div>
          : (
            <video
              // Another one starts over.
              key={`${file.url}:${loop}`}
              src={file.url}
              poster={still.url ?? undefined}
              data-tall={w && h && h > w ? '' : undefined}
              style={w && h ? { aspectRatio: `${w} / ${h}` } : undefined}
              controls={!loop}
              autoPlay={loop}
              loop={loop}
              muted={loop}
              playsInline
              preload="metadata"
              onMouseDown={card.select}
              onLoadedMetadata={({ currentTarget: { videoWidth, videoHeight } }) => {
                // Known at last, for one that came by its address. Not while reading what somebody else wrote.
                if (selected && card.live && !w && videoWidth) updateAttributes({ w: videoWidth, h: videoHeight });
              }}
              onError={() => setBad(file.url)}
            />
          )}
        <State of={file} />
        {card.live && (
          <Tools>
            <Widths value={width} onChange={(next) => updateAttributes({ width: next })} />
            <Numbered {...props} />
            <Button icon="loop" label={t('Loop muted')} aria-pressed={loop} onClick={() => updateAttributes({ loop: !loop })} />
            <Button icon="image" label={t('Change cover')} onClick={() => setPicking(true)} />
          </Tools>
        )}
      </div>
      <Caption node={node} live={card.live} />
      {picking && (
        <Pictures
          label={t('Video cover')}
          onClose={() => setPicking(false)}
          onFiles={([picked]) => void take(picked!).then(({ src: next }) => updateAttributes({ poster: next }))}
          onAddress={({ src: next }) => updateAttributes({ poster: next })}
          onPhoto={(photo) => updateAttributes({ poster: photo.src })}
        />
      )}
    </NodeViewWrapper>
  );
}

export const Video = VideoNode.extend<MediaOptions>({
  addOptions: options,
  addNodeView: () => ReactNodeViewRenderer(VideoView),
});

const clock = (seconds: number) => (Number.isFinite(seconds) ? `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}` : '–:––');

function AudioView(props: NodeViewProps) {
  const { node, selected, updateAttributes, extension } = props;
  const { src, cover } = node.attrs as { src: string; cover: string };
  const card = useCard(props);
  const file = useFile(src);
  const art = useFile(cover);
  const player = React.useRef<HTMLAudioElement>(null);
  const [now, setNow] = React.useState({ at: 0, all: Number.NaN, on: false });
  const [bad, setBad] = React.useState(false);
  const [picking, setPicking] = React.useState(false);
  const look = () => { const { currentTime: at, duration: all, paused } = player.current!; setNow({ at, all, on: !paused }); };
  const { take, takeOwn, onTrouble } = extension.options as MediaOptions;
  if (!src) {
    return (
      <NodeViewWrapper className="ed-block ed-card ed-audio" data-selected={selected ? '' : undefined}>
        <AddressField
          icon={<Icon name="audio" />}
          placeholder={t('Paste an audio address')}
          upload={{ accept: 'audio/*', onFile: (picked) => void takeOwn(picked).then(updateAttributes, () => onTrouble(t('Cannot open the audio'))) }}
          onCancel={card.drop}
          onDone={(address) => {
            const song = musicFromAddress(address);
            const known = embedOf(address);
            if (song) card.become({ type: 'music', attrs: song });
            else if (known) card.become({ type: 'embed', attrs: known });
            else if (leadsOn(address)) {
              return api.player(address).catch(() => null).then((player) => {
                if (player) card.become({ type: 'embed', attrs: player });
                return player ? null : t('Cannot be embedded');
              });
            }
            else updateAttributes({ src: address });
            return null;
          }}
        />
      </NodeViewWrapper>
    );
  }
  return (
    <NodeViewWrapper className="ed-block ed-card ed-audio" data-selected={selected ? '' : undefined}>
      <button
        type="button"
        className="song-art"
        contentEditable={false}
        disabled={!file.url || bad}
        aria-label={now.on ? t('Pause') : t('Play')}
        data-bare={cover ? undefined : ''}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => { if (now.on) player.current!.pause(); else void player.current!.play().catch(() => setBad(true)); }}
      >
        {art.url && <img src={art.url} alt="" referrerPolicy="no-referrer" />}
        <span className="song-play"><Icon name={now.on ? 'pause' : 'play'} /></span>
      </button>
      <div className="ed-audio-text">
        <NodeViewContent className="ed-audio-title" data-empty={node.content.size === 0 ? '' : undefined} data-placeholder={card.live ? t('Title') : ''} />
        <div className="ed-audio-line" contentEditable={false}>
          <input
            type="range"
            min={0}
            max={Number.isFinite(now.all) ? now.all : 1}
            step="any"
            value={now.at}
            aria-label={t('Position')}
            aria-valuetext={clock(now.at)}
            disabled={!Number.isFinite(now.all)}
            style={{ '--at': `${(now.at / (now.all || 1)) * 100 || 0}%` } as React.CSSProperties}
            onChange={(event) => { player.current!.currentTime = Number(event.target.value); look(); }}
          />
          <span>{bad ? t('Cannot open') : file.trouble ?? file.waiting ?? `${clock(now.at)} / ${clock(now.all)}`}</span>
        </div>
      </div>
      {file.url && <audio ref={player} src={file.url} preload="metadata" onLoadedMetadata={look} onDurationChange={look} onTimeUpdate={look} onPlay={look} onPause={look} onEnded={look} onError={() => setBad(true)} />}
      {card.live && <Tools><Button icon="image" label={cover ? t('Change cover') : t('Add cover')} onClick={() => setPicking(true)} />{cover && <Button icon="close" label={t('Remove cover')} onClick={() => updateAttributes({ cover: '' })} />}</Tools>}
      {picking && (
        <Pictures
          label={t('Audio cover')}
          onClose={() => setPicking(false)}
          onFiles={([picked]) => void take(picked!).then(({ src: next }) => updateAttributes({ cover: next }))}
          onAddress={({ src: next }) => updateAttributes({ cover: next })}
          onPhoto={(photo) => updateAttributes({ cover: photo.src })}
        />
      )}
    </NodeViewWrapper>
  );
}

export const Audio = AudioNode.extend<MediaOptions>({
  addOptions: options,
  addNodeView: () => ReactNodeViewRenderer(AudioView),
});

interface PaperOptions { takePaper: (file: File) => Promise<FileFace>; onTrouble: (message: string) => void }

function PaperView(props: NodeViewProps) {
  const { node, selected, extension } = props;
  const face = node.attrs as FileFace;
  const card = useCard(props);
  const file = useFile(face.src);
  const { takePaper, onTrouble } = extension.options as PaperOptions;
  if (!face.src) {
    const fill = (found: FileFace) => {
      const title = titleFrom(found.name);
      card.become({ type: 'file', attrs: found, ...(title ? { content: [{ type: 'text', text: title }] } : {}) });
    };
    return (
      <NodeViewWrapper className="ed-block ed-card ed-paper" data-selected={selected ? '' : undefined}>
        <AddressField
          icon={<Icon name="file" />}
          placeholder={t('Paste a file address')}
          upload={{ accept: PAPER_ENDINGS, onFile: (picked) => void takePaper(picked).then(fill, () => onTrouble(t('Unsupported format'))) }}
          onCancel={card.drop}
          onDone={(address) => { fill({ src: address, name: nameAt(address), size: 0 }); return null; }}
        />
      </NodeViewWrapper>
    );
  }
  return (
    <NodeViewWrapper className="ed-block ed-card ed-paper" data-selected={selected ? '' : undefined}>
      <span className="ed-paper-sign" contentEditable={false} onMouseDown={(event) => { event.preventDefault(); card.select(); }}><Icon name="file" /></span>
      <div className="ed-paper-text">
        <NodeViewContent className="ed-paper-title" data-empty={node.content.size === 0 ? '' : undefined} data-placeholder={card.live ? t('Title') : ''} />
        <span className="ed-paper-about" contentEditable={false} data-bad={file.trouble ? '' : undefined}>{file.trouble ?? file.waiting ?? aboutFile(face)}</span>
      </div>
      {file.url && <a className="button button-icon" contentEditable={false} href={withName(file.url, face.name)} download={face.name} target="_blank" rel="noopener noreferrer" aria-label={t('Download')} data-tip={t('Download')}><Icon name="down-tray" /></a>}
    </NodeViewWrapper>
  );
}

export const Paper = FileNode.extend<PaperOptions & FileOptions>({
  addOptions: () => ({ ...FILES, takePaper: nowhere, onTrouble: () => undefined }),
  addNodeView: () => ReactNodeViewRenderer(PaperView),
});
