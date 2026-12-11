import { useEffect, useState } from 'react';
import { buildingEffects } from '../components/BaseUpgrade';
import { BaseScene } from '../components/BaseScene';
import { Icon } from '../components/Icon';
import { Btn, CostList, Panel, TimerBar } from '../components/ui';
import { useGame } from '../state/GameProvider';
import { useNav } from '../state/nav';
import { duration, focusPanel } from '../lib/format';
import type { BuildingId, BuildingView } from '../types';

export function BuildScreen() {
  const { view, config, act, busy, now } = useGame();
  const { focus, go } = useNav();
  const [sel, setSel] = useState<BuildingId>((focus as BuildingId) || 'hq');
  useEffect(() => { if (focus) setSel(focus as BuildingId); }, [focus]);
  const names = Object.fromEntries(config.buildings.map((b) => [b.id, b.name]));
  const cfg = config.buildings.find((b) => b.id === sel)!;
  const b = view.buildings.find((x) => x.id === sel) as BuildingView;

  return (
    <div className="screen build-grid">
      <Panel title="Строительство" icon="build" className="scene-panel" right={<span className="muted small">Очереди {view.buildQueue.length}/{view.base.buildSlots}</span>}>
        <BaseScene buildings={view.buildings} names={names} selected={sel} now={now()} onSelect={(id) => { setSel(id); focusPanel('build-detail'); }} />
      </Panel>

      <Panel id="build-detail" title={cfg.name} icon="build" className="detail" right={<span className="chip">Ур. {b.level}/{cfg.maxLevel}</span>}>
        <p className="muted">{cfg.desc}</p>
        <p className="muted small"><Icon name="power" size={13} /> Потребление энергии: {cfg.power * Math.max(b.level, 0)} (+{cfg.power} за уровень)</p>
        <h4>Сейчас</h4>
        <ul className="bullets">{b.level === 0 ? <li>Здание не построено</li> : buildingEffects(sel, b.level, view).map((t) => <li key={t}>{t}</li>)}</ul>
        {b.queued && (<><h4>Идёт улучшение до уровня {b.queued.toLevel}</h4><TimerBar startedAt={b.queued.startedAt} endsAt={b.queued.endsAt} /><Btn variant="ghost" icon="x" disabled={busy} onClick={() => act('build/cancel', { queueId: b.queued!.id }, 'Строительство отменено, возвращено 70% ресурсов')}>Отменить</Btn></>)}
        {b.next && !b.queued && (
          <>
            <h4>Следующий уровень {b.next.level}</h4>
            <ul className="bullets next">{buildingEffects(sel, b.next.level, view).map((t) => <li key={t}>{t}</li>)}</ul>
            <div className="req-row"><CostList cost={b.next.cost} have={view.resources} /><span className="muted"><Icon name="clock" size={13} /> {duration(b.next.seconds)}</span></div>
            <p className="muted small">Требуется штаб {b.next.reqHq} ур.{b.next.reqCommander ? `, командир ${b.next.reqCommander} ур.` : ''}</p>
            {b.problem && <p className="problem"><Icon name="lock" size={14} />{b.problem.message}</p>}
            {view.buildPlan?.buildingId === sel ? <p className="ok-note small"><Icon name="flag" size={14} /> Улучшение закреплено</p>
              : <Btn variant="ghost" icon="flag" disabled={busy} onClick={() => act('build/plan', { buildingId: sel, level: b.next!.level }, 'Улучшение закреплено')}>Закрепить как цель</Btn>}
            <Btn variant="amber" block disabled={busy || Boolean(b.problem)} icon={b.level === 0 ? 'build' : 'up'} onClick={() => act('build/start', { buildingId: sel }, `${cfg.name}: строительство начато`)}>{b.level === 0 ? 'Построить' : 'Улучшить'}</Btn>
          </>
        )}
        {!b.next && <p className="ok-note"><Icon name="check" size={14} /> Достигнут максимальный уровень</p>}
      </Panel>

      <Panel title="Все здания" icon="base" className="all-buildings">
        <ul className="blist">
          {view.buildings.map((x) => {
            const c = config.buildings.find((y) => y.id === x.id)!;
            return (
              <li key={x.id}>
                <button className={`brow ${sel === x.id ? 'on' : ''}`} onClick={() => { setSel(x.id); focusPanel('build-detail'); }}>
                  <span className="b-ico"><Icon name={x.id === 'hq' ? 'base' : x.id === 'storage' ? 'steel' : x.id === 'factory' ? 'scrap' : x.id === 'lab' ? 'research' : x.id === 'radar' ? 'radar' : x.id === 'repair' ? 'wrench' : x.id === 'training' ? 'battle' : 'hangar'} size={18} /></span>
                  <span className="b-txt"><b>{c.name}</b><small>{c.category}</small></span>
                  <span className={`chip ${x.queued ? 'chip-amber' : ''}`}>{x.queued ? `→ ${x.queued.toLevel}` : x.level === 0 ? 'Нет' : `Ур. ${x.level}`}</span>
                </button>
              </li>
            );
          })}
        </ul>
        <Btn variant="ghost" icon="base" onClick={() => go('base')}>На базу</Btn>
      </Panel>
    </div>
  );
}
