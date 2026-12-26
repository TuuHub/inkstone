// Where a picture comes from: this device, an address, or Unsplash. One panel
// for all three, for the text and for the cover.

import { useInfiniteQuery } from '@tanstack/react-query';
import * as React from 'react';
import { flushSync } from 'react-dom';

import { plain } from '#core/shared/find.ts';
import type { PictureBy } from '#core/shared/model.ts';
import type { Photo } from '#core/shared/outside.ts';
import { t } from '#core/shared/words.ts';
import { ask, NoPhotos } from './answers.ts';
import { api } from './api.ts';
import { usedBefore } from './glimpses.ts';
import { Icon } from '#ui/icons.tsx';
import { useGlimpses, useWorld } from './library.tsx';
import { openSetting } from './settings.ts';
import { isPicture, keepPicture, PICTURES, whyNotSent } from './sync/files.ts';
import { Button, composing, Dialog, say, useLatest } from './ui/ui.tsx';
import { Rich } from './ui/Rich.tsx';
import { Img, inSmall } from './ui/Img.tsx';

const TYPED_MS = 600;
const ADDRESS = /^https?:\/\/[^\s/]+\/\S+$/iu;
const pictures = (list: FileList | undefined | null) => [...(list ?? [])].filter((file) => isPicture(file));

/** About two rows of those used before, until all are asked for. */
const FEW = 8;

/** Opening the panel again shows what it last showed. */
let lastWords = '';

export interface PicturesProps {
  label: string;
  onFiles: (files: File[]) => void;
  onPhoto: (photo: Photo) => void;
  /** One at an address, or one that is in another post already. */
  onAddress: (picture: { src: string; w: number; h: number; alt?: string }) => void;
  onClose: () => void;
  /** Several files at once. */
  many?: boolean;
}

/** For a place that holds one: what was chosen is there once its file is. */
export function OnePicture({ label, onChoose, onClose }: Pick<PicturesProps, 'label' | 'onClose'> & { onChoose: (picture: { src: string; alt: string; by: PictureBy | null }) => void }) {
  return (
    <Pictures
      label={label}
      onClose={onClose}
      onAddress={({ src, alt = '' }) => onChoose({ src, alt, by: null })}
      onPhoto={({ src, alt, by }) => {
        onChoose({ src, alt, by });
        void api.usePhoto(src).catch(() => undefined);
      }}
      onFiles={([file]) => {
        say(t('Uploading'));
        keepPicture(file!).then((src) => onChoose({ src, alt: '', by: null }), (error: unknown) => say(whyNotSent(error), { bad: true }));
      }}
    />
  );
}

export function Pictures({ label, onFiles, onPhoto, onAddress, onClose, many = false }: PicturesProps) {
  const { library } = useWorld();
  const [query, setQuery] = React.useState(lastWords);
  const [words, setWords] = React.useState(lastWords);
  const [over, setOver] = React.useState(false);
  const field = React.useRef<HTMLInputElement>(null);
  const files = React.useRef<HTMLInputElement>(null);
  const scroller = React.useRef<HTMLDivElement>(null);
  const typing = React.useRef(false);
  const timer = React.useRef(0);
  const found = useInfiniteQuery(ask.photos(words));
  const photos = found.data ?? [];
  const trouble = !found.isError ? null : found.error instanceof NoPhotos ? found.error.reason : 'unavailable';
  const used = useUsed(words);
  const more = () => { if (found.hasNextPage && !found.isFetching && !trouble) void found.fetchNextPage(); };
  React.useEffect(() => { lastWords = words; }, [words]);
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
  // What was used before can be searched without a key as well.
  const hint = trouble === 'key' && !used.length && !words ? t('Paste an image address') : t('Search or paste a link');
  const why = trouble === 'key' ? !library.owner ? t('Unsplash search needs a key from the owner') : (
    <Rich
      of="To search Unsplash, {add} an Access Key"
      with={{ add: <button type="button" onClick={() => { leave(); openSetting({ section: 'data', row: 'Access Key' }); }}>{t('add@key')}</button> }}
    />
  ) : trouble === 'limit' ? t('Unsplash limit reached, try later')
    : trouble && <>{t('Cannot reach Unsplash')} <button type="button" onClick={() => void (photos.length ? found.fetchNextPage() : found.refetch())}>{t('Try again')}</button></>;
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
            autoComplete="off" data-1p-ignore=""
            onCompositionStart={() => { typing.current = true; window.clearTimeout(timer.current); }}
            onCompositionEnd={(event) => { typing.current = false; search(event.currentTarget.value); }}
            onChange={(event) => { setQuery(event.target.value); if (!typing.current) search(event.target.value); }}
            onKeyDown={(event) => {
              if (composing(event)) return;
              if (event.key === 'Enter' && address) scroller.current?.querySelector<HTMLElement>('button')?.click();
              else if (event.key === 'Enter') search(query, true);
              else if (event.key === 'ArrowDown') scroller.current?.querySelector<HTMLElement>('.wall button, .pictures-address button')?.focus();
              else if (event.key === 'Escape' && query) {
                setQuery('');
                search('', true);
              } else return;
              event.preventDefault();
            }}
          />
          {found.isFetching && <span className="spinner" role="status" aria-label={t('Searching')} />}
          {upload}
          <Button icon="close" label={t('Close')} onClick={onClose} />
        </div>
        <div ref={scroller} className="pictures-in">
          {address ? <Address src={address} onPick={(picture) => { leave(); onAddress(picture); }} />
            : photos.length || used.length ? (
              <>
                <UsedOnes key={words} all={used} scroller={scroller} onUp={() => field.current?.focus()} onPick={(picture) => { leave(); onAddress(picture); }} />
                {used.length > 0 && photos.length > 0 && <h3 className="pictures-kind">Unsplash</h3>}
                <Wall photos={photos} dim={found.isPlaceholderData} scroller={scroller} onEnd={more} onUp={() => field.current?.focus()} onPick={(photo) => { leave(); onPhoto(photo); }} />
                {why && <p className="pictures-why">{why}</p>}
              </>
            ) : (
              <div className="pictures-blank">
                {why && (
                  <>
                    <p>{t('Drop, paste or upload pictures')}</p>
                    {upload}
                    <p className="pictures-why">{why}</p>
                  </>
                )}
                {found.isSuccess && <p>{t('No results, try English')}</p>}
              </div>
            )}
        </div>
        {over && <p className="pictures-drop">{t('Drop to add')}</p>}
        <input ref={files} type="file" accept={PICTURES} multiple={many} hidden onChange={(event) => { const picked = pictures(event.target.files); event.target.value = ''; take(picked); }} />
      </div>
    </Dialog>
  );
}

/** With these words in what it shows or in the title of its post. */
function useUsed(words: string): Photo[] {
  const { sync } = useWorld();
  const seen = useGlimpses();
  const all = React.useMemo(() => usedBefore(sync.posts, seen), [sync, seen]);
  const asked = plain(words);
  return all.filter(({ alt, title }) => plain(`${alt}\n${title}`).includes(asked))
    .map(({ src, w, h, alt, title, post }) => ({ src, w: w ?? 0, h: h ?? 0, alt, color: 'var(--fill)', by: { name: title || t('Untitled'), url: `/p/${post}` } }));
}

const measured = (src: string) => new Promise<{ w: number; h: number }>((done, fail) => {
  const image = new Image();
  image.onload = () => done({ w: image.naturalWidth, h: image.naturalHeight });
  image.onerror = fail;
  image.src = src;
});

function UsedOnes({ all, scroller, onUp, onPick }: { all: Photo[]; scroller: React.RefObject<HTMLDivElement | null>; onUp: () => void; onPick: (picture: { src: string; w: number; h: number; alt: string }) => void }) {
  const [open, setOpen] = React.useState(false);
  /** Those that no longer open are of no use in a text either. */
  const [bad, setBad] = React.useState<ReadonlySet<string>>(new Set());
  const good = all.filter(({ src }) => !bad.has(src));
  if (!good.length) return null;
  const pick = async ({ src, alt, w, h }: Photo) => {
    const size = w && h ? { w, h } : await measured(src).catch(() => null);
    if (size) onPick({ src, alt, ...size });
    else say(t('Cannot open the picture'), { bad: true });
  };
  return (
    <>
      <h3 className="pictures-kind">{t('Used before')}{good.length > FEW && !open && <button type="button" onClick={() => setOpen(true)}>{t('All {count}', { count: good.length })}</button>}</h3>
      <Wall photos={open ? good : good.slice(0, FEW)} onBad={(src) => setBad((now) => new Set(now).add(src))} scroller={scroller} onUp={onUp} onPick={(photo) => void pick(photo)} />
    </>
  );
}

/** A picture at an address somebody pasted, looked at before it is taken. */
function Address({ src, onPick }: { src: string; onPick: (picture: { src: string; w: number; h: number }) => void }) {
  const [size, setSize] = React.useState<{ src: string; w: number; h: number } | null>(null);
  const [bad, setBad] = React.useState<string | null>(null);
  const good = size?.src === src ? size : null;
  return (
    <div className="pictures-address">
      {bad === src ? <p>{t('Cannot open the picture')}</p>
        : <img src={src} alt="" referrerPolicy="no-referrer" onLoad={({ currentTarget: image }) => setSize({ src, w: image.naturalWidth, h: image.naturalHeight })} onError={() => setBad(src)} />}
      {good && <p>{good.w} × {good.h}<Button kind="main" onClick={() => onPick(good)}>{t('Use')}</Button></p>}
    </div>
  );
}

/** Rows as wide as the panel, every picture whole. */
function Wall({ photos, dim, scroller, onEnd, onUp, onPick, onBad }: {
  photos: Photo[];
  dim?: boolean;
  scroller: React.RefObject<HTMLDivElement | null>;
  onEnd?: () => void;
  onUp: () => void;
  onPick: (photo: Photo) => void;
  onBad?: (src: string) => void;
}) {
  const end = React.useRef<HTMLDivElement>(null);
  const atEnd = useLatest(() => onEnd?.());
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
          <li key={photo.src} style={{ '--ratio': photo.w && photo.h ? photo.w / photo.h : 1.5 } as React.CSSProperties}>
            <button type="button" aria-label={`${photo.alt || t('Picture')}，${photo.by.name}`} style={{ background: photo.color }} onClick={() => onPick(photo)}>
              <Img src={inSmall(photo.src)} alt="" loading="lazy" decoding="async" draggable={false} onError={() => onBad?.(photo.src)} />
            </button>
            <a href={photo.by.url} target="_blank" rel="noreferrer" tabIndex={-1}>{photo.by.name}</a>
          </li>
        ))}
      </ul>
      <div ref={end} />
    </>
  );
}
