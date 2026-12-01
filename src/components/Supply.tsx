import { useGame } from '../state/GameProvider';
import { Btn, CostList, Modal, ResIcon } from './ui';
import { costEntries, duration } from '../lib/format';

export function Supply({ onClose }: { onClose: () => void }) {
  const { config, view, now, act, busy } = useGame();
  return <Modal open onClose={onClose} title="Магазин снабжения">
    <p className="muted small">Расчёт в игровых кредитах. Следующие поставки через {duration(Math.max(0, (view.questsResetAt - now()) / 1000))}.</p>
    <ul className="supply-list">
      {config.supplies.map((offer) => {
        const left = offer.limit - (view.supplies[offer.id] || 0);
        const fits = costEntries(offer.reward).every(([key, amount]) =>
          key !== 'credits' && key !== 'science' ? view.resources[key] + amount <= view.caps[key] : true);
        return <li key={offer.id}>
          <div><b>{offer.title}</b><ul className="reward-list small">{costEntries(offer.reward).map(([key, amount]) => <li key={key}><ResIcon k={key} />{amount}</li>)}</ul>
            <p className="muted small">{!fits ? 'Не хватает места на складе' : `Осталось сегодня: ${left}`}</p>
          </div>
          <div><CostList cost={{ credits: offer.price }} have={view.resources} />
            <Btn variant="amber" disabled={busy || left < 1 || !fits || view.resources.credits < offer.price}
              onClick={() => act('supply/buy', { offerId: offer.id }, 'Груз принят на склад')}>Обменять</Btn>
          </div>
        </li>;
      })}
    </ul>
  </Modal>;
}
