import type { Space } from '../shared/model.ts';
import { t } from '../shared/words.ts';
import { Icon } from './icons.tsx';
import { Button, Menu, Pop } from './ui/ui.tsx';

export type Room = Pick<Space, 'id' | 'name' | 'icon' | 'kind'>;
export const roomName = ({ name, kind }: Pick<Space, 'name' | 'kind'>) => name || (kind === 'site' ? t('Posts') : t('Notes'));

/** Which spaces an agent is let into: some of them, or null for all there are and will be. */
export function Reach({ rooms, value, onChange }: { rooms: Room[]; value: string[] | null; onChange: (value: string[] | null) => void }) {
  const open = value?.flatMap((id) => rooms.find((room) => room.id === id) ?? []);
  const flip = (id: string) => {
    const next = value?.includes(id) ? value.filter((other) => other !== id) : [...value ?? [], id];
    onChange(next.length ? next : null);
  };
  return (
    <Pop
      label={t('Spaces')}
      placement="bottom-end"
      button={(props) => <Button {...props}><span className="reach">{!open ? t('All spaces') : open.length === 1 ? roomName(open[0]!) : t('{n} space|{n} spaces', { n: open.length })}</span><Icon name="down" size={12} /></Button>}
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
