const DAY = 86_400_000;
const date = (value) => Date.parse(value + 'T00:00:00Z');

export const FESTIVAL = {
  id: 'winter-2026',
  title: 'Полярные огни',
  startsAt: date('2026-12-10'),
  endsAt: date('2027-01-18'),
  claimUntil: date('2027-01-25'),
};

const chapters = [
  ['Зажечь огни', '2026-12-10', [
    ['lights', 'Огни штаба', 'Соберите производственные запасы 3 раза.', 'collect', 3, { credits: 220, steel: 80 }],
    ['relay', 'Первый сигнал', 'Настройте маяк 2 раза в разные дни.', 'beacon', 2, { science: 50, fuel: 8 }],
    ['blueprints', 'Зимняя смена', 'Завершите строительство или улучшение здания.', 'build', 1, { credits: 280, scrap: 65 }],
  ]],
  ['Северный конвой', '2026-12-17', [
    ['convoy', 'Путевой журнал', 'Заберите награду за 3 ежедневных задания.', 'quests', 3, { steel: 100, science: 35 }],
    ['lantern', 'Полярный маршрут', 'Пройдите суммарно 3 волны в бесконечных рейдах.', 'waves', 3, { credits: 380, fuel: 12 }],
    ['frost', 'Морозостойкость', 'Завершите одно исследование.', 'research', 1, { credits: 240, science: 60 }],
  ]],
  ['Новогодняя вахта', '2026-12-25', [
    ['gifts', 'Посылки с Севера', 'Получите 3 праздничные посылки в разные дни.', 'parcel', 3, { credits: 420, scrap: 100 }],
    ['midnight', 'Новогодний эфир', 'Настройте маяк 3 раза в разные дни.', 'beacon', 3, { credits: 350, science: 80 }],
    ['watch', 'Дежурный патруль', 'Одержите 2 победы в одиночных операциях или кампании.', 'wins', 2, { steel: 150, fuel: 15 }],
  ]],
  ['Рассвет над базой', '2027-01-04', [
    ['foundry', 'Резерв для весны', 'Соберите производственные запасы 5 раз.', 'collect', 5, { credits: 450, steel: 120 }],
    ['horizon', 'Дальний горизонт', 'Пройдите суммарно 6 волн в бесконечных рейдах.', 'waves', 6, { credits: 520, scrap: 140 }],
    ['survey', 'Архив наблюдений', 'Заберите награду за 5 ежедневных заданий.', 'quests', 5, { steel: 175, science: 75 }],
  ]],
];

export const WINTER_CONTRACTS = chapters.flatMap(([chapter, starts, tasks]) =>
  tasks.map(([id, name, description, metric, goal, reward]) => ({
    id, name, description, metric, goal, reward, chapter, startsAt: date(starts),
  })));

export const WINTER_MILESTONES = [
  { id: 'ice_frame', name: 'Рамка «Ледяное стекло»', goal: 3, reward: { frame: 'iceglass', steel: 100 } },
  { id: 'ice_camo', name: 'Камуфляж «Полярная ночь»', goal: 6, reward: { camo: 'polar_night', credits: 500 } },
  { id: 'ice_title', name: 'Титул «Хранитель огней»', goal: 9, reward: { title: 'lamplighter', avatar: 'northlight', science: 100 } },
];

export const WINTER_PARCELS = [
  { credits: 160, fuel: 6 }, { steel: 110 }, { scrap: 90 }, { science: 50 },
  { credits: 330, steel: 75 }, { fuel: 14, scrap: 80 }, { credits: 500, steel: 150, science: 80 },
];

export const festivalActive = (now) => now >= FESTIVAL.startsAt && now < FESTIVAL.endsAt;

const blank = () => ({ progress: {}, claimed: [], milestones: [], parcels: 0, lastParcel: null, lastBeacon: null });
const festivalState = (state) => state.festivals?.[FESTIVAL.id] ?? blank();

export function festivalSave(state) {
  state.festivals ??= {};
  return state.festivals[FESTIVAL.id] ??= blank();
}

export function recordFestival(state, metric, amount, at) {
  if (metric === 'parcel' || amount <= 0 || !festivalActive(at)) return;
  for (const contract of WINTER_CONTRACTS) {
    if (contract.metric !== metric || at < contract.startsAt) continue;
    const { progress } = festivalSave(state);
    progress[contract.id] = Math.min(contract.goal, (progress[contract.id] || 0) + amount);
  }
}

// Вымышленный шифр для ежедневной мини-игры. Порядок задаётся двумя подсказками и первым символом.
export function beaconPattern(createdAt, now) {
  const day = Math.floor(now / DAY);
  const seed = Math.imul(day + Math.floor(createdAt / 1000), 2654435761) >>> 0;
  const first = seed % 4;
  const offsets = [1 + ((seed >>> 8) % 3), 1 + ((seed >>> 20) % 3)];
  const second = (first + offsets[0]) % 4;
  return { first, offsets, answer: [first, second, (second + offsets[1]) % 4] };
}

export function festivalView(state, now) {
  const save = festivalState(state);
  const day = Math.floor(now / DAY);
  const phase = now < FESTIVAL.startsAt ? 'upcoming' : festivalActive(now) ? 'active' : now < FESTIVAL.claimUntil ? 'claim' : 'archive';
  const { first, offsets } = beaconPattern(state.createdAt, now);
  const contracts = WINTER_CONTRACTS.map(({ metric, ...item }) => ({
    metric,
    ...item, progress: metric === 'parcel' ? Math.min(save.parcels, item.goal) : (save.progress[item.id] || 0), claimed: save.claimed.includes(item.id),
  }));
  return {
    ...FESTIVAL, phase, contracts, completed: contracts.filter((item) => item.claimed).length,
    milestones: WINTER_MILESTONES.map((item) => ({ ...item, claimed: save.milestones.includes(item.id) })),
    parcels: { claimed: save.parcels, claimedToday: save.lastParcel === day, rewards: WINTER_PARCELS },
    beacon: { day, first, offsets, solved: save.lastBeacon === day },
  };
}
