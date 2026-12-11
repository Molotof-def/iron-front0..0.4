import { beaconPattern, FESTIVAL, festivalActive, festivalSave, recordFestival, WINTER_CONTRACTS, WINTER_MILESTONES, WINTER_PARCELS } from './festival.mjs';
import { archiveReplay, recordFrame } from './replay.mjs';
import { EXPEDITION, INTRO, matchesRoute } from './expedition.mjs';
// Серверный игровой движок IRON FRONT.
// Все важные операции выполняются здесь над сохранённым состоянием игрока.
// Время считается только по серверным меткам: клиентские часы не используются.
import * as D from './data.mjs';
import * as B from './battle.mjs';

export const SCHEMA_VERSION = 1;
const HOUR = 3_600_000;
const DAY = 86_400_000;
const RECENT_LIMIT = 30;

export class GameError extends Error {
  constructor(code, message, status = 400) { super(message); this.code = code; this.status = status; }
}
const fail = (code, message, status) => { throw new GameError(code, message, status); };

export const dayKey = (ms) => new Date(ms).toISOString().slice(0, 10);
export const nextDayAt = (ms) => (Math.floor(ms / DAY) + 1) * DAY;

// ---------- Создание состояния ----------
const newNotify = (now, upTo) => ({
  enabled: true, upTo, types: { builds: true, fuel: false, bonus: false, event: false },
  mark: { fuelSent: true, bonusDay: '', eventWeek: D.weekIndex(now) }, lastSeen: now,
});
const newPvp = (now) => ({ rating: D.PVP.startRating, bestEver: D.PVP.startRating, season: D.seasonKey(now), played: 0, wins: 0, losses: 0, day: '', used: 0, recent: [], defenseIds: [], defense: [], prev: null });

export function newPlayer(now, nickname = 'Командир') {
  return {
    schemaVersion: SCHEMA_VERSION, createdAt: now, nickname, xp: 0,
    res: { ...D.START_RESOURCES }, lastTick: now,
    buildings: Object.fromEntries(D.BUILDING_ORDER.map((id) => [id, D.BUILDINGS[id].startLevel])),
    buildQueue: [], produceQueue: [], researchDone: [], researchQueue: [],
    tanks: { [D.STARTER_TANK]: { level: 1, xp: 0, skills: {}, modules: { gun: 0, engine: 0, armor: 0 } } }, squad: [D.STARTER_TANK],
    items: { ...D.STARTER_ITEMS }, campaign: { claimed: [] }, raid: { season: D.seasonKey(now), best: 0, day: '', used: 0 },
    battle: null, missionClears: {},
    stats: { battles: 0, wins: 0, losses: 0, built: 0, researched: 0, upgrades: 0, produced: 0, bossWins: 0, questsClaimed: 0, weeklyClaims: 0, raidRuns: 0 },
    tutorial: { step: 0, done: false }, bonus: { lastDay: '', streak: 0 },
    notify: newNotify(now, 0), referral: { welcomed: false, claimed: 0, milestones: [] }, weekly: { week: -1, progress: 0, claimed: false },
    pvp: newPvp(now), pass: { ...D.passPeriod(now), xp: 0, claimed: [], history: [] }, clan: { week: -1, points: 0, claimedWeek: -1, prevWeek: -1, prevPoints: 0, warClaimedWeek: -1 }, cosmetics: {},
    daily: { day: '', quests: [] }, achievementsClaimed: [],
    events: [], eventSeq: 0, idSeq: 1, recent: [], legacy: null,
  };
}

// ---------- Производные величины ----------
const BONUS_KEYS = ['armorPct', 'attackPct', 'hpPct', 'mobilityFlat', 'buildSpeed', 'tankTimePct', 'steelPct', 'scrapPct',
  'creditPct', 'fuelRegenPct', 'storagePct', 'sciencePct', 'xpPct', 'powerFlat', 'fuelCostPct', 'rewardPct'];
export function bonusesOf(state) {
  const b = Object.fromEntries(BONUS_KEYS.map((k) => [k, 0]));
  for (const id of state.researchDone) {
    const t = D.TECH_BY_ID[id];
    if (t) for (const [k, v] of Object.entries(t.effect)) b[k] += v;
  }
  return b;
}
export function powerOf(state, bonuses = bonusesOf(state)) {
  const produced = D.powerProduced(state.buildings.hq, bonuses.powerFlat);
  const used = D.powerUsed(state.buildings);
  const efficiency = used <= produced ? 1 : Math.max(0.25, produced / used);
  return { produced, used, efficiency };
}
export const commanderLevel = (state) => D.levelFromXp(state.xp);
export const capsOf = (state, bonuses = bonusesOf(state)) => D.storageCaps(state.buildings.storage, bonuses.storagePct);
export const ratesOf = (state, bonuses = bonusesOf(state)) => D.hourlyRates(state.buildings, bonuses, powerOf(state, bonuses).efficiency);
const floorRes = (state, k) => Math.floor(state.res[k] + 1e-9);

export const buildDurationMs = (state, id, toLevel, ts = 1, bonuses = bonusesOf(state)) => {
  const speed = 1 + bonuses.buildSpeed / 100 + 0.03 * (state.buildings.hq - 1);
  return Math.max(5, Math.round(D.buildTime(id, toLevel) / speed / ts)) * 1000;
};
export const produceDurationMs = (state, def, ts = 1, bonuses = bonusesOf(state)) =>
  Math.max(5, Math.round(def.time * Math.max(0.4, 1 + bonuses.tankTimePct / 100) / ts)) * 1000;
export const researchDurationMs = (state, tech, ts = 1) =>
  Math.max(5, Math.round(tech.time / (1 + 0.04 * (state.buildings.lab - 1)) / ts)) * 1000;

// ---------- Журнал, опыт, награды ----------
export function pushEvent(state, kind, text, at) {
  state.eventSeq += 1;
  state.events.unshift({ id: state.eventSeq, t: at, kind, text });
  if (state.events.length > D.EVENT_LIMIT) state.events.length = D.EVENT_LIMIT;
}
const nextId = (state) => `q${state.idSeq++}`;

export function addXp(state, amount, at) {
  if (!(amount > 0)) return;
  const before = commanderLevel(state);
  state.xp += Math.floor(amount);
  const after = commanderLevel(state);
  if (after > before) pushEvent(state, 'level', `Уровень командира повышен до ${after}.`, at);
}
export function giveReward(state, reward, at) {
  for (const k of D.RESOURCES) if (reward[k] > 0) state.res[k] += reward[k];
  if (reward.xp > 0) addXp(state, reward.xp, at);
}
export function baseOutput(state, id) {
  return Object.fromEntries((D.BASE_OUTPUT[id] || []).map((key) => [key, Math.floor((state.baseOutput?.[key] || 0) + 1e-9)]));
}
const canAfford = (state, cost) => Object.entries(cost).every(([k, v]) => !(v > 0) || floorRes(state, k) >= v);
const spend = (state, cost) => { for (const [k, v] of Object.entries(cost)) if (v > 0) state.res[k] -= v; };
const costText = (cost) => Object.entries(cost).filter(([, v]) => v > 0).map(([k, v]) => `${v} ${RES_NAME[k]}`).join(', ');
const RES_NAME = { credits: 'кредитов', scrap: 'металлолома', steel: 'стали', fuel: 'топлива', science: 'научных данных' };
const missing = (state, cost) => {
  const miss = {};
  for (const [k, v] of Object.entries(cost)) if (v > 0 && floorRes(state, k) < v) miss[k] = v - floorRes(state, k);
  return miss;
};

// ---------- Суточные задания ----------
function seededRng(str) {
  let h = 1779033703 ^ str.length;
  for (let i = 0; i < str.length; i++) { h = Math.imul(h ^ str.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  let a = h >>> 0;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function ensureDaily(state, now) {
  const key = dayKey(now);
  if (state.daily.day === key) return;
  const rng = seededRng(`${state.createdAt}:${key}`);
  const lvl = commanderLevel(state);
  const pool = D.QUEST_TEMPLATES.filter((q) => !q.minLevel || lvl >= q.minLevel);
  const picked = [];
  while (picked.length < 3 && pool.length) picked.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
  state.daily = {
    day: key,
    quests: picked.map((q) => ({ id: `${key}:${q.tpl}`, tpl: q.tpl, goal: q.goals[Math.floor(rng() * q.goals.length)], progress: 0, claimed: false })),
  };
}
const track = (state, tpl, n = 1) => {
  for (const q of state.daily.quests) if (q.tpl === tpl) q.progress = Math.min(q.goal, q.progress + n);
};
export const questTemplate = (tpl) => D.QUEST_TEMPLATES.find((q) => q.tpl === tpl);

// ---------- Миграция формата состояния «на лету» ----------
function ensureProgress(state) {
  for (const id of D.BUILDING_ORDER) state.buildings[id] ??= D.BUILDINGS[id].startLevel;
  state.stats.questsClaimed ??= 0;
  state.notify ??= newNotify(state.lastTick, state.eventSeq); // старым игрокам не шлём уведомления о прошлом
  state.notify.types ??= { builds: true, fuel: false, bonus: false, event: false };
  state.notify.mark ??= { fuelSent: true, bonusDay: '', eventWeek: D.weekIndex(state.lastTick) };
  state.notify.lastSeen ??= state.lastTick;
  state.pvp ??= newPvp(state.lastTick);
  state.pass ??= { season: D.seasonKey(state.lastTick), xp: 0, claimed: [] };
  state.clan ??= { week: -1, points: 0, claimedWeek: -1 };
  state.clan.prevWeek ??= -1; state.clan.prevPoints ??= 0; state.clan.warClaimedWeek ??= -1;
  state.items ??= { ...D.STARTER_ITEMS };
  state.campaign ??= { claimed: [] };
  state.raid ??= { season: D.seasonKey(state.lastTick), best: 0, day: '', used: 0 };
  state.stats.weeklyClaims ??= 0; state.stats.raidRuns ??= 0;
  state.cosmetics ??= {};
  state.favorites ??= [];
  state.matchHistory ??= [];
  for (const t of Object.values(state.tanks)) { t.xp ??= 0; t.skills ??= {}; t.modules ??= { gun: 0, engine: 0, armor: 0 }; }
  state.referral ??= { welcomed: false, claimed: 0, milestones: [] };
  state.weekly ??= { week: -1, progress: 0, claimed: false };
  state.bonus ??= { lastDay: '', streak: 0 };
  if (!state.tutorial) {
    const veteran = Boolean(state.legacy) || state.stats.battles > 0 || state.stats.built > 0;
    state.tutorial = { step: veteran ? D.TUTORIAL.length : 0, done: veteran };
  }
}

// ---------- Недельное событие и цель ----------
function ensureWeekly(state, now) {
  const w = D.weekIndex(now);
  if (state.weekly.week !== w) state.weekly = { week: w, progress: 0, claimed: false };
}
export function weeklyStatus(state, now) {
  const ev = D.eventForWeek(now);
  return { event: ev, endsAt: D.weekEndsAt(now), progress: state.weekly.progress, goal: D.WEEKLY_GOAL.wins, claimed: state.weekly.claimed, reward: D.WEEKLY_GOAL.reward };
}

// ---------- Уведомления бота ----------
const NOTIFY_ICON = { build: '🏗', produce: '🛠', research: '🔬' };
const activeWithin = (state, now, days) => now - state.notify.lastSeen <= days * DAY;
/** Моменты напоминаний, которые ещё не отправлены и могут сработать (для неактивных игроков их нет). */
function reminderTimes(state, now) {
  const n = state.notify; const out = [];
  if (!n.enabled) return out;
  if (n.types.fuel && !n.mark.fuelSent && activeWithin(state, now, 2)) {
    const caps = capsOf(state); const rate = ratesOf(state).fuel;
    out.push(state.res.fuel >= caps.fuel - 0.5 ? now : now + Math.ceil(((caps.fuel - state.res.fuel) / Math.max(0.1, rate)) * HOUR));
  }
  if (n.types.bonus && n.mark.bonusDay !== dayKey(now) && bonusStatus(state, now).available && activeWithin(state, now, D.REMIND.activeDays)) {
    out.push(Math.floor(now / DAY) * DAY + D.REMIND.bonusHourUtc * HOUR);
  }
  if (n.types.event && n.mark.eventWeek !== D.weekIndex(now) && activeWithin(state, now, D.REMIND.eventActiveDays)) {
    out.push(D.weekEndsAt(now) - 7 * DAY + D.REMIND.eventHourUtc * HOUR);
  }
  return out;
}
/** Время ближайшего события для планировщика: завершение таймера или напоминание. null — ничего не ждём. */
export function nextEventAt(state) {
  const now = state.lastTick;
  const ends = state.notify?.types?.builds === false ? [] : [...state.buildQueue, ...state.produceQueue, ...state.researchQueue].map((q) => q.endsAt);
  const all = [...ends, ...reminderTimes(state, now)];
  return all.length ? Math.min(...all) : null;
}
/** Забирает уведомления, которые пора отправить, и помечает их отправленными. */
export function takeNotifications(state, now = state.lastTick) {
  const n = state.notify;
  const fresh = state.events.filter((e) => e.id > n.upTo && NOTIFY_ICON[e.kind]).reverse();
  n.upTo = state.eventSeq;
  if (!n.enabled) return [];
  const lines = n.types.builds ? fresh.map((e) => `${NOTIFY_ICON[e.kind]} ${e.text}`) : [];
  if (n.types.fuel && !n.mark.fuelSent && activeWithin(state, now, 2) && state.res.fuel >= capsOf(state).fuel - 0.5) {
    n.mark.fuelSent = true; lines.push('⛽ Топливо полностью восстановлено — пора на операцию!');
  }
  const day = dayKey(now);
  if (n.types.bonus && n.mark.bonusDay !== day && now >= Math.floor(now / DAY) * DAY + D.REMIND.bonusHourUtc * HOUR && bonusStatus(state, now).available && activeWithin(state, now, D.REMIND.activeDays)) {
    n.mark.bonusDay = day; lines.push('🎁 Ежедневный бонус ждёт — заберите его и продлите серию!');
  }
  const week = D.weekIndex(now);
  if (n.types.event && n.mark.eventWeek !== week && now >= D.weekEndsAt(now) - 7 * DAY + D.REMIND.eventHourUtc * HOUR && activeWithin(state, now, D.REMIND.eventActiveDays)) {
    n.mark.eventWeek = week; const ev = D.eventForWeek(now); lines.push(`⚡ Событие недели: ${ev.name}. ${ev.desc}`);
  }
  return lines;
}
/** Игрок сейчас в игре и видит события сам — уведомления о них не нужны. */
export const markEventsSeen = (state) => { state.notify.upTo = state.eventSeq; state.notify.lastSeen = state.lastTick; };

// ---------- Обучение ----------
/** Выполнено ли условие текущего шага обучения. Проверяется только по серверному состоянию. */
export function tutorialReady(state) {
  const t = state.tutorial;
  if (!t || t.done) return false;
  const st = state.stats;
  switch (D.TUTORIAL[t.step]?.id) {
    case 'welcome': return true;
    case 'build': return st.built > 0 || state.buildQueue.length > 0;
    case 'research': return state.researchDone.length > 0 || state.researchQueue.length > 0;
    case 'tank': return st.produced > 0 || st.upgrades > 0 || state.produceQueue.length > 0;
    case 'battle': return st.wins > 0;
    case 'quest': return st.questsClaimed > 0;
    default: return false;
  }
}

// ---------- Таймеры и накопление ----------
function accrue(state, from, to) {
  if (to <= from) return;
  const hours = (to - from) / HOUR;
  const bonuses = bonusesOf(state);
  const rates = ratesOf(state, bonuses);
  const caps = capsOf(state, bonuses);
  state.res.credits += rates.credits * hours;
  state.res.science += rates.science * hours;
  state.baseOutput ??= {};
  for (const key of Object.values(D.BASE_OUTPUT).flat()) {
    const rate = rates[key] * 0.25;
    const stock = state.baseOutput[key] || 0;
    state.baseOutput[key] = Math.max(stock, Math.min(rate * 2, stock + rate * hours));
  }
  for (const k of ['steel', 'scrap', 'fuel']) {
    if (state.res[k] < caps[k]) state.res[k] = Math.min(caps[k], state.res[k] + rates[k] * hours);
  }
}
function completeItem(state, item) {
  if (item.kind === 'build') {
    state.buildings[item.building] = item.toLevel;
    state.stats.built += 1;
    recordFestival(state, 'build', 1, item.endsAt);
    pushEvent(state, 'build', `${D.BUILDINGS[item.building].name}: уровень ${item.toLevel} готов.`, item.endsAt);
  } else if (item.kind === 'produce') {
    state.tanks[item.tankId] = { level: 1, xp: 0, skills: {}, modules: { gun: 0, engine: 0, armor: 0 } };
    state.stats.produced += 1;
    pushEvent(state, 'produce', `Танк «${D.TANK_BY_ID[item.tankId].name}» выпущен и поступил в ангар.`, item.endsAt);
  } else if (item.kind === 'research') {
    state.researchDone.push(item.techId);
    state.stats.researched += 1;
    recordFestival(state, 'research', 1, item.endsAt);
    pushEvent(state, 'research', `Исследование «${D.TECH_BY_ID[item.techId].name}» завершено.`, item.endsAt);
  }
}
/** Доводит состояние до момента now: выполняет завершённые таймеры и накапливает ресурсы по сегментам. */
export function settle(state, now) {
  if (now < state.lastTick) now = state.lastTick;
  const due = [
    ...state.buildQueue.map((i) => ({ ...i, kind: 'build' })),
    ...state.produceQueue.map((i) => ({ ...i, kind: 'produce' })),
    ...state.researchQueue.map((i) => ({ ...i, kind: 'research' })),
  ].filter((i) => i.endsAt <= now).sort((a, b) => a.endsAt - b.endsAt);
  let cursor = state.lastTick;
  for (const item of due) {
    accrue(state, cursor, item.endsAt);
    cursor = Math.max(cursor, item.endsAt);
    completeItem(state, item);
    const queue = item.kind === 'build' ? state.buildQueue : item.kind === 'produce' ? state.produceQueue : state.researchQueue;
    const idx = queue.findIndex((q) => q.id === item.id);
    if (idx >= 0) queue.splice(idx, 1);
  }
  accrue(state, cursor, now);
  state.lastTick = now;
  ensureProgress(state);
  ensureDaily(state, now);
  ensureWeekly(state, now);
  ensureSeason(state, now);
  ensurePassPeriod(state, now);
  ensurePvpDay(state, now);
  ensureRaidDay(state, now);
  ensureClanWeek(state, now);
  refreshDefense(state);
  if (state.res.fuel < capsOf(state).fuel - 0.5) state.notify.mark.fuelSent = false;
  return state;
}

// ---------- Проверки (используются и действиями, и представлением) ----------
export function checkBuild(state, id) {
  const def = D.BUILDINGS[id];
  if (!Object.hasOwn(D.BUILDINGS, id)) return { code: 'unknown_building', message: 'Неизвестное здание.' };
  const level = state.buildings[id] ?? 0;
  if (state.buildQueue.some((q) => q.building === id)) return { code: 'already_building', message: 'Это здание уже строится.' };
  if (level >= def.maxLevel) return { code: 'max_level', message: 'Достигнут максимальный уровень.' };
  const to = level + 1;
  const hq = state.buildings.hq;
  if (id === 'hq' && commanderLevel(state) < D.requiredCommander(to)) return { code: 'commander_level', message: `Нужен уровень командира ${D.requiredCommander(to)}.` };
  if (hq < D.requiredHq(id, to)) return { code: 'hq_level', message: `Нужен штаб ${D.requiredHq(id, to)} уровня.` };
  if (state.buildQueue.length >= D.buildSlots(hq)) return { code: 'no_slot', message: 'Все строительные очереди заняты.' };
  const cost = D.buildCost(id, to);
  if (!canAfford(state, cost)) return { code: 'no_resources', message: `Не хватает ресурсов: ${costText(missing(state, cost))}.` };
  return null;
}
export function checkProduce(state, tankId) {
  const def = D.TANK_BY_ID[tankId];
  if (!Object.hasOwn(D.TANK_BY_ID, tankId)) return { code: 'unknown_tank', message: 'Неизвестная модель.' };
  if (def.special) return { code: 'special_tank', message: `Эту машину нельзя произвести: ${def.special.text}.` };
  if (state.tanks[tankId]) return { code: 'owned', message: 'Эта машина уже в ангаре.' };
  if (state.produceQueue.some((q) => q.tankId === tankId)) return { code: 'in_production', message: 'Эта машина уже в производстве.' };
  if (state.buildings.hangar < def.reqHangar) return { code: 'hangar_level', message: `Нужен ангар ${def.reqHangar} уровня.` };
  if (commanderLevel(state) < def.reqLevel) return { code: 'commander_level', message: `Нужен уровень командира ${def.reqLevel}.` };
  if (def.reqTech && !state.researchDone.includes(def.reqTech)) return { code: 'tech', message: `Нужно исследование «${D.TECH_BY_ID[def.reqTech].name}».` };
  if (Object.keys(state.tanks).length + state.produceQueue.length >= D.garageCapacity(state.buildings.hangar, state.buildings.archive)) return { code: 'garage_full', message: 'Ангар заполнен. Улучшите ангар.' };
  if (state.produceQueue.length >= D.productionSlots(state.buildings.hangar)) return { code: 'no_slot', message: 'Все линии производства заняты.' };
  if (!canAfford(state, def.cost)) return { code: 'no_resources', message: `Не хватает ресурсов: ${costText(missing(state, def.cost))}.` };
  return null;
}
export function checkUpgradeTank(state, tankId) {
  const def = D.TANK_BY_ID[tankId]; const t = state.tanks[tankId];
  if (!Object.hasOwn(D.TANK_BY_ID, tankId) || !Object.hasOwn(state.tanks, tankId)) return { code: 'not_owned', message: 'Машины нет в ангаре.' };
  if (t.level >= D.maxTankLevel(state.buildings.training)) return { code: 'tank_max', message: 'Предел уровня. Улучшите учебный полигон.' };
  const cost = D.upgradeCost(def, t.level);
  if (!canAfford(state, cost)) return { code: 'no_resources', message: `Не хватает ресурсов: ${costText(missing(state, cost))}.` };
  return null;
}
export function checkResearch(state, techId) {
  const t = D.TECH_BY_ID[techId];
  if (!Object.hasOwn(D.TECH_BY_ID, techId)) return { code: 'unknown_tech', message: 'Неизвестная технология.' };
  if (state.researchDone.includes(techId)) return { code: 'done', message: 'Технология уже изучена.' };
  if (state.researchQueue.some((q) => q.techId === techId)) return { code: 'in_progress', message: 'Исследование уже идёт.' };
  if (t.req && !state.researchDone.includes(t.req)) return { code: 'prereq', message: `Сначала изучите «${D.TECH_BY_ID[t.req].name}».` };
  if (state.buildings.lab < t.lab) return { code: 'lab_level', message: `Нужен исследовательский центр ${t.lab} уровня.` };
  if (state.researchQueue.length >= D.researchSlots(state.buildings.lab)) return { code: 'no_slot', message: 'Все лаборатории заняты.' };
  if (!canAfford(state, t.cost)) return { code: 'no_resources', message: `Не хватает ресурсов: ${costText(missing(state, t.cost))}.` };
  return null;
}
export function fuelCost(state, mission) {
  if (mission.id === D.TRAINING_MISSION.id) return 0;
  return Math.max(1, Math.ceil(mission.fuel * (1 + bonusesOf(state).fuelCostPct / 100)));
}
export function checkMission(state, mission) {
  if (!mission) return { code: 'unknown_mission', message: 'Неизвестная операция.' };
  if (mission.prev && !state.missionClears[mission.prev]) return { code: 'locked_prev', message: 'Сначала завершите предыдущую операцию.' };
  if (commanderLevel(state) < mission.reqLevel) return { code: 'commander_level', message: `Нужен уровень командира ${mission.reqLevel}.` };
  if (state.buildings.radar < mission.reqRadar) return { code: 'radar', message: `Нужна радиолокационная станция ${mission.reqRadar} уровня.` };
  if ((mission.reqTraining || 0) > state.buildings.training) return { code: 'training', message: `Нужен учебный полигон ${mission.reqTraining} уровня.` };
  if (floorRes(state, 'fuel') < fuelCost(state, mission)) return { code: 'no_fuel', message: `Не хватает топлива: нужно ${fuelCost(state, mission)}.` };
  return null;
}
export function checkSquad(state, mission, squad) {
  if (!Array.isArray(squad) || squad.length < 1) return { code: 'squad_empty', message: 'Выберите хотя бы одну машину.' };
  if (new Set(squad).size !== squad.length) return { code: 'squad_dup', message: 'Машины в отряде не должны повторяться.' };
  const limit = Math.min(D.squadLimit(state.buildings.hangar), mission?.rules?.maxSquad ?? 99);
  if (squad.length > limit) return { code: 'squad_size', message: `Отряд ограничен: ${limit}.` };
  for (const id of squad) if (typeof id !== 'string' || !Object.hasOwn(state.tanks, id) || !Object.hasOwn(D.TANK_BY_ID, id)) return { code: 'not_owned', message: 'В отряде есть машина, которой нет в ангаре.' };
  const classes = new Set(squad.map((id) => D.TANK_BY_ID[id].class));
  if (mission?.rules?.classes && [...classes].some((c) => !mission.rules.classes.includes(c))) {
    return { code: 'squad_class', message: `Допустимы только: ${mission.rules.classes.map((c) => D.CLASSES[c].name).join(', ')}.` };
  }
  if (mission?.rules?.minClasses && classes.size < mission.rules.minClasses) return { code: 'squad_mix', message: `Нужно минимум ${mission.rules.minClasses} разных класса.` };
  return null;
}
const throwIf = (problem) => { if (problem) fail(problem.code, problem.message); };

// ---------- Действия ----------
function collectBaseOutput(state, ctx, { buildingId }) {
  if (typeof buildingId !== 'string' || !Object.hasOwn(D.BASE_OUTPUT, buildingId)) fail('unknown_building', 'Здание не производит дополнительный запас.');
  const reward = baseOutput(state, buildingId);
  if (!Object.values(reward).some((amount) => amount > 0)) fail('empty_stock', 'Запас ещё пополняется.', 409);
  for (const [key, amount] of Object.entries(reward)) state.baseOutput[key] = Math.max(0, state.baseOutput[key] - amount);
  giveReward(state, reward, ctx.now);
  recordFestival(state, 'collect', 1, ctx.now);
}
function setBuildPlan(state, ctx, { buildingId, level }) {
  if (buildingId === null) {
    delete state.buildPlan;
    return;
  }
  if (typeof buildingId !== 'string' || !Object.hasOwn(D.BUILDINGS, buildingId)) fail('unknown_building', 'Неизвестное здание.');
  if (level !== state.buildings[buildingId] + 1 || level > D.BUILDINGS[buildingId].maxLevel) fail('invalid_plan', 'Выберите следующий доступный уровень.');
  if (state.buildQueue.some((item) => item.building === buildingId)) fail('already_building', 'Это здание уже строится.');
  state.buildPlan = { buildingId, level };
}

function startBuilding(state, ctx, { buildingId }) {
  throwIf(checkBuild(state, buildingId));
  const to = (state.buildings[buildingId] ?? 0) + 1;
  if (state.buildPlan?.buildingId === buildingId) delete state.buildPlan;
  spend(state, D.buildCost(buildingId, to));
  const ms = buildDurationMs(state, buildingId, to, ctx.timeScale);
  state.buildQueue.push({ id: nextId(state), building: buildingId, toLevel: to, startedAt: ctx.now, endsAt: ctx.now + ms, cost: D.buildCost(buildingId, to) });
  track(state, 'build');
  pushEvent(state, 'info', `Начато: ${D.BUILDINGS[buildingId].name} → уровень ${to}.`, ctx.now);
}
function cancelQueue(state, ctx, queue, id, label) {
  const idx = queue.findIndex((q) => q.id === id);
  if (idx < 0) fail('not_found', 'Задача не найдена или уже завершена.', 404);
  const item = queue[idx];
  const refund = {};
  for (const [k, v] of Object.entries(item.cost || {})) if (v > 0) refund[k] = Math.floor(v * 0.7);
  for (const [k, v] of Object.entries(refund)) state.res[k] += v;
  queue.splice(idx, 1);
  pushEvent(state, 'info', `${label} отменено. Возвращено 70% ресурсов.`, ctx.now);
}
function cancelBuilding(state, ctx, { queueId }) { cancelQueue(state, ctx, state.buildQueue, queueId, 'Строительство'); }
function cancelProduction(state, ctx, { queueId }) { cancelQueue(state, ctx, state.produceQueue, queueId, 'Производство'); }
function cancelResearch(state, ctx, { queueId }) { cancelQueue(state, ctx, state.researchQueue, queueId, 'Исследование'); }

function produceTank(state, ctx, { tankId }) {
  throwIf(checkProduce(state, tankId));
  const def = D.TANK_BY_ID[tankId];
  spend(state, def.cost);
  const ms = produceDurationMs(state, def, ctx.timeScale);
  state.produceQueue.push({ id: nextId(state), tankId, startedAt: ctx.now, endsAt: ctx.now + ms, cost: { ...def.cost } });
  track(state, 'produce');
  pushEvent(state, 'info', `Запущено производство: ${def.name}.`, ctx.now);
}
function upgradeTank(state, ctx, { tankId }) {
  throwIf(checkUpgradeTank(state, tankId));
  const def = D.TANK_BY_ID[tankId]; const t = state.tanks[tankId];
  spend(state, D.upgradeCost(def, t.level));
  t.level += 1;
  state.stats.upgrades += 1;
  track(state, 'upgrade');
  pushEvent(state, 'upgrade', `${def.name} улучшен до уровня ${t.level}.`, ctx.now);
}
function setResearchPlan(state, ctx, { techId }) {
  if (techId === null) {
    delete state.researchGoal;
    return;
  }
  if (typeof techId !== 'string' || !Object.hasOwn(D.TECH_BY_ID, techId)) fail('unknown_tech', 'Неизвестная технология.');
  if (state.researchDone.includes(techId)) fail('done', 'Технология уже изучена.');
  state.researchGoal = techId;
}

export function researchPlan(state, timeScale = 1) {
  const goal = state.researchGoal;
  if (typeof goal !== 'string' || !Object.hasOwn(D.TECH_BY_ID, goal)) return null;
  const steps = [];
  const cost = {};
  let seconds = 0;
  let lab = 0;
  for (let tech = D.TECH_BY_ID[goal]; tech; tech = tech.req ? D.TECH_BY_ID[tech.req] : null) {
    steps.unshift(tech.id);
    lab = Math.max(lab, tech.lab);
    if (state.researchDone.includes(tech.id)) continue;
    const queued = state.researchQueue.find((row) => row.techId === tech.id);
    if (queued) {
      seconds += Math.max(0, Math.ceil((queued.endsAt - state.lastTick) / 1000));
    } else {
      seconds += researchDurationMs(state, tech, timeScale) / 1000;
      for (const [key, amount] of Object.entries(tech.cost)) cost[key] = (cost[key] || 0) + amount;
    }
  }
  return { goal, steps, cost, seconds, lab };
}

function startResearch(state, ctx, { techId }) {
  throwIf(checkResearch(state, techId));
  const t = D.TECH_BY_ID[techId];
  spend(state, t.cost);
  state.researchQueue.push({ id: nextId(state), techId, startedAt: ctx.now, endsAt: ctx.now + researchDurationMs(state, t, ctx.timeScale), cost: { ...t.cost } });
  track(state, 'research');
  pushEvent(state, 'info', `Начато исследование: ${t.name}.`, ctx.now);
}
function setSquad(state, ctx, { squad }) {
  throwIf(checkSquad(state, null, squad));
  state.squad = [...squad];
}

function startBattle(state, ctx, { missionId, squad }) {
  if (state.expedition) fail('expedition_active', 'Сначала завершите или сверните экспедицию.', 409);
  if (state.battle) fail(state.battle.status === 'active' ? 'battle_active' : 'claim_pending', state.battle.status === 'active' ? 'Сначала завершите текущий бой.' : 'Сначала заберите награду за прошлый бой.', 409);
  const mission = typeof missionId === 'string' && Object.hasOwn(D.MISSION_BY_ID, missionId) ? D.MISSION_BY_ID[missionId] : null;
  throwIf(checkMission(state, mission));
  throwIf(checkSquad(state, mission, squad));
  const bonuses = bonusesOf(state);
  state.res.fuel -= fuelCost(state, mission);
  state.squad = [...squad];
  const units = squad.map((id) => B.makePlayerUnit(D.TANK_BY_ID[id], state.tanks[id].level, combinedBonuses(state, id, bonuses), mission, crewEffects(state, id)));
  const enemies = mission.enemies.map((e) => B.makeEnemyUnit(D.TANK_BY_ID[e.tankId], e.level, e.role, mission));
  state.battle = B.createBattle({
    id: nextId(state), mission, squad: units, enemies, now: ctx.now,
    freeRepairs: D.freeRepairs(state.buildings.repair), repairPct: 8 * state.buildings.repair,
  });
  pushEvent(state, 'battle', `Начата операция «${mission.name}».`, ctx.now);
}

function makeSpecialBattle(state, ctx, mission, foe, squad, tag) {
  const units = squad.map((id) => B.makePlayerUnit(D.TANK_BY_ID[id], state.tanks[id].level, combinedBonuses(state, id), mission, crewEffects(state, id)));
  state.battle = B.createBattle({ id: nextId(state), mission, squad: units,
    enemies: [B.makeEnemyUnit(D.TANK_BY_ID[foe], 1, 'assault', mission)], now: ctx.now,
    freeRepairs: tag === 'intro' ? 1 : 0, repairPct: 0 });
  state.battle[tag] = true;
}

function startIntro(state, ctx) {
  if (state.battle || state.expedition || state.stats.battles || state.introCompleted) fail('intro_unavailable', 'Первый выезд уже пройден или начата другая операция.');
  makeSpecialBattle(state, ctx, INTRO, 'if_0_4', [D.STARTER_TANK], 'intro');
}

function deployExpedition(state, ctx) {
  const run = state.expedition;
  const route = EXPEDITION.routes.find((option) => option.id === run.route);
  const stage = run.stage;
  const name = ['Мокрый док', route?.name, route?.final][stage - 1];
  const arena = ['sector_5', route?.arena, 'sector_7'][stage - 1];
  const mission = { id: 'flooded_expedition', name, arena, weather: 'clear', turnLimit: 13, diff: [.44, .48, .47][stage - 1] + (route?.id === 'road' ? .02 : 0) };
  makeSpecialBattle(state, ctx, mission, ['if_0_4', 'if_5_3', route?.guardian][stage - 1], run.squad, 'expedition');
  if (run.condition) {
    for (const [index, unit] of state.battle.squad.entries()) {
      unit.hp = Math.min(unit.maxHp, run.condition[index].hp);
      unit.energy = run.condition[index].energy;
    }
    state.battle.active = state.battle.squad.findIndex((unit) => unit.hp > 0);
  }
  run.phase = 'battle';
}

function startExpedition(state, ctx) {
  if (state.battle || state.expedition) fail('expedition_active', 'Сначала завершите текущую операцию.', 409);
  throwIf(checkSquad(state, null, state.squad));
  if (floorRes(state, 'fuel') < EXPEDITION.fuel) fail('no_fuel', 'Для экспедиции нужно 8 топлива.');
  state.res.fuel -= EXPEDITION.fuel;
  state.expedition = { stage: 1, phase: 'battle', route: null, squad: [...state.squad], condition: null, repaired: false };
  deployExpedition(state, ctx);
}

function expeditionRoute(state, ctx, { routeId }) {
  const run = state.expedition;
  const route = EXPEDITION.routes.find((choice) => choice.id === routeId);
  if (!run || run.phase !== 'route' || !route || state.battle) fail('route_unavailable', 'Маршрут сейчас недоступен.');
  if (!run.squad.some((id, i) => run.condition[i].hp > 0 && matchesRoute(route, D.TANK_BY_ID[id]))) fail('route_locked', 'Для этого маршрута нужна подходящая исправная машина.');
  run.route = route.id;
  run.stage = 2;
  deployExpedition(state, ctx);
}

function repairExpedition(state) {
  const run = state.expedition;
  if (!run || !['route', 'camp'].includes(run.phase) || run.repaired) fail('repair_unavailable', 'Ремонт на этом этапе недоступен.');
  if (!run.condition.some((unit) => unit.hp > 0 && unit.hp < unit.maxHp)) fail('repair_unneeded', 'Исправные машины уже целы.');
  if (floorRes(state, 'scrap') < EXPEDITION.repairCost) fail('no_resources', 'Не хватает металлолома.');
  state.res.scrap -= EXPEDITION.repairCost;
  for (const unit of run.condition) if (unit.hp > 0) unit.hp = Math.min(unit.maxHp, unit.hp + Math.ceil(unit.maxHp * .35));
  run.repaired = true;
}

function continueExpedition(state, ctx) {
  if (state.battle || state.expedition?.phase !== 'camp') fail('expedition_unavailable', 'Следующий этап ещё недоступен.');
  state.expedition.stage = 3;
  deployExpedition(state, ctx);
}

function cancelExpedition(state) {
  if (state.battle || !state.expedition || state.expedition.phase === 'battle') fail('expedition_unavailable', 'Сначала завершите текущий этап.');
  delete state.expedition;
}

function finishSpecialBattle(state, ctx, b) {
  b.reward = { xp: 0 };
  if (b.intro && b.status === 'won') b.reward = { credits: 130, steel: 45, xp: 100 };
  if (b.expedition && b.status === 'won' && state.expedition.stage === 3 && state.expeditionRewardDay !== dayKey(ctx.now)) {
    b.reward = { ...EXPEDITION.routes.find((route) => route.id === state.expedition.route).reward };
  }
}

function claimSpecialBattle(state, ctx, b) {
  if (b.intro && b.status === 'won') state.introCompleted = true;
  if (!b.expedition) return;
  const run = state.expedition;
  if (b.status !== 'won' || run.stage === 3) {
    if (b.reward.xp > 0) state.expeditionRewardDay = dayKey(ctx.now);
    delete state.expedition;
    return;
  }
  run.phase = run.stage === 1 ? 'route' : 'camp';
  run.condition = b.squad.map(({ hp, maxHp, energy }) => ({ hp, maxHp, energy }));
  run.repaired = false;
}

function finishBattle(state, ctx) {
  if (state.battle.pvp) return finishDuel(state, ctx);
  if (state.battle.raid) return finishRaid(state, ctx);
  const b = state.battle;
  if (b.intro || b.expedition) return finishSpecialBattle(state, ctx, b);
  const mission = D.MISSION_BY_ID[b.missionId];
  if (mission.id === D.TRAINING_MISSION.id) { b.reward = {}; return; }
  const won = b.status === 'won';
  const first = won && !state.missionClears[mission.id];
  const ev = D.eventForWeek(ctx.now);
  b.reward = B.computeReward(mission, b, bonusesOf(state), state.buildings.training, first, ev.types.includes(mission.type) ? ev.mul : 1);
  state.stats.battles += 1;
  track(state, 'battles');
  grantCrewXp(state, b.squad, won, mission.type === 'boss');
  addPassXp(state, won ? D.PASS.xp.win : D.PASS.xp.loss);
  if (won) addClanPoints(state, (D.CLAN.points[mission.type] || 5) + state.buildings.liaison);
  if (won) {
    state.stats.wins += 1;
    recordFestival(state, 'wins', 1, ctx.now);
    state.weekly.progress = Math.min(D.WEEKLY_GOAL.wins, state.weekly.progress + 1);
    state.missionClears[mission.id] = (state.missionClears[mission.id] || 0) + 1;
    track(state, 'wins');
    if (mission.type === 'recon') track(state, 'recon');
    if (mission.type === 'boss') { track(state, 'boss'); state.stats.bossWins += 1; }
    pushEvent(state, 'win', `Победа в операции «${mission.name}».`, ctx.now);
  } else {
    state.stats.losses += 1;
    pushEvent(state, 'loss', b.status === 'retreated' ? `Отступление из операции «${mission.name}».` : `Поражение в операции «${mission.name}».`, ctx.now);
  }
}
const ITEM_ACTIONS = new Set(['kit', 'smoke', 'boost']);
function battleAction(state, ctx, { battleId, action }) {
  const b = state.battle;
  if (!b || b.id !== battleId) fail('no_battle', 'Бой не найден.', 404);
  if (b.status !== 'active') fail('battle_finished', 'Бой уже завершён. Заберите награду.', 409);
  if (ITEM_ACTIONS.has(action) && b.missionId === D.TRAINING_MISSION.id) fail('training_item', 'На тренировке расходники отключены.');
  if (ITEM_ACTIONS.has(action) && (state.items[action] || 0) < 1) fail('no_item', 'Этого расходника нет в запасе.');
  if (!b.replay) recordFrame(b, null);
  const previousLog = [...b.log];
  const result = action === 'retreat' ? B.retreat(b) : B.playRound(b, action, ctx.rng);
  if (!result.ok) fail('invalid_action', result.message);
  if (ITEM_ACTIONS.has(action)) state.items[action] -= 1;
  if (b.raid && b.status === 'won') nextRaidWave(state, ctx, b);
  recordFrame(b, action, previousLog);
  if (b.status !== 'active') {
    finishBattle(state, ctx);
    const title = b.title || D.MISSION_BY_ID[b.missionId]?.name || 'Операция';
    archiveReplay(state, b, title);
    state.matchHistory.unshift({ id: b.id, title, status: b.status, at: ctx.now });
    state.matchHistory.length = Math.min(state.matchHistory.length, 50);
  }
}
function claimBattle(state, ctx, { battleId }) {
  const b = state.battle;
  if (!b || b.id !== battleId) fail('no_battle', 'Бой не найден.', 404);
  if (b.status === 'active') fail('battle_active', 'Бой ещё не завершён.', 409);
  if (b.claimed || !b.reward) fail('already_claimed', 'Награда уже получена.', 409);
  giveReward(state, b.reward, ctx.now);
  if (b.intro || b.expedition) claimSpecialBattle(state, ctx, b);
  b.claimed = true;
  const r = b.reward;
  pushEvent(state, 'reward', `Награда за операцию: ${[r.credits && `${r.credits} кредитов`, r.steel && `${r.steel} стали`, r.scrap && `${r.scrap} металлолома`, r.science && `${r.science} науч. данных`, r.xp && `${r.xp} XP`].filter(Boolean).join(', ') || 'нет'}.`, ctx.now);
  state.battle = null;
}

export function questReward(state, template, goal) {
  const reward = questTemplate(template).reward(goal);
  if (state.buildings.operations > 0) reward.credits = (reward.credits || 0) + state.buildings.operations * 10;
  return reward;
}

function claimQuest(state, ctx, { questId }) {
  const q = state.daily.quests.find((x) => x.id === questId);
  if (!q) fail('not_found', 'Задание не найдено.', 404);
  if (q.claimed) fail('already_claimed', 'Награда уже получена.', 409);
  if (q.progress < q.goal) fail('not_done', 'Задание ещё не выполнено.');
  q.claimed = true;
  state.stats.questsClaimed += 1;
  recordFestival(state, 'quests', 1, ctx.now);
  addPassXp(state, D.PASS.xp.quest + 6 * state.buildings.seasonal);
  const reward = questReward(state, q.tpl, q.goal);
  giveReward(state, reward, ctx.now);
  pushEvent(state, 'reward', `Задание «${questTemplate(q.tpl).name}» выполнено.`, ctx.now);
}

export function achievementValue(state, metric) {
  if (metric.startsWith('series:')) return Object.keys(state.tanks).filter((id) => D.TANK_BY_ID[id]?.collection === metric.slice(7)).length;
  switch (metric) {
    case 'wins': return state.stats.wins;
    case 'battles': return state.stats.battles;
    case 'tanks': return Object.keys(state.tanks).length;
    case 'built': return state.stats.built;
    case 'hq': return state.buildings.hq;
    case 'researched': return state.stats.researched;
    case 'bossWins': return state.stats.bossWins;
    case 'commander': return commanderLevel(state);
    case 'upgrades': return state.stats.upgrades;
    case 'sectorClears': return D.MISSIONS.filter((m) => m.id.startsWith('sector_') && state.missionClears[m.id] > 0).length;
    case 'weeklyClaims': return state.stats.weeklyClaims;
    default: return 0;
  }
}
function claimAchievement(state, ctx, { achievementId }) {
  const a = D.ACHIEVEMENTS.find((x) => x.id === achievementId);
  if (!a) fail('not_found', 'Достижение не найдено.', 404);
  if (state.achievementsClaimed.includes(a.id)) fail('already_claimed', 'Награда уже получена.', 409);
  if (achievementValue(state, a.metric) < a.goal) fail('not_done', 'Достижение ещё не выполнено.');
  state.achievementsClaimed.push(a.id);
  giveReward(state, a.reward, ctx.now);
  pushEvent(state, 'reward', `Достижение «${a.name}» получено.`, ctx.now);
}

function claimTutorial(state, ctx) {
  const t = state.tutorial;
  if (t.done) fail('tutorial_done', 'Обучение уже завершено.', 409);
  if (!tutorialReady(state)) fail('tutorial_not_ready', 'Сначала выполните шаг обучения.');
  const step = D.TUTORIAL[t.step];
  giveReward(state, step.reward, ctx.now);
  t.step += 1;
  if (t.step >= D.TUTORIAL.length) { t.done = true; pushEvent(state, 'reward', 'Обучение завершено. Вы готовы к настоящей войне, командир!', ctx.now); }
  else pushEvent(state, 'reward', `Обучение: «${step.title}» выполнено.`, ctx.now);
}
function skipTutorial(state) {
  if (state.tutorial.done) fail('tutorial_done', 'Обучение уже завершено.', 409);
  state.tutorial.done = true; state.tutorial.step = D.TUTORIAL.length;
}
export function bonusStatus(state, now) {
  const today = dayKey(now);
  const yesterday = dayKey(now - DAY);
  const b = state.bonus;
  const available = b.lastDay !== today;
  const streak = b.lastDay === today ? b.streak : b.lastDay === yesterday ? b.streak : 0;
  return { available, streak, nextDay: (streak % D.DAILY_BONUS.length) + 1 };
}
function claimBonus(state, ctx) {
  const st = bonusStatus(state, ctx.now);
  if (!st.available) fail('already_claimed', 'Ежедневный бонус уже получен. Возвращайтесь завтра.', 409);
  state.bonus.streak = st.streak + 1;
  state.bonus.lastDay = dayKey(ctx.now);
  const reward = D.DAILY_BONUS[(state.bonus.streak - 1) % D.DAILY_BONUS.length];
  giveReward(state, reward, ctx.now);
  pushEvent(state, 'reward', `Ежедневный бонус: день ${((state.bonus.streak - 1) % D.DAILY_BONUS.length) + 1}.`, ctx.now);
}

function claimWeekly(state, ctx) {
  const w = state.weekly;
  if (w.claimed) fail('already_claimed', 'Награда недели уже получена.', 409);
  if (w.progress < D.WEEKLY_GOAL.wins) fail('not_done', 'Недельная цель ещё не выполнена.');
  w.claimed = true;
  state.stats.weeklyClaims += 1;
  if (state.stats.weeklyClaims >= 4) grantTank(state, 'strv103', ctx.now);
  addPassXp(state, D.PASS.xp.weekly);
  giveReward(state, D.WEEKLY_GOAL.reward, ctx.now);
  pushEvent(state, 'reward', 'Награда недельной цели получена.', ctx.now);
}
function setNotify(state, ctx, { enabled, types }) {
  if (enabled !== undefined) state.notify.enabled = Boolean(enabled);
  if (types && typeof types === 'object') for (const k of D.NOTIFY_TYPES) if (typeof types[k] === 'boolean') state.notify.types[k] = types[k];
  state.notify.upTo = state.eventSeq;
  state.notify.mark.fuelSent = state.res.fuel >= capsOf(state).fuel - 0.5; // не слать «бак полон», если он уже полон
}
/** Приветственный бонус приглашённому: выдаётся один раз при первом входе после перехода по ссылке друга. */
export function applyReferralWelcome(state, now) {
  if (state.referral.welcomed) return false;
  state.referral.welcomed = true;
  giveReward(state, D.REFERRAL.welcome, now);
  pushEvent(state, 'reward', 'Бонус за приглашение друга получен.', now);
  return true;
}
export function referralStatus(state, stats) {
  const qualified = Math.min(stats?.qualified ?? 0, D.REFERRAL.maxCounted);
  return {
    invited: stats?.invited ?? 0, qualified, claimed: state.referral.claimed,
    claimable: Math.max(0, qualified - state.referral.claimed),
    milestones: D.REFERRAL.milestones.map((m) => ({ at: m.at, reward: m.reward, reached: qualified >= m.at, claimed: state.referral.milestones.includes(m.at) })),
  };
}
function claimReferral(state, ctx) {
  const st = referralStatus(state, ctx.referral);
  const fresh = st.claimable;
  const ready = D.REFERRAL.milestones.filter((m) => st.qualified >= m.at && !state.referral.milestones.includes(m.at));
  if (fresh <= 0 && !ready.length) fail('nothing_to_claim', 'Пока нечего забирать: друзья должны достичь 3 уровня командира.');
  for (let i = 0; i < fresh; i++) giveReward(state, D.REFERRAL.perFriend, ctx.now);
  for (const m of ready) { giveReward(state, m.reward, ctx.now); state.referral.milestones.push(m.at); }
  state.referral.claimed = st.qualified;
  pushEvent(state, 'reward', `Награды за друзей получены (друзей: ${fresh}${ready.length ? `, вех: ${ready.length}` : ''}).`, ctx.now);
}

const NICK = /^[\p{L}\p{N} _.\-]{2,18}$/u;
function setNickname(state, ctx, { nickname }) {
  const n = String(nickname ?? '').replace(/\s+/g, ' ').trim();
  if (!NICK.test(n)) fail('bad_nickname', 'Позывной: 2–18 символов, буквы, цифры, пробел, _ . -');
  state.nickname = n;
}


// ---------- Экипаж и навыки ----------
export const crewInfo = (tank, cls) => {
  const points = Math.min(D.CREW.maxPoints, Math.floor(tank.xp / D.CREW.xpPerPoint));
  const spent = Object.values(tank.skills).reduce((a, b) => a + b, 0);
  return { xp: tank.xp, points, spent, free: Math.max(0, points - spent), skills: { ...tank.skills }, nextAt: points >= D.CREW.maxPoints ? null : (points + 1) * D.CREW.xpPerPoint };
};
const CREW_KEYS = ['attackPct', 'armorPct', 'hpPct', 'mobilityFlat', 'repairPct', 'evadeBonus', 'guardBonus', 'ambushBonus', 'splashBonus'];
export function crewEffects(state, tankId) {
  const out = Object.fromEntries(CREW_KEYS.map((k) => [k, 0]));
  const tank = state.tanks[tankId]; const def = D.TANK_BY_ID[tankId];
  if (!tank || !def) return out;
  for (const sk of D.skillsFor(def.class)) {
    const rank = Math.min(sk.max, tank.skills[sk.id] || 0);
    for (const [k, v] of Object.entries(sk.effect)) out[k] += v * rank;
  }
  return out;
}
/** Бонусы исследований плюс экипажа конкретной машины. */
export function moduleEffects(state, tankId) {
  const out = { attackPct: 0, armorPct: 0, hpPct: 0, mobilityFlat: 0 };
  const tank = state.tanks[tankId];
  if (!tank) return out;
  for (const m of D.MODULES) for (const [k, v] of Object.entries(m.effect)) out[k] += v * Math.min(D.MODULE_MAX, tank.modules?.[m.id] || 0);
  return out;
}
export function combinedBonuses(state, tankId, base = bonusesOf(state)) {
  const crew = crewEffects(state, tankId); const mod = moduleEffects(state, tankId);
  return { ...base, attackPct: base.attackPct + crew.attackPct + mod.attackPct, armorPct: base.armorPct + crew.armorPct + mod.armorPct, hpPct: base.hpPct + crew.hpPct + mod.hpPct, mobilityFlat: base.mobilityFlat + crew.mobilityFlat + mod.mobilityFlat };
}
function learnSkill(state, ctx, { tankId, skill }) {
  const tank = state.tanks[tankId]; const def = D.TANK_BY_ID[tankId];
  if (!Object.hasOwn(state.tanks, tankId)) fail('not_owned', 'Машины нет в ангаре.');
  const sk = D.skillsFor(def.class).find((x) => x.id === skill);
  if (!sk) fail('unknown_skill', 'Такого навыка нет у этой машины.');
  const info = crewInfo(tank, def.class);
  if ((tank.skills[skill] || 0) >= sk.max) fail('skill_max', 'Навык изучен до максимума.');
  if (info.free < 1) fail('no_points', 'Нет свободных очков экипажа. Очки даёт опыт машины в боях.');
  tank.skills[skill] = (tank.skills[skill] || 0) + 1;
  pushEvent(state, 'upgrade', `${def.name}: навык «${sk.name}» ${tank.skills[skill]} ур.`, ctx.now);
}
function respecCrew(state, ctx, { tankId }) {
  const tank = state.tanks[tankId]; const def = D.TANK_BY_ID[tankId];
  if (!Object.hasOwn(state.tanks, tankId)) fail('not_owned', 'Машины нет в ангаре.');
  const spent = Object.values(tank.skills).reduce((a, b) => a + b, 0);
  if (!spent) fail('nothing_to_reset', 'Навыки не изучены.');
  const cost = { credits: spent * D.CREW.respecPerPoint };
  if (!canAfford(state, cost)) fail('no_resources', `Не хватает ресурсов: ${costText(missing(state, cost))}.`);
  spend(state, cost);
  tank.skills = {};
  pushEvent(state, 'info', `${def.name}: навыки экипажа сброшены.`, ctx.now);
}
const grantCrewXp = (state, units, won, boss) => {
  for (const u of units) {
    const t = state.tanks[u.tankId];
    if (!t) continue;
    t.battles = (t.battles || 0) + 1;
    t.wins = (t.wins || 0) + Number(won);
    t.xp = Math.min(D.CREW.maxPoints * D.CREW.xpPerPoint + 100, t.xp + Math.round((won ? D.CREW.xpWin : D.CREW.xpLoss) * (boss ? 1.5 : 1)));
  }
};

// ---------- Сезонный пропуск ----------
export const passLevel = (state) => Math.min(D.PASS.levels, state.pass.xp < 3000
  ? Math.floor(state.pass.xp / 100) : 30 + Math.floor((state.pass.xp - 3000) / 40));
export const addPassXp = (state, n) => { state.pass.xp = Math.min(D.passXpAt(D.PASS.levels), state.pass.xp + n); };

function ensurePassPeriod(state, now) {
  const pass = state.pass;
  const period = state.passPlan ?? D.passPeriod(now);
  if (!pass.endsAt) {
    pass.endsAt = pass.season === period.season ? period.endsAt
      : /^\d{4}-\d{2}$/.test(pass.season) ? D.seasonEndsAt(Date.parse(`${pass.season}-01T00:00:00Z`)) : now;
  }
  pass.history ??= [];
  if (pass.season === period.season) {
    pass.endsAt = period.endsAt;
    pass.title = period.title;
    pass.rewards = period.rewards;
    return;
  }
  if (now < pass.endsAt && /^\d{4}-\d{2}$/.test(pass.season)) return;
  if (!pass.xp && !pass.claimed.length && now < pass.endsAt) {
    state.pass = { ...period, xp: 0, claimed: [], history: pass.history };
    return;
  }
  const closed = { season: pass.season, title: pass.title, endsAt: pass.endsAt, level: passLevel(state), claimed: pass.claimed.length };
  state.pass = { ...period, xp: 0, claimed: [], history: [closed, ...pass.history].slice(0, 24) };
}
export function grantProfileReward(state, reward) {
  for (const kind of Object.keys(D.PROFILE_STYLE)) {
    const id = reward[kind];
    if (!D.PROFILE_STYLE[kind].some((item) => item.id === id)) continue;
    state.profileUnlocks ??= {};
    state.profileUnlocks[kind] ??= [];
    if (!state.profileUnlocks[kind].includes(id)) state.profileUnlocks[kind].push(id);
  }
}

function equipProfile(state, ctx, { kind, id }) {
  if (typeof kind !== 'string' || !Object.hasOwn(D.PROFILE_STYLE, kind) || !D.PROFILE_STYLE[kind].some((item) => item.id === id)) fail('not_found', 'Оформление не найдено.');
  if (D.PROFILE_DEFAULT[kind] !== id && !state.profileUnlocks?.[kind]?.includes(id)) fail('locked', 'Оформление ещё не открыто.');
  state.profileStyle = { ...D.PROFILE_DEFAULT, ...state.profileStyle, [kind]: id };
}

function claimPass(state, ctx, { level }) {
  const row = D.PASS_REWARDS.find((r) => r.level === level);
  const override = state.pass.rewards?.[level];
  if (!row) fail('not_found', 'Такого уровня нет.', 404);
  if (level > passLevel(state)) fail('not_done', 'Уровень пропуска ещё не достигнут.');
  if (state.pass.claimed.includes(level)) fail('already_claimed', 'Награда уже получена.', 409);
  state.pass.claimed.push(level);
  giveReward(state, override ?? row.reward, ctx.now);
  if (override?.cosmetic) {
    state.grantedCosmetics ??= [];
    if (!state.grantedCosmetics.includes(override.cosmetic)) state.grantedCosmetics.push(override.cosmetic);
  }
  grantProfileReward(state, { ...row, ...override });
  const tank = override?.tank || row.tank;
  if (tank && !grantTank(state, tank, ctx.now)) giveReward(state, { credits: 2000, steel: 500 }, ctx.now);
  pushEvent(state, 'reward', `Сезонный пропуск: награда уровня ${level} получена.`, ctx.now);
}

// ---------- Косметика ----------
export function cosmeticMetric(state, metric) {
  switch (metric) {
    case 'commander': return commanderLevel(state);
    case 'wins': return state.stats.wins;
    case 'bossWins': return state.stats.bossWins;
    case 'passLevel': return passLevel(state);
    case 'pvpBest': return state.pvp.bestEver;
    default: return 0;
  }
}
export const cosmeticUnlocked = (state, item) => !item.req || state.grantedCosmetics?.includes(item.id) || cosmeticMetric(state, item.req.metric) >= item.req.goal;
function equipCosmetic(state, ctx, { tankId, camo, emblem }) {
  if (!Object.hasOwn(state.tanks, tankId)) fail('not_owned', 'Машины нет в ангаре.');
  const c = D.CAMOS.find((x) => x.id === camo); const e = D.EMBLEMS.find((x) => x.id === emblem);
  if (!c || !e) fail('unknown_cosmetic', 'Неизвестный вариант оформления.');
  if (!cosmeticUnlocked(state, c) || !cosmeticUnlocked(state, e)) fail('locked', 'Это оформление ещё не открыто.');
  state.cosmetics[tankId] = { camo: c.id, emblem: e.id };
}

// ---------- Дуэли и сезоны рейтинга ----------
function ensureSeason(state, now) {
  const key = D.seasonKey(now);
  const p = state.pvp;
  if (p.season === key) return;
  if (p.season) {
    p.prev = { season: p.season, rating: p.rating, tier: D.tierFor(p.rating).id, claimed: p.played === 0 };
    const keep = Math.floor(Math.max(0, p.rating - D.PVP.startRating) / 2); // мягкий сброс: половина прироста
    p.rating = D.PVP.startRating + keep;
  }
  p.season = key; p.played = 0; p.wins = 0; p.losses = 0;
  state.raid.season = key; state.raid.best = 0;
}
function ensurePvpDay(state, now) {
  const day = dayKey(now);
  if (state.pvp.day !== day) { state.pvp.day = day; state.pvp.used = 0; }
  state.pvp.recent = state.pvp.recent.filter((r) => now - r.t < DAY);
}
function ensureRaidDay(state, now) {
  const day = dayKey(now);
  if (state.raid.day !== day) { state.raid.day = day; state.raid.used = 0; }
}
function ensureClanWeek(state, now) {
  const w = D.weekIndex(now);
  if (state.clan.week !== w) {
    if (state.clan.week >= 0) { state.clan.prevWeek = state.clan.week; state.clan.prevPoints = state.clan.points; } // для итогов клановой войны
    state.clan.week = w; state.clan.points = 0; state.clan.stagesClaimed = [];
  }
}
const powerOfUnit = (u) => Math.round(u.hp + u.attack * 3 + u.armor * 2);
/** Снимок защитного отряда: другие игроки сражаются с ним в дуэлях. Параметры включают исследования и экипаж. */
export function refreshDefense(state) {
  const ids = state.pvp.defenseIds.filter((id) => state.tanks[id]);
  const use = ids.length ? ids : state.squad.filter((id) => state.tanks[id]);
  const base = bonusesOf(state);
  state.pvp.defense = use.slice(0, 3).map((id) => {
    const def = D.TANK_BY_ID[id]; const t = state.tanks[id];
    const st = B.tankStats(def, t.level, combinedBonuses(state, id, base));
    const cos = state.cosmetics[id] || { camo: 'default', emblem: 'none' };
    return { tankId: id, level: t.level, hp: st.hp, attack: st.attack, armor: st.armor, mobility: st.mobility, camo: cos.camo, emblem: cos.emblem };
  });
}
export const defensePower = (defense) => defense.reduce((a, u) => a + powerOfUnit(u), 0);
function setDefense(state, ctx, { squad }) {
  throwIf(checkSquad(state, null, squad));
  state.pvp.defenseIds = [...squad];
  refreshDefense(state);
  pushEvent(state, 'info', 'Защитный отряд дуэлей обновлён.', ctx.now);
}
const BOT_NAMES = ['Лейтенант Орлов', 'Сержант Железнов', 'Капитан Громов', 'Полковник Стальной', 'Майор Бронев', 'Старшина Танков'];
/** Тренировочный противник: детерминирован по игроку, дню и слоту, поэтому сервер может проверить его без базы данных. */
export function makeBot(state, slot, now) {
  const rng = seededRng(`${state.createdAt}:${dayKey(now)}:bot${slot}`);
  const lvl = commanderLevel(state);
  const tier = lvl < 2 ? 1 : lvl < 4 ? 2 : lvl < 7 ? 3 : lvl < 12 ? 4 : 5;
  const pool = D.TANKS.filter((t) => t.tier <= tier && t.tier >= Math.max(1, tier - 1));
  const count = Math.max(1, Math.min(3, state.squad.length));
  const levels = Object.values(state.tanks).map((t) => t.level);
  const avg = Math.max(1, Math.round(levels.reduce((a, b) => a + b, 0) / Math.max(1, levels.length)));
  const skew = 0.92 + slot * 0.05;
  const defense = Array.from({ length: count }, () => {
    const def = pool[Math.floor(rng() * pool.length)];
    const level = Math.max(1, Math.min(14, avg + Math.floor(rng() * 3) - 1));
    const st = B.tankStats(def, level, {});
    return { tankId: def.id, level, hp: Math.round(st.hp * skew), attack: Math.round(st.attack * skew), armor: Math.round(st.armor * skew), mobility: st.mobility, camo: 'default', emblem: 'none' };
  });
  return { id: `bot:${slot}`, nickname: BOT_NAMES[(slot + Math.floor(rng() * 3)) % BOT_NAMES.length], level: Math.max(1, lvl + slot - 1), rating: state.pvp.rating + (slot - 1) * 40, bot: true, defense };
}
const DUEL_ARENAS = ['desert', 'hills', 'factory', 'coast'];
const DUEL_WEATHER = ['clear', 'rain', 'sand', 'fog'];
const ROLE_BY_CLASS = { arty: 'skirmisher', light: 'skirmisher', heavy: 'guardian', td: 'assault', medium: 'assault' };
function startDuel(state, ctx, { opponentId, squad }) {
  if (state.expedition) fail('expedition_active', 'Сначала завершите или сверните экспедицию.', 409);
  if (state.battle) fail(state.battle.status === 'active' ? 'battle_active' : 'claim_pending', state.battle.status === 'active' ? 'Сначала завершите текущий бой.' : 'Сначала заберите награду за прошлый бой.', 409);
  if (commanderLevel(state) < D.PVP.minLevel) fail('commander_level', `Дуэли открываются с ${D.PVP.minLevel} уровня командира.`);
  if (state.pvp.used >= D.PVP.dailyTickets) fail('no_tickets', 'Дуэльные жетоны на сегодня закончились. Они обновляются каждые сутки.');
  throwIf(checkSquad(state, null, squad));
  let opp;
  if (typeof opponentId === 'string' && /^bot:[0-2]$/.test(opponentId)) opp = makeBot(state, Number(opponentId.slice(4)), ctx.now);
  else {
    opp = ctx.opponent;
    if (!opp || opp.id !== opponentId || !Array.isArray(opp.defense) || !opp.defense.length) fail('bad_opponent', 'Соперник недоступен. Обновите список.');
    if (Math.abs(opp.rating - state.pvp.rating) > D.PVP.maxWindow) fail('bad_opponent', 'Соперник слишком далёк по рейтингу.');
    if (state.pvp.recent.some((r) => r.id === opp.id)) fail('recent_opponent', 'С этим игроком вы уже сражались сегодня.');
  }
  const enemies = opp.defense.map((d) => ({ d, def: D.TANK_BY_ID[d.tankId] })).filter((x) => x.def)
    .map(({ d, def }) => B.makeSnapshotUnit(def, d, ROLE_BY_CLASS[def.class]));
  if (!enemies.length) fail('bad_opponent', 'У соперника нет боеспособного отряда.');
  const rng = seededRng(`${opp.id}:${dayKey(ctx.now)}:${state.pvp.used}`);
  const mission = { id: 'pvp', name: `Дуэль: ${opp.nickname}`, arena: DUEL_ARENAS[Math.floor(rng() * 4)], weather: DUEL_WEATHER[Math.floor(rng() * 4)], diff: 1, turnLimit: D.PVP.turnLimit, armorBonus: 0 };
  const base = bonusesOf(state);
  const units = squad.map((id) => {
    const eff = crewEffects(state, id);
    return B.makePlayerUnit(D.TANK_BY_ID[id], state.tanks[id].level, combinedBonuses(state, id, base), mission, eff);
  });
  state.squad = [...squad];
  state.pvp.used += 1;
  if (!opp.bot) state.pvp.recent.push({ id: opp.id, t: ctx.now });
  state.battle = B.createBattle({
    id: nextId(state), mission, squad: units, enemies, now: ctx.now, freeRepairs: D.freeRepairs(state.buildings.repair), repairPct: 8 * state.buildings.repair,
    title: mission.name, pvp: { opponent: { id: opp.id, nickname: opp.nickname, level: opp.level, rating: opp.rating, bot: Boolean(opp.bot) } },
  });
  pushEvent(state, 'battle', `Начата дуэль против ${opp.nickname}.`, ctx.now);
}
function finishDuel(state, ctx) {
  const b = state.battle; const won = b.status === 'won'; const p = state.pvp; const opp = b.pvp.opponent;
  const K = opp.bot ? D.PVP.kBot : D.PVP.kPlayer;
  const expected = 1 / (1 + Math.pow(10, (opp.rating - p.rating) / 400));
  const delta = Math.round(K * ((won ? 1 : 0) - expected));
  const before = p.rating;
  p.rating = Math.max(0, p.rating + delta);
  p.bestEver = Math.max(p.bestEver, p.rating);
  p.played += 1; if (won) p.wins += 1; else p.losses += 1;
  const mul = opp.bot ? D.PVP.botMul : 1;
  const base = won ? D.PVP.win : D.PVP.loss;
  b.reward = { credits: Math.round((base.credits || 0) * mul), steel: Math.round((base.steel || 0) * mul), scrap: Math.round((base.scrap || 0) * mul), science: 0, fuel: 0, xp: Math.round((base.xp || 0) * mul), bonus: false, firstClear: false, event: false, rating: p.rating - before };
  state.stats.battles += 1;
  track(state, 'battles');
  grantCrewXp(state, b.squad, won, false);
  addPassXp(state, D.PASS.xp.pvp);
  if (won) addClanPoints(state, D.CLAN.points.pvp + state.buildings.liaison);
  pushEvent(state, won ? 'win' : 'loss', `${won ? 'Победа' : 'Поражение'} в дуэли против ${opp.nickname} (${p.rating - before >= 0 ? '+' : ''}${p.rating - before}).`, ctx.now);
}
function claimSeason(state, ctx) {
  const prev = state.pvp.prev;
  if (!prev || prev.claimed) fail('nothing_to_claim', 'Награды прошлого сезона уже получены или недоступны.', 409);
  const tier = D.PVP_TIERS.find((t) => t.id === prev.tier) || D.PVP_TIERS[0];
  prev.claimed = true;
  giveReward(state, tier.reward, ctx.now);
  pushEvent(state, 'reward', `Награда сезона «${D.seasonTitle(prev.season)}»: ${tier.name}.`, ctx.now);
}

// ---------- Кланы (очки и награды; состав клана хранится в БД) ----------
function addClanPoints(state, n) { state.clan.points += n; }
function claimClan(state, ctx) {
  const c = ctx.clan;
  if (!c || !c.inClan) fail('no_clan', 'Вы не состоите в клане.');
  if (state.clan.claimedWeek === state.clan.week) fail('already_claimed', 'Награда клана за эту неделю уже получена.', 409);
  if (c.total < D.clanGoal(c.members)) fail('not_done', 'Клан ещё не выполнил недельную цель.');
  state.clan.claimedWeek = state.clan.week;
  giveReward(state, D.CLAN.reward, ctx.now);
  addPassXp(state, 30);
  pushEvent(state, 'reward', 'Награда клана за неделю получена.', ctx.now);
}

function claimClanStage(state, ctx, { stageId }) {
  const stage = D.CLAN_STAGES.find((item) => item.id === stageId);
  if (!stage) fail('unknown_stage', 'Неизвестный этап операции.');
  const clan = ctx.clan;
  if (!clan?.inClan) fail('no_clan', 'Вы не состоите в клане.');
  if (clan.week !== state.clan.week) fail('clan_week_changed', 'Началась новая неделя. Откройте операцию ещё раз.', 409);
  state.clan.stagesClaimed ??= [];
  if (state.clan.stagesClaimed.includes(stage.id)) fail('already_claimed', 'Награда этапа уже получена.', 409);
  if (clan.total < Math.ceil(D.clanGoal(clan.members) * stage.ratio)) fail('not_done', 'Клан ещё не открыл этот этап.');
  if (state.clan.points < stage.minPoints) fail('not_done', `Личный вклад должен составлять ${stage.minPoints} очков.`);
  state.clan.stagesClaimed.push(stage.id);
  giveReward(state, stage.reward, ctx.now);
  pushEvent(state, 'reward', `Награда за этап операции «${stage.name}» получена.`, ctx.now);
}


// ---------- Модули, расходники, кампания, рейд ----------
export const grantTank = (state, id, now) => {
  if (state.tanks[id]) return false;
  state.tanks[id] = { level: 1, xp: 0, skills: {}, modules: { gun: 0, engine: 0, armor: 0 } };
  pushEvent(state, 'reward', `Получена особая машина: ${D.TANK_BY_ID[id].name}!`, now);
  return true;
};
function upgradeModule(state, ctx, { tankId, slot }) {
  const tank = state.tanks[tankId]; const def = D.TANK_BY_ID[tankId];
  if (!Object.hasOwn(state.tanks, tankId)) fail('not_owned', 'Машины нет в ангаре.');
  const mod = D.MODULES.find((m) => m.id === slot);
  if (!mod) fail('unknown_module', 'Неизвестный модуль.');
  const cur = tank.modules[slot] || 0;
  if (cur >= D.MODULE_MAX) fail('module_max', 'Модуль улучшен до максимума.');
  const next = cur + 1;
  if (state.buildings.lab < next) fail('lab_level', `Нужен исследовательский центр ${next} уровня.`);
  const cost = D.moduleCost(def, next);
  if (!canAfford(state, cost)) fail('no_resources', `Не хватает ресурсов: ${costText(missing(state, cost))}.`);
  spend(state, cost);
  tank.modules[slot] = next;
  pushEvent(state, 'upgrade', `${def.name}: модуль «${mod.name}» ${next} ур.`, ctx.now);
}
function craftItem(state, ctx, { itemId, qty }) {
  const it = D.ITEM_BY_ID[itemId];
  if (!it) fail('unknown_item', 'Неизвестный расходник.');
  if (state.buildings.repair < 1) fail('repair_level', 'Для изготовления расходников нужен ремонтный комплекс.');
  const n = Math.max(1, Math.min(5, Math.floor(Number(qty) || 1)));
  if ((state.items[itemId] || 0) + n > it.max) fail('stock_full', `Запас ограничен: не больше ${it.max}.`);
  const cost = Object.fromEntries(Object.entries(it.cost).map(([k, v]) => [k, v * n]));
  if (!canAfford(state, cost)) fail('no_resources', `Не хватает ресурсов: ${costText(missing(state, cost))}.`);
  spend(state, cost);
  state.items[itemId] = (state.items[itemId] || 0) + n;
}
function claimChapter(state, ctx, { chapterId }) {
  const ch = D.CAMPAIGN.find((c) => c.id === chapterId);
  if (!ch) fail('not_found', 'Глава не найдена.', 404);
  if (state.campaign.claimed.includes(ch.id)) fail('already_claimed', 'Награда главы уже получена.', 409);
  if (!ch.stages.every((st) => state.missionClears[st.id])) fail('not_done', 'Сначала пройдите все этапы главы.');
  state.campaign.claimed.push(ch.id);
  giveReward(state, ch.reward, ctx.now);
  addPassXp(state, 50);
  pushEvent(state, 'reward', `${ch.title}: глава завершена, награда получена.`, ctx.now);
}
const RAID_ROLES = ['assault', 'skirmisher', 'guardian'];
/** Враги волны бесконечного рейда: детерминированы по игроку, дню, попытке и номеру волны. */
export function makeRaidWave(state, wave, now) {
  const rng = seededRng(`${state.createdAt}:${dayKey(now)}:raid${state.raid.used}:${wave}`);
  const tier = wave <= 4 ? 1 : wave <= 8 ? 2 : wave <= 13 ? 3 : wave <= 20 ? 4 : 5;
  const pool = D.TANKS.filter((t) => !t.special && t.tier <= tier && t.tier >= Math.max(1, tier - 1));
  const boss = wave % 5 === 0;
  const count = boss ? 1 : Math.min(3, 1 + Math.floor((wave - 1) / 7));
  const level = Math.max(1, Math.min(16, 1 + Math.floor(wave * 0.7)));
  const ctxm = { arena: 'desert', diff: 0.8 + wave * 0.03 };
  return Array.from({ length: count }, (_, i) => B.makeEnemyUnit(pool[Math.floor(rng() * pool.length)], level, boss ? 'boss' : RAID_ROLES[(i + wave) % 3], ctxm));
}
export const raidCost = (state, bonuses = bonusesOf(state)) => Math.max(1, Math.ceil(D.RAID.fuel * (1 + bonuses.fuelCostPct / 100)));
function startRaid(state, ctx, { squad, entry, lead }) {
  if (state.expedition) fail('expedition_active', 'Сначала завершите или сверните экспедицию.', 409);
  if (state.battle) fail(state.battle.status === 'active' ? 'battle_active' : 'claim_pending', state.battle.status === 'active' ? 'Сначала завершите текущий бой.' : 'Сначала заберите награду за прошлый бой.', 409);
  if (commanderLevel(state) < D.RAID.minLevel) fail('commander_level', `Рейд открывается с ${D.RAID.minLevel} уровня командира.`);
  if (state.raid.used >= D.RAID.attempts) fail('no_attempts', 'Попытки рейда на сегодня закончились. Они обновляются каждые сутки.');
  throwIf(checkSquad(state, null, squad));
  if (entry !== undefined && (typeof entry !== 'string' || !Object.hasOwn(D.RAID_ENTRIES, entry))) fail('unknown_entry', 'Неизвестная точка входа.');
  if (lead !== undefined && !squad.includes(lead)) fail('invalid_lead', 'Первая машина должна состоять в отряде.');
  if (lead !== undefined) squad = [lead, ...squad.filter((id) => id !== lead)];
  const cost = raidCost(state);
  if (floorRes(state, 'fuel') < cost) fail('no_fuel', `Не хватает топлива: нужно ${cost}.`);
  state.res.fuel -= cost;
  state.raid.used += 1;
  const mission = { id: 'raid', name: 'Бесконечный рейд', arena: 'desert', weather: 'clear', diff: 1, turnLimit: 0, armorBonus: 0.05 };
  const base = bonusesOf(state);
  const units = squad.map((id) => B.makePlayerUnit(D.TANK_BY_ID[id], state.tanks[id].level, combinedBonuses(state, id, base), mission, crewEffects(state, id)));
  if (entry === 'gate') units[0].shield = 1;
  if (entry === 'relay') units[0].aim = 18;
  state.squad = [...squad];
  state.battle = B.createBattle({
    id: nextId(state), mission, squad: units, enemies: makeRaidWave(state, 1, ctx.now), now: ctx.now,
    freeRepairs: D.freeRepairs(state.buildings.repair), repairPct: 8 * state.buildings.repair, title: 'Бесконечный рейд', raid: { wave: 1, entry: entry ?? null },
  });
  pushEvent(state, 'battle', 'Начат бесконечный рейд.', ctx.now);
}
function nextRaidWave(state, ctx, b) {
  b.raid.wave += 1;
  b.enemies = makeRaidWave(state, b.raid.wave, ctx.now); b.foe = 0; b.status = 'active';
  for (const u of b.squad) if (u.hp > 0) { u.hp = Math.min(u.maxHp, u.hp + Math.round(u.maxHp * D.RAID.healPct)); u.energy = 3; u.shield = 0; u.aim = 0; u.smoke = false; }
  B.pushLog(b, `Волна ${b.raid.wave}! Отряд получает полевой ремонт.`);
}
function finishRaid(state, ctx) {
  const b = state.battle; const waves = Math.max(0, b.raid.wave - 1);
  recordFestival(state, 'waves', waves, ctx.now);
  const base = D.raidReward(waves); const bonuses = bonusesOf(state);
  const mul = 1 + bonuses.rewardPct / 100; const xpMul = 1 + (bonuses.xpPct + state.buildings.training * 3) / 100;
  b.reward = { credits: Math.round(base.credits * mul), steel: Math.round(base.steel * mul), scrap: Math.round(base.scrap * mul), science: base.science, fuel: 0, xp: Math.round(base.xp * xpMul), bonus: false, firstClear: false, event: false, waves };
  const record = waves > state.raid.best;
  state.raid.best = Math.max(state.raid.best, waves);
  state.stats.battles += 1; state.stats.raidRuns += 1;
  track(state, 'battles');
  grantCrewXp(state, b.squad, waves >= 5, false);
  addPassXp(state, Math.min(30, waves * 2));
  if (waves > 0) addClanPoints(state, Math.min(20, waves));
  pushEvent(state, waves >= 5 ? 'win' : 'loss', `Рейд завершён: пройдено волн — ${waves}${record && waves > 0 ? ' (новый рекорд!)' : ''}.`, ctx.now);
}
function claimWar(state, ctx) {
  const c = ctx.clanWar; const prev = state.clan.prevWeek;
  if (!c || !c.inClan || c.rank == null) fail('no_war', 'Итогов клановой войны нет: вступите в клан и играйте неделю.');
  if (prev < 0) fail('no_war', 'Прошлая неделя ещё не завершена.');
  if (state.clan.warClaimedWeek === prev) fail('already_claimed', 'Награда за клановую войну уже получена.', 409);
  if (state.clan.prevPoints < D.WAR.minPoints) fail('not_done', `Нужно набрать минимум ${D.WAR.minPoints} очков за неделю лично.`);
  const band = D.warBand(c.rank);
  state.clan.warClaimedWeek = prev;
  giveReward(state, band.reward, ctx.now);
  addPassXp(state, 40);
  pushEvent(state, 'reward', `Клановая война: ${band.name} (место ${c.rank}). Награда получена.`, ctx.now);
}

function buySupply(state, ctx, { offerId }) {
  const offer = D.SUPPLIES.find((row) => row.id === offerId);
  if (!offer) fail('not_found', 'Поставка не найдена.', 404);
  const day = dayKey(ctx.now);
  if (state.supplies?.day !== day) state.supplies = { day, counts: {} };
  const count = state.supplies.counts[offer.id] || 0;
  if (count >= offer.limit) fail('supply_limit', 'Лимит этой поставки на сегодня исчерпан.', 409);
  if (!canAfford(state, { credits: offer.price })) fail('no_resources', 'Не хватает кредитов.');
  const caps = capsOf(state);
  if (Object.entries(offer.reward).some(([kind, qty]) => Object.hasOwn(caps, kind) && floorRes(state, kind) + qty > caps[kind])) fail('storage_full', 'На складе нет места.');
  spend(state, { credits: offer.price });
  giveReward(state, offer.reward, ctx.now);
  state.supplies.counts[offer.id] = count + 1;
  pushEvent(state, 'reward', `Обмен в магазине: «${offer.title}».`, ctx.now);
}

function toggleFavorite(state, ctx, { tankId }) {
  if (typeof tankId !== 'string' || !Object.hasOwn(D.TANK_BY_ID, tankId)) fail('not_found', 'Машина не найдена.', 404);
  const index = state.favorites.indexOf(tankId);
  if (index >= 0) state.favorites.splice(index, 1);
  else state.favorites.push(tankId);
}
function claimFestivalReward(state, ctx, { rewardId }) {
  if (ctx.now < FESTIVAL.startsAt || ctx.now >= FESTIVAL.claimUntil) fail('festival_closed', 'Выдача наград фестиваля закрыта.', 409);
  const contract = WINTER_CONTRACTS.find((item) => item.id === rewardId);
  const milestone = WINTER_MILESTONES.find((item) => item.id === rewardId);
  const item = contract ?? milestone;
  if (!item) fail('not_found', 'Такой награды фестиваля нет.', 404);
  const save = festivalSave(state);
  const claims = contract ? save.claimed : save.milestones;
  if (claims.includes(item.id)) fail('already_claimed', 'Награда уже получена.', 409);
  if (contract && ctx.now < contract.startsAt) fail('festival_locked', 'Глава ещё не открылась.', 409);
  const progress = contract ? (contract.metric === 'parcel' ? Math.min(save.parcels, contract.goal) : save.progress[item.id] || 0) : save.claimed.length;
  if (progress < item.goal) fail('not_done', 'Условие награды ещё не выполнено.');
  claims.push(item.id);
  giveReward(state, item.reward, ctx.now);
  grantProfileReward(state, item.reward);
  if (item.reward.camo) {
    state.grantedCosmetics ??= [];
    if (!state.grantedCosmetics.includes(item.reward.camo)) state.grantedCosmetics.push(item.reward.camo);
  }
  pushEvent(state, 'reward', `Полярные огни · ${item.name}.`, ctx.now);
}

function claimWinterParcel(state, ctx) {
  if (!festivalActive(ctx.now)) fail('festival_closed', 'Посылки выдаются во время фестиваля.', 409);
  const save = festivalSave(state);
  const day = Math.floor(ctx.now / DAY);
  if (save.lastParcel === day || save.parcels >= WINTER_PARCELS.length) fail('already_claimed', 'Праздничная посылка уже получена.', 409);
  giveReward(state, WINTER_PARCELS[save.parcels], ctx.now);
  save.parcels += 1;
  save.lastParcel = day;
  pushEvent(state, 'reward', `Получена праздничная посылка ${save.parcels}/${WINTER_PARCELS.length}.`, ctx.now);
}

function lightWinterBeacon(state, ctx, { day, symbols }) {
  if (!festivalActive(ctx.now)) fail('festival_closed', 'Маяк работает во время фестиваля.', 409);
  if (day !== Math.floor(ctx.now / DAY)) fail('beacon_changed', 'Подсказка обновилась. Откройте пульт ещё раз.', 409);
  const save = festivalSave(state);
  if (save.lastBeacon === day) fail('already_claimed', 'Маяк уже работает. Новый сигнал появится завтра.', 409);
  const { answer } = beaconPattern(state.createdAt, ctx.now);
  if (!Array.isArray(symbols) || symbols.length !== answer.length || answer.some((value, index) => symbols[index] !== value)) {
    fail('wrong_signal', 'Сигнал не совпал. Проверьте два смещения.');
  }
  save.lastBeacon = day;
  recordFestival(state, 'beacon', 1, ctx.now);
  giveReward(state, { credits: 60, science: 12 }, ctx.now);
  pushEvent(state, 'reward', 'Сигнальный маяк зажжён.', ctx.now);
}

const HANDLERS = {
  'festival/claim': claimFestivalReward, 'festival/parcel': claimWinterParcel, 'festival/beacon': lightWinterBeacon,
  'profile/style': equipProfile, 'tank/favorite': toggleFavorite, 'supply/buy': buySupply,
  'build/start': startBuilding, 'build/cancel': cancelBuilding, 'build/plan': setBuildPlan, 'base/collect': collectBaseOutput,
  'tank/produce': produceTank, 'tank/produce-cancel': cancelProduction, 'tank/upgrade': upgradeTank, 'squad/set': setSquad,
  'research/start': startResearch, 'research/cancel': cancelResearch, 'research/plan': setResearchPlan,
  'expedition/start': startExpedition, 'expedition/route': expeditionRoute, 'expedition/repair': repairExpedition, 'expedition/continue': continueExpedition, 'expedition/cancel': cancelExpedition, 'intro/start': startIntro,
  'battle/start': startBattle, 'battle/action': battleAction, 'battle/claim': claimBattle,
  'quest/claim': claimQuest, 'weekly/claim': claimWeekly, 'tank/skill': learnSkill, 'tank/respec': respecCrew, 'pass/claim': claimPass, 'cosmetic/equip': equipCosmetic, 'pvp/defense': setDefense, 'pvp/start': startDuel, 'pvp/season-claim': claimSeason, 'clan/claim': claimClan, 'clan/stage-claim': claimClanStage, 'clan/war-claim': claimWar, 'tank/module': upgradeModule, 'item/craft': craftItem, 'raid/start': startRaid, 'campaign/claim': claimChapter, 'profile/notify': setNotify, 'referral/claim': claimReferral, 'tutorial/claim': claimTutorial, 'tutorial/skip': skipTutorial, 'bonus/claim': claimBonus, 'achievement/claim': claimAchievement, 'profile/nickname': setNickname,
};
export const ACTION_NAMES = Object.keys(HANDLERS);

/**
 * Выполняет игровое действие над копией состояния. Возвращает новое состояние;
 * исходный объект не меняется, так что при ошибке ничего не сохраняется.
 */
export function perform(state, action, payload, opts) {
  const handler = HANDLERS[action];
  if (!Object.hasOwn(HANDLERS, action)) fail('unknown_action', 'Неизвестное действие.', 404);
  const ctx = { now: opts.now, rng: opts.rng || Math.random, timeScale: opts.timeScale || 1, referral: opts.referral || null, opponent: opts.opponent || null, clan: opts.clan || null, clanWar: opts.clanWar || null };
  const next = structuredClone(state);
  settle(next, ctx.now);
  const requestId = typeof opts.requestId === 'string' && /^[\w-]{8,64}$/.test(opts.requestId) ? opts.requestId : null;
  if (requestId && next.recent.includes(requestId)) fail('duplicate_request', 'Запрос уже был обработан.', 409);
  const fields = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {};
  for (const key of ['buildingId', 'tankId', 'techId', 'missionId', 'slot', 'itemId']) {
    if (action === 'build/plan' && key === 'buildingId' && fields[key] === null) continue;
    if (action === 'research/plan' && key === 'techId' && fields[key] === null) continue;
    if (Object.hasOwn(fields, key) && (typeof fields[key] !== 'string' || !/^[a-z0-9_]{1,40}$/i.test(fields[key]))) fail('invalid_id', 'Некорректный идентификатор.');
  }
  handler(next, ctx, fields);
  markEventsSeen(next);
  if (requestId) { next.recent.unshift(requestId); next.recent.length = Math.min(next.recent.length, RECENT_LIMIT); }
  return next;
}
