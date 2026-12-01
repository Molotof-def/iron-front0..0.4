import { useEffect, useState } from 'react';
import { operations } from '../api/operations';
import type { Broadcast } from '../api/operations';
import { useGame } from '../state/GameProvider';
import { Btn, Panel } from './ui';

export function MailPanel() {
  const { config, notify, refresh } = useGame();
  const [rows, setRows] = useState<Broadcast[]>();
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let active = true;
    void operations.mail().then((data) => { if (active) setRows(data.rows); })
      .catch((error: Error) => { if (active) setProblem(error.message); });
    return () => { active = false; };
  }, []);
  const label: Record<string, string> = { credits: 'Кредиты', steel: 'Сталь', scrap: 'Металлолом', fuel: 'Топливо', science: 'Научные данные',
    xp: 'Опыт командира', seasonXp: 'Сезонный опыт', tank: 'Танк', cosmetic: 'Косметика', avatar: 'Аватар', frame: 'Рамка', title: 'Титул' };
  const display = (kind: string, value: string | number) => kind === 'tank' ? config.tanks.find((t) => t.id === value)?.name
    : kind === 'cosmetic' ? [...config.camos, ...config.emblems].find((c) => c.id === value)?.name : kind === 'avatar' || kind === 'frame' || kind === 'title' ? config.profileStyle[kind].find((c) => c.id === value)?.name : value;
  return <Panel title="Почта и новости" icon="bell">
    {problem && <p className="problem" role="alert">{problem}</p>}
    {!rows && !problem && <p role="status">Загружаем почту…</p>}
    {rows?.length === 0 && <p className="muted">Новых сообщений пока нет.</p>}
    <ul className="mail-list">{rows?.map((row) => <li key={row.id}>
      <details>
        <summary><b>{row.title}</b><small>{row.kind === 'news' ? 'Новости' : 'Объявление'} · {new Date(row.created_at).toLocaleDateString('ru-RU')}{row.reward && !row.claimed ? ' · Награда' : ''}</small></summary>
        <p>{row.body}</p>
        {row.reward && <>
          <ul>{Object.entries(row.reward).map(([k, v]) => <li key={k}>{label[k]} · {display(k, v)}</li>)}</ul>
          <Btn variant="amber" disabled={busy || row.claimed} onClick={() => {
            setBusy(true);
            void operations.mail(row.id).then(async (result) => { setRows(result.rows); notify('ok', 'Награда из почты получена'); await refresh(); })
              .catch((e: Error) => notify('err', e.message)).finally(() => setBusy(false));
          }}>{row.claimed ? 'Получено' : 'Забрать награду'}</Btn>
        </>}
      </details>
    </li>)}</ul>
  </Panel>;
}

export function FeedbackPanel() {
  const { notify } = useGame();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  return <Panel title="Обратная связь" icon="info">
    <form className="operations-form" onSubmit={(event) => {
      event.preventDefault(); setBusy(true);
      void operations.feedback(message.trim()).then(() => { setMessage(''); notify('ok', 'Сообщение передано команде игры'); })
        .catch((e: Error) => notify('err', e.message)).finally(() => setBusy(false));
    }}>
      <label className="field">Описание проблемы или предложение<textarea value={message} minLength={10} maxLength={1500} rows={4} required onChange={(e) => setMessage(e.target.value)} /></label>
      <Btn type="submit" disabled={busy || message.trim().length < 10}>Отправить</Btn>
    </form>
  </Panel>;
}
