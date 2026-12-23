// A page of the manual as it leaves the server: the same as Docs.tsx draws for a
// reader, from the same parts, so that nothing moves when the app takes over.

import { renderToStaticMarkup } from 'react-dom/server';

import type { Doc } from '../src/client/docs.ts';
import { DocEnd, DocFace, Shelf, type DocLink, type Group } from '../src/client/DocsParts.tsx';
import { Icon } from '../src/client/icons.tsx';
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
            <button type="button" className="button button-quiet glass"><Ring size={18} />{words.docs}<Icon name="down" size={12} /></button>
            <span className="head-space" />
            <div className="head-end glass"><button type="button" className="button button-quiet" data-early=""><Icon name="pencil" />{words.edit}</button></div>
          </header>
          <div className="scroll">
            <div className="doc-page">
              <DocFace groups={groups} doc={id} />
              <article className="doc" data-of={`${tongue}/${id}`} dangerouslySetInnerHTML={{ __html: tongue === 'zh' ? doc.html.replaceAll('href="/docs/', 'href="/docs/zh/') : doc.html }} />
              <DocEnd groups={groups} doc={id} label={words.more} A={A} />
            </div>
          </div>
        </main>
      </div>
    </>,
  );
}
