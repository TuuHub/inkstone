// The first page of the public demo: what Inkstone is, before anything of it is
// loaded. All of it is one screen. The way in is a stone with ink in it. Whoever
// goes on goes into its water. There each screen makes one claim, with three facts under
// it, and beside them is the app, which does what the fact says that is told now. What is
// written in it goes out onto a site that looks like one. Then the stone lies there
// again, for what stays theirs: going on fills it with ink, and once it is full they are in. It can be read without a script and without a second request. Only the demo
// has it; whoever runs Inkstone for themselves comes to their own door.

import { drawFace } from '@bunizao/blocks/face';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

import { tellIn, TONGUES, type Words as Said } from '#core/shared/words.ts';
import { Icon } from '#ui/icons.tsx';
import { MakerSign } from '../../src/client/Maker.tsx';
import { Ring } from '../../src/client/signs.tsx';
import { CHATGPT, CLAUDE, GITHUB } from './marks.ts';
import type { Leaf, Part, Tongue, Words } from './words.ts';

/** Whose face is whose: the two who come are drawn as in the demo (library.ts). */
const FACES = { me: 5, guest: 44, mate: 31, 'friend-0': 128, 'friend-1': 77 };
const SOURCE = 'https://github.com/TuuHub/inkstone';
/** The stone, by night and on a phone. */
const STONES = [['night-1280.avif', '(max-width: 760px) and (prefers-color-scheme: dark)'], ['day-1280.avif', '(max-width: 760px)'], ['night-2048.avif', '(prefers-color-scheme: dark)']] as const;

export function drawLanding({ tongue, words, asset, docs, privacy }: { tongue: Tongue; words: Words; asset: (name: string) => string; docs: (id: string) => string; privacy: string }): string {
  const { acts, text, site, says } = words;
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
  /** All of it is there from the start, so that nothing moves while it is written. */
  const Written = ({ part }: { part: Part }) => (Array.isArray(part)
    ? <span className="types" data-who={part[0]} data-links={part[2] && ''}><span data-there="">{part[1]}</span>{part[0] === 'you' && <span data-kept="" />}<i className="caret" aria-hidden="true" /><span data-to-come="" /></span>
    : <span className="mends"><del>{part.wrong}</del><ins>{part.right}</ins></span>);
  /** Another device of theirs with the same text: it has what has got through to it. */
  const Far = ({ part }: { part: Part }) => (Array.isArray(part) ? part[0] === 'you' && <span data-far=""><span>{part[1]}</span><span /></span> : <span data-far-mend="">{part.wrong}</span>);
  const far = (
    <div className="far-screen" aria-hidden="true"><div className="glass">
      <div className="status"><b>9:41</b><i /><svg viewBox="0 0 78 13" width="78" height="13"><path d="M0 9.5a1 1 0 0 1 1-1h1.2a1 1 0 0 1 1 1v2a1 1 0 0 1-1 1H1a1 1 0 0 1-1-1ZM5.3 7.3a1 1 0 0 1 1-1h1.2a1 1 0 0 1 1 1v4.2a1 1 0 0 1-1 1H6.3a1 1 0 0 1-1-1ZM10.6 4.6a1 1 0 0 1 1-1h1.2a1 1 0 0 1 1 1v6.9a1 1 0 0 1-1 1h-1.2a1 1 0 0 1-1-1ZM15.9 1.5a1 1 0 0 1 1-1h1.2a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-1.2a1 1 0 0 1-1-1ZM34.5 12.2l-2.2-2.3a3.2 3.2 0 0 1 4.4 0ZM54 2.5h17.5A2 2 0 0 1 73.5 4.5v4a2 2 0 0 1-2 2H54a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2ZM76 4.6c.9.3 1.5 1 1.5 1.9S76.9 8.1 76 8.4Z" /><path d="M29.9 7.5a6.7 6.7 0 0 1 9.2 0M27.2 4.7a10.6 10.6 0 0 1 14.6 0" fill="none" stroke="currentColor" strokeWidth="2.1" /><rect x="50.5" y="1" width="24.5" height="11" rx="3.6" fill="none" stroke="currentColor" opacity="0.4" /></svg></div>
      <div className="bar"><i><Icon name="left" /></i><i><Icon name="up" /><Icon name="more" /></i></div>
      <strong><Far part={['you', text.title]} /></strong>{text.lines.map((line, at) => <p key={at}>{line.map((part, on) => <Far key={on} part={part} />)}</p>)}
    </div></div>
  );
  const Face = ({ who }: { who: keyof typeof FACES }) => <span className="lend-face" dangerouslySetInnerHTML={{ __html: drawFace(FACES[who]) }} />;
  const Logo = ({ of }: { of: string }) => <span className="lend-face logo" data-logo={of === CLAUDE ? 'claude' : 'chatgpt'}><svg viewBox="0 0 24 24"><path d={of} /></svg></span>;
  /** What shares a text, as it is in the app: src/client/Share.tsx. */
  const May = ({ of, now }: { of: string; now: string }) => <button type="button" className="lend-may" aria-haspopup="true" aria-expanded="false" data-may-of={of}><span>{now}</span><Icon name="down" small /></button>;
  const Lent = ({ who, name }: { who: keyof typeof FACES; name: string }) => (
    <li data-lent={who === 'me' ? undefined : who}><div className="lend-one">
      <Face who={who} />
      <span className="lend-name"><b>{name}</b>{who !== 'me' && <span>{app('Not here yet')}</span>}</span>
      {who === 'me' ? <span className="lend-fixed">{app('Owner')}</span> : <May of={who} now={app('Read@may')} />}
    </div></li>
  );
  const Menu = ({ of, rows }: { of: string; rows: [id: string, name: string][] }) => <ul className="menu" data-menu={of} hidden>{rows.map(([id, name]) => <li key={id}><button type="button" data-set={id}><Icon name={id === 'gone' ? 'close' : 'check'} small /><span>{name}</span></button></li>)}</ul>;
  const levels: [string, string][] = [['read', app('Read@may')], ['suggest', app('Suggest')], ['write', app('Edit@may')]];
  const lend = (
    <div className="lend" data-panel="friends" role="group" aria-label={app('Share')}>
      <form className="lend-ask"><input placeholder={app('Invite by name or email')} aria-label={app('Name or email')} maxLength={24} autoComplete="off" autoCapitalize="off" spellCheck={false} /><button type="submit">{app('Invite')}</button></form>
      <ul className="lend-people">
        <Lent who="me" name={words.me} /><Lent who="guest" name={words.names.guest} /><Lent who="mate" name={words.names.mate} />
        <Lent who="friend-0" name="" /><Lent who="friend-1" name="" />
      </ul>
      <div className="lend-one"><span className="lend-mark"><Icon name="link" /></span><span className="lend-name">{app('Anyone with the link@who')}</span><May of="link" now={app('Read@may')} /></div>
      <div className="lend-foot"><button type="button" data-copy=""><span><Icon name="link" />{app('Copy link')}</span><span><Icon name="check" />{app('Copied')}</span></button></div>
      <Menu of="who" rows={[['read', app('Read@may')], ['suggest', app('Comment@ability')], ['write', app('Edit@may')], ['gone', app('Remove')]]} />
      <Menu of="link" rows={[['ask', app('Needs approval@link')], ['read', app('Read@may')], ['suggest', app('Comment@ability')], ['write', app('Edit@may')]]} />
    </div>
  );
  const agents = (
    <div className="lend" data-panel="agents" role="group" aria-label={app('Agents')}>
      <p className="lend-title">{app('Agents')}</p>
      {([['claude', 'Claude', CLAUDE], ['chatgpt', 'ChatGPT', CHATGPT]] as const).map(([id, name, mark]) => <div key={id} className="lend-one"><Logo of={mark} /><span className="lend-name"><b>{name}</b><span>{words.linked}</span></span><May of={id} now={app('Read@may')} /></div>)}
      <Menu of="agent" rows={levels} />
    </div>
  );
  const versions = (
    <div className="lend" data-panel="write" aria-hidden="true">
      <p className="lend-title">{app('Version history')}</p>
      <ul className="lend-versions">{words.versions.map((when, at) => <li key={when} data-version={at}><Face who="me" /><span>{when}</span></li>)}</ul>
    </div>
  );
  /** All else that is there, beside the text, as in the app: one inside another, to be opened and shut. */
  const Branch = ({ of }: { of: Leaf }) => (Array.isArray(of)
    ? <details open><summary><Icon name="right" small />{of[0]}</summary>{of[1].map((leaf) => <Branch key={String(leaf)} of={leaf} />)}</details>
    : <p data-leaf={of === text.title ? 'now' : of === linked ? 'linked' : ''}><Icon name="posts" small />{of}</p>);
  const linked = text.lines.flat().map((part) => (Array.isArray(part) && part[2] ? part[1].replace('\u00a0', ' ') : '')).join('');
  const side = (
    <div className="side">
      <button type="button" data-search=""><Icon name="search" />{app('Search')}<kbd>⌘K</kbd></button>
      {words.library.tree.map((branch) => <Branch key={String(branch)} of={branch} />)}
    </div>
  );
  /** The page that the link leads to: it knows where one can come from. */
  const peek = (
    <div className="peek" aria-hidden="true">
      <b>{linked}</b><small>{app('Linked from')}</small>
      {[words.library.linked, text.title].map((name) => <p key={name}><Icon name="posts" small />{name}</p>)}
    </div>
  );
  const find = (
    <div className="lend find" data-panel="library" role="group" aria-label={app('Search')}>
      <input data-finds={words.library.finds} placeholder={app('Search')} aria-label={app('Search')} autoComplete="off" autoCapitalize="off" spellCheck={false} />
      <p data-none="" hidden>{app('No results')}</p>
      {words.library.pages.map(([name, said]) => <p key={name}><Icon name="posts" small /><b>{name}</b><span>{said}</span></p>)}
    </div>
  );
  /** Where it goes: the rows change while it is told what else they could say. */
  const out = (
    <div className="lend" data-panel="publish" role="group" aria-label={app('Publish')}>
      <p className="lend-title">{app('Publish')}</p>
      <dl>
        <div data-row="site"><dt>{app('Site')}</dt><dd data-among={['Ghost', 'Hugo', 'Hexo', 'Astro', 'Next.js'].join()}>{site.address}</dd></div>
        <div data-row="path"><dt>{app('Address')}</dt><dd>{site.path}</dd></div>
        <div data-row="look"><dt>{app('Theme')}</dt><dd data-among={Object.values(site.looks).slice(1).join()}>{site.looks.essay}</dd></div>
      </dl>
      <button type="button" className="press publish" data-publish="">{app('Publish')}</button>
    </div>
  );
  /** What an agent would change, beside it, as in the app. Whether it is taken is up to whoever reads this. */
  const advice = (
    <div className="advice">
      <p><Logo of={CLAUDE} /><b>Claude</b></p>
      <p>{words.advice}</p>
      <div className="choice"><button type="button" className="press answer" data-take="">{app('Accept')}</button><button type="button" className="chip" data-leave="">{app('Reject')}</button></div>
    </div>
  );
  const desk = (
    <div className="desk">
      <div className="desk-top">
        <i><Icon name="left" /></i>
        <button type="button" className="cloud" data-net-to="" aria-label={app('Offline mode')} aria-pressed="false"><Icon name="cloud-check" /><Icon name="cloud-off" /></button>
        <span className="state" data-kept-as={words.net.kept} data-saved={app('Saved@kept')} />
        <span className="faces">{(['guest', 'mate'] as const).map((who) => <span key={who} data-face={who}><Face who={who} /></span>)}{[CLAUDE, CHATGPT].map((mark, at) => <span key={mark} data-face={at ? 'chatgpt' : 'claude'}><Logo of={mark} /></span>)}</span>
        <button type="button" className="desk-does" data-share="" aria-expanded="false">{app('Share')}</button>
        <button type="button" className="desk-does publish-top" data-publish="">{app('Publish')}</button>
      </div>
      <article className="sheet">
        <strong><Written part={['you', text.title]} /></strong>
        {text.lines.map((line, at) => <p key={at} data-mends={line.some((part) => !Array.isArray(part)) ? '' : undefined}>{line.map((part, on) => <Written key={on} part={part} />)}</p>)}
        <p className="yours" data-yours="" data-empty={words.yours} role="textbox" aria-label={words.yours} />
      </article>
      {side}{peek}{advice}{versions}{find}{lend}{agents}{out}{far}
    </div>
  );
  /** Everybody who is on the page with them, each a pointer with a name on it. */
  const Hand = ({ who, name, mark, says = {} }: { who: string; name: string; mark?: string; says?: Record<string, string> }) => (
    <div className="hand" data-hand={who}>
      <svg className="arrow" viewBox="0 0 26 28" width="26" height="28"><path d="M2.300 4.300C1.700 2.800 3.200 1.400 4.700 2l17.400 7.100c1.600.7 1.500 3-.2 3.500l-7.100 2.100c-.5.2-1 .6-1.200 1.100l-2.900 7c-.7 1.600-3 1.500-3.500-.1Z" /></svg>
      <div className="tag"><b>{mark && <svg viewBox="0 0 24 24" width="20" height="20"><path d={mark} /></svg>}{name}</b>{Object.entries(says).map(([when, said]) => <span key={when} data-says-when={when}>{said}</span>)}</div>
    </div>
  );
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
        <div className="stage" data-step="hello">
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
          {hands}
          <footer className="foot">
            <p className="maker"><MakerSign /><span>{made}</span></p>
            <nav><a href={privacy}>{words.privacy}</a></nav>
          </footer>
        </div>
      </main>
    </div>,
  );
}
