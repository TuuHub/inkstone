// A page of the manual as it leaves the server: the same as Docs.tsx draws for a
// reader, from the same parts, so that nothing moves when the app takes over.

import { renderToStaticMarkup } from 'react-dom/server';

import type { Doc } from '../src/client/docs.ts';
import { DocEnd, DocFace, Shelf, type DocLink, type Group } from '../src/client/DocsParts.tsx';
import { TONGUES } from '#core/shared/words.ts';
import { Icon } from '#ui/icons.tsx';
import { MakerSign } from '../src/client/Maker.tsx';
import { Ring } from '../src/client/signs.tsx';

// Which of the two there are is decided by the app once it knows the screen, and by this before.
const STYLE = '@media(max-width:860px){#root .side{display:none}}@media(min-width:861px){#root .head>:first-child{display:none}}';

export function drawDoc({ id, tongue, doc, groups, words, pathOf }: {
  id: string;
  tongue: string;
  doc: Doc;
  groups: Group[];
  words: Record<'docs' | 'more' | 'all' | 'search' | 'edit', string>;
  pathOf: (id: string) => string;
}): string {
  const A: DocLink = ({ doc: to, ...rest }) => <a href={pathOf(to)} {...rest} />;
  return renderToStaticMarkup(
    <>
      <style dangerouslySetInnerHTML={{ __html: STYLE }} />
      <div className="app" data-side="true">
        <div className="side">
          <nav aria-label={words.docs}>
            <div className="side-top"><a href="/" className="side-back"><Ring /><span>{words.all}</span></a></div>
            <label className="side-search"><Icon name="search" /><input placeholder={words.search} aria-label={words.search} readOnly /></label>
            <div className="side-scroll"><Shelf groups={groups} doc={id} A={A} /></div>
          </nav>
        </div>
        <main className="sheet">
          <header className="head">
            <button type="button" className="button button-quiet glass"><Ring size={18} />{words.docs}<Icon name="down" small /></button>
            <span className="head-space" />
            <div className="head-end glass"><button type="button" className="button button-quiet" data-early=""><Icon name="pencil" />{words.edit}</button></div>
          </header>
          <div className="scroll">
            <div className="doc-page" lang={tongue}>
              <DocFace groups={groups} doc={id} />
              <div className="doc-text"><article className="prose manual ed-first" lang={tongue} data-of={`${tongue}/${id}`} dangerouslySetInnerHTML={{ __html: doc.html.replaceAll(/href="\/docs\/([\w-]+)/gu, (_, to: string) => `href="${pathOf(to)}`) }} /></div>
              <DocEnd groups={groups} doc={id} label={words.more} A={A} />
            </div>
          </div>
        </main>
      </div>
    </>,
  );
}

// It is read without the app, so what it looks like stands here and not with the app's.
const LEGAL = `
.legal { display: flex; flex-direction: column; min-height: 100dvh; }
.legal-top { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: calc(20px + env(safe-area-inset-top)) 28px 20px; font-size: 14px; }
.legal-top a { display: flex; align-items: center; gap: 10px; min-height: 24px; color: var(--ink-2); }
.legal-top > a { color: var(--ink); font-size: 15px; font-weight: 600; }
.legal-top nav { display: flex; gap: 20px; }
.legal-top a[aria-current], .legal-top a:hover { color: var(--ink); }
.legal-top a[aria-current] { font-weight: 550; }
.legal .doc { width: min(640px, 100%); margin: 0 auto; padding: 56px 24px 96px; font-size: 15px; line-height: 1.75; }
.legal .doc h1 { margin: 0 0 4px; font-size: 32px; line-height: 1.25; }
.legal .doc h1 + p { margin-bottom: 32px; color: var(--ink-2); font-size: 14px; }
.legal .doc h2 { margin: 40px 0 10px; font-size: 18px; line-height: 28px; }
.legal .doc ul { padding-left: 20px; }
.legal .doc li { margin: 8px 0; }
.legal .maker { margin-top: auto; }
@media (max-width: 860px) {
  .legal-top { padding: calc(16px + env(safe-area-inset-top)) 24px 16px; }
  .legal .doc { padding-top: 32px; }
  .legal .maker { margin-inline: 24px; justify-content: center; }
  .legal .maker p { display: none; }
}`;

/** The privacy policy: the same head and foot as the door, and nothing that runs. */
export function drawPolicy({ tongue, doc, pathOf, words }: { tongue: string; doc: Doc; pathOf: (tongue: string) => string; words: Record<'language' | 'maker' | 'year', string> }): string {
  const [before, after] = words.maker.split('{maker}');
  return renderToStaticMarkup(
    <>
      <style dangerouslySetInnerHTML={{ __html: LEGAL }} />
      <div className="legal">
        <header className="legal-top">
          <a href="/"><Ring size={22} />Inkstone</a>
          <nav aria-label={words.language}>
            {TONGUES.map(([id, own]) => <a key={id} href={pathOf(id)} lang={id} hrefLang={id} aria-current={id === tongue ? 'page' : undefined}>{own}</a>)}
          </nav>
        </header>
        <main><article className="doc" dangerouslySetInnerHTML={{ __html: doc.html.replace(' class="title"', '') }} /></main>
        <footer className="maker">
          <a href="https://tuuhub.com"><MakerSign /><span>{before}<b>TuuHub</b>{after}</span></a>
          <p>{words.year}</p>
        </footer>
      </div>
    </>,
  );
}
