// Whoever has the link to something that does not open by itself, and asks to be
// let in. The owner answers where it is shared, or here, over what waits for them.

import * as React from 'react';

import { MAIN } from '#core/shared/model.ts';
import type { Permission } from '#core/shared/may.ts';
import type { Knock } from '#core/shared/protocol.ts';
import { t, titled } from '#core/shared/words.ts';
import { answers, ask, askAgain, heard } from './answers.ts';
import { api, type Member } from './api.ts';
import { Portrait } from './face/FacePicker.tsx';
import { titleOf, usePosts, useWorld } from './library.tsx';
import { go, Link, to } from './route.ts';
import { spaceName } from './spaces.tsx';
import { ago, Button, moment, say } from './ui/ui.tsx';

const NONE: Knock[] = [];
/** After that it is no news, only something that waits. */
const NEWS_MS = 60_000;

/** All of them stand in one place, as an agent's wishes do. */
export function useKnocks(space: string = MAIN): Knock[] {
  const { sync, library, guest } = useWorld();
  const knocks = React.useSyncExternalStore(sync.subscribe, () => sync.knocks);
  return library.owner && !guest && space === MAIN ? knocks : NONE;
}

/** Null turns them away. */
export const answerKnock = (id: string, may: Permission | null): Promise<void> => (may ? api.approve(id, may).then(({ person }) => isIn(person)) : api.decline(id))
  .then(() => askAgain(ask.people), () => { say(t('Failed, try again'), { bad: true }); });

/** At once, without asking who is here again. Whoever is known already keeps their place among them. */
async function isIn(person: Member): Promise<void> {
  const all = answers.getQueryData(ask.people.queryKey);
  if (all) await heard(ask.people, all.some(({ id }) => id === person.id) ? all.map((one) => (one.id === person.id ? person : one)) : [...all, person]);
}

function Row({ knock }: { knock: Knock }) {
  const { sync } = useWorld();
  usePosts();
  const [busy, setBusy] = React.useState(false);
  const post = sync.posts.find(({ id }) => id === knock.place);
  const space = sync.spaces.find(({ id }) => id === knock.place);
  const said = t('{name} asks to edit {title}', { name: knock.name, title: titled(post ? titleOf(post) : space ? spaceName(space) : '') });
  const answer = (may: Permission | null) => { setBusy(true); void answerKnock(knock.id, may).finally(() => setBusy(false)); };
  return (
    <li className="want">
      <span className="want-mark"><Portrait look={knock.avatar} size={34} /></span>
      <div className="want-text">
        <b>{post ? <Link to={to.post(post.id)}>{said}</Link> : said}</b>
        <small data-tip={moment(knock.at)}>{ago(knock.at)}</small>
      </div>
      <Button disabled={busy} onClick={() => answer(null)}>{t('Refuse')}</Button>
      <Button kind="plain" disabled={busy} onClick={() => answer('write')}>{t('Approve')}</Button>
    </li>
  );
}

export function Knocks({ knocks }: { knocks: Knock[] }) {
  if (!knocks.length) return null;
  return (
    <section>
      <h2>{t('Requests to join')}</h2>
      <ul className="wants knocks">{knocks.map((knock) => <Row key={knock.id} knock={knock} />)}</ul>
    </section>
  );
}

/** Says it once when somebody new asks, wherever the owner is: they stand at the door meanwhile. */
export function KnockCalls() {
  const knocks = useKnocks();
  const said = React.useRef(new Set<string>());
  React.useEffect(() => {
    for (const { id, name, at } of knocks) {
      if (said.current.has(id)) continue;
      said.current.add(id);
      // Whoever looks at them already needs no telling.
      if (Date.now() - Date.parse(at) < NEWS_MS && !document.querySelector('.lend-knock, .knocks')) say(t('{name} asks to join', { name }), { action: { label: t('View'), run: () => go(to.shelf('waiting')) } });
    }
  }, [knocks]);
  return null;
}
