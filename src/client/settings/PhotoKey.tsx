// The key that pictures are searched with on Unsplash.

import { useQuery } from '@tanstack/react-query';

import { t } from '#core/shared/words.ts';
import { answers, ask, heard } from '../answers.ts';
import { api } from '../api.ts';
import { Ask } from '../Docs.tsx';
import { Icon } from '#ui/icons.tsx';
import { Comes, Group, SetRow as Row } from '../parts.tsx';
import { say } from '../ui/ui.tsx';
import { KeyRow } from './parts.tsx';

export const UNSPLASH_KEYS = 'https://unsplash.com/oauth/applications';

export function PhotoKey() {
  const asked = useQuery(ask.photoKey);
  const { data } = asked;
  if (!data) return <Comes of={asked} />;
  const source = data.from === 'default' ? t('Shared key') : data.from === 'server' ? t('Set on the server') : null;
  const save = async (key: string) => {
    const now = await api.setPhotoKey(key);
    await heard(ask.photoKey, now);
    // What was not found without it may be now.
    answers.removeQueries({ queryKey: ['photos'] });
    if (key) say(t('Saved'));
  };
  return (
    <Group name="Unsplash" about={<Ask of="server" at="Pictures from Unsplash" />}>
      {data.enters ? (
        <KeyRow
          name="Access Key"
          there={data.from === 'app' ? t('Set@key') : source}
          fixed={Boolean(source)}
          folds
          placeholder={t('Paste here')}
          saidOf={{ refused: t('Unsplash rejected the Access Key') }}
          onSave={save}
        >
          <a className="button button-plain" href={UNSPLASH_KEYS} target="_blank" rel="noreferrer">{t('Get a key')}<Icon name="out" /></a>
        </KeyRow>
      ) : <Row icon="key" name="Access Key"><span className="set-aside">{source ?? t('Set {key} on the server', { key: 'UNSPLASH_ACCESS_KEY' })}</span></Row>}
    </Group>
  );
}
