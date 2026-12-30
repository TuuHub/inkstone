// Who posts are by. Somebody who signs in here is known by the face and the
// name they chose themselves.

import { useQuery } from '@tanstack/react-query';
import * as React from 'react';

import { authorLook } from '#core/shared/face/address.ts';
import type { Author } from '#core/shared/model.ts';
import { t } from '#core/shared/words.ts';
import { ask, askAgain } from '../answers.ts';
import { api } from '../api.ts';
import { FacePicker, Portrait } from '../face/FacePicker.tsx';
import { usePosts, useSettings, useWorld } from '../library.tsx';
import { Area, Group, Line } from '../parts.tsx';
import { sure } from '#ui/Over.tsx';
import { Button, Menu, Pop, type MenuItem } from '../ui/ui.tsx';
import { failed } from './parts.tsx';

export const newAuthor = (as?: { id: string; name: string }): Author =>
  ({ id: crypto.randomUUID().replaceAll('-', '').slice(0, 16), name: as?.name ?? '', url: '', avatar: '', bio: '', ...(as ? { person: as.id } : {}) });

export const linkCheck = (text: string): { good: string } | { bad: string } => {
  const url = text && !/^[a-z]+:/iu.test(text) ? `https://${text}` : text;
  return !url || (/^https?:/iu.test(url) && URL.canParse(url)) ? { good: url } : { bad: t('Invalid address') };
};

function Writer({ author, first, onChange, items }: { author: Author; first: boolean; onChange: (set: Partial<Author>) => void; items: MenuItem[] }) {
  /** A line for it is there once there is something to put in it. */
  const [linking, setLinking] = React.useState(false);
  const { data: me } = useQuery(ask.me);
  const { library } = useWorld();
  const look = authorLook(author, library.faces ?? {});
  // Somebody who signs in here chooses their own.
  const theirs = author.person && library.faces?.[author.person] ? author.person : null;
  const wear = (avatar: string) => {
    if (!theirs) onChange({ avatar });
    else void api.saveAccount({ name: me!.name, email: me!.email, avatar }).then(() => askAgain(ask.me), failed);
  };
  return (
    <li className="writer">
      {theirs && theirs !== me?.id ? <Portrait look={look} size={34} /> : <FacePicker look={look} size={34} onChange={wear} />}
      <div className="writer-text">
        <Line label={t('Name')} placeholder={t('Name')} value={author.name} autoFocus={!author.name} onSave={(name) => onChange({ name: name.slice(0, 80) })} />
        <Area label={t('About')} placeholder={t('About')} value={author.bio} onChange={(bio) => onChange({ bio: bio.slice(0, 500) })} />
        {(author.url || linking) && <Line label={t('Link')} placeholder="https://" value={author.url} autoFocus={linking} check={linkCheck} onSave={(url) => onChange({ url })} onLeave={() => setLinking(false)} />}
      </div>
      {first && <span className="set-aside">{t('Default')}</span>}
      <Pop label={t('More')} placement="bottom-end" button={(props) => <Button icon="more" label={t('More')} {...props} />}>
        {(close) => <Menu onDone={close} items={[...(author.url ? [] : [{ id: 'link', label: t('Add link'), icon: 'link' as const, run: () => setLinking(true) }]), ...items]} />}
      </Pop>
    </li>
  );
}

export function Authors() {
  const { sync, library } = useWorld();
  const { authors } = useSettings();
  const posts = usePosts();
  const save = (next: Author[]) => sync.set({ authors: next });
  const add = (as?: { id: string; name: string }) => save([...authors, newAuthor(as)]);
  // Whoever writes here can be put on posts as they are, with their own name and face.
  const { data: members = [] } = useQuery({ ...ask.people, enabled: library.owner });
  const here = [...(library.person ? [{ id: library.person.id, name: library.people?.[library.person.id] ?? library.person.name }] : []), ...members]
    .filter(({ id, name }) => name && !authors.some(({ person }) => person === id));
  const remove = async (author: Author) => {
    const by = posts.filter((post) => post.authors?.includes(author.id));
    if (!await sure(t('Remove {name}?', { name: author.name || t('Author') }), t('Remove'), by.length ? t('{n} post is by them|{n} posts are by them', { n: by.length }) : undefined)) return;
    // As they are now, and not as they were when it was asked.
    for (const post of sync.posts) if (post.authors?.includes(author.id)) sync.update('post', post.id, { authors: post.authors.filter((id) => id !== author.id) });
    save(sync.settings.authors.filter(({ id }) => id !== author.id));
  };
  const tail = here.length ? (
    <Pop label={t('Add author')} placement="bottom-end" button={(props) => <Button icon="plus" {...props}>{t('Add author')}</Button>}>
      {(close) => (
        <Menu
          onDone={close}
          items={[
            ...here.map((one) => ({ id: one.id, label: one.name, icon: <Portrait look={library.faces?.[one.id]} size={18} />, run: () => add(one) })),
            { id: 'new', label: t('Someone else'), icon: 'plus' as const, apart: true, run: () => add() },
          ]}
        />
      )}
    </Pop>
  ) : <Button icon="plus" onClick={() => add()}>{t('Add author')}</Button>;
  return (
    <Group name={t('Authors')} tail={tail}>
      {!authors.length && <p className="set-note">{t('No authors yet')}</p>}
      {authors.length > 0 && (
        <ul>
          {authors.map((author, index) => (
            <Writer
              key={author.id}
              author={author}
              first={index === 0 && authors.length > 1}
              onChange={(set) => save(authors.map((other) => (other.id === author.id ? { ...other, ...set } : other)))}
              items={[
                ...(index ? [{ id: 'first', label: t('Make default'), icon: 'check' as const, run: () => save([author, ...authors.filter(({ id }) => id !== author.id)]) }] : []),
                { id: 'remove', label: t('Remove'), icon: 'trash', danger: true, apart: true, run: () => void remove(author) },
              ]}
            />
          ))}
        </ul>
      )}
    </Group>
  );
}
