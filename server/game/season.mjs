import { passPeriod } from './data.mjs';

export const DAY = 86_400_000;

export function scheduledPeriod(now, row) {
  if (!row) return passPeriod(now);
  if (+row.ends_at > now) return {
    season: `custom-${row.id}`, title: row.title, endsAt: +row.ends_at, rewards: row.rewards,
  };
  // После пользовательского сезона 30-дневные циклы продолжаются с даты его окончания.
  const cycle = Math.floor((now - +row.ends_at) / (30 * DAY)) + 1;
  return { season: `after-${row.id}-${cycle}`, title: `Оперативный цикл №${cycle}`, endsAt: +row.ends_at + cycle * 30 * DAY };
}

export async function activeSeason(db, now) {
  const { rows: [row] } = await db.query(
    'SELECT * FROM iron_seasons WHERE starts_at <= $1 ORDER BY starts_at DESC LIMIT 1', [new Date(now)]
  );
  return scheduledPeriod(now, row);
}
