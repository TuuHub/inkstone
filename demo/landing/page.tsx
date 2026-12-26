// The first page of the public demo: what Inkstone is, before anything of it is
// loaded. All of it is one screen. The way in is a stone with ink in it. Whoever
// goes on goes into its water and stays in it: there those who are in the text come
// flying from both sides and say their own lines, two agents find what does not add
// up in it, and it goes out onto a site that looks like one. At the end the
// stone lies there again: going on fills it with ink, and once it is full they are
// in. It can be read without a script and without a second request. Only the demo
// has it; whoever runs Inkstone for themselves comes to their own door.

import { drawFace } from '@bunizao/blocks/face';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { tellIn, TONGUES, type Words as Said } from '#core/shared/words.ts';
import { Icon } from '#ui/icons.tsx';
import { MakerSign } from '../../src/client/Maker.tsx';
import { Ring } from '../../src/client/signs.tsx';
import { TRY } from './hand.ts';
import { CHATGPT, CLAUDE, GITHUB } from './marks.ts';
import { STRUCK, SUM, TICK } from './pen.ts';
import type { Part, Tongue, Words } from './words.ts';

/** Whose face is whose: the two who come are drawn as in the demo (library.ts). */
const FACES = { me: 5, guest: 44, mate: 31, 'friend-0': 128, 'friend-1': 77 };
const SOURCE = 'https://github.com/TuuHub/inkstone';

export function drawLanding({ tongue, words, asset, docs, privacy }: { tongue: Tongue; words: Words; asset: (name: string) => string; docs: (id: string) => string; privacy: string }): string {
  const { acts, text, advice, site, kinds, piece, net, share } = words;
  /** As the app itself says it. */
  const app = (said: Said) => tellIn(tongue)(said);
  const Lines = ({ of, stay = 0 }: { of: string[]; stay?: number }) => of.map((line, at) => <span key={line} className="line" data-stays={at < stay ? '' : undefined}>{line}{at < of.length - 1 && ' '}</span>);
  const Go = ({ small }: { small?: boolean }) => <button type="button" className={small ? 'go go-small' : 'go'} data-go=""><span data-says="ready" data-on={words.goOn}>{words.go}</span><span data-says="going">{words.going}</span></button>;
  const trouble = <p className="trouble" role="alert" data-trouble="" data-full={words.full} data-failed={words.failed} />;
  /** All of it is there from the start, so that nothing moves while it is written. */
  const Written = ({ part }: { part: Part }) => (Array.isArray(part)
    ? <span className="types" data-who={part[0]}><span data-there="">{part[1]}</span>{part[0] === 'you' && <span data-kept="" />}<i className="caret" aria-hidden="true" /><span data-to-come="" /></span>
    : <span className="mends"><del>{part.wrong}<svg viewBox="0 0 60 60" preserveAspectRatio="none" aria-hidden="true"><path d={STRUCK.shape} /></svg></del><ins>{part.right}</ins></span>);
  /** What one of the agents writes beside it by hand, stroke by stroke, and the tick of the other. Whether it is taken is up to whoever reads this. */
  const correction = (
    <div className="correction">
      <svg className="sum" viewBox="0 -4 316 72" role="img" aria-label={`${advice.who}: ${advice.why}`}>
        {[...SUM, TICK].map(({ shape, line, long }, at) => <g key={line} data-by={at < SUM.length ? 'claude' : 'chatgpt'}><mask id={`stroke-${at}`} maskUnits="userSpaceOnUse" x="-10" y="-14" width="336" height="92"><path d={line} data-stroke={long} strokeDasharray={`${long} ${long}`} /></mask><path d={shape} mask={`url(#stroke-${at})`} /></g>)}
      </svg>
      <div className="choice"><button type="button" className="press answer" data-take=""><span>{advice.take}</span><span><Icon name="check" small />{advice.taken}</span></button><button type="button" className="chip" data-leave="">{advice.leave}</button></div>
    </div>
  );
  /** Another device of theirs with the same text: it has what has got through to it. */
  const Far = ({ part }: { part: Part }) => (Array.isArray(part) ? part[0] === 'you' && <span data-far=""><span>{part[1]}</span><span /></span> : <span data-far-mend="">{part.wrong}</span>);
  const far = (
    <div className="far" aria-hidden="true">
      <p className="far-name"><b><span>{net.phone}</span><span>{net.laptop}</span></b><span className="far-how"><span>{net.follows}</span><span>{net.stands}</span></span></p>
      <div className="far-screen"><div className="glass">
        <div className="status"><b>9:41</b><i /><svg viewBox="0 0 78 13" width="78" height="13"><path d="M0 9.5a1 1 0 0 1 1-1h1.2a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H1a1 1 0 0 1-1-1ZM5.3 7.3a1 1 0 0 1 1-1h1.2a1 1 0 0 1 1 1v4.2a1 1 0 0 1-1 1H6.3a1 1 0 0 1-1-1ZM10.6 4.6a1 1 0 0 1 1-1h1.2a1 1 0 0 1 1 1v6.9a1 1 0 0 1-1 1h-1.2a1 1 0 0 1-1-1ZM15.9 1.5a1 1 0 0 1 1-1h1.2a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-1.2a1 1 0 0 1-1-1ZM34.5 12.2l-2.2-2.3a3.2 3.2 0 0 1 4.4 0ZM54 2.5h17.5A2 2 0 0 1 73.5 4.5v4a2 2 0 0 1-2 2H54a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2ZM76 4.6c.9.3 1.5 1 1.5 1.9S76.9 8.1 76 8.4Z" /><path d="M29.9 7.5a6.7 6.7 0 0 1 9.2 0M27.2 4.7a10.6 10.6 0 0 1 14.6 0" fill="none" stroke="currentColor" strokeWidth="2.1" /><rect x="50.5" y="1" width="24.5" height="11" rx="3.6" fill="none" stroke="currentColor" opacity="0.4" /></svg></div>
        <div className="bar"><i><Icon name="left" /></i><i><Icon name="up" /><Icon name="more" /></i></div>
        <strong><Far part={['you', text.title]} /></strong>{text.lines.map((line, at) => <p key={at}>{line.map((part, on) => <Far key={on} part={part} />)}</p>)}
      </div></div>
    </div>
  );
  /** What shares a text, as it is in the app: src/client/Share.tsx. */
  const May = ({ of, now }: { of: string; now: string }) => <button type="button" className="lend-may" aria-haspopup="true" aria-expanded="false" data-may-of={of}><span>{now}</span><Icon name="down" small /></button>;
  const Lent = ({ who, name }: { who: keyof typeof FACES; name: string }) => (
    <li data-lent={who === 'me' ? undefined : who}><div className="lend-one">
      <span className="lend-face" dangerouslySetInnerHTML={{ __html: drawFace(FACES[who]) }} />
      <span className="lend-name"><b>{name}</b>{who !== 'me' && <span>{app('Not here yet')}</span>}</span>
      {who === 'me' ? <span className="lend-fixed">{app('Owner')}</span> : <May of={who} now={app('Edit@may')} />}
    </div></li>
  );
  const Menu = ({ of, rows }: { of: string; rows: [id: string, name: string][] }) => <ul className="menu" data-menu={of} hidden>{rows.map(([id, name]) => <li key={id}><button type="button" data-set={id}><Icon name={id === 'gone' ? 'close' : 'check'} small /><span>{name}</span></button></li>)}</ul>;
  const lend = (
    <div className="lend" role="group" aria-label={share.open}>
      <form className="lend-ask"><input placeholder={app('Invite by name or email')} aria-label={app('Name or email')} maxLength={24} autoComplete="off" autoCapitalize="off" spellCheck={false} /><button type="submit">{app('Invite')}</button></form>
      <ul className="lend-people">
        <Lent who="me" name={share.me} /><Lent who="guest" name={words.names.guest} /><Lent who="mate" name={words.names.mate} />
        <Lent who="friend-0" name="" /><Lent who="friend-1" name="" />
      </ul>
      <div className="lend-one"><span className="lend-mark"><Icon name="link" /></span><span className="lend-name">{app('Anyone with the link@who')}</span><May of="link" now={app('Read@may')} /></div>
      <div className="lend-foot"><button type="button" data-copy=""><span><Icon name="link" />{app('Copy link')}</span><span><Icon name="check" />{app('Copied')}</span></button></div>
      <Menu of="who" rows={[['read', app('Read@may')], ['suggest', app('Comment@ability')], ['write', app('Edit@may')], ['gone', app('Remove')]]} />
      <Menu of="link" rows={[['ask', app('Needs approval@link')], ['read', app('Read@may')], ['suggest', app('Comment@ability')], ['write', app('Edit@may')]]} />
    </div>
  );
  /** What can be tried where it is said. */
  const tries: Partial<Record<keyof typeof acts, React.ReactNode>> = {
    write: <><div className="tries"><div className="one-of" role="group" aria-label={net.name}><button type="button" data-net-to="on" aria-pressed="true"><Icon name="cloud" small />{net.on}</button><button type="button" data-net-to="off" aria-pressed="false"><Icon name="cloud-off" small />{net.off}</button></div><span className="state" data-kept-as={net.kept} data-synced={net.synced} /></div>{far}</>,
    friends: <><div className="tries"><button type="button" className="chip" data-share="" aria-expanded="false"><span><Icon name="people" small />{share.open}</span></button></div>{lend}</>,
    publish: <div className="tries"><button type="button" className="press publish" data-publish=""><span>{words.publish}</span><span><Icon name="check" small />{words.published}</span></button></div>,
  };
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
      <Hand who="mate" name={words.names.mate} says={{ begins: says.mate, barred: says.barred.mate, taken: says.taken.mate, left: says.left.mate }} />
      <Hand who="guest" name={words.names.guest} says={{ begins: says.guest, barred: says.barred.guest, press: says.press }} />
      {['friend-0', 'friend-1'].map((who) => <Hand key={who} who={who} name="" says={{ begins: says.friend, barred: says.barred.friend }} />)}
      <Hand who="claude" name="Claude" mark={CLAUDE} says={{ begins: says.claude, taken: says.taken.claude, left: says.left.claude }} />
      <Hand who="chatgpt" name="ChatGPT" mark={CHATGPT} says={{ checked: says.chatgpt, taken: says.taken.chatgpt, left: says.left.chatgpt }} />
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
  const made = words.maker.split(/[{}]/u).map((said, at) => (at % 2 ? <a key={said} href={said === 'maker' ? 'https://tuuhub.com' : SOURCE}>{said === 'maker' ? 'TuuHub' : said}</a> : said));

  return renderToStaticMarkup(
    <div className="landing" data-tongue={tongue}>
      <main className="story" data-story="">
        <div className="stage" data-step="hello">
          <div className="stone" data-stone="hello"><picture><source media="(prefers-color-scheme: dark)" srcSet={asset('stone-night.webp')} /><img src={asset('stone-day.webp')} alt="" width="1200" height="1200" fetchPriority="high" /></picture></div>
          <div className="stone" data-stone="last"><img src={asset('stone-day.webp')} alt="" width="1200" height="1200" loading="lazy" decoding="async" /><i /></div>
          <canvas className="water" aria-hidden="true" />
          <div className="paper"><canvas className="pool" aria-hidden="true" /></div>

          <header className="top">
            <a href="/" className="brand"><Ring size={20} /><span>Inkstone</span></a>
            <nav>
              <a href={docs('start')}>{words.docs}</a>
              <a href={docs('install')} className="wide-only">{words.host}</a>
              {TONGUES.filter(([id]) => id !== tongue).map(([id, name]) => <a key={id} href={`/${id}`} hrefLang={id} lang={id}>{name}</a>)}
            </nav>
            <div className="top-go"><Go small /></div>
          </header>

          <section className="say hello">
            <h1 data-writes="title" data-empty={words.empty}><Lines of={words.title} stay={words.stays} /></h1>
            <p data-writes="about" data-empty={words.empty}>{words.about}</p>
            <div className="ways"><Go /><a className="chip" href={SOURCE}><span><svg viewBox="0 0 16 16" aria-hidden="true"><path d={GITHUB} /></svg>GitHub</span></a>{trouble}</div>
          </section>
          {(['write', 'friends', 'agents', 'publish'] as const).map((id) => (
            <section key={id} className="say" data-act={id}>
              <h2 aria-hidden={id === 'write' || undefined}><Lines of={acts[id].title} /></h2>
              <p>{acts[id].about}</p>
              {tries[id]}
              {id === 'agents' && <p className="with"><svg viewBox="0 0 24 24"><path d={CLAUDE} /></svg>Claude<svg viewBox="0 0 24 24"><path d={CHATGPT} /></svg>ChatGPT</p>}
            </section>
          ))}

          <article className="sheet">
            <strong><Written part={['you', text.title]} /></strong>
            {text.lines.map((line, at) => {
              const mends = line.some((part) => !Array.isArray(part));
              return <React.Fragment key={at}><p data-mends={mends ? '' : undefined}>{line.map((part, on) => <Written key={on} part={part} />)}</p>{mends && correction}</React.Fragment>;
            })}
            <p className="yours" data-yours="" data-empty={words.yours} role="textbox" aria-label={words.yours} />
          </article>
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
            <div className="looks"><span>{site.about}</span><div className="one-of" role="group" aria-label={site.about}>{Object.entries(site.looks).map(([look, name], at) => <button key={look} type="button" data-look={look} aria-pressed={!at}>{name}</button>)}</div></div>
          </div>

          <section className="say" data-act="kinds">
            <h2 data-kinds=""><Lines of={kinds.title} /></h2>
            <p>{kinds.about}</p>
          </section>
          <article className="piece">
            <Set as="h3" raw={piece.title}>{piece.title}</Set>
            <Set as="p" className="by" raw={piece.by}>{piece.by}</Set>
            <Set as="p" raw={piece.about}>{piece.about}</Set>
            <Set className="facts" raw={piece.table.map((row) => <span key={row[0]}>{`| ${row.join(' | ')} |`}</span>)}>
              <table><tbody>{piece.table.map(([name, does]) => <tr key={name}><th scope="row">{name}</th><td>{does}</td></tr>)}</tbody></table>
            </Set>
            <Set as="p" raw={piece.says}>{piece.says}</Set>
            <Set className="quote" raw={`> ${piece.quote}`}><q>{piece.quote}</q></Set>
          </article>

          <section className="last">
            <button type="button" className="fill" data-go=""><span data-says="ready">{words.go}</span>{byHand}<span data-says="going">{words.going}</span><small>{words.further}</small></button>
            {trouble}
          </section>
          {hands}
          <footer className="foot">
            <p className="maker"><MakerSign /><span>{made}</span></p>
            <nav><a href={docs('install')}>{words.host}</a><a href={SOURCE}>GitHub</a><a href={privacy}>{words.privacy}</a></nav>
          </footer>
        </div>
      </main>
    </div>,
  );
}
