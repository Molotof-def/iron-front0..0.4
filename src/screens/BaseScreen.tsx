import { winterDates } from '../components/WinterFestival';
import { DispatchDesk } from '../components/DispatchDesk';
import type { ReactNode } from 'react';
import { Supply } from '../components/Supply';
import { useEffect, useMemo, useState } from 'react';
import { BaseScene } from '../components/BaseScene';
import { DailyBonusPanel, TutorialPanel } from '../components/Guide';
import { buildingEffects, UpgradeTarget } from '../components/BaseUpgrade';
import { TankArt } from '../components/TankArt';
import { Icon } from '../components/Icon';
import { Bar, Btn, Panel, ResIcon } from '../components/ui';
import { useGame } from '../state/GameProvider';
import { useNav } from '../state/nav';
import { costEntries, duration, focusPanel, num, RES_LABEL, timeAgo } from '../lib/format';
import type { BuildingId } from '../types';

export function BaseScreen() {
  const { view, config, now, markSeen, act, busy } = useGame();
  const [supplies, setSupplies] = useState(false);
  const [selected, setSelected] = useState<BuildingId>('factory');
  const { go, focus } = useNav();
  useEffect(() => {
    if (focus === 'after-raid') focusPanel('outpost-upgrade');
  }, [focus]);
  const names = useMemo(() => Object.fromEntries(config.buildings.map((b) => [b.id, b.name])), [config]);
  const posts = view.buildings.filter((building) => Object.keys(building.output).length > 0);
  const selectedPost = view.buildings.find((building) => building.id === selected);
  const nextEffects = selectedPost?.next ? buildingEffects(selected, selectedPost.next.level, view) : [];
  const roster = view.squad.map((id) => ({ tank: config.tanks.find((t) => t.id === id), style: view.tanks.find((t) => t.id === id)?.cosmetic }));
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

  const festival = view.festival;
  const winterOpen = festival.phase === 'active' || festival.phase === 'upcoming';
  const readyRewards = festival.contracts.filter((item) => !item.claimed && item.progress >= item.goal && item.startsAt <= view.serverTime).length;
  const xpPct = view.commander.xpNext > view.commander.xpBase ? view.commander.xp - view.commander.xpBase : 1;
  const xpMax = Math.max(1, view.commander.xpNext - view.commander.xpBase);

  return (
    <div className="screen base-grid outpost-base">
      <section className={`command-hero${winterOpen ? ' winter-command' : ''}`}>
        <div className="command-copy">
          <h1>Командный<br />центр</h1>
          <p>Уровень базы {view.base.level} · {view.nickname}</p>
          <div className="command-actions">
            <Btn variant="amber" icon="battle" disabled={busy} onClick={async () => {
              if (view.intro.available && !await act('intro/start')) return;
              go('battle', view.expedition ? 'expedition' : !view.battle && !view.intro.available && view.commander.level >= view.raid.minLevel ? 'raid' : null);
            }}>{view.battle ? 'К текущему бою' : view.expedition ? 'Продолжить экспедицию' : view.intro.available ? 'Первый выезд' : view.commander.level >= view.raid.minLevel ? 'Собрать отряд в рейд' : 'Выбрать операцию'}<Icon name="arrow" size={17} /></Btn>
            <Btn variant="ghost" icon="hangar" onClick={() => go('hangar')}>Ангар</Btn>
          </div>
        </div>
        <div className="command-status">
          <span><Icon name="power" size={15} /> {view.power.used}/{view.power.produced} · {view.power.efficiency < 1 ? 'Дефицит энергии' : 'Энергия в норме'}</span>
          <button className="link" onClick={() => go('quests')}><Icon name="flag" size={14} /> {view.weekly.event.name} ×{view.weekly.event.mul}</button>
        </div>
      </section>

      {festival.phase !== 'archive' && <button className="winter-link" onClick={() => go('quests', 'festival')}>
        <Icon name="star" size={22} />
        <span><strong>{festival.title}</strong><small>{festival.phase === 'claim' ? 'Выдача наград фестиваля' : winterDates(festival)}</small></span>
        {readyRewards > 0 && <span className="winter-link-count" aria-label={`Готовых контрактов: ${readyRewards}`}>{readyRewards}</span>}
        <Icon name="arrow" size={18} />
      </button>}

      <nav className="command-deck" aria-label="Быстрый доступ">
        <button onClick={() => go('build')}><Icon name="build" size={21} /><span><b>Строительство</b><small>В работе {view.buildQueue.length}/{view.base.buildSlots}</small></span><Icon name="arrow" size={15} /></button>
        <button onClick={() => go('research')}><Icon name="research" size={21} /><span><b>Лаборатория</b><small>Занято слотов {view.researchQueue.length}/{view.base.researchSlots}</small></span><Icon name="arrow" size={15} /></button>
        <button onClick={() => go('profile', 'clan')}><Icon name="flag" size={21} /><span><b>Клан</b><small>Недельная операция</small></span><Icon name="arrow" size={15} /></button>
      </nav>

      <Panel title="Территория базы" icon="base" className="scene-panel" right={<span className="muted small">Нажмите на здание</span>}>
        <BaseScene buildings={view.buildings} names={names} selected={selected} now={now()} onSelect={(id) => {
          setSelected(id); focusPanel('outpost-inspect');
        }} />
        <div className="outpost-inspect" id="outpost-inspect">
          <div>
            <b>{names[selected]}</b>
            <small className="muted">{selectedPost?.queued ? `Строится до уровня ${selectedPost.queued.toLevel} · осталось ${duration((selectedPost.queued.endsAt - now()) / 1000)}` : selectedPost?.level ? `Уровень ${selectedPost.level}` : 'Площадка свободна'}</small>
            {!!nextEffects.length && <details className="outpost-effects" key={selected} open>
              <summary>На уровне {selectedPost?.next?.level}</summary>
              <ul>{nextEffects.map((effect) => <li key={effect}>{effect}</li>)}</ul>
            </details>}
          </div>
          <Btn variant="ghost" icon="arrow" onClick={() => go('build', selected)}>К зданию</Btn>
        </div>
        <div className="outpost-production">
          <h3>Запасы к сбору</h3>
          <p className="small muted">Дополнительное производство копится до двух часов.</p>
          <ul>{posts.map((post) => {
            const output = costEntries(post.output);
            return <li key={post.id}>
              <b>{names[post.id]}</b>
              {output.length ? <ul className="reward-list small">{output.map(([key, amount]) => <li key={key} title={RES_LABEL[key]}><ResIcon k={key} size={14} />{num(amount)}</li>)}</ul> : <small className="muted">Пополняется</small>}
              <Btn variant={output.length ? 'amber' : 'ghost'} disabled={!output.length || busy} aria-label={`Собрать запасы — ${names[post.id]}`} onClick={() => act('base/collect', { buildingId: post.id }, 'Запасы собраны')}>Собрать</Btn>
            </li>;
          })}</ul>
        </div>
      </Panel>

      <DispatchDesk jobs={active} now={now()} slots={[
        { title: 'Строительство', active: view.buildQueue.length, total: view.base.buildSlots },
        { title: 'Производство', active: view.produceQueue.length, total: view.base.productionSlots },
        { title: 'Исследования', active: view.researchQueue.length, total: view.base.researchSlots },
      ]} />

      <div className="side-col">
        <UpgradeTarget />
        <section className="outpost-roster">
          <h3>Дежурный отряд</h3>
          <ul>{roster.map(({ tank: model, style }) => model && <li key={model.id}>
            <button onClick={() => go('hangar', model.id)}><TankArt cls={model.class} shape={model.shape} size={82} camoId={style?.camo} emblemId={style?.emblem} /><span>{model.name}</span></button>
          </li>)}</ul>
          <Btn variant="ghost" icon="battle" onClick={() => go('battle', 'raid')}>{view.battle ? 'К текущему бою' : 'Подготовить рейд'}</Btn>
        </section>
        <section className="front-activity">
          <h2>Сводка штаба</h2>
          <button className="front-next" onClick={hints[0].to}><Icon name={hints[0].icon} size={19} /><span>{hints[0].text}</span><Icon name="arrow" size={16} /></button>
          <div className="front-xp"><span>{view.commander.rank} · ур. {view.commander.level}</span><small>{num(view.commander.xp - view.commander.xpBase)} / {num(xpMax)} опыта</small></div>
          <Bar value={xpPct} max={xpMax} tone="olive" label="Опыт командира" />
        </section>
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
