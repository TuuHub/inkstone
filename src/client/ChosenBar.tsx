// While several posts are chosen: how many, and what can be done with all of them.

import * as React from 'react';

import { t } from '#core/shared/words.ts';
import type { IconName } from '#ui/icons.tsx';
import { postMenu, severalMenu } from './actions.ts';
import { chooseNone, useChosenIds } from './chosen.ts';
import { usePosts, useWorld } from './library.tsx';
import { useRoute } from './route.ts';
import { chosenPosts, severalLabel } from './rows.ts';
import { KEYS, useChosenKeys } from './shortcuts.ts';
import { Button, Menu, Pop, say } from './ui/ui.tsx';

export function ChosenBar() {
  const place = JSON.stringify(useRoute());
  // They were chosen on the page that was open.
  React.useEffect(() => () => { chooseNone(); }, [place]);
  const ids = useChosenIds();
  return ids.length ? <Bar ids={ids} /> : null;
}

function Bar({ ids }: { ids: string[] }) {
  const world = useWorld();
  // Somebody else may change or delete one meanwhile.
  usePosts();
  const posts = chosenPosts(world, ids);
  React.useEffect(() => { if (!posts.length) chooseNone(); }, [posts.length]);
  const items = severalMenu(world, posts);
  useChosenKeys(() => (posts.length === 1 ? postMenu(world, posts[0]!) : items));
  if (!posts.length) return null;
  return (
    <div className="chosen-bar" role="region" aria-label={t('Selection')}>
      <p role="status">{severalLabel(posts.length)}</p>
      {items.map(({ id, label, icon, keys, more, run, disabled, hint }) => {
        const what = { icon: icon as IconName, label: disabled && hint ? `${label}\n${hint}` : label, shortcut: disabled ? undefined : keys };
        // Pressed all the same, it says why not.
        if (disabled) return <Button key={id} {...what} aria-label={label} aria-disabled onClick={() => { if (hint) say(hint, { bad: true }); }} />;
        if (!more) return <Button key={id} {...what} onClick={run} />;
        return (
          <Pop key={id} label={label} placement="top" button={(props) => <Button {...what} {...props} />}>
            {(close) => <Menu items={more} onDone={close} />}
          </Pop>
        );
      })}
      <Button icon="close" label={t('Deselect all')} shortcut={KEYS.back} onClick={() => chooseNone()} />
    </div>
  );
}
