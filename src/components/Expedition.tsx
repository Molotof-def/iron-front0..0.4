import { useState } from 'react';
import { useGame } from '../state/GameProvider';
import { useNav } from '../state/nav';
import { costEntries } from '../lib/format';
import { Icon } from './Icon';
import { Bar, Btn, Modal, ResIcon } from './ui';

export function ExpeditionBoard() {
  const { config, view, act, busy } = useGame();
  const { go } = useNav();
  const [leaving, setLeaving] = useState(false);
  const { expedition: operation } = config;
  const run = view.expedition;
  const route = operation.routes.find((option) => option.id === run?.route);
  const stage = run?.phase === 'route' ? 2 : run?.phase === 'camp' ? 3 : run?.stage ?? 1;
  const squad = run?.squad ?? view.squad;
  const canRepair = run?.condition?.some((unit) => unit.hp > 0 && unit.hp < unit.maxHp);
  return <section className="expedition-sheet">
    <header className="expedition-heading">
      <div>
        <h2>{operation.title}</h2>
        <p>{run ? run.phase === 'route' ? 'Выбери путь от дока до архива.' : 'Проверь отряд перед входом в архив.' : 'Три этапа. Состояние машин и заряд сохраняются от дока до архива.'}</p>
      </div>
      {!run && <Btn variant="amber" icon="flag" disabled={busy || view.resources.fuel < operation.fuel}
        onClick={() => act('expedition/start')}>Начать · {operation.fuel} топлива</Btn>}
    </header>
    <ol className="expedition-track">
      {['Мокрый док', route?.name ?? 'Развилка', route?.final ?? 'Подводный архив'].map((name, i) => <li key={i} aria-current={stage === i + 1 ? 'step' : undefined}>
        <span>{i + 1 < stage ? <Icon name="check" size={16} /> : i + 1}</span><b>{name}</b>
      </li>)}
    </ol>
    <div className="expedition-brief">
      <div className="expedition-roster">
        <h3>Отряд</h3>
        <ul>{squad.map((id, index) => {
          const condition = run?.condition?.[index];
          return <li key={id}><b>{config.tanks.find((tank) => tank.id === id)?.name}</b>
            {condition && <><Bar value={condition.hp} max={condition.maxHp} label="Прочность" /><small>{condition.hp}/{condition.maxHp} · заряд {condition.energy}</small></>}
          </li>;
        })}</ul>
        {!run && <Btn variant="ghost" onClick={() => go('hangar')}>Изменить отряд</Btn>}
        {run && canRepair && !run.repaired && <Btn variant="ghost" icon="repair" disabled={busy || view.resources.scrap < operation.repairCost}
          onClick={() => act('expedition/repair', {}, 'Прочность восстановлена')}>Ремонт · {operation.repairCost} металлолома</Btn>}
        {run && <button className="link" onClick={() => setLeaving(true)}>Свернуть экспедицию</button>}
      </div>
      {run?.phase === 'camp' ? <div className="expedition-routes">
        <h3>До архива один этап</h3>
        <p>{route?.description}</p>
        <Btn variant="amber" icon="arrow" disabled={busy} onClick={() => act('expedition/continue')}>Войти в архив</Btn>
      </div> : <div className="expedition-routes">
        <h3>{run ? 'Выбор маршрута' : 'Маршруты'}</h3>
        {operation.routes.map((choice) => {
          const eligible = run ? run.openRoutes.includes(choice.id) : squad.some((id) => {
            const tank = config.tanks.find((row) => row.id === id);
            return choice.role ? tank?.class === choice.role : choice.collection ? tank?.collection === choice.collection : true;
          });
          return <div key={choice.id} className="expedition-route">
            <Icon name={eligible ? 'flag' : 'lock'} size={18} />
            <div><b>{choice.name}</b><p>{choice.description}</p>
              <ul className="reward-list expedition-reward">{costEntries(choice.reward).map(([key, amount]) => <li key={key}><ResIcon k={key} />{amount}</li>)}<li><Icon name="star" size={14} />{choice.reward.xp} опыта</li></ul>
            </div>
            {run && <Btn variant="primary" disabled={busy || !eligible} onClick={() => act('expedition/route', { routeId: choice.id })}>Выбрать</Btn>}
          </div>;
        })}
      </div>}
    </div>
    {!view.expeditionRewardAvailable && <p className="expedition-note">Сегодняшняя награда уже получена. Маршруты доступны для повторного прохождения.</p>}
    <Modal open={leaving} title="Свернуть экспедицию?" onClose={() => setLeaving(false)}>
      <p>Маршрут и прогресс этой попытки будут сброшены. Потраченное топливо останется списанным.</p>
      <Btn variant="danger" disabled={busy} onClick={async () => { if (await act('expedition/cancel')) setLeaving(false); }}>Подтвердить</Btn>
    </Modal>
  </section>;
}
