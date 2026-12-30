// Every measure and every part on one page, to look at before and after a change:
// `bun run gallery`. The names are read from tokens.css, so none is forgotten here.

import '@fontsource-variable/geist-mono/index.css';
import '@fontsource-variable/geist-mono/wght-italic.css';
import '@fontsource-variable/inter/index.css';
import '@fontsource-variable/inter/wght-italic.css';
import * as React from 'react';
import { createRoot } from 'react-dom/client';

import { tongue } from '../../core/src/shared/words.ts';
import '../src/style.css';
import tokens from '../src/tokens.css?raw';
import './gallery.css';
import { Avatar, Badge, Banner, Button, Check, Choose, Colour, DayTime, Emojis, Figure, GlassBar, Group, Icon, ICONS, Item, Items, Keys, Menu, Meter, NARROW, Notes, openMenu, Over, Pic, pickDay, Picker, Pics, Pop, Quote, say, Segments, SetRow, Slide, speak, Stages, sure, Switch, SwitchRow, Table, Tile, useMedia, type MenuItem, type Tone } from '../src/index.ts';

const zh = tongue === 'zh';
const w = (en: string, han: string) => (zh ? han : en);
if (zh) speak({ locale: 'zh', time: '时间', hour: '时', minute: '分', before: '往前', after: '往后', then: '再按', cancel: '取消', actions: '操作', icon: '图标', emoji: '其他表情', none: '无', shade: '深浅', hue: '色相', hex: '色值', dropper: '从屏幕取色' });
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

const TONES: [Tone, string][] = [['gray', w('Draft', '草稿')], ['blue', w('On its way', '发布中')], ['green', w('Ready', '就绪')], ['yellow', w('Under way', '进行中')], ['orange', w('Late', '延迟')], ['red', w('Went wrong', '出错')]];

const Part = ({ name, id, children }: { name: string; id?: string; children: React.ReactNode }) => <section id={id}><h2>{name}</h2>{children}</section>;
function Gallery() {
  const [theme, setTheme] = React.useState('');
  const [scale, setScale] = React.useState('1');
  const [accent, setAccent] = React.useState('');
  const [when, setWhen] = React.useState('2026-12-25T09:00');
  const [mark, setMark] = React.useState('🌧️');
  const [on, setOn] = React.useState(true);
  const [list, setList] = React.useState('full');
  const [query, setQuery] = React.useState('');
  const [wide, setWide] = React.useState(36);
  const [at, setAt] = React.useState('measures');
  const narrow = useMedia(NARROW);
  const show = (id: string) => { setAt(id); document.getElementById(id)!.scrollIntoView(); };
  React.useLayoutEffect(() => {
    const root = document.documentElement;
    if (theme) root.dataset.theme = theme; else delete root.dataset.theme;
    root.style.setProperty('--type', scale);
    for (const [name, value] of [['--accent', accent], ['--on-accent', accent && '#fff']] as const) if (value) root.style.setProperty(name, value); else root.style.removeProperty(name);
  }, [theme, scale, accent]);
  const lists = [['full', w('Full', '完整')], ['compact', w('Compact', '紧凑')], ['titles', w('Titles only', '仅标题')]] as const;
  return (
    <main className="gallery">
      <header>
        <h1>Inkstone UI</h1>
        <Segments label={w('Theme', '主题')} value={theme} onChange={setTheme} options={[['', w('System', '跟随系统')], ['light', w('Light', '浅色')], ['dark', w('Dark', '深色')]]} />
        <Segments label={w('Size', '字号')} value={scale} onChange={setScale} options={[['0.93', w('Small', '小')], ['1', w('Standard', '标准')], ['1.13', w('Large', '大')]]} />
        <Pop label={w('Accent', '强调色')} button={(props) => <Button kind="plain" {...props}>{w('Accent', '强调色')}</Button>}>{() => <Colour value={accent || '#7a4a2b'} onChange={setAccent} />}</Pop>
        {accent && <Button onClick={() => setAccent('')}>{w('Ink', '墨色')}</Button>}
      </header>

      <Part id="measures" name={w('Colours', '颜色')}><div className="swatches">{COLOURS.map((name) => <div key={name}><i style={{ background: `var(--${name})` }} /><code>{name}</code></div>)}</div></Part>
      <Part name={w('Spacing', '间距')}><ul className="measures">{[...called('space'), ...called('size')].map((name) => <li key={name}><code>{name}</code><i style={{ width: `var(--${name})` }} /></li>)}</ul></Part>
      <Part name={w('Corners', '圆角')}>
        <div className="corners">{([['s', 'half'], ['m', '1'], ['l', '2'], ['xl', '2']] as const).map(([round, pad]) => (
          <div key={round}><div className="nest" style={{ '--round': `var(--radius-${round})`, '--pad': `var(--space-${pad})` } as React.CSSProperties}><i /></div><code>radius-{round}, space-{pad}</code></div>
        ))}</div>
      </Part>
      <Part name={w('Shadows', '阴影')}><div className="shadows">{[...called('shadow'), 'shadow'].map((name) => <div key={name}><i style={{ boxShadow: `var(--${name})` }} /><code>{name}</code></div>)}</div></Part>
      <Part name={w('Letters', '文字')}><ul className="measures">{called('font').map((name) => <li key={name}><code>{name}</code><span style={{ font: `var(--${name})` }}>{w('Rain on the window all night', '雨下了一整夜 Rain Check')}</span></li>)}</ul></Part>

      <Part name={w('Time', '时间')}><ul className="measures times">{['quick', 'base', 'slow'].map((name) => <li key={name} tabIndex={0}><code>{name}</code><i style={{ transitionDuration: `var(--${name})` }} /></li>)}</ul></Part>

      <Part id="parts" name={w('Buttons', '按钮')}>
        <div className="shown">
          <Button>{w('Share', '分享')}</Button><Button kind="plain" icon="eye">{w('Preview', '预览')}</Button><Button kind="main">{w('Publish', '发布')}</Button>
          <Button kind="danger">{w('Delete', '删除')}</Button><Button kind="main" disabled>{w('Publish', '发布')}</Button><Button icon="more" label={w('More', '更多')} />
        </div>
      </Part>
      <Part name={w('One height, all the rest', '由高度决定其余')}><ul className="measures">{['size-s', 'size-m', 'size-l', 'size-finger', 'size-touch'].map((name) => <li key={name}><code>{name}</code><span className="beside" style={{ '--h': `var(--${name})` } as React.CSSProperties}><Button kind="plain" icon="eye">{w('Preview', '预览')}</Button><Button kind="main">{w('Publish', '发布')}</Button><Button icon="more" label={w('More', '更多')} /></span></li>)}</ul></Part>
      <Part name={w('Choosing', '选择')}>
        <div className="shown"><Switch on={on} onChange={setOn} label={w('Marks', '标记')} /><Segments label={w('List', '列表')} value={list} options={lists} onChange={setList} /><Choose label={w('List', '列表')} value={list} options={lists} onChange={setList} /></div>
        <div className="shown"><Figure label={w('Width', '宽度')} value={wide} least={28} most={48} unit="em" onChange={setWide} /></div>
        <div className="shown"><input className="field" aria-label={w('Name', '名称')} placeholder={w('Name', '名称')} /><Keys of="⌘K" /><Keys of="G D" /></div>
      </Part>
      <Part name={w('Settings', '设置')}>
        <Group name={w('Writing', '写作')}>
          <SetRow icon="text" name={w('Post list', '文章列表')}><Segments label={w('List', '列表')} value={list} options={lists} onChange={setList} /></SetRow>
          <SwitchRow icon="focus" name={w('Focus', '专注')} on={on} onChange={setOn} />
          <SetRow icon="text" name={w('Width', '宽度')}><Slide label={w('Width', '宽度')} value={wide} least={28} most={48} step={1} onChange={setWide} /></SetRow>
          <button type="button" className="set-row set-tall"><span className="set-who"><b>Moss Keller</b><small>{w('Writes and publishes', '可以写和发布')}</small></span><span className="set-aside">{w('Yesterday', '昨天')}</span><Icon name="right" small /></button>
          <SetRow icon="key" name={w('Key', '密钥')}><Button kind="plain">{w('Add', '添加')}</Button></SetRow>
        </Group>
        <Pics label={w('List', '列表')} inRow={3} tall={72}>{lists.map(([id, name]) => <Pic key={id} name={name} on={list === id} onPick={() => setList(id)}><Icon name={id === 'full' ? 'posts' : 'text'} /></Pic>)}</Pics>
      </Part>
      <Part name={w('What only says something', '只用来看的')}>
        <div className="shown">{TONES.map(([tone, said]) => <Badge key={tone} tone={tone}>{said}</Badge>)}<Badge>12</Badge><Avatar name="Moss Keller" /><Avatar name="雨" /><Check on label={w('Done', '完成')} /><Check on={false} label={w('Done', '完成')} /></div>
        <div className="tiles">
          <Banner title={w('Moved to the archive', '已移入归档')}>{w('It can be found there', '可以在归档里找到')}</Banner>
          {TONES.slice(1).map(([tone, said]) => <Banner key={tone} tone={tone}>{said}</Banner>)}
          <Tile><h3>{w('Rain Check', '听雨')}</h3><p>{w('Rain on the window all night', '雨下了一整夜')}</p></Tile>
          <Tile><Items><li><Item lead={<Check on label={w('Draft', '草稿')} />}>{w('Draft', '草稿')}</Item></li><li><Item lead={<Check on={false} label={w('Review', '审阅')} />}>{w('Review', '审阅')}</Item></li></Items></Tile>
          <Tile><Item lead={<Avatar name="Moss Keller" />} note={w('Writes and publishes', '可以写和发布')}>Moss Keller</Item></Tile>
          <Tile><Meter label={w('Storage', '空间')} said="62%" part={62} /><div data-tone="green"><Meter label={w('Posts', '文章')} said="8 / 10" part={80} /></div></Tile>
          <Tile style={{ padding: 0 }}><Table rows={[[w('Post', '文章'), w('Read', '阅读')], [w('Rain Check', '听雨'), '1,204'], [w('Before the Storm', '雨前'), '318']]} widths={[70, 30]} /></Tile>
          <Quote who="Moss Keller">{w('Rain on the window all night', '雨下了一整夜')}</Quote>
        </div>
        <Stages of={[{ said: w('Draft', '草稿'), done: true }, { said: w('Review', '审阅'), done: false }, { said: w('Publish', '发布'), done: false }]} />
      </Part>
      <Part name={w('A day and a time', '日期和时间')}><DayTime label={w('Day', '日期')} value={when} onChange={setWhen} /></Part>
      <Part name={w('What opens', '浮层')}>
        <div className="shown" onContextMenu={(event) => openMenu(event, ITEMS)}>
          <Pop label={w('Menu', '菜单')} button={(props) => <Button kind="plain" {...props}>{w('Menu', '菜单')}</Button>}>{(close) => <Menu items={ITEMS} onDone={close} />}</Pop>
          <Pop label={w('Search', '搜索')} button={(props) => <Button kind="plain" {...props}>{w('Search', '搜索')}</Button>}>
            {(close) => <Picker choices={FOUND.filter(({ label }) => label.toLowerCase().includes(query.toLowerCase()))} query={query} onQuery={setQuery} onPick={close} placeholder={w('Search', '搜索')} />}
          </Pop>
          <Pop label={w('Emoji', '表情')} button={(props) => <Button kind="plain" {...props}>{mark || w('Emoji', '表情')}</Button>}>{(close) => <div className="held"><Emojis of={['🌧️', '☂️', '🪣', '🌿', '📄', '✍️', '📚', '🗓️']} value={mark} onPick={setMark} onDone={close} /></div>}</Pop>
          <Button kind="plain" onClick={() => void pickDay(w('Publish on', '发布日期'), new Date().toISOString().slice(0, 10))}>{w('Day', '日期')}</Button>
          <Button kind="plain" onClick={() => void sure(w('Delete “Rain Check”?', '删除「听雨」？'), w('Delete', '删除'), w('It stays in the trash for 30 days', '三十天内可以在回收站找回'))}>{w('Question', '确认')}</Button>
          <Button kind="plain" onClick={() => void say(w('Deleted', '已删除'), { icon: 'trash', action: { label: w('Undo', '撤销'), run: () => {} } })}>{w('Notice', '通知')}</Button>
          <Button kind="plain" onClick={() => void say(w('Offline, kept on this device', '没有连上，已保存在本机'), { bad: true })}>{w('Trouble', '出错')}</Button>
        </div>
      </Part>
      <Part name={w('Icons beside words', '图标和文字')}><ul className="measures">{['font-note', 'font-ui', 'font-row', 'font-touch-row', 'font-touch'].map((name) => <li key={name}><code>{name}</code><span className="beside" style={{ font: `var(--${name})` }}><Icon name="folder" />{w('Notes', '雨的笔记 Notes')}<Icon name="right" small /></span></li>)}</ul></Part>
      <Part id="icons" name={w('Icons', '图标')}><div className="signs">{ICONS.map((name) => <span key={name} title={name}><Icon name={name} /></span>)}</div></Part>
      {/* Only where there is a thumb to reach it. */}
      {narrow && <GlassBar label={w('Parts', '目录')} current={at} page={at} action={{ label: w('To the top', '回到顶部'), icon: 'up', run: () => window.scrollTo(0, 0) }} tabs={[
        { id: 'measures', label: w('Measures', '尺寸'), icon: 'text', run: () => show('measures') },
        { id: 'parts', label: w('Parts', '零件'), icon: 'gear', run: () => show('parts') },
        { id: 'icons', label: w('Icons', '图标'), icon: 'image', run: () => show('icons') },
      ]} />}
      <Over />
      <Notes />
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<Gallery />);
