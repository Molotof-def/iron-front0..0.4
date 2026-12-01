import { randomUUID } from 'node:crypto';
import * as B from './game/battle.mjs';
import * as D from './game/data.mjs';
import * as E from './game/engine.mjs';

const actions = new Set(['attack', 'guard', 'aim', 'repair', 'overdrive']);
const mission = {
  id: 'relay', name: 'Операция «Ретранслятор»', arena: 'sector_16', weather: 'clear', turnLimit: 16,
};
const reward = { credits: 500, steel: 180, xp: 130 };
const deny = (status, message) => { throw new E.GameError('coop_error', message, status); };

function startMatch(row, host, guest, now) {
  // У каждого игрока своя машина. Параметры фиксируются на момент начала матча.
  const unit = (state) => {
    const id = state.squad.find((key) => Object.hasOwn(D.TANK_BY_ID, key) && Object.hasOwn(state.tanks, key)) ?? D.STARTER_TANK;
    return B.makePlayerUnit(D.TANK_BY_ID[id], state.tanks[id]?.level ?? 1, E.combinedBonuses(state, id), mission, E.crewEffects(state, id));
  };
  const squad = [unit(host), unit(guest)];
  const threat = Math.max(0.56, Math.min(1.7, (squad[0].attack + squad[1].attack) / 95));
  const enemies = [
    B.makeEnemyUnit(D.TANK_BY_ID.if_0_4, 1, 'skirmisher', { ...mission, diff: threat }),
    B.makeEnemyUnit(D.TANK_BY_ID.if_5_3, 1, 'boss', { ...mission, diff: threat }),
  ];
  const battle = B.createBattle({ id: row.id, mission, squad, enemies, now, freeRepairs: 1, repairPct: 0 });
  battle.contributions = [{ damage: 0, task: false, benefit: 0 }, { damage: 0, task: false, benefit: 0 }];
  return battle;
}

export function applyCoopTurn(battle, turn, move, rng = Math.random) {
  const special = move === 'restore_power' || move === 'link_relay';
  const wanted = turn === 0 ? 'restore_power' : 'link_relay';
  if (!special && !actions.has(move)) deny(400, 'Неизвестная команда.');
  const result = battle.contributions?.[turn];
  if (special && (!result || result.task || move !== wanted)) deny(409, 'Эта задача сейчас недоступна.');
  if (battle.squad[turn].hp > 0) battle.active = turn;
  const previous = battle.enemies.reduce((sum, enemy) => sum + enemy.hp, 0);
  const round = B.playRound(battle, special ? 'guard' : move, rng);
  if (!round.ok) deny(400, round.message);
  if (result) result.damage += Math.max(0, previous - battle.enemies.reduce((sum, enemy) => sum + enemy.hp, 0));
  if (!special) return;
  result.task = true;
  if (move === 'restore_power') {
    for (const unit of battle.squad) {
      if (!unit.hp) continue;
      const charge = Math.min(B.MAX_ENERGY - unit.energy, 1);
      unit.energy += charge;
      result.benefit += charge;
    }
  } else {
    const ally = battle.squad[0].hp ? battle.squad[0] : battle.squad[1];
    if (ally.hp) {
      result.benefit = Math.min(20, ally.maxHp - ally.hp);
      ally.hp += result.benefit;
    }
  }
  B.pushLog(battle, move === 'restore_power' ? 'Питание восстановлено. Исправные машины получили дополнительный заряд.' : 'Связь установлена. Ремонтный дрон направлен к союзной машине.');
}

export function createCoop({ pool, store, transaction, resolvePlayer }) {
  async function list(user) {
    const now = Date.now();
    const { rows } = await pool.query(`
      SELECT c.id, c.status, c.version, c.host = $1 AS outgoing, p.nickname, c.battle,
        EXISTS(SELECT 1 FROM iron_coop_rewards r WHERE r.player = $1 AND r.week = $2) AS claimed
      FROM iron_coop c JOIN iron_players p ON p.telegram_id = CASE WHEN c.host = $1 THEN c.guest ELSE c.host END
      WHERE (c.host = $1 OR c.guest = $1) AND c.updated_at > NOW() - INTERVAL '7 days'
      ORDER BY c.updated_at DESC LIMIT 20`, [user.id, D.weekIndex(now)]);
    return { matches: rows.map((row) => ({
      id: row.id, status: row.status, version: row.version, outgoing: row.outgoing, nickname: row.nickname, claimed: row.claimed,
      yours: row.status === 'active' && row.battle.turn % 2 === (row.outgoing ? 0 : 1),
      battle: row.battle,
    })) };
  }

  return async function coop(req, user, read) {
    if (req.method === 'GET') return list(user);
    if (req.method !== 'POST') deny(405, 'Метод не поддерживается.');
    const body = await read();
    if (body.action === 'invite') {
      const guest = await resolvePlayer(body.id);
      if (guest.telegram === user.id) deny(400, 'Выберите друга.');
      await transaction(async (client) => {
        const { rows } = await client.query(`
          SELECT low_id FROM iron_friends WHERE low_id = LEAST($1::bigint,$2::bigint)
          AND high_id = GREATEST($1::bigint,$2::bigint) AND accepted FOR UPDATE`, [user.id, guest.telegram]);
        if (!rows.length) deny(403, 'Приглашения доступны для принятых друзей.');
        const existing = await client.query(`SELECT 1 FROM iron_coop WHERE status IN ('pending','active')
          AND ((host = $1 AND guest = $2) OR (host = $2 AND guest = $1)) AND updated_at > NOW() - INTERVAL '7 days'`, [user.id, guest.telegram]);
        if (existing.rowCount) deny(409, 'У вас уже есть приглашение или матч с этим другом.');
        await client.query("INSERT INTO iron_coop(id,host,guest,status) VALUES ($1,$2,$3,'pending')", [randomUUID(), user.id, guest.telegram]);
      });
      return list(user);
    }
    if (typeof body.id !== 'string' || !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(body.id)) deny(400, 'Некорректный матч.');
    const lockMatch = async (client) => {
      const { rows: [row] } = await client.query(`
        SELECT * FROM iron_coop WHERE id = $1 AND (host = $2 OR guest = $2)
          AND updated_at > NOW() - INTERVAL '7 days' FOR UPDATE`, [body.id, user.id]);
      if (!row) deny(404, 'Матч не найден или срок приглашения истёк.');
      return row;
    };
    if (body.action === 'claim') {
      await store.transact(user.id, user, async (state, client) => {
        const row = await lockMatch(client);
        if (row.status !== 'won') deny(409, 'Сначала выиграйте совместный матч.');
        const now = Date.now();
        if (D.weekIndex(+row.updated_at) !== D.weekIndex(now)) deny(409, 'Победите в операции на этой неделе.');
        const claim = await client.query(`INSERT INTO iron_coop_rewards(player,week,match)
          VALUES ($1,$2,$3) ON CONFLICT DO NOTHING`, [user.id, D.weekIndex(now), row.id]);
        if (!claim.rowCount) deny(409, 'Награда за совместную задачу уже получена на этой неделе.');
        E.settle(state, now);
        E.giveReward(state, reward, now);
        E.addPassXp(state, 60);
        E.pushEvent(state, 'reward', 'Получена награда за еженедельную совместную операцию.', now);
        return { state };
      });
      return list(user);
    }
    await transaction(async (client) => {
      const row = await lockMatch(client);
      if (body.action === 'accept' && row.status === 'pending' && row.guest === user.id) {
        const { rows: [relation] } = await client.query(`SELECT accepted FROM iron_friends
          WHERE low_id=LEAST($1::bigint,$2::bigint) AND high_id=GREATEST($1::bigint,$2::bigint)`, [row.host, row.guest]);
        if (!relation?.accepted) deny(403, 'Сначала восстановите дружбу.');
        const { rows } = await client.query('SELECT telegram_id, state FROM iron_players WHERE telegram_id IN ($1,$2)', [row.host, row.guest]);
        const players = new Map(rows.map((p) => [p.telegram_id, E.settle(p.state, Date.now())]));
        row.battle = startMatch(row, players.get(row.host), players.get(row.guest), Date.now());
        row.status = 'active';
      } else if (body.action === 'close' && ['pending','active'].includes(row.status)) {
        row.status = 'closed';
      } else if (body.action === 'move' && row.status === 'active') {
        if (body.version !== row.version) deny(409, 'Ход уже изменился. Обновите матч.');
        const turn = row.battle.turn % 2;
        if ((turn ? row.guest : row.host) !== user.id) deny(403, 'Сейчас ход друга.');
        const b = row.battle;
        applyCoopTurn(b, turn, body.move);
        row.status = b.status === 'won' || b.status === 'lost' ? b.status : 'active';
        if (row.status !== 'active') await client.query(`INSERT INTO iron_events(telegram_id,action,payload)
          VALUES ($1,'match_complete',$2)`, [row.host, { mode: 'coop', tanks: b.squad.map((unit) => unit.tankId) }]);
      } else deny(409, 'Действие недоступно для этого матча.');
      await client.query('UPDATE iron_coop SET status=$2, battle=$3, version=version+1, updated_at=NOW() WHERE id=$1', [row.id, row.status, row.battle]);
    });
    return list(user);
  };
}
