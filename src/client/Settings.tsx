// The frame around the pages of the settings. Each is a file of its own in
// settings/, and settings.ts says where it stands and who may open it.

import * as React from 'react';

import { authorsOf } from '#core/shared/model.ts';
import { t, type Words } from '#core/shared/words.ts';
import { Ask } from './Docs.tsx';
import { Portrait } from './face/FacePicker.tsx';
import { Icon } from '#ui/icons.tsx';
import { Head, useLarge } from './Head.tsx';
import { useSettings, useWorld } from './library.tsx';
import { Face } from './parts.tsx';
import { go, leaveSettings, Link, to, type Section } from './route.ts';
import { scopesFor, SECTION_NAMES } from './settings.ts';
import { Account } from './settings/Account.tsx';
import { Ai } from './settings/Ai.tsx';
import { Data } from './settings/Data.tsx';
import { Look } from './settings/Look.tsx';
import { Reminders } from './settings/Reminders.tsx';
import { Shortcuts } from './settings/Shortcuts.tsx';
import { Site } from './settings/Site.tsx';
import { Team } from './settings/Team.tsx';
import { Write } from './settings/Write.tsx';
import { FindSetting } from './Sidebar.tsx';
import { SpeechPage } from './Speech.tsx';
import { late } from './sync/renew.ts';
import { Button, Menu, NARROW, Pop, useMedia } from './ui/ui.tsx';

/** With the reader of block files, which nothing else needs. */
const Blocks = React.lazy(() => late(() => import('./Blocks.tsx')).then((page) => ({ default: page.Blocks })));

const PAGES: Record<Section, React.ComponentType<{ item?: string }>> = { account: Account, look: Look, write: Write, keys: Shortcuts, remind: Reminders, site: Site, blocks: Blocks, ai: Ai, speech: SpeechPage, team: Team, data: Data };
/** The page of the manual that tells of it, and the part of that page where there is more on it. One with several has them at its groups. */
const TOLD: Partial<Record<Section, { of: string; at?: Words }>> = { account: { of: 'account' }, write: { of: 'write', at: 'The way you like it' }, keys: { of: 'write', at: 'Shortcuts' }, remind: { of: 'remind' }, site: { of: 'sites' }, blocks: { of: 'blocks' }, ai: { of: 'ai' }, speech: { of: 'speech' }, team: { of: 'people' } };

export function Settings({ section, item, sideOpen }: { section: Section | null; item?: string; sideOpen: boolean }) {
  const narrow = useMedia(NARROW);
  if (narrow && !section) return <All />;
  return <One section={section ?? 'look'} item={item} sideOpen={sideOpen} narrow={narrow} />;
}

function One({ section, item, sideOpen, narrow }: { section: Section; item?: string; sideOpen: boolean; narrow: boolean }) {
  const world = useWorld();
  const Page = PAGES[section];
  const told = TOLD[section];
  // The sites lie side by side on one page. Anywhere else, one of what is listed has a page to itself.
  const inside = item && section !== 'site';
  const [middle, large] = useLarge(SECTION_NAMES[section]);
  return (
    <>
      {narrow ? <Head sideOpen back={to.settings(inside ? section : null)} middle={middle} /> : (
        <Head sideOpen={sideOpen}>
          {/* The sidebar lists the others, as long as it is there. */}
          {!sideOpen && (
            <Pop label={t('Settings')} button={(props) => <Button {...props}>{t('Settings')}<Icon name="down" small /></Button>}>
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
      )}
      <div className="scroll">
        <div className="sets">
          {!inside && <h1 ref={large}>{SECTION_NAMES[section]}{told && <Ask {...told} />}</h1>}
          <React.Suspense><Page key={section} item={item} /></React.Suspense>
        </div>
      </div>
    </>
  );
}

/** On a phone: the list of them, over the whole page. Who is signed in stands at its top, as the way to their account. */
function All() {
  const world = useWorld();
  const settings = useSettings();
  const { library } = world;
  const { person } = library;
  const [first] = authorsOf({ authors: [] }, settings);
  const name = person?.name ?? first?.name;
  const [middle, large] = useLarge(t('Settings'));
  return (
    <>
      <Head sideOpen back={leaveSettings} middle={middle} />
      <div className="scroll">
        <div className="sets sets-all">
          <h1 ref={large}>{t('Settings')}</h1>
          <FindSetting shown={(list) => list}>
            {name && (
              <div className="set-box">
                <Link to={to.settings('account')} className="set-row set-tall">
                  <span className="set-face">{person ? <Portrait look={library.faces?.[person.id] ?? person.avatar} size={44} /> : <Face of={first!} size={44} />}</span>
                  <span className="set-who"><b>{name}</b><small>{person?.email || SECTION_NAMES.account}</small></span>
                  <Icon name="right" small />
                </Link>
              </div>
            )}
            {scopesFor(world).map((scope) => (
              <section key={scope.name} className="set">
                <div className="set-over"><h2>{scope.name}</h2></div>
                <div className="set-box">
                  {scope.sections.filter(([id]) => id !== 'account' || !name).map(([id, label, icon]) => (
                    <Link key={id} to={to.settings(id)} className="set-row"><Icon name={icon} /><span>{label}</span><Icon name="right" small /></Link>
                  ))}
                </div>
              </section>
            ))}
          </FindSetting>
        </div>
      </div>
    </>
  );
}
