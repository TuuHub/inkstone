// The first page of the public demo: what Inkstone is, before anything of it is
// loaded. All of it is one screen. The way in is a stone with ink in it. Whoever
// goes on goes into its water, which turns into a sheet of paper, and on that one
// sheet a small text is written, put right and put out. At the end the stone lies
// there again: going on fills it with ink, and once it is full they are in. It can
// be read without a script and without a second request. Only the demo has it;
// whoever runs Inkstone for themselves comes to their own door.

import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { Icon } from '#ui/icons.tsx';
import { MakerSign } from '../../src/client/Maker.tsx';
import { Ring } from '../../src/client/signs.tsx';
import { STRUCK, SUM } from './pen.ts';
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
    ? <span className="types" data-who={part[0]}><span data-there="">{part[1]}</span><i className="caret" aria-hidden="true">{part[0] !== 'you' && <b>{words.names[part[0]]}</b>}</i><span data-to-come="" /></span>
    : <span className="mends"><del>{part.wrong}<svg viewBox="0 0 60 60" preserveAspectRatio="none" aria-hidden="true"><path d={STRUCK.shape} /></svg></del><ins>{part.right}</ins></span>);
  /** What the agent writes beside it with a red pen, stroke by stroke, and its seal. */
  const correction = (
    <div className="correction">
      <svg className="sum" viewBox="0 -4 272 72" role="img" aria-label={`${advice.who}: ${advice.why}`}>
        {SUM.map(({ shape, line, long }, at) => <g key={line}><mask id={`stroke-${at}`} maskUnits="userSpaceOnUse" x="-10" y="-14" width="292" height="92"><path d={line} data-stroke={long} strokeDasharray={`${long} ${long}`} /></mask><path d={shape} mask={`url(#stroke-${at})`} /></g>)}
      </svg>
      <svg className="seal" viewBox="0 0 44 60" aria-hidden="true">
        <path d="M5.2 1.6C16 .8 29 1.4 38.6 1.2c2.6 0 4 1.5 4.1 4 .5 16.4-.2 33 .1 49.4 0 2.6-1.300 4.200-3.900 4.200-11.200.3-22.600-.3-33.800.2-2.700 0-3.900-1.400-4-3.900C.700 38.600 1.500 21.800 1.200 5.500c0-2.400 1.500-3.800 4-3.900Z" />
        {['CL', 'AU', 'DE'].map((pair, at) => <text key={pair} x="22" y={20.5 + at * 16.4} textAnchor="middle">{pair}</text>)}
      </svg>
      <div className="press answer" aria-hidden="true"><span>{advice.take}</span><span><Icon name="check" small />{advice.taken}</span></div>
    </div>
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
          <div className="paper" />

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
            </section>
          ))}

          <article className="sheet">
            <strong><Written part={['you', text.title]} /></strong>
            {text.lines.map((line, at) => {
              const mends = line.some((part) => !Array.isArray(part));
              return <React.Fragment key={at}><p data-mends={mends ? '' : undefined}>{line.map((part, on) => <Written key={on} part={part} />)}</p>{mends && correction}</React.Fragment>;
            })}
            <div className="press publish" aria-hidden="true"><span>{words.publish}</span><span><Icon name="check" small />{words.published}</span></div>
          </article>
          <figure className="hill"><img src={asset('hill-2400.webp')} srcSet={`${asset('hill-1200.webp')} 1200w, ${asset('hill-2400.webp')} 2400w`} sizes="(max-width: 760px) 214vw, 100vw" alt={site.photo} width="2400" height="1590" loading="lazy" decoding="async" /></figure>
          <div className="say" data-act="site" aria-hidden="true"><strong>{text.title}</strong><p>{site.by}</p></div>

          <section className="say" data-act="kinds">
            <h2><Lines of={kinds.title} /></h2>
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
            <button type="button" className="fill" data-go=""><span data-says="ready">{words.go}</span><span data-says="going">{words.going}</span><small>{words.further}</small></button>
            {trouble}
          </section>
          <footer className="foot">
            <a href="https://tuuhub.com" className="maker"><MakerSign /><span>{before}<b>TuuHub</b>{after}</span></a>
            <nav><a href={docs('install')}>{words.host}</a><a href={SOURCE}>GitHub</a><a href={privacy}>{words.privacy}</a></nav>
          </footer>
        </div>
      </main>
    </div>,
  );
}
