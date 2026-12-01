import { weekIndex, weekEndsAt, MISSION_BY_ID } from './game/data.mjs';

const featured = ['sector_0', 'sector_1', 'sector_5', 'sector_2', 'sector_6'];
export const tournamentMission = (now) => {
  const index = weekIndex(now);
  return featured[((index % featured.length) + featured.length) % featured.length];
};

export async function tournamentView(pool, now) {
  const endsAt = weekEndsAt(now);
  const mission = MISSION_BY_ID[tournamentMission(now)];
  const { rows } = await pool.query(`
    SELECT p.nickname, best.turns
    FROM (
      SELECT DISTINCT ON (telegram_id) telegram_id, (payload->>'turns')::int AS turns, created_at
      FROM iron_events
      WHERE action = 'tournament_win' AND payload->>'mission' = $1 AND created_at >= $2 AND created_at < $3
      ORDER BY telegram_id, (payload->>'turns')::int, created_at
    ) best JOIN iron_players p USING (telegram_id)
    ORDER BY best.turns, best.created_at, best.telegram_id LIMIT 30`, [mission.id, new Date(endsAt - 7 * 86400000), new Date(endsAt)]);
  return { mission: { id: mission.id, name: mission.name }, endsAt, rows };
}
