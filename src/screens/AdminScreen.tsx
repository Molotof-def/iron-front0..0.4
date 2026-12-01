import { useEffect, useState } from 'react';
import { admin } from '../api/operations';
import type { AdminPlayer, AdminStats, Audit, Broadcast, Feedback, Promo, Reward, Season } from '../api/operations';
import { api } from '../api/client';
import { Btn, Panel } from '../components/ui';
import { Tabs } from '../components/Tabs';
import type { GameConfig } from '../types';

const labels: Record<string, string> = {
  credits: 'Кредиты', steel: 'Сталь', scrap: 'Металлолом', fuel: 'Топливо', science: 'Научные данные',
  xp: 'Опыт командира', seasonXp: 'Сезонный опыт', tank: 'Танк', cosmetic: 'Косметика техники', avatar: 'Аватар', frame: 'Рамка', title: 'Титул', level: 'Уровень',
  recon: 'Разведка', defense: 'Оборона', capture: 'Захват', trial: 'Испытания', boss: 'Боссы', campaign: 'Кампания', raid: 'Рейд', duel: 'Дуэль', training: 'Тренировка', coop: 'Кооператив',
  player_grant: 'Выдача награды', player_level: 'Изменение уровня', promo_create: 'Создание промокода',
  promo_status: 'Статус промокода', restriction: 'Ограничение аккаунта', maintenance: 'Техническое обслуживание', season_create: 'Планирование сезона', season_edit: 'Изменение сезона', mail_publish: 'Публикация сообщения',
};
type Tab = 'overview' | 'players' | 'promos' | 'audit' | 'seasons' | 'mail';
const date = (value: string) => new Date(value).toLocaleString('ru-RU');

function RewardFields({ config, allowLevel = false, seasonal = false }: { config?: GameConfig; allowLevel?: boolean; seasonal?: boolean }) {
  const [kind, setKind] = useState('credits');
  const itemKind = kind === 'avatar' || kind === 'frame' || kind === 'title' ? kind : null;
  const items = kind === 'tank' ? config?.tanks : kind === 'cosmetic' ? [...(config?.camos || []), ...(config?.emblems || [])] : itemKind ? config?.profileStyle[itemKind] : null;
  return <>
    <label className="field">Тип награды
      <select name="kind" value={kind} onChange={(e) => setKind(e.target.value)}>
        {['credits', 'steel', 'scrap', 'fuel', 'science', 'xp', ...(!seasonal ? ['seasonXp'] : []), 'tank', 'cosmetic', 'avatar', 'frame', 'title', ...(allowLevel ? ['level'] : [])].map((key) => <option value={key} key={key}>{labels[key]}</option>)}
      </select>
    </label>
    {(items || itemKind || kind === 'tank') ? <label className="field">Награда
      <select name="value" key={kind} required><option value="">Выберите</option>
        {items?.map((row) => <option key={row.id} value={row.id}>{row.name}</option>)}
      </select>
    </label> : <label className="field">Значение<input key={kind} name="value" type="number" min="1" max={kind === 'level' ? 200 : kind === 'seasonXp' ? 10000 : 1000000} required /></label>}
  </>;
}

function reward(form: FormData): Reward {
  const kind = String(form.get('kind'));
  const value = String(form.get('value'));
  return { [kind]: ['tank', 'cosmetic', 'avatar', 'frame', 'title'].includes(kind) ? value : Number(value) };
}

export function AdminScreen() {
  const [tab, setTab] = useState<Tab>('overview');
  const [stats, setStats] = useState<AdminStats>();
  const [player, setPlayer] = useState<AdminPlayer>();
  const [promos, setPromos] = useState<Promo[]>([]);
  const [seasons, setSeasons] = useState<{ rows: Season[]; active: { endsAt: number } }>();
  const [editingSeason, setEditingSeason] = useState<Season>();
  const [seasonOverride, setSeasonOverride] = useState(false);
  const [mail, setMail] = useState<Broadcast[]>([]);
  const [feedback, setFeedback] = useState<Feedback[]>([]);
  const [mailReward, setMailReward] = useState(false);
  const [audit, setAudit] = useState<Audit[]>([]);
  const [config, setConfig] = useState<GameConfig>();
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ error: boolean; text: string }>();
  const run = async (action: () => Promise<unknown>, success?: string) => {
    setPending(true); setMessage(undefined);
    try { await action(); if (success) setMessage({ error: false, text: success }); }
    catch (e) { setMessage({ error: true, text: (e as Error).message }); }
    finally { setPending(false); }
  };
  useEffect(() => {
    let active = true;
    void admin.stats().then((data) => { if (active) setStats(data); }).catch((e: Error) => { if (active) setMessage({ error: true, text: e.message }); });
    void api.config().then((data) => { if (active) setConfig(data); }).catch(() => undefined);
    return () => { active = false; };
  }, []);
  const switchTab = (next: Tab) => {
    setTab(next); setMessage(undefined);
    if (next === 'promos') void run(async () => setPromos((await admin.promos()).rows));
    if (next === 'seasons') void run(async () => setSeasons(await admin.seasons()));
    if (next === 'mail') void run(async () => {
      const [m, f] = await Promise.all([admin.mail(), admin.feedback()]);
      setMail(m.rows); setFeedback(f.rows);
    });
    if (next === 'audit') void run(async () => setAudit((await admin.audit()).rows));
    if (next === 'overview') void run(async () => setStats(await admin.stats()));
  };
  return <main className="admin-shell screen">
    <header className="admin-header"><a className="link" href="/?game=1">Вернуться в игру</a><h1>Управление IRON FRONT</h1></header>
    {message && <p className={message.error ? 'problem' : 'ok-note'} role={message.error ? 'alert' : 'status'}>{message.text}</p>}
    {!stats && !message && <p role="status">Проверяем доступ…</p>}
    {!stats && message && <p className="muted">Откройте панель в Telegram-аккаунте с административным доступом.</p>}
    {stats && <>
      <Tabs value={tab} onChange={switchTab} tabs={[
        { id: 'overview', label: 'Сводка', icon: 'radar' }, { id: 'players', label: 'Игроки', icon: 'profile' },
        { id: 'promos', label: 'Промокоды', icon: 'star' }, { id: 'seasons', label: 'Сезоны', icon: 'flag' }, { id: 'mail', label: 'Сообщения', icon: 'bell' }, { id: 'audit', label: 'Журнал', icon: 'clock' },
      ]} />
      {tab === 'overview' && <div className="admin-layout">
        <Panel title="Активность" icon="profile">
          <dl className="kv">{[
            ['Игроки', stats.players.total], ['Активные за сутки', stats.players.active_day], ['Активные за неделю', stats.players.active_week],
            ['Новые за сутки', stats.activity.new_players], ['Сессии за неделю', stats.activity.sessions_week], ['Матчи после обновления', stats.activity.matches],
            ['Сервер', stats.server], ['База данных', stats.database],
          ].map(([label, count]) => <div key={label}><dt>{label}</dt><dd>{count}</dd></div>)}</dl>
          <Btn disabled={pending} onClick={() => run(async () => {
            await admin.change('maintenance', { enabled: !stats.activity.maintenance }); setStats(await admin.stats());
          }, 'Режим обслуживания обновлён')}>{stats.activity.maintenance ? 'Завершить обслуживание' : 'Включить обслуживание'}</Btn>
        </Panel>
        <Panel title="Популярность после обновления" icon="trophy">
          <h4>Режимы и типы операций</h4>
          <dl className="kv">{stats.modes.map((row) => <div key={row.mode}><dt>{labels[row.mode] || row.mode}</dt><dd>{row.total}</dd></div>)}</dl>
          <h4>Участие техники</h4>
          <dl className="kv">{stats.tanks.map((row) => <div key={row.tank}><dt>{config?.tanks.find((t) => t.id === row.tank)?.name || row.tank}</dt><dd>{row.total}</dd></div>)}</dl>
          {!stats.modes.length && <p className="muted">Записей о завершённых матчах пока нет.</p>}
        </Panel>
      </div>}
      {tab === 'players' && <Panel title="Поиск игрока" icon="profile">
        <form className="operations-form" onSubmit={(e) => {
          e.preventDefault(); const f = new FormData(e.currentTarget); setPlayer(undefined);
          void run(async () => setPlayer((await admin.player(String(f.get('id')).trim(), String(f.get('type')))).player));
        }}>
          <label className="field">Тип ID<select name="type"><option value="game">Игровой ID</option><option value="telegram">Telegram ID</option></select></label>
          <label className="field">Идентификатор<input name="id" required inputMode="numeric" maxLength={16} /></label>
          <Btn type="submit" disabled={pending}>Найти</Btn>
        </form>
        {player && <>
          <h2>{player.nickname}</h2><p className="muted">Игра {player.id} · Telegram {player.telegram}</p>
          <dl className="kv">{[
            ['Уровень', player.level], ['Опыт', player.xp], ['Победы', player.wins], ['Матчи', player.stats.battles], ['Поражения', player.stats.losses],
            ...Object.entries(player.resources).map(([key, amount]) => [labels[key], Math.floor(amount)]),
          ].map(([key, value]) => <div key={key}><dt>{key}</dt><dd>{value}</dd></div>)}</dl>
          <form className="operations-form" onSubmit={(e) => {
            e.preventDefault(); const changes = reward(new FormData(e.currentTarget));
            if (!window.confirm(`Применить изменение к аккаунту «${player.nickname}»?`)) return;
            void run(async () => {
              await admin.grant(player.id, typeof changes.level === 'number' ? { level: changes.level } : { reward: changes });
              setPlayer((await admin.player(player.id, 'game')).player);
            }, 'Аккаунт обновлён');
          }}>
            <RewardFields config={config} allowLevel /><Btn type="submit" disabled={pending}>Применить</Btn>
          </form>
          <Btn variant="ghost" disabled={pending} onClick={() => {
            if (!window.confirm(`Изменить доступ аккаунта «${player.nickname}»?`)) return;
            void run(async () => { await admin.change('restriction', { id: player.id, enabled: !player.blocked }); setPlayer((await admin.player(player.id, 'game')).player); }, 'Доступ обновлён');
          }}>{player.blocked ? 'Снять ограничение' : 'Ограничить аккаунт'}</Btn>
        </>}
      </Panel>}
      {tab === 'promos' && <>
        <Panel title="Создание промокода" icon="star">
          <form className="operations-form" onSubmit={(e) => {
            e.preventDefault(); const form = e.currentTarget; const f = new FormData(form);
            void run(async () => {
              await admin.change('promos', { code: f.get('code'), startsAt: +new Date(String(f.get('starts'))), endsAt: +new Date(String(f.get('ends'))),
                maxUses: Number(f.get('uses')), minLevel: Number(f.get('min')), target: String(f.get('target')).trim(), reward: reward(f) });
              form.reset(); setPromos((await admin.promos()).rows);
            }, 'Промокод создан');
          }}>
            <label className="field">Код<input name="code" required minLength={4} maxLength={32} /></label>
            <label className="field">Начало<input name="starts" type="datetime-local" required /></label>
            <label className="field">Окончание<input name="ends" type="datetime-local" required /></label>
            <label className="field">Лимит<input name="uses" type="number" min="1" max="100000" defaultValue="100" required /></label>
            <label className="field">Мин. уровень<input name="min" type="number" min="1" max="200" defaultValue="1" required /></label>
            <label className="field">Игровой ID получателя<input name="target" inputMode="numeric" placeholder="Все игроки" /></label>
            <RewardFields config={config} /><Btn type="submit" variant="amber" disabled={pending}>Создать</Btn>
          </form>
        </Panel>
        <Panel title="Активации" icon="flag">
          {promos.length === 0 && !pending && <p className="muted">Промокодов пока нет.</p>}
          <ul>{promos.map((p) => <li className="friend-row" key={p.code}><div><b>{p.code} · {p.uses}/{p.max_uses}</b>
            <p className="muted small">{date(p.starts_at)} — {date(p.ends_at)} · ур. {p.min_level}</p>
            <p className="small">{Object.entries(p.reward).map(([k, v]) => `${labels[k]} · ${v}`).join(', ')}</p></div>
            <Btn variant="ghost" disabled={pending} onClick={() => run(async () => {
              await admin.change('promos', { code: p.code, enabled: !p.enabled }); setPromos((await admin.promos()).rows);
            }, 'Статус промокода обновлён')}>{p.enabled ? 'Отключить' : 'Включить'}</Btn>
          </li>)}</ul>
        </Panel>
      </>}
      {tab === 'seasons' && seasons && <>
        <Panel title={editingSeason ? 'Настроить сезон' : 'Запланировать сезон'} icon="flag">
          <p className="muted">Активный цикл до {date(new Date(seasons.active.endsAt).toISOString())}. Новый сезон начнётся после активного и ранее запланированных.</p>
          <form className="operations-form" key={editingSeason?.id || 'new'} onSubmit={(e) => {
            e.preventDefault(); const f = new FormData(e.currentTarget); const form = e.currentTarget;
            void run(async () => {
              await admin.change('seasons', { title: f.get('title'), days: Number(f.get('days')), ...(editingSeason ? { id: editingSeason.id } : {}),
                ...(seasonOverride ? { level: Number(f.get('slot')), reward: reward(f) } : {}) });
              setSeasons(await admin.seasons()); setEditingSeason(undefined); setSeasonOverride(false); form.reset();
            }, 'Расписание сохранено');
          }}>
            <label className="field">Название<input name="title" defaultValue={editingSeason?.title} maxLength={60} minLength={3} required /></label>
            <label className="field">Суток<input name="days" type="number" min="14" max="90" defaultValue={editingSeason ? (+new Date(editingSeason.ends_at) - +new Date(editingSeason.starts_at)) / 86400000 : 30} required /></label>
            <label className="season-option"><input type="checkbox" checked={seasonOverride} onChange={(e) => setSeasonOverride(e.target.checked)} /> Заменить награду уровня</label>
            {seasonOverride && <>
              <label className="field">Уровень пропуска<input name="slot" type="number" min="1" max="100" required /></label>
              <RewardFields config={config} seasonal />
            </>}
            <Btn variant="amber" type="submit" disabled={pending}>Сохранить</Btn>
            {editingSeason && <Btn variant="ghost" onClick={() => { setEditingSeason(undefined); setSeasonOverride(false); }}>Отменить правку</Btn>}
          </form>
        </Panel>
        <Panel title="Расписание сезонов" icon="clock">
          {seasons.rows.length === 0 && <p className="muted">Работает стандартный 30-дневный цикл.</p>}
          <ul>{seasons.rows.map((row, i) => <li key={row.id} className="friend-row">
            <div><b>{row.title}</b><p className="muted small">{date(row.starts_at)} — {date(row.ends_at)} · особых наград {Object.keys(row.rewards).length}</p></div>
            {i === 0 && +new Date(row.starts_at) > Date.now() && <Btn variant="ghost" onClick={() => setEditingSeason(row)}>Редактировать</Btn>}
            {Object.keys(row.rewards).length > 0 && <details><summary>Изменённые награды</summary><ul>{Object.entries(row.rewards).map(([level, prize]) => <li key={level}>Ур. {level} · {Object.entries(prize).map(([key, value]) => `${labels[key]} · ${value}`).join(', ')}</li>)}</ul></details>}
          </li>)}</ul>
        </Panel>
      </>}
      {tab === 'mail' && <>
        <Panel title="Публикация для игроков" icon="bell">
          <form className="operations-form" onSubmit={(e) => {
            e.preventDefault(); const f = new FormData(e.currentTarget); const form = e.currentTarget;
            if (!window.confirm('Опубликовать сообщение в почте всех игроков?')) return;
            void run(async () => {
              await admin.change('mail', { title: f.get('title'), body: f.get('body'), kind: f.get('kind'), ...(mailReward ? { reward: reward(f) } : {}) });
              setMail((await admin.mail()).rows); setMailReward(false); form.reset();
            }, 'Сообщение опубликовано');
          }}>
            <label className="field">Тип<select name="kind"><option value="notice">Объявление</option><option value="news">Новость</option></select></label>
            <label className="field">Заголовок<input name="title" minLength={3} maxLength={80} required /></label>
            <label className="field mail-body">Текст<textarea name="body" minLength={10} maxLength={2000} rows={4} required /></label>
            <label className="season-option"><input type="checkbox" checked={mailReward} onChange={(e) => setMailReward(e.target.checked)} /> Приложить награду</label>
            {mailReward && <RewardFields config={config} />}
            <Btn type="submit" variant="amber" disabled={pending}>Опубликовать</Btn>
          </form>
        </Panel>
        <div className="admin-layout">
          <Panel title="Опубликованные сообщения" icon="bell">
            {mail.length === 0 && <p className="muted">Сообщений пока нет.</p>}
            <ul className="mail-list">{mail.map((row) => <li key={row.id}><details><summary>{row.title} · {date(row.created_at)}</summary><p>{row.body}</p></details></li>)}</ul>
          </Panel>
          <Panel title="Обратная связь" icon="info">
            {feedback.length === 0 && <p className="muted">Сообщений от игроков пока нет.</p>}
            <ul className="mail-list">{feedback.map((row) => <li key={row.id}><details><summary>Игрок {row.player} · {date(row.created_at)}</summary><p>{row.body}</p></details></li>)}</ul>
          </Panel>
        </div>
      </>}
      {tab === 'audit' && <Panel title="Последние действия администраторов" icon="clock">
        {audit.length === 0 && !pending && <p className="muted">Журнал пока пуст.</p>}
        <ul>{audit.map((entry, i) => <li className="friend-row" key={`${entry.created_at}-${i}`}>
          <div><b>{labels[entry.action] || entry.action}</b><p className="muted small">{date(entry.created_at)} · Telegram ID {entry.actor}</p></div>
          <details><summary>Изменения</summary><dl className="kv">{Object.entries(entry.details).filter(([k]) => k !== 'requestId').map(([key, value]) =>
            <div key={key}><dt>{{ target: 'Получатель', enabled: 'Включено', reward: 'Награда', code: 'Промокод', maxUses: 'Лимит', minLevel: 'Минимальный уровень', level: 'Уровень', title: 'Название', duration: 'Длительность (суток)', id: 'ID сезона' }[key] || key}</dt>
              <dd>{typeof value === 'boolean' ? value ? 'Да' : 'Нет' : value == null ? '—' : typeof value === 'object' ? Object.entries(value).map(([k, v]) => `${labels[k]} · ${v}`).join(', ') : String(value)}</dd></div>
          )}</dl></details>
        </li>)}</ul>
      </Panel>}
    </>}
  </main>;
}
