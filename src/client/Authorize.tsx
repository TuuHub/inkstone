import * as React from 'react';

import { api, type Asking, type Permission, type Problem } from './api.ts';
import { AgentMark, Logo } from './Marks.tsx';
import { Levels } from './parts.tsx';
import { Button } from './ui/ui.tsx';

const PROBLEMS: Record<Problem['problem'], string> = {
  app: '没有认出这个应用',
  address: '应用要回到的地址和它登记的不一样',
  request: '应用的请求不完整',
  name: '换一个名字',
};

/** An app sent the owner here to be let in as an agent. */
export function Authorize({ me }: { me: { name: string; logo: string; logoInk: boolean } }) {
  const [asked] = React.useState(() => Object.fromEntries(new URLSearchParams(window.location.search)));
  const [app, setApp] = React.useState<Asking | null>(null);
  const [problem, setProblem] = React.useState<string | null>(null);
  const [name, setName] = React.useState('');
  const [level, setLevel] = React.useState<Permission>('write');
  const [state, setState] = React.useState<'asking' | 'busy' | 'done'>('asking');

  React.useEffect(() => {
    api.askedIn(asked).then((answer) => {
      if ('problem' in answer) return setProblem(PROBLEMS[answer.problem]);
      setApp(answer);
      setName(answer.name);
      if (answer.may) setLevel(answer.may);
    }, () => setProblem('没有成功，刷新再试'));
  }, [asked]);

  const say = async (may: Permission | null) => {
    setState('busy');
    try {
      const answer = await api.letIn(asked, name, may);
      if ('problem' in answer) {
        setState('asking');
        return setProblem(PROBLEMS[answer.problem]);
      }
      window.location.assign(answer.to);
      // An app takes the address and leaves this page where it is.
      window.setTimeout(() => setState('done'), 1200);
    } catch {
      setState('asking');
      setProblem('没有成功，再试一次');
    }
  };

  if (!app) return <main className="login"><Logo of={me} size={44} />{problem && <><h1>{problem}</h1><Button kind="plain" onClick={() => window.location.assign('/')}>回到 {me.name}</Button></>}</main>;
  if (state === 'done') return <main className="login"><Logo of={me} size={44} /><h1>可以关掉这个页面了</h1></main>;
  return (
    <main className="login">
      <div className="login-both"><AgentMark name={name} /><span className="login-way" aria-hidden="true" /><Logo of={me} size={44} /></div>
      <h1>让 {app.name} 连接{'\u2009'}{me.name}？</h1>
      <p>之后回到 <strong>{app.local ? '这台电脑上的应用' : app.host}</strong></p>
      <form className="login-form" onSubmit={(event) => { event.preventDefault(); void say(level); }}>
        <Levels value={level} onChange={setLevel} />
        <label>名字<input className="field" value={name} maxLength={40} onChange={(event) => { setName(event.target.value); setProblem(null); }} /></label>
        {problem && <p role="alert">{problem}</p>}
        <div>
          <Button disabled={state === 'busy'} onClick={() => void say(null)}>取消</Button>
          <Button kind="main" type="submit" disabled={state === 'busy' || !name.trim()}>允许</Button>
        </div>
      </form>
    </main>
  );
}
