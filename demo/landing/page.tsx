// The first page of the public demo: what Inkstone is, before anything of it is
// loaded. All of it is one screen. The way in is a stone with ink in it. Whoever
// goes on goes into its water. There each screen makes one claim, with three facts under
// it, and beside them is the app, which does what the fact says that is told now. What is
// written in it goes out onto a site that looks like one. Then the stone lies there
// again, for what stays theirs: going on fills it with ink, and once it is full they are in. It can be read without a script and without a second request. Only the demo
// has it; whoever runs Inkstone for themselves comes to their own door.

import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { tellIn, TONGUES, type Words as Said } from '#core/shared/words.ts';
import { Icon } from '#ui/icons.tsx';
import { MakerSign } from '../../src/client/Maker.tsx';
import { Ring } from '../../src/client/signs.tsx';
import { GITHUB } from './marks.ts';
import type { Tongue, Words } from './words.ts';

const SOURCE = 'https://github.com/TuuHub/inkstone';
/** The stone, by night and on a phone. */
const STONES = [['night-1280.avif', '(max-width: 760px) and (prefers-color-scheme: dark)'], ['day-1280.avif', '(max-width: 760px)'], ['night-2048.avif', '(prefers-color-scheme: dark)']] as const;

export function drawLanding({ tongue, words, asset, docs, privacy }: { tongue: Tongue; words: Words; asset: (name: string) => string; docs: (id: string) => string; privacy: string }): string {
  const { acts, text, site } = words;
  /** As the app itself says it. */
  const app = (said: Said) => tellIn(tongue)(said);
  const Lines = ({ of, stay = 0 }: { of: string[]; stay?: number }) => of.map((line, at) => <span key={line} className="line" data-stays={at < stay ? '' : undefined}>{line}{at < of.length - 1 && ' '}</span>);
  /** One line whose end is another one every few seconds. Whoever has it read to them hears all of them, once. */
  const Turns = ({ of: { stays, turns } }: { of: Words['about'] }) => (
    <>
      <span className="unseen">{stays}{turns.join(' ')}</span>
      <span className="turns" aria-hidden="true"><b>{stays}</b><span>{turns.map((turn, at) => <span key={turn} data-turn={at} data-now={at ? undefined : ''}>{(tongue === 'en' ? turn.split(/(?<= )/u) : [...turn]).map((letter, on) => <i key={on} style={{ '--i': on } as React.CSSProperties}>{letter}</i>)}</span>)}</span></span>
    </>
  );
  const Go = ({ small }: { small?: boolean }) => <button type="button" className={small ? 'go go-small' : 'go'} data-go=""><span data-says="ready" data-on={words.goOn}>{words.go}</span><span data-says="going">{words.going}</span></button>;
  const trouble = <p className="trouble" role="alert" data-trouble="" data-full={words.full} data-failed={words.failed} />;
  /** The text alone, for whoever has no script or wants nothing to move. All others get the window of the app in its place: desk.tsx. */
  const desk = (
    <div className="desk">
      <article className="sheet"><strong>{text.title}</strong>{text.lines.map((line, at) => <p key={at}>{line.map((part) => (Array.isArray(part) ? part[1] : part.right)).join('')}</p>)}</article>
    </div>
  );
  const made = words.maker.split(/[{}]/u).map((said, at) => (at % 2 ? <a key={said} href={said === 'maker' ? 'https://tuuhub.com' : SOURCE}>{said === 'maker' ? 'TuuHub' : said}</a> : said));
  /** One claim, and three facts for it. A press on one shows it again, or leads to more. */
  const Act = ({ id, to }: { id: keyof typeof acts; to?: string[] }) => (
    <section className="say" data-act={id}>
      <h2 aria-hidden={id === 'write' || undefined}><Lines of={acts[id].title} /></h2>
      <ol className="facts">{acts[id].facts.map(([fact, more], at) => {
        const said = <><b>{fact}{to && <Icon name="out" small />}</b><span>{more}</span></>;
        return <li key={fact} data-fact={at}>{to ? <a href={to[at]}>{said}</a> : <button type="button">{said}</button>}</li>;
      })}</ol>
    </section>
  );

  return renderToStaticMarkup(
    <div className="landing" data-tongue={tongue}>
      <main className="story" data-story="">
        <div className="whole"><div className="stage" data-step="hello">
          {(['hello', 'last'] as const).map((id) => (
            <div key={id} className="stone" data-stone={id}><picture>
              {STONES.map(([name, media]) => <source key={name} media={media} srcSet={asset(name)} />)}
              <img src={asset('day-2048.avif')} alt="" width="2048" height="2048" {...(id === 'hello' ? { fetchPriority: 'high' } : { loading: 'lazy', decoding: 'async' })} />
            </picture>{id === 'last' && <i />}</div>
          ))}
          <canvas className="water" aria-hidden="true" />
          <div className="paper"><canvas className="pool" aria-hidden="true" /></div>

          <header className="top">
            <a href="/" className="brand"><Ring size={20} /><span>Inkstone</span></a>
            <nav>
              <a href={docs('start')}>{words.docs}</a>
              <button type="button" popoverTarget="tongues" aria-label={app('Language')}>{TONGUES.find(([id]) => id === tongue)![1]}<Icon name="down" small /></button>
              <div id="tongues" popover="auto">{TONGUES.map(([id, name]) => <a key={id} href={`/${id}`} hrefLang={id} lang={id} aria-current={id === tongue ? 'true' : undefined}>{name}<Icon name="check" small /></a>)}</div>
            </nav>
            <div className="top-go"><Go small /></div>
          </header>

          <section className="say hello">
            <h1 data-writes="title" data-empty={words.empty}><Lines of={words.title} stay={words.stays} /></h1>
            <p data-writes="about" data-empty={words.empty}><Turns of={words.about} /></p>
            <div className="ways"><Go /><a className="chip" href={SOURCE}><span><svg viewBox="0 0 16 16" aria-hidden="true"><path d={GITHUB} /></svg>GitHub</span></a>{trouble}</div>
          </section>
          {(['write', 'library', 'friends', 'agents'] as const).map((id) => <Act key={id} id={id} />)}
          {desk}
          <Act id="publish" />
          <figure className="hill"><img src={asset('hill-2400.webp')} srcSet={`${asset('hill-1200.webp')} 1200w, ${asset('hill-2400.webp')} 2400w`} sizes="(max-width: 760px) 214vw, 100vw" alt={site.photo} width="2400" height="1590" loading="lazy" decoding="async" /></figure>
          <div className="site">
            <div className="site-top"><b>{site.name}</b><span>{site.nav.map((name) => <i key={name}>{name}</i>)}</span></div>
            <p className="address"><span><Icon name="check" small />{words.published}</span><span><Icon name="lock" small />{site.address}<i>{site.path}</i></span></p>
            <article className="post">
              <strong>{text.title}</strong>
              <p className="by">{site.by.map((said) => <span key={said}>{said}</span>)}</p>
              <p className="lead">{site.excerpt}</p>
              {text.lines.map((line, at) => <p key={at}>{line.map((part, on) => (Array.isArray(part) ? <span key={on} data-said-by={part[0] === 'you' ? undefined : part[0]}>{part[1]}</span> : <React.Fragment key={on}><span className="was">{part.wrong}</span><span className="is">{part.right}</span></React.Fragment>))}</p>)}
              <p data-out="" />
            </article>
            <div className="looks one-of" role="group" aria-label={app('Theme')}>{Object.entries(site.looks).map(([look, name], at) => <button key={look} type="button" data-look={look} aria-pressed={!at}>{name}</button>)}</div>
          </div>

          <Act id="yours" to={[SOURCE, docs('install'), docs('transfer')]} />

          <section className="last">
            <button type="button" className="fill" data-go=""><span data-says="ready">{words.go}</span><svg className="by-hand" viewBox="-44 -70 840 350" aria-hidden="true" /><span data-says="going">{words.going}</span><small>{words.further}</small></button>
            {trouble}
          </section>
          {/* For whoever has it read to them and cannot push it: the page itself does not scroll. */}
          <button type="button" className="unseen next" data-next="">{app('Continue')}</button>
          <footer className="foot">
            <p className="maker"><MakerSign /><span>{made}</span></p>
            <nav><a href={privacy}>{words.privacy}</a></nav>
          </footer>
        </div></div>
      </main>
    </div>,
  );
}
