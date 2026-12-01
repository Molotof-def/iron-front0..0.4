const lines = [
  ['Лёгкие', 'Вектор', 'light', 'Искра,Стриж,Рябь,Клёст,Кайман,Мираж,Янтарь,Песец,Игла,Овод,Трассер,Скиф,Грань', 'Манёвренная разведка и аркадное уклонение.'],
  ['Средние', 'Горизонт', 'medium', 'Рубеж,Шельф,Фарватер,Штиль,Ротор,Фрегат,Смена,Вереск,Лоцман,Флюгер,Скат,Фьорд,Дозор', 'Универсальная платформа с усиленным полевым ремонтом.'],
  ['Тяжёлые', 'Монолит', 'heavy', 'Кряж,Валун,Утёс,Створ,Карьер,Форт,Обсидиан,Плато,Зубр,Молот,Кедр,Эскарп,Заслон', 'Тяжёлый корпус помогает поглощать урон в защитной стойке.'],
  ['Энергетические', 'Гелиос', 'arty', 'Импульс,Кварц,Коронограф,Люмен,Пульсар,Ореол,Спектр,Зенит,Неон,Аврора,Ион,Фотон,Затмение', 'Синтетический импульс задевает несколько целей.'],
  ['Футуристические', 'Апогей', 'td', 'Блик,Линза,Стратос,Купол,Параллакс,Эхо,Орбита,Меридиан,Эклиптика,Азимут,Сигнал,Перигей,Радиант', 'Первый импульс в бою получает аркадный бонус засады.'],
  ['Экспериментальные', 'Реверс', 'td', 'Контур,Дельта,Модуль,Нуль,Фаза,Каскад,Узел,Петля,Разлом,Сдвиг,Порог,Сегмент,Шов', 'Испытательная платформа с усиленным первым импульсом.'],
  ['Сезонные', 'Солнцестояние', 'medium', 'Мороз,Иней,Оттепель,Ледоход,Туман,Гроза,Ливень,Заря,Суховей,Снегопад,Метель', 'Маневровая серия с ускоренным полевым ремонтом.'],
  ['Коллекционные', 'Архив', 'heavy', 'Атлас,Свиток,Обелиск,Барельеф,Реликт,Печать,Фолиант,Хроника,Камертон,Призма,Компас', 'Коллекционная платформа с усиленной защитной стойкой.'],
];
const rarities = ['Обычная', 'Необычная', 'Редкая', 'Эпическая', 'Легендарная', 'Мифическая', 'Эксклюзивная'];
export const fictionalTanks = lines.flatMap(([collection, studio, cls, names, desc], family) =>
  names.split(',').map((name, variant) => {
    const tier = Math.min(5, 1 + Math.floor(variant / 3));
    const heavy = cls === 'heavy';
    const support = cls === 'arty' || cls === 'td';
    const profile = variant % 3;
    const price = 180 + 65 * variant + 17 * family;
    const seasonTier = family === 6 && variant === 10 ? 100 : null;
    return {
      id: `if_${family}_${variant}`, name, country: studio, collection, class: cls,
      rarity: rarities[Math.min(6, Math.floor(variant / 2))], tier, shape: 40 + family * 16 + variant,
      hp: (heavy ? 135 : cls === 'light' ? 82 : 100) + variant * 6 + profile * 4,
      armor: (heavy ? 25 : support ? 12 : 16) + variant + profile * 2,
      attack: (support ? 36 : 22) + variant * 2 + (2 - profile) * 2,
      mobility: (cls === 'light' ? 49 : heavy ? 18 : 32) + variant + (2 - profile) * 3,
      desc: `${desc} ${['Приоритет отдан скорости.', 'Компоновка рассчитана на стабильность.', 'Дополнительные панели увеличивают стойкость корпуса.'][profile]}`,
      history: `Серия «${studio}», индекс ${String(variant + 1).padStart(2, '0')}. Вымышленная машина.`,
      cost: { credits: price, steel: Math.round(price * .4), scrap: tier * 11 },
      time: [0, 100, 240, 720, 1800, 4200][tier], reqHangar: tier, reqLevel: 1 + variant * 2,
      reqTech: tier < 3 ? null : heavy ? 'arm1' : support ? 'wpn1' : 'eng1',
      ...(seasonTier ? { special: { text: 'Награда за 100-й уровень пропуска' } } : {}),
    };
  })
);

const regions = [
  ['Северный пояс', 'Снежная дамба,Криостанция,Белый карьер,Станция «Полюс»,Ледяное зеркало', ['#6594a0','#273f50'], 'fog'],
  ['Затонувшая дуга', 'Мокрый док,Свайный квартал,Подводный архив,Эстакада прилива,Штормовой порт', ['#54a39a','#1a3940'], 'rain'],
  ['Пепельные острова', 'Базальтовое поле,Пепельная кромка,Чёрный кратер,Горячие террасы,Огненная кальдера', ['#bc7947','#50332c'], 'sand'],
  ['Неоновый контур', 'Транзитный узел,Сад антенн,Тихая развязка,Кольцо витрин,Терминал ночи', ['#a599d8','#3d3053'], 'clear'],
  ['Высокий разлом', 'Ветровая станция,Кварцевый каньон,Облако-9,Линзовая лаборатория,Обсерватория «Нуль»', ['#b2aa6d','#4d4a36'], 'fog'],
];
export const sectors = regions.flatMap(([region, names, palette, weather], band) =>
  names.split(',').map((name, node) => {
    const index = band * 5 + node;
    const id = `sector_${index}`;
    const playerArmor = (node + band) % 4;
    const enemyArmor = (node * 2 + band) % 6;
    return {
      id, name, region, band, node, palette, weather, playerArmor, enemyArmor,
      desc: `Модификатор арены: +${playerArmor} к броне отряда, +${enemyArmor} к броне противника.`,
      mission: {
        id, name, desc: `Вылазка в регионе «${region}». Следующий сектор откроется после победы.`,
        type: node === 4 ? 'boss' : ['recon', 'defense', 'capture', 'trial'][node],
        arena: id, weather, prev: node ? `sector_${index - 1}` : null, reqLevel: 1 + band * 3 + node,
        reqRadar: Math.floor(band / 2), fuel: 5 + band + node, diff: .64 + band * .15 + node * .09,
        turnLimit: 18 - node,
        enemies: [{ tankId: fictionalTanks[(index * 7) % fictionalTanks.length].id, level: 1 + band + Math.floor(node / 2), role: node === 4 ? 'boss' : ['skirmisher', 'guardian', 'assault'][node % 3] }],
        reward: { credits: 95 + index * 13, steel: 20 + index * 5, scrap: 10 + index * 2, science: 8 + index * 2, xp: 80 + index * 11 },
        bonus: node % 2 ? { noLoss: true } : { turns: 6 },
      },
    };
  })
);

const milestones = [
  ['wins', 'Победы', 5], ['battles', 'Завершённые бои', 8], ['tanks', 'Коллекция', 5],
  ['built', 'Строительство', 4], ['researched', 'Исследования', 1], ['bossWins', 'Победы над боссами', 2],
  ['commander', 'Уровень командира', 8], ['upgrades', 'Улучшения техники', 4],
];
export const overhaulAchievements = milestones.flatMap(([metric, name, step]) =>
  Array.from({ length: 19 }, (_, i) => {
    const goal = (i + 2) * step;
    return { id: `overhaul_${metric}_${goal}`, metric, goal, name: `${name} · ${goal}`, desc: `Достигните отметки ${goal}.`, reward: { credits: 70 + goal * 5, xp: 35 + goal * 2 } };
  })
);
