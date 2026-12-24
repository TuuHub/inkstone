// The first page of the public demo: what Inkstone is, before anything of it is
// loaded. All of it is one screen. The way in is a stone with ink in it. Whoever
// goes on goes into its water and stays in it: there friends come flying from both
// sides and write, two agents put the text right, and it goes out. At the end the
// stone lies there again: going on fills it with ink, and once it is full they are
// in. It can be read without a script and without a second request. Only the demo
// has it; whoever runs Inkstone for themselves comes to their own door.

import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { Icon } from '#ui/icons.tsx';
import { MakerSign } from '../../src/client/Maker.tsx';
import { Ring } from '../../src/client/signs.tsx';
import { TRY } from './hand.ts';
import { CHATGPT, CLAUDE } from './marks.ts';
import { STRUCK, SUM, TICK } from './pen.ts';
import type { Part, Tongue, Words } from './words.ts';

const SOURCE = 'https://github.com/TuuHub/inkstone';
const FORMULA = String.raw`$$ T = \frac{1}{F} \int_0^h Q \, dz $$`;
/** The same, set by the browser itself. */
const SET = '<math display="block"><mi>T</mi><mo>=</mo><mfrac><mn>1</mn><mi>F</mi></mfrac><msubsup><mo largeop="true">∫</mo><mn>0</mn><mi>h</mi></msubsup><mi>Q</mi><mspace width="0.167em"></mspace><mi>d</mi><mi>z</mi></math>';

export function drawLanding({ tongue, words, asset, docs, privacy }: { tongue: Tongue; words: Words; asset: (name: string) => string; docs: (id: string) => string; privacy: string }): string {
  const { acts, text, advice, site, kinds, paper } = words;
  const Lines = ({ of, stay = 0 }: { of: string[]; stay?: number }) => of.map((line, at) => <span key={line} className="line" data-stays={at < stay ? '' : undefined}>{line}{at < of.length - 1 && ' '}</span>);
  const Go = ({ small }: { small?: boolean }) => <button type="button" className={small ? 'go go-small' : 'go'} data-go=""><span data-says="ready" data-on={words.goOn}>{words.go}</span><span data-says="going">{words.going}</span></button>;
  const trouble = <p className="trouble" role="alert" data-trouble="" data-full={words.full} data-failed={words.failed} />;
  /** All of it is there from the start, so that nothing moves while it is written. */
  const Written = ({ part }: { part: Part }) => (Array.isArray(part)
    ? <span className="types" data-who={part[0]}><span data-there="">{part[1]}</span><i className="caret" aria-hidden="true" /><span data-to-come="" /></span>
    : <span className="mends"><del>{part.wrong}<svg viewBox="0 0 60 60" preserveAspectRatio="none" aria-hidden="true"><path d={STRUCK.shape} /></svg></del><ins>{part.right}</ins></span>);
  /** What one of the agents writes beside it by hand, stroke by stroke, and the tick of the other. Whether it is taken is up to whoever reads this. */
  const correction = (
    <div className="correction">
      <svg className="sum" viewBox="0 -4 356 72" role="img" aria-label={`${advice.who}: ${advice.why}`}>
        {[...SUM, TICK].map(({ shape, line, long }, at) => <g key={line} data-by={at < SUM.length ? 'claude' : 'chatgpt'}><mask id={`stroke-${at}`} maskUnits="userSpaceOnUse" x="-10" y="-14" width="376" height="92"><path d={line} data-stroke={long} strokeDasharray={`${long} ${long}`} /></mask><path d={shape} mask={`url(#stroke-${at})`} /></g>)}
      </svg>
      <button type="button" className="press answer" data-take=""><span>{advice.take}</span><span><Icon name="check" small />{advice.taken}</span></button>
    </div>
  );
  /** Everybody who is on the page with them, each a pointer with a name on it. */
  const Hand = ({ who, name, mark, says = {} }: { who: string; name: string; mark?: string; says?: Record<string, string> }) => (
    <div className="hand" data-hand={who}>
      <svg className="arrow" viewBox="0 0 26 28" width="26" height="28"><path d="M2.300 4.300C1.700 2.800 3.200 1.400 4.700 2l17.400 7.100c1.600.7 1.500 3-.2 3.500l-7.100 2.100c-.5.2-1 .6-1.200 1.100l-2.900 7c-.7 1.600-3 1.500-3.500-.1Z" /></svg>
      <div className="tag"><b>{mark && <svg viewBox="0 0 24 24" width="20" height="20"><path d={mark} /></svg>}{name}</b>{Object.entries(says).map(([when, said]) => <span key={when} data-says-when={when}>{said}</span>)}</div>
    </div>
  );
  const { says } = words;
  const hands = (
    <div className="hands" aria-hidden="true">
      {words.readers.map((city, at) => <Hand key={city} who={`reader-${at}`} name={city} />)}
      <Hand who="bea" name={words.names.bea} says={{ begins: says.bea }} />
      <Hand who="dot" name={words.names.dot} says={{ begins: says.dot, press: says.press }} />
      <Hand who="claude" name="Claude" mark={CLAUDE} says={{ begins: says.claude, mended: says.first }} />
      <Hand who="chatgpt" name="ChatGPT" mark={CHATGPT} says={{ checked: says.chatgpt, mended: says.too }} />
      <div className="hand" data-hand="you"><div className="tag"><b>{words.you}</b></div></div>
    </div>
  );
  /** The way in at the end, written by all four of them. */
  const byHand = (
    <svg className="by-hand" viewBox="-44 -70 840 350" aria-hidden="true">
      {TRY.map(({ shape, put, strokes }, at) => <g key={put} transform={put} data-letter={at}><mask id={`letter-${at}`} maskUnits="userSpaceOnUse" x="-80" y="-80" width="380" height="380">{strokes.map(({ line, long }) => <path key={line} d={line} data-stroke={long} strokeDasharray={`${long} ${long}`} />)}</mask><path d={shape} mask={`url(#letter-${at})`} /></g>)}
    </svg>
  );
  /** As it was noted down, and as it is set. */
  const Set = ({ as: As = 'div', raw, children, className }: { as?: 'div' | 'h3' | 'p'; raw: React.ReactNode; children: React.ReactNode; className?: string }) => <As className={`set ${className ?? ''}`}><span className="raw" aria-hidden="true">{raw}</span><span className="done">{children}</span></As>;
  const [before, after] = words.maker.split('{maker}');

  return renderToStaticMarkup(
    <div className="landing" data-tongue={tongue}>
      <main className="story" data-story="">
        <div className="stage" data-step="hello">
          <div className="stone" data-stone="hello"><img src={asset('stone-day.webp')} alt="" width="1500" height="1500" fetchPriority="high" /></div>
          <div className="stone" data-stone="last"><img src={asset('stone-day.webp')} alt="" width="1500" height="1500" loading="lazy" decoding="async" /><i /></div>
          <canvas className="water" aria-hidden="true" />
          <div className="paper"><canvas className="pool" aria-hidden="true" /></div>

          <header className="top">
            <a href="/" className="brand"><Ring size={20} /><span>Inkstone</span></a>
            <nav>
              <a href={docs('start')}>{words.docs}</a>
              <a href={SOURCE} className="wide-only">GitHub</a>
              <a href={`/${words.other[0]}`} hrefLang={words.other[0]} lang={words.other[0]}>{words.other[1]}</a>
            </nav>
            <div className="top-go"><Go small /></div>
          </header>
          <div className="site-top" aria-hidden="true"><b>{site.address}</b><span>{site.nav.map((name) => <i key={name}>{name}</i>)}</span></div>

          <section className="say hello">
            <h1 data-writes="title" data-empty={words.empty}><Lines of={words.title} stay={words.stays} /></h1>
            <p data-writes="about" data-empty={words.empty}>{words.about}</p>
            <div className="ways"><Go /><a href={docs('install')}>{words.host}</a>{trouble}</div>
          </section>
          {(['write', 'friends', 'agents', 'publish'] as const).map((id) => (
            <section key={id} className="say" data-act={id}>
              <h2 aria-hidden={id === 'write' || undefined}><Lines of={acts[id].title} /></h2>
              <p>{acts[id].about}</p>
              {id === 'agents' && <p className="with"><svg viewBox="0 0 24 24"><path d={CLAUDE} /></svg>Claude<svg viewBox="0 0 24 24"><path d={CHATGPT} /></svg>ChatGPT</p>}
            </section>
          ))}

          <article className="sheet">
            <strong><Written part={['you', text.title]} /></strong>
            {text.lines.map((line, at) => {
              const mends = line.some((part) => !Array.isArray(part));
              return <React.Fragment key={at}><p data-mends={mends ? '' : undefined}>{line.map((part, on) => <Written key={on} part={part} />)}</p>{mends && correction}</React.Fragment>;
            })}
            <button type="button" className="press publish" data-publish=""><span>{words.publish}</span><span><Icon name="check" small />{words.published}</span></button>
          </article>
          <figure className="hill"><img src={asset('hill-2400.webp')} srcSet={`${asset('hill-1200.webp')} 1200w, ${asset('hill-2400.webp')} 2400w`} sizes="(max-width: 760px) 214vw, 100vw" alt={site.photo} width="2400" height="1590" loading="lazy" decoding="async" /></figure>
          <div className="say" data-act="site" aria-hidden="true"><strong>{text.title}</strong><p>{site.by}</p></div>

          <section className="say" data-act="kinds">
            <h2 data-kinds=""><Lines of={kinds.title} /></h2>
            <p>{kinds.about}</p>
          </section>
          <article className="thesis">
            <Set as="h3" raw={paper.title}>{paper.title}</Set>
            <Set as="p" className="by" raw={paper.by}>{paper.by}</Set>
            <Set as="p" className="about" raw={paper.about}>{paper.about}</Set>
            <Set as="p" raw={paper.leads.map(([said]) => said).join('')}>{paper.leads.map(([said, letter]) => (letter ? <i key={said}>{said}</i> : said))}</Set>
            <Set className="formula" raw={FORMULA}>
              <span dangerouslySetInnerHTML={{ __html: SET }} /><b>(1)</b>
            </Set>
            <Set className="facts" raw={paper.table.map((row) => <span key={row[0]}>{`| ${row.join(' | ')} |`}</span>)}>
              <table><tbody>{paper.table.map(([name, ...found]) => <tr key={name}><th scope="row">{name}</th>{found.map((one) => <td key={one}>{one}</td>)}</tr>)}</tbody></table>
            </Set>
          </article>

          <section className="last">
            <button type="button" className="fill" data-go=""><span data-says="ready">{words.go}</span>{byHand}<span data-says="going">{words.going}</span><small>{words.further}</small></button>
            {trouble}
          </section>
          {hands}
          <footer className="foot">
            <a href="https://tuuhub.com" className="maker"><MakerSign /><span>{before}<b>TuuHub</b>{after}</span></a>
            <nav><a href={docs('install')}>{words.host}</a><a href={SOURCE}>GitHub</a><a href={privacy}>{words.privacy}</a></nav>
          </footer>
        </div>
      </main>
    </div>,
  );
}
