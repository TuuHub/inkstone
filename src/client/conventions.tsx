// How things are to be written in a space: a page like any other, which the
// space names and every agent is given before it writes there. Several spaces
// can have the same.

import * as React from 'react';

import { isByHand, isLent, type Post, type Space } from '../shared/model.ts';
import { t } from '../shared/words.ts';
import { newPost } from './actions.ts';
import { Icon } from './icons.tsx';
import { allows, titleOf, usePosts, useWorld, type World } from './library.tsx';
import { Group } from './parts.tsx';
import { Ask } from './Docs.tsx';
import { go, to } from './route.ts';
import { SpaceIcon, spaceName, spacesOf, useSpaces } from './spaces.tsx';
import { Button, Picker, Pop, say } from './ui/ui.tsx';

const pageOf = (posts: readonly Post[], { conventions }: Space): Post | undefined => (conventions ? posts.find(({ id }) => id === conventions) : undefined);
const set = ({ sync }: World, space: Space, conventions: string) => sync.update('space', space.id, { conventions });

/** One that was just begun, whose title is there already. */
let begun: string | null = null;
export const takeBegun = (post: string): boolean => {
  const mine = begun === post;
  if (mine) begun = null;
  return mine;
};

/** Where notes are kept in an order: it is no entry of a diary, and nothing for readers. */
function begin(world: World, space: Space): void {
  const keeps = (room: Space) => room.kind === 'notes' && isByHand(room) && allows(world, 'write', room.id);
  const room = keeps(space) ? space : spacesOf(world).find(keeps) ?? space;
  const post = newPost(world, { space: room.id, title: t('Conventions for {name}', { name: spaceName(space) }) });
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

/** For each space the page it names. */
export function Conventions() {
  const world = useWorld();
  const posts = usePosts();
  const spaces = useSpaces().filter(({ id }) => !isLent(id));
  const remove = (space: Space, page: string) => {
    set(world, space, '');
    say(t('Removed'), { action: { label: t('Undo'), run: () => set(world, space, page) } });
  };
  return (
    <Group name={t('Writing conventions')} tail={<Ask of="agents" at={t('Writing conventions')} />}>
      {spaces.map((space) => {
        const page = pageOf(posts, space);
        return (
          <div key={space.id} className="set-row" data-name={spaceName(space)}>
            <SpaceIcon space={space} /><span>{spaceName(space)}</span>
            <div>
              {page ? (
                <>
                  <Button kind="plain" onClick={() => go(to.post(page.id))}><span className="choose">{titleOf(page)}</span></Button>
                  <Button icon="close" label={t('Remove')} onClick={() => remove(space, page.id)} />
                </>
              ) : (
                <Pop label={t('Writing conventions')} className="hang-picker" placement="bottom-end" button={(props) => <Button kind="plain" {...props}>{t('Add')}</Button>}>
                  {(close) => <Choose space={space} onDone={close} />}
                </Pop>
              )}
            </div>
          </div>
        );
      })}
    </Group>
  );
}

/** On the page itself: who reads it, and before they write where. Empty for a page like any other. */
export const useSpeaksFor = (post: Post): Space[] => useSpaces().filter(({ conventions }) => conventions === post.id);
