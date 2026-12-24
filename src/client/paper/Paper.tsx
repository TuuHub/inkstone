// A text on the pages it will have as a PDF, while it is written.

import * as React from 'react';

import type { Post } from '#core/shared/model.ts';
import { t } from '#core/shared/words.ts';
import { useWritten } from '../Preview.tsx';
import { Button, useLatest } from '../ui/ui.tsx';
import type { Laid } from '#typst/browser.ts';

const QUIET_MS = 200;
const load = () => import('./paper.ts');

export function Paper({ post, lang, beside }: { post: Post; lang: string; beside: boolean }) {
  const [laid, setLaid] = React.useState<{ of: Laid; turn: number } | null>(null);
  const [isBad, setBad] = React.useState(false);
  const box = React.useRef<HTMLDivElement>(null);
  const asked = React.useRef(0);

  const lay = useLatest(async () => {
    const turn = ++asked.current;
    try {
      const of = await (await load()).layOut(post.id, lang);
      // Somebody wrote on meanwhile, and those pages are being made.
      if (turn === asked.current) { setLaid({ of, turn }); setBad(false); }
    } catch (error) {
      console.warn('pages', error);
      if (turn === asked.current) setBad(true);
    }
  });
  React.useEffect(() => { setLaid(null); setBad(false); void lay(); return () => { asked.current += 1; }; }, [post.id, lang, lay]);
  useWritten(post, QUIET_MS, () => void lay());

  return (
    <div ref={box} className="preview paper" data-view={beside ? 'beside' : 'page'} tabIndex={0} role="region" aria-label="PDF">
      {laid ? <div className="paper-pages">{laid.of.pages.map((page, index) => <Page key={index} index={index} {...page} turn={laid.turn} of={laid.of.pages.length} />)}</div>
        : !isBad && <i className="spinner" />}
      {isBad && !laid && <div className="preview-bad"><p>{t('The preview did not load')}</p><Button kind="plain" onClick={() => { setBad(false); void lay(); }}>{t('Try again')}</Button></div>}
    </div>
  );
}

/** Drawn once somebody comes near it, and again when it changed or is seen at another size. What was there stays until then. */
function Page({ index, w, h, turn, of }: { index: number; w: number; h: number; turn: number; of: number }) {
  const canvas = React.useRef<HTMLCanvasElement>(null);
  const [isNear, setNear] = React.useState(false);
  const [wide, setWide] = React.useState(0);
  React.useEffect(() => {
    const here = canvas.current!;
    const seen = new IntersectionObserver(([entry]) => setNear(entry!.isIntersecting), { root: here.closest('.paper'), rootMargin: '600px' });
    const sized = new ResizeObserver(([entry]) => setWide(Math.round(entry!.contentRect.width)));
    seen.observe(here);
    sized.observe(here);
    return () => { seen.disconnect(); sized.disconnect(); };
  }, []);
  React.useEffect(() => {
    if (!isNear || !wide) return;
    let current = true;
    const timer = window.setTimeout(() => void load().then(({ drawPage }) => drawPage(index, wide / w * Math.min(window.devicePixelRatio, 3))).then((drawn) => {
      const here = canvas.current;
      if (!drawn || !here || !current) { drawn?.close(); return; }
      here.width = drawn.width;
      here.height = drawn.height;
      here.getContext('bitmaprenderer')!.transferFromImageBitmap(drawn);
    }).catch((error: unknown) => console.warn('page', error)));
    return () => { current = false; window.clearTimeout(timer); };
  }, [index, isNear, wide, w, turn]);
  return <canvas ref={canvas} role="img" aria-label={t('Page {n} of {all}', { n: index + 1, all: of })} style={{ aspectRatio: `${w} / ${h}` }} />;
}
