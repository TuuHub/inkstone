import { startRegistration } from '@simplewebauthn/browser';
import * as React from 'react';

import { api, type Agent, type Permission } from './api.ts';
import { Icon } from './icons.tsx';
import { importGhost, readGhost, type GhostExport, type Imported } from './import-ghost.ts';
import { useWorld } from './library.tsx';
import { Head } from './parts.tsx';
import { setTheme, useTheme, type Theme } from './theme.ts';
import { ago, Button, Menu, Pop, say } from './ui/ui.tsx';

const MAY: Record<Permission, { name: string; hint: string }> = {
  read: { name: '只能读', hint: '看文章，不能改' },
  write: { name: '能写', hint: '发布前会先问你' },
  publish: { name: '能写也能发布', hint: '不问你就能发' },
};
const LEVELS = Object.keys(MAY) as Permission[];

const Section = ({ name, note, children }: { name: string; note?: string; children: React.ReactNode }) => (
  <section className="set"><h2>{name}</h2>{note && <p className="set-note">{note}</p>}{children}</section>
);

function May({ value, onChange }: { value: Permission; onChange: (may: Permission) => void }) {
  return (
    <Pop label="能做什么" button={(props) => <Button kind="plain" {...props}>{MAY[value].name}<Icon name="down" size={12} /></Button>}>
      {(close) => <Menu onDone={close} items={LEVELS.map((id) => ({ id, label: MAY[id].name, hint: MAY[id].hint, checked: id === value, run: () => onChange(id) }))} />}
    </Pop>
  );
}

function Agents() {
  const { library } = useWorld();
  const [agents, setAgents] = React.useState<Agent[] | null>(null);
  const [name, setName] = React.useState('');
  const [level, setLevel] = React.useState<Permission>('write');
  const [made, setMade] = React.useState<{ name: string; key: string } | null>(null);
  const load = React.useCallback(() => { api.agents().then(setAgents, () => setAgents([])); }, []);
  React.useEffect(load, [load]);
  const failed = () => say('没有成功，检查一下网络再试', { bad: true });
  const command = made && `claude mcp add --transport http ${library.name.toLowerCase().replace(/[^a-z0-9]+/gu, '-').replace(/^-|-$/gu, '') || 'inkstone'} ${library.origin}/mcp --header "Authorization: Bearer ${made.key}"`;
  const copy = (text: string) => void navigator.clipboard.writeText(text).then(() => say('复制了'));
  return (
    <Section name="Agent" note="每个 agent 有自己的名字和钥匙。它写的会标出来，随时能整笔撤回">
      {agents && agents.length > 0 && (
        <ul className="set-list">
          {agents.map((agent) => (
            <li key={agent.id}>
              <Icon name="spark" />
              <span><b>{agent.name}</b><span>{agent.seenAt ? `${ago(agent.seenAt)}来过` : '还没来过'}</span></span>
              <May value={agent.may} onChange={(may) => void api.allowAgent(agent.id, may).then(load, failed)} />
              <Button icon="trash" label={`收回 ${agent.name} 的钥匙`} onClick={() => void api.removeAgent(agent.id).then(() => { load(); say(`${agent.name} 进不来了`); }, failed)} />
            </li>
          ))}
        </ul>
      )}
      {made ? (
        <div className="set-key">
          <p>{made.name} 的钥匙只显示这一次。在 Claude Code 里运行：</p>
          <code>{command}</code>
          <div>
            <Button kind="main" icon="copy" onClick={() => copy(command!)}>复制命令</Button>
            <Button onClick={() => copy(made.key)}>只复制钥匙</Button>
            <Button onClick={() => setMade(null)}>存好了</Button>
          </div>
          <p className="set-note">别的 agent 用同一个地址 {library.origin}/mcp，把钥匙放在 Authorization: Bearer 后面</p>
        </div>
      ) : (
        <form
          className="set-form"
          onSubmit={(event) => {
            event.preventDefault();
            api.addAgent(name, level).then(({ key, agent }) => {
              setMade({ name: agent.name, key });
              setName('');
              load();
            }, () => say('这个名字用不了，换一个', { bad: true }));
          }}
        >
          <input className="field" aria-label="名字" placeholder="名字，比如 Claude" value={name} maxLength={40} onChange={(event) => setName(event.target.value)} />
          <May value={level} onChange={setLevel} />
          <Button kind="main" type="submit" disabled={!name.trim()}>加一个 agent</Button>
        </form>
      )}
    </Section>
  );
}

function Import() {
  const world = useWorld();
  const files = React.useRef<HTMLInputElement>(null);
  const [found, setFound] = React.useState<GhostExport | null>(null);
  const [home, setHome] = React.useState(() => URL.parse(world.library.site.post)?.origin ?? '');
  const [adopt, setAdopt] = React.useState(true);
  const [step, setStep] = React.useState<number | null>(null);
  const [done, setDone] = React.useState<Imported | null>(null);
  const needsHome = found?.posts.some((post) => post.html?.includes('__GHOST_URL__')) ?? false;
  const published = found?.posts.filter((post) => post.status === 'published').length ?? 0;

  const run = async () => {
    if (!found) return;
    setStep(0);
    try {
      const result = await importGhost(world, found, home.replace(/\/$/u, ''), setStep);
      // The server has to have every text before it can call them published.
      while (world.sync.status !== 'synced') await new Promise((resolve) => { window.setTimeout(resolve, 200); });
      if (adopt) for (const id of result.live) await api.adopt(id);
      setDone(result);
      setFound(null);
    } catch {
      say('导入中断了，已经进来的都在，再选一次文件会接着来', { bad: true });
    } finally {
      setStep(null);
    }
  };

  return (
    <Section name="从 Ghost 导入" note="在 Ghost 后台的设置里导出内容，得到一个 .json 文件。文章的网址和编号都不变">
      <input
        ref={files}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = '';
          setDone(null);
          void file?.text().then((text) => setFound(readGhost(text))).catch(() => say('这不像 Ghost 的导出文件', { bad: true }));
        }}
      />
      {!found && <Button kind="plain" icon="upload" onClick={() => files.current?.click()}>选文件</Button>}
      {found && (
        <div className="set-key">
          <p>有 {found.posts.length} 篇，其中 {published} 篇已发布</p>
          {needsHome && <label>图片在哪个网址<input className="field" value={home} onChange={(event) => setHome(event.target.value)} /></label>}
          {published > 0 && <label className="set-check"><input type="checkbox" checked={adopt} onChange={(event) => setAdopt(event.target.checked)} />已发布的直接算作在线上，不通知网站</label>}
          <div>
            <Button kind="main" disabled={step !== null} onClick={() => void run()}>{step === null ? '导入' : `正在导入 ${step}/${found.posts.length}`}</Button>
            <Button disabled={step !== null} onClick={() => setFound(null)}>算了</Button>
          </div>
        </div>
      )}
      {done && (
        <p>
          进来了 {done.posts} 篇{done.translations ? `，${done.translations} 个译文并进了原文` : ''}
          {done.skipped.length > 0 && `。这几篇已经有了，跳过：${done.skipped.join('、')}`}
        </p>
      )}
    </Section>
  );
}

export function Settings({ sideOpen }: { sideOpen: boolean }) {
  const { library, sync } = useWorld();
  const theme = useTheme();
  const [keys, setKeys] = React.useState(library.passkeys);
  return (
    <>
      <Head sideOpen={sideOpen}><h1 className="head-title">设置</h1></Head>
      <div className="scroll">
        <div className="sets">
          <Section name="外观">
            <div className="tabs" role="group" aria-label="外观">
              {([['system', '跟随系统'], ['light', '浅色'], ['dark', '深色']] as [Theme, string][]).map(([id, name]) => <button key={id} type="button" aria-pressed={theme === id} onClick={() => setTheme(id)}>{name}</button>)}
            </div>
          </Section>
          <Section name="登录" note={keys ? `有 ${keys} 把通行密钥，下次用指纹或面容就能进来` : '加一把通行密钥，下次用指纹或面容就能进来，不用再去服务器上拿链接'}>
            <div className="set-form">
              <Button
                kind="plain"
                icon="key"
                onClick={() => void (async () => {
                  try {
                    await api.addPasskey(await startRegistration({ optionsJSON: await api.passkeyOptions() }));
                    setKeys(keys + 1);
                    say('加好了');
                  } catch (error) {
                    if (!(error instanceof Error && error.name === 'NotAllowedError')) say('没有加成，换个设备或浏览器试试', { bad: true });
                  }
                })()}
              >
                加一把通行密钥
              </Button>
              <Button onClick={() => {
                if (sync.status !== 'synced' && !window.confirm('还有改动没传到服务器，退出会丢掉它们')) return;
                void api.logout().catch(() => undefined).then(() => sync.signOut()).then(() => {
                  localStorage.removeItem('library');
                  window.location.assign('/');
                });
              }}
              >
                退出登录
              </Button>
            </div>
          </Section>
          <Agents />
          <Import />
        </div>
      </div>
    </>
  );
}
