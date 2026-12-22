import type { NodeViewProps } from '@tiptap/core';
import { NodeSelection } from '@tiptap/pm/state';
import { NodeViewWrapper, ReactNodeViewRenderer } from '@tiptap/react';
import * as React from 'react';

import type { Song, SongAnswer } from '../../shared/outside.ts';
import { readMusicInput, type SongRef } from '../../shared/text/music-input.ts';
import { MusicNode } from '../../shared/text/nodes.ts';
import { t } from '../../shared/words.ts';
import { api } from '../api.ts';
import { Icon } from '../icons.tsx';
import { Button, composing } from '../ui/ui.tsx';
import { insertBlock } from './blocks.ts';
import { useFloating } from './floating.ts';
import { useHost } from './host.ts';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    music: { insertMusic: (ref?: SongRef) => ReturnType };
  }
}

const SEARCH_DELAY_MS = 220;

// One player for the whole page: starting a song stops the one before it.
const player = new Audio();
const playing = {
  url: '',
  listeners: new Set<() => void>(),
  tell() { for (const listener of this.listeners) listener(); },
};
player.addEventListener('ended', () => { playing.url = ''; playing.tell(); });
player.addEventListener('error', () => { playing.url = ''; playing.tell(); });
const toggle = (url: string) => {
  if (playing.url === url) {
    player.pause();
    playing.url = '';
  } else {
    playing.url = url;
    player.src = url;
    void player.play().catch(() => { playing.url = ''; playing.tell(); });
  }
  playing.tell();
};

function SongCard({ song }: { song: Song }) {
  const on = React.useSyncExternalStore((listener) => { playing.listeners.add(listener); return () => playing.listeners.delete(listener); }, () => playing.url === song.preview && song.preview !== '');
  // A cover that will not load leaves its plain square, not a broken picture.
  const [lost, setLost] = React.useState('');
  return (
    <div className="song" data-playing={on || undefined}>
      <button
        type="button"
        className="song-art"
        disabled={!song.preview}
        aria-label={song.preview ? t(on ? 'Stop {title}' : 'Play {title}', { title: song.title }) : song.title}
        aria-pressed={on}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => toggle(song.preview)}
      >
        {song.artwork && lost !== song.artwork && <img src={song.artwork} alt="" width="52" height="52" referrerPolicy="no-referrer" onError={() => setLost(song.artwork)} />}
        {song.preview && <span className="song-play"><Icon name={on ? 'pause' : 'play'} /></span>}
      </button>
      <span className="song-text">
        <b>{song.title}</b>
        <span>{[song.artist, song.album === song.title ? '' : song.album, song.year].filter(Boolean).join(' · ')}</span>
      </span>
    </div>
  );
}

function SongField({ hasSong, onPick, onLeave }: {
  hasSong: boolean;
  onPick: (ref: SongRef) => void;
  onLeave: (how: 'escape' | 'delete' | 'up' | 'down') => void;
}) {
  const { songSources } = useHost();
  const [value, setValue] = React.useState('');
  const [results, setResults] = React.useState<Song[] | null>(null);
  const [trouble, setTrouble] = React.useState<string | null>(null);
  const [active, setActive] = React.useState(0);
  const input = React.useRef<HTMLInputElement>(null);
  const listId = React.useId();
  React.useEffect(() => input.current?.focus({ preventScroll: true }), []);

  const intent = readMusicInput(value, songSources);
  const query = intent.kind === 'search' ? intent.query : '';
  React.useEffect(() => {
    if (!query) {
      setResults(null);
      return;
    }
    const abort = new AbortController();
    const timer = window.setTimeout(() => {
      api.searchSongs(query, abort.signal).then(
        (songs) => {
          setResults(songs);
          setActive(0);
          setTrouble(songs.length ? null : t('No results, try pasting a link'));
        },
        () => { if (!abort.signal.aborted) setTrouble(navigator.onLine ? t('Apple Music did not answer') : t('Offline, cannot search')); },
      );
    }, SEARCH_DELAY_MS);
    return () => {
      window.clearTimeout(timer);
      abort.abort();
    };
  }, [query]);

  const take = (text: string): boolean => {
    const read = readMusicInput(text, songSources);
    if (read.kind !== 'song') return false;
    onPick(read.ref);
    return true;
  };

  const message = intent.kind === 'error' ? intent.message : query ? trouble : null;
  const open = Boolean(query && results?.length);
  const row = React.useRef<HTMLDivElement>(null);
  const list = useFloating<HTMLUListElement>({ open, context: row.current, watch: results, anchor: () => row.current?.getBoundingClientRect() ?? null });

  return (
    <div className="song-field">
      <div ref={row} className="song-ask" data-bad={message ? '' : undefined}>
        <Icon name="music" />
        <input
          ref={input}
          value={value}
          placeholder={t('Song, or an Apple Music link')}
          aria-label={t('Song, or an Apple Music link')}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-activedescendant={open ? `${listId}-${active}` : undefined}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => {
            setTrouble(null);
            setValue(event.target.value);
          }}
          onPaste={(event) => { if (take(event.clipboardData.getData('text/plain'))) event.preventDefault(); }}
          onKeyDown={(event) => {
            event.stopPropagation();
            if (composing(event)) return;
            const count = open ? results!.length : 0;
            if (event.key === 'Enter') {
              if (!take(value) && count) onPick({ id: results![active]!.id, source: null });
            } else if (event.key === 'ArrowDown') {
              if (count) setActive((index) => (index + 1) % count);
              else if (!value) onLeave('down');
            } else if (event.key === 'ArrowUp') {
              if (count) setActive((index) => (index - 1 + count) % count);
              else if (!value) onLeave('up');
            } else if (event.key === 'Escape') onLeave('escape');
            else if (event.key === 'Backspace' && !value) onLeave('delete');
            else return;
            event.preventDefault();
          }}
        />
        {hasSong && <Button onClick={() => onLeave('escape')}>{t('Cancel')}</Button>}
      </div>
      {message && <p className="song-note" role="status">{message}</p>}
      {open && (
        <ul ref={list} className="menu ed-floating song-results" id={listId} role="listbox" aria-label={t('Songs found')}>
          {results!.map((song, index) => (
            <li
              key={song.id}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={index === active}
              className="row"
              onPointerMove={() => setActive(index)}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onPick({ id: song.id, source: null })}
            >
              <img src={song.artwork} alt="" width="28" height="28" referrerPolicy="no-referrer" />
              <span className="row-label">{song.title}</span>
              <span className="row-hint">{[song.artist, song.album].filter(Boolean).join(' · ')}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

const known = new Map<string, SongAnswer>();

function MusicView({ node, editor, getPos, selected, updateAttributes }: NodeViewProps) {
  const { songSources } = useHost();
  const id = node.attrs.id as string | null;
  const source = node.attrs.source as string | null;
  const name = `${source ?? ''}:${id}`;
  const [changing, setChanging] = React.useState(false);
  const [answer, setAnswer] = React.useState<SongAnswer | null>(known.get(name) ?? null);
  const [attempt, setAttempt] = React.useState(0);

  React.useEffect(() => {
    if (!id) return;
    let current = true;
    setAnswer(known.get(name) ?? null);
    if (known.has(name)) return;
    void api.song(id, source).then((next) => {
      if (next.ok) known.set(name, next);
      if (current) setAnswer(next);
    });
    return () => { current = false; };
  }, [id, source, name, attempt]);

  const stepOut = (side: 'before' | 'after') => {
    const pos = getPos();
    if (pos === undefined) return;
    editor.chain().focus().command(({ tr, dispatch }) => {
      const near = NodeSelection.near(tr.doc.resolve(side === 'after' ? pos + node.nodeSize : pos), side === 'after' ? 1 : -1);
      if (dispatch) tr.setSelection(near).scrollIntoView();
      return true;
    }).run();
  };

  const live = editor.isEditable;
  const asking = live && (changing || (!id && selected));
  let body: React.ReactNode;
  let issue: string | null = null;
  if (asking) {
    body = (
      <SongField
        hasSong={Boolean(id)}
        onPick={(ref) => {
          updateAttributes(ref);
          setChanging(false);
          stepOut('after');
        }}
        onLeave={(how) => {
          setChanging(false);
          if (how === 'up') stepOut('before');
          else if (how === 'down') stepOut('after');
          else if (id) editor.commands.focus();
          else {
            // Nothing was chosen, so the line goes back to being a line.
            const pos = getPos();
            if (pos !== undefined) editor.chain().insertContentAt({ from: pos, to: pos + node.nodeSize }, { type: 'paragraph' }).focus(pos + 1).run();
          }
        }}
      />
    );
  } else if (!id) {
    issue = t('No song chosen');
    body = <button type="button" className="song-empty" onClick={() => setChanging(true)}>{t('Choose a song')}</button>;
  } else if (!answer) {
    // The card's own box, so the answer lands without moving the text below.
    body = <div className="song" aria-hidden="true"><span className="song-art" /><span className="song-text song-ghost"><i /><i /></span></div>;
  } else if (answer.ok) {
    body = <SongCard song={answer.song} />;
  } else {
    const missing = answer.reason === 'missing';
    const from = songSources.find((entry) => entry.key === source)?.label;
    issue = missing ? (from ? t('No song in {source} {id}', { source: from, id }) : t('Not on Apple Music')) : navigator.onLine ? t('{source} did not answer', { source: from ?? 'Apple Music' }) : t('Offline');
    body = (
      <div className="ed-broken" data-quiet={!missing || undefined}>
        <p><strong>{issue}</strong></p>
        {live && (
          <span>
            {!missing && <Button onClick={() => setAttempt((n) => n + 1)}>{t('Try again')}</Button>}
            <Button onClick={() => setChanging(true)}>{t('Change song')}</Button>
          </span>
        )}
      </div>
    );
  }

  return (
    <NodeViewWrapper className="ed-block ed-music" data-selected={selected && !asking ? '' : undefined} data-issue={issue ?? undefined}>
      {body}
      {live && answer?.ok && !asking && <Button className="song-change" onClick={() => setChanging(true)}>{t('Change song')}</Button>}
    </NodeViewWrapper>
  );
}

export const Music = MusicNode.extend({
  addNodeView() {
    return ReactNodeViewRenderer(MusicView);
  },
  addCommands() {
    return { insertMusic: (ref) => insertBlock(this.type.create(ref ?? null)) };
  },
});
