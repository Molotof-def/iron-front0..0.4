import { useGame } from '../state/GameProvider';
import { useNav } from '../state/nav';
import { costEntries, num, RES_LABEL } from '../lib/format';
import type { BuildingId, Cost } from '../types';
import { Icon } from './Icon';
import { Btn, ResIcon } from './ui';

export function UpgradeTarget({ loot, compact = false }: { loot?: Cost; compact?: boolean }) {
  const { view, config, act, busy } = useGame();
  const { go } = useNav();
  const plan = view.buildPlan;
  const target = plan && view.buildings.find((building) => building.id === plan.buildingId);
  if (!target?.next || target.next.level !== plan?.level) {
    if (compact) {
      if (!loot) return null;
      const unlocked = view.buildings.filter((building) => building.next && building.problem?.code === 'no_resources'
        && costEntries(building.next.cost).every(([key, cost]) => view.resources[key] + (loot[key] ?? 0) >= cost));
      if (!unlocked.length) return null;
      return <section className="outpost-target">
        <h3>Добычи хватит на улучшение</h3>
        <ul>{unlocked.slice(0, 3).map((building) => <li key={building.id}>
          {config.buildings.find((item) => item.id === building.id)?.name} · ур. {building.next?.level}
        </li>)}</ul>
      </section>;
    }
    return <section className="outpost-target">
      <h3>Следующее улучшение</h3>
      <p className="muted small">Закрепите здание в строительстве, чтобы отслеживать, сколько ресурсов осталось собрать.</p>
      <Btn variant="ghost" icon="build" onClick={() => go('build')}>Выбрать здание</Btn>
    </section>;
  }
  const building = config.buildings.find((item) => item.id === target.id);
  const missing = costEntries(target.next.cost).map(([key, cost]) => ({
    key, amount: Math.max(0, cost - view.resources[key] - (loot?.[key] ?? 0)),
  })).filter((item) => item.amount > 0);
  const lock = target.problem && target.problem.code !== 'no_resources' ? target.problem.message : null;

  return <section className="outpost-target" id={compact ? undefined : 'outpost-upgrade'}>
    {!compact && <h3>Следующее улучшение</h3>}
    <b><Icon name="flag" size={16} /> {building?.name} · ур. {plan.level}</b>
    {missing.length > 0 ? <ul className="reward-list small" aria-label={loot ? 'Не хватает после награды' : 'Не хватает для улучшения'}>
      {missing.map(({ key, amount }) => <li key={key} title={RES_LABEL[key]}><ResIcon k={key} size={14} />{num(amount)}</li>)}
    </ul> : <p className="ok-note small">{loot ? 'После получения награды ресурсов хватит.' : 'Ресурсов хватает.'}</p>}
    {lock && <p className="muted small">{lock}</p>}
    {!compact && <div className="outpost-target-actions">
      <Btn variant={target.problem ? 'ghost' : 'amber'} icon="build" disabled={busy} onClick={() => target.problem
        ? go('build', target.id)
        : act('build/start', { buildingId: target.id }, 'Улучшение начато')}>{target.problem ? 'К зданию' : 'Запустить улучшение'}</Btn>
      <Btn variant="ghost" icon="x" disabled={busy} onClick={() => act('build/plan', { buildingId: null })}>Снять цель</Btn>
    </div>}
  </section>;
}

export function buildingEffects(id: BuildingId, lvl: number, view: ReturnType<typeof useGame>['view']): string[] {
  const b = view.bonuses;
  switch (id) {
    case 'hq': return [`Очередей строительства: ${lvl >= 8 ? 3 : lvl >= 4 ? 2 : 1}`, `Электроэнергия: ${40 + 14 * (lvl - 1) + b.powerFlat}`, `Кредиты: ${Math.round(40 * lvl * (1 + b.creditPct / 100))}/ч`, `Скорость строительства: +${3 * (lvl - 1)}%`];
    case 'hangar': return [`Вместимость парка: ${5 + 2 * lvl} танков`, `Линий производства: ${lvl >= 8 ? 3 : lvl >= 4 ? 2 : 1}`, `Размер отряда: ${lvl >= 5 ? 3 : lvl >= 2 ? 2 : 1}`];
    case 'factory': return [`Сталь: ${Math.round(30 * lvl * (1 + b.steelPct / 100))}/ч`, `Металлолом: ${Math.round(12 * lvl * (1 + b.scrapPct / 100))}/ч`];
    case 'storage': return [`Лимит стали: ${Math.round((2000 + 1500 * lvl) * (1 + b.storagePct / 100))}`, `Лимит лома: ${Math.round((1000 + 800 * lvl) * (1 + b.storagePct / 100))}`, `Лимит топлива: ${Math.round((60 + 12 * lvl) * (1 + b.storagePct / 100))}`];
    case 'lab': return [`Научные данные: ${Math.round(4 * lvl * (1 + b.sciencePct / 100))}/ч`, `Лабораторий: ${lvl >= 6 ? 2 : 1}`, `Скорость исследований: +${4 * (lvl - 1)}%`];
    case 'repair': return [`Бесплатных ремонтов в бою: ${Math.ceil(lvl / 3)}`, `Сила полевого ремонта: +${8 * lvl}%`];
    case 'training': return [`Предел уровня техники: ${3 + lvl}`, `Опыт командира: +${3 * lvl}%`, 'Открывает испытания'];
    case 'radar': return [lvl >= 3 ? 'Видны роли и параметры врага' : lvl >= 1 ? 'Видны названия вражеской техники' : 'Виден только состав', `Операции до уровня РЛС ${lvl}`];
    case 'archive': return [`Дополнительных мест для техники: ${12 * lvl}`];
    case 'operations': return [`Дополнительные кредиты за ежедневное задание: ${10 * lvl}`];
    case 'seasonal': return [`Дополнительный сезонный опыт за ежедневное задание: ${6 * lvl}`];
    case 'liaison': return [`Дополнительные клановые очки за победу: ${lvl}`];
  }
}

