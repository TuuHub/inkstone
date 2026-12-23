// Every measure and every part on one page, to look at before and after a change:
// `bun run gallery`. The names are read from tokens.css, so none is forgotten here.

import '@fontsource-variable/geist-mono/index.css';
import '@fontsource-variable/inter/index.css';
import * as React from 'react';
import { createRoot } from 'react-dom/client';

import { tongue } from '../../core/src/shared/words.ts';
import '../src/tokens.css';
import tokens from '../src/tokens.css?raw';
import '../../../src/client/styles.css';
import './gallery.css';
import { Icon, ICONS } from '../../../src/client/icons.tsx';
import { Choose, Group, SetRow } from '../../../src/client/parts.tsx';
import { Over, openMenu, sure } from '../../../src/client/ui/Over.tsx';
import { Segments } from '../../../src/client/ui/Segments.tsx';
import { Button, Menu, Notes, Picker, Pop, say, Switch, type MenuItem } from '../../../src/client/ui/ui.tsx';

const zh = tongue === 'zh';
const w = (en: string, han: string) => (zh ? han : en);
const NAMES = [...new Set([...tokens.matchAll(/^ {2}--([\w-]+):/gmu)].map(([, name]) => name!))];
const called = (start: string) => NAMES.filter((name) => name.startsWith(`${start}-`));
const COLOURS = [...tokens.matchAll(/^ {2}--([\w-]+): (?:light-dark\((?:#|rgb)|var\(--(?:ink|page)\)|color-mix)/gmu)].map(([, name]) => name!);

const ITEMS: MenuItem[] = [
  { id: 'panel', label: w('Properties', '属性'), icon: 'panel', keys: '⌘.', tile: true },
  { id: 'share', label: w('Share', '分享'), icon: 'upload', tile: true },
  { id: 'name', label: w('Rename', '重命名'), icon: 'pencil', keys: 'R' },
  { id: 'move', label: w('Move to', '移到'), icon: 'folder', more: [{ id: 'notes', label: w('Notes', '笔记'), checked: true }, { id: 'blog', label: w('Blog', '博客'), checked: false }] },
  { id: 'archive', label: w('Archive', '归档'), icon: 'archive', keys: 'A', apart: true },
  { id: 'remove', label: w('Delete', '删除'), icon: 'trash', danger: true },
];
const FOUND = [
  { id: 'new', label: w('New post', '新文章'), icon: <Icon name="plus" />, keys: 'C', group: w('Actions', '操作') },
  { id: 'copy', label: w('Copy link', '复制链接'), icon: <Icon name="link" />, keys: 'L', group: w('Actions', '操作') },
  { id: 'storm', label: 'Before the Storm', icon: <Icon name="posts" />, group: w('Posts', '文章') },
];

const Part = ({ name, children }: { name: string; children: React.ReactNode }) => <section><h2>{name}</h2>{children}</section>;
const setOrDrop = (name: 'theme' | 'scale', value: string) => {
  if (value) document.documentElement.dataset[name] = value; else delete document.documentElement.dataset[name];
};

function Gallery() {
  const [theme, setTheme] = React.useState('');
  const [scale, setScale] = React.useState('');
  const [on, setOn] = React.useState(true);
  const [list, setList] = React.useState('full');
  const [query, setQuery] = React.useState('');
  React.useLayoutEffect(() => setOrDrop('theme', theme), [theme]);
  React.useLayoutEffect(() => setOrDrop('scale', scale), [scale]);
  const lists = [['full', w('Full', '完整')], ['compact', w('Compact', '紧凑')], ['titles', w('Titles only', '仅标题')]] as const;
  return (
    <main className="gallery">
      <header>
        <h1>Inkstone UI</h1>
        <Segments label={w('Theme', '主题')} value={theme} onChange={setTheme} options={[['', w('System', '跟随系统')], ['light', w('Light', '浅色')], ['dark', w('Dark', '深色')]]} />
        <Segments label={w('Size', '字号')} value={scale} onChange={setScale} options={[['small', w('Small', '小')], ['', w('Standard', '标准')], ['large', w('Large', '大')]]} />
      </header>

      <Part name={w('Colours', '颜色')}><div className="swatches">{COLOURS.map((name) => <div key={name}><i style={{ background: `var(--${name})` }} /><code>{name}</code></div>)}</div></Part>
      <Part name={w('Spacing', '间距')}><ul className="measures">{[...called('space'), ...called('size')].map((name) => <li key={name}><code>{name}</code><i style={{ width: `var(--${name})` }} /></li>)}</ul></Part>
      <Part name={w('Corners', '圆角')}>
        <div className="corners">{([['s', 'half'], ['m', '1'], ['l', '2'], ['xl', '2']] as const).map(([round, pad]) => (
          <div key={round}><div className="nest" style={{ '--round': `var(--radius-${round})`, '--pad': `var(--space-${pad})` } as React.CSSProperties}><i /></div><code>radius-{round}, space-{pad}</code></div>
        ))}</div>
      </Part>
      <Part name={w('Shadows', '阴影')}><div className="shadows">{['shadow-edge', 'shadow-lift', 'shadow'].map((name) => <div key={name}><i style={{ boxShadow: `var(--${name})` }} /><code>{name}</code></div>)}</div></Part>
      <Part name={w('Letters', '文字')}><ul className="measures">{called('font').map((name) => <li key={name}><code>{name}</code><span style={{ font: `var(--${name})` }}>{w('Rain on the window all night', '雨下了一整夜 Rain Check')}</span></li>)}</ul></Part>

      <Part name={w('Buttons', '按钮')}>
        <div className="shown">
          <Button>{w('Share', '分享')}</Button><Button kind="plain" icon="eye">{w('Preview', '预览')}</Button><Button kind="main">{w('Publish', '发布')}</Button>
          <Button kind="danger">{w('Delete', '删除')}</Button><Button kind="main" disabled>{w('Publish', '发布')}</Button><Button icon="more" label={w('More', '更多')} />
        </div>
      </Part>
      <Part name={w('Choosing', '选择')}>
        <div className="shown"><Switch on={on} onChange={setOn} label={w('Marks', '标记')} /><Segments label={w('List', '列表')} value={list} options={lists} onChange={setList} /><Choose label={w('List', '列表')} value={list} options={lists} onChange={setList} /></div>
        <div className="shown"><input className="field" aria-label={w('Name', '名称')} placeholder={w('Name', '名称')} /></div>
      </Part>
      <Part name={w('Settings', '设置')}>
        <Group name={w('Writing', '写作')}>
          <SetRow icon="text" name={w('Post list', '文章列表')}><Segments label={w('List', '列表')} value={list} options={lists} onChange={setList} /></SetRow>
          <SetRow icon="focus" name={w('Focus', '专注')}><Switch on={on} onChange={setOn} label={w('Focus', '专注')} /></SetRow>
          <SetRow icon="key" name={w('Key', '密钥')}><Button kind="plain">{w('Add', '添加')}</Button></SetRow>
        </Group>
      </Part>
      <Part name={w('What opens', '浮层')}>
        <div className="shown" onContextMenu={(event) => openMenu(event, ITEMS)}>
          <Pop label={w('Menu', '菜单')} button={(props) => <Button kind="plain" {...props}>{w('Menu', '菜单')}</Button>}>{(close) => <Menu items={ITEMS} onDone={close} />}</Pop>
          <Pop label={w('Search', '搜索')} button={(props) => <Button kind="plain" {...props}>{w('Search', '搜索')}</Button>}>
            {(close) => <Picker choices={FOUND.filter(({ label }) => label.toLowerCase().includes(query.toLowerCase()))} query={query} onQuery={setQuery} onPick={close} placeholder={w('Search', '搜索')} />}
          </Pop>
          <Button kind="plain" onClick={() => void sure(w('Delete “Rain Check”?', '删除“听雨”？'), w('Delete', '删除'), w('It stays in the trash for 30 days', '三十天内可以在回收站找回'))}>{w('Question', '确认')}</Button>
          <Button kind="plain" onClick={() => void say(w('Deleted', '已删除'), { icon: 'trash', action: { label: w('Undo', '撤销'), run: () => {} } })}>{w('Notice', '通知')}</Button>
          <Button kind="plain" onClick={() => void say(w('Offline, kept on this device', '没有连上，已保存在本机'), { bad: true })}>{w('Trouble', '出错')}</Button>
        </div>
      </Part>
      <Part name={w('Icons', '图标')}><div className="signs">{ICONS.map((name) => <span key={name} title={name}><Icon name={name} size={20} /></span>)}</div></Part>
      <Over />
      <Notes />
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<Gallery />);
