import { useState } from 'react';
import { WinterCalendar, WinterFestival } from '../components/WinterFestival';
import { useNav } from '../state/nav';
import { Icon } from '../components/Icon';
import { PassPanel } from '../components/Pass';
import { Tabs } from '../components/Tabs';
import { Bar, Btn, Panel, ResIcon } from '../components/ui';
import { WeeklyPanel } from '../components/Social';
import { useGame } from '../state/GameProvider';
import { costEntries, duration, num } from '../lib/format';
import type { Cost } from '../types';

function Reward({ r }: { r: Cost & { xp?: number } }) {
  return (
    <ul className="reward-list small">
      {costEntries(r).map(([k, v]) => <li key={k}><ResIcon k={k} size={13} />{num(v)}</li>)}
      {r.xp ? <li><Icon name="star" size={13} className="res-xp" />{r.xp} XP</li> : null}
    </ul>
  );
}

type QTab = 'daily' | 'pass' | 'event' | 'calendar' | 'festival';

export function QuestsScreen() {
  const { view, config, act, busy, now } = useGame();
  const [page, setPage] = useState(0);
  const { focus, go } = useNav();
  const [tab, setTab] = useState<QTab>(focus === 'festival' || focus === 'calendar' || focus === 'pass' || focus === 'event' ? focus : 'daily');
  const selectTab = (next: QTab) => {
    if (next === 'festival' && tab !== 'festival') go('quests', 'festival');
    else if (tab === 'festival' && next !== 'festival') go('quests', next);
    else setTab(next);
  };
  const details = new Map(view.achievements.map((row) => [row.id, row]));
  const achievements = config.achievements.map((item) => {
    const current = details.get(item.id)!;
    return { ...item, ...current.revealed, current };
  }).sort((a, b) => Number(b.current.value >= b.goal && !b.current.claimed) - Number(a.current.value >= a.goal && !a.current.claimed));
  const lastPage = Math.max(0, Math.ceil(achievements.length / 14) - 1);
  const passReady = view.pass.level - view.pass.claimed.length;
  const left = Math.max(0, (view.questsResetAt - now()) / 1000);
  return (
    <div className="screen">
      <Tabs<QTab> value={tab} onChange={selectTab} tabs={[
        { id: 'daily', label: 'Задания', icon: 'quests' }, { id: 'pass', label: 'Пропуск', icon: 'star', badge: passReady > 0 ? passReady : null }, { id: 'event', label: 'Событие', icon: 'flag' }, { id: 'calendar', label: 'Календарь', icon: 'clock' },
        { id: 'festival', label: 'Фестиваль', icon: 'star' },
      ]} />
      {tab === 'festival' && <WinterFestival />}
      {tab === 'calendar' && <><WinterCalendar open={() => selectTab('festival')} /><Panel title="Календарь событий" icon="clock">
        <p className="muted small">Расписание в вашем часовом поясе.</p>
        <ol className="calendar-list">{[
          [view.questsResetAt, 'Новые ежедневные задания'],
          [view.weekly.endsAt, 'Ротация события и недельной цели'],
          [view.weekly.endsAt, 'Следующий турнир и совместная награда недели'],
          [view.pass.endsAt, `Завершение · ${view.pass.seasonTitle}`],
        ].sort((a, b) => Number(a[0]) - Number(b[0])).map(([time, title]) =>
          <li key={title}><b>{title}</b><time dateTime={new Date(time).toISOString()}>{new Date(time).toLocaleString('ru-RU')}</time></li>)}</ol>
      </Panel></>}
      {tab === 'pass' && <PassPanel />}
      {tab === 'event' && <div className="quests-grid"><WeeklyPanel /></div>}
      {tab === 'daily' && <div className="quests-grid">
      <Panel title="Ежедневные задания" icon="quests" right={<span className="muted small"><Icon name="clock" size={13} /> Обновление через {duration(left)}</span>}>
        <ul className="qlist">
          {view.quests.map((q) => {
            const done = q.progress >= q.goal;
            return (
              <li key={q.id} className={`quest ${q.claimed ? 'claimed' : done ? 'ready' : ''}`}>
                <div className="q-main"><b>{q.name}</b><span className="muted">{q.desc}</span><Reward r={q.reward} /></div>
                <div className="q-side">
                  <span className="small">{q.progress}/{q.goal}</span>
                  <Bar value={q.progress} max={q.goal} tone={done ? 'amber' : 'olive'} label={q.name} />
                  <Btn variant={done && !q.claimed ? 'amber' : 'ghost'} disabled={busy || !done || q.claimed} icon={q.claimed ? 'check' : 'trophy'} onClick={() => act('quest/claim', { questId: q.id }, 'Награда за задание получена')}>{q.claimed ? 'Получено' : done ? 'Забрать' : 'В процессе'}</Btn>
                </div>
              </li>
            );
          })}
        </ul>
        <p className="muted small">Прогресс заданий считает сервер. Новые задания появляются каждые сутки (UTC).</p>
      </Panel>

      <Panel title="Достижения" icon="trophy" right={<span className="muted small">{view.achievements.filter((a) => a.claimed).length}/{config.achievements.length}</span>}>
        <ul className="alist">
          {achievements.slice(page * 14, (page + 1) * 14).map((a) => {
            const st = a.current;
            const done = st.value >= a.goal;
            if (a.secret && !st.revealed) return <li key={a.id} className="ach"><div className="a-ico"><Icon name="lock" size={18} /></div><div className="a-main"><b>{a.name}</b><span className="muted small">{a.desc}</span></div></li>;
            return (
              <li key={a.id} className={`ach ${st.claimed ? 'claimed' : done ? 'ready' : ''}`}>
                <div className="a-ico"><Icon name={st.claimed ? 'check' : 'trophy'} size={18} /></div>
                <div className="a-main"><b>{a.name}</b><span className="muted small">{a.desc}</span><Bar value={st.value} max={a.goal} tone={done ? 'amber' : 'steel'} label={a.name} /><span className="muted small">{Math.min(st.value, a.goal)}/{a.goal}</span></div>
                <div className="a-side"><Reward r={a.reward} /><Btn variant={done && !st.claimed ? 'amber' : 'ghost'} disabled={busy || !done || st.claimed} onClick={() => act('achievement/claim', { achievementId: a.id }, `Достижение «${a.name}» получено`)}>{st.claimed ? 'Получено' : done ? 'Забрать' : 'В процессе'}</Btn></div>
              </li>
            );
          })}
        </ul>
        <div className="pager">
          <Btn variant="ghost" disabled={page === 0} onClick={() => setPage(page - 1)}>Назад</Btn>
          <span>{page + 1} / {lastPage + 1}</span>
          <Btn variant="ghost" disabled={page === lastPage} onClick={() => setPage(page + 1)}>Далее</Btn>
        </div>
      </Panel>
      </div>}
    </div>
  );
}
