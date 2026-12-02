import { useState } from 'react';
import { Icon } from './Icon';
import { CAMO_STYLE, EMBLEM_PATH } from './TankArt';
import { TankStage } from './TankStage';
import { Btn, Panel } from './ui';
import { useGame } from '../state/GameProvider';
import type { TankCfg, TankView } from '../types';

export function CosmeticsPanel() {
  const { view, config } = useGame();
  const owned = view.tanks.filter((tank) => tank.owned);
  const [tankId, setTankId] = useState(owned[0]?.id);
  const state = owned.find((tank) => tank.id === tankId) ?? owned[0];
  const tank = config.tanks.find((item) => item.id === state?.id);
  if (!state || !tank) return null;
  return <Panel title="Оформление техники" icon="star" className="cosmetics">
    <label className="field">Машина
      <select value={state.id} onChange={(event) => setTankId(event.target.value)}>
        {owned.map((item) => <option key={item.id} value={item.id}>{config.tanks.find((cfg) => cfg.id === item.id)?.name}</option>)}
      </select>
    </label>
    <TankWorkshop key={tank.id} tank={tank} state={state} />
  </Panel>;
}

export function TankWorkshop({ tank, state }: { tank: TankCfg; state: TankView }) {
  const { config, view, act, busy } = useGame();
  const equippedCamo = state.cosmetic?.camo ?? 'default';
  const equippedEmblem = state.cosmetic?.emblem ?? 'none';
  const [camo, setCamo] = useState(equippedCamo);
  const [emblem, setEmblem] = useState(equippedEmblem);
  const [tab, setTab] = useState<'camo' | 'emblem'>('camo');
  const changed = camo !== equippedCamo || emblem !== equippedEmblem;
  const unlocked = view.cosmetics.camos.some((item) => item.id === camo && item.unlocked)
    && view.cosmetics.emblems.some((item) => item.id === emblem && item.unlocked);
  const list = tab === 'camo' ? config.camos : config.emblems;
  const statuses = tab === 'camo' ? view.cosmetics.camos : view.cosmetics.emblems;

  return <div className="tank-workshop">
    <TankStage tank={tank} camo={camo} emblem={emblem} />
    <div className="finish-tabs" aria-label="Варианты оформления">
      <button type="button" aria-pressed={tab === 'camo'} onClick={() => setTab('camo')}>Камуфляж</button>
      <button type="button" aria-pressed={tab === 'emblem'} onClick={() => setTab('emblem')}>Эмблема</button>
    </div>
    <ul className="finish-list">
      {list.map((item) => {
        const status = statuses.find((row) => row.id === item.id);
        const selected = (tab === 'camo' ? camo : emblem) === item.id;
        const installed = (tab === 'camo' ? equippedCamo : equippedEmblem) === item.id;
        const paint = CAMO_STYLE[item.id]?.pal ?? ['#788477', '#4b5a4b', '#252e2a'];
        return <li key={item.id}>
          <button type="button" aria-pressed={selected} onClick={() => (tab === 'camo' ? setCamo : setEmblem)(item.id)}>
            {tab === 'camo' ? <span className="finish-paint" aria-hidden="true">
              {paint.map((color) => <i key={color} style={{ backgroundColor: color }} />)}
            </span> : <svg className="finish-symbol" viewBox="0 0 24 24" aria-hidden="true">
              {EMBLEM_PATH[item.id] ? <path d={EMBLEM_PATH[item.id]} fill="currentColor" /> : <circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" />}
            </svg>}
            <span><b>{item.name}</b><small>{installed ? 'Установлено' : !status?.unlocked ? item.text : 'Доступно'}</small></span>
            {!status?.unlocked && <Icon name="lock" size={15} />}
          </button>
        </li>;
      })}
    </ul>
    <div className="finish-actions">
      <Btn variant="ghost" disabled={busy || !changed} onClick={() => { setCamo(equippedCamo); setEmblem(equippedEmblem); }}>Сбросить</Btn>
      <Btn variant="amber" icon="check" disabled={busy || !changed || !unlocked} onClick={() => act('cosmetic/equip', { tankId: tank.id, camo, emblem }, 'Оформление применено')}>Применить</Btn>
      <small role="status">{!unlocked ? 'Предпросмотр. Для установки открой выбранное оформление.' : changed ? 'Изменения готовы к применению.' : 'Оформление не меняет характеристики.'}</small>
    </div>
  </div>;
}
