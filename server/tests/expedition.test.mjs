import test from 'node:test';
import assert from 'node:assert/strict';
import * as E from '../game/engine.mjs';
import * as D from '../game/data.mjs';
import { buildView } from '../game/view.mjs';
import { applyCoopTurn } from '../coop.mjs';
import { createBattle, makePlayerUnit, makeEnemyUnit } from '../game/battle.mjs';

const now = Date.UTC(2026, 11, 1, 13);
const act = (state, action, body = {}, rng = () => .9) => E.perform(state, action, body, { now, rng });
const resolve = (state) => {
  const battleId = state.battle.id;
  for (let turn = 0; state.battle.status === 'active' && turn < 13; turn++) {
    state = act(state, 'battle/action', { battleId, action: state.battle.squad[state.battle.active].energy >= 3 ? 'overdrive' : state.battle.squad[state.battle.active].energy > 0 ? 'attack' : 'guard' });
  }
  assert.equal(state.battle.status, 'won');
  return act(state, 'battle/claim', { battleId });
};

test('первый выезд доступен сразу, бесплатен и выдаёт награду только однажды', () => {
  let state = E.newPlayer(now);
  assert.equal(buildView(state, now).intro.available, true);
  state = act(state, 'intro/start');
  assert.equal(state.res.fuel, 60);
  assert.equal(state.battle.intro, true);
  state = resolve(state);
  assert.equal(state.xp, 100);
  assert.equal(buildView(state, now).intro.done, true);
  assert.throws(() => act(state, 'intro/start'), { code: 'intro_unavailable' });
});

test('экспедиция проверяет маршруты, переносит состояние отряда и завершает три этапа', () => {
  let state = act(E.newPlayer(now), 'expedition/start');
  assert.equal(state.res.fuel, 52);
  state = resolve(state);
  assert.equal(state.expedition.phase, 'route');
  assert.deepEqual(buildView(state, now).expedition.openRoutes, ['road']);
  assert.throws(() => act(state, 'expedition/route', { routeId: 'sluice' }), { code: 'route_locked' });
  assert.throws(() => act(state, 'battle/start', { missionId: 'r1', squad: ['t34'] }), { code: 'expedition_active' });
  const hp = state.expedition.condition[0].hp;
  const energy = state.expedition.condition[0].energy;
  state = act(state, 'expedition/route', { routeId: 'road' });
  assert.equal(state.battle.squad[0].hp, hp);
  assert.equal(state.battle.squad[0].energy, energy);
  state = resolve(state);
  assert.equal(state.expedition.phase, 'camp');
  if (state.expedition.condition[0].hp < state.expedition.condition[0].maxHp) state = act(state, 'expedition/repair');
  state = act(state, 'expedition/continue');
  assert.equal(state.battle.title, 'Главный зал архива');
  state = resolve(state);
  assert.equal(state.expedition, undefined);
  assert.equal(state.res.credits, 870);
  assert.equal(buildView(state, now).expeditionRewardAvailable, false);
});

test('лёгкая машина открывает свой маршрут и снабжение оплачивает ремонт один раз на стоянке', () => {
  let state = E.newPlayer(now);
  state.tanks.if_0_4 = { level: 2, xp: 0 };
  state.squad = ['if_0_4'];
  state = resolve(act(state, 'expedition/start'));
  assert.ok(buildView(state, now).expedition.openRoutes.includes('sluice'));
  state.expedition.condition[0].hp = 20;
  state = act(state, 'expedition/repair');
  assert.equal(state.res.scrap, 95);
  assert.ok(state.expedition.condition[0].hp > 20);
  assert.throws(() => act(state, 'expedition/repair'), { code: 'repair_unavailable' });
  state = act(state, 'expedition/route', { routeId: 'sluice' });
  assert.equal(state.battle.arena, 'sector_6');
});

test('кооператив проверяет роли, записывает вклад и принимает старый матч без задач', () => {
  const mission = { id: 'relay', name: 'Ретранслятор', arena: 'sector_16', weather: 'clear', turnLimit: 16, diff: .7 };
  const makeUnit = () => makePlayerUnit(D.TANK_BY_ID.t34, 1, {}, mission);
  const squad = [makeUnit(), makeUnit()];
  const enemies = [makeEnemyUnit(D.TANK_BY_ID.if_2_3, 1, 'assault', mission)];
  const b = createBattle({ id: 'relay', mission, squad, enemies, now, freeRepairs: 1, repairPct: 0 });
  b.contributions = [{ damage: 0, task: false, benefit: 0 }, { damage: 0, task: false, benefit: 0 }];
  b.squad[1].energy = 0;
  assert.throws(() => applyCoopTurn(b, 1, 'restore_power'), { code: 'coop_error' });
  applyCoopTurn(b, 0, 'restore_power', () => .95);
  assert.equal(b.squad[1].energy, 1);
  assert.equal(b.contributions[0].benefit, 1);
  assert.throws(() => applyCoopTurn(b, 0, 'restore_power'), { code: 'coop_error' });
  b.squad[0].hp = 40;
  applyCoopTurn(b, 1, 'link_relay', () => .95);
  assert.equal(b.squad[0].hp, 60);
  assert.equal(b.contributions[1].benefit, 20);
  applyCoopTurn(b, 0, 'attack', () => .95);
  assert.ok(b.contributions[0].damage > 0);
  delete b.contributions;
  applyCoopTurn(b, 1, 'attack', () => .95);
});

test('чёрный ящик хранит состояние до и после хода и остаётся доступен после награды', () => {
  let state = act(E.newPlayer(now), 'intro/start');
  const id = state.battle.id;
  assert.equal(buildView(state, now).battle.replayAvailable, false);
  state = resolve(state);
  const [record] = state.replays;
  assert.equal(record.id, id);
  assert.equal(record.frames[0].action, null);
  assert.equal(record.frames[0].turn, 0);
  assert.ok(record.frames.at(-1).turn > 0);
  assert.equal(record.frames.at(-1).enemies[0].hp, 0);
  assert.equal(buildView(state, now).matchHistory[0].replayAvailable, true);
});
