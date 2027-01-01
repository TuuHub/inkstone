// What lies over the plane and does not move with the camera: the ink, the words
// that are said, the hands, and the end.

import { noise2D } from './noise.ts';
import { onScreen, type Camera } from './camera.ts';
import { along, clamp, during, glide, mix, pop, settle, soft, T, typed } from './lib.ts';
import { Icon, type IconName, PEOPLE, type Person } from './parts.tsx';
import { pencil } from './strokes.ts';
import { inBoard, inFirst, inSecond } from './world.ts';

type Spot = [number, number];

// --- Ink ----------------------------------------------------------------------------

/** The edge of a spot of ink: round, and not quite. */
function blot(x: number, y: number, r: number, rough: number, seed: number): string {
  const n = 72;
  const points = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    const k = 1 + rough * noise2D(seed, Math.cos(a) * 1.7, Math.sin(a) * 1.7) + rough * 0.5 * noise2D(seed + 9, Math.cos(a) * 6, Math.sin(a) * 6);
    return `${(x + Math.cos(a) * r * k).toFixed(1)} ${(y + Math.sin(a) * r * k).toFixed(1)}`;
  });
  return `M${points.join('L')}Z`;
}

export function Drop({ t, camera }: { t: number; camera: Camera }) {
  if (t > T.title.from + 0.05) return null;
  const [x, y] = onScreen(camera, inFirst(442, 117));
  const fall = clamp((t - 0.25) / (T.drop - 0.25));
  const dy = y - (1 - fall * fall) * 760;
  const landed = t >= T.drop;
  const bloom = along(t, T.drop, T.drop + 0.32, settle);
  /** The spot draws itself up into the caret. */
  const up = along(t, T.drop + 0.55, T.title.from, soft);
  const w = mix(68, 2 * camera.z, up);
  const h = mix(68, 30.8 * camera.z, up);
  return (
    <svg width="1920" height="1080" style={{ position: 'absolute', inset: 0, filter: 'drop-shadow(0 0 18px rgb(255 255 255 / 0.35))' }}>
      {!landed && t > 0.25 && <path fill="#fff" d={`M${x} ${dy - 22 - fall * 66}C${x + 3} ${dy - 20 - fall * 20} ${x + 17} ${dy - 12} ${x + 17} ${dy}a17 17 0 1 1 -34 0c0 -12 14 -20 ${17 - 3} ${-22 - fall * 66}Z`} />}
      {[0, 0.16, 0.34].map((late, i) => {
        const p = clamp((t - T.drop - late) / 1.5);
        return p > 0 && p < 1 ? <circle key={late} cx={x} cy={y} r={30 + settle(p) * (520 - i * 100)} fill="none" stroke="#fff" strokeWidth={2.4 - i * 0.6} opacity={(1 - p) ** 2 * 0.5} /> : null;
      })}
      {landed && up < 0.02 && <path d={blot(x, y, 34 * bloom, 0.17, 3)} fill="#fff" />}
      {landed && up < 0.5 && Array.from({ length: 9 }, (_, i) => {
        const a = i * 2.4 + 0.5;
        const far = 40 + (i % 3) * 22;
        return <circle key={a} cx={x + Math.cos(a) * far * bloom} cy={y + Math.sin(a) * far * bloom} r={(3.6 - (i % 3)) * (1 - up * 2)} fill="#fff" />;
      })}
      {up >= 0.02 && <rect x={x - w / 2} y={y - h / 2} width={w} height={h} rx={w / 2} fill="#fff" />}
    </svg>
  );
}

// --- What is said -------------------------------------------------------------------

interface Line { from: number; to: number; tag: string; text: string; under: string }
const SAID: Line[] = [
  { from: 6.4, to: 9.9, tag: 'Editor', text: 'Write.', under: 'A home for everything you write' },
  { from: 13.5, to: 16.9, tag: 'Publishing', text: 'Press Publish. It’s on your blog.', under: 'Astro · Hugo · Hexo · Next.js · Ghost' },
  { from: 18.2, to: 23.9, tag: 'Knowledge base', text: 'Everything you know, connected.', under: 'Pages inside pages · Links both ways · Instant search' },
  { from: 25.6, to: 33.2, tag: 'Board', text: 'Think on a Board.', under: 'Draw by hand, together with people and agents' },
  { from: 34.9, to: 43.1, tag: 'Editing modes', text: 'Write your way.', under: '' },
  { from: 44.0, to: 52.3, tag: 'Collaboration', text: 'Better together.', under: 'Bring your friends. Let Claude or ChatGPT in.' },
];

export function Said({ t }: { t: number }) {
  return (
    <>
      {SAID.map(({ from, to, tag, text, under }, n) => {
        if (t < from - 0.1 || t > to + 0.1) return null;
        const out = along(t, to - 0.45, to);
        const chips = under.includes(' · ') ? under.split(' · ') : null;
        const label = along(t, from, from + 0.6, settle);
        return (
          <div key={from} style={{ opacity: 1 - out, transform: `translateY(${-out * 14}px)`, filter: out > 0 ? `blur(${out * 8}px)` : undefined }}>
            <div style={{ position: 'absolute', left: 0, top: 0, width: 1920, height: 300, background: 'linear-gradient(rgb(8 9 10 / 0.86) 45%, rgb(8 9 10 / 0))', opacity: along(t, from - 0.1, from + 0.4) }} />
            <div className="eyebrow" style={{ position: 'absolute', left: 0, right: 0, top: 46, display: 'flex', justifyContent: 'center', gap: 16, opacity: label, transform: `translateY(${(1 - label) * 10}px)` }}>
              <span style={{ color: '#62666d' }}>{`0${n + 1}`}</span>
              <span style={{ color: '#d0d6e0' }}>{tag}</span>
            </div>
            <div className="say" style={{ top: 82, fontSize: 82, lineHeight: '100px' }}>
              {text.split(' ').map((word, i) => {
                const p = along(t, from + 0.08 + i * 0.065, from + 0.8 + i * 0.065, settle);
                return <span key={word} className="fade" style={{ display: 'inline-block', margin: '0 0.11em', opacity: p, transform: `translateY(${(1 - p) * 26}px)`, filter: p < 1 ? `blur(${(1 - p) * 10}px)` : undefined }}>{word}</span>;
              })}
            </div>
            {chips ? (
              <div style={{ position: 'absolute', left: 0, right: 0, top: 198, display: 'flex', justifyContent: 'center', gap: 10 }}>
                {chips.map((chip, i) => {
                  const p = along(t, from + 0.55 + i * 0.07, from + 1.05 + i * 0.07, settle);
                  return <div key={chip} className="panel" style={{ padding: '6px 16px', font: '450 19px/26px var(--sans)', opacity: p, transform: `translateY(${(1 - p) * 12}px)` }}>{chip}</div>;
                })}
              </div>
            ) : (
              <div className="say-under" style={{ top: 196, opacity: along(t, from + 0.55, from + 1.15), transform: `translateY(${(1 - along(t, from + 0.55, from + 1.25, settle)) * 12}px)` }}>{under}</div>
            )}
          </div>
        );
      })}
    </>
  );
}

/** The three ways of writing, and which one it is. */
export function Ways({ t }: { t: number }) {
  const shown = during(t, 35.1, 43.1, 0.5);
  if (shown <= 0) return null;
  const at = along(t, T.markdown, T.markdown + 0.45, settle) + along(t, T.source, T.source + 0.45, settle) - 2 * along(t, T.rich, T.rich + 0.45, settle);
  return (
    <div className="panel" style={{ position: 'absolute', left: 960 - 381, top: 194, width: 762, height: 56, borderRadius: 12, opacity: shown, transform: `translateY(${(1 - shown) * 14}px)` }}>
      <div style={{ position: 'absolute', left: 5 + at * 250.67, top: 5, width: 250.67, height: 46, borderRadius: 8, background: '#23252a', boxShadow: 'inset 0 0 0 1px #3e3e44' }} />
      {['Rich text', 'Markdown, like Typora', 'Pure source'].map((name, i) => (
        <div key={name} style={{ position: 'absolute', left: 5 + i * 250.67, top: 5, width: 250.67, height: 46, display: 'grid', placeItems: 'center', font: '500 20px/28px var(--sans)', color: Math.abs(at - i) < 0.5 ? '#f7f8f8' : '#8a8f98' }}>{name}</div>
      ))}
    </div>
  );
}

// --- Search -------------------------------------------------------------------------

const FOUND: { icon: IconName; name: string; where: string; words: string }[] = [
  { icon: 'book', name: 'Walden', where: 'Reading', words: '…I went to the woods because I wished to live deliberately' },
  { icon: 'posts', name: 'Four books I read again', where: 'Posts', words: '…the third is Walden, which I copied from' },
  { icon: 'calendar', name: 'Snow', where: 'Diary', words: '…read Walden by the window until the light went' },
];

const marked = (text: string, word: string) => text.split(new RegExp(`(${word})`, 'iu')).map((part, i) => (i % 2 ? <mark key={`${part}${i * 7}`} style={{ background: 'rgb(255 255 255 / 0.16)', color: 'inherit', borderRadius: 3 }}>{part}</mark> : part));

export function Search({ t }: { t: number }) {
  const { open, from, to, close } = T.search;
  const p = pop(t, open, 0.45, 0.8) * (1 - along(t, close, close + 0.35));
  if (p <= 0.005) return null;
  const word = typed('walden', t, from, to);
  return (
    <div className="float" style={{ left: 530, top: 380, width: 860, height: 420, borderRadius: 24, opacity: Math.min(1, p), transform: `scale(${0.92 + p * 0.08})`, boxShadow: '0 0 0 1px rgb(255 255 255 / 0.18), 0 50px 130px rgb(0 0 0 / 0.75)' }}>
      <div style={{ position: 'absolute', left: 32, top: 26, display: 'flex', alignItems: 'center', gap: 18, font: '450 30px/40px var(--sans)' }}>
        <span style={{ zoom: 1.7, display: 'flex', color: 'var(--ink-3)' }}><Icon name="search" /></span>
        <span>
          {word}
          <span className="caret" />
        </span>
      </div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 92, height: 1, background: 'var(--line)' }} />
      {FOUND.map(({ icon, name, where, words }, i) => {
        const q = along(t, from + 0.35 + i * 0.13, from + 0.85 + i * 0.13, settle);
        return (
          <div key={name} style={{ position: 'absolute', left: 14, right: 14, top: 106 + i * 100, height: 92, borderRadius: 14, background: i === 0 ? 'var(--hover)' : 'transparent', opacity: q, transform: `translateY(${(1 - q) * 14}px)` }}>
            <span style={{ position: 'absolute', left: 20, top: 22, zoom: 1.5, display: 'flex', color: 'var(--ink-2)' }}><Icon name={icon} /></span>
            <div style={{ position: 'absolute', left: 70, top: 14, font: '600 24px/32px var(--sans)' }}>{marked(name, word.length > 2 ? word : '\u0000')}</div>
            <div style={{ position: 'absolute', left: 70, top: 50, font: '450 19px/28px var(--sans)', color: 'var(--ink-2)', whiteSpace: 'nowrap' }}>{marked(words, word.length > 2 ? word : '\u0000')}</div>
            <div style={{ position: 'absolute', right: 22, top: 18, font: '450 18px/24px var(--sans)', color: 'var(--ink-3)' }}>{where}</div>
          </div>
        );
      })}
    </div>
  );
}

// --- Hands --------------------------------------------------------------------------

interface Stop { t: number; at: (camera: Camera) => Spot }

/** On its way from stop to stop, in a slight bow, as a hand goes. */
function walk(t: number, camera: Camera, stops: Stop[]): Spot {
  const next = stops.findIndex((s) => s.t > t);
  if (next === -1) return stops.at(-1)!.at(camera);
  if (next === 0) return stops[0]!.at(camera);
  const [a, b] = [stops[next - 1]!, stops[next]!];
  const u = soft(clamp((t - a.t) / (b.t - a.t)));
  const [ax, ay] = a.at(camera);
  const [bx, by] = b.at(camera);
  const bow = Math.sin(u * Math.PI) * 0.07;
  return [mix(ax, bx, u) - (by - ay) * bow, mix(ay, by, u) + (bx - ax) * bow];
}

const first = (x: number, y: number) => (camera: Camera) => onScreen(camera, inFirst(x, y));
const second = (x: number, y: number) => (camera: Camera) => onScreen(camera, inSecond(x, y));
const board = (x: number, y: number) => (camera: Camera) => onScreen(camera, inBoard(x, y));
const screen = (x: number, y: number) => (): Spot => [x, y];

const HANDS: { from: number; to: number; stops: Stop[]; clicks: number[] }[] = [
  { from: 9.7, to: 12.9, clicks: [T.publishOpen, T.publishGo], stops: [{ t: 9.7, at: screen(1180, 900) }, { t: 10.72, at: first(1213, 36) }, { t: 11.0, at: first(1213, 36) }, { t: 11.85, at: first(1196, 160) }, { t: 12.2, at: first(1196, 160) }, { t: 12.9, at: first(1150, 300) }] },
  { from: 35.2, to: 42.4, clicks: [T.markdown, T.source, T.rich], stops: [{ t: 35.2, at: screen(1180, 520) }, { t: 35.9, at: screen(985, 226) }, { t: 37.9, at: screen(1015, 232) }, { t: 38.5, at: screen(1232, 226) }, { t: 40.6, at: screen(1240, 236) }, { t: 41.3, at: screen(722, 226) }, { t: 42.4, at: screen(760, 320) }] },
  { from: 48.6, to: 50.7, clicks: [T.accept], stops: [{ t: 48.6, at: screen(1750, 1000) }, { t: 49.7, at: second(1143, 336) }, { t: 50.1, at: second(1143, 336) }, { t: 50.7, at: second(1210, 420) }] },
];

const NIB = 'M0 0 L0 27 L7.2 20.4 L11.6 30.4 L16.4 28.3 L12 18.6 L21.6 18 Z';

function Arrow({ x, y, colour, press, o }: { x: number; y: number; colour: string; press: number; o: number }) {
  return (
    <svg width="48" height="56" viewBox="-4 -4 30 38" style={{ position: 'absolute', left: x - 5, top: y - 5, opacity: o, transform: `scale(${1 - press * 0.14})`, transformOrigin: '5px 5px', filter: 'drop-shadow(0 3px 5px rgb(0 0 0 / 0.22))' }}>
      <path d={NIB} fill={colour} stroke="#fff" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  );
}

function Named({ x, y, who, o }: { x: number; y: number; who: Person; o: number }) {
  return (
    <div style={{ opacity: o }}>
      <Arrow x={x} y={y} colour={PEOPLE[who].colour} press={0} o={1} />
      <div style={{ position: 'absolute', left: x + 26, top: y + 34, padding: '4px 14px', borderRadius: '6px 16px 16px 16px', background: PEOPLE[who].colour, color: '#fff', font: '600 20px/28px var(--sans)' }}>{PEOPLE[who].name}</div>
    </div>
  );
}

export function Hands({ t, camera }: { t: number; camera: Camera }) {
  // The pencil is where the line is.
  const drawing = t > T.stroke.from - 0.6 && t < T.stroke.to + 0.5;
  const [sx, sy] = t < T.stroke.from
    ? walk(t, camera, [{ t: T.stroke.from - 0.6, at: screen(700, 1000) }, { t: T.stroke.from, at: board(150, 470) }])
    : onScreen(camera, inBoard(...pencil(t, soft).tip));

  return (
    <>
      {HANDS.map(({ from, to, stops, clicks }) => {
        if (t < from || t > to) return null;
        const [x, y] = walk(t, camera, stops);
        const press = Math.max(...clicks.map((c) => during(t, c - 0.09, c + 0.17, 0.09)));
        return (
          <div key={from}>
            {clicks.map((c) => {
              const p = clamp((t - c) / 0.55);
              return p > 0 && p < 1 ? <div key={c} style={{ position: 'absolute', left: x - 40, top: y - 40, width: 80, height: 80, borderRadius: 40, border: '2px solid var(--ink)', opacity: (1 - p) * 0.4, transform: `scale(${0.2 + settle(p) * 0.9})` }} /> : null;
            })}
            <Arrow x={x} y={y} colour="#262523" press={press} o={during(t, from, to, 0.25)} />
          </div>
        );
      })}
      {drawing && <Arrow x={sx} y={sy} colour="#262523" press={0} o={during(t, T.stroke.from - 0.6, T.stroke.to + 0.5, 0.25)} />}
      {t > T.notes[1]! && t < 33.2 && (() => {
        const [x, y] = walk(t, camera, [{ t: 29.4, at: screen(1990, 900) }, { t: 30.9, at: board(846, 612) }, { t: 31.5, at: board(846, 612) }, { t: 32.4, at: board(1060, 520) }]);
        return <Named x={x} y={y} who="moss" o={during(t, 29.4, 33.2, 0.4)} />;
      })()}
      {t > T.chart - 0.8 && t < 33.2 && (() => {
        const [x, y] = walk(t, camera, [{ t: 29.8, at: screen(1900, 140) }, { t: 30.55, at: board(905, 268) }, { t: 31.5, at: board(1168, 496) }, { t: 32.8, at: board(1196, 520) }]);
        return <Named x={x} y={y} who="claude" o={during(t, 29.9, 33.2, 0.4)} />;
      })()}
    </>
  );
}

// --- The end ------------------------------------------------------------------------

const hole = (x: number, y: number, r: number): string => (r > 0.1 ? `M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z` : '');

export function End({ t }: { t: number }) {
  if (t < T.collapse + 0.5) return null;
  const ink = along(t, T.collapse + 0.85, T.ring - 0.1, soft);
  /** The spot spreads to the size of the logo, and opens from within: its measures are those of public/icon.svg. */
  const grown = along(t, T.ring - 0.2, T.ring + 0.5, soft);
  const open = along(t, T.ring + 0.05, T.ring + 1.05, glide);
  const unit = 250 / 32;
  const word = along(t, T.word, T.word + 1, settle);
  const line = along(t, T.line, T.line + 1, settle);
  const address = pop(t, T.address, 0.6, 0.7);
  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      {[0, 0.2].map((late) => {
        const p = clamp((t - T.ring - late) / 1.8);
        return p > 0 && p < 1 ? <div key={late} style={{ position: 'absolute', left: 960 - 130, top: 372 - 130, width: 260, height: 260, borderRadius: 130, border: '1px solid #fff', opacity: (1 - p) ** 2 * 0.35, transform: `scale(${1 + settle(p) * 2.6})` }} /> : null;
      })}
      <svg width="1920" height="1080" style={{ position: 'absolute', inset: 0, filter: 'drop-shadow(0 0 26px rgb(255 255 255 / 0.22))' }}>
        <path
          fill="#f7f8f8"
          fillRule="evenodd"
          d={`${blot(960, 372, mix(66 * ink, 14 * unit, grown), 0.14 * (1 - grown), 11)}${hole(960 + 1.2 * unit * open, 372 - 2.5 * unit * open, 9.6 * unit * open)}`}
        />
      </svg>
      <div className="say" style={{ top: 532, fontSize: 132, lineHeight: '156px', fontWeight: 640, opacity: word, transform: `translateY(${(1 - word) * 30}px)`, filter: word < 1 ? `blur(${(1 - word) * 14}px)` : undefined }}><span className="fade">Inkstone</span></div>
      <div className="say" style={{ top: 702, fontSize: 48, lineHeight: '66px', fontWeight: 450, letterSpacing: '-0.028em', color: '#8a8f98', opacity: line, transform: `translateY(${(1 - line) * 20}px)` }}>Your next editor.</div>
      <div style={{ position: 'absolute', left: 0, right: 0, top: 836, display: 'flex', justifyContent: 'center', opacity: Math.min(1, address * 1.4), transform: `scale(${0.9 + address * 0.1})` }}>
        <div style={{ padding: '16px 32px', borderRadius: 40, background: '#f7f8f8', color: '#08090a', font: '550 24px/30px var(--sans)', letterSpacing: '-0.01em' }}>Try it at inkstone.tuuhub.com →</div>
      </div>
      <div className="eyebrow" style={{ position: 'absolute', left: 0, right: 0, top: 946, textAlign: 'center', fontSize: 16, color: '#8a8f98', opacity: along(t, T.address + 0.4, T.address + 1.2) }}>Open source · Your own server or Cloudflare</div>
    </div>
  );
}
