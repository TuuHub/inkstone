// The window of the app that the first page shows beside its claims, and the hands of
// everybody who is in it. It is laid out and drawn as the app is (src/client): the pages at
// the left, and on a sheet of its own the text with its picture and what is known of it. It
// does what the claim beside it says, and most of it can be pressed. Whoever has no script
// gets the text alone (page.tsx), so all of this comes with what moves it: front.ts.

import { drawFace } from '@bunizao/blocks/face';
import { renderToStaticMarkup } from 'react-dom/server';

import { tellIn, type Words as Said } from '#core/shared/words.ts';
import { Icon } from '#ui/icons.tsx';
import { Ring } from '../../src/client/signs.tsx';
import { CHATGPT, CLAUDE } from './marks.ts';
import type { Leaf, Part, Tongue, Words } from './words.ts';

/** Whose face is whose: the two who come are drawn as in the demo (library.ts). */
const FACES = { me: 5, guest: 44, mate: 31, 'friend-0': 128, 'friend-1': 77 };

export function drawDesk({ tongue, words, asset }: { tongue: Tongue; words: Words; asset: (name: string) => string }): string {
  const { text, site, says, names } = words;
  /** As the app itself says it. */
  const app = (said: Said) => tellIn(tongue)(said);
  const linked = text.lines.flat().map((part) => (Array.isArray(part) && part[2] ? part[1].replace('\u00a0', ' ') : '')).join('');

  const Face = ({ who }: { who: keyof typeof FACES }) => <span className="lend-face" dangerouslySetInnerHTML={{ __html: drawFace(FACES[who]) }} />;
  const Logo = ({ of }: { of: string }) => <span className="lend-face logo" data-logo={of === CLAUDE ? 'claude' : 'chatgpt'}><svg viewBox="0 0 24 24"><path d={of} /></svg></span>;
  /** How far along it is, by the sign that the app has for that. */
  const Stage = () => <svg className="stage-sign" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="6.25" /><path d="M8 8V4.2a3.8 3.8 0 0 1 0 7.6z" /></svg>;
  const Cover = () => <span className="cover"><img src={asset('hill-1200.webp')} alt="" width="1200" height="795" loading="lazy" decoding="async" /></span>;
  /** Who wrote it, one more for each who comes and writes, and how far along it is. */
  const About = () => (
    <div className="about">
      <span className="known by"><span className="stack"><Face who="me" />{(['guest', 'mate'] as const).map((who) => <span key={who} data-by={who}><Face who={who} /></span>)}</span><span>{words.me}{(['guest', 'mate'] as const).map((who) => <span key={who} data-by={who}>{tongue === 'en' ? ', ' : '、'}{names[who]}</span>)}</span></span>
      <span className="known"><Stage />{app('Writing@stage')}</span>
    </div>
  );

  // --- The text, here and on another device ---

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
      <Cover />
      <strong><Far part={['you', text.title]} /></strong>
      <div className="about"><span className="known by"><Face who="me" />{words.me}</span><span className="known"><Stage />{app('Writing@stage')}</span></div>
      {text.lines.map((line, at) => <p key={at}>{line.map((part, on) => <Far key={on} part={part} />)}</p>)}
    </div></div>
  );

  // --- The pages beside it ---

  /** One inside another, to be opened and shut. Those that hold all the others have a sign of their own. */
  const Branch = ({ of, sign }: { of: Leaf; sign?: 'book' | 'bookmark' | 'globe' }) => (Array.isArray(of)
    ? <details open className={sign && 'space'}><summary>{sign ? <Icon name={sign} /> : <Icon name="right" small />}<span>{of[0]}</span>{sign && <Icon name="plus" />}</summary><div>{of[1].map((leaf) => <Branch key={String(leaf)} of={leaf} />)}</div></details>
    : <p data-leaf={of === text.title ? 'now' : of === linked ? 'linked' : ''}><Icon name="posts" /><span>{of}</span></p>);
  const side = (
    <aside className="side">
      <div className="side-top"><b><Ring size={20} />Inkstone</b><Icon name="grid" /><Icon name="sidebar" /></div>
      <button type="button" className="side-search" data-search=""><Icon name="search" />{app('Search')}<kbd>⌘K</kbd></button>
      <div className="side-pages">{words.library.tree.map((branch, at) => <Branch key={String(branch)} of={branch} sign={(['book', 'bookmark', 'globe'] as const)[at]} />)}</div>
      <div className="side-foot"><b><Face who="me" />{words.me}</b><Icon name="help" /><Icon name="gear" /></div>
    </aside>
  );
  /** The page that the link leads to: it knows where one can come from. */
  const peek = (
    <div className="peek" aria-hidden="true">
      <b>{linked}</b><small>{app('Linked from')}</small>
      {[words.library.linked, text.title].map((name) => <p key={name}><Icon name="posts" />{name}</p>)}
    </div>
  );
  const find = (
    <div className="lend find" data-panel="library" role="group" aria-label={app('Search')}>
      <label><Icon name="search" /><input data-finds={words.library.finds} placeholder={app('Search')} aria-label={app('Search')} autoComplete="off" autoCapitalize="off" spellCheck={false} /></label>
      <div>
        <p data-none="" hidden>{app('No results')}</p>
        {words.library.pages.map(([name, said]) => <p key={name}>{name === text.title ? <Stage /> : <Icon name="posts" />}<b>{name}</b><span>{said}</span></p>)}
      </div>
    </div>
  );

  // --- What opens over it ---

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
  const lend = (
    <div className="lend" data-panel="friends" role="group" aria-label={app('Share')}>
      <form className="lend-ask"><input placeholder={app('Invite by name or email')} aria-label={app('Name or email')} maxLength={24} autoComplete="off" autoCapitalize="off" spellCheck={false} /><button type="submit">{app('Invite')}</button></form>
      <ul className="lend-people">
        <Lent who="me" name={words.me} /><Lent who="guest" name={names.guest} /><Lent who="mate" name={names.mate} />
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
      {([['claude', 'Claude', CLAUDE], ['chatgpt', 'ChatGPT', CHATGPT]] as const).map(([id, name, mark]) => <div key={id} className="lend-one"><Logo of={mark} /><span className="lend-name"><b>{name}</b><small>{words.linked}</small></span><May of={id} now={app('Read@may')} /></div>)}
      <Menu of="agent" rows={[['read', app('Read@may')], ['suggest', app('Suggest')], ['write', app('Edit@may')]]} />
    </div>
  );
  const versions = (
    <div className="lend" data-panel="write" aria-hidden="true">
      <p className="lend-title">{app('Version history')}</p>
      <ul className="lend-versions">{words.versions.map((when, at) => <li key={when} data-version={at}><Face who="me" /><b>{words.me}</b><span>{when}</span></li>)}</ul>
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
  /** What an agent would change, beside the line it is about, and what the other one says to it. Whether it is taken is up to whoever reads this. */
  const advice = (
    <div className="advice">
      <p className="remark"><Logo of={CLAUDE} /><b>Claude</b><time>{app('just now')}</time></p>
      <p>{words.advice}</p>
      <div className="answers"><div>
        <p className="remark"><Logo of={CHATGPT} /><b>ChatGPT</b><time>{app('just now')}</time></p>
        <p>{says.chatgpt}</p>
      </div></div>
      <div className="choice"><button type="button" data-take="">{app('Accept')}</button><button type="button" data-leave="">{app('Reject')}</button></div>
    </div>
  );

  const desk = (
    <div className="desk">
      <div className="desk-in">
        {side}
        <div className="board">
          <div className="desk-top">
            <i><Icon name="left" /></i>
            <button type="button" className="cloud" data-net-to="" aria-label={app('Offline mode')} aria-pressed="false"><Icon name="cloud-check" /><Icon name="cloud-off" /></button>
            <span className="state" data-kept-as={words.net.kept} data-saved={app('Saved@kept')} />
            <span className="faces">{(['guest', 'mate'] as const).map((who) => <span key={who} data-face={who}><Face who={who} /></span>)}{[CLAUDE, CHATGPT].map((mark, at) => <span key={mark} data-face={at ? 'chatgpt' : 'claude'}><Logo of={mark} /></span>)}</span>
            <button type="button" className="desk-does" data-share="" aria-expanded="false">{app('Share')}</button>
            <i><Icon name="eye" /></i><i><Icon name="more" /></i>
            <button type="button" className="desk-does publish-top" data-publish="">{app('Publish')}</button>
          </div>
          <article className="sheet">
            <Cover />
            <strong><Written part={['you', text.title]} /></strong>
            <About />
            {advice}
            {text.lines.map((line, at) => <p key={at} data-mends={line.some((part) => !Array.isArray(part)) ? '' : undefined}>{line.map((part, on) => <Written key={on} part={part} />)}</p>)}
            <p className="yours" data-yours="" data-empty={words.yours} role="textbox" aria-label={words.yours} />
          </article>
          <span className="count" data-counts={tongue === 'en' ? '{n} words' : app('{n} character|{n} characters')} />
        </div>
      </div>
      {peek}{versions}{find}{lend}{agents}{out}{far}
    </div>
  );

  /** Everybody who is on the page with them, each a pointer with a name on it, and under the name what they say. */
  const Hand = ({ who, name, mark, says = {} }: { who: string; name: string; mark?: string; says?: Record<string, string> }) => (
    <div className="hand" data-hand={who}>
      <svg className="arrow" viewBox="0 0 26 28" width="26" height="28"><path d="M2.300 4.300C1.700 2.800 3.200 1.400 4.700 2l17.400 7.100c1.600.7 1.500 3-.2 3.500l-7.100 2.100c-.5.2-1 .6-1.200 1.100l-2.900 7c-.7 1.600-3 1.500-3.500-.1Z" /></svg>
      <div className="tag"><b>{mark && <svg viewBox="0 0 24 24"><path d={mark} /></svg>}{name}</b>{Object.entries(says).map(([when, said]) => <span key={when} data-says-when={when}><i>{said}</i></span>)}</div>
    </div>
  );
  const hands = (
    <div className="hands" aria-hidden="true">
      {words.readers.map((city, at) => <Hand key={city} who={`reader-${at}`} name={city} />)}
      <Hand who="mate" name={names.mate} says={{ begins: says.mate, barred: says.barred.mate, taken: says.taken.mate, left: says.left.mate }} />
      <Hand who="guest" name={names.guest} says={{ begins: says.guest, barred: says.barred.guest, press: says.press }} />
      {['friend-0', 'friend-1'].map((who) => <Hand key={who} who={who} name="" says={{ begins: says.friend, barred: says.barred.friend }} />)}
      <Hand who="claude" name="Claude" mark={CLAUDE} says={{ taken: says.taken.claude, left: says.left.claude }} />
      <Hand who="chatgpt" name="ChatGPT" mark={CHATGPT} says={{ taken: says.taken.chatgpt, left: says.left.chatgpt }} />
      <div className="hand" data-hand="you"><div className="tag"><b>{words.you}</b></div></div>
    </div>
  );
  return renderToStaticMarkup(<>{desk}{hands}</>);
}
