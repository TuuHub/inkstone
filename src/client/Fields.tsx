// Fields: what a block asks for, and what a site asks of each of its posts. How
// one is defined, and how a post answers it.

import * as React from 'react';

import { BLOCK_CHECKS, FIELD_KEY, FIELD_TYPES, type BlockField, type FieldType } from '../shared/blocks/define.ts';
import { answerTo, ownKey, whyNotAnswer } from '../shared/fields.ts';
import { slugify, type Post, type Space } from '../shared/model.ts';
import { listed, t } from '../shared/words.ts';
import { Icon } from './icons.tsx';
import { readAddress } from './editor/Toolbar.tsx';
import { Picture } from './editor/Fill.tsx';
import { usePosts, useWorld } from './library.tsx';
import { Area, Group, Line, Row, SetRow } from './parts.tsx';
import { Button, Menu, Pop, Switch } from './ui/ui.tsx';

// --- What there is to answer -------------------------------------------------------------

const TYPES: Record<FieldType, string> = {
  text: t('Words@type'), long: t('Long text'), number: t('Number@type'), choice: t('Choice'), switch: t('Switch'), picture: t('Picture'), link: t('Link'), list: t('List@type'),
};

/** What happened to one of them, beyond how it is put. */
export interface Step { was: BlockField; now: BlockField | null }

export function Field({ fields, field, given = [], keyName, showKey, onChange, onNamed, fixed = false }: {
  fields: BlockField[];
  field: BlockField;
  /** Keys that mean something else already. */
  given?: string[];
  keyName: string;
  showKey?: boolean;
  onChange: (fields: BlockField[], step?: Step) => void;
  /** Whoever named it went on. */
  onNamed?: () => void;
  fixed?: boolean;
}) {
  const at = fields.indexOf(field);
  const [open, setOpen] = React.useState(false);
  const { key, label, type } = field;
  const swap = (now: BlockField, isStep = false) => onChange(fields.map((other) => (other === field ? now : other)), isStep ? { was: field, now } : undefined);
  const set = (news: Partial<BlockField>, isStep = false) => {
    const next = Object.fromEntries(Object.entries({ ...field, ...news }).filter(([, value]) => value !== undefined && value !== '' && value !== false)) as unknown as BlockField;
    swap({ ...next, label: next.label ?? '' }, isStep);
  };
  const move = (to: number) => { const next = fields.filter((other) => other !== field); next.splice(to, 0, field); onChange(next); };
  const digits = (value: string) => (value.trim() === '' ? { good: '' } : Number.isFinite(Number(value)) ? { good: value.trim() } : { bad: t('Not a number') });
  const says = listed([
    ...(field.required ? [t('Required')] : []),
    ...(type === 'number' && (field.min !== undefined || field.max !== undefined) ? [field.max === undefined ? `≥ ${field.min}` : field.min === undefined ? `≤ ${field.max}` : `${field.min}–${field.max}`] : []),
    ...(type === 'choice' ? [t('{n} choice|{n} choices', { n: field.options?.length ?? 0 })] : []),
  ]);
  return (
    <div className="set-row block-field">
      <Area label={t('Name')} placeholder={key} value={label} onChange={(next) => set({ label: next.slice(0, 80) })} onBlur={onNamed} />
      <div>
        {showKey && key !== label.toLowerCase() && <span className="set-aside">{key}</span>}
        {says && <span className="set-aside">{says}</span>}
        <Pop label={t('Type')} placement="bottom-end" button={(props) => <Button {...props} disabled={fixed}>{TYPES[type]}<Icon name="down" size={12} /></Button>}>
          {(close) => <Menu onDone={close} items={FIELD_TYPES.map((id) => ({ id, label: TYPES[id], checked: id === type, run: () => {
            swap({ key, label, type: id, ...(field.required ? { required: true } : {}), ...(id === 'choice' ? { options: field.options ?? [t('One'), t('Two')] } : {}) }, true);
            if (id === 'choice') setOpen(true);
          } }))} />}
        </Pop>
        <Pop label={label || key} className="block-more" placement="bottom-end" open={open} onOpen={setOpen} button={(props) => <Button icon="more" label={t('More')} {...props} />}>
          {(close) => (
            <>
              {!fixed && <label><span>{keyName}</span><Line
                label={keyName}
                value={key}
                check={(next) => (next === key ? { good: key } : !FIELD_KEY.test(next) ? { bad: t('Small latin letters, digits and -') } : fields.some((other) => other.key === next) || given.includes(next) ? { bad: t('The name is taken') } : { good: next })}
                onSave={(next) => swap({ ...field, key: next }, true)}
              /></label>}
              {type === 'choice' && <label data-tall=""><span>{t('Choices')}</span><Area className="field" lines label={t('Choices')} value={(field.options ?? []).join('\n')} onChange={(next) => set({ options: next.split('\n').slice(0, 50) })} onBlur={() => set({ options: [...new Set((field.options ?? []).map((one) => one.trim()).filter(Boolean))] }, true)} /></label>}
              {type === 'number' && (['min', 'max'] as const).map((end) => <label key={end}><span>{end === 'min' ? t('Least') : t('Most')}</span><Line label={end === 'min' ? t('Least') : t('Most')} value={String(field[end] ?? '')} check={digits} onSave={(next) => set({ [end]: next === '' ? undefined : Number(next) })} /></label>)}
              {type !== 'switch' && type !== 'picture' && <label><span>{t('When empty')}</span><Line label={t('When empty')} value={field.start ?? ''} onSave={(start) => set({ start })} /></label>}
              {type === 'switch' ? <div><span>{t('On at first')}</span><Switch label={t('On at first')} on={field.start === 'on'} onChange={(on) => set({ start: on ? 'on' : '' })} /></div>
                : <div><span>{t('Required')}</span><Switch label={t('Required')} on={field.required ?? false} onChange={(required) => set({ required })} /></div>}
              {!fixed && <Menu
                onDone={close}
                items={[
                  { id: 'up', label: t('Move up'), icon: 'up', disabled: at === 0, run: () => move(at - 1) },
                  { id: 'down', label: t('Move down'), icon: 'down', disabled: at === fields.length - 1, run: () => move(at + 1) },
                  { id: 'gone', label: t('Delete'), icon: 'trash', danger: true, run: () => onChange(fields.filter((other) => other !== field), { was: field, now: null }) },
                ]}
              />}
            </>
          )}
        </Pop>
      </div>
    </div>
  );
}

/** What a site asks of each of its posts, beside what every post has. */
export function SiteFields({ space }: { space: Space }) {
  const { sync } = useWorld();
  const posts = usePosts();
  const fields = space.fields ?? [];
  /** Those the site itself asks for. */
  const theirs = space.says?.fields ?? [];
  const set = (next: BlockField[], step?: Step) => {
    if (!BLOCK_CHECKS.fields(next)) return;
    sync.update('space', space.id, { fields: next });
    // Answers given so far go along with a new name.
    if (step?.now && step.now.key !== step.was.key) {
      for (const post of posts) {
        const answer = post.space === space.id ? answerTo(post, step.was.key) : '';
        if (answer) sync.update('post', post.id, { [ownKey(step.was.key)]: '', [ownKey(step.now.key)]: answer });
      }
    }
  };
  const free = (name: string, but?: BlockField) => {
    let next = name;
    for (let n = 2; [...theirs, ...fields].some((other) => other !== but && other.key === next); n += 1) next = `${name.slice(0, 27)}-${n}`;
    return next;
  };
  /** One nobody has named for the site yet goes by what it is called, where that can be. */
  const named = (field: BlockField) => {
    const name = slugify(field.label).slice(0, 31).replace(/-+$/u, '');
    if (/^field(?:-\d+)?$/u.test(field.key) && FIELD_KEY.test(name) && field.label !== t('New field')) set(fields.map((other) => (other === field ? { ...field, key: free(name, field) } : other)), { was: field, now: { ...field, key: free(name, field) } });
  };
  return (
    <Group name={t('Fields')} tail={<Button icon="plus" onClick={() => set([...fields, { key: free('field'), label: t('New field'), type: 'text' }])}>{t('Add field')}</Button>}>
      {!fields.length && !theirs.length && <p className="set-note">{t('None yet')}</p>}
      {theirs.map(({ key, label }) => <SetRow key={key} name={label || key}><span className="set-aside">{t('Set by the site')}</span></SetRow>)}
      {fields.map((field, index) => <Field key={index} fields={fields} field={field} keyName={t('Name for the site')} showKey onChange={set} onNamed={() => named(field)} />)}
    </Group>
  );
}

// --- And the answers of a post -----------------------------------------------------------

export function Answer({ post, field, onChange }: { post: Post; field: BlockField; onChange: (value: string) => void }) {
  const { key, type, start = '', options = [], required } = field;
  const label = field.label || key;
  const value = answerTo(post, key);
  const check = (next: string) => {
    const read = type === 'link' && next ? readAddress(next) : null;
    const good = (read && 'href' in read ? read.href : next).trim();
    const bad = whyNotAnswer(field, good);
    return bad ? { bad } : { good };
  };
  if (type === 'long' || type === 'picture') {
    return (
      <div className="prop prop-tall" data-field={ownKey(key)}>
        <span className="prop-name">{label}</span>
        {type === 'long' ? <Area className="field" lines label={label} placeholder={start} value={value} onChange={(next) => onChange(next.slice(0, 5000))} /> : <Picture label={label} value={value} onChange={onChange} />}
      </div>
    );
  }
  return (
    <Row name={label} field={ownKey(key)}>
      {type === 'switch' ? <Switch label={label} on={(value || start) === 'on'} onChange={(on) => onChange(on === (start === 'on') ? '' : on ? 'on' : 'off')} />
        : type === 'choice' ? (
          <Pop label={label} button={(props) => <button type="button" className="prop-button" aria-label={label} data-blank={value || start ? undefined : ''} {...props}>{value || start || t('Add')}<Icon name="down" size={12} /></button>}>
            {(close) => <Menu onDone={close} items={[...(required || start || !value ? [] : [{ id: 'none', label: t('None@choice'), run: () => onChange('') }]), ...options.map((option) => ({ id: `is-${option}`, label: option, checked: option === (value || start), run: () => onChange(option) }))]} />}
          </Pop>
        )
          : <Line label={label} value={value} placeholder={start || (type === 'list' ? t('Separate with commas') : type === 'link' ? 'https://' : t('Add'))} check={check} onSave={(next) => onChange(next.slice(0, 5000))} />}
    </Row>
  );
}
