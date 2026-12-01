export const INTRO = { id: 'first_signal', name: 'Первый сигнал', arena: 'sector_5', weather: 'clear', turnLimit: 8, diff: .36 };

export const EXPEDITION = {
  fuel: 8, repairCost: 25, title: 'Затонувшая дуга',
  routes: [
    { id: 'road', name: 'Верхняя эстакада', description: 'Открытый путь к архиву. Подходит любому отряду.', arena: 'sector_8', final: 'Главный зал архива', guardian: 'if_2_3', reward: { credits: 220, steel: 80, xp: 100 } },
    { id: 'sluice', name: 'Обходной шлюз', description: 'Лёгкая машина проходит в узкий шлюз и находит склад деталей.', arena: 'sector_6', final: 'Ремонтное крыло архива', guardian: 'if_1_4', role: 'light', reward: { credits: 175, steel: 60, scrap: 55, xp: 105 } },
    { id: 'pump', name: 'Насосная станция', description: 'Энергетическая машина подаёт питание и открывает лабораторный отсек.', arena: 'sector_9', final: 'Энергетическое крыло архива', guardian: 'if_3_0', collection: 'Энергетические', reward: { credits: 170, steel: 65, science: 55, xp: 105 } },
  ],
};

export const matchesRoute = (route, tank) => route.role ? tank.class === route.role : route.collection ? tank.collection === route.collection : true;
