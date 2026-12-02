import { TankStage } from '../components/TankStage';
import { TankWorkshop } from '../components/Cosmetics';
import { TankPhoto } from '../components/TankPhoto';
import { useEffect, useMemo, useState } from 'react';
import { CrewPanel } from '../components/Crew';
import { ItemsPanel, ModulesPanel } from '../components/Gear';
import { Icon } from '../components/Icon';
import { TankArt } from '../components/TankArt';
import { Bar, Btn, ClassBadge, CostList, Empty, Modal, Panel, StatRow, TimerBar } from '../components/ui';
import { useGame } from '../state/GameProvider';
import { useNav } from '../state/nav';
import { duration, focusPanel, rarityClass } from '../lib/format';
import type { TankClass, TankCfg, TankView } from '../types';

type Filter = 'all' | 'owned' | 'available' | 'favorite' | TankClass;
const FILTERS: [Filter, string][] = [['all', 'Все'], ['favorite', 'Избранное'], ['owned', 'В ангаре'], ['available', 'Доступны'], ['light', 'ЛТ'], ['medium', 'СТ'], ['heavy', 'ТТ'], ['td', 'ПТ'], ['arty', 'САУ']];
const MAXES = { hp: 300, armor: 70, attack: 100, mobility: 70 };

export function HangarScreen() {
  const { view, config, act } = useGame();
  const { focus, go } = useNav();
  const [filter, setFilter] = useState<Filter>('all');
  const [sel, setSel] = useState<string>(focus || view.squad[0] || 't34');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [cmp, setCmp] = useState<string | null>(null);
  const [workshop, setWorkshop] = useState(false);
  const [photo, setPhoto] = useState(false);
  const [cmpOpen, setCmpOpen] = useState(false);
  useEffect(() => { if (focus) setSel(focus); }, [focus]);

  const rows = useMemo(() => config.tanks.map((c) => ({ c, v: view.tanks.find((t) => t.id === c.id) as TankView })), [config, view.tanks]);
  const shown = rows.filter(({ c, v }) => (filter === 'all' || (filter === 'owned' ? v.owned : filter === 'available' ? !v.owned && !v.problem : filter === 'favorite' ? v.favorite : c.class === filter)) && `${c.name} ${c.collection ?? ''} ${c.rarity}`.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => Number(b.v.owned) - Number(a.v.owned) || a.c.tier - b.c.tier);
  const activePage = Math.min(page, Math.max(0, Math.ceil(shown.length / 18) - 1));
  const cur = rows.find((r) => r.c.id === sel) ?? rows[0];
  const other = cmp ? rows.find((r) => r.c.id === cmp) : null;
  const inSquad = view.squad.includes(cur.c.id);
  const toggleSquad = () => {
    const next = inSquad ? view.squad.filter((x) => x !== cur.c.id) : [...view.squad, cur.c.id];
    if (!next.length) return;
    void act('squad/set', { squad: next.slice(0, view.base.squadLimit) }, inSquad ? 'Машина убрана из отряда' : 'Машина добавлена в отряд');
  };

  return (
    <div className="screen hangar-grid">
      <Panel id="tank-detail" className="selected" title={cur.c.name} icon="hangar" right={<span className="muted small">Парк {view.base.garage.used}/{view.base.garage.capacity}</span>}>
        <TankStage key={cur.c.id} tank={cur.c} camo={cur.v.cosmetic?.camo} emblem={cur.v.cosmetic?.emblem} controls />
        <div className="tags"><ClassBadge cls={cur.c.class} /><span className={`chip ${rarityClass(cur.c.rarity)}`}>{cur.c.rarity}</span><span className="chip">{cur.c.country}</span><span className="chip">Ур. техники {cur.c.tier}</span></div>
        <p className="muted">{cur.c.desc}</p>
        
        <TankStats cfg={cur.c} v={cur.v} />
        {cur.v.owned ? <OwnedActions v={cur.v} cfg={cur.c} inSquad={inSquad} toggleSquad={toggleSquad} /> : <ProduceBlock v={cur.v} cfg={cur.c} />}
        <div className="hangar-tools">
        {cur.v.owned && <Btn variant="primary" icon="wrench" onClick={() => setWorkshop(true)}>Мастерская</Btn>}
        <Btn variant="ghost" icon="info" onClick={() => { setCmp(cmp ?? rows.find((r) => r.c.id !== cur.c.id && r.v.owned)?.c.id ?? rows.find((r) => r.c.id !== cur.c.id)?.c.id ?? null); setCmpOpen(true); }}>Сравнить</Btn>
        <Btn variant="ghost" icon="info" onClick={() => setPhoto(true)}>Фоторежим</Btn>
        <Btn variant="ghost" icon="star" onClick={() => act('tank/favorite', { tankId: cur.c.id })}>{cur.v.favorite ? 'Убрать из избранного' : 'В избранное'}</Btn>
        </div>
        <div className="tank-use">
          <div><b>Где пригодится</b><p>{cur.c.class === 'light' ? 'Открывает обходной шлюз в Затонувшей дуге.' : cur.c.collection === 'Энергетические' ? 'Подаёт питание на насосную станцию в Затонувшей дуге.' : 'Подходит для прохода по верхней эстакаде в Затонувшей дуге.'}</p></div>
          <Btn variant="ghost" icon="arrow" onClick={() => go('battle', 'expedition')}>К маршрутам</Btn>
        </div>
        <details className="simple-disclosure">
          <summary>О машине</summary>
          <p className="muted small">{config.classes[cur.c.class].role}: {config.classes[cur.c.class].desc}</p>
          {cur.v.owned && <p className="small muted">С начала обновления: боёв {cur.v.battles} · побед {cur.v.wins}</p>}
          <p className="muted small hist">{cur.c.history}</p>
        </details>
      </Panel>

      {cur.v.owned && <details className="crew hangar-extra panel">
        <summary>Экипаж, модули и расходники</summary>
        <div><CrewPanel cfg={cur.c} v={cur.v} /><ModulesPanel cfg={cur.c} v={cur.v} /><ItemsPanel /></div>
      </details>}

      <Panel className="collection" title="Коллекция" icon="star" right={<span className="muted small">{view.tanks.filter((t) => t.owned).length}/{config.tanks.length}</span>}>
        <div className="hangar-filters">
        <label className="field">Поиск техники<input value={query} onChange={(event) => { setQuery(event.target.value); setPage(0); }} placeholder="Название, серия или редкость" /></label>
        <label className="field">Показать
          <select value={filter} onChange={(event) => { setFilter(event.target.value as Filter); setPage(0); }}>
            {FILTERS.map(([key, label]) => <option value={key} key={key}>{config.classes[key as TankClass]?.name ?? label}</option>)}
          </select>
        </label>
        </div>
        {view.produceQueue.length > 0 && <div className="queue-box">{view.produceQueue.map((q) => <div key={q.id}><span className="small">Производство: {config.tanks.find((t) => t.id === q.tankId)?.name}</span><TimerBar startedAt={q.startedAt} endsAt={q.endsAt} /></div>)}</div>}
        {shown.length === 0 ? <Empty>В этой категории пока ничего нет.</Empty> : (
          <ul className="cards">
            {shown.slice(activePage * 18, (activePage + 1) * 18).map(({ c, v }) => (
              <li key={c.id}>
                <button className={`tcard ${sel === c.id ? 'on' : ''} ${rarityClass(c.rarity)} ${v.owned ? '' : 'unowned'}`} onClick={() => { setSel(c.id); focusPanel('tank-detail'); }}>
                  <TankArt cls={c.class} shape={c.shape} size={112} camoId={v.cosmetic && v.cosmetic.camo !== 'default' ? v.cosmetic.camo : undefined} emblemId={v.cosmetic && v.cosmetic.emblem !== 'none' ? v.cosmetic.emblem : undefined} />
                  <span className="tc-name">{c.name}</span>
                  <span className="tc-meta"><ClassBadge cls={c.class} />{v.owned ? <b>Ур. {v.level}</b> : v.producing ? <b className="amber">Строится</b> : v.problem ? <Icon name="lock" size={13} /> : <b className="olive">Доступен</b>}{view.squad.includes(c.id) && <Icon name="flag" size={13} className="in-squad" />}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {shown.length > 18 && <div className="pager"><Btn variant="ghost" disabled={activePage === 0} onClick={() => setPage(activePage - 1)}>Назад</Btn><span>{activePage + 1} / {Math.ceil(shown.length / 18)}</span><Btn variant="ghost" disabled={(activePage + 1) * 18 >= shown.length} onClick={() => setPage(activePage + 1)}>Далее</Btn></div>}
      </Panel>

      {workshop && <Modal open title="Мастерская" onClose={() => setWorkshop(false)}>
        <TankWorkshop key={cur.c.id} tank={cur.c} state={cur.v} />
      </Modal>}
      {photo && <TankPhoto tank={cur.c} state={cur.v} onClose={() => setPhoto(false)} />}
      <Modal open={cmpOpen} title="Сравнение техники" onClose={() => setCmpOpen(false)}>
        <label className="field">Сравнить с:
          <select value={cmp ?? ''} onChange={(e) => setCmp(e.target.value)}>
            {rows.filter((r) => r.c.id !== cur.c.id).map((r) => <option key={r.c.id} value={r.c.id}>{r.c.name}{r.v.owned ? ` (ур. ${r.v.level})` : ''}</option>)}
          </select>
        </label>
        {other && (
          <table className="cmp"><thead><tr><th /><th>{cur.c.name}</th><th>{other.c.name}</th></tr></thead>
            <tbody>
              {(['hp', 'armor', 'attack', 'mobility'] as const).map((k) => {
                const a = cur.v.stats[k]; const b = other.v.stats[k];
                return <tr key={k}><td>{{ hp: 'Прочность', armor: 'Броня', attack: 'Огонь', mobility: 'Мобильность' }[k]}</td><td className={a > b ? 'win' : ''}>{a}</td><td className={b > a ? 'win' : ''}>{b}</td></tr>;
              })}
              <tr><td>Класс</td><td>{config.classes[cur.c.class].name}</td><td>{config.classes[other.c.class].name}</td></tr>
              <tr><td>Роль</td><td>{config.classes[cur.c.class].role}</td><td>{config.classes[other.c.class].role}</td></tr>
            </tbody>
          </table>
        )}
      </Modal>
    </div>
  );
}

function TankStats({ cfg, v }: { cfg: TankCfg; v: TankView }) {
  return (
    <div className="stats">
      <StatRow icon="heart" label="Прочность" value={v.stats.hp} next={v.nextStats?.hp} max={MAXES.hp} />
      <StatRow icon="shield" label="Броня" value={v.stats.armor} next={v.nextStats?.armor} max={MAXES.armor} />
      <StatRow icon="attack" label="Огневая мощь" value={v.stats.attack} next={v.nextStats?.attack} max={MAXES.attack} />
      <StatRow icon="speed" label="Мобильность" value={v.stats.mobility} next={v.nextStats?.mobility} max={MAXES.mobility} />
      {v.owned && <p className="muted small">Уровень {v.level}. Показатели учитывают исследования.</p>}
      {!v.owned && <p className="muted small">Базовые показатели {cfg.name} на 1 уровне с учётом исследований.</p>}
    </div>
  );
}

function OwnedActions({ v, cfg, inSquad, toggleSquad }: { v: TankView; cfg: TankCfg; inSquad: boolean; toggleSquad: () => void }) {
  const { view, act, busy } = useGame();
  return (
    <div className="actions">
      {v.upgradeCost ? (
        <>
          <div className="req-row"><CostList cost={v.upgradeCost} have={view.resources} /><span className="muted small">до ур. {v.level + 1}</span></div>
          {v.upgradeProblem && <p className="problem"><Icon name="lock" size={14} />{v.upgradeProblem.message}</p>}
          <Btn variant="amber" block icon="up" disabled={busy || Boolean(v.upgradeProblem)} onClick={() => act('tank/upgrade', { tankId: cfg.id }, `${cfg.name} улучшен`)}>Улучшить</Btn>
        </>
      ) : <p className="problem"><Icon name="lock" size={14} />Предел уровня ({view.base.maxTankLevel}). Улучшите учебный полигон.</p>}
      <Btn variant={inSquad ? 'ghost' : 'primary'} block icon="flag" disabled={busy || (inSquad && view.squad.length <= 1) || (!inSquad && view.squad.length >= view.base.squadLimit)} onClick={toggleSquad}>{inSquad ? 'Убрать из отряда' : 'В боевой отряд'}</Btn>
      <Bar value={view.squad.length} max={view.base.squadLimit} tone="steel" label="Отряд" />
      <span className="muted small">Отряд: {view.squad.length}/{view.base.squadLimit} машин</span>
    </div>
  );
}

function ProduceBlock({ v, cfg }: { v: TankView; cfg: TankCfg }) {
  const { view, config, act, busy } = useGame();
  const techName = cfg.reqTech ? config.techs.find((t) => t.id === cfg.reqTech)?.name : null;
  if (v.producing) return <div className="actions"><h4>Идёт производство</h4><TimerBar startedAt={v.producing.startedAt} endsAt={v.producing.endsAt} /><Btn variant="ghost" icon="x" disabled={busy} onClick={() => act('tank/produce-cancel', { queueId: v.producing!.id }, 'Производство отменено')}>Отменить</Btn></div>;
  return (
    <div className="actions">
      <div className="req-row"><CostList cost={cfg.cost} have={view.resources} /><span className="muted"><Icon name="clock" size={13} /> {duration(v.produceSeconds)}</span></div>
      <p className="muted small">Требуется: ангар {cfg.reqHangar} ур., командир {cfg.reqLevel} ур.{techName ? `, исследование «${techName}»` : ''}</p>
      {cfg.special && <p className="ok-note"><Icon name="star" size={14} /> Особая машина: {cfg.special.text}.</p>}
      {v.problem && <p className="problem"><Icon name="lock" size={14} />{v.problem.message}</p>}
      <Btn variant="amber" block icon="hangar" disabled={busy || Boolean(v.problem)} onClick={() => act('tank/produce', { tankId: cfg.id }, `${cfg.name}: производство запущено`)}>Произвести</Btn>
    </div>
  );
}
