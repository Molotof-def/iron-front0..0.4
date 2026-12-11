import { operations } from '../api/operations';
import type { ClanInfo } from '../types';
import { useCallback, useEffect, useState } from 'react';
import { api, ApiError } from '../api/client';
import { Icon } from './Icon';
import { Bar, Btn, Modal, Panel, ResIcon } from './ui';
import { useNav } from '../state/nav';
import { useGame } from '../state/GameProvider';
import { costEntries, duration, num } from '../lib/format';
import { haptic } from '../lib/telegram';
import type { ClanData } from '../types';

/** Кланы: состав и очки хранит сервер; общая недельная цель клана даёт награду каждому участнику. */
export function ClanPanel() {
  const { view, config, act, busy, notify, now } = useGame();
  const { go } = useNav();
  const [data, setData] = useState<ClanData | null>(null);
  const [q, setQ] = useState('');
  const [name, setName] = useState(''); const [tag, setTag] = useState('');
  const [leave, setLeave] = useState(false);
  const [working, setWorking] = useState(false);
  const locked = view.commander.level < config.clan.minLevel;

  const load = useCallback(async (query: string) => {
    try { setData(await api.clan(query)); } catch (e) { notify('err', (e as ApiError).message || 'Не удалось загрузить кланы.'); }
  }, [notify]);
  useEffect(() => { if (!locked) void load(''); }, [locked, load, view.clan.week, view.clan.points]);
  const clanId = data?.clan?.id;
  useEffect(() => {
    if (!clanId) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load('');
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [clanId, load]);

  const op = async (kind: 'create' | 'join' | 'leave', payload: Record<string, unknown> = {}, ok?: string) => {
    if (working) return;
    setWorking(true);
    try { const response = await api.clanOp(kind, payload); setData(response); haptic('success'); if (response.requested) notify('ok', 'Заявка на вступление отправлена'); else if (ok) notify('ok', ok); }
    catch (e) { haptic('error'); notify('err', (e as ApiError).message || 'Ошибка.'); }
    finally { setWorking(false); }
  };

  if (locked) return <Panel title="Клан" icon="flag"><p className="muted">Кланы открываются с {config.clan.minLevel} уровня командира. Сейчас у вас {view.commander.level}.</p></Panel>;
  if (!data) return <Panel title="Клан" icon="flag"><p className="muted">Загрузка…</p></Panel>;
  if (data.unavailable) return <Panel title="Клан" icon="flag"><p className="problem"><Icon name="info" size={14} />Кланы временно недоступны. Попробуйте позже.</p></Panel>;

  const c = data.clan;
  if (c) {
    const done = c.total >= c.goal;
    return (
      <>
        <Panel title={`[${c.tag}] ${c.name}`} icon={c.emblem || "flag"} className="clan" right={<span className="chip">{c.members.length}/{c.maxMembers}</span>}>
          {c.description && <p>{c.description}</p>}
          <h3>Недельная операция</h3>
          <Bar value={Math.min(c.total, c.goal)} max={c.goal} tone={done ? 'amber' : 'olive'} label="Цель клана" />
          <div className="req-row"><span className="small">{num(c.total)} / {num(c.goal)} очков</span><span className="muted small"><Icon name="clock" size={13} /> {duration(Math.max(0, (c.weekEndsAt - now()) / 1000))}</span></div>
          <ol className="clan-operation">
            {c.stages.map((stage) => {
              const reached = c.total >= stage.goal;
              const claimed = view.clan.stagesClaimed.includes(stage.id);
              const ready = reached && view.clan.points >= stage.minPoints;
              return <li key={stage.id} data-reached={reached}>
                <span className="operation-mark"><Icon name={reached ? 'check' : 'lock'} size={16} /></span>
                <div><b>{stage.name}</b><small className="muted">{num(stage.goal)} общих очков · личный вклад {stage.minPoints}</small>
                  <ul className="reward-list small">{costEntries(stage.reward).map(([key, amount]) => <li key={key}><ResIcon k={key} size={13} />{num(amount)}</li>)}</ul>
                </div>
                <Btn variant={ready && !claimed ? 'amber' : 'ghost'} disabled={busy || !ready || claimed} onClick={async () => {
                  if (await act('clan/stage-claim', { stageId: stage.id }, 'Награда этапа получена')) void load('');
                }}>{claimed ? 'Получено' : ready ? 'Забрать' : reached ? 'Мало очков' : 'Закрыто'}</Btn>
              </li>;
            })}
          </ol>
          <h4>Финальная награда</h4>
          <ul className="reward-list small">{costEntries(config.clan.reward).map(([k, v]) => <li key={k}><ResIcon k={k} size={13} />{num(v)}</li>)}</ul>
          <p className="muted small">Очки приносят победы: разведка 5, оборона и захват 8, испытания 6, сильные противники 15, дуэли 10. Рейд даёт 1 очко за волну, до 20 за выезд. Ваш вклад за неделю: {view.clan.points}.</p>
          <Btn variant={done && !view.clan.claimed ? 'amber' : 'ghost'} block icon={view.clan.claimed ? 'check' : 'trophy'} disabled={busy || !done || view.clan.claimed}
            onClick={async () => { await act('clan/claim', {}, 'Награда клана получена'); void load(''); }}>
            {view.clan.claimed ? 'Награда получена' : done ? 'Забрать награду' : 'Цель ещё не выполнена'}
          </Btn>
          <Btn variant="ghost" icon="battle" onClick={() => go('battle', 'raid')}>Внести вклад рейдом</Btn>
        </Panel>
        {c.war && (
          <Panel title="Клановая война" icon="trophy" className="war">
            <p className="muted small">Каждую неделю кланы соревнуются по сумме очков. Награда зависит от места клана и вашего личного вклада (не меньше {config.war.minPoints} очков).</p>
            <p>Место клана на этой неделе: <b className="amber">{c.war.liveRank ?? '—'}</b> из {c.war.clans}</p>
            {c.war.prev ? (
              <div className="season-claim">
                <b>Итоги прошлой недели: {c.war.prev.band} (место {c.war.prev.rank} из {c.war.prev.clans})</b>
                <ul className="reward-list small">{costEntries(c.war.prev.reward).map(([k, v]) => <li key={k}><ResIcon k={k} size={13} />{num(v)}</li>)}</ul>
                <p className="muted small">Ваш вклад: {view.clan.prevPoints} очков.</p>
                <Btn variant={view.clan.warClaimed || view.clan.prevPoints < config.war.minPoints ? 'ghost' : 'amber'} block icon={view.clan.warClaimed ? 'check' : 'trophy'}
                  disabled={busy || view.clan.warClaimed || view.clan.prevPoints < config.war.minPoints} onClick={async () => { await act('clan/war-claim', {}, 'Награда клановой войны получена'); void load(''); }}>
                  {view.clan.warClaimed ? 'Награда получена' : view.clan.prevPoints < config.war.minPoints ? 'Мало личных очков' : 'Забрать награду'}
                </Btn>
              </div>
            ) : <p className="muted small">Итоги появятся после завершения недели.</p>}
          </Panel>
        )}
        <Panel title="Состав" icon="profile">
          <ol className="board">{c.members.map((m, i) => (
            <li key={`${m.nickname}-${i}`} className={m.me ? 'me' : ''}><span>{i + 1}</span><b>{m.nickname}{m.leader ? <em className="rec">лидер</em> : m.officer ? <em className="rec">офицер</em> : null}</b><small>ур. {m.level} · {m.points} оч.</small></li>
          ))}</ol>
          <Btn variant="danger" icon="x" disabled={working} onClick={() => setLeave(true)}>Покинуть клан</Btn>
        </Panel>
        {c.approval !== undefined && <ClanDeskPanel key={c.id} clan={c} refresh={() => load('')} />}
        <Modal open={leave} title="Покинуть клан?" onClose={() => setLeave(false)}>
          <p>Ваши очки перестанут считаться в клане. Вернуться можно в любой момент, если есть места.</p>
          <div className="modal-actions"><Btn variant="ghost" onClick={() => setLeave(false)}>Остаться</Btn><Btn variant="danger" onClick={() => { setLeave(false); void op('leave', {}, 'Вы покинули клан'); }}>Покинуть</Btn></div>
        </Modal>
      </>
    );
  }
  return (
    <>
      <Panel title="Создать клан" icon="flag">
        <p className="muted small">Объединяйтесь с друзьями: вместе выполняйте недельную цель и получайте награды.</p>
        <div className="clan-form">
          <label className="field">Название<input value={name} maxLength={config.clan.maxName} onChange={(e) => setName(e.target.value)} placeholder="Стальной кулак" /></label>
          <label className="field">Тег<input value={tag} maxLength={5} onChange={(e) => setTag(e.target.value)} placeholder="SK" /></label>
        </div>
        <Btn variant="amber" block icon="plus" disabled={working || name.trim().length < config.clan.minName || tag.trim().length < 2} onClick={() => op('create', { name, tag }, 'Клан создан')}>Создать клан</Btn>
      </Panel>
      <Panel title="Кланы" icon="profile">
        <form className="nick" onSubmit={(e) => { e.preventDefault(); void load(q); }}>
          <label className="field">Поиск<input value={q} maxLength={20} onChange={(e) => setQ(e.target.value)} placeholder="Название или тег" /></label>
          <Btn type="submit" variant="ghost">Найти</Btn>
        </form>
        {data.list.length === 0 ? <p className="muted">Кланов пока нет — создайте первый!</p> : (
          <ul className="clans">{data.list.map((r) => (
            <li key={r.id}><div><b>{r.emblem && <Icon name={r.emblem} size={14} />} [{r.tag}] {r.name}</b>{r.description && <p className="muted small">{r.description}</p>}<small className="muted">{r.members}/{config.clan.maxMembers} · {r.points} оч. за неделю</small></div>
              <Btn variant="primary" disabled={working || r.members >= config.clan.maxMembers} onClick={() => op('join', { clanId: r.id }, 'Вы вступили в клан')}>{r.approval ? 'Подать заявку' : 'Вступить'}</Btn></li>
          ))}</ul>
        )}
      </Panel>
    </>
  );
}

function ClanDeskPanel({ clan, refresh }: { clan: ClanInfo; refresh: () => void }) {
  const { notify } = useGame();
  const me = clan.members.find((member) => member.me);
  const [desk, setDesk] = useState<Awaited<ReturnType<typeof operations.clanDesk>>>();
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    if (me?.leader || me?.officer) void operations.clanDesk().then((result) => { if (active) setDesk(result); })
      .catch((e: Error) => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [me?.leader, me?.officer]);
  if (!me?.leader && !me?.officer) return null;
  const send = async (data: Record<string, unknown>) => {
    setWorking(true); setError('');
    try { setDesk(await operations.clanDesk(data)); refresh(); notify('ok', 'Клан обновлён'); }
    catch (e) { setError((e as Error).message); }
    finally { setWorking(false); }
  };
  return <Panel title="Управление кланом" icon="wrench">
    {error && <p className="problem" role="alert">{error}</p>}
    {me.leader && <>
      <form className="operations-form" onSubmit={(e) => {
        e.preventDefault(); const f = new FormData(e.currentTarget);
        void send({ action: 'settings', description: f.get('description'), emblem: f.get('emblem'), approval: f.has('approval') });
      }}>
        <label className="field mail-body">Описание<textarea name="description" rows={3} maxLength={220} defaultValue={clan.description ?? ''} /></label>
        <label className="field">Эмблема<select name="emblem" defaultValue={clan.emblem ?? 'flag'}>
          {[['flag', 'Знамя'], ['star', 'Звезда'], ['shield', 'Щит'], ['power', 'Импульс'], ['radar', 'Радар']].map(([key, name]) => <option value={key} key={key}>{name}</option>)}
        </select></label>
        <label className="season-option"><input name="approval" type="checkbox" defaultChecked={clan.approval} /> Вступление по заявкам</label>
        <Btn type="submit" disabled={working}>Сохранить</Btn>
      </form>
      {clan.members.some((member) => !member.leader && member.gameId) && <details>
        <summary>Офицеры</summary>
        <ul>{clan.members.filter((member) => !member.leader && member.gameId).map((member) => <li className="friend-row" key={member.gameId}>
          <b>{member.nickname}</b><Btn variant="ghost" disabled={working} onClick={() => send({ action: 'role', id: member.gameId, officer: !member.officer })}>{member.officer ? 'Снять роль' : 'Назначить офицером'}</Btn>
        </li>)}</ul>
      </details>}
    </>}
    <h4>Заявки на вступление</h4>
    {desk && desk.incoming.length === 0 && <p className="muted">Входящих заявок нет.</p>}
    <ul>{desk?.incoming.map((row) => <li className="friend-row" key={row.id}><b>{row.nickname} · ур. {row.level}</b>
      <div className="friend-actions">
        <Btn variant="amber" disabled={working} onClick={() => send({ action: 'accept', id: row.id })}>Принять</Btn>
        <Btn variant="ghost" disabled={working} onClick={() => send({ action: 'reject', id: row.id })}>Отклонить</Btn>
      </div>
    </li>)}</ul>
  </Panel>;
}
