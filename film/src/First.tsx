// The first window: a post is written, put out, and is a page of one's own site.

import type { CSSProperties } from 'react';
import { Img, staticFile } from 'remotion';

import { Header, Sidebar } from './Shell.tsx';
import { along, mix, pop, settle, T, typed } from './lib.ts';
import { At, Avatar, Icon, type IconName, Ring } from './parts.tsx';
import { useNight } from './theme.ts';

const LEAD = 'Some words are only for you. Some are for the world.';
const MORE = 'Inkstone is one home for both.';
const SLASH: [IconName, string][] = [['image', 'Image'], ['task', 'To-do list'], ['block', 'Board'], ['code', 'Code'], ['quote', 'Quote']];
/** How far the picture pushes down what is under it. */
const PICTURE = 300;

export function First({ t }: { t: number }) {
  const night = useNight();
  /** The app gathers round the title. */
  const here = along(t, T.assemble, T.assemble + 1.3);
  /** The window of the app becomes a page of a site. */
  const out = along(t, T.morph, T.morph + 1.5);
  const app = here * (1 - along(t, T.morph, T.morph + 0.6));
  const site = along(t, T.morph + 0.7, T.morph + 1.6, settle);
  const picture = pop(t, T.picture, 0.65, 0.82);
  const title = typed(T.title.text, t, T.title.from, T.title.to);
  const lead = typed(`${LEAD} `, t, T.body.from, T.body.from + 1);
  const more = typed(MORE, t, T.body.from + 1, T.body.to);
  const blink = Math.floor(t * 1.8) % 2 === 0;
  const typingTitle = t > T.title.from - 0.6 && t < T.assemble + 0.5;

  const live = t >= T.live;
  const press = along(t, T.publishGo - 0.06, T.publishGo + 0.04) * (1 - along(t, T.publishGo + 0.08, T.publishGo + 0.3));
  const pop1 = pop(t, T.publishOpen, 0.42, 0.74) * (1 - along(t, T.live - 0.2, T.live + 0.15));

  /** Of a thing that stands so in the app and so on the site. */
  const move = (from: number, to: number) => mix(from, to, out);
  /** The paper comes under the title, and the title turns from light to ink on it. */
  const paper = along(t, T.assemble, T.assemble + 0.55);
  const inked = along(t, T.assemble + 0.12, T.assemble + 0.5) * 100;
  const ink = `color-mix(in oklab, var(--ink) ${inked}%, var(--say))`;
  const quiet = `color-mix(in oklab, var(--ink) ${inked}%, #8a8f98)`;
  const cut = Math.max(0, T.title.text.indexOf('editor'));
  const intro = pop(t, T.title.from - 0.35, 0.55, 0.7) * (1 - along(t, T.assemble - 0.35, T.assemble));
  const slash = t >= T.slash && t < T.picture ? along(t, T.slash, T.slash + 0.25, settle) : 0;
  const chosen = Math.max(0, Math.min(1, Math.floor((t - T.slash - 0.3) / 0.22)));

  return (
    <div className="window" style={{ background: `color-mix(in oklab, color-mix(in oklab, var(--page) ${out * 100}%, var(--ground)) ${paper * 100}%, transparent)`, borderRadius: 14, boxShadow: `0 50px 140px light-dark(rgb(0 0 0 / ${0.17 * here}), rgb(0 0 0 / ${0.7 * here}))`, ...(here < 0.001 ? { overflow: 'visible' } : {}) }}>
      <div className="edge" style={{ opacity: here, zIndex: 20 }} />
      {intro > 0.01 && (
        <div className="panel" style={{ position: 'absolute', left: 439, top: 66, height: 22, padding: '0 9px 0 7px', borderRadius: 11, display: 'flex', alignItems: 'center', gap: 5, font: '500 9.5px/14px var(--sans)', opacity: Math.min(1, intro * 1.4), transform: `translateY(${(1 - intro) * 7}px)` }}>
          <Ring size={10} colour="var(--say)" />
          Introducing Inkstone
          <span style={{ color: 'var(--say-2)' }}>→</span>
        </div>
      )}
      {/* The page of the app, which grows over the whole window. */}
      <div className="sheet" style={{ left: move(249, 0), top: move(9, 0), width: move(1022, 1280), height: move(782, 800), borderRadius: move(12, 0), opacity: along(t, T.assemble + 0.1, T.assemble + 0.9) }} />
      {app > 0.001 && (
        <div style={{ position: 'absolute', inset: 0, opacity: app }}>
          <div style={{ position: 'absolute', inset: 0, transform: `translateX(${(1 - here) * -46 - out * 120}px)` }}><Sidebar /></div>
          <div style={{ position: 'absolute', inset: 0, transform: `translateY(${(1 - here) * -20 - out * 30}px)` }}>
            <Header publish={(
              <At x={1170} y={17} w={86} h={32} className="press" style={{ transform: `scale(${1 - press * 0.05})`, background: live ? 'transparent' : undefined, gap: 7 }}>
                {live ? <span style={{ width: 16, height: 16, borderRadius: 9, background: 'var(--green)', color: '#fff', display: 'grid', placeItems: 'center', transform: `scale(${pop(t, T.live, 0.4, 0.55)})` }}><Icon name="check" small /></span> : null}
                {live ? 'Live' : 'Publish'}
              </At>
            )} />
          </div>
        </div>
      )}

      {/* The head of the site. */}
      {site > 0 && (
        <div style={{ position: 'absolute', inset: 0, opacity: site, transform: `translateY(${(1 - site) * -18}px)` }}>
          <div style={{ position: 'absolute', left: 0, top: 0, width: 1280, height: 50, borderBottom: '1px solid var(--line)', background: 'var(--ground)' }} />
          {[0, 1, 2].map((i) => <At key={i} x={20 + i * 20} y={19} w={12} h={12} style={{ borderRadius: 6, background: 'var(--line-2)' }} />)}
          <At x={420} y={10} w={440} h={30} style={{ justifyContent: 'center', borderRadius: 9, background: 'var(--page)', boxShadow: 'var(--shadow-edge)', color: 'var(--ink-2)', font: 'var(--font-ui)' }}><Icon name="lock" small />yourname.com/your-next-editor</At>
          <At x={200} y={82} style={{ font: '720 19px/28px var(--sans)', letterSpacing: '-0.015em' }}>Your Name</At>
          <At x={920} y={86} w={160} style={{ justifyContent: 'flex-end', gap: 26, color: 'var(--ink-2)' }}><span>Writing</span><span>About</span></At>
          <div style={{ position: 'absolute', left: 200, top: 124, width: 880, height: 1, background: 'var(--line)' }} />
        </div>
      )}

      {/* The title: the one thing that is there from the first moment to the last. */}
      <div className="words title" style={{ left: move(440, 200), top: move(99, 162), fontSize: move(28, 46), lineHeight: '36px', whiteSpace: 'nowrap', color: ink, opacity: 1 - along(t, T.morph + 0.2, T.morph + 0.6), filter: `blur(${along(t, T.morph + 0.2, T.morph + 0.6) * 5}px)` }}>
        {title.slice(0, cut)}
        <span style={{ color: quiet }}>{title.slice(cut)}</span>
        {typingTitle && <span className="caret" style={{ '--caret': ink, opacity: t < T.title.to && t > T.title.from ? 1 : Number(blink) } as CSSProperties} />}
      </div>
      <div className="words" style={{ left: move(440, 200), top: move(99, 162), fontFamily: 'var(--sans)', fontWeight: 740, fontSize: move(30, 50), lineHeight: '36px', letterSpacing: '-0.032em', whiteSpace: 'nowrap', opacity: along(t, T.morph + 0.45, T.morph + 0.95), filter: `blur(${(1 - along(t, T.morph + 0.45, T.morph + 0.95)) * 5}px)` }}>
        {T.title.text}
      </div>

      <div style={{ opacity: along(t, T.assemble + 0.7, T.assemble + 1.4) * (1 - out) }}>
        <At x={move(440, 200)} y={move(146, 214)} className="chip"><Avatar who="ada" size={16} />Ada</At>
        <At x={move(515, 275)} y={move(146, 214)} className="chip">
          <span style={{ width: 10, height: 10, borderRadius: 5, border: '2px solid var(--green)' }} />
          Ready
        </At>
      </div>
      <At x={200} y={214} style={{ opacity: site, color: 'var(--ink-3)', font: 'var(--font-row)' }}>Your Name · January 1 · 3 min read</At>

      <p className="words prose" style={{ left: move(440, 200), top: move(198, 258), width: move(632, 880), fontSize: move(16, 19), lineHeight: `${move(28, 32)}px` }}>
        {lead}
        {more}
        {t >= T.body.from - 0.5 && t < T.slash - 0.1 && <span className="caret" style={{ opacity: t < T.body.to ? 1 : Number(blink) }} />}
      </p>

      {picture > 0 && (
        <div style={{ position: 'absolute', left: move(440, 200), top: move(270, 308), width: move(632, 880), height: move(PICTURE - 18, 262), borderRadius: 10, overflow: 'hidden', mixBlendMode: night ? 'screen' : 'multiply', opacity: Math.min(1, picture * 1.4), transform: `translateY(${(1 - picture) * 26}px) scale(${0.97 + picture * 0.03})` }}>
          <Img src={staticFile('hill-2400.webp')} style={{ width: '100%', height: '100%', objectFit: 'cover', filter: night ? 'invert(1) grayscale(1) contrast(1.12) brightness(0.9)' : 'grayscale(1) contrast(1.08)', objectPosition: `${mix(78, 62, along(t, T.picture, T.gather))}% 56%`, transform: `scale(${mix(1.14, 1.02, along(t, T.picture, T.gather + 1))})`, transformOrigin: '70% 55%' }} />
        </div>
      )}

      <div style={{ opacity: Math.min(1, picture) }}>
        <h2 className="words" style={{ left: move(440, 200), top: move(270 + PICTURE + 10, 600), font: '650 21px/30px var(--sans)' }}>Start anywhere</h2>
        <p className="words prose" style={{ left: move(440, 200), top: move(270 + PICTURE + 52, 644), width: move(632, 880), fontSize: move(16, 19) }}>Press / for pictures, tables, code and more. Markdown works too.</p>
      </div>
      {t >= T.slash - 0.1 && t < T.picture && (
        <>
          <p className="words prose" style={{ left: 440, top: 270, color: 'var(--ink)' }}>{t > T.slash ? '/' : ''}<span className="caret" style={{ opacity: Number(blink) }} /></p>
          <div className="float" style={{ left: 440, top: 302, width: 230, height: 180, padding: 6, opacity: slash, transform: `translateY(${(1 - slash) * -8}px) scale(${0.96 + slash * 0.04})`, transformOrigin: 'top left' }}>
            {SLASH.map(([icon, name], i) => (
              <At key={name} x={6} y={6 + i * 33.5} w={218} h={32} style={{ padding: '0 10px', borderRadius: 8, background: i === chosen && t < T.slash + 0.4 ? 'var(--hover)' : i === 0 && t >= T.slash + 0.4 ? 'var(--press)' : 'transparent' }}><Icon name={icon} />{name}</At>
            ))}
          </div>
        </>
      )}

      {pop1 > 0.01 && (
        <div className="float" style={{ left: 936, top: 56, width: 320, height: 132, opacity: Math.min(1, pop1 * 1.3), transform: `scale(${0.9 + pop1 * 0.1})`, transformOrigin: '92% 0' }}>
          <At x={16} y={14} style={{ fontWeight: 550, font: 'var(--font-ui)' }}>yourname.com/your-next-editor</At>
          <At x={16} y={46} style={{ color: 'var(--ink-2)', font: 'var(--font-ui)' }}>Everyone can read it</At>
          <At x={16} y={86} w={88} className="press" style={{ background: 'var(--hover)' }}>Schedule</At>
          <At x={216} y={86} w={88} className="press solid" style={{ transform: `scale(${1 - press * 0.07})` }}>Publish</At>
        </div>
      )}
    </div>
  );
}
