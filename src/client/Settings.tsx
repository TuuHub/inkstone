import { startRegistration } from '@simplewebauthn/browser';
import * as React from 'react';

import type { SettingsFields } from '../shared/model.ts';
import { api, type Agent, type Permission } from './api.ts';
import { Icon } from './icons.tsx';
import { languageName, ownName, useSettings, useWorld } from './library.tsx';
import { FONT_NAMES, isInk, loadFace } from './look.ts';
import { AgentMark, Logo } from './Marks.tsx';
import type { Imported, Shelf } from './outside/import.ts';
import { Head, Line } from './parts.tsx';
import { keepPicture } from './sync/files.ts';
import { setTheme, useTheme, type Theme } from './theme.ts';
import { ago, Button, Menu, Picker, Pop, say, Switch } from './ui/ui.tsx';

const failed = () => say('没有成功，再试一次', { bad: true });

const Section = ({ name, children }: { name: string; children: React.ReactNode }) => (
  <section className="set"><h2>{name}</h2>{children}</section>
);
const Row = ({ name, children }: { name: string; children: React.ReactNode }) => (
  <div className="set-row"><span>{name}</span><div>{children}</div></div>
);

/** One of a few, all of them in sight. */
function Tabs<Id extends string>({ label, value, options, onChange, className = '' }: {
  label: string;
  value: Id;
  options: [Id, string][];
  onChange: (id: Id) => void;
  className?: string;
}) {
  return (
    <div className={`tabs ${className}`} role="group" aria-label={label}>
      {options.map(([id, name]) => <button key={id} type="button" data-id={id} aria-pressed={value === id} onClick={() => onChange(id)}>{name}</button>)}
    </div>
  );
}

// --- The site ----------------------------------------------------------------------

function Site() {
  const { sync } = useWorld();
  const settings = useSettings();
  const { name, logo } = settings;
  const files = React.useRef<HTMLInputElement>(null);
  const [busy, setBusy] = React.useState(false);
  const take = (file: File | undefined) => {
    if (!file?.type.startsWith('image/')) return;
    setBusy(true);
    Promise.all([keepPicture(file), isInk(file)]).then(([src, logoInk]) => sync.set({ logo: src, logoInk }), () => say('上传失败，再试一次', { bad: true })).finally(() => setBusy(false));
  };
  return (
    <Section name="站点">
      <Row name="Logo">
        {logo && <Button onClick={() => sync.set({ logo: '', logoInk: false })}>移除</Button>}
        <button
          type="button"
          className="set-logo"
          aria-label="更换 Logo"
          disabled={busy}
          onClick={() => files.current?.click()}
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => { event.preventDefault(); take(event.dataTransfer.files[0]); }}
        >
          <Logo of={settings} size={28} />
        </button>
        <input ref={files} type="file" accept="image/*" hidden onChange={(event) => { take(event.target.files?.[0]); event.target.value = ''; }} />
      </Row>
      <Row name="名称">
        <Line label="名称" value={name} check={(text) => (text ? { good: text.slice(0, 80) } : { bad: '不能为空' })} onSave={(text) => sync.set({ name: text })} />
      </Row>
    </Section>
  );
}

// --- How it looks --------------------------------------------------------------------

const ACCENTS: [string, string][] = [['', '墨'], ['#4c62b8', '靛蓝'], ['#3f7d5e', '松绿'], ['#a65a2e', '赭石'], ['#a3456b', '梅红']];

function Accent() {
  const { sync } = useWorld();
  const { accent } = useSettings();
  const own = accent !== '' && !ACCENTS.some(([colour]) => colour === accent);
  return (
    <div className="swatches" role="group" aria-label="强调色">
      {ACCENTS.map(([colour, name]) => (
        <button key={name} type="button" className="swatch" title={name} aria-label={name} aria-pressed={accent === colour} style={colour ? { background: colour } : undefined} onClick={() => sync.set({ accent: colour })} />
      ))}
      <label className="swatch swatch-own" title="自选" data-on={own || undefined} style={own ? { background: accent } : undefined}>
        <input type="color" aria-label="自选" value={accent || '#4c62b8'} onChange={(event) => sync.set({ accent: event.target.value })} />
      </label>
    </div>
  );
}

function Look() {
  const { sync } = useWorld();
  const theme = useTheme();
  const { font } = useSettings();
  // Each face says its own name.
  React.useEffect(() => { for (const [id] of FONT_NAMES) void loadFace(id).catch(() => undefined); }, []);
  return (
    <Section name="外观">
      <Row name="主题"><Tabs<Theme> label="主题" value={theme} options={[['system', '跟随系统'], ['light', '浅色'], ['dark', '深色']]} onChange={setTheme} /></Row>
      <Row name="强调色"><Accent /></Row>
      <Row name="正文字体"><Tabs label="正文字体" className="faces" value={font} options={FONT_NAMES} onChange={(next) => sync.set({ font: next })} /></Row>
      <p className="set-sample" aria-hidden="true">落霞与孤鹜齐飞，秋水共长天一色。 Aa 123</p>
    </Section>
  );
}

// --- Languages -------------------------------------------------------------------------

const LANGUAGES = [
  'zh', 'zh-Hant', 'en', 'ja', 'ko', 'es', 'fr', 'de', 'pt', 'it', 'nl', 'ru', 'uk', 'pl', 'cs', 'sv', 'da', 'nb', 'fi', 'hu', 'ro', 'el', 'tr',
  'ar', 'he', 'fa', 'hi', 'bn', 'ta', 'th', 'vi', 'id', 'ms', 'tl',
];

function PickLanguage({ without, onPick }: { without: string[]; onPick: (lang: string) => void }) {
  const [query, setQuery] = React.useState('');
  const words = query.trim().toLowerCase();
  const found = LANGUAGES.filter((code) => !without.includes(code) && `${code} ${ownName(code)} ${languageName(code)}`.toLowerCase().includes(words));
  return (
    <Picker
      placeholder="搜索语言"
      query={query}
      onQuery={setQuery}
      note={found.length ? null : '没有结果'}
      choices={found.map((code) => ({ id: code, label: ownName(code), hint: ownName(code) === languageName(code) ? undefined : languageName(code) }))}
      onPick={onPick}
    />
  );
}

function Languages() {
  const { sync } = useWorld();
  const { languages, translate } = useSettings();
  const [main, ...others] = languages as [string, ...string[]];
  return (
    <Section name="语言">
      <Row name="写作语言">
        <Pop label="写作语言" className="hang-picker" placement="bottom-end" button={(props) => <Button {...props}>{ownName(main)}<Icon name="down" size={12} /></Button>}>
          {(close) => <PickLanguage without={[main]} onPick={(code) => { sync.set({ languages: [code, ...others.filter((other) => other !== code)] }); close(); }} />}
        </Pop>
      </Row>
      <Row name="译文">
        <span className="chips">
          {others.map((code) => (
            <button key={code} type="button" className="chip" title={`移除${languageName(code)}`} onClick={() => sync.set({ languages: languages.filter((other) => other !== code) })}>{ownName(code)}<Icon name="close" size={10} /></button>
          ))}
          <Pop label="添加译文" className="hang-picker" placement="bottom-end" button={(props) => <Button icon="plus" label="添加译文" {...props} />}>
            {(close) => <PickLanguage without={languages} onPick={(code) => { sync.set({ languages: [...languages, code] }); close(); }} />}
          </Pop>
        </span>
      </Row>
      {others.length > 0 && <Row name="新文章默认带译文"><Switch label="新文章默认带译文" on={translate} onChange={(on) => sync.set({ translate: on })} /></Row>}
    </Section>
  );
}

// --- What not every site has -----------------------------------------------------------------

const EXTRAS: [keyof Pick<SettingsFields, 'music' | 'credits' | 'comments'>, string][] = [['music', 'Apple Music'], ['credits', 'AI 声明'], ['comments', '评论']];

function Extras() {
  const { sync } = useWorld();
  const settings = useSettings();
  return (
    <Section name="功能">
      {EXTRAS.map(([key, name]) => <Row key={key} name={name}><Switch label={name} on={settings[key]} onChange={(on) => sync.set({ [key]: on })} /></Row>)}
    </Section>
  );
}

// --- Agents -----------------------------------------------------------------------------------

const MAY: Record<Permission, string> = { read: '只读', write: '可编辑', publish: '可发布' };
const LEVELS = Object.keys(MAY) as Permission[];

function May({ value, onChange }: { value: Permission; onChange: (may: Permission) => void }) {
  return (
    <Pop label="权限" placement="bottom-end" button={(props) => <Button {...props}>{MAY[value]}<Icon name="down" size={12} /></Button>}>
      {(close) => <Menu onDone={close} items={LEVELS.map((id) => ({ id, label: MAY[id], checked: id === value, run: () => onChange(id) }))} />}
    </Pop>
  );
}

function Copied({ name, text }: { name: string; text: string }) {
  return (
    <div className="set-copy">
      <span>{name}</span>
      <code>{text}</code>
      <Button icon="copy" label={`复制${name}`} onClick={() => void navigator.clipboard.writeText(text).then(() => say('已复制'))} />
    </div>
  );
}

function Agents() {
  const { library } = useWorld();
  const settings = useSettings();
  const [agents, setAgents] = React.useState<Agent[] | null>(null);
  const [name, setName] = React.useState('');
  const [level, setLevel] = React.useState<Permission>('write');
  const [made, setMade] = React.useState<{ name: string; key: string } | null>(null);
  const load = React.useCallback(() => { api.agents().then(setAgents, () => setAgents([])); }, []);
  React.useEffect(load, [load]);
  const address = `${library.origin}/mcp`;
  const called = settings.name.toLowerCase().replace(/[^a-z0-9]+/gu, '-').replace(/^-|-$/gu, '') || 'inkstone';
  return (
    <Section name="Agent">
      {agents?.map((agent) => (
        <div key={agent.id} className="set-row set-agent">
          <AgentMark name={agent.name} />
          <span>{agent.name}<span>{agent.seenAt ? ago(agent.seenAt) : '未使用'}</span></span>
          <div>
            <May value={agent.may} onChange={(may) => void api.allowAgent(agent.id, may).then(load, failed)} />
            <Button icon="trash" label={`移除 ${agent.name}`} onClick={() => void api.removeAgent(agent.id).then(() => { load(); say(`${agent.name} 已移除`); }, failed)} />
          </div>
        </div>
      ))}
      {made ? (
        <div className="set-key">
          <p>密钥只显示这一次</p>
          <Copied name="地址" text={address} />
          <Copied name="密钥" text={made.key} />
          <Copied name="Claude Code" text={`claude mcp add --transport http ${called} ${address} --header "Authorization: Bearer ${made.key}"`} />
          <div><Button kind="main" onClick={() => setMade(null)}>完成</Button></div>
        </div>
      ) : (
        <form
          className="set-row"
          onSubmit={(event) => {
            event.preventDefault();
            api.addAgent(name, level).then(({ key, agent }) => {
              setMade({ name: agent.name, key });
              setName('');
              load();
            }, () => say('名字已被占用', { bad: true }));
          }}
        >
          <input className="field" aria-label="名字" placeholder="名字" value={name} maxLength={40} onChange={(event) => setName(event.target.value)} />
          <div>
            <May value={level} onChange={setLevel} />
            <Button kind="plain" type="submit" disabled={!name.trim()}>添加</Button>
          </div>
        </form>
      )}
    </Section>
  );
}

// --- Import --------------------------------------------------------------------------------------

const TAKES = '.json,.xml,.zip,.md,.markdown,.mdx,.txt,.html,.htm';

function Import() {
  const world = useWorld();
  const files = React.useRef<HTMLInputElement>(null);
  const [shelf, setShelf] = React.useState<Shelf | null>(null);
  const [reading, setReading] = React.useState(false);
  const [over, setOver] = React.useState(false);
  const [home, setHome] = React.useState(() => URL.parse(world.library.site.post)?.origin ?? '');
  const [adopt, setAdopt] = React.useState(true);
  const [step, setStep] = React.useState<number | null>(null);
  const [done, setDone] = React.useState<Imported | null>(null);
  const live = shelf?.posts.filter((post) => post.live).length ?? 0;
  const count = shelf?.posts.length ?? 0;

  const look = async (picked: File[]) => {
    if (!picked.length) return;
    setDone(null);
    setReading(true);
    try {
      const { readShelf } = await import('./outside/import.ts');
      setShelf(await readShelf(picked));
    } catch {
      say('没有找到文章', { bad: true });
    } finally {
      setReading(false);
    }
  };

  const run = async () => {
    if (!shelf) return;
    setStep(0);
    try {
      const { bringIn } = await import('./outside/import.ts');
      const result = await bringIn(world, shelf, home.replace(/\/$/u, ''), setStep);
      // The server has to have every text before it can call them published.
      while (world.sync.status !== 'synced') await new Promise((resolve) => { window.setTimeout(resolve, 200); });
      if (adopt) for (const id of result.live) await api.adopt(id);
      setDone(result);
      setShelf(null);
    } catch {
      say('导入中断，重选文件可继续', { bad: true });
    } finally {
      setStep(null);
    }
  };

  return (
    <Section name="导入">
      <input ref={files} type="file" accept={TAKES} multiple hidden onChange={(event) => { const picked = [...event.target.files ?? []]; event.target.value = ''; void look(picked); }} />
      {!shelf && (
        <div
          className="set-row set-drop"
          data-over={over || undefined}
          onDragOver={(event) => { if (event.dataTransfer.types.includes('Files')) { event.preventDefault(); setOver(true); } }}
          onDragLeave={() => setOver(false)}
          onDrop={(event) => { event.preventDefault(); setOver(false); void look([...event.dataTransfer.files]); }}
        >
          <span>WordPress、Ghost、Markdown、HTML</span>
          <div><Button kind="plain" disabled={reading} onClick={() => files.current?.click()}>{reading ? '读取中' : '选择文件'}</Button></div>
        </div>
      )}
      {shelf && (
        <div className="set-key">
          <p>{shelf.from}，{count} 篇{live > 0 && `，${live} 篇已发布`}</p>
          {shelf.home && <label>原站网址<input className="field" value={home} onChange={(event) => setHome(event.target.value)} /></label>}
          {live > 0 && <label className="set-check"><input type="checkbox" checked={adopt} onChange={(event) => setAdopt(event.target.checked)} />保留已发布状态</label>}
          <div>
            <Button kind="main" disabled={step !== null} onClick={() => void run()}>{step === null ? '导入' : `${step}/${count}`}</Button>
            <Button disabled={step !== null} onClick={() => setShelf(null)}>取消</Button>
          </div>
        </div>
      )}
      {done && (
        <p className="set-note">
          已导入 {done.posts} 篇{done.translations > 0 && `，${done.translations} 个译文`}
          {done.skipped.length > 0 && `。跳过：${done.skipped.join('、')}`}
        </p>
      )}
    </Section>
  );
}

// --- The page ---------------------------------------------------------------------------------------

function Account() {
  const { library, sync } = useWorld();
  const [keys, setKeys] = React.useState(library.passkeys);
  const add = async () => {
    try {
      await api.addPasskey(await startRegistration({ optionsJSON: await api.passkeyOptions() }));
      setKeys(keys + 1);
      say('已添加');
    } catch (error) {
      if (!(error instanceof Error && error.name === 'NotAllowedError')) failed();
    }
  };
  const leave = () => {
    if (sync.status !== 'synced' && !window.confirm('还有改动没有同步，退出会丢失')) return;
    void api.logout().catch(() => undefined).then(() => sync.signOut()).then(() => {
      localStorage.removeItem('library');
      window.location.assign('/');
    });
  };
  return (
    <Section name="登录">
      <Row name={keys ? `${keys} 把通行密钥` : '通行密钥'}><Button kind="plain" onClick={() => void add()}>添加</Button></Row>
      <Row name="这台设备"><Button kind="plain" onClick={leave}>退出登录</Button></Row>
    </Section>
  );
}

export function Settings({ sideOpen }: { sideOpen: boolean }) {
  return (
    <>
      <Head sideOpen={sideOpen}><h1 className="head-title">设置</h1></Head>
      <div className="scroll">
        <div className="sets">
          <Site />
          <Look />
          <Languages />
          <Extras />
          <Agents />
          <Account />
          <Import />
        </div>
      </div>
    </>
  );
}
