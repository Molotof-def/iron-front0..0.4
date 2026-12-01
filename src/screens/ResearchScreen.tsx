import { useState } from 'react';
import { Icon } from '../components/Icon';
import { Btn, CostList, TimerBar } from '../components/ui';
import { useGame } from '../state/GameProvider';
import { useNav } from '../state/nav';
import { costEntries, duration } from '../lib/format';
import type { TechCfg, TechView } from '../types';

const BRANCH_ICON: Record<string, string> = {
  armor: 'shield', weapons: 'attack', engines: 'speed', production: 'scrap', logistics: 'fuel', base: 'base',
};
const status = (view: TechView) => view.done ? 'done' : view.queued ? 'busy' : view.problem ? 'locked' : 'open';
const STATUS = {
  done: { label: 'Изучено', icon: 'check' }, busy: { label: 'Изучается', icon: 'clock' },
  locked: { label: 'Есть требования', icon: 'lock' }, open: { label: 'Доступно', icon: 'research' },
};

export function ResearchScreen() {
  const { view, config, act, busy } = useGame();
  const { focus, go } = useNav();
  const [picked, setPicked] = useState<string>();
  const [allBranches, setAllBranches] = useState(false);
  const [showPlan, setShowPlan] = useState(focus === 'roadmap');
  const byId = Object.fromEntries(config.techs.map((tech) => [tech.id, tech]));
  const states = Object.fromEntries(view.techs.map((tech) => [tech.id, tech]));
  const plan = view.researchPlan;
  const cur = byId[picked ?? focus ?? ''] ?? (plan ? byId[plan.goal] : undefined)
    ?? byId[view.researchQueue[0]?.techId] ?? config.techs[0];
  const current = states[cur.id];
  const branch = cur.branch;
  const prerequisite = cur.req ? byId[cur.req] : null;
  const unlocked = config.tanks.filter((tank) => tank.reqTech === cur.id);
  const next = plan?.steps.find((id) => !states[id].done);
  const lab = view.buildings.find((building) => building.id === 'lab')?.level ?? 1;

  function select(id: string, scroll = false) {
    setPicked(id);
    if (scroll && !window.matchMedia('(min-width: 1160px)').matches) {
      window.requestAnimationFrame(() => document.getElementById('tech-detail')?.scrollIntoView({
        block: 'start', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
      }));
    }
  }

  return <div className="screen laboratory">
    <header className="lab-heading">
      <div>
        <h1>Лаборатория</h1>
        <p>Выберите направление, чтобы изучить технологии и открыть новые возможности базы.</p>
      </div>
      <button className="lab-upgrade" onClick={() => go('build', 'lab')}>
        <Icon name="build" size={18} /><span>Уровень {lab}<small>Улучшить центр</small></span><Icon name="arrow" size={16} />
      </button>
    </header>

    <section className="lab-slots" aria-label="Слоты исследований">
      {Array.from({ length: view.base.researchSlots }, (_, index) => {
        const queued = view.researchQueue[index];
        return queued ? <div className="lab-slot working" key={queued.id}>
          <button onClick={() => { setShowPlan(false); select(queued.techId, true); }}>
            <Icon name="clock" size={19} /><span><small>Слот {index + 1} · в работе</small><b>{byId[queued.techId].name}</b></span>
          </button>
          <TimerBar startedAt={queued.startedAt} endsAt={queued.endsAt} />
        </div> : <div className="lab-slot" key={index}>
          <Icon name="research" size={19} /><span><small>Слот {index + 1}</small><b>Свободен</b></span>
        </div>;
      })}
    </section>

    <nav className="lab-modes" aria-label="Разделы лаборатории">
      <button aria-pressed={!showPlan} onClick={() => setShowPlan(false)}><Icon name="research" size={17} />Дерево технологий</button>
      <button aria-pressed={showPlan} onClick={() => setShowPlan(true)}><Icon name="flag" size={17} />План исследований</button>
    </nav>

    {showPlan ? <section className="lab-plan">
      <div className="lab-plan-head">
        <div><h2>{plan ? byId[plan.goal].name : 'Выберите цель'}</h2>
          <p className="muted">{plan ? 'Обновляется после каждого завершённого исследования.' : 'Откройте любую технологию в дереве и нажмите «Сделать целью». Лаборатория соберёт путь до неё.'}</p>
        </div>
        {!plan && <Btn onClick={() => setShowPlan(false)} icon="arrow">Перейти к дереву</Btn>}
      </div>
      {plan && <>
        <ol className="lab-plan-steps">
          {plan.steps.map((id) => <li key={id} className={id === next ? 'next' : ''}>
            <button onClick={() => { setShowPlan(false); select(id, true); }}>
              <Icon name={STATUS[status(states[id])].icon} size={19} /><b>{byId[id].name}</b>
              <small>{STATUS[status(states[id])].label}</small>
            </button>
          </li>)}
        </ol>
        {next ? <div className="lab-plan-summary">
          <div><h3>Осталось до цели</h3>{costEntries(plan.cost).length ? <CostList cost={plan.cost} have={view.resources} /> : <p className="muted small">Все шаги оплачены.</p>}
            <p className="muted small">Чистое время исследований: {duration(plan.seconds)}. Требуемый уровень центра: {plan.lab}.</p>
            <p className="muted small">План сохраняется в аккаунте. Каждый запуск подтверждаете вы.</p>
          </div>
          <div>
            {states[next].queued ? <p className="ok-note">Следующий шаг уже в работе.</p>
              : states[next].problem ? <p className="problem">{states[next].problem?.message}</p>
              : <Btn variant="amber" icon="research" disabled={busy} onClick={() => act('research/start', { techId: next }, 'Следующий шаг запущен')}>Запустить следующий шаг</Btn>}
          </div>
        </div> : <p className="ok-note"><Icon name="check" size={16} />Цель достигнута</p>}
        <Btn variant="ghost" disabled={busy} onClick={() => act('research/plan', { techId: null }, 'Цель сброшена')}>Сбросить цель</Btn>
      </>}
    </section> : <div className="lab-workspace">
      <section className="lab-tree" aria-label="Дерево технологий">
        <div className="lab-tree-top">
          <label className="field">Направление
            <select value={branch} onChange={(event) => {
              const tech = config.techs.find((row) => row.branch === event.target.value);
              if (tech) select(tech.id);
            }}>{Object.entries(config.branches).map(([id, name]) =>
              <option value={id} key={id}>{name} · {config.techs.filter((tech) => tech.branch === id && states[tech.id].done).length}/{config.techs.filter((tech) => tech.branch === id).length}</option>
            )}</select>
          </label>
          <button className="link" aria-pressed={allBranches} onClick={() => setAllBranches((value) => !value)}>
            {allBranches ? 'Только это направление' : 'Все направления'}
          </button>
        </div>
        <div className="lab-blueprint">
          {Object.entries(config.branches).filter(([id]) => allBranches || id === branch).map(([id, name]) => (
            <TechnologyBranch key={id} name={name} branch={id} techs={config.techs.filter((tech) => tech.branch === id)}
              states={states} selected={cur.id} route={plan?.steps ?? []} select={(node) => select(node, true)} />
          ))}
        </div>
      </section>

      <section id="tech-detail" className="lab-inspector" aria-label="Выбранная технология">
        <div className="lab-inspector-head">
          <span className="lab-insignia"><Icon name={BRANCH_ICON[branch]} size={24} /></span>
          <div><div className="muted small">{config.branches[branch]}</div><h2>{cur.name}</h2></div>
        </div>
        <p className="lab-effect">{cur.desc}</p>
        {current.done ? <p className="ok-note"><Icon name="check" size={16} />Исследование завершено. Бонус действует.</p> : current.queued ? <>
          <TimerBar startedAt={current.queued.startedAt} endsAt={current.queued.endsAt} />
          <Btn variant="ghost" icon="x" disabled={busy} onClick={() => act('research/cancel', { queueId: current.queued!.id }, 'Исследование отменено')}>Отменить исследование</Btn>
        </> : <>
          <div className="lab-cost"><CostList cost={cur.cost} have={view.resources} /><span><Icon name="clock" size={15} />{duration(current.seconds)}</span></div>
          {current.problem && <p className="problem"><Icon name="lock" size={16} />{current.problem.message}</p>}
          <Btn variant="amber" block icon="research" disabled={busy || Boolean(current.problem)} onClick={() => act('research/start', { techId: cur.id }, 'Исследование начато')}>Начать исследование</Btn>
        </>}
        {!current.done && <Btn variant="ghost" block icon="flag" disabled={busy} onClick={async () => {
          if (plan?.goal === cur.id || await act('research/plan', { techId: cur.id }, 'Цель сохранена')) {
            setShowPlan(true);
            window.scrollTo({ top: 0 });
          }
        }}>{plan?.goal === cur.id ? 'Открыть план' : plan ? 'Заменить цель' : 'Сделать целью'}</Btn>}
        <details className="lab-collapse">
          <summary>Требования{unlocked.length > 0 ? ` и техника · ${unlocked.length}` : ''}</summary>
          <ul className="bullets">
            <li>Исследовательский центр уровня {cur.lab}</li>
            {prerequisite && <li><button className="link" onClick={() => select(prerequisite.id)}>Предыдущая технология: {prerequisite.name}</button></li>}
          </ul>
          {unlocked.length > 0 && <ul className="lab-unlocks">
            {unlocked.map((tank) => <li key={tank.id}><button className="link" onClick={() => go('hangar', tank.id)}>{tank.name}</button></li>)}
          </ul>}
        </details>
      </section>
    </div>}
  </div>;
}

function TechnologyBranch({ name, branch, techs, states, selected, route, select }: {
  name: string; branch: string; techs: TechCfg[]; states: Record<string, TechView>;
  selected: string; route: string[]; select: (id: string) => void;
}) {
  return <div className="lab-branch">
    <h2><Icon name={BRANCH_ICON[branch]} size={19} />{name}</h2>
    <ol className="lab-track">
      {techs.map((tech) => {
        const key = status(states[tech.id]);
        const marker = STATUS[key];
        return <li key={tech.id} className={`lab-track-cell ${tech.req ? 'linked' : ''} ${tech.req && states[tech.req]?.done ? 'linked-done' : ''}`}>
          <button className={`lab-node lab-node-${key}`} aria-pressed={selected === tech.id} onClick={() => select(tech.id)}>
            <span className="lab-node-top"><span>Центр · ур. {tech.lab}</span>{route.includes(tech.id) && <Icon name="flag" size={14} />}</span>
            <b>{tech.name}</b>
            <span className="lab-node-status"><Icon name={marker.icon} size={15} />{marker.label}</span>
          </button>
        </li>;
      })}
    </ol>
  </div>;
}
