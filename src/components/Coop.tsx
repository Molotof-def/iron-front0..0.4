import { useEffect, useRef, useState } from 'react';
import { operations } from '../api/operations';
import type { CoopMatch } from '../api/operations';
import { useGame } from '../state/GameProvider';
import { Bar, Btn, Panel } from './ui';
import { TankArt } from './TankArt';

const statusText = { pending: 'Приглашение', active: 'Матч идёт', won: 'Победа', lost: 'Поражение', closed: 'Закрыто' };
const commands = [
  ['attack', 'Атака', 1], ['aim', 'Прицел', 1], ['guard', 'Защита', 0], ['repair', 'Ремонт', 0], ['overdrive', 'Залп', 3],
] as const;

export function CoopBoard() {
  const { config, notify, refresh } = useGame();
  const [matches, setMatches] = useState<CoopMatch[]>();
  const [selected, setSelected] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const epoch = useRef(0);
  useEffect(() => {
    let alive = true;
    const poll = () => {
      if (document.visibilityState === 'hidden') return;
      const at = epoch.current;
      void operations.coop().then((result) => {
        if (alive && at === epoch.current) { setMatches(result.matches); setError(''); }
      }).catch((e: Error) => { if (alive && at === epoch.current) setError(e.message); });
    };
    poll();
    const timer = window.setInterval(poll, 3500);
    return () => { alive = false; window.clearInterval(timer); };
  }, []);
  const match = matches?.find((m) => m.id === selected) ?? matches?.[0];
  const send = async (action: string, extra?: Record<string, unknown>) => {
    if (!match || pending) return;
    epoch.current += 1;
    setPending(true);
    try {
      const result = await operations.coopAction(action, match.id, extra);
      setMatches(result.matches);
      if (action === 'claim') { notify('ok', 'Совместная награда получена'); await refresh(); }
    } catch (e) { notify('err', (e as Error).message); }
    finally { epoch.current += 1; setPending(false); }
  };
  const b = match?.battle;
  const ownIndex = match?.outgoing ? 0 : 1;
  const tasks = [
    { move: 'restore_power', label: 'Восстановить питание', desc: 'Один раз за матч. Исправные машины получают по одному заряду.' },
    { move: 'link_relay', label: 'Связаться с ретранслятором', desc: 'Один раз за матч. Дрон восстанавливает до 20 прочности союзной машины.' },
  ];
  const front = b && (b.squad[b.turn % 2].hp > 0 ? b.squad[b.turn % 2] : b.squad.find((unit) => unit.hp > 0));
  return <div className="screen">
    <Panel title="Операция «Ретранслятор»" icon="profile">
      <p>Совместный пошаговый бой для двоих. Пригласите друга из профиля. Каждый игрок приводит первую машину своего отряда и по очереди отдаёт команды.</p>
      <p className="muted small">Первая победа за неделю даёт каждому 500 кредитов, 180 стали, 130 опыта командира и 60 сезонного опыта.</p>
      {error && <p className="problem" role="alert">{error}</p>}
      {!matches && !error && <p role="status">Загружаем совместные матчи…</p>}
      {matches?.length === 0 && <p className="muted">У вас пока нет приглашений или матчей.</p>}
      {Boolean(matches?.length) && <label className="field">Матч
        <select value={match?.id ?? ''} onChange={(e) => setSelected(e.target.value)}>
          {matches?.map((row) => <option key={row.id} value={row.id}>{row.nickname} · {statusText[row.status]}</option>)}
        </select>
      </label>}
      {match?.status === 'pending' && <div className="friend-actions">
        <p>{match.outgoing ? 'Ожидаем ответа друга.' : `Игрок «${match.nickname}» зовёт вас в бой.`}</p>
        {!match.outgoing && <Btn variant="amber" disabled={pending} onClick={() => send('accept')}>Принять</Btn>}
        <Btn variant="ghost" disabled={pending} onClick={() => send('close')}>{match.outgoing ? 'Отозвать' : 'Отклонить'}</Btn>
      </div>}
      {match?.status === 'closed' && <p>Матч закрыт.</p>}
    </Panel>
    {match && b && match.status !== 'closed' && <Panel title={match.status === 'active' ? match.yours ? 'Ваш ход' : `Ход друга · ${match.nickname}` : statusText[match.status]} icon="battle">
      <div className="coop-arena">
        {[...b.squad, b.enemies[b.foe]].map((unit, i) => <div key={i}>
          <TankArt cls={unit.cls} shape={config.tanks.find((t) => t.id === unit.tankId)?.shape ?? -1} enemy={i === 2} dead={unit.hp <= 0} size={150} />
          <b>{unit.name}</b>
          <Bar value={unit.hp} max={unit.maxHp} label={`Прочность ${unit.name}`} />
          <small>{unit.hp}/{unit.maxHp} · заряд {unit.energy}</small>
        </div>)}
      </div>
      {b.contributions && <section className="relay-tasks" aria-label="Задачи игроков">
        {b.contributions.map((entry, index) => <div key={index}>
          <div><small>{index === ownIndex ? 'Ты' : match.nickname}</small><b>{tasks[index].label}</b></div>
          <p>{entry.task ? 'Выполнено' : tasks[index].desc}</p>
          {match.status !== 'active' && <p className="muted small">Урон по дронам: {entry.damage} · {index === 0 ? 'Добавлено зарядов' : 'Восстановлено прочности'}: {entry.benefit}</p>}
          {match.status === 'active' && index === ownIndex && !entry.task &&
            <Btn variant="primary" disabled={pending || !match.yours} onClick={() => send('move', { version: match.version, move: tasks[index].move })}>{tasks[index].label}</Btn>}
        </div>)}
      </section>}
      {match.status === 'active' && <div className="friend-actions">
        {commands.map(([id, name, energy]) => <Btn key={id} disabled={pending || !match.yours || !front || front.energy < energy || (id === 'repair' && front.hp >= front.maxHp)}
          onClick={() => send('move', { version: match.version, move: id })}>{name}</Btn>)}
        <Btn variant="ghost" disabled={pending} onClick={() => { if (window.confirm('Завершить матч для обоих игроков?')) void send('close'); }}>Выйти из матча</Btn>
      </div>}
      {match.status === 'won' && <Btn variant="amber" disabled={pending || match.claimed} onClick={() => send('claim')}>{match.claimed ? 'Награда недели получена' : 'Забрать награду'}</Btn>}
      <details open><summary>Журнал совместного боя</summary><ul className="log">{b.log.slice(-12).map((text, i) => <li key={i}>{text}</li>)}</ul></details>
    </Panel>}
  </div>;
}
