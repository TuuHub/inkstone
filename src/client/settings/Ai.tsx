// The model that translates, answers and designs: whose it is, with what key,
// and which one. The key goes to the server and is never shown again.

import { useQuery } from '@tanstack/react-query';
import * as React from 'react';

import type { ModelMaker, ModelSettings, ModelTrouble } from '#core/shared/models.ts';
import { t } from '#core/shared/words.ts';
import { answers, ask, heard } from '../answers.ts';
import { api, Refused } from '../api.ts';
import { Mark } from '../Marks.tsx';
import { Group, Line, NoAnswer, SetRow as Row } from '../parts.tsx';
import { Button, Icon, Pic, Pics, Picker, Pop, say } from '../ui/ui.tsx';
import { BaseUrl, KeyRow } from './parts.tsx';

/** In words, with what the service itself said about it. */
export function modelTrouble({ kind, said }: ModelTrouble): string {
  const words = {
    key: t('The service rejected the API token'), busy: t('The service is busy, or its credit is used up'), missing: t('The service does not have this model'),
    inside: t('This address is inside the server’s own network'), unreachable: t('The AI service does not answer'), other: t('The AI service could not do it'),
  }[kind];
  return said ? t('{what}: {why}', { what: words, why: said }) : words;
}
/** Asking again changes nothing about it. */
export const needsOwner = ({ kind }: ModelTrouble) => kind === 'key' || kind === 'missing' || kind === 'inside';

/** `keys`: where one is to be had. */
const SERVICES: { id: ModelMaker; name: string; keys?: string }[] = [
  { id: 'openai', name: 'OpenAI', keys: 'https://platform.openai.com/api-keys' },
  { id: 'anthropic', name: 'Claude', keys: 'https://platform.claude.com/settings/keys' },
  { id: 'google', name: 'Gemini', keys: 'https://aistudio.google.com/apikey' },
  { id: 'deepseek', name: 'DeepSeek', keys: 'https://platform.deepseek.com/api_keys' },
  { id: 'openrouter', name: 'OpenRouter', keys: 'https://openrouter.ai/settings/keys' },
  { id: 'custom', name: t('Custom@service') },
];

const hold = (now: ModelSettings) => heard(ask.modelSettings, now);
/** The page shows it at once, and the answer of the last one asked is what stands. */
let sending: Promise<unknown> = Promise.resolve();
function choose(set: { maker?: ModelMaker; address?: string; models?: Partial<Record<ModelMaker, string>> }): void {
  answers.setQueryData(ask.modelSettings.queryKey, (now) => now && { ...now, models: set.maker ? [] : now.models, choice: { ...now.choice, ...set, models: { ...now.choice.models, ...set.models } } });
  const mine: Promise<unknown> = sending.then(() => api.chooseModel(set)).then((next) => { if (sending === mine) void hold(next); }, (error: unknown) => {
    const why = error instanceof Refused ? error.data.error : null;
    say(why === 'inside' ? modelTrouble({ kind: 'inside' }) : why === 'demo' ? t('The demo asks no service of your own') : t('Failed, try again'), { bad: true });
    void answers.invalidateQueries({ queryKey: ask.modelSettings.queryKey });
  });
  sending = mine;
}

export function Ai() {
  const asked = useQuery(ask.modelSettings);
  const settings = asked.data;
  if (!settings) return <NoAnswer to={asked} />;
  const { choice: { maker, models, address }, keys, now } = settings;
  const pick = (model: string) => choose({ models: { [maker]: model } });
  const service = SERVICES.find(({ id }) => id === maker)!;
  return (
    <Group bare>
      <Pics label={t('AI service')} inRow={3} tall={72}>
        {SERVICES.map(({ id, name }) => <Pic key={id} name={name} on={maker === id} onPick={() => choose({ maker: id })}>{id === 'custom' ? <Icon name="link" /> : <Mark provider={id} name={name} />}</Pic>)}
      </Pics>
      <div className="set-box">
        {maker === 'custom' && <BaseUrl value={address} onSave={(next) => choose({ address: next })} />}
        <KeyRow key={maker} name="API Token" there={keys[maker] ? t('Set@key') : null} placeholder={maker === 'custom' ? t('Optional@key') : t('Paste here')} onSave={(key) => api.setModelKey(maker, key).then(hold)}>
          {service.keys && <a className="button button-plain" href={service.keys} target="_blank" rel="noreferrer">{t('Get a key')}<Icon name="out" /></a>}
        </KeyRow>
        <Row icon="block" name={t('Model')}>
          {settings.models.length
            ? <PickModel key={maker} value={models[maker]} known={settings.models} onPick={pick} />
            : <Line key={maker} label={t('Model')} placeholder={t('Name of the model')} value={models[maker]} onSave={pick} />}
        </Row>
        {now && <InUse key={`${now.from} ${now.model} ${maker} ${address} ${keys[maker]}`} {...now} />}
      </div>
      <p className="set-note">{t('It translates posts, answers questions in the help, and makes blocks and widgets. What it needs for that is sent to the service.')}</p>
    </Group>
  );
}

/** From those that are known of, or any other by its name. */
function PickModel({ value, known, onPick }: { value: string; known: ModelSettings['models']; onPick: (model: string) => void }) {
  const [query, setQuery] = React.useState('');
  const typed = query.trim();
  const words = typed.toLowerCase().split(/\s+/u);
  const found = known.filter(({ id, name }) => words.every((word) => `${id} ${name}`.toLowerCase().includes(word)));
  const isOther = typed && !known.some(({ id }) => id === typed);
  return (
    <Pop label={t('Model')} className="hang-picker" placement="bottom-end" onOpen={() => setQuery('')} button={(props) => <Button kind="plain" {...props}><span className="choose">{known.find(({ id }) => id === value)?.name ?? (value || t('Choose'))}</span><Icon name="down" small /></Button>}>
      {(close) => (
        <Picker
          placeholder={t('Search, or type a name')}
          query={query}
          onQuery={setQuery}
          choices={[
            ...found.map(({ id, name }) => ({ id, label: name, hint: name === id ? undefined : id, checked: id === value })),
            ...(isOther ? [{ id: typed, label: t('Use “{name}”', { name: typed }) }] : []),
          ]}
          onPick={(model) => { onPick(model); close(); }}
        />
      )}
    </Pop>
  );
}

/** Which one is asked by now, and whether it answers. */
function InUse({ from, model }: { from: 'app' | 'server'; model: string }) {
  const [state, setState] = React.useState<'busy' | 'good' | ModelTrouble | null>(null);
  const test = () => { setState('busy'); api.testModel().then(({ trouble }) => setState(trouble ?? 'good'), () => setState({ kind: 'unreachable' })); };
  const trouble = state && typeof state === 'object' ? state : null;
  return (
    <>
      <Row icon="bolt" name={from === 'server' ? t('Set on the server') : t('Connection')}>
        {from === 'server' && <span className="set-aside">{model}</span>}
        {state === 'good' && <span className="set-aside" role="status">{t('It works')}</span>}
        <Button kind="plain" disabled={state === 'busy'} onClick={test}>{state === 'busy' ? t('Testing') : t('Test')}</Button>
      </Row>
      {trouble && <p className="set-said set-wrong" role="alert">{modelTrouble(trouble)}</p>}
    </>
  );
}
