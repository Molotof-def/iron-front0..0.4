import { useEffect, useState } from 'react';
import { operations } from '../api/operations';
import type { Friend } from '../api/operations';
import { useGame } from '../state/GameProvider';
import { tg } from '../lib/telegram';
import { Btn, Panel } from './ui';

export function FriendsPanel() {
  const { config, view, notify } = useGame();
  const [data, setData] = useState<{ id: string; friends: Friend[] }>();
  const invite = tg()?.initDataUnsafe?.start_param?.match(/^friend_(\d{1,16})$/);
  const [id, setId] = useState(invite?.[1] || '');
  const [found, setFound] = useState<Friend>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    const load = () => { void operations.friends().then((result) => { if (active) setData(result); }).catch((e: Error) => { if (active) setError(e.message); }); };
    load();
    const timer = window.setInterval(load, 30_000);
    return () => { active = false; window.clearInterval(timer); };
  }, []);
  const perform = async (action: string, target: string) => {
    setBusy(true); setError('');
    try { setData(await operations.friend(action, target)); setFound(undefined); }
    catch (e) { setError((e as Error).message); }
    finally { setBusy(false); }
  };
  const bot = view.referral.link?.match(/^https:\/\/t\.me\/([A-Za-z0-9_]+)/)?.[1];
  const link = bot && data ? `https://t.me/${bot}?startapp=friend_${data.id}` : null;
  return <Panel title="Друзья" icon="profile">
    {error && <p className="problem" role="alert">{error}</p>}
    {data && <>
      <p className="muted">Ваш игровой ID <strong>{data.id}</strong></p>
      {link && <a className="link" href={link} onClick={(event) => {
        if (tg()?.openTelegramLink) { event.preventDefault(); tg()?.openTelegramLink?.(`https://t.me/share/url?url=${encodeURIComponent(link)}`); }
      }}>Пригласить через Telegram</a>}
      <form className="operations-form" onSubmit={(event) => {
        event.preventDefault(); setError(''); setFound(undefined); setBusy(true);
        void operations.findFriend(id.trim()).then((r) => setFound(r.player)).catch((e: Error) => setError(e.message)).finally(() => setBusy(false));
      }}>
        <label className="field">Игровой ID друга<input value={id} onChange={(event) => { setId(event.target.value); setFound(undefined); }} inputMode="numeric" maxLength={16} required /></label>
        <Btn type="submit" disabled={busy}>Найти игрока</Btn>
      </form>
      {found && <div className="friend-row"><b>{found.nickname} · ур. {found.level}</b>
        {found.id !== data.id && !data.friends.some((f) => f.id === found.id) && <Btn disabled={busy} onClick={() => perform('request', found.id)}>Отправить заявку</Btn>}
      </div>}
      {data.friends.length === 0 && <p className="muted small">Заявок и друзей пока нет.</p>}
      <ul className="friends-list">{data.friends.map((friend) =>
        <li key={friend.id} className="friend-row">
          <div><b>{friend.nickname}</b><div className="small muted">
            {friend.accepted ? `${friend.online ? 'В сети' : 'Не в сети'} · ур. ${friend.level} · побед ${friend.wins}` : friend.outgoing ? 'Заявка отправлена' : 'Входящая заявка'}
          </div></div>
          <div className="friend-actions">
            {friend.accepted && <Btn variant="ghost" disabled={busy} onClick={() => {
              setBusy(true);
              void operations.coopAction('invite', friend.id).then(() => notify('ok', 'Приглашение в кооператив отправлено')).catch((e: Error) => notify('err', e.message)).finally(() => setBusy(false));
            }}>Пригласить в бой</Btn>}
            {!friend.accepted && !friend.outgoing && <Btn variant="amber" disabled={busy} onClick={() => perform('accept', friend.id)}>Принять</Btn>}
            <Btn variant="ghost" disabled={busy} onClick={() => perform('remove', friend.id)}>{friend.accepted ? 'Удалить' : friend.outgoing ? 'Отозвать' : 'Отклонить'}</Btn>
          </div>
          {friend.collection && <details><summary>Коллекция · {friend.collection.length}</summary><p>{friend.collection.map((id) => config.tanks.find((t) => t.id === id)?.name).filter(Boolean).join(', ')}</p></details>}
        </li>)}</ul>
    </>}
    {!data && !error && <p role="status">Загружаем список…</p>}
  </Panel>;
}

export function PromoPanel() {
  const { notify, refresh } = useGame();
  const [code, setCode] = useState('');
  const [pending, setPending] = useState(false);
  return <Panel title="Промокод" icon="star">
    <form className="operations-form" onSubmit={(e) => {
      e.preventDefault(); setPending(true);
      void operations.redeem(code.trim()).then(async () => { setCode(''); notify('ok', 'Промокод активирован'); await refresh(); }).catch((error: Error) => notify('err', error.message)).finally(() => setPending(false));
    }}>
      <label className="field">Код<input value={code} onChange={(e) => setCode(e.target.value)} autoCapitalize="characters" maxLength={32} required /></label>
      <Btn variant="amber" type="submit" disabled={pending || code.trim().length < 4}>Активировать</Btn>
    </form>
  </Panel>;
}
