import { tournamentView } from './tournament.mjs';
import { activeSeason, DAY } from './game/season.mjs';
import { createCoop } from './coop.mjs';
import { GameError, addPassXp, grantProfileReward, commanderLevel, giveReward, grantTank, pushEvent, settle } from './game/engine.mjs';
import { CLAN, CAMOS, PROFILE_STYLE, EMBLEMS, RESOURCES, TANK_BY_ID, xpForLevel } from './game/data.mjs';

const deny = (status, message, code = 'invalid_operation') => { throw new GameError(code, message, status); };
const ok = (body = {}) => ({ status: 200, body: { ok: true, ...body } });
const numberId = (value) => typeof value === 'string' && /^-?[1-9]\d{0,15}$/.test(value);
const promoCode = (value) => typeof value === 'string' && /^[A-Z0-9_-]{4,32}$/.test(value.trim().toUpperCase()) ? value.trim().toUpperCase() : null;
const currencies = [...RESOURCES, 'xp', 'seasonXp'];
const cosmetics = [...CAMOS, ...EMBLEMS];

function checkedReward(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) deny(400, 'Укажите награду.');
  const result = {};
  for (const [key, amount] of Object.entries(value)) {
    if (currencies.includes(key) && Number.isSafeInteger(amount) && amount >= 1 && amount <= (key === 'seasonXp' ? 10000 : 1000000)) result[key] = amount;
    else if (key === 'tank' && typeof amount === 'string' && Object.hasOwn(TANK_BY_ID, amount)) result[key] = amount;
    else if (key === 'cosmetic' && cosmetics.some((c) => c.id === amount)) result[key] = amount;
    else if (Object.hasOwn(PROFILE_STYLE, key) && PROFILE_STYLE[key].some((item) => item.id === amount)) result[key] = amount;
    else deny(400, 'Недопустимый вид или значение награды.');
  }
  if (!Object.keys(result).length) deny(400, 'Укажите хотя бы одну награду.');
  return result;
}

function applyReward(state, reward, now) {
  giveReward(state, reward, now);
  if (reward.seasonXp) addPassXp(state, reward.seasonXp);
  if (reward.tank) grantTank(state, reward.tank, now);
  grantProfileReward(state, reward);
  if (reward.cosmetic) {
    state.grantedCosmetics ??= [];
    if (!state.grantedCosmetics.includes(reward.cosmetic)) state.grantedCosmetics.push(reward.cosmetic);
  }
}

export function createOperations({ pool, store, ensureDatabase, schemaLevel, authenticate, adminIds, limiter }) {
  const available = async () => {
    if (!pool) deny(503, 'Для этого раздела требуется PostgreSQL.');
    await ensureDatabase();
    if (schemaLevel() < 6) deny(503, 'Обновление базы ещё не завершено.');
  };
  const transaction = async (fn) => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally { client.release(); }
  };
  const audit = (client, actor, action, details) => client.query(
    'INSERT INTO iron_admin_audit(actor, action, details) VALUES ($1,$2,$3)', [actor, action, details]
  );
  const guard = async (user) => {
    if (!pool) return;
    await ensureDatabase();
    if (schemaLevel() < 6 || adminIds.has(user.id)) return;
    const { rows: [mode] } = await pool.query(`
      SELECT (SELECT value FROM iron_runtime WHERE key = 'maintenance') AS maintenance,
        EXISTS(SELECT 1 FROM iron_player_restrictions WHERE player = $1 AND blocked) AS blocked`, [user.id]);
    if (mode.blocked) deny(403, 'Доступ к аккаунту ограничен.', 'account_blocked');
    if (mode.maintenance) deny(503, 'В игре идут технические работы.', 'maintenance');
  };
  const resolvePlayer = async (value, kind = 'game', db = pool) => {
    if (!numberId(value)) deny(400, 'Введите корректный идентификатор.');
    const field = kind === 'telegram' ? 'telegram_id' : 'game_id';
    const { rows: [row] } = await db.query(
      `SELECT telegram_id::text AS telegram, game_id::text AS id, nickname, level, xp, wins, state FROM iron_players WHERE ${field} = $1`, [value]
    );
    if (!row) deny(404, 'Игрок не найден.', 'player_not_found');
    return row;
  };
  const ensurePlayer = (user) => store.transact(user.id, user, async () => ({}));

  async function friends(user, url, method, read) {
    await ensurePlayer(user);
    if (method === 'GET' && url.searchParams.has('id')) {
      const row = await resolvePlayer(url.searchParams.get('id'));
      return ok({ player: { id: row.id, nickname: row.nickname, level: row.level, wins: row.wins, style: row.state.profileStyle || null } });
    }
    if (method === 'POST') {
      const { id, action } = await read();
      const other = await resolvePlayer(id);
      if (other.telegram === user.id) deny(400, 'Укажите ID другого игрока.');
      const args = [user.id, other.telegram];
      const key = 'low_id = LEAST($1::bigint,$2::bigint) AND high_id = GREATEST($1::bigint,$2::bigint)';
      let result;
      if (action === 'request') {
        result = await pool.query(`INSERT INTO iron_friends(low_id, high_id, sender)
          VALUES (LEAST($1::bigint,$2::bigint),GREATEST($1::bigint,$2::bigint),$1) ON CONFLICT DO NOTHING`, args);
      } else if (action === 'accept') {
        result = await pool.query(`UPDATE iron_friends SET accepted = TRUE WHERE ${key} AND NOT accepted AND sender = $2`, args);
      } else if (action === 'remove') {
        result = await pool.query(`DELETE FROM iron_friends WHERE ${key}`, args);
      } else deny(400, 'Неизвестное действие.');
      if (!result.rowCount) deny(409, 'Состояние заявки изменилось. Обновите список.');
    } else if (method !== 'GET') deny(405, 'Метод не поддерживается.');
    const [{ rows }, { rows: [me] }] = await Promise.all([
      pool.query(`SELECT p.game_id::text AS id, p.nickname, p.level, p.wins, f.accepted,
          f.sender = $1 AS outgoing,
          CASE WHEN f.accepted THEN (p.state->'notify'->>'lastSeen')::bigint > $2 ELSE NULL END AS online,
          CASE WHEN f.accepted THEN p.state->'profileStyle' ELSE NULL END AS style,
          CASE WHEN f.accepted THEN ARRAY(SELECT jsonb_object_keys(p.state->'tanks')) ELSE NULL END AS collection
        FROM iron_friends f JOIN iron_players p ON p.telegram_id = CASE WHEN f.low_id = $1 THEN f.high_id ELSE f.low_id END
        WHERE f.low_id = $1 OR f.high_id = $1
        ORDER BY f.accepted DESC, p.wins DESC, p.game_id
        LIMIT 200`, [user.id, Date.now() - 150000]),
      pool.query('SELECT game_id::text AS id FROM iron_players WHERE telegram_id = $1', [user.id]),
    ]);
    return ok({ id: me.id, friends: rows });
  }

  async function redeem(user, read) {
    const code = promoCode((await read()).code);
    if (!code) deny(400, 'Введите промокод.');
    await store.transact(user.id, user, async (state, client) => {
      const { rows: [promo] } = await client.query('SELECT * FROM iron_promos WHERE code = $1 FOR UPDATE', [code]);
      const now = Date.now();
      if (!promo?.enabled || now < +promo.starts_at || now >= +promo.ends_at || (promo.target && promo.target !== user.id)) deny(404, 'Промокод недоступен.');
      settle(state, now);
      if (commanderLevel(state) < promo.min_level) deny(400, 'Требуется более высокий уровень командира.');
      const { rows: [claims] } = await client.query('SELECT COUNT(*)::int AS uses, BOOL_OR(player = $2) AS mine FROM iron_promo_claims WHERE code = $1', [code, user.id]);
      if (claims.mine) deny(409, 'Этот промокод уже активирован.', 'promo_already_claimed');
      if (claims.uses >= promo.max_uses) deny(409, 'Лимит активаций исчерпан.');
      await client.query('INSERT INTO iron_promo_claims(code, player) VALUES ($1,$2)', [code, user.id]);
      applyReward(state, promo.reward, now);
      pushEvent(state, 'reward', 'Получена награда за промокод.', now);
      return { state };
    });
    return ok();
  }

  async function clanDesk(user, req, read) {
    const member = (await pool.query('SELECT clan_id FROM iron_clan_members WHERE telegram_id=$1', [user.id])).rows[0];
    if (!member) {
      if (req.method !== 'GET') deny(403, 'Управление доступно участникам клана.');
      const { rows } = await pool.query(`SELECT a.clan_id::text AS id, c.name, c.tag FROM iron_clan_applications a
        JOIN iron_clans c ON c.id=a.clan_id WHERE a.player=$1 ORDER BY a.created_at`, [user.id]);
      return ok({ outgoing: rows, incoming: [] });
    }
    const clanId = member.clan_id;
    if (req.method === 'POST') {
      const body = await read();
      await transaction(async (client) => {
        const { rows: [clan] } = await client.query('SELECT leader FROM iron_clans WHERE id=$1 FOR UPDATE', [clanId]);
        const { rows: [me] } = await client.query('SELECT officer FROM iron_clan_members WHERE clan_id=$1 AND telegram_id=$2', [clanId, user.id]);
        if (!clan || !me) deny(403, 'Этот клан больше недоступен.');
        const leader = clan.leader === user.id;
        const emblemNames = ['flag', 'star', 'shield', 'power', 'radar'];
        if (body.action === 'settings') {
          if (!leader) deny(403, 'Настройки меняет только лидер.');
          if (typeof body.description !== 'string' || body.description.trim().length > 220 || !emblemNames.includes(body.emblem) || typeof body.approval !== 'boolean') deny(400, 'Проверьте настройки клана.');
          await client.query('UPDATE iron_clans SET description=$2, emblem=$3, approval=$4 WHERE id=$1', [clanId, body.description.trim(), body.emblem, body.approval]);
          return;
        }
        if (!leader && !me.officer) deny(403, 'Недостаточно прав.');
        const player = await resolvePlayer(body.id, 'game', client);
        if (body.action === 'role') {
          if (!leader || typeof body.officer !== 'boolean' || player.telegram === user.id) deny(403, 'Роли назначает лидер.');
          const updated = await client.query('UPDATE iron_clan_members SET officer=$3 WHERE clan_id=$1 AND telegram_id=$2', [clanId, player.telegram, body.officer]);
          if (!updated.rowCount) deny(404, 'Игрок не состоит в клане.');
          return;
        }
        if (!['accept','reject'].includes(body.action)) deny(400, 'Неизвестное действие.');
        await client.query('SELECT telegram_id FROM iron_players WHERE telegram_id = $1 FOR UPDATE', [player.telegram]);
        const application = await client.query('DELETE FROM iron_clan_applications WHERE clan_id=$1 AND player=$2', [clanId, player.telegram]);
        if (!application.rowCount) deny(404, 'Заявка не найдена.');
        if (body.action === 'reject') return;
        const size = (await client.query('SELECT COUNT(*)::int AS total FROM iron_clan_members WHERE clan_id=$1', [clanId])).rows[0].total;
        if (size >= CLAN.maxMembers) deny(409, 'В клане нет свободных мест.');
        const inserted = await client.query('INSERT INTO iron_clan_members(clan_id,telegram_id) VALUES($1,$2) ON CONFLICT DO NOTHING', [clanId, player.telegram]);
        if (!inserted.rowCount) return;
        await client.query('DELETE FROM iron_clan_applications WHERE player=$1', [player.telegram]);
      });
    } else if (req.method !== 'GET') deny(405, 'Метод не поддерживается.');
    const { rows } = await pool.query(`SELECT p.game_id::text AS id, p.nickname, p.level FROM iron_clan_applications a
      JOIN iron_players p ON p.telegram_id=a.player JOIN iron_clans c ON c.id=a.clan_id
      JOIN iron_clan_members m ON m.clan_id=c.id AND m.telegram_id=$1
      WHERE a.clan_id=$2 AND (m.officer OR c.leader=$1) ORDER BY a.created_at LIMIT 50`, [user.id, clanId]);
    return ok({ outgoing: [], incoming: rows });
  }

  async function mailbox(user, req, read) {
    await ensurePlayer(user);
    if (req.method === 'POST') {
      const body = await read();
      if (!numberId(body.id)) deny(400, 'Некорректное сообщение.');
      await store.transact(user.id, user, async (state, client) => {
        const { rows: [row] } = await client.query('SELECT title, reward FROM iron_broadcasts WHERE id = $1', [body.id]);
        if (!row?.reward) deny(404, 'Награда не найдена.');
        const claim = await client.query('INSERT INTO iron_mail_receipts (player,message) VALUES ($1,$2) ON CONFLICT DO NOTHING', [user.id, body.id]);
        if (!claim.rowCount) deny(409, 'Награда уже получена.');
        const now = Date.now();
        settle(state, now);
        applyReward(state, row.reward, now);
        pushEvent(state, 'reward', `Получена награда из сообщения «${row.title}».`, now);
        return { state };
      });
    } else if (req.method !== 'GET') deny(405, 'Метод не поддерживается.');
    const { rows } = await pool.query(`
      SELECT b.*, COALESCE(r.claimed, FALSE) AS claimed
      FROM iron_broadcasts b LEFT JOIN iron_mail_receipts r ON r.message = b.id AND r.player = $1
      WHERE b.id IN (SELECT id FROM iron_broadcasts ORDER BY id DESC LIMIT 50)
        OR (b.reward IS NOT NULL AND r.message IS NULL)
      ORDER BY (b.reward IS NOT NULL AND r.message IS NULL) DESC, b.id DESC LIMIT 100`, [user.id]);
    return ok({ rows });
  }

  async function feedback(user, read) {
    const { body } = await read();
    const message = typeof body === 'string' ? body.trim() : '';
    if (message.length < 10 || message.length > 1500) deny(400, 'Сообщение должно содержать 10–1500 символов.');
    await store.transact(user.id, user, async (_state, client) => {
      const count = await client.query(`SELECT 1 FROM iron_feedback WHERE player=$1 AND created_at>NOW()-INTERVAL '1 hour' OFFSET 2 LIMIT 1`, [user.id]);
      if (count.rowCount) deny(429, 'За час можно отправить до трёх сообщений.');
      await client.query('INSERT INTO iron_feedback(player,body) VALUES($1,$2)', [user.id, message]);
      return {};
    });
    return ok();
  }

  async function admin(user, route, url, method, read) {
    if (route === 'stats' && method === 'GET') {
      const [stats, { rows: [activity] }, { rows: modes }, { rows: tanks }] = await Promise.all([
        store.adminStats(),
        pool.query(`SELECT
          (SELECT COUNT(*)::int FROM iron_players WHERE telegram_id > 0 AND created_at > NOW() - INTERVAL '1 day') AS new_players,
          (SELECT COUNT(*)::int FROM iron_sessions WHERE player > 0 AND created_at > NOW() - INTERVAL '7 days') AS sessions_week,
          (SELECT COUNT(*)::int FROM iron_events WHERE action = 'match_complete') AS matches,
          (SELECT value FROM iron_runtime WHERE key = 'maintenance') AS maintenance`),
        pool.query(`SELECT payload->>'mode' AS mode, COUNT(*)::int AS total FROM iron_events WHERE action = 'match_complete' GROUP BY 1 ORDER BY 2 DESC`),
        pool.query(`SELECT tank, COUNT(*)::int AS total FROM iron_events, jsonb_array_elements_text(payload->'tanks') AS tank WHERE action = 'match_complete' GROUP BY 1 ORDER BY 2 DESC, 1 LIMIT 10`),
      ]);
      if (stats.players.error) deny(503, 'Сводка временно недоступна.');
      return ok({ players: stats.players, activity, modes, tanks, database: 'Подключена', server: 'Работает' });
    }
    if (route === 'player' && method === 'GET') {
      const row = await resolvePlayer(url.searchParams.get('id'), url.searchParams.get('kind'));
      const { state, ...profile } = row;
      const { rows: [restriction] } = await pool.query('SELECT blocked FROM iron_player_restrictions WHERE player = $1', [row.telegram]);
      return ok({ player: { ...profile, stats: state.stats, resources: state.res, blocked: Boolean(restriction?.blocked) } });
    }
    if (route === 'audit' && method === 'GET') {
      const { rows } = await pool.query('SELECT actor::text, action, details, created_at FROM iron_admin_audit ORDER BY id DESC LIMIT 50');
      return ok({ rows });
    }
    if (route === 'mail' || route === 'feedback') {
      if (schemaLevel() < 10) deny(503, 'Раздел временно недоступен.');
      if (method === 'GET') {
        const { rows } = route === 'mail'
          ? await pool.query('SELECT * FROM iron_broadcasts ORDER BY id DESC LIMIT 50')
          : await pool.query(`SELECT f.id, p.game_id::text AS player, f.body, f.created_at
            FROM iron_feedback f JOIN iron_players p ON p.telegram_id=f.player ORDER BY f.id DESC LIMIT 100`);
        return ok({ rows });
      }
      if (route !== 'mail' || method !== 'POST') deny(405, 'Метод не поддерживается.');
      const body = await read();
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      const message = typeof body.body === 'string' ? body.body.trim() : '';
      if (!['notice', 'news'].includes(body.kind) || title.length < 3 || title.length > 80 || message.length < 10 || message.length > 2000) deny(400, 'Проверьте тип сообщения, заголовок и текст.');
      const reward = body.reward ? checkedReward(body.reward) : null;
      await transaction(async (client) => {
        const { rows: [created] } = await client.query('INSERT INTO iron_broadcasts(kind,title,body,reward) VALUES ($1,$2,$3,$4) RETURNING id', [body.kind, title, message, reward]);
        await audit(client, user.id, 'mail_publish', { id: created.id, title, reward });
      });
      return ok();
    }
    if (route === 'seasons') {
      if (schemaLevel() < 8) deny(503, 'Управление сезонами временно недоступно.');
      if (method === 'GET') {
        const { rows } = await pool.query('SELECT * FROM iron_seasons ORDER BY starts_at DESC LIMIT 50');
        return ok({ rows, active: await activeSeason(pool, Date.now()) });
      }
      if (method !== 'POST') deny(405, 'Метод не поддерживается.');
      const body = await read();
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      const duration = body.days;
      if (title.length < 3 || title.length > 60 || !Number.isSafeInteger(duration) || duration < 14 || duration > 90) deny(400, 'Название должно содержать 3–60 символов, длительность — 14–90 суток.');
      let prize;
      if (body.reward !== undefined) {
        if (!Number.isSafeInteger(body.level) || body.level < 1 || body.level > 100) deny(400, 'Уровень награды должен быть от 1 до 100.');
        prize = checkedReward(body.reward);
        if (prize.seasonXp) deny(400, 'Сезонный опыт начисляется за игровые действия.');
      }
      await transaction(async (client) => {
        await client.query('SELECT pg_advisory_xact_lock(872003)');
        const now = Date.now();
        const { rows: [latest] } = await client.query('SELECT * FROM iron_seasons ORDER BY starts_at DESC LIMIT 1 FOR UPDATE');
        if (body.id !== undefined) {
          if (!numberId(body.id) || latest?.id !== body.id || +latest.starts_at <= now) deny(409, 'Редактировать можно последний запланированный сезон до его начала.');
          const rewards = { ...latest.rewards, ...(prize ? { [body.level]: prize } : {}) };
          await client.query('UPDATE iron_seasons SET title=$2, ends_at=$3, rewards=$4 WHERE id=$1',
            [body.id, title, new Date(+latest.starts_at + duration * DAY), rewards]);
          await audit(client, user.id, 'season_edit', { id: body.id, title, duration, level: body.level, reward: prize });
        } else {
          const active = await activeSeason(client, now);
          const starts = Math.max(active.endsAt, latest ? +latest.ends_at : 0);
          const { rows: [created] } = await client.query(`
            INSERT INTO iron_seasons(title,starts_at,ends_at,rewards) VALUES($1,$2,$3,$4) RETURNING id`,
            [title, new Date(starts), new Date(starts + duration * DAY), prize ? { [body.level]: prize } : {}]);
          await audit(client, user.id, 'season_create', { id: created.id, title, duration, level: body.level, reward: prize });
        }
      });
      return ok();
    }
    if (route === 'promos' && method === 'GET') {
      const { rows } = await pool.query(`SELECT p.*, p.target::text AS target, (SELECT COUNT(*)::int FROM iron_promo_claims c WHERE c.code = p.code) AS uses
        FROM iron_promos p ORDER BY p.starts_at DESC, p.code LIMIT 100`);
      return ok({ rows });
    }
    if (method !== 'POST') deny(404, 'Раздел не найден.');
    const body = await read();
    if (route === 'promos') {
      const code = promoCode(body.code);
      if (!code) deny(400, 'Код должен содержать 4–32 латинские буквы, цифры, дефис или подчёркивание.');
      if ('enabled' in body) {
        if (typeof body.enabled !== 'boolean') deny(400, 'Некорректный статус.');
        await transaction(async (client) => {
          const result = await client.query('UPDATE iron_promos SET enabled = $2 WHERE code = $1', [code, body.enabled]);
          if (!result.rowCount) deny(404, 'Промокод не найден.');
          await audit(client, user.id, 'promo_status', { code, enabled: body.enabled });
        });
      } else {
        const { startsAt, endsAt, maxUses, minLevel } = body;
        if (!Number.isSafeInteger(startsAt) || !Number.isSafeInteger(endsAt) || startsAt < 0 || endsAt <= startsAt || endsAt > Date.UTC(2100, 0)
          || !Number.isSafeInteger(maxUses) || maxUses < 1 || maxUses > 100000
          || !Number.isSafeInteger(minLevel) || minLevel < 1 || minLevel > 200) deny(400, 'Проверьте даты, лимит активаций и уровень.');
        const reward = checkedReward(body.reward);
        const target = body.target ? (await resolvePlayer(body.target)).telegram : null;
        await transaction(async (client) => {
          const result = await client.query(`INSERT INTO iron_promos(code,reward,starts_at,ends_at,max_uses,min_level,target)
            VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING`, [code, reward, new Date(startsAt), new Date(endsAt), maxUses, minLevel, target]);
          if (!result.rowCount) deny(409, 'Этот код уже существует.');
          await audit(client, user.id, 'promo_create', { code, reward, maxUses, minLevel, target });
        });
      }
      return ok();
    }
    if (route === 'grant') {
      const player = await resolvePlayer(body.id);
      const reward = body.reward ? checkedReward(body.reward) : null;
      const level = body.level;
      if (!reward && (!Number.isSafeInteger(level) || level < 1 || level > 200)) deny(400, 'Укажите награду или уровень 1–200.');
      if (reward && level !== undefined) deny(400, 'Выберите одно изменение за операцию.');
      if (typeof body.requestId !== 'string' || !/^[\w-]{8,64}$/.test(body.requestId)) deny(400, 'Некорректный идентификатор запроса.');
      await store.transact(player.telegram, {}, async (state, client) => {
        await client.query('SELECT pg_advisory_xact_lock($1::bigint)', [-Number(user.id)]);
        if ((await client.query(`SELECT 1 FROM iron_admin_audit WHERE actor = $1 AND details->>'requestId' = $2`, [user.id, body.requestId])).rowCount) deny(409, 'Изменение уже применено.');
        const now = Date.now();
        settle(state, now);
        if (reward) applyReward(state, reward, now);
        else state.xp = xpForLevel(level);
        pushEvent(state, 'reward', 'Командование обновило ваш аккаунт.', now);
        await audit(client, user.id, reward ? 'player_grant' : 'player_level', { target: player.telegram, reward, level, requestId: body.requestId });
        return { state };
      });
      return ok();
    }
    if (route === 'restriction' || route === 'maintenance') {
      if (typeof body.enabled !== 'boolean') deny(400, 'Некорректный статус.');
      const target = route === 'restriction' ? (await resolvePlayer(body.id)).telegram : null;
      if (target && adminIds.has(target)) deny(400, 'Администратор исключён из ограничений.');
      await transaction(async (client) => {
        if (target) await client.query(`INSERT INTO iron_player_restrictions(player,blocked) VALUES ($1,$2)
          ON CONFLICT(player) DO UPDATE SET blocked = EXCLUDED.blocked`, [target, body.enabled]);
        else await client.query(`INSERT INTO iron_runtime(key,value) VALUES ('maintenance',$1::jsonb)
          ON CONFLICT(key) DO UPDATE SET value = EXCLUDED.value`, [JSON.stringify(body.enabled)]);
        await audit(client, user.id, route, { target, enabled: body.enabled });
      });
      return ok();
    }
    deny(404, 'Раздел не найден.');
  }

  const readObject = async (readBody, req) => {
    const body = await readBody(req);
    if (!body || typeof body !== 'object' || Array.isArray(body)) deny(400, 'Ожидается объект JSON.');
    return body;
  };

  const coop = createCoop({ pool, store, transaction, resolvePlayer });
  return {
    guard,
    async indicators(userId) {
      if (!pool || schemaLevel() < 10) return null;
      const { rows: [counts] } = await pool.query(`
        SELECT
          (SELECT COUNT(*)::int FROM iron_friends WHERE NOT accepted AND sender<>$1 AND $1 IN(low_id, high_id)) AS friends,
          (SELECT COUNT(*)::int FROM iron_coop WHERE status='pending' AND guest=$1 AND updated_at > NOW() - INTERVAL '7 days') AS invites,
          (SELECT COUNT(*)::int FROM iron_broadcasts b WHERE b.reward IS NOT NULL AND NOT EXISTS
            (SELECT 1 FROM iron_mail_receipts r WHERE r.player=$1 AND r.message=b.id)) AS mail`, [userId]);
      return counts;
    },
    async handle(req, url, readBody) {
      const path = url.pathname;
      const isAdmin = path.startsWith('/api/admin/');
      if (!isAdmin && !['/api/social/friends', '/api/social/coop', '/api/social/tournament', '/api/social/mail', '/api/social/feedback', '/api/social/clan', '/api/promo/redeem', '/api/social/session'].includes(path)) return null;
      const user = authenticate(req);
      if (isAdmin && (!user || !adminIds.has(user.id))) deny(404, 'Раздел не найден.');
      if (!user) deny(401, 'Откройте игру через Telegram.');
      if (!limiter(user.id, Date.now())) deny(429, 'Слишком много запросов.');
      await available();
      const read = () => readObject(readBody, req);
      if (isAdmin) return admin(user, path.slice('/api/admin/'.length), url, req.method, read);
      await guard(user);
      if (path === '/api/social/coop') {
        if (schemaLevel() < 7) deny(503, 'Кооператив временно недоступен.');
        return ok(await coop(req, user, read));
      }
      if (path === '/api/social/clan') {
        if (schemaLevel() < 11) deny(503, 'Расширенное управление кланом требует обновления базы.');
        return clanDesk(user, req, read);
      }
      if (path === '/api/social/mail' || path === '/api/social/feedback') {
        if (schemaLevel() < 10) deny(503, 'Раздел временно недоступен.');
        if (path === '/api/social/mail') return mailbox(user, req, read);
        if (req.method !== 'POST') deny(405, 'Метод не поддерживается.');
        return feedback(user, read);
      }
      if (path === '/api/social/tournament' && req.method === 'GET') return ok(await tournamentView(pool, Date.now()));
      if (path === '/api/social/friends') return friends(user, url, req.method, read);
      if (req.method !== 'POST') deny(405, 'Метод не поддерживается.');
      if (path === '/api/promo/redeem') return redeem(user, read);
      const { id } = await read();
      if (typeof id !== 'string' || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) deny(400, 'Некорректная сессия.');
      await ensurePlayer(user);
      await pool.query('INSERT INTO iron_sessions(player,session_id) VALUES ($1,$2) ON CONFLICT DO NOTHING', [user.id, id]);
      return ok();
    },
  };
}
