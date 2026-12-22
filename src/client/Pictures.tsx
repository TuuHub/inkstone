// Where a picture comes from: this device, an address, or Unsplash. One panel
// for all three, for the text and for the cover.

import * as React from 'react';
import { flushSync } from 'react-dom';

import type { Photo } from '../shared/outside.ts';
import { atWidth } from '../shared/pictures.ts';
import { t } from '../shared/words.ts';
import { api } from './api.ts';
import { Icon } from './icons.tsx';
import { Button, composing, Dialog, useLatest } from './ui/ui.tsx';
import { Rich } from './ui/Rich.tsx';

const TYPED_MS = 600;
const ADDRESS = /^https?:\/\/[^\s/]+\/\S+$/iu;
const pictures = (list: FileList | undefined | null) => [...(list ?? [])].filter((file) => file.type.startsWith('image/'));

interface Found { photos: Photo[]; page: number; more: boolean; trouble: 'key' | 'limit' | 'unavailable' | null }
/** Opening the panel again shows what it last showed, without asking again. */
const kept = new Map<string, Found>();
let lastWords = '';

function usePhotos(words: string) {
  const [found, setFound] = React.useState<Found | null>(() => kept.get(words) ?? null);
  const [asking, setAsking] = React.useState(false);
  const [tries, setTries] = React.useState(0);
  const asked = React.useRef<AbortController | null>(null);

  const ask = useLatest(async (page: number) => {
    asked.current?.abort();
    const stop = new AbortController();
    asked.current = stop;
    setAsking(true);
    const before = page > 1 ? kept.get(words)?.photos ?? [] : [];
    const answer = await api.photos(words, page, stop.signal).catch(() => ({ ok: false, reason: 'unavailable' }) as const);
    if (stop.signal.aborted) return;
    setAsking(false);
    if (!answer.ok) {
      // What is already here stays, and scrolling does not ask over and over.
      setFound(before.length ? { photos: before, page: page - 1, more: false, trouble: answer.reason } : { photos: [], page: 0, more: false, trouble: answer.reason });
      return;
    }
    const seen = new Set(before.map((photo) => photo.src));
    const next: Found = { photos: [...before, ...answer.photos.filter((photo) => !seen.has(photo.src))], page, more: answer.more, trouble: null };
    kept.set(words, next);
    setFound(next);
  });

  React.useEffect(() => {
    lastWords = words;
    const known = kept.get(words);
    if (known) {
      asked.current?.abort();
      setAsking(false);
      setFound(known);
    } else void ask(1);
  }, [words, tries, ask]);
  React.useEffect(() => () => asked.current?.abort(), []);

  return { found, asking, again: () => setTries((count) => count + 1), more: () => { if (!asking && found?.more) void ask(found.page + 1); } };
}

export interface PicturesProps {
  label: string;
  onFiles: (files: File[]) => void;
  onPhoto: (photo: Photo) => void;
  onAddress: (picture: { src: string; w: number; h: number }) => void;
  onClose: () => void;
  /** Several files at once. */
  many?: boolean;
}

export function Pictures({ label, onFiles, onPhoto, onAddress, onClose, many = false }: PicturesProps) {
  const [query, setQuery] = React.useState(lastWords);
  const [words, setWords] = React.useState(lastWords);
  const [over, setOver] = React.useState(false);
  const field = React.useRef<HTMLInputElement>(null);
  const files = React.useRef<HTMLInputElement>(null);
  const scroller = React.useRef<HTMLDivElement>(null);
  const typing = React.useRef(false);
  const timer = React.useRef(0);
  const { found, asking, again, more } = usePhotos(words);
  const address = ADDRESS.test(query.trim()) ? query.trim() : null;

  const search = (text: string, now = false) => {
    window.clearTimeout(timer.current);
    if (ADDRESS.test(text.trim())) return;
    timer.current = window.setTimeout(() => { setWords(text.trim()); scroller.current?.scrollTo(0, 0); }, now ? 0 : TYPED_MS);
  };
  React.useEffect(() => { field.current?.select(); return () => window.clearTimeout(timer.current); }, []);

  // Gone first, so that the text has the focus back before anything is put in it.
  const leave = () => flushSync(onClose);
  const take = (list: File[]) => { if (list.length) { leave(); onFiles(many ? list : list.slice(0, 1)); } };
  const hint = found?.trouble === 'key' ? t('Paste an image address') : t('Search Unsplash, or paste an image address');
  const nothing = found && !found.photos.length && !found.trouble;
  const upload = <Button icon="upload" kind="plain" onClick={() => files.current?.click()}>{t('Upload')}</Button>;

  return (
    <Dialog label={label} className="dialog-pictures" onClose={onClose}>
      <div
        className="pictures"
        data-over={over || undefined}
        onPaste={(event) => {
          const pasted = pictures(event.clipboardData.files);
          if (!pasted.length) return;
          event.preventDefault();
          take(pasted);
        }}
        onDragOver={(event) => {
          if (!event.dataTransfer.types.includes('Files')) return;
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false); }}
        onDrop={(event) => { event.preventDefault(); setOver(false); take(pictures(event.dataTransfer.files)); }}
      >
        <div className="pictures-top">
          <Icon name="search" />
          <input
            ref={field}
            value={query}
            placeholder={hint}
            aria-label={hint}
            type="search"
            enterKeyHint="search"
            spellCheck={false}
            autoComplete="off"
            onCompositionStart={() => { typing.current = true; window.clearTimeout(timer.current); }}
            onCompositionEnd={(event) => { typing.current = false; search(event.currentTarget.value); }}
            onChange={(event) => { setQuery(event.target.value); if (!typing.current) search(event.target.value); }}
            onKeyDown={(event) => {
              if (composing(event)) return;
              if (event.key === 'Enter' && address) scroller.current?.querySelector<HTMLElement>('button')?.click();
              else if (event.key === 'Enter') search(query, true);
              else if (event.key === 'ArrowDown') scroller.current?.querySelector<HTMLElement>('button')?.focus();
              else if (event.key === 'Escape' && query) {
                setQuery('');
                search('', true);
              } else return;
              event.preventDefault();
            }}
          />
          {asking && <span className="spinner" role="status" aria-label={t('Searching')} />}
          {upload}
          <Button icon="close" label={t('Close')} onClick={onClose} />
        </div>
        <div ref={scroller} className="pictures-in">
          {address ? <Address src={address} onPick={(picture) => { leave(); onAddress(picture); }} />
            : found?.photos.length ? <Wall photos={found.photos} dim={asking && !kept.has(words)} scroller={scroller} onEnd={more} onUp={() => field.current?.focus()} onPick={(photo) => { leave(); onPhoto(photo); }} />
              : (
                <div className="pictures-blank">
                  {found?.trouble && (
                    <>
                      <p>{t('Drop, paste or upload pictures')}</p>
                      {upload}
                    </>
                  )}
                  {found?.trouble === 'key' && (
                    <p className="pictures-why">
                      <Rich
                        of="To search {unsplash}, set {key} on the server"
                        with={{ unsplash: <a href="https://unsplash.com/oauth/applications" target="_blank" rel="noreferrer">Unsplash</a>, key: <code>UNSPLASH_ACCESS_KEY</code> }}
                      />
                    </p>
                  )}
                  {found?.trouble === 'limit' && <p className="pictures-why">{t('Unsplash has had enough for now, try later')}</p>}
                  {found?.trouble === 'unavailable' && <p className="pictures-why">{t('Cannot reach Unsplash')} <button type="button" onClick={again}>{t('Try again')}</button></p>}
                  {nothing && <p>{t('No results, try English')}</p>}
                </div>
              )}
        </div>
        {over && <p className="pictures-drop">{t('Drop to add')}</p>}
        <input ref={files} type="file" accept="image/*" multiple={many} hidden onChange={(event) => { const picked = pictures(event.target.files); event.target.value = ''; take(picked); }} />
      </div>
    </Dialog>
  );
}

/** A picture at an address somebody pasted, looked at before it is taken. */
function Address({ src, onPick }: { src: string; onPick: (picture: { src: string; w: number; h: number }) => void }) {
  const [size, setSize] = React.useState<{ src: string; w: number; h: number } | null>(null);
  const [bad, setBad] = React.useState<string | null>(null);
  const good = size?.src === src ? size : null;
  return (
    <div className="pictures-address">
      {bad === src ? <p>{t('The picture will not open')}</p>
        : <img src={src} alt="" referrerPolicy="no-referrer" onLoad={({ currentTarget: image }) => setSize({ src, w: image.naturalWidth, h: image.naturalHeight })} onError={() => setBad(src)} />}
      {good && <p>{good.w} × {good.h}<Button kind="main" onClick={() => onPick(good)}>{t('Use')}</Button></p>}
    </div>
  );
}

/** Rows as wide as the panel, every picture whole. */
function Wall({ photos, dim, scroller, onEnd, onUp, onPick }: {
  photos: Photo[];
  dim: boolean;
  scroller: React.RefObject<HTMLDivElement | null>;
  onEnd: () => void;
  onUp: () => void;
  onPick: (photo: Photo) => void;
}) {
  const end = React.useRef<HTMLDivElement>(null);
  const atEnd = useLatest(onEnd);
  React.useEffect(() => {
    const watch = new IntersectionObserver(([entry]) => { if (entry!.isIntersecting) atEnd(); }, { root: scroller.current, rootMargin: '500px' });
    watch.observe(end.current!);
    return () => watch.disconnect();
    // Watched anew after each page: an end that never left the view says nothing.
  }, [photos.length, atEnd, scroller]);

  const move = (event: React.KeyboardEvent<HTMLUListElement>) => {
    const all = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('button')];
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    if (at < 0) return;
    const middle = (element: HTMLElement) => element.getBoundingClientRect().left + element.offsetWidth / 2;
    const row = (element: HTMLElement) => Math.round(element.getBoundingClientRect().top);
    const beside = (step: 1 | -1) => {
      const others = all.filter((other) => (step > 0 ? row(other) > row(all[at]!) : row(other) < row(all[at]!)));
      const next = others.length ? row(others.at(step > 0 ? 0 : -1)!) : null;
      return others.filter((other) => row(other) === next).sort((a, b) => Math.abs(middle(a) - middle(all[at]!)) - Math.abs(middle(b) - middle(all[at]!)))[0];
    };
    let to: HTMLElement | undefined;
    if (event.key === 'ArrowRight') to = all[at + 1];
    else if (event.key === 'ArrowLeft') to = all[at - 1];
    else if (event.key === 'ArrowDown') to = beside(1);
    else if (event.key === 'ArrowUp') {
      to = beside(-1);
      if (!to) onUp();
    } else return;
    event.preventDefault();
    to?.focus();
  };

  return (
    <>
      <ul className="wall" data-dim={dim || undefined} onKeyDown={move}>
        {photos.map((photo) => (
          <li key={photo.src} style={{ '--ratio': photo.w / photo.h } as React.CSSProperties}>
            <button type="button" aria-label={`${photo.alt || t('Picture')}，${photo.by.name}`} style={{ background: photo.color }} onClick={() => onPick(photo)}>
              <img src={atWidth(photo.src, 480)} alt="" loading="lazy" decoding="async" draggable={false} />
            </button>
            <a href={photo.by.url} target="_blank" rel="noreferrer" tabIndex={-1}>{photo.by.name}</a>
          </li>
        ))}
      </ul>
      <div ref={end} />
    </>
  );
}
