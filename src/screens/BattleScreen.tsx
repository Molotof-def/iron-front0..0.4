import { UpgradeTarget } from '../components/BaseUpgrade';
import { BattleReplayDialog } from '../components/BattleReplay';
import { ExpeditionBoard } from '../components/Expedition';
import { useNav } from '../state/nav';
import { operations } from '../api/operations';
import { duration as formatDuration } from '../lib/format';
import { CoopBoard } from '../components/Coop';
import type { CSSProperties } from 'react';
import { useEffect, useRef, useState } from 'react';
import { CampaignBoard } from '../components/Campaign';
import { DuelBoard } from '../components/Duels';
import { RaidBoard } from '../components/Raid';
import { Icon } from '../components/Icon';
import { ShareCard } from '../components/ShareCard';
import { Tabs } from '../components/Tabs';
import { TankArt } from '../components/TankArt';
import { Bar, Btn, ClassBadge, Modal, Panel, ResIcon } from '../components/ui';
import { useGame } from '../state/GameProvider';
import { RES_LABEL, costEntries, num } from '../lib/format';
import { sfx } from '../lib/settings';
import type { BattleUnit, MissionType, MissionView, TankView } from '../types';

const TYPE_ICON: Record<MissionType, string> = { recon: 'radar', defense: 'shield', capture: 'flag', trial: 'star', boss: 'trophy', campaign: 'flag' };
const ACTIONS: { id: string; name: string; icon: string; cost: string; hint: string }[] = [
  { id: 'attack', name: 'Атака', icon: 'attack', cost: '1', hint: 'Выстрел по врагу' },
  { id: 'overdrive', name: 'Залп', icon: 'power', cost: '3', hint: 'Мощный удар' },
  { id: 'aim', name: 'Прицел', icon: 'battle', cost: '1', hint: '+18 к следующему выстрелу' },
  { id: 'guard', name: 'Защита', icon: 'shield', cost: '+1', hint: 'Смягчает удар, +1 энергия' },
  { id: 'repair', name: 'Ремонт', icon: 'repair', cost: '2', hint: 'Восстановить прочность' },
];

type BattleTab = 'ops' | 'map' | 'story' | 'raid' | 'duel' | 'practice' | 'coop' | 'tournament' | 'expedition';
const PRIMARY_MODES = [
  { id: 'ops', label: 'Операции', icon: 'battle' },
  { id: 'map', label: 'Карта мира', icon: 'radar' },
  { id: 'story', label: 'Кампания', icon: 'flag' },
  { id: 'expedition', label: 'Экспедиция', icon: 'radar' },
] as const;
const OTHER_MODES = [
  ['raid', 'Рейд'], ['duel', 'Дуэли'], ['practice', 'Тренировка'], ['coop', 'Кооператив'], ['tournament', 'Турнир'],
] as const;

export function BattleScreen() {
  const { view } = useGame();
  const { focus } = useNav();
  const [tab, setTab] = useState<BattleTab>(focus === 'expedition' || focus === 'raid' ? focus : 'ops');
  useEffect(() => {
    if (focus === 'raid' || focus === 'expedition') setTab(focus);
  }, [focus]);
  const activeTab = tab;
  const [mapTarget, setMapTarget] = useState('sector_0');
  if (view.battle) return <BattleArena key={view.battle.id} onExpeditionEnd={() => setTab('expedition')} />;
  if (view.expedition) return <div className="screen"><ExpeditionBoard /></div>;
  return (
    <div className="screen">
      <div className="battle-mode-controls">
        <Tabs<BattleTab> value={activeTab} onChange={setTab} tabs={[...PRIMARY_MODES]} />
        <label className="field">Другие режимы
          <select value={OTHER_MODES.some(([id]) => id === tab) ? tab : ''} onChange={(event) => {
            if (event.target.value) setTab(event.target.value as BattleTab);
          }}>
            <option value="" disabled>Выбрать режим</option>
            {OTHER_MODES.map(([id, name]) => <option value={id} key={id}>{name}
              {id === 'coop' && view.indicators?.invites ? ` · приглашений: ${view.indicators.invites}` : id === 'duel' && view.pvp.prev && !view.pvp.prev.claimed ? ' · есть награда' : ''}
            </option>)}
          </select>
        </label>
      </div>
      {tab === 'ops' && <MissionBoard />}
      {tab === 'map' && <WorldMap initial={mapTarget} />}
      {tab === 'story' && <CampaignBoard />}
      {tab === 'expedition' && <ExpeditionBoard />}
      {tab === 'raid' && <RaidBoard />}
      {tab === 'duel' && <DuelBoard />}
      {tab === 'practice' && <Practice />}
      {tab === 'coop' && <CoopBoard />}
      {tab === 'tournament' && <Tournament onPlay={(id) => { setMapTarget(id); setTab('map'); }} />}
    </div>
  );
}

function Tournament({ onPlay }: { onPlay: (id: string) => void }) {
  const { now } = useGame();
  const [data, setData] = useState<Awaited<ReturnType<typeof operations.tournament>>>();
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    void operations.tournament().then((result) => { if (active) setData(result); }).catch((e: Error) => { if (active) setError(e.message); });
    return () => { active = false; };
  }, []);
  return <Panel title="Турнир недели" icon="trophy">
    {error && <p className="problem" role="alert">{error}</p>}
    {!data && !error && <p role="status">Загружаем результаты…</p>}
    {data && <>
      <p>Операция «{data.mission.name}». Победите за меньшее число ходов, чтобы подняться в таблице. При равном результате выше стоит тот, кто достиг его раньше.</p>
      <p className="muted small">До конца турнира {formatDuration(Math.max(0, (data.endsAt - now()) / 1000))}</p>
      <Btn variant="amber" icon="radar" onClick={() => onPlay(data.mission.id)}>Открыть сектор</Btn>
      {data.rows.length === 0 && <p className="muted">На этой неделе ещё нет результатов.</p>}
      <ol className="board">{data.rows.map((row, i) => <li key={i}><span>{i + 1}</span><b>{row.nickname}</b><small>Ходов: {row.turns}</small></li>)}</ol>
    </>}
  </Panel>;
}

function Practice() {
  const { view, act, busy } = useGame();
  return <Panel title="Тренировочный симулятор" icon="wrench">
    <p>Проверьте текущий отряд против учебного дрона. Топливо не расходуется, ресурсы и опыт за тренировку не начисляются.</p>
    <Btn variant="amber" icon="battle" disabled={busy} onClick={() => act('battle/start', { missionId: 'simulator', squad: view.squad })}>Запустить тренировку</Btn>
  </Panel>;
}

function sectorStyle(palette?: string[]): CSSProperties {
  return palette ? { '--region-light': palette[0], '--region-dark': palette[1] } as CSSProperties : {};
}

function sectorBackdrop(arena: string, palette?: string[]): CSSProperties {
  return palette ? { ...sectorStyle(palette), '--sector-art': `url(/sectors/${arena}.webp)` } as CSSProperties : {};
}

function WorldMap({ initial }: { initial: string }) {
  const { config, view } = useGame();
  const [sector, setSector] = useState(initial);
  const locations = view.missions.filter((mission) => config.arenas[mission.arena].region);
  const done = locations.filter((mission) => mission.clears > 0).length;
  return <div className="screen">
    <Panel title="Карта мира" icon="radar" right={<span className="muted small">Освоено {done}/{locations.length}</span>}>
      <div className="world-map">
        {[0, 1, 2, 3, 4].map((band) => {
          const nodes = locations.filter((mission) => config.arenas[mission.arena].band === band);
          const region = config.arenas[nodes[0].arena];
          return <section className="map-band" key={band} style={sectorStyle(region.palette)}>
            <h4>{region.region}</h4>
            <div className="map-track">
              {nodes.map((mission) => <button key={mission.id} aria-pressed={mission.id === sector} onClick={() => setSector(mission.id)} title={mission.name}>
                <span className="map-pin"><Icon name={mission.locked ? 'lock' : mission.clears ? 'check' : 'flag'} size={18} /></span>
                <span>{mission.name}</span>
              </button>)}
            </div>
          </section>;
        })}
      </div>
    </Panel>
    <MissionBoard key={sector} sector={sector} />
  </div>;
}

function rulesProblem(m: MissionView, picked: string[], tanks: TankView[], cfgClass: (id: string) => string, limit: number): string | null {
  if (!picked.length) return 'Выберите хотя бы одну машину.';
  const max = Math.min(limit, m.rules?.maxSquad ?? 99);
  if (picked.length > max) return `Отряд ограничен: ${max}.`;
  const classes = new Set(picked.map(cfgClass));
  if (m.rules?.classes && [...classes].some((c) => !m.rules!.classes!.includes(c as never))) return 'Состав не подходит под условия испытания.';
  if (m.rules?.minClasses && classes.size < m.rules.minClasses) return `Нужно минимум ${m.rules.minClasses} класса техники.`;
  if (picked.some((id) => !tanks.find((t) => t.id === id)?.owned)) return 'Выбрана недоступная машина.';
  return null;
}

function MissionBoard({ sector }: { sector?: string } = {}) {
  const { view, config, act, busy } = useGame();
  const ops = view.missions.filter((m) => sector ? m.id === sector : m.type !== 'campaign' && !config.arenas[m.arena].region);
  const [selId, setSelId] = useState<string>(() => sector ?? ops.find((m) => !m.locked)?.id ?? 'r1');
  const [picked, setPicked] = useState<string[]>(view.squad);
  const [filter, setFilter] = useState<MissionType | 'all'>('all');
  const m = ops.find((x) => x.id === selId) as MissionView;
  const cls = (id: string) => config.tanks.find((t) => t.id === id)!.class;
  const problem = m.locked ? m.problem?.message ?? null : rulesProblem(m, picked, view.tanks, cls, view.base.squadLimit) ?? (view.resources.fuel < m.fuel ? `Не хватает топлива: нужно ${m.fuel}.` : null);
  const owned = view.tanks.filter((t) => t.owned);
  const list = ops.filter((x) => filter === 'all' || x.type === filter);
  const open = ops.filter((x) => !x.locked);
  const recommended = (open.find((x) => x.clears === 0) ?? open[open.length - 1])?.id;
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const limit = Math.min(view.base.squadLimit, m.rules?.maxSquad ?? 99);

  return (
    <div className={sector ? "screen sector-detail" : "screen battle-grid"}>
      {!sector && <Panel title="Операции" icon="battle" className="missions" right={<span className="chip"><ResIcon k="fuel" size={13} /> {num(view.resources.fuel)}/{view.caps.fuel}</span>}>
        <div className="filters">{(['all', 'recon', 'defense', 'capture', 'trial', 'boss'] as const).map((k) => <button key={k} className={filter === k ? 'on' : ''} onClick={() => setFilter(k)}>{k === 'all' ? 'Все' : config.missionTypes[k].name}</button>)}</div>
        <ul className="mlist">
          {list.map((x) => (
            <li key={x.id}>
              <button className={`mrow ${selId === x.id ? 'on' : ''} ${x.locked ? 'locked' : ''} t-${x.type}`} onClick={() => { setSelId(x.id); if (window.innerWidth < 1024) window.setTimeout(() => document.getElementById('mission-detail')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 30); }}>
                <span className="m-ico"><Icon name={x.locked ? 'lock' : TYPE_ICON[x.type]} size={18} /></span>
                <span className="m-txt"><b>{x.name}{x.id === recommended && <em className="rec">Рекомендуем</em>}</b><small>{config.missionTypes[x.type].name}{x.clears > 0 ? ` · побед: ${x.clears}` : ' · новая'}</small></span>
                <span className="m-fuel"><ResIcon k="fuel" size={12} />{x.fuel}</span>
              </button>
            </li>
          ))}
        </ul>
      </Panel>}

      <Panel title={m.name} icon={TYPE_ICON[m.type]} className="mdetail" id="mission-detail" right={<span className="chip">{config.missionTypes[m.type].name}</span>}>
        {sector && <div className="sector-preview" style={sectorBackdrop(m.arena, config.arenas[m.arena].palette)} />}
        <p className="muted">{m.desc}</p>
        <div className="env">
          <span><Icon name="flag" size={13} />{config.arenas[m.arena].name}</span>
          <span><Icon name="info" size={13} />{config.weather[m.weather].name}</span>
          {m.turnLimit > 0 && <span><Icon name="clock" size={13} />{m.turnLimit} ходов</span>}
        </div>
        <p className="muted small">{config.arenas[m.arena].desc} {config.weather[m.weather].desc}</p>

        <h4>Противник</h4>
        {m.locked ? <p className="problem"><Icon name="lock" size={14} />{m.problem?.message}</p> : (
          <ul className="foes">
            {m.enemies?.map((e, i) => (
              <li key={i}>
                <TankArt cls={e.class} shape={e.shape} size={86} enemy />
                <div><b>{e.name}</b>{e.level > 0 && <span className="muted small"> ур. {e.level}</span>}<div className="muted small">{config.classes[e.class].name}{e.role ? ` · ${config.roles[e.role]}` : ''}</div>
                  {e.hp != null && <div className="muted small">Прочн. {e.hp} · броня {e.armor} · огонь {e.attack}</div>}</div>
              </li>
            ))}
          </ul>
        )}
        {!m.locked && m.intel < 3 && <p className="muted small"><Icon name="radar" size={13} /> Улучшайте РЛС, чтобы видеть роли и параметры противника.</p>}

        <h4>Награда</h4>
        <ul className="reward-list">
          {costEntries(m.reward).map(([k, v]) => <li key={k}><ResIcon k={k} size={14} />{num(v)}</li>)}
          <li><Icon name="star" size={14} className="res-xp" />{m.reward.xp} XP</li>
        </ul>
        <p className="muted small">{m.bonus.turns ? `Бонус +20%: победа за ${m.bonus.turns} ходов или быстрее.` : m.bonus.noLoss ? 'Бонус +20%: победа без потерь.' : ''} Первая победа: +50% кредитов и опыта.</p>
        {m.rules && <p className="muted small">Условия: {[m.rules.classes && `только ${m.rules.classes.map((c) => config.classes[c].name.toLowerCase()).join(', ')}`, m.rules.maxSquad && `до ${m.rules.maxSquad} машин`, m.rules.minClasses && `минимум ${m.rules.minClasses} класса`].filter(Boolean).join('; ')}</p>}
      </Panel>

      <Panel title="Боевой отряд" icon="hangar" className="squad" right={<span className="muted small">{picked.length}/{limit}</span>}>
        <ul className="squad-list">
          {owned.map((t) => {
            const c = config.tanks.find((x) => x.id === t.id)!;
            const on = picked.includes(t.id);
            return (
              <li key={t.id}>
                <button className={`sq ${on ? 'on' : ''}`} onClick={() => toggle(t.id)} aria-pressed={on}>
                  <TankArt cls={c.class} shape={c.shape} size={72} />
                  <span className="sq-txt"><b>{c.name}</b><small>Ур. {t.level} · {t.stats.hp} HP · {t.stats.attack} атк</small></span>
                  <ClassBadge cls={c.class} />
                  <span className="sq-check">{on ? <Icon name="check" size={16} /> : null}</span>
                </button>
              </li>
            );
          })}
        </ul>
        {problem && <p className="problem"><Icon name="lock" size={14} />{problem}</p>}
        <Btn variant="amber" block icon="battle" disabled={busy || Boolean(problem)} onClick={() => act('battle/start', { missionId: m.id, squad: picked })}>Начать бой (−{m.fuel} топлива)</Btn>
      </Panel>
    </div>
  );
}

function useHitFlash(hp: number, key: string): { cls: string; pop: { n: number; k: number } | null } {
  const prev = useRef({ hp, key });
  const [cls, setCls] = useState('');
  const [pop, setPop] = useState<{ n: number; k: number } | null>(null);
  useEffect(() => {
    const was = prev.current;
    prev.current = { hp, key };
    if (was.key !== key || was.hp === hp) return undefined;
    setPop({ n: hp - was.hp, k: Date.now() });
    if (hp < was.hp) setCls('hit');
    const t = window.setTimeout(() => { setCls(''); setPop(null); }, 950);
    return () => window.clearTimeout(t);
  }, [hp, key]);
  return { cls, pop };
}

function UnitCard({ u, enemy, id, fire }: { u: BattleUnit; enemy?: boolean; id: string; fire: number }) {
  const { config, view } = useGame();
  const c = config.tanks.find((t) => t.id === u.tankId);
  const cos = enemy ? null : view.tanks.find((t) => t.id === u.tankId)?.cosmetic;
  const { cls: flash, pop } = useHitFlash(u.hp, id);
  return (
    <div className={`unit ${enemy ? 'enemy' : 'ally'} ${flash} ${u.hp <= 0 ? 'dead' : ''}`}>
      <div className="unit-head"><b>{u.name}</b><ClassBadge cls={u.cls} />{u.shield && <span className="chip chip-olive"><Icon name="shield" size={12} />Оборона</span>}{u.aim > 0 && <span className="chip chip-amber">Прицел</span>}</div>
      <div className="unit-art">
        <TankArt cls={u.cls} shape={c?.shape ?? 0} size={170} enemy={enemy} dead={u.hp <= 0} hpRatio={u.hp / u.maxHp} fire={fire} camoId={cos && cos.camo !== 'default' ? cos.camo : undefined} emblemId={cos && cos.emblem !== 'none' ? cos.emblem : undefined} />
        {pop && <span key={pop.k} className={`dmgnum ${pop.n < 0 ? 'neg' : 'pos'}`}>{pop.n > 0 ? '+' : ''}{pop.n}</span>}
      </div>
      <Bar value={u.hp} max={u.maxHp} tone={enemy ? 'red' : 'olive'} label={`Прочность ${u.name}`} />
      <div className="unit-stats"><span>{u.hp}/{u.maxHp} HP</span><span>Броня {u.armor}</span><span>Огонь {u.attack}</span></div>
      {!enemy && <div className="pips" aria-label={`Энергия ${u.energy}`}>{[0, 1, 2].map((i) => <i key={i} className={i < u.energy ? 'on' : ''} />)}</div>}
    </div>
  );
}

function BattleArena({ onExpeditionEnd }: { onExpeditionEnd: () => void }) {
  const { view, config, act, busy } = useGame();
  const b = view.battle!;
  const mission = view.missions.find((m) => m.id === b.missionId);
  const [confirm, setConfirm] = useState(false);
  const logRef = useRef<HTMLUListElement>(null);
  useEffect(() => { logRef.current?.scrollTo?.({ top: logRef.current.scrollHeight }); }, [b.log.length]);
  const me = b.squad[b.active]; const foe = b.enemies[b.foe];
  // Вспышки выстрелов: определяем по изменению прочности и записям журнала после хода.
  const prevHp = useRef({ turn: b.turn, me: me.hp, foe: foe.hp, a: b.active, f: b.foe });
  const [fire, setFire] = useState({ ally: 0, enemy: 0 });
  useEffect(() => {
    const was = prevHp.current;
    prevHp.current = { turn: b.turn, me: me.hp, foe: foe.hp, a: b.active, f: b.foe };
    if (b.turn === was.turn) return;
    const tail = b.log.slice(-4).join(' ');
    const allyShot = (b.foe === was.f && foe.hp < was.foe) || b.foe !== was.f || /мимо|Прямое попадание|ЗАЛП/.test(tail);
    const enemyShot = (b.active === was.a && me.hp < was.me) || b.active !== was.a || /уклоняется от атаки|атакует|залп|манёвр/.test(tail);
    if (allyShot) sfx('shot');
    if (enemyShot) window.setTimeout(() => sfx('hit'), 260);
    setFire((f) => ({ ally: f.ally + (allyShot ? 1 : 0), enemy: f.enemy + (enemyShot ? 1 : 0) }));
  }, [b.turn, b.log.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const done = b.status !== 'active';
  const can = (id: string): string | null => {
    if (id === 'attack' && me.energy < 1) return 'Нужна 1 энергия';
    if (id === 'aim' && me.energy < 1) return 'Нужна 1 энергия';
    if (id === 'overdrive' && me.energy < 3) return 'Нужно 3 энергии';
    if (id === 'repair') { if (me.hp >= me.maxHp) return 'Корпус цел'; if (b.freeRepairs <= 0 && me.energy < 2) return 'Нужно 2 энергии'; }
    return null;
  };
  const alive = b.enemies.filter((e) => e.hp > 0).length;
  useEffect(() => { if (b.status === 'won') sfx('win'); else if (b.status === 'lost' || b.status === 'retreated') sfx('lose'); }, [b.status]);

  return (
    <div className="screen arena-grid">
      <Panel title={mission?.name ?? b.title ?? 'Бой'} icon="battle" className="arena-head"
        right={<span className="chip">{b.raid ? `Волна ${b.raid.wave} · ` : ''}Ход {b.turn}{b.turnLimit ? `/${b.turnLimit}` : ''} · {config.weather[b.weather].name}</span>}>
        <div className={`arena weather-${b.weather}`} style={sectorBackdrop(b.arena, config.arenas[b.arena]?.palette)}>
          <UnitCard u={me} id={`a${b.active}`} fire={fire.ally} />
          <div className="vs"><span aria-label="против">×</span><small>Врагов: {alive}</small></div>
          <UnitCard u={foe} enemy id={`e${b.foe}`} fire={fire.enemy} />
        </div>
        <div className="strip">
          {b.squad.map((u, i) => <span key={i} className={`mini ${i === b.active ? 'cur' : ''} ${u.hp <= 0 ? 'down' : ''}`}>{u.name}<Bar value={u.hp} max={u.maxHp} /></span>)}
        </div>
      </Panel>

      <Panel title="Команды" icon="power" className="controls">
        {b.intro && !done && <p className="first-move-note">Начни с «Атаки» или «Залпа». «Защита» помогает восстановить заряд.</p>}
        {b.raid?.entry && b.turn === 0 && !done && <p className="first-move-note">{config.raid.entries[b.raid.entry].name} · {config.raid.entries[b.raid.entry].bonus}</p>}
        {b.expedition && <p className="first-move-note">Этап {view.expedition?.stage}/3 · прочность и заряд перейдут дальше.</p>}
        {done ? <Result onExpeditionEnd={onExpeditionEnd} /> : (
          <>
            <div className="actions-grid">
              {ACTIONS.map((a) => {
                const why = can(a.id);
                return (
                  <button key={a.id} className={`act act-${a.id}`} disabled={busy || Boolean(why)} title={why ?? a.hint}
                    onClick={() => act('battle/action', { battleId: b.id, action: a.id })}>
                    <Icon name={a.icon} size={20} /><b>{a.name}</b><small>{a.id === 'repair' && b.freeRepairs > 0 ? `бесплатно ×${b.freeRepairs}` : a.cost}</small>
                  </button>
                );
              })}
            </div>
            <div className="items-bar">
              {config.items.map((it) => {
                const n = view.items[it.id] ?? 0;
                const why = b.missionId === 'simulator' ? 'На тренировке недоступно' : n < 1 ? 'Нет в запасе' : it.id === 'kit' && me.hp >= me.maxHp ? 'Корпус цел' : it.id === 'boost' && me.energy >= 3 ? 'Энергия полная' : null;
                return <button key={it.id} className="item-btn" disabled={busy || Boolean(why)} title={why ?? it.desc} onClick={() => act('battle/action', { battleId: b.id, action: it.id })}><b>{it.name}</b><small>{n} шт.</small></button>;
              })}
            </div>
            <details className="howto" open={b.turn < 2}>
              <summary>Как играть в бою</summary>
              <ul>
                <li><b>Атака</b> — выстрел, стоит 1 энергию.</li>
                <li><b>Залп</b> — мощный удар за 3 энергии.</li>
                <li><b>Прицел</b> — следующий выстрел сильнее.</li>
                <li><b>Защита</b> — смягчает удар и даёт +1 энергию.</li>
                <li><b>Ремонт</b> — лечит; бесплатных ремонтов: {b.freeRepairs}.</li>
                <li><b>Расходники</b> — ремкомплект, дым, форсаж: действуют сразу и берут ваш ход.</li>
              </ul>
              <p className="muted small">Энергия восстанавливается на 1 каждый ход. Следите за прочностью: когда она мала, используйте ремонт.</p>
            </details>
            <Btn variant="danger" icon="x" disabled={busy} onClick={() => setConfirm(true)}>Отступить</Btn>
          </>
        )}
      </Panel>

      <Panel title="Журнал боя" icon="info" className="blog">
        <ul className="log" ref={logRef}>{b.log.map((l, i) => <li key={`${i}-${l}`}>{l}</li>)}</ul>
      </Panel>

      <Modal open={confirm} title="Отступить?" onClose={() => setConfirm(false)}>
        <p>Отряд покинет поле боя. Топливо не возвращается. {b.raid ? 'Добыча за пройденные волны сохранится.' : 'Награды не будет.'}</p>
        <div className="modal-actions"><Btn variant="ghost" onClick={() => setConfirm(false)}>Остаться</Btn><Btn variant="danger" onClick={() => { setConfirm(false); void act('battle/action', { battleId: b.id, action: 'retreat' }); }}>Отступить</Btn></div>
      </Modal>
    </div>
  );
}

function Result({ onExpeditionEnd }: { onExpeditionEnd: () => void }) {
  const { view, act, busy } = useGame();
  const [share, setShare] = useState(false);
  const [replay, setReplay] = useState(false);
  const { go } = useNav();
  const b = view.battle!;
  const r = b.reward;
  const checkpoint = b.expedition && b.status === 'won' && (view.expedition?.stage ?? 3) < 3;
  const title = b.status === 'won' ? checkpoint ? 'Этап пройден' : 'Победа!' : b.status === 'retreated' ? 'Отступление' : 'Поражение';
  return (
    <div className={`result result-${b.status}`}>
      <h3>{title}</h3>
      <p className="muted">{b.status === 'won' ? `Задача выполнена за ${b.turn} ходов.` : !r?.xp ? 'За этот выезд награды нет.' : 'Часть опыта и ресурсов всё же получена.'}</p>
      {r && (
        <ul className="reward-list pop">
          {costEntries(r).map(([k, v]) => <li key={k} title={RES_LABEL[k]}><ResIcon k={k} size={15} />+{num(v)}</li>)}
          {r.xp > 0 && <li><Icon name="star" size={15} className="res-xp" />+{num(r.xp)} XP</li>}
        </ul>
      )}
      {r?.bonus && <p className="ok-note"><Icon name="check" size={14} /> Бонусное условие выполнено: +20%</p>}
      {r?.firstClear && <p className="ok-note"><Icon name="star" size={14} /> Первая победа: +50% кредитов и опыта</p>}
      {r?.waves !== undefined && <p className="ok-note"><Icon name="flag" size={14} /> Пройдено волн: {r.waves}</p>}
      {b.raid && r && <UpgradeTarget loot={r} compact />}
      {r?.rating ? <p className={r.rating > 0 ? 'ok-note' : 'problem'}><Icon name="trophy" size={14} /> Рейтинг дуэлей: {r.rating > 0 ? '+' : ''}{r.rating}</p> : null}
      {r?.event && <p className="ok-note"><Icon name="flag" size={14} /> Бонус события недели применён</p>}
      <Btn variant="amber" block icon="trophy" disabled={busy} onClick={async () => { if (!await act('battle/claim', { battleId: b.id }, checkpoint ? undefined : 'Операция завершена')) return;
        if (b.intro || b.raid) go('base', b.raid && view.buildPlan ? 'after-raid' : null);
        if (b.expedition) onExpeditionEnd(); }}>{checkpoint ? 'Продолжить экспедицию' : b.expedition && !r?.xp ? 'Завершить экспедицию' : b.intro && !r?.xp ? 'Вернуться в штаб' : b.raid ? 'Забрать добычу и вернуться' : 'Забрать награду'}</Btn>
      {b.status === 'won' && <Btn variant="ghost" block icon="arrow" onClick={() => setShare(true)}>Поделиться победой</Btn>}
      {b.replayAvailable && <Btn variant="ghost" block icon="clock" onClick={() => setReplay(true)}>Чёрный ящик</Btn>}
      {replay && <BattleReplayDialog id={b.id} onClose={() => setReplay(false)} />}
      <ShareCard battle={b} open={share} onClose={() => setShare(false)} />
    </div>
  );
}

