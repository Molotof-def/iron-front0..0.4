import { useEffect, useState } from 'react';
import { api } from '../api/client';
import type { BattleReplay, ReplayUnit } from '../types';
import { Bar, Btn, Modal } from './ui';

const actions: Record<string, string> = {
  attack: 'Атака', overdrive: 'Залп', aim: 'Прицел', guard: 'Защита', repair: 'Ремонт',
  kit: 'Ремкомплект', smoke: 'Дым', boost: 'Ускоритель', retreat: 'Отступление',
};

export function BattleReplayDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const [record, setRecord] = useState<BattleReplay>();
  const [error, setError] = useState('');
  const [index, setIndex] = useState(0);
  useEffect(() => {
    let current = true;
    api.replay(id).then((value) => { if (current) setRecord(value); })
      .catch((cause: Error) => { if (current) setError(cause.message); });
    return () => { current = false; };
  }, [id]);
  const frame = record?.frames[index];

  return <Modal open title="Чёрный ящик" onClose={onClose}>
    {error ? <p className="problem" role="alert">{error}</p> : !record || !frame ? <p role="status">Загружаем запись…</p> : <>
      <div className="replay-title"><h2>{record.title}</h2><p aria-live="polite">
        Ход {frame.turn}{frame.wave ? ` · волна ${frame.wave}` : ''} · {frame.action ? actions[frame.action] ?? frame.action : 'Начало записи'}
      </p></div>
      <div className="replay-navigation">
        <Btn disabled={index === 0} onClick={() => setIndex(index - 1)}>Назад</Btn>
        <label>Шаг {index + 1} из {record.frames.length}
          <input type="range" min={0} max={record.frames.length - 1} value={index} onChange={(event) => setIndex(event.target.valueAsNumber)} />
        </label>
        <Btn disabled={index === record.frames.length - 1} onClick={() => setIndex(index + 1)}>Дальше</Btn>
      </div>
      <div className="replay-forces">
        <ReplayRoster title="Отряд" units={frame.squad} />
        <ReplayRoster title="Соперники" units={frame.enemies} />
      </div>
      {frame.log.length > 0 && <ul className="replay-notes">{frame.log.map((line, i) => <li key={i}>{line}</li>)}</ul>}
    </>}
  </Modal>;
}

function ReplayRoster({ title, units }: { title: string; units: ReplayUnit[] }) {
  return <section>
    <h3>{title}</h3>
    <ul>{units.map((unit, index) => <li key={`${unit.tankId}-${index}`}>
      <b>{unit.name}</b>
      <Bar value={unit.hp} max={unit.maxHp} label={`Прочность · ${unit.name}`} />
      <small>{unit.hp}/{unit.maxHp} · заряд {unit.energy}</small>
    </li>)}</ul>
  </section>;
}
