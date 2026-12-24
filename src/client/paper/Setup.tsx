// How the pages are set up: a few choices, beside the pages they change.

import * as React from 'react';

import type { Font, Post } from '#core/shared/model.ts';
import { PAPERS, setUp, settled, SIZES, SPACINGS, usualIn, type PageSetup, type PaperSize } from '#typst/setup.ts';
import { isNumbering, numbersOf, NUMBERINGS, type Numbering } from '#text/numbering.ts';
import { t } from '#core/shared/words.ts';
import { FONT_NAMES } from '../look.ts';
import { Choose, Line, SetRow } from '../parts.tsx';
import { clearNumbers } from '../editor/maths.ts';
import { openText } from '../editor/here.ts';
import { useWorld } from '../library.tsx';
import { prefer } from '../prefs.ts';
import { habitIn } from './habit.ts';
import { Looks } from './Looks.tsx';
import { Button, Pop, Switch } from '../ui/ui.tsx';

const PAPER_NAMES: Record<PaperSize, string> = { a4: 'A4', a5: 'A5', b5: 'B5', letter: t('Letter@paper') };
const MARGIN_NAMES = [['narrow', t('Narrow')], ['usual', t('Usual@margins')], ['wide', t('Wide@margins')]] as const;
const HEADERS = [['', t('None@sheet')], ['{title}', t('Title')], ['{author} | {title}', t('Author and title')], ['{title} | {date}', t('Title and date')]] as const;
const FOOTERS = [['', t('None@sheet')], ['{page}', t('Page number')], ['{page} / {pages}', t('Page number of all')]] as const;
const FLAGS = [['indent', t('First-line indent')], ['cover', t('Title page')], ['contents', t('Contents')]] as const;

export function Setup({ post }: { post: Post }) {
  const set = settled(post.sheet);
  const { sync } = useWorld();
  const change = (more: PageSetup) => {
    const sheet = setUp(post.sheet, more);
    sync.update('post', post.id, { sheet });
    // What follows a template is as that has it, and says nothing about the next one.
    if (!post.keptAs && !post.follows) prefer({ sheet: habitIn(sheet) });
  };
  const countBy = (numbering: Numbering) => {
    sync.update('post', post.id, { numbering });
    // What was written there by hand would be there twice.
    const open = openText();
    if (numbering && open?.lang === post.lang) clearNumbers(open.editor.view, numbering, post.lang);
  };
  const number = <N extends number>(all: readonly N[]) => all.map((one) => [String(one), String(one)] as const);
  return (
    <Pop label={t('Page setup')} placement="bottom-end" className="setup" button={(props) => <Button icon="gear" label={t('Page setup')} {...props} />}>
      {() => (
        <>
          <Looks value={set.look} onChange={(look) => change({ look })} />
          <div>
            <SetRow name={t('Paper size')}><Choose label={t('Paper size')} value={set.paper} options={(Object.keys(PAPERS) as PaperSize[]).map((id) => [id, PAPER_NAMES[id]] as const)} onChange={(paper) => change({ paper })} /></SetRow>
            <SetRow name={t('Margins')}><Choose label={t('Margins')} value={set.margins} options={MARGIN_NAMES} onChange={(margins) => change({ margins })} /></SetRow>
            <SetRow name={t('Two columns')}><Switch label={t('Two columns')} on={set.columns === 2} onChange={(on) => change({ columns: on ? 2 : 1 })} /></SetRow>
          </div>
          <div>
            <SetRow name={t('Font')}><Choose<Font | ''> label={t('Font')} value={set.font ?? ''} options={usualIn(set.look).font ? FONT_NAMES : [['', t('As the site')], ...FONT_NAMES]} onChange={(font) => change({ font: font || undefined })} /></SetRow>
            <SetRow name={t('Font size')}><Choose label={t('Font size')} value={String(set.size)} options={number(SIZES)} onChange={(size) => change({ size: Number(size) as PageSetup['size'] })} /></SetRow>
            <SetRow name={t('Line spacing')}><Choose label={t('Line spacing')} value={String(set.spacing)} options={number(SPACINGS)} onChange={(spacing) => change({ spacing: Number(spacing) as PageSetup['spacing'] })} /></SetRow>
          </div>
          <div>
            <Edge name={t('Numbered headings')} value={post.numbering} options={countings(post.lang)} like={t('Part {n}@numbering')} check={(words) => (/\{(?:n|一)\}/u.test(words) || !words ? words : `${words} {n}`)} onChange={(words) => { if (isNumbering(words)) countBy(words); }} />
            {FLAGS.map(([id, name]) => <SetRow key={id} name={name}><Switch label={name} on={set[id]} onChange={(on) => change({ [id]: on })} /></SetRow>)}
          </div>
          <div>
            <Edge name={t('Header')} value={set.header} options={HEADERS} onChange={(header) => change({ header })} />
            <Edge name={t('Footer')} value={set.footer} options={FOOTERS} onChange={(footer) => change({ footer })} />
          </div>
        </>
      )}
    </Pop>
  );
}

/** Each by how it counts. */
const countings = (lang: string) => [['', t('None@sheet')], ...NUMBERINGS.map((id) => [id, id === 'sections' ? '1, 1.1' : numbersOf([2], id, lang)[0]!.number] as const)] as const;

const OWN = 'own';
/** One of a few, or words of somebody's own, for which `check` finds the right form. */
function Edge({ name, value, options, like = '{author} | {title}', check = (words) => words, onChange }: { name: string; value: string; options: readonly (readonly [string, string])[]; like?: string; check?: (words: string) => string; onChange: (value: string) => void }) {
  const [isOwn, setOwn] = React.useState(() => !options.some(([id]) => id === value));
  return (
    <>
      <SetRow name={name}>
        <Choose label={name} value={isOwn ? OWN : value} options={[...options, [OWN, t('Custom@sheet')]]} onChange={(id) => { setOwn(id === OWN); if (id !== OWN) onChange(id); }} />
      </SetRow>
      {isOwn && <div className="setup-own"><Line label={name} value={value} placeholder={like} check={(words) => ({ good: check(words) })} onSave={(words) => onChange(words.slice(0, 300))} autoFocus /></div>}
    </>
  );
}
