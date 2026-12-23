// What a text says of itself on paper, under its title: a course, a student
// number, a day. Each is answered where it stands.

import * as React from 'react';

import type { Fact, Post } from '#core/shared/model.ts';
import { t } from '#core/shared/words.ts';
import { Icon } from '#ui/icons.tsx';
import { openMenu } from '#ui/Over.tsx';
import { useWorld } from './library.tsx';
import { Area } from './parts.tsx';
import { Menu, Pop, type MenuItem } from './ui/ui.tsx';

export function Facts({ post, fixed, onDown }: { post: Post; /** Only to be read here. */ fixed: boolean; /** On to what comes after them. */ onDown: () => void }) {
  const { sync } = useWorld();
  const { facts } = post;
  const isTemplate = post.keptAs === 'template';
  /** The one whose name is being written. */
  const [naming, setNaming] = React.useState<number | null>(null);
  const list = React.useRef<HTMLUListElement>(null);
  const put = (next: Fact[]) => sync.update('post', post.id, { facts: next });
  const change = (at: number, more: Partial<Fact>) => put(facts.map((fact, index) => (index === at ? { ...fact, ...more } : fact)));
  const add = () => { put([...facts, { name: '', value: '' }]); setNaming(facts.length); };
  const items = (at: number): MenuItem[] => [
    { id: 'name', label: t('Rename'), icon: 'pencil', run: () => setNaming(at) },
    { id: 'add', label: t('Add'), icon: 'plus', disabled: facts.length >= 20, run: add },
    { id: 'remove', label: t('Remove'), icon: 'close', danger: true, apart: true, run: () => put(facts.filter((_, index) => index !== at)) },
  ];
  const next = (at: number) => {
    const fields = list.current?.querySelectorAll<HTMLElement>('.fact-value');
    if (fields?.[at + 1]) fields[at + 1]!.focus(); else onDown();
  };
  if (!facts.length && (!isTemplate || fixed)) return null;
  return (
    <ul ref={list} className="facts" aria-label={t('Details')}>
      {facts.map(({ name, value }, at) => (
        <li key={at} onContextMenu={(event) => { if (!fixed && !(event.target instanceof HTMLTextAreaElement)) openMenu(event, items(at), name); }}>
          {fixed ? <span className="fact-name">{name}</span>
            : naming === at ? <Name name={name} onDown={() => list.current?.querySelectorAll<HTMLElement>('.fact-value')[at]?.focus()} onSave={(said) => {
              setNaming(null);
              // Added, and then thought better of.
              if (!said && !value) put(facts.filter((_, index) => index !== at)); else change(at, { name: said || name });
            }} />
            : <Pop label={name || t('Details')} button={(props) => <button type="button" className="fact-name" {...props}>{name || t('Name@site')}</button>}>{(close) => <Menu items={items(at)} onDone={close} />}</Pop>}
          <Area className="fact-value" label={name} value={value} fixed={fixed} lang={post.lang} onChange={(said) => change(at, { value: said.slice(0, 500) })} onDown={() => next(at)} />
        </li>
      ))}
      {isTemplate && !fixed && <li><button type="button" className="fact-name" onClick={add}><Icon name="plus" size={14} />{t('Details')}</button></li>}
    </ul>
  );
}

/** Kept once it is written: posts that follow a template get it from there. */
function Name({ name, onSave, onDown }: { name: string; onSave: (name: string) => void; /** On to what it says. */ onDown: () => void }) {
  const [draft, setDraft] = React.useState(name);
  const field = React.useRef<HTMLTextAreaElement>(null);
  React.useEffect(() => { field.current?.focus(); field.current?.select(); }, []);
  return <Area ref={field} className="fact-name" label={t('Name@site')} placeholder={t('Name@site')} value={draft} onChange={(said) => setDraft(said.slice(0, 80))} onDown={onDown} onBlur={() => onSave(draft.trim())} />;
}
