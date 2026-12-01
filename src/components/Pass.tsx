import { Icon } from './Icon';
import { Bar, Btn, Panel, ResIcon } from './ui';
import { useGame } from '../state/GameProvider';
import { costEntries, duration, num } from '../lib/format';

/** Бесплатный сезонный пропуск: дорожка из 100 наград, опыт даёт игра. */
export function PassPanel() {
  const { view, config, act, busy, now } = useGame();
  const p = view.pass;
  const inLevel = p.xp - p.xpFloor;
  const span = p.xpNext - p.xpFloor;
  const maxed = p.level >= config.pass.levels;
  return (
    <Panel title={`Сезонный пропуск · ${p.seasonTitle}`} icon="star" className="pass" right={<span className="muted small"><Icon name="clock" size={13} /> {duration(Math.max(0, (p.endsAt - now()) / 1000))}</span>}>
      <div className="pass-head">
        <div className="pass-lvl">{p.level}</div>
        <div className="pass-bar"><Bar value={maxed ? 1 : inLevel} max={maxed ? 1 : span} tone="amber" label="Опыт пропуска" /><small className="muted">{maxed ? 'Все уровни пройдены' : `${inLevel}/${span} опыта до уровня ${p.level + 1}`}</small></div>
      </div>
      <p className="muted small">Опыт пропуска: победа +10, поражение +5, дуэль +15, задание +20, недельная цель +100. Пропуск бесплатный, награды можно забрать до конца сезона.</p>
      <ul className="pass-list">
        {config.pass.rewards.map((r) => {
          const custom = p.rewards[r.level];
          const prize = custom?.reward ?? r.reward;
          const tank = custom?.tank ?? r.tank;
          const cosmetic = custom?.cosmetic ?? r.cosmetic;
          const cosmeticName = [...config.camos, ...config.emblems].find((item) => item.id === cosmetic?.split(':').slice(-1)[0])?.name;
          const got = p.claimed.includes(r.level); const open = r.level <= p.level;
          return (
            <li key={r.level} className={`pass-row ${got ? 'got' : open ? 'open' : ''}`}>
              <span className="pr-lvl">{r.level}</span>
              <ul className="reward-list small">
                {costEntries(prize).map(([k, v]) => <li key={k}><ResIcon k={k} size={13} />{num(v)}</li>)}
                {Boolean(prize.xp) && <li><Icon name="star" size={13} />{prize.xp} опыта</li>}
                {tank && <li className="cosm"><Icon name="hangar" size={13} />{config.tanks.find((t) => t.id === tank)?.name}</li>}
                {(['avatar', 'frame', 'title'] as const).map((kind) => {
                  const value = custom?.[kind] ?? r[kind];
                  const asset = config.profileStyle[kind].find((item) => item.id === value);
                  return asset ? <li className="cosm" key={kind}><Icon name={asset.icon || 'star'} size={13} />{asset.name}</li> : null;
                })}
                {cosmetic && <li className="cosm"><Icon name="star" size={13} />{cosmeticName ?? 'Косметика'}</li>}
              </ul>
              <Btn variant={open && !got ? 'amber' : 'ghost'} disabled={busy || !open || got} icon={got ? 'check' : open ? 'trophy' : 'lock'} onClick={() => act('pass/claim', { level: r.level }, `Награда уровня ${r.level} получена`)}>{got ? '' : open ? 'Забрать' : ''}</Btn>
            </li>
          );
        })}
      </ul>
      {p.history.length > 0 && <details><summary>Предыдущие сезоны</summary><ul className="events">
        {p.history.map((s) => <li key={s.season}><b>{s.title}</b><span> · Уровень {s.level} · Наград {s.claimed}</span></li>)}
      </ul></details>}
    </Panel>
  );
}
