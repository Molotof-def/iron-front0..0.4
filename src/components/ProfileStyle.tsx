import { useGame } from '../state/GameProvider';
import type { ProfileStyleKind } from '../types';
import { Icon } from './Icon';
import { Panel } from './ui';

const names: Record<ProfileStyleKind, string> = { avatar: 'Аватар', frame: 'Рамка', title: 'Титул' };

export function ProfileStylePanel() {
  const { config, view, act, busy } = useGame();
  return <Panel title="Оформление профиля" icon="profile">
    <p className="muted small">Новые варианты открываются в сезонном пропуске и через игровые награды.</p>
    {(['avatar', 'frame', 'title'] as const).map((kind) => <fieldset className="style-options" key={kind}>
      <legend>{names[kind]}</legend>
      {config.profileStyle[kind].map((item) => {
        const unlocked = view.profileUnlocks[kind].includes(item.id);
        const selected = view.profileStyle[kind] === item.id;
        return <button key={item.id} className={selected ? 'on' : ''} disabled={busy || !unlocked} aria-pressed={selected}
          onClick={() => { if (!selected) void act('profile/style', { kind, id: item.id }, 'Оформление применено'); }}>
          <Icon name={unlocked ? item.icon || 'star' : 'lock'} size={16} />{item.name}
        </button>;
      })}
    </fieldset>)}
  </Panel>;
}
