import test from 'node:test';
import assert from 'node:assert/strict';
import * as D from '../game/data.mjs';
import * as E from '../game/engine.mjs';
import { buildView } from '../game/view.mjs';

const now = Date.UTC(2026, 11, 1, 12);
const act = (s, action, body = {}, at = now) => E.perform(s, action, body, { now: at, rng: () => 0.1 });

test('новая коллекция фиксируется в серверном состоянии, включая избранные закрытые машины', () => {
  const state = E.newPlayer(now);
  const added = act(state, 'tank/favorite', { tankId: 'if_4_1' });
  assert.equal(buildView(added, now).tanks.find((t) => t.id === 'if_4_1').favorite, true);
  assert.deepEqual(act(added, 'tank/favorite', { tankId: 'if_4_1' }).favorites, []);
  assert.throws(() => act(state, 'tank/favorite', { tankId: 'constructor' }), { code: 'not_found' });
});

test('пропуск сохраняет старые отметки и после первого перехода использует фиксированные 30 суток', () => {
  let state = E.newPlayer(now);
  state.pass = { season: '2026-12', xp: 3000, claimed: [1, 2] };
  E.settle(state, now);
  assert.equal(state.pass.xp, 3000);
  assert.deepEqual(state.pass.claimed, [1, 2]);
  const legacyEnd = state.pass.endsAt;
  state = act(state, 'pass/claim', { level: 30 });
  assert.ok(state.tanks.ob279);
  E.settle(state, legacyEnd);
  assert.equal(state.pass.xp, 0);
  assert.equal(state.pass.history[0].claimed, 3);
  const next = state.pass.endsAt;
  E.settle(state, next);
  assert.equal(state.pass.endsAt - next, 30 * 86_400_000);
  state.pass.xp = D.passXpAt(100);
  state = act(state, 'pass/claim', { level: 100 }, next);
  assert.ok(state.tanks.if_6_10);
});

test('карта проверяет открытие сектора и тренировочный симулятор не выдаёт ресурсы или опыт', () => {
  let state = E.newPlayer(now);
  assert.equal(E.checkMission(state, D.MISSION_BY_ID.sector_1).code, 'locked_prev');
  assert.equal(E.checkMission(state, D.MISSION_BY_ID.sector_0), null);
  const initial = structuredClone(state.res);
  state = act(state, 'battle/start', { missionId: 'simulator', squad: ['t34'] });
  const battleId = state.battle.id;
  assert.throws(() => act(state, 'battle/action', { battleId, action: 'boost' }), { code: 'training_item' });
  state = act(state, 'battle/action', { battleId, action: 'retreat' });
  state = act(state, 'battle/claim', { battleId });
  assert.deepEqual(state.res, initial);
  assert.equal(state.xp, 0);
  assert.equal(state.stats.battles, 0);
  assert.equal(state.matchHistory.length, 1);
});

test('снабжение ограничено остатком склада и суточным лимитом', () => {
  let s = E.newPlayer(now);
  assert.throws(() => act(s, 'supply/buy', { offerId: 'fuel_cache' }), { code: 'storage_full' });
  s = act(s, 'supply/buy', { offerId: 'steel_bars' });
  assert.equal(s.res.credits, 430);
  assert.equal(s.res.steel, 570);
  s = act(s, 'supply/buy', { offerId: 'steel_bars' });
  assert.throws(() => act(s, 'supply/buy', { offerId: 'steel_bars' }), { code: 'supply_limit' });
  assert.equal(buildView(s, now + 86_400_000).supplies.steel_bars, undefined);
});

test('сезонный аватар становится доступен только после получения награды', () => {
  let s = E.newPlayer(now);
  assert.throws(() => act(s, 'profile/style', { kind: 'avatar', id: 'sentinel' }), { code: 'locked' });
  s.pass.xp = D.passXpAt(40);
  s = act(s, 'pass/claim', { level: 40 });
  s = act(s, 'profile/style', { kind: 'avatar', id: 'sentinel' });
  assert.equal(buildView(s, now).profileStyle.avatar, 'sentinel');
});

test('секретное достижение раскрывается при выполнении и награждает один раз', () => {
  let s = E.newPlayer(now);
  assert.equal(buildView(s, now).achievements.find((a) => a.id === 'sealed_01').revealed, undefined);
  for (const mission of D.MISSIONS.filter((m) => m.id.startsWith('sector_'))) s.missionClears[mission.id] = 1;
  assert.equal(buildView(s, now).achievements.find((a) => a.id === 'sealed_01').revealed.goal, 25);
  s = act(s, 'achievement/claim', { achievementId: 'sealed_01' });
  assert.throws(() => act(s, 'achievement/claim', { achievementId: 'sealed_01' }), { code: 'already_claimed' });
});

test('план исследований сохраняет цель, суммирует зависимости и не расходует ресурсы', () => {
  let state = E.newPlayer(now);
  const resources = structuredClone(state.res);
  state = act(state, 'research/plan', { techId: 'arm3' });
  assert.deepEqual(state.res, resources);
  assert.deepEqual(state.researchQueue, []);
  const plan = buildView(state, now).researchPlan;
  assert.deepEqual(plan.steps, ['arm1', 'arm2', 'arm3']);
  assert.deepEqual(plan.cost, { science: 600, credits: 120, steel: 550, scrap: 80 });
  assert.equal(plan.seconds, 4290);
  assert.equal(plan.lab, 5);
  state = act(state, 'research/start', { techId: 'arm1' });
  assert.equal(buildView(state, now).researchPlan.cost.science, 540);
  const end = state.researchQueue[0].endsAt;
  E.settle(state, end);
  assert.equal(buildView(state, end).researchPlan.seconds, 4200);
  assert.deepEqual(state.researchDone, ['arm1']);
  assert.deepEqual(state.researchQueue, []);
  assert.throws(() => act(state, 'research/plan', { techId: 'toString' }, end), { code: 'unknown_tech' });
  assert.throws(() => act(state, 'research/plan', { techId: 'arm1' }, end), { code: 'done' });
  state = act(state, 'research/plan', { techId: null }, end);
  assert.equal(buildView(state, end).researchPlan, null);
});

test('мастерская применяет стартовые варианты и проверяет условия закрытых камуфляжей', () => {
  const state = E.newPlayer(now);
  assert.throws(() => act(state, 'cosmetic/equip', {
    tankId: 't34', camo: 'icebreak', emblem: 'compass',
  }), { code: 'locked' });
  const changed = act(state, 'cosmetic/equip', { tankId: 't34', camo: 'rescue', emblem: 'compass' });
  assert.deepEqual(buildView(changed, now).tanks.find((tank) => tank.id === 't34').cosmetic, {
    camo: 'rescue', emblem: 'compass',
  });
  assert.deepEqual(changed.res, state.res);
  assert.deepEqual(changed.tanks, state.tanks);
});
