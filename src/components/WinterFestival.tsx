import { useState } from 'react';
import { useGame } from '../state/GameProvider';
import { useNav } from '../state/nav';
import { costEntries, duration, num, RES_LABEL } from '../lib/format';
import type { Cost, FestivalContract, FestivalView } from '../types';
import { Icon } from './Icon';
import { Bar, Btn, ResIcon } from './ui';

const shortDate = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', timeZone: 'UTC' });
const symbols = [
  { icon: 'star', name: 'Звезда' },
  { icon: 'shield', name: 'Щит' },
  { icon: 'flag', name: 'Флаг' },
  { icon: 'radar', name: 'Радар' },
] as const;
const formats = {
  collect: ['base', null, 'В штаб'],
  build: ['build', null, 'К строительству'],
  research: ['research', null, 'В лабораторию'],
  quests: ['quests', 'daily', 'К заданиям'],
  waves: ['battle', 'raid', 'К рейдам'],
  wins: ['battle', null, 'К операциям'],
} as const;

export function winterDates(festival: FestivalView) {
  return `${shortDate.format(festival.startsAt)} — ${shortDate.format(festival.endsAt - 1)}`;
}

function WinterReward({ reward }: { reward: Cost }) {
  return <ul className="winter-reward" aria-label="Ресурсы в награду">
    {costEntries(reward).map(([key, amount]) => <li key={key} aria-label={`${RES_LABEL[key]}: ${num(amount)}`}>
      <ResIcon k={key} size={15} />{num(amount)}
    </li>)}
  </ul>;
}

export function WinterFestival() {
  const { view, act, busy, now } = useGame();
  const event = view.festival;
  const [chapter, setChapter] = useState(() => [...event.contracts].reverse().find((item) => item.startsAt <= view.serverTime)?.chapter ?? event.contracts[0].chapter);
  const chapters = [...new Set(event.contracts.map((item) => item.chapter))];
  const claiming = event.phase === 'active' || event.phase === 'claim';
  const nextAt = event.phase === 'upcoming' ? event.startsAt : event.phase === 'active' ? event.endsAt : event.claimUntil;
  const jumpTo = (id: string) => {
    const target = document.getElementById(id);
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: 'start' });
  };
  const timing = event.phase === 'archive' ? 'Архив фестиваля' : `${{ upcoming: 'До открытия', active: 'До конца фестиваля', claim: 'До конца выдачи наград' }[event.phase]} · ${duration((nextAt - now()) / 1000)}`;

  return <section className="winter" aria-label={event.title}>
    <header className="winter-hero">
      <div>
        <p>{winterDates(event)}</p>
        <h1>{event.title}</h1>
        <span><Icon name="clock" size={16} />{timing}</span>
        {event.phase === 'active' && <nav className="winter-fast" aria-label="Быстрый доступ к фестивалю">
          <button type="button" onClick={() => jumpTo('winter-beacon')}><Icon name="radar" size={16} /> Маяк</button>
          <button type="button" onClick={() => jumpTo('winter-parcels')}><Icon name="trophy" size={16} /> Посылки</button>
        </nav>}
      </div>
    </header>

    <div className="winter-body">
      <div>
        <section className="winter-sheet" aria-labelledby="winter-contracts">
          <div className="winter-heading">
            <h2 id="winter-contracts">Контракты</h2>
            <b>{event.completed}/{event.contracts.length}</b>
          </div>
          <div className="winter-chapters" role="group" aria-label="Главы фестиваля">
            {chapters.map((name) => {
              const tasks = event.contracts.filter((item) => item.chapter === name);
              return <button key={name} type="button" aria-pressed={name === chapter} onClick={() => setChapter(name)}>
                <span>{name}</span><small>{tasks[0].startsAt > view.serverTime ? shortDate.format(tasks[0].startsAt) : `${tasks.filter((item) => item.claimed).length}/${tasks.length}`}</small>
              </button>;
            })}
          </div>
          <ul className="winter-list">
            {event.contracts.filter((item) => item.chapter === chapter).map((item) => <Contract key={item.id} item={item} />)}
          </ul>
        </section>

        <section className="winter-sheet" aria-labelledby="winter-rewards">
          <div className="winter-heading"><h2 id="winter-rewards">Коллекция фестиваля</h2><Icon name="trophy" size={20} /></div>
          <ul className="winter-list">{event.milestones.map((item) => {
            const ready = claiming && event.completed >= item.goal && !item.claimed;
            return <li className="winter-row" data-claimed={item.claimed} key={item.id}>
              <div><h3>{item.name}</h3><p>{item.goal} контрактов с полученной наградой</p><WinterReward reward={item.reward} /></div>
              {item.claimed ? <span className="winter-state">Получено</span> : ready
                ? <Btn variant="amber" icon="trophy" disabled={busy} onClick={() => act('festival/claim', { rewardId: item.id }, 'Коллекционная награда получена')}>Забрать</Btn>
                : <span className="winter-state">{Math.min(event.completed, item.goal)}/{item.goal}</span>}
            </li>;
          })}</ul>
        </section>
      </div>

      <aside className="winter-side">
        {event.phase === 'active' && <Beacon key={event.beacon.day} beacon={event.beacon} />}
        <section className="winter-sheet" aria-labelledby="winter-parcels">
          <div className="winter-heading"><h2 id="winter-parcels" tabIndex={-1}>Праздничные посылки</h2><b>{event.parcels.claimed}/{event.parcels.rewards.length}</b></div>
          <p>Одна посылка в сутки. Пропущенный день не обнуляет прогресс.</p>
          <ol className="winter-steps" aria-label="Полученные посылки">{event.parcels.rewards.map((_, index) =>
            <li key={index} data-done={index < event.parcels.claimed} aria-label={`Посылка ${index + 1}${index < event.parcels.claimed ? ' получена' : ''}`}>
              {index < event.parcels.claimed ? <Icon name="check" size={15} /> : index + 1}
            </li>)}</ol>
          {event.parcels.rewards[event.parcels.claimed] && <>
            <WinterReward reward={event.parcels.rewards[event.parcels.claimed]} />
            {event.phase === 'active' && <Btn variant="amber" block icon="trophy" disabled={busy || event.parcels.claimedToday}
              onClick={() => act('festival/parcel', {}, 'Посылка получена')}>{event.parcels.claimedToday ? 'Следующая посылка завтра' : 'Забрать посылку'}</Btn>}
          </>}
        </section>
        {event.phase === 'claim' && <p className="winter-note">Контракты завершились. Заработанные награды можно получить до {shortDate.format(event.claimUntil)} (UTC).</p>}
      </aside>
    </div>
  </section>;
}

function Contract({ item }: { item: FestivalContract }) {
  const { view, act, busy } = useGame();
  const { go } = useNav();
  const phase = view.festival.phase;
  const opened = item.startsAt <= view.serverTime;
  const ready = opened && item.progress >= item.goal && !item.claimed && (phase === 'active' || phase === 'claim');
  const link = formats[item.metric as keyof typeof formats];
  return <li className="winter-row" data-claimed={item.claimed}>
    <div>
      <h3>{item.name}</h3><p>{item.description}</p><WinterReward reward={item.reward} />
    </div>
    <div className="winter-row-actions">
      <span className="winter-state">{item.claimed ? 'Получено' : opened ? `${item.progress}/${item.goal}` : shortDate.format(item.startsAt)}</span>
      {opened && !item.claimed && <Bar value={item.progress} max={item.goal} tone={ready ? 'amber' : 'olive'} label={item.name} />}
      {ready && <Btn variant="amber" disabled={busy} onClick={() => act('festival/claim', { rewardId: item.id }, 'Награда контракта получена')}>Забрать</Btn>}
      {!ready && !item.claimed && opened && phase === 'active' && link && <Btn variant="ghost" onClick={() => go(link[0], link[1])}>{link[2]}</Btn>}
    </div>
  </li>;
}

function Beacon({ beacon }: { beacon: FestivalView['beacon'] }) {
  const { act, busy } = useGame();
  const [values, setValues] = useState([beacon.first, 0, 0]);
  const [feedback, setFeedback] = useState('');
  return <section className="winter-sheet winter-beacon" aria-labelledby="winter-beacon">
    <div className="winter-heading"><h2 id="winter-beacon" tabIndex={-1}>Сигнальный маяк</h2><Icon name="radar" size={23} /></div>
    {beacon.solved ? <p className="winter-solved"><Icon name="check" size={17} /> Маяк зажжён. Новый сигнал завтра.</p> : <>
      <p>Начните с первого символа. Каждый следующий диск сместите от предыдущего на указанное число шагов.</p>
      <ol className="winter-symbols" aria-label="Порядок символов по кругу">
        {symbols.map((symbol) => <li key={symbol.name} title={symbol.name}><Icon name={symbol.icon} size={19} /><span>{symbol.name}</span></li>)}
      </ol>
      <div className="winter-dials">
        {values.map((value, index) => {
          const symbol = symbols[value];
          const rotate = () => {
            setFeedback('');
            setValues((old) => old.map((entry, pos) => pos === index ? (entry + 1) % symbols.length : entry));
          };
          return <div key={index}>
            <span>{index === 0 ? 'Старт' : `+${beacon.offsets[index - 1]} шага`}</span>
            {index === 0 ? <span className="winter-dial" aria-label={symbol.name}><Icon name={symbol.icon} size={24} /></span>
              : <button className="winter-dial" type="button" onClick={rotate} aria-label={`Диск ${index + 1}, ${symbol.name}. Повернуть`}><Icon name={symbol.icon} size={24} /></button>}
          </div>;
        })}
      </div>
      {feedback && <p className="winter-note" role="status">{feedback}</p>}
      <WinterReward reward={{ credits: 60, science: 12 }} />
      <Btn variant="amber" block icon="power" disabled={busy} onClick={async () => {
        const result = await act('festival/beacon', { day: beacon.day, symbols: values }, 'Маяк зажжён');
        setFeedback(result ? '' : 'Проверьте смещения. Диски продолжают отсчёт с начала круга после радара.');
      }}>Зажечь маяк</Btn>
    </>}
  </section>;
}

export function WinterCalendar({ open }: { open: () => void }) {
  const { view } = useGame();
  const event = view.festival;
  const chapters = event.contracts.filter((item, index, list) => list.findIndex((other) => other.chapter === item.chapter) === index);

  return <section className="winter-sheet" aria-labelledby="winter-calendar">
    <div className="winter-heading"><h2 id="winter-calendar">{event.title}</h2><span>{winterDates(event)}</span></div>
    <ol className="winter-calendar">
      {chapters.map((item) => <li key={item.chapter}><time dateTime={new Date(item.startsAt).toISOString()}>{shortDate.format(item.startsAt)}</time><strong>{item.chapter}</strong></li>)}
      <li><time dateTime={new Date(event.claimUntil).toISOString()}>{shortDate.format(event.claimUntil)}</time><strong>Закрытие выдачи наград (UTC)</strong></li>
    </ol>
    <Btn variant="ghost" icon="arrow" onClick={open}>К фестивалю</Btn>
  </section>;
}
