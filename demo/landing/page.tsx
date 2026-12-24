// The first page of the public demo: what Inkstone is, before anything of it is
// loaded. It is whole without a script and without a second request, its letters
// and styles inside it. Only the demo has it; whoever runs Inkstone for
// themselves comes to their own door.

import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { Icon } from '#ui/icons.tsx';
import { MakerSign } from '../../src/client/Maker.tsx';
import { Ring } from '../../src/client/signs.tsx';
import { FACES, type Friend, type Line, type Tongue, type Words } from './words.ts';

const SOURCE = 'https://github.com/TuuHub/inkstone';

export function drawLanding({ tongue, words, asset, docs, privacy }: { tongue: Tongue; words: Words; asset: (name: string) => string; docs: (id: string) => string; privacy: string }): string {
  const { friends, agents, world, kinds, yours, text } = words;
  const Face = ({ of }: { of: keyof typeof FACES }) => <img className="face" src={FACES[of].face} alt="" width="28" height="28" />;
  const Stone = ({ kind }: { kind: 'day' | 'night' }) => (
    <div className="stone" data-stone={kind} aria-hidden="true">
      <img src={asset(`stone-${kind}.webp`)} alt="" width="640" height="640" {...(kind === 'night' ? { loading: 'lazy' as const } : { fetchPriority: 'high' as const })} />
      <canvas />
    </div>
  );
  const Go = () => <button type="button" className="go" data-go=""><span data-says="ready">{words.go}</span><span data-says="going">{words.going}</span></button>;
  const Ways = () => (
    <>
      <div className="ways"><Go /><a href={docs('install')}>{words.host}</a></div>
      <p className="trouble" role="alert" data-trouble="" data-full={words.full} data-failed={words.failed} />
    </>
  );
  const Picture = ({ name, alt, wide, high, sizes }: { name: string; alt: string; wide: number; high: number; sizes: string }) => (
    <img src={asset(`${name}-${wide}.webp`)} srcSet={`${asset(`${name}-${wide / 2}.webp`)} ${wide / 2}w, ${asset(`${name}-${wide}.webp`)} ${wide}w`} sizes={sizes} alt={alt} width={wide} height={high} loading="lazy" decoding="async" />
  );
  /** All of it is there from the start, so that nothing moves while it is written. */
  const Written = ({ line }: { line: Line }) => (
    <p>{line.map((part, at) => (typeof part === 'string' ? part : (
      <span key={at} className="types" data-types="" style={{ '--hue': FACES[part[0]].hue } as React.CSSProperties}>
        <span data-there="" /><i className="caret" aria-hidden="true"><b>{words.names[part[0]]}</b></i><span data-to-come="">{part[1]}</span>
      </span>
    )))}</p>
  );
  const Act = ({ id, title, about, children }: { id: string; title: string; about: string; children: React.ReactNode }) => (
    <section className={`act act-${id}`} aria-labelledby={id}>
      <header><h2 id={id}>{title}</h2><p>{about}</p></header>
      {children}
    </section>
  );
  const [before, after] = words.maker.split('{maker}');

  return renderToStaticMarkup(
    <div className="landing" data-tongue={tongue}>
      <header className="top">
        <a href="/" className="brand"><Ring size={22} />Inkstone</a>
        <nav>
          <a href={docs('start')}>{words.docs}</a>
          <a href={SOURCE} className="wide-only">GitHub</a>
          <a href={`/${words.other[0]}`} hrefLang={words.other[0]} lang={words.other[0]}>{words.other[1]}</a>
        </nav>
      </header>
      <main>
        <section className="hello">
          <h1>{words.title}</h1>
          <p>{words.about}</p>
          <Ways />
          <div className="desk">
            <div className="window" data-plays="">
              <div className="bar" aria-hidden="true">
                <span className="faces"><Face of="you" /><Face of="bea" /><Face of="dot" /></span>
                <span className="publish">{words.publish}</span>
              </div>
              <div className="text">
                <div className="cover"><Picture name="fog" alt={text.photo} wide={1520} high={608} sizes="(max-width: 860px) 100vw, 760px" /></div>
                <strong className="name">{text.title}</strong>
                {text.lines.map((line, at) => <Written key={at} line={line} />)}
              </div>
            </div>
            <Stone kind="day" />
          </div>
        </section>

        <Act id="friends" title={friends.title} about={friends.about}>
          <div className="close" data-shows="">
            <p className="large">{friends.line.map((part, at) => (typeof part === 'string' ? part : <mark key={at}>{part.on}</mark>))}</p>
            <ul className="thread">
              {friends.says.map(([who, said]: [Friend, string], at) => <li key={at} style={{ '--at': at } as React.CSSProperties}><Face of={who} /><div><b>{words.names[who]}</b><span>{said}</span></div></li>)}
            </ul>
          </div>
        </Act>

        <Act id="agents" title={agents.title} about={agents.about}>
          <div className="close" data-shows="" data-suggests="">
            <p className="large">{agents.before}<span className="change"><del>{agents.wrong}</del><ins>{agents.right}</ins></span>{agents.after}</p>
            <div className="advice">
              <div className="advice-words"><b>{agents.agent}</b><span>{agents.why}</span></div>
              <div className="advice-ends">
                <button type="button" className="small" data-takes="yes">{agents.yes}</button>
                <button type="button" className="small quiet" data-takes="no">{agents.no}</button>
                <p role="status" data-yes={agents.done} data-no={agents.left} />
              </div>
            </div>
          </div>
        </Act>

        <Act id="world" title={world.title} about={world.about}>
          <div className="site" data-shows="">
            <div className="site-bar" aria-hidden="true"><i /><i /><i /><span>{world.site}</span><em><Icon name="check" small />{words.live}</em></div>
            <article aria-hidden="true">
              <Picture name="fog" alt="" wide={1520} high={608} sizes="(max-width: 860px) 100vw, 1040px" />
              <div>
                <strong>{text.title}</strong>
                {text.lines.map((line, at) => <p key={at}>{line.map((part) => (typeof part === 'string' ? part : part[1])).join('')}</p>)}
              </div>
            </article>
          </div>
        </Act>

        <Act id="kinds" title={kinds.title} about={kinds.about}>
          <div className="sheets" data-shows="">
            <div className="sheet-note"><strong>{kinds.note.title}</strong><ul>{kinds.note.items.map((item, at) => <li key={item} data-done={at < 2 || undefined}>{item}</li>)}</ul></div>
            <div className="sheet-paper"><img src={asset(`paper-${tongue}.webp`)} alt={kinds.paper} width="860" height="1216" loading="lazy" decoding="async" /></div>
            <div className="sheet-post"><Picture name="falls" alt="" wide={800} high={600} sizes="400px" /><div><strong>{kinds.post.title}</strong><p>{kinds.post.about}</p></div></div>
          </div>
        </Act>
      </main>
      <footer className="end">
        <Stone kind="night" />
        <section aria-labelledby="yours">
          <h2 id="yours">{yours.title}</h2>
          <p>{yours.about}</p>
          <Ways />
        </section>
        <div className="foot">
          <a href="https://tuuhub.com" className="maker"><MakerSign /><span>{before}<b>TuuHub</b>{after}</span></a>
          <nav><a href={docs('start')}>{words.docs}</a><a href={SOURCE}>GitHub</a><a href={privacy}>{words.privacy}</a></nav>
        </div>
      </footer>
    </div>,
  );
}
