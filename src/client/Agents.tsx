import * as React from 'react';

import { t } from '../shared/words.ts';
import { abilitiesOf, flip } from './abilities.ts';
import { api, type Ability, type Agent, type Permission } from './api.ts';
import { Icon } from './icons.tsx';
import { useAgents, useWorld } from './library.tsx';
import { AgentMark } from './Marks.tsx';
import { Copied, Group, Levels, MAY, SetRow as Row, type Level } from './parts.tsx';
import { Reach } from './Reach.tsx';
import { useSpaces } from './spaces.tsx';
import { sure } from './ui/Over.tsx';
import { ago, Button, Menu, Pop, say, Switch, Unfold } from './ui/ui.tsx';

const failed = () => say(t('That did not work, try again'), { bad: true });

/** What can be switched, and what comes with it. */
const PARTS: [Ability, string, string][] = [
  ['suggest', t('Comment@ability'), t('Comments and suggested edits')],
  ['write', t('Write@ability'), t('New posts, texts and details')],
  ['publish', t('Publish'), t('Publish, unpublish, share notes')],
  ['delete', t('Delete'), t('Posts, tags, spaces, blocks')],
  ['manage', t('Manage@ability'), t('Spaces, connection, storage, settings')],
];

/** Each of them with a switch of its own. */
export function Abilities({ grant, says = {}, onChange }: { grant: Pick<Agent, 'may' | 'without'>; says?: Partial<Record<Ability, string>>; onChange: (leave: Pick<Agent, 'may' | 'without'>) => void }) {
  const on = abilitiesOf(grant);
  return (
    <ul>
      <li><span>{t('Read@ability')}</span><span>{t('Posts, comments, versions')}</span><span className="agent-always">{t('Always')}</span></li>
      {PARTS.map(([ability, name, covers]) => (
        <li key={ability}>
          <span>{name}</span><span>{says[ability] ?? covers}</span>
          <Switch label={name} on={on.includes(ability)} onChange={() => onChange(flip(grant, ability))} />
        </li>
      ))}
    </ul>
  );
}

function May({ value, onChange }: { value: Permission; onChange: (may: Permission) => void }) {
  return (
    <Pop label={t('Permission')} placement="bottom-end" button={(props) => <Button {...props}>{MAY[value]}<Icon name="down" size={12} /></Button>}>
      {(close) => <Menu onDone={close} items={(Object.keys(MAY) as Level[]).map((id) => ({ id, label: MAY[id], checked: id === value, run: () => onChange(id) }))} />}
    </Pop>
  );
}

function One({ agent, listens, open, onOpen, onChange, onRemove }: {
  agent: Agent;
  listens: boolean;
  open: boolean;
  onOpen: () => void;
  onChange: (leave: Partial<Pick<Agent, 'may' | 'without' | 'spaces'>>) => void;
  onRemove: () => void;
}) {
  const spaces = useSpaces();
  const inside = React.useId();
  const level = agent.without.length ? null : agent.may;
  return (
    <li className="agent" data-open={open || undefined}>
      <button type="button" className="agent-top" aria-expanded={open} aria-controls={inside} onClick={onOpen}>
        <AgentMark name={agent.name} />
        <span className="agent-name">{agent.name}</span>
        <span className="agent-seen">{listens ? t('Listening') : agent.seenAt ? ago(agent.seenAt) : t('Not used yet')}</span>
        <span className="agent-may">{level ? MAY[level] : t('Custom@may')}</span>
        <Icon name="down" size={12} />
      </button>
      <Unfold open={open}>
        <div id={inside} className="agent-in">
          <Levels value={level} onChange={(may) => onChange({ may, without: [] })} />
          <Abilities grant={agent} onChange={onChange} />
          <footer>
            {spaces.length > 1 && <Reach rooms={spaces} value={agent.spaces} onChange={(open) => onChange({ spaces: open })} />}
            <span>{t('Added {when}', { when: ago(agent.createdAt) })}</span>
            <Button className="agent-off" onClick={onRemove}>{t('Disconnect')}</Button>
          </footer>
        </div>
      </Unfold>
    </li>
  );
}

export function Agents() {
  const { library } = useWorld();
  const ears = useAgents();
  const spaces = useSpaces();
  const [agents, setAgents] = React.useState<Agent[] | null>(null);
  const [open, setOpen] = React.useState<string | null>(null);
  const [name, setName] = React.useState('');
  const [level, setLevel] = React.useState<Permission>('publish');
  const [reach, setReach] = React.useState<string[] | null>(null);
  const [made, setMade] = React.useState<{ name: string; key: string } | null>(null);
  const [byKey, setByKey] = React.useState(false);
  const load = React.useCallback(() => api.agents().then(setAgents, () => setAgents((known) => known ?? [])), []);
  React.useEffect(() => {
    void api.agents().then((found) => {
      setAgents(found);
      if (found.length === 1) setOpen(found[0]!.id);
    }, () => setAgents([]));
  }, []);
  // One that was just let in shows up by itself.
  const names = ears.map((ear) => ear.name).join('\n');
  React.useEffect(() => { void load(); }, [load, names]);
  const address = `${library.origin}/mcp`;

  const change = (agent: Agent, leave: Partial<Agent>) => {
    setAgents((known) => known?.map((other) => (other.id === agent.id ? { ...other, ...leave } : other)) ?? null);
    api.allowAgent(agent.id, leave).catch(() => { failed(); void load(); });
  };
  const remove = async (agent: Agent) => {
    if (!await sure(t('Disconnect {name}?', { name: agent.name }), t('Disconnect'))) return;
    api.removeAgent(agent.id).then(() => { void load(); say(t('Disconnected')); }, failed);
  };

  return (
    <>
      <Group>
        <div className="set-key" data-name="MCP"><Copied name={t('Address@link')} text={address} /></div>
        {made ? (
          <div className="set-key set-made">
            <p>{t('The key is shown only once')}</p>
            <Copied name={t('Key')} text={made.key} />
            <div><Button kind="main" onClick={() => setMade(null)}>{t('Done')}</Button></div>
          </div>
        ) : !byKey ? (
          <Row name={t('Connect with a key')}><Button kind="plain" onClick={() => setByKey(true)}>{t('Add')}</Button></Row>
        ) : (
          <form
            className="set-row"
            onSubmit={(event) => {
              event.preventDefault();
              api.addAgent(name, level, reach).then(({ key, agent }) => {
                setMade({ name: agent.name, key });
                setName('');
                setReach(null);
                setByKey(false);
                setOpen(agent.id);
                void load();
              }, () => say(t('The name is taken'), { bad: true }));
            }}
          >
            <input className="field" aria-label={t('Name')} placeholder={t('Name')} autoFocus value={name} maxLength={40} onChange={(event) => setName(event.target.value)} />
            <div>
              {spaces.length > 1 && <Reach rooms={spaces} value={reach} onChange={setReach} />}
              <May value={level} onChange={setLevel} />
              <Button kind="plain" type="submit" disabled={!name.trim()}>{t('Add')}</Button>
            </div>
          </form>
        )}
      </Group>
      {agents && (
        <Group name={t('Connected')}>
          {agents.length === 0 ? <p className="set-note">{t('Nothing connected yet')}</p> : (
            <ul className="agents">
              {agents.map((agent) => (
                <One
                  key={agent.id}
                  agent={agent}
                  listens={ears.some((ear) => ear.name === agent.name && ear.listens)}
                  open={open === agent.id}
                  onOpen={() => setOpen(open === agent.id ? null : agent.id)}
                  onChange={(leave) => change(agent, leave)}
                  onRemove={() => void remove(agent)}
                />
              ))}
            </ul>
          )}
        </Group>
      )}
    </>
  );
}
