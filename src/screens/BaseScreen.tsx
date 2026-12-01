import type { ReactNode } from 'react';
import { Supply } from '../components/Supply';
import { useMemo, useState } from 'react';
import { BaseScene } from '../components/BaseScene';
import { DailyBonusPanel, TutorialPanel } from '../components/Guide';
import { Icon } from '../components/Icon';
import { Bar, Btn, Panel, TimerBar } from '../components/ui';
import { useGame } from '../state/GameProvider';
import { useNav } from '../state/nav';
import { num, timeAgo } from '../lib/format';

export function BaseScreen() {
  const { view, config, now, markSeen, act, busy } = useGame();
  const [supplies, setSupplies] = useState(false);
  const { go } = useNav();
  const names = useMemo(() => Object.fromEntries(config.buildings.map((b) => [b.id, b.name])), [config]);
  const tank = (id: string) => config.tanks.find((t) => t.id === id)?.name ?? id;
  const tech = (id: string) => config.techs.find((t) => t.id === id)?.name ?? id;

  const active = [
    ...view.buildQueue.map((q) => ({ key: q.id, icon: 'build', title: `${names[q.building]} → ур. ${q.toLevel}`, q, go: () => go('build', q.building) })),
    ...view.produceQueue.map((q) => ({ key: q.id, icon: 'hangar', title: `Производство: ${tank(q.tankId)}`, q, go: () => go('hangar', q.tankId) })),
    ...view.researchQueue.map((q) => ({ key: q.id, icon: 'research', title: `Исследование: ${tech(q.techId)}`, q, go: () => go('research', q.techId) })),
  ].sort((a, b) => a.q.endsAt - b.q.endsAt);

  // «Что делать дальше»: подсказки строятся на данных сервера.
  const hints: { icon: string; text: string; to: () => void }[] = [];
  const claimable = view.quests.filter((q) => !q.claimed && q.progress >= q.goal).length;
  if (view.battle?.status === 'active') hints.push({ icon: 'battle', text: 'Бой ждёт вашего решения', to: () => go('battle') });
  else if (view.battle) hints.push({ icon: 'trophy', text: 'Заберите награду за завершённый бой', to: () => go('battle') });
  if (view.intro.done && !view.stats.upgrades) hints.push({ icon: 'up', text: 'Улучшить машину после первого выезда', to: () => go('hangar') });
  if (claimable) hints.push({ icon: 'quests', text: `Заданий к получению награды: ${claimable}`, to: () => go('quests') });
  if (view.buildQueue.length < view.base.buildSlots) {
    const can = view.buildings.find((b) => b.next && !b.problem && !b.queued);
    if (can) hints.push({ icon: 'build', text: `Свободна строительная очередь — можно улучшить: ${names[can.id]}`, to: () => go('build', can.id) });
  }
  if (view.researchQueue.length < view.base.researchSlots && view.techs.some((t) => !t.done && !t.queued && !t.problem)) hints.push({ icon: 'research', text: 'Лаборатория простаивает — выберите исследование', to: () => go('research') });
  if (view.produceQueue.length < view.base.productionSlots && view.tanks.some((t) => !t.owned && !t.producing && !t.problem)) hints.push({ icon: 'hangar', text: 'Линия производства свободна — выпустите новую машину', to: () => go('hangar') });
  if (view.resources.fuel >= view.caps.fuel * 0.9 && !view.battle) hints.push({ icon: 'fuel', text: 'Топливо почти на максимуме — самое время для операции', to: () => go('battle') });
  if (view.referral.link && view.referral.invited === 0 && view.stats.wins >= 1) hints.push({ icon: 'profile', text: 'Пригласите друга — получите награду за каждого', to: () => go('profile') });
  if (!hints.length) hints.push({ icon: 'info', text: 'Копите ресурсы для следующего улучшения штаба', to: () => go('build', 'hq') });

  const xpPct = view.commander.xpNext > view.commander.xpBase ? view.commander.xp - view.commander.xpBase : 1;
  const xpMax = Math.max(1, view.commander.xpNext - view.commander.xpBase);

  return (
    <div className="screen base-grid">
      <section className="command-hero">
        <div className="command-copy">
          <h1>Командный<br />центр</h1>
          <p>Уровень базы {view.base.level} · {view.nickname}</p>
          <div className="command-actions">
            <Btn variant="amber" icon="battle" disabled={busy} onClick={async () => {
              if (view.intro.available && !await act('intro/start')) return;
              go('battle', view.expedition ? 'expedition' : null);
            }}>{view.battle ? 'К текущему бою' : view.expedition ? 'Продолжить экспедицию' : view.intro.available ? 'Первый выезд' : 'Выбрать операцию'}<Icon name="arrow" size={17} /></Btn>
            <Btn variant="ghost" icon="hangar" onClick={() => go('hangar')}>Ангар</Btn>
          </div>
        </div>
        <div className="command-status">
          <span><Icon name="power" size={15} /> {view.power.used}/{view.power.produced} · {view.power.efficiency < 1 ? 'Дефицит энергии' : 'Энергия в норме'}</span>
          <button className="link" onClick={() => go('quests')}><Icon name="flag" size={14} /> {view.weekly.event.name} ×{view.weekly.event.mul}</button>
        </div>
      </section>

      <nav className="command-deck" aria-label="Быстрый доступ">
        <button onClick={() => go('build')}><Icon name="build" size={21} /><span><b>Строительство</b><small>В работе {view.buildQueue.length}/{view.base.buildSlots}</small></span><Icon name="arrow" size={15} /></button>
        <button onClick={() => go('research')}><Icon name="research" size={21} /><span><b>Лаборатория</b><small>Занято слотов {view.researchQueue.length}/{view.base.researchSlots}</small></span><Icon name="arrow" size={15} /></button>
        <button onClick={() => setSupplies(true)}><Icon name="steel" size={21} /><span><b>Снабжение</b><small>Обмен ресурсов</small></span><Icon name="arrow" size={15} /></button>
      </nav>

      <Panel title="Территория базы" icon="base" className="scene-panel" right={<span className="muted small">Нажмите на здание</span>}>
        <BaseScene buildings={view.buildings} names={names} selected={null} onSelect={(id) => go('build', id)} />
      </Panel>

      <div className="side-col">
        <section className="front-activity">
          <h2>Сводка штаба</h2>
          <button className="front-next" onClick={hints[0].to}><Icon name={hints[0].icon} size={19} /><span>{hints[0].text}</span><Icon name="arrow" size={16} /></button>
          <div className="front-xp"><span>{view.commander.rank} · ур. {view.commander.level}</span><small>{num(view.commander.xp - view.commander.xpBase)} / {num(xpMax)} опыта</small></div>
          <Bar value={xpPct} max={xpMax} tone="olive" label="Опыт командира" />
        </section>
        <BaseFold title="Очереди" icon="clock" count={active.length} initial={active.length > 0}>
          {active.length === 0 && <p className="muted">Все очереди свободны. Запустите строительство, исследование или производство.</p>}
          <ul className="jobs">
            {active.map((a) => (
              <li key={a.key}>
                <button className="job" onClick={a.go}><Icon name={a.icon} size={16} /><span>{a.title}</span></button>
                <TimerBar startedAt={a.q.startedAt} endsAt={a.q.endsAt} label={a.title} />
              </li>
            ))}
          </ul>
          <p className="muted small slots">Очереди: строительство {view.buildQueue.length}/{view.base.buildSlots} · производство {view.produceQueue.length}/{view.base.productionSlots} · исследования {view.researchQueue.length}/{view.base.researchSlots}</p>
        </BaseFold>

        <BaseFold title="Что делать дальше" icon="flag">
          <ul className="hints">{hints.slice(0, 4).map((h) => <li key={h.text}><button onClick={h.to}><Icon name={h.icon} size={16} /><span>{h.text}</span><Icon name="arrow" size={14} /></button></li>)}</ul>
        </BaseFold>

        {view.researchPlan && <button className="lab-shortcut" onClick={() => go('research', 'roadmap')}>
          <Icon name="flag" size={18} /><span><b>План исследований</b><small>{tech(view.researchPlan.goal)}</small></span><Icon name="arrow" size={17} />
        </button>}
        <DailyBonusPanel />
        {!view.tutorial.done && <BaseFold title="Курс молодого бойца" icon="flag" count={view.tutorial.step}>
          <TutorialPanel />
        </BaseFold>}
      </div>

      <BaseFold title="Уведомления" icon="bell" className="events-panel" count={view.events.length}>
        <button className="link" onClick={markSeen}>Прочитано</button>
        <ul className="events">
          {view.events.slice(0, 6).map((e) => (
            <li key={e.id} className={`ev ev-${e.kind}`}><span>{e.text}</span><time>{timeAgo(e.t, now())}</time></li>
          ))}
        </ul>
      </BaseFold>

      {supplies && <Supply onClose={() => setSupplies(false)} />}
      <div className="rates-panel">
      <BaseFold title="Производство и запасы" icon="steel">
        <ul className="rates">
          {(['credits', 'steel', 'scrap', 'science', 'fuel'] as const).map((k) => (
            <li key={k}><span>{{ credits: 'Кредиты', steel: 'Сталь', scrap: 'Металлолом', science: 'Научные данные', fuel: 'Топливо' }[k]}</span><b>+{view.rates[k]}/ч</b></li>
          ))}
        </ul>
        <p className="muted small">Склад: сталь до {num(view.caps.steel)}, лом до {num(view.caps.scrap)}, топливо до {num(view.caps.fuel)}. Ресурсы копятся и в офлайне.</p>
      </BaseFold>
      <Btn variant="ghost" icon="steel" onClick={() => setSupplies(true)}>Магазин снабжения</Btn>
      </div>
    </div>
  );
}


function BaseFold({ title, icon, count, initial = false, className = '', children }: {
  title: string; icon: string; count?: number; initial?: boolean; className?: string; children: ReactNode;
}) {
  const [open, setOpen] = useState(initial);
  return <section className={`base-fold ${className}`}>
    <button aria-expanded={open} onClick={() => setOpen((value) => !value)}>
      <Icon name={icon} size={16} /><b>{title}</b>{count !== undefined && <span className="muted small">{count}</span>}
      <Icon name={open ? 'up' : 'plus'} size={15} />
    </button>
    <div hidden={!open}>{children}</div>
  </section>;
}
