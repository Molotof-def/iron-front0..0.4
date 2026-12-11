import { test } from 'node:test';
import assert from 'node:assert/strict';
import { beaconPattern, FESTIVAL, festivalView, recordFestival, WINTER_CONTRACTS, WINTER_PARCELS } from '../game/festival.mjs';
import { newPlayer, perform, settle } from '../game/engine.mjs';
import { buildView } from '../game/view.mjs';

const day = 86_400_000;
const start = FESTIVAL.startsAt;
const play = (state, action, body, now = start) => perform(state, action, body, { now });
const fails = (code, run) => assert.throws(run, (error) => error.code === code);

test('новогодний календарь: старое сохранение, события по времени и выдача после финала', () => {
  const state = newPlayer(start - day);
  assert.equal(festivalView(state, start - 1).phase, 'upcoming');
  assert.equal(buildView(state, start).festival.contracts.length, 12);
  fails('festival_closed', () => play(state, 'festival/claim', { rewardId: 'lights' }, start - 1));
  fails('festival_locked', () => play(state, 'festival/claim', { rewardId: 'convoy' }));
  for (const [at, increments] of [[start - 1, 200], [start, 3], [FESTIVAL.endsAt, 200]]) recordFestival(state, 'collect', increments, at);
  assert.equal(festivalView(state, start).contracts.find(({ id }) => id === 'lights').progress, 3);
  assert.equal(festivalView(state, FESTIVAL.endsAt).contracts.find(({ id }) => id === 'foundry').progress, 0);
  const claimed = play(state, 'festival/claim', { rewardId: 'lights' }, FESTIVAL.endsAt);
  assert.equal(festivalView(claimed, FESTIVAL.endsAt).completed, 1);
  fails('already_claimed', () => play(claimed, 'festival/claim', { rewardId: 'lights' }, FESTIVAL.endsAt));
  fails('festival_closed', () => play(claimed, 'festival/claim', { rewardId: 'lights' }, FESTIVAL.claimUntil));
});

test('посылки и маяк: раз в сутки, без потери серии, чужая дата и неверная комбинация', () => {
  let state = newPlayer(start);
  for (let i = 0; i < WINTER_PARCELS.length; i++) {
    const now = start + i * 2 * day;
    const before = settle(structuredClone(state), now);
    state = play(state, 'festival/parcel', {}, now);
    for (const [key, count] of Object.entries(WINTER_PARCELS[i])) assert.equal(state.res[key], before.res[key] + count);
    fails('already_claimed', () => play(state, 'festival/parcel', {}, now));
  }
  const time = start + 16 * day;
  assert.equal(festivalView(state, time).contracts.find(({ id }) => id === 'gifts').progress, 3);
  fails('already_claimed', () => play(state, 'festival/parcel', {}, time));
  const { answer } = beaconPattern(state.createdAt, time);
  const date = Math.floor(time / day);
  fails('wrong_signal', () => play(state, 'festival/beacon', { day: date, symbols: [answer[0], answer[1], (answer[2] + 1) % 4] }, time));
  fails('beacon_changed', () => play(state, 'festival/beacon', { day: date - 1, symbols: answer }, time));
  state = play(state, 'festival/beacon', { day: date, symbols: answer }, time);
  assert.equal(festivalView(state, time).beacon.solved, true);
  assert.equal('answer' in festivalView(state, time).beacon, false);
  assert.equal(festivalView(state, time).contracts.find(({ id }) => id === 'midnight').progress, 1);
  fails('already_claimed', () => play(state, 'festival/beacon', { day: date, symbols: answer }, time));
});

test('коллекционные награды применяются к профилю и технике и остаются после фестиваля', () => {
  let state = newPlayer(start);
  const at = FESTIVAL.endsAt - 1;
  for (const { id, metric, goal } of WINTER_CONTRACTS.slice(0, 6)) {
    recordFestival(state, metric, goal, at);
    state = play(state, 'festival/claim', { rewardId: id }, at);
  }
  state = play(state, 'festival/claim', { rewardId: 'ice_frame' }, at);
  state = play(state, 'festival/claim', { rewardId: 'ice_camo' }, at);
  state = play(state, 'profile/style', { kind: 'frame', id: 'iceglass' }, FESTIVAL.claimUntil);
  state = play(state, 'cosmetic/equip', { tankId: state.squad[0], camo: 'polar_night', emblem: 'none' }, FESTIVAL.claimUntil);
  assert.equal(state.profileStyle.frame, 'iceglass');
  assert.equal(state.cosmetics[state.squad[0]].camo, 'polar_night');
});

test('сбор на базе и завершение старой стройки учитываются по серверному времени', () => {
  let state = newPlayer(start - day);
  state.buildQueue.push({ id: 'test', building: 'factory', toLevel: 2, startedAt: start - 1000, endsAt: start + 1 });
  state = play(state, 'base/collect', { buildingId: 'factory' }, start + 3000);
  const event = buildView(state, start + 3000).festival;
  assert.equal(event.contracts.find(({ id }) => id === 'lights').progress, 1);
  assert.equal(event.contracts.find(({ id }) => id === 'blueprints').progress, 1);
});

test('параллельные запросы на посылку начисляют одну награду', async () => {
  const { createGameApi, summarize } = await import('../api.mjs');
  const { createFileStore } = await import('../store/file-store.mjs');
  const store = createFileStore(null, { createState: () => newPlayer(start), summarize });
  const api = createGameApi({
    store, clock: () => start, authenticate: () => ({ id: '601', firstName: 'Командир' }),
    limiter: () => true, log: { log() {} },
  });
  const claim = (requestId) => api({ method: 'POST', headers: {} }, new URL('http://game/api/game/festival/parcel'), async () => ({ requestId }));
  const responses = await Promise.all([claim('parcel-first'), claim('parcel-second')]);
  assert.deepEqual(responses.map((response) => response.status).sort(), [200, 409]);
  assert.equal(responses.find((response) => response.status === 200).body.view.festival.parcels.claimed, 1);
});
