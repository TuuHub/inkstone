import { isLent, type Space } from '#core/shared/model.ts';
import { t } from '#core/shared/words.ts';
import { Icon } from '#ui/icons.tsx';
import { Button, Menu, Pop } from './ui/ui.tsx';

export type Room = Pick<Space, 'id' | 'name' | 'icon' | 'kind'>;
export const roomName = ({ id, name, kind }: Pick<Space, 'name' | 'kind'> & { id?: string }) => (id && isLent(id) ? t('Shared with you') : name) || (kind === 'site' ? t('Posts') : t('Notes'));

/** Which spaces an agent is let into: some of them, or null for all there are and will be. */
export function Reach({ rooms, value, none = false, kind, onChange }: { rooms: Room[]; value: string[] | null; /** It can be none of them too. */ none?: boolean; kind?: 'plain'; onChange: (value: string[] | null) => void }) {
  const open = value?.flatMap((id) => rooms.find((room) => room.id === id) ?? []);
  const flip = (id: string) => {
    const next = value?.includes(id) ? value.filter((other) => other !== id) : [...value ?? [], id];
    // Taking the last one away is not a word for all of them.
    if (next.length || none) onChange(next);
  };
  return (
    <Pop
      label={t('Spaces')}
      placement="bottom-end"
      button={(props) => <Button kind={kind} {...props}><span className="reach">{!open ? t('All spaces') : !open.length ? t('No spaces') : open.length === 1 ? roomName(open[0]!) : t('{n} space|{n} spaces', { n: open.length })}</span><Icon name="down" size={12} /></Button>}
    >
      {() => (
        <Menu
          many
          onDone={() => {}}
          items={[
            { id: 'all', label: t('All spaces'), checked: !value, run: () => onChange(null) },
            ...rooms.map((room, index) => ({ id: room.id, label: roomName(room), icon: room.icon ? <i className="row-emoji">{room.icon}</i> : undefined, apart: index === 0, checked: value?.includes(room.id) ?? false, run: () => flip(room.id) })),
          ]}
        />
      )}
    </Pop>
  );
}
