import { BattleReplayDialog } from '../components/BattleReplay';
import { ProfileStylePanel } from '../components/ProfileStyle';
import { Icon } from '../components/Icon';
import { FeedbackPanel, MailPanel } from '../components/Mail';
import { tg } from '../lib/telegram';
import { FriendsPanel, PromoPanel } from '../components/Friends';
import { useEffect, useState } from 'react';
import { api } from '../api/client';
import { ClanPanel } from '../components/Clan';
import { CosmeticsPanel } from '../components/Cosmetics';
import { NotifyPanel, SettingsPanel } from '../components/Settings';
import { ReferralPanel } from '../components/Social';
import { RankingsPanel } from '../components/Rankings';
import { Tabs } from '../components/Tabs';
import { Bar, Btn, Panel } from '../components/ui';
import { useNav } from '../state/nav';
import { useGame } from '../state/GameProvider';
import { num, timeAgo } from '../lib/format';
import type { LeaderRow } from '../types';

const BONUS_LABEL: [string, string, string][] = [
  ['armorPct', 'Броня', '%'], ['attackPct', 'Огневая мощь', '%'], ['hpPct', 'Прочность', '%'], ['mobilityFlat', 'Мобильность', ''],
  ['buildSpeed', 'Скорость строительства', '%'], ['tankTimePct', 'Время производства', '%'], ['steelPct', 'Сталь', '%'], ['scrapPct', 'Металлолом', '%'],
  ['creditPct', 'Кредиты', '%'], ['sciencePct', 'Научные данные', '%'], ['fuelRegenPct', 'Восстановление топлива', '%'], ['storagePct', 'Хранилища', '%'],
  ['rewardPct', 'Награды операций', '%'], ['xpPct', 'Опыт командира', '%'], ['fuelCostPct', 'Расход топлива', '%'], ['powerFlat', 'Электроэнергия', ''],
];

type PTab = 'cmd' | 'rank' | 'friends' | 'clan' | 'look' | 'set' | 'mail';

export function ProfileScreen() {
  const { view, config, act, busy, now, markSeen } = useGame();
  const { focus } = useNav();
  const [tab, setTab] = useState<PTab>(() => focus === 'clan' ? 'clan' : /^friend_\d+$/.test(tg()?.initDataUnsafe?.start_param || '') ? 'friends' : 'cmd');
  useEffect(() => { if (focus === 'clan') setTab('clan'); }, [focus]);
  const [replayId, setReplayId] = useState<string>();
  const [name, setName] = useState(view.nickname);
  const [board, setBoard] = useState<{ top: LeaderRow[]; rank: number | null } | null>(null);
  useEffect(() => { void api.leaderboard().then(setBoard).catch(() => setBoard(null)); }, [view.commander.xp]);
  useEffect(() => { markSeen(); }, [markSeen]);
  const bonuses = BONUS_LABEL.filter(([k]) => view.bonuses[k]);
  const winRate = view.stats.battles ? Math.round((view.stats.wins / view.stats.battles) * 100) : 0;
  const xpMax = Math.max(1, view.commander.xpNext - view.commander.xpBase);

  return (
    <div className="screen">
      <Tabs<PTab> value={tab} onChange={setTab} tabs={[
        { id: 'cmd', label: 'Командир', icon: 'profile' }, { id: 'rank', label: 'Рейтинги', icon: 'trophy' }, { id: 'friends', label: 'Друзья', icon: 'star', badge: view.referral.claimable + (view.indicators?.friends ?? 0) || null },
        { id: 'clan', label: 'Клан', icon: 'flag' }, { id: 'look', label: 'Оформление', icon: 'wrench' }, { id: 'set', label: 'Настройки', icon: 'info' }, { id: 'mail', label: 'Почта', icon: 'bell', badge: view.indicators?.mail || null },
      ]} />
      {tab === 'rank' && <div className="profile-grid one"><RankingsPanel /></div>}
      {tab === 'friends' && <div className="profile-grid"><FriendsPanel /><ReferralPanel /></div>}
      {tab === 'clan' && <div className="profile-grid"><ClanPanel /></div>}
      {tab === 'look' && <div className="profile-grid"><ProfileStylePanel /><CosmeticsPanel /></div>}
      {tab === 'mail' && <MailPanel />}
      {tab === 'set' && <div className="profile-grid"><SettingsPanel /><NotifyPanel /><PromoPanel /><FeedbackPanel /></div>}
      {tab === 'cmd' && <div className="profile-grid">
      <Panel title="Командир" icon="profile">
        <div className="commander">
          <div className={`badge profile-frame-${view.profileStyle.frame} avatar-${view.profileStyle.avatar}`}><Icon name={config.profileStyle.avatar.find((item) => item.id === view.profileStyle.avatar)?.icon ?? 'profile'} size={22} /></div>
          <div><h2>{view.nickname}</h2><p className="amber">{view.profileStyle.title === 'rank' ? view.commander.rank : config.profileStyle.title.find((item) => item.id === view.profileStyle.title)?.name}</p><p className="muted">Уровень командира {view.commander.level} · место в рейтинге: {board?.rank ?? '—'}</p></div>
        </div>
        <Bar value={view.commander.xp - view.commander.xpBase} max={xpMax} label="Опыт" />
        <p className="muted small">{num(view.commander.xp - view.commander.xpBase)} / {num(xpMax)} XP до следующего уровня</p>
        <form className="nick" onSubmit={(e) => { e.preventDefault(); void act('profile/nickname', { nickname: name }, 'Позывной изменён'); }}>
          <label className="field">Позывной<input value={name} maxLength={18} onChange={(e) => setName(e.target.value)} /></label>
          <Btn type="submit" variant="ghost" disabled={busy || name.trim() === view.nickname}>Сохранить</Btn>
        </form>
        {view.legacy && <p className="muted small">Прогресс из версии 0.4.0 перенесён. Старое сохранение осталось нетронутым в базе.</p>}
      </Panel>

      <Panel title="Статистика" icon="trophy">
        <dl className="kv">
          <div><dt>Сражений</dt><dd>{num(view.stats.battles)}</dd></div>
          <div><dt>Побед</dt><dd>{num(view.stats.wins)}</dd></div>
          <div><dt>Поражений</dt><dd>{num(view.stats.losses)}</dd></div>
          <div><dt>Доля побед</dt><dd>{winRate}%</dd></div>
          <div><dt>Построено</dt><dd>{num(view.stats.built)}</dd></div>
          <div><dt>Выпущено танков</dt><dd>{num(view.stats.produced)}</dd></div>
          <div><dt>Улучшений техники</dt><dd>{num(view.stats.upgrades)}</dd></div>
          <div><dt>Исследований</dt><dd>{num(view.stats.researched)}</dd></div>
        </dl>
        <h4>Постоянные бонусы</h4>
        {bonuses.length === 0 ? <p className="muted">Изучайте технологии, чтобы получать постоянные бонусы.</p> : (
          <ul className="bonus">{bonuses.map(([k, n, u]) => <li key={k}><span>{n}</span><b>{view.bonuses[k] > 0 ? '+' : ''}{view.bonuses[k]}{u}</b></li>)}</ul>
        )}
      </Panel>

      <Panel title="Рейтинг командиров" icon="star">
        {!board ? <p className="muted">Загрузка…</p> : (
          <ol className="board">{board.top.map((r, i) => <li key={`${r.nickname}-${i}`} className={r.nickname === view.nickname ? 'me' : ''}><span>{i + 1}</span><b>{r.nickname}</b><small>ур. {r.level} · {r.wins} поб.</small></li>)}</ol>
        )}
      </Panel>

      <Panel title="История матчей" icon="battle">
        {view.matchHistory.length === 0 && <p className="muted">Здесь появятся матчи, завершённые после обновления.</p>}
        <ul className="events">{view.matchHistory.map((match) => <li key={match.id}>
          <div><b>{match.title}</b><small className="muted"> · {({ won: 'Победа', lost: 'Поражение', retreated: 'Отступление' } as Record<string, string>)[match.status]}</small></div>
          <div className="match-entry-actions"><time>{timeAgo(match.at, now())}</time>
            {match.replayAvailable && <Btn variant="ghost" icon="clock" onClick={() => setReplayId(match.id)}>Чёрный ящик</Btn>}
          </div>
        </li>)}</ul>
      </Panel>
      {replayId && <BattleReplayDialog key={replayId} id={replayId} onClose={() => setReplayId(undefined)} />}
      <Panel title="История событий" icon="bell">
        <ul className="events">{view.events.map((e) => <li key={e.id} className={`ev ev-${e.kind}`}><span>{e.text}</span><time>{timeAgo(e.t, now())}</time></li>)}</ul>
      </Panel>
      </div>}
    </div>
  );
}
