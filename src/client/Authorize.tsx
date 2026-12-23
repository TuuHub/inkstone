import * as React from 'react';

import { t } from '#core/shared/words.ts';
import { api, type Asking, type Permission, type Problem } from './api.ts';
import { AgentMark, Logo } from './Marks.tsx';
import { Levels } from './parts.tsx';
import { Reach } from './Reach.tsx';
import { callTab, markTab } from './tab.ts';
import { Button } from './ui/ui.tsx';
import { Rich } from './ui/Rich.tsx';

const PROBLEMS: Record<Problem['problem'], string> = {
  app: t('Unknown app'),
  address: t('The app wants to return to an address it did not register'),
  request: t('Incomplete request from the app'),
  name: t('Choose another name'),
};

/** An app sent the owner here to be let in as an agent. */
export function Authorize({ me }: { me: { name: string; logo: string; logoInk: boolean } }) {
  const [asked] = React.useState(() => Object.fromEntries(new URLSearchParams(window.location.search)));
  const [app, setApp] = React.useState<Asking | null>(null);
  const [problem, setProblem] = React.useState<string | null>(null);
  const [name, setName] = React.useState('');
  const [level, setLevel] = React.useState<Permission>('publish');
  const [spaces, setSpaces] = React.useState<string[] | null>(null);
  const [state, setState] = React.useState<'asking' | 'busy' | 'done'>('asking');

  React.useEffect(() => { callTab(app?.name, me.name); markTab(me); }, [app, me]);
  React.useEffect(() => {
    api.askedIn(asked).then((answer) => {
      if ('problem' in answer) return setProblem(PROBLEMS[answer.problem]);
      setApp(answer);
      setName(answer.name);
      if (answer.may) setLevel(answer.may);
      setSpaces(answer.spaces);
    }, () => setProblem(t('That did not work, reload and try again')));
  }, [asked]);

  const say = async (may: Permission | null) => {
    setState('busy');
    try {
      const answer = await api.letIn(asked, name, may, spaces);
      if ('problem' in answer) {
        setState('asking');
        return setProblem(PROBLEMS[answer.problem]);
      }
      window.location.assign(answer.to);
      // An app takes the address and leaves this page where it is.
      window.setTimeout(() => setState('done'), 1200);
    } catch {
      setState('asking');
      setProblem(t('That did not work, try again'));
    }
  };

  if (!app) return <main className="login"><Logo of={me} size={44} />{problem && <><h1>{problem}</h1><Button kind="plain" onClick={() => window.location.assign('/')}>{t('Back to {name}', { name: me.name })}</Button></>}</main>;
  if (state === 'done') return <main className="login"><Logo of={me} size={44} /><h1>{t('You can close this page')}</h1></main>;
  return (
    <main className="login">
      <div className="login-both"><AgentMark name={name} /><span className="login-way" aria-hidden="true" /><Logo of={me} size={44} /></div>
      <h1>{t('Let {app} connect to {name}?', { app: app.name, name: me.name })}</h1>
      <p><Rich of="Then back to {where}" with={{ where: <strong>{app.local ? t('the app on this computer') : app.host}</strong> }} /></p>
      <form className="login-form" onSubmit={(event) => { event.preventDefault(); void say(level); }}>
        <Levels value={level} onChange={setLevel} />
        <label>{t('Name')}<input className="field" value={name} maxLength={40} onChange={(event) => { setName(event.target.value); setProblem(null); }} /></label>
        {app.rooms.length > 1 && <div className="login-reach"><span>{t('Spaces')}</span><Reach rooms={app.rooms} value={spaces} onChange={setSpaces} /></div>}
        {problem && <p role="alert">{problem}</p>}
        <div>
          <Button disabled={state === 'busy'} onClick={() => void say(null)}>{t('Cancel')}</Button>
          <Button kind="main" type="submit" disabled={state === 'busy' || !name.trim()}>{t('Allow')}</Button>
        </div>
      </form>
    </main>
  );
}
