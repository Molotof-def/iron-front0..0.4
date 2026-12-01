import { Icon } from './Icon';
import { duration } from '../lib/format';

export interface DispatchJob {
  key: string;
  icon: string;
  title: string;
  q: { startedAt: number; endsAt: number };
  go: () => void;
}

export function DispatchDesk({ jobs, now, slots }: {
  jobs: DispatchJob[]; now: number; slots: { title: string; active: number; total: number }[];
}) {
  const horizon = Math.max(1000, ...jobs.map(({ q }) => q.endsAt - now));
  return <section className="dispatch" aria-labelledby="dispatch-title">
    <header className="dispatch-head">
      <h2 id="dispatch-title">Диспетчерский стол</h2>
      <span>{jobs.length ? `Ближайшее завершение · ${duration((jobs[0].q.endsAt - now) / 1000)}` : 'Все очереди свободны'}</span>
    </header>
    {jobs.length ? <>
      <div className="dispatch-scale" aria-hidden="true"><span>Сейчас</span><span>+{duration(horizon / 2000)}</span><span>+{duration(horizon / 1000)}</span></div>
      <ul className="dispatch-rows">
        {jobs.map(({ key, icon, title, q, go }) => {
          const left = Math.max(0, q.endsAt - now);
          return <li key={key}>
            <button onClick={go} aria-label={`${title}, осталось ${duration(left / 1000)}`}>
              <span className="dispatch-name"><Icon name={icon} size={17} />{title}</span>
              <span className="dispatch-track" aria-hidden="true"><i style={{ width: `${100 * left / horizon}%` }} /></span>
              <small>{duration(left / 1000)}</small><Icon name="arrow" size={15} />
            </button>
          </li>;
        })}
      </ul>
    </> : <p className="dispatch-empty">Здесь появятся сроки стройки, исследований и выпуска техники.</p>}
    <dl className="dispatch-slots">
      {slots.map(({ title, active, total }) => <div key={title}><dt>{title}</dt><dd>{active}/{total}</dd></div>)}
    </dl>
  </section>;
}
