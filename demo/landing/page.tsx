// The first page of the public demo: what Inkstone is, before anything of it is
// loaded. The way in is a stone with ink in it. Whoever goes on goes into its
// water, which turns into a sheet of paper, and on that one sheet a small text is
// written, put right and put out. It can be read without a script and without a
// second request. Only the demo has it; whoever runs Inkstone for themselves
// comes to their own door.

import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { Icon } from '#ui/icons.tsx';
import { MakerSign } from '../../src/client/Maker.tsx';
import { Ring } from '../../src/client/signs.tsx';
import type { Part, Tongue, Words } from './words.ts';

const SOURCE = 'https://github.com/TuuHub/inkstone';

export function drawLanding({ tongue, words, asset, docs, privacy }: { tongue: Tongue; words: Words; asset: (name: string) => string; docs: (id: string) => string; privacy: string }): string {
  const { acts, text, advice, site, kinds, yours } = words;
  const Lines = ({ of, stay = 0 }: { of: string[]; stay?: number }) => of.map((line, at) => <React.Fragment key={line}>{at > 0 && ' '}<span className="line" data-stays={at < stay ? '' : undefined}>{line}</span></React.Fragment>);
  const Go = ({ small }: { small?: boolean }) => <button type="button" className={small ? 'go go-small' : 'go'} data-go=""><span data-says="ready">{words.go}</span><span data-says="going">{words.going}</span></button>;
  const Ways = () => (
    <div className="ways">
      <Go /><a href={docs('install')}>{words.host}</a>
      <p className="trouble" role="alert" data-trouble="" data-full={words.full} data-failed={words.failed} />
    </div>
  );
  /** All of it is there from the start, so that nothing moves while it is written. */
  const Written = ({ part }: { part: Part }) => (Array.isArray(part)
    ? <span className="types" data-who={part[0]}><span data-there="">{part[1]}</span><i className="caret" aria-hidden="true">{part[0] !== 'you' && <b>{words.names[part[0]]}</b>}</i><span data-to-come="" /></span>
    : <span className="mends"><del>{part.wrong}</del><ins>{part.right}</ins></span>);
  const [before, after] = words.maker.split('{maker}');

  return renderToStaticMarkup(
    <div className="landing" data-tongue={tongue}>
      <main>
        <div className="story" data-story="">
          <div className="stage" data-step="hello">
            <div className="stone" data-stone=""><img src={asset('stone-day.webp')} alt="" width="1500" height="1500" fetchPriority="high" /></div>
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
              <h1><Lines of={words.title} stay={words.stays} /></h1>
              <p>{words.about}</p>
              <Ways />
            </section>
            {(['write', 'friends', 'agents', 'publish'] as const).map((id) => (
              <section key={id} className="say" data-act={id}>
                <h2 aria-hidden={id === 'write' || undefined}><Lines of={acts[id].title} /></h2>
                <p>{acts[id].about}</p>
              </section>
            ))}

            <article className="sheet">
              <strong><Written part={['you', text.title]} /></strong>
              {text.lines.map((line, at) => <p key={at} data-mends={line.some((part) => !Array.isArray(part)) ? '' : undefined}>{line.map((part, on) => <Written key={on} part={part} />)}</p>)}
              <div className="aside">
                <p className="advice"><b>{advice.who}</b><span>{advice.why}</span><em><Icon name="check" small />{advice.taken}</em></p>
                <div className="press" aria-hidden="true"><span>{words.publish}</span><span>{words.published}</span></div>
              </div>
            </article>
            <figure className="hill"><img src={asset('hill-2400.webp')} srcSet={`${asset('hill-1200.webp')} 1200w, ${asset('hill-2400.webp')} 2400w`} sizes="(max-width: 760px) 214vw, 100vw" alt={site.photo} width="2400" height="1590" loading="lazy" decoding="async" /></figure>
            <div className="say" data-act="site" aria-hidden="true"><strong>{text.title}</strong><p>{site.by}</p></div>
          </div>
        </div>

        <section className="part kinds" aria-labelledby="kinds">
          <div className="words"><h2 id="kinds"><Lines of={kinds.title} /></h2><p>{kinds.about}</p></div>
          <figure className="page"><img src={asset(`paper-${tongue}.webp`)} alt={kinds.paper} width="1240" height="1753" loading="lazy" decoding="async" /></figure>
        </section>

        <section className="part yours" aria-labelledby="yours">
          <div className="words"><h2 id="yours"><Lines of={yours.title} /></h2><p>{yours.about}</p><Ways /></div>
          <div className="stone" data-stone=""><img src={asset('stone-full.webp')} alt="" width="1000" height="1000" loading="lazy" decoding="async" /><canvas aria-hidden="true" /></div>
        </section>
      </main>
      <footer className="foot">
        <a href="https://tuuhub.com" className="maker"><MakerSign /><span>{before}<b>TuuHub</b>{after}</span></a>
        <nav><a href={docs('start')}>{words.docs}</a><a href={SOURCE}>GitHub</a><a href={privacy}>{words.privacy}</a></nav>
      </footer>
    </div>,
  );
}
