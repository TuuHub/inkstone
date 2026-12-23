// Who else writes here: people, and agents by MCP. What an agent may do is one
// row for each thing: by itself, once its owner has said yes, or not at all.

import { useQuery } from '@tanstack/react-query';
import * as React from 'react';

import { way, type Way } from '#core/shared/may.ts';
import { t } from '#core/shared/words.ts';
import { abilitiesOf, leaveFor } from '../abilities.ts';
import { ask, askAgain, useAskAgain, useChange } from '../answers.ts';
import { api, type Agent } from '../api.ts';
import { Conventions } from '../conventions.tsx';
import { Ask } from '../Docs.tsx';
import { Icon, type IconName } from '../icons.tsx';
import { useAgents, useWorld } from '../library.tsx';
import { AgentMark } from '../Marks.tsx';
import { Copied, Group, NoAnswer, SetRow as Row, Tabs } from '../parts.tsx';
import { Members } from '../People.tsx';
import { Reach } from '../Reach.tsx';
import { useSpaces } from '../spaces.tsx';
import { sure } from '../ui/Over.tsx';
import { ago, Button, say, Unfold } from '../ui/ui.tsx';
import { failed, showWhole } from './parts.tsx';

// --- One of them ----------------------------------------------------------------------

type Asked = 'publish' | 'delete' | 'manage';
/** Suggesting is what is left of writing when it is taken away. */
type Edits = 'do' | 'suggest' | 'no';
type Rights = Record<Asked, Way> & { write: Edits };
type Leave = Partial<Pick<Agent, 'may' | 'without' | 'asks' | 'spaces'>>;

function rightsOf(agent: Agent): Rights {
  const can = abilitiesOf(agent);
  return { write: can.includes('write') ? 'do' : can.includes('suggest') ? 'suggest' : 'no', publish: way(agent, 'publish'), delete: way(agent, 'delete'), manage: way(agent, 'manage') };
}
function leaveOf({ write, ...rest }: Rights): Leave {
  const those = (how: Way) => (Object.keys(rest) as Asked[]).filter((one) => rest[one] === how);
  return { ...leaveFor([...(write === 'no' ? [] : ['suggest' as const]), ...(write === 'do' ? ['write' as const] : []), ...those('do')]), asks: those('ask') };
}

/** The one thing worth knowing of all of it. */
function inShort({ write, publish, delete: removes, manage }: Rights): string {
  if (publish === 'ask') return t('Asks before publishing');
  if (removes === 'ask') return t('Asks before deleting');
  if (manage === 'ask') return t('Asks before changing settings');
  if (publish === 'do') return t('Can publish');
  return write === 'do' ? t('Can edit') : write === 'suggest' ? t('Suggests only') : t('Reads only');
}

const EDITS: [Edits, string][] = [['do', t('Allow')], ['suggest', t('Suggest only')], ['no', t('Never')]];
const WAYS: [Way, string][] = [['do', t('Allow')], ['ask', t('Ask@way')], ['no', t('Never')]];
const THINGS: [Asked, string, IconName][] = [['publish', t('Publish'), 'upload'], ['delete', t('Delete'), 'trash'], ['manage', t('Change settings'), 'gear']];

function One({ agent, listens, open, onOpen, onChange, onRemove }: { agent: Agent; listens: boolean; open: boolean; onOpen: () => void; onChange: (leave: Leave) => void; onRemove: () => void }) {
  const spaces = useSpaces();
  const inside = React.useId();
  const rights = rightsOf(agent);
  const change = (set: Partial<Rights>) => onChange(leaveOf({ ...rights, ...set }));
  return (
    <li className="set-box" data-open={open || undefined}>
      <button type="button" className="set-row set-tall" aria-expanded={open} aria-controls={inside} onClick={onOpen}>
        <span className="set-face"><AgentMark name={agent.name} /></span>
        <span className="set-who"><b>{agent.name}</b><small>{listens ? t('Listening') : agent.seenAt ? t('Active {when}', { when: ago(agent.seenAt) }) : t('Not used yet')}</small></span>
        <span className="set-aside">{inShort(rights)}</span>
        <Icon name="down" size={12} />
      </button>
      <Unfold open={open}>
        <div id={inside} className="set-fold">
          <Row name={t('Edit posts')} icon="pencil"><Tabs label={t('Edit posts')} value={rights.write} options={EDITS} onChange={(write) => change({ write })} /></Row>
          {THINGS.map(([id, name, icon]) => <Row key={id} name={name} icon={icon}><Tabs label={name} value={rights[id]} options={WAYS} onChange={(how) => change({ [id]: how })} /></Row>)}
          {spaces.length > 1 && <Row name={t('Spaces')} icon="grid"><Reach kind="plain" rooms={spaces} value={agent.spaces} onChange={(some) => onChange({ spaces: some })} /></Row>}
          <div className="set-row set-end"><Button className="set-off" onClick={onRemove}>{t('Disconnect')}</Button></div>
        </div>
      </Unfold>
    </li>
  );
}

// --- Letting one in -----------------------------------------------------------------------

/** For a program that cannot open a browser: a key goes with the address. */
function Connect({ onAdded }: { onAdded: () => void }) {
  const { library } = useWorld();
  const address = `${library.origin}/mcp`;
  const [name, setName] = React.useState<string | null>(null);
  const [key, setKey] = React.useState<string | null>(null);
  const add = (event: React.FormEvent) => {
    event.preventDefault();
    // It writes, and asks before anything goes out. More can be allowed once it is there.
    api.addAgent(name!, 'write').then(({ key: made }) => { setKey(made); setName(null); onAdded(); }, () => say(t('The name is taken'), { bad: true }));
  };
  return (
    <Group name={t('Connect an agent')} tail={<Ask of="agents" />}>
      <Row name={t('MCP address')} icon="link">
        <span className="set-aside">{address}</span>
        <Button kind="plain" icon="copy" onClick={() => void navigator.clipboard.writeText(address).then(() => say(t('Copied')))}>{t('Copy')}</Button>
      </Row>
      <Row name={t('Access key@agent')} icon="key">{name === null && <Button kind="plain" onClick={() => { setKey(null); setName(''); }}>{t('Create')}</Button>}</Row>
      <Unfold open={name !== null}>
        <form className="set-row" ref={showWhole} onSubmit={add}>
          <input className="field" aria-label={t('Name')} placeholder={t('Name of the agent')} autoFocus autoComplete="off" data-1p-ignore="" value={name ?? ''} maxLength={40} onChange={(event) => setName(event.target.value)} />
          <div>
            <Button onClick={() => setName(null)}>{t('Cancel')}</Button>
            <Button kind="main" type="submit" disabled={!name?.trim()}>{t('Create')}</Button>
          </div>
        </form>
      </Unfold>
      <Unfold open={key !== null}>
        <div className="set-key" ref={showWhole}>
          <p>{t('The key is shown only once')}</p>
          <Copied name={t('Key')} text={key ?? ''} />
          <div><Button kind="main" onClick={() => setKey(null)}>{t('Done')}</Button></div>
        </div>
      </Unfold>
    </Group>
  );
}

// --- The page ----------------------------------------------------------------------------------

export function Team() {
  const ears = useAgents();
  const agents = useQuery(ask.agents);
  const change = useChange<Agent, Leave>(ask.agents, api.allowAgent, failed);
  const spaces = useSpaces();
  const [open, setOpen] = React.useState<string | null | undefined>();
  // The only one there is stands open.
  if (agents.data && open === undefined) setOpen(agents.data.length === 1 ? agents.data[0]!.id : null);
  // One that was just let in shows up by itself.
  useAskAgain(ask.agents, ears.map((ear) => ear.name).join('\n'));
  const remove = async (agent: Agent) => {
    if (!await sure(t('Disconnect {name}?', { name: agent.name }), t('Disconnect'))) return;
    api.removeAgent(agent.id).then(() => { askAgain(ask.agents); say(t('Disconnected')); }, failed);
  };
  return (
    <>
      <Members />
      <NoAnswer to={agents} />
      {Boolean(agents.data?.length) && (
        <Group name={t('Agents')} bare>
          <ul className="set-stack">
            {agents.data!.map((agent) => (
              <One
                key={agent.id}
                agent={agent}
                listens={ears.some((ear) => ear.name === agent.name && ear.listens)}
                open={open === agent.id}
                onOpen={() => setOpen(open === agent.id ? null : agent.id)}
                onChange={(leave) => change(agent.id, leave)}
                onRemove={() => void remove(agent)}
              />
            ))}
          </ul>
        </Group>
      )}
      {(Boolean(agents.data?.length) || spaces.some(({ conventions }) => conventions)) && <Conventions />}
      <Connect onAdded={() => askAgain(ask.agents)} />
    </>
  );
}
