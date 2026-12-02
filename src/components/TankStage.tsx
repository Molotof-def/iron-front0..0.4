import { useState } from 'react';
import { Icon } from './Icon';
import { TankArt } from './TankArt';
import type { TankCfg } from '../types';

export function TankStage({ tank, camo, emblem, controls = false }: {
  tank: TankCfg; camo?: string; emblem?: string; controls?: boolean;
}) {
  const [flip, setFlip] = useState(false);
  const [detail, setDetail] = useState(false);
  const [raised, setRaised] = useState(true);
  return <div className="inspection-stage">
    <div className="inspection-window">
      <div className="inspection-model" data-closeup={detail}>
        <div className="inspection-side" data-flipped={flip}>
          <div className="inspection-render" key={`${tank.id}:${camo ?? ''}:${emblem ?? ''}:${raised}`}>
            <TankArt cls={tank.class} shape={tank.shape} size={600} camoId={camo} emblemId={emblem} presentation={raised ? 'raised' : 'profile'} />
          </div>
        </div>
      </div>
    </div>
    {controls && <div className="inspection-controls" aria-label="Осмотр модели">
      <button type="button" onClick={() => setFlip(!flip)}><Icon name="arrow" size={16} />Другая сторона</button>
      <button type="button" aria-pressed={detail} onClick={() => setDetail(!detail)}><Icon name="search" size={16} />Приблизить</button>
      <button type="button" aria-pressed={!raised} onClick={() => setRaised(!raised)}><Icon name="info" size={16} />Профиль</button>
    </div>}
  </div>;
}
