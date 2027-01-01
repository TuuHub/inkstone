// The app around a post, as it stands at 1280 by 800.

import type { CSSProperties, ReactNode } from 'react';

import { At, Avatar, Icon, type IconName, Ring } from './parts.tsx';

const SPACES: { y: number; icon: IconName; name: string; open?: boolean }[] = [
  { y: 100, icon: 'posts', name: 'Posts', open: true },
  { y: 361, icon: 'note', name: 'Notes', open: true },
  { y: 554, icon: 'calendar', name: 'Diary', open: true },
];
const KINDS: [string, number][] = [['For you', 10], ['Drafts', 8], ['Published', 4], ['Pages', 1], ['Unlisted', 1], ['Archived', 1]];
const NOTES = ['New Year by the sea', 'Homework 1', 'Meeting notes', 'Interview: the noodle shop'];
const DIARY = ['My mother rang', 'Snow', 'Power cut'];

export function Sidebar() {
  return (
    <>
      <At x={20} y={25}><Icon name="sidebar" /></At>
      <At x={53} y={23} style={{ fontWeight: 650 }}><Ring size={19} />Inkstone</At>
      <At x={12} y={54} w={224} h={32} style={{ padding: '0 10px', borderRadius: 8, background: 'var(--hover)', color: 'var(--ink-3)' }}>
        <Icon name="search" />
        <span style={{ flex: 1 }}>Search</span>
        <span style={{ font: 'var(--font-note)' }}>⌘ K</span>
      </At>
      {SPACES.map(({ y, icon, name }) => (
        <At key={name} x={22} y={y} w={216} className="row"><Icon name={icon} /><span style={{ flex: 1 }}>{name}</span><Icon name="plus" /></At>
      ))}
      {KINDS.map(([name, count], i) => (
        <At key={name} x={42} y={132 + i * 32} w={188} className="row"><Icon name="right" small /><span style={{ flex: 1 }}>{name}</span><span style={{ font: 'var(--font-ui)', color: 'var(--ink-3)' }}>{count}</span></At>
      ))}
      {NOTES.map((name, i) => <At key={name} x={42} y={393 + i * 32} className="row"><Icon name="posts" />{name}</At>)}
      {DIARY.map((name, i) => <At key={name} x={42} y={586 + i * 32} className="row"><Icon name="posts" />{name}</At>)}
      <At x={20} y={760}><Avatar who="ada" size={24} />Ada</At>
      <At x={212} y={764} style={{ color: 'var(--ink-2)' }}><Icon name="gear" /></At>
    </>
  );
}

interface Head { publish: ReactNode; source?: number; people?: ReactNode }

export function Header({ publish, source = 0, people }: Head) {
  const ink2: CSSProperties = { color: 'var(--ink-2)' };
  return (
    <>
      <At x={273} y={25} style={ink2}><Icon name="left" /></At>
      <At x={314} y={23} style={ink2}><Icon name="text" />English</At>
      <At x={408} y={25} style={ink2}><Icon name="cloud-check" /></At>
      {people}
      <At x={1030} y={17} w={32} h={32} style={{ justifyContent: 'center', borderRadius: 8, background: `color-mix(in oklab, var(--ink) ${source * 8}%, transparent)` }}><Icon name="code" /></At>
      <At x={1077} y={25} style={ink2}><Icon name="focus" /></At>
      <At x={1128} y={25} style={ink2}><Icon name="panel" /></At>
      {publish}
    </>
  );
}
