// How things are to be written in a space: a page like any other, which the
// space names and every agent is given before it writes there. Several spaces
// can have the same.

import * as React from 'react';

import { isByHand, isLent, type Post, type Space } from '#core/shared/model.ts';
import { t } from '#core/shared/words.ts';
import { newBlank } from './actions.ts';
import { Icon } from '#ui/icons.tsx';
import { allows, titleOf, usePosts, useWorld, type World } from './library.tsx';
import { Group } from './parts.tsx';
import { Ask } from './Docs.tsx';
import { go, to } from './route.ts';
import { SpaceIcon, spaceName, spacesOf, useSpaces } from './spaces.tsx';
import { Button, Menu, Picker, Pop, say } from './ui/ui.tsx';
import { undoing } from './undo.ts';

export const pageOf = (posts: readonly Post[], { conventions }: Space): Post | undefined => (conventions ? posts.find(({ id }) => id === conventions) : undefined);
const set = ({ sync }: World, space: Space, conventions: string) => sync.update('space', space.id, { conventions });

/** One that was just begun, whose title is there already. */
let begun: string | null = null;
export const takeBegun = (post: string): boolean => {
  const mine = begun === post;
  if (mine) begun = null;
  return mine;
};

/** Something new that has its title, so that writing begins in the text. */
export const newTitled = (world: World, space: string, title: string): void => { begun = newBlank(world, { space, title }); };

/** Where notes are kept in an order: it is no entry of a diary, and nothing for readers. */
function begin(world: World, space: Space): void {
  const keeps = (room: Space) => room.kind === 'notes' && isByHand(room) && allows(world, 'write', room.id);
  const room = keeps(space) ? space : spacesOf(world).find(keeps) ?? space;
  const post = newBlank(world, { space: room.id, title: t('Conventions for {name}', { name: spaceName(space) }) });
  if (!post) return;
  begun = post;
  set(world, space, post);
}

/** Opens the page, or begins it. */
export function openConventions(world: World, space: Space): void {
  const page = pageOf(world.sync.posts, space);
  if (page) go(to.post(page.id)); else begin(world, space);
}

const NEW = 'new';
/** A new page, or one that is there. */
function Choose({ space, onDone }: { space: Space; onDone: () => void }) {
  const world = useWorld();
  const posts = usePosts();
  const spaces = useSpaces();
  const [query, setQuery] = React.useState('');
  const words = query.trim().toLowerCase();
  const used = new Set(spaces.map(({ conventions }) => conventions));
  const found = posts.filter((post) => post.title && !post.archivedAt && titleOf(post).toLowerCase().includes(words))
    .sort((a, b) => Number(used.has(b.id)) - Number(used.has(a.id)) || b.updatedAt.localeCompare(a.updatedAt)).slice(0, 30);
  return (
    <Picker
      placeholder={t('Search pages')}
      query={query}
      onQuery={setQuery}
      choices={[
        ...(words && found.length ? [] : [{ id: NEW, label: t('New page'), icon: <Icon name="plus" /> }]),
        ...found.map((post) => {
          const room = spaces.find(({ id }) => id === post.space);
          return { id: post.id, label: titleOf(post), icon: room && <SpaceIcon space={room} />, hint: room && spaceName(room) };
        }),
      ]}
      onPick={(id) => { onDone(); if (id === NEW) begin(world, space); else set(world, space, id); }}
    />
  );
}

/** For which space, then with which page. */
function Add({ spaces, onDone }: { spaces: Space[]; onDone: () => void }) {
  const [space, setSpace] = React.useState(spaces.length === 1 ? spaces[0] : undefined);
  if (space) return <Choose space={space} onDone={onDone} />;
  return <Menu onDone={() => {}} items={spaces.map((each) => ({ id: each.id, label: spaceName(each), icon: <SpaceIcon space={each} />, run: () => setSpace(each) }))} />;
}

/** The spaces that name a page, and which. */
export function Conventions() {
  const world = useWorld();
  const posts = usePosts();
  const spaces = useSpaces().filter(({ id }) => !isLent(id));
  const without = spaces.filter((space) => !pageOf(posts, space));
  const remove = (space: Space, page: string) => {
    set(world, space, '');
    say(t('Removed'), { action: undoing(world.sync, () => set(world, space, page)) });
  };
  return (
    <Group
      name={t('Writing conventions')}
      tail={(
        <div className="set-tail">
          {without.length > 0 && (
            <Pop label={t('Writing conventions')} className="hang-picker" placement="bottom-end" button={(props) => <Button icon="plus" {...props}>{t('Add')}</Button>}>
              {(close) => <Add spaces={without} onDone={close} />}
            </Pop>
          )}
          <Ask of="agents" at={t('Writing conventions')} />
        </div>
      )}
    >
      {spaces.map((space) => {
        const page = pageOf(posts, space);
        return page && (
          <div key={space.id} className="set-row" data-name={spaceName(space)}>
            <SpaceIcon space={space} /><span>{spaceName(space)}</span>
            <div>
              <Button kind="plain" onClick={() => go(to.post(page.id))}><span className="choose">{titleOf(page)}</span></Button>
              <Button icon="close" label={t('Remove')} onClick={() => remove(space, page.id)} />
            </div>
          </div>
        );
      })}
    </Group>
  );
}

/** On the page itself: who reads it, and before they write where. Empty for a page like any other. */
export const useSpeaksFor = (post: Post): Space[] => useSpaces().filter(({ conventions }) => conventions === post.id);
