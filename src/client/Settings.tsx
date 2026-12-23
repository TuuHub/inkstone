// The frame around the pages of the settings. Each is a file of its own in
// settings/, and settings.ts says where it stands and who may open it.

import * as React from 'react';

import { t } from '#core/shared/words.ts';
import { Ask } from './Docs.tsx';
import { Icon } from './icons.tsx';
import { Head } from './Head.tsx';
import { useWorld } from './library.tsx';
import { go, Link, to, type Section } from './route.ts';
import { scopesFor, SECTION_NAMES } from './settings.ts';
import { Account } from './settings/Account.tsx';
import { Data } from './settings/Data.tsx';
import { Look } from './settings/Look.tsx';
import { Site } from './settings/Site.tsx';
import { Team } from './settings/Team.tsx';
import { Write } from './settings/Write.tsx';
import { SpeechPage } from './Speech.tsx';
import { late } from './sync/renew.ts';
import { Button, Menu, Pop } from './ui/ui.tsx';

/** With the reader of block files, which nothing else needs. */
const Blocks = React.lazy(() => late(() => import('./Blocks.tsx')).then((page) => ({ default: page.Blocks })));

const PAGES: Record<Section, React.ComponentType<{ item?: string }>> = { account: Account, look: Look, write: Write, site: Site, blocks: Blocks, speech: SpeechPage, team: Team, data: Data };
/** The page of the manual that tells of it, and the part of that page where there is more on it. One with several has them at its groups. */
const TOLD: Partial<Record<Section, { of: string; at?: string }>> = { account: { of: 'account' }, write: { of: 'write', at: t('The way you like it') }, site: { of: 'sites' }, blocks: { of: 'blocks' }, speech: { of: 'speech' }, team: { of: 'people' } };

export function Settings({ section, item, sideOpen }: { section: Section; item?: string; sideOpen: boolean }) {
  const world = useWorld();
  const Page = PAGES[section];
  const told = TOLD[section];
  // The sites lie side by side on one page. Anywhere else, one of what is listed has a page to itself.
  const inside = item && section !== 'site';
  return (
    <>
      <Head sideOpen={sideOpen}>
        {/* The sidebar lists the others, as long as it is there. */}
        {!sideOpen && (
          <Pop label={t('Settings')} button={(props) => <Button {...props}>{t('Settings')}<Icon name="down" size={12} /></Button>}>
            {(close) => (
              <Menu
                onDone={close}
                items={scopesFor(world).flatMap((scope, index) => scope.sections.map(([id, label, icon], at) => ({ id, label, icon, checked: id === section, apart: index > 0 && at === 0, run: () => go(to.settings(id)) })))}
              />
            )}
          </Pop>
        )}
        {inside && <nav className="path" aria-label={t('Where it is')}><Link to={to.settings(section)}><Icon name="left" />{SECTION_NAMES[section]}</Link></nav>}
      </Head>
      <div className="scroll">
        <div className="sets">
          {!inside && <h1>{SECTION_NAMES[section]}{told && <Ask {...told} />}</h1>}
          <React.Suspense><Page key={section} item={item} /></React.Suspense>
        </div>
      </div>
    </>
  );
}
