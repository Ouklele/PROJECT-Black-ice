/**
 * PROJECT: BLACK ICE — текстовые события уличного нуара.
 *
 * NOTE: это не «колода карточек» с фиксированным выбором. Файл сохранён как
 * набор затравок для нейро-GM: он может подхватить любую сцену как стартовую
 * или фон, но действия игрок описывает свободным текстом, а не кнопками CHOICE.
 *
 * Файл автономен: только типы и данные, без логики и внешних зависимостей.
 * Все числа в `consequences` — ДЕЛЬТЫ, а не абсолютные значения:
 *   cash, bank, debt — валюта;
 *   health, stamina, warmth, hunger, pain — единицы шкал игрока
 *     (hunger: минус = сытнее, pain: минус = легче);
 *   heat, suspicion — внимание полиции (0..100);
 *   wantedLevel — изменение уровня розыска (0..4);
 *   hours — потраченное время.
 * `conditions` — все поля необязательны; указанные должны выполняться
 * одновременно. Массивы `weather`/`surface` означают «любое из».
 */

export type NoirWeatherKind =
  | 'clear'
  | 'overcast'
  | 'fog'
  | 'drizzle'
  | 'rain'
  | 'freezing-rain'
  | 'sleet'
  | 'snow';

export type NoirSurfaceState = 'dry' | 'damp' | 'wet' | 'icy' | 'black-ice';

export type EventTag = 'weather' | 'crime' | 'legal-work' | 'police' | 'survival' | 'collectors';

/** Условия, при которых событие может быть предложено игроку. */
export interface EventConditions {
  minHour?: number;
  maxHour?: number;
  weather?: readonly NoirWeatherKind[];
  surface?: readonly NoirSurfaceState[];
  minWindKph?: number;
  minIceRisk?: number;
  minGrip?: number;
  maxGrip?: number;
  minCash?: number;
  maxCash?: number;
  minDebt?: number;
  maxHealth?: number;
  minHealth?: number;
  maxStamina?: number;
  minStamina?: number;
  minHunger?: number;
  maxWarmth?: number;
  minHeat?: number;
  minSuspicion?: number;
  minWantedLevel?: number;
  minRecords?: number;
  minInjuries?: number;
  minCollectorStrikes?: number;
  hasWarrant?: boolean;
  /** Все перечисленные флаги должны быть активны. */
  flags?: readonly string[];
}

/** Травма, которую может получить игрок в результате выбора. */
export interface EventInjury {
  label: string;
  severity: 1 | 2 | 3;
  bleedPerHour: number;
  remainingHours: number;
  permanent: boolean;
}

/** Уголовная запись, заводимая на игрока последствием. */
export interface EventRecord {
  label: string;
  severity: number;
  witnesses: boolean;
  evidence: boolean;
}

/** Что меняется в состоянии игры после выбора. */
export interface EventConsequences {
  cash: number;
  health: number;
  stamina: number;
  heat: number;
  suspicion: number;
  wantedLevel: number;
  bank?: number;
  debt?: number;
  hunger?: number;
  warmth?: number;
  pain?: number;
  hours?: number;
  collectorStrikes?: number;
  warrant?: boolean;
  evidence?: boolean;
  witnesses?: boolean;
  injury?: EventInjury;
  record?: EventRecord;
  /** Флаги, которые добавляются в состояние игры. */
  flags?: readonly string[];
}

export interface EventChoice {
  id: string;
  label: string;
  /** Короткая подсказка о риске, показываемая до выбора. */
  hint?: string;
  consequences: EventConsequences;
  outcomeText: string;
}

export interface NoirEvent {
  id: string;
  title: string;
  description: string;
  conditions: EventConditions;
  tags?: readonly EventTag[];
  /** Относительный вес при случайном выборе из подходящих событий. */
  weight?: number;
  choices: EventChoice[];
}

export const NOIR_EVENTS: NoirEvent[] = [
  {
    id: 'black-ice-crossing',
    title: 'Чёрный лёд под подъездом',
    description:
      'Утренний дождь замерз на тротуаре. Под фонарём — идеальное зеркало, а за спиной уже сигналят. Три шага до перехода и ни одного нормального.',
    tags: ['weather', 'survival'],
    weight: 3,
    conditions: {
      surface: ['icy', 'black-ice'],
      minIceRisk: 0.55,
      maxGrip: 0.45,
    },
    choices: [
      {
        id: 'detour',
        label: 'Обойти через дворы',
        hint: 'Долго, но цело',
        consequences: {
          cash: 0,
          health: 0,
          stamina: -12,
          heat: 0,
          suspicion: 0,
          wantedLevel: 0,
          hours: 1,
        },
        outcomeText:
          'Ты идёшь по укатанному снегу, держась за шершавую стену. Кто-то в окне просто смотрит. Переход остаётся позади, когда смена фонарей уже заканчивается.',
      },
      {
        id: 'sprint',
        label: 'Скользить напрямую',
        hint: 'Быстро, но можно упасть',
        consequences: {
          cash: 0,
          health: -18,
          stamina: -14,
          heat: 0,
          suspicion: 0,
          wantedLevel: 0,
          hours: 0,
          pain: 12,
          injury: {
            label: 'Ушиб копчика на льду',
            severity: 2,
            bleedPerHour: 0,
            remainingHours: 20,
            permanent: false,
          },
        },
        outcomeText:
          'Ноги уезжают раньше, чем успевает сработать рассудок. Боком — о бордюр. В кармане почему-то чужой ключ, а на коленке — новая трещина.',
      },
      {
        id: 'ask-salt',
        label: 'Купить горсть соли у дворника',
        hint: 'Стоит недорого',
        consequences: {
          cash: -60,
          health: 0,
          stamina: -4,
          heat: 0,
          suspicion: 0,
          wantedLevel: 0,
          hours: 0,
        },
        outcomeText:
          'Дворник кивает, будто ты попросил не соль, а разрешение пройти. Подсыпает из ведра, не глядя в глаза. Лёд сдаётся без боя.',
      },
    ],
  },
  {
    id: 'freezing-rain-overpass',
    title: 'Ледяной дождь под эстакадой',
    description:
      'Дождь идёт наискосок: ни капли сверху, только иглы. Под эстакадой сухо, но там уже стоят люди в противогазах и с фонарями. До метро — семь минут бегом.',
    tags: ['weather', 'survival'],
    weight: 3,
    conditions: {
      weather: ['freezing-rain'],
      minWindKph: 18,
      maxWarmth: 55,
    },
    choices: [
      {
        id: 'wait-it-out',
        label: 'Переждать под аркой',
        consequences: {
          cash: 0,
          health: -4,
          stamina: -8,
          heat: 0,
          suspicion: 0,
          wantedLevel: 0,
          hours: 2,
          warmth: -8,
        },
        outcomeText:
          'Два часа тикают каплями по бетону. На рукаве намерзает корка. Ты выходишь, когда дождь наконец решает, кем ему быть — водой или льдом.',
      },
      {
        id: 'run',
        label: 'Бежать до метро',
        consequences: {
          cash: 0,
          health: -14,
          stamina: -20,
          heat: 0,
          suspicion: 0,
          wantedLevel: 0,
          hours: 0,
          warmth: -12,
          pain: 8,
          injury: {
            label: 'Ссадины при падении на мокрый лёд',
            severity: 1,
            bleedPerHour: 0,
            remainingHours: 12,
            permanent: false,
          },
        },
        outcomeText:
          'Три падения на семи минутах. В метро тебя встречают тёплым воздухом и чужим взглядом: на локте свежая ссадина, на совести — тоже.',
      },
      {
        id: 'taxi',
        label: 'Отдать последнее таксисту',
        consequences: {
          cash: -220,
          health: 0,
          stamina: -2,
          heat: 0,
          suspicion: 0,
          wantedLevel: 0,
          hours: 1,
          warmth: 6,
        },
        outcomeText:
          'Водитель не включает счётчик, просто кивает в сторону тепловой карты на телефоне. Двести двадцать — цена сухого пальто и молчания.',
      },
    ],
  },
  {
    id: 'sleet-bus-stop',
    title: 'Автобус, который не пришёл',
    description:
      'Табло на остановке мигает вместо времени. Слякоть под подошвами, ветер под шину. Последняя маршрутка ушла восемь минут назад.',
    tags: ['weather', 'survival'],
    weight: 2,
    conditions: {
      weather: ['sleet', 'snow'],
      maxWarmth: 40,
    },
    choices: [
      {
        id: 'keep-waiting',
        label: 'Постоять ещё',
        consequences: {
          cash: 0,
          health: -6,
          stamina: -6,
          heat: 0,
          suspicion: 0,
          wantedLevel: 0,
          hours: 1,
          warmth: -14,
        },
        outcomeText:
          'Автобус так и не пришёл. Зато пришла уборщица с лопатой и сказала, что остановку перенесли ещё прошлой зимой.',
      },
      {
        id: 'walk',
        label: 'Пешком через слякоть',
        consequences: {
          cash: 0,
          health: -3,
          stamina: -18,
          heat: 0,
          suspicion: 0,
          wantedLevel: 0,
          hours: 2,
          warmth: -10,
        },
        outcomeText:
          'Два квартала пешком — как два дня. Над головой мигает реклама кредитов, и в этом есть какая-то честность.',
      },
      {
        id: 'rideshare',
        label: 'Найти попутчика через приложение',
        consequences: {
          cash: -90,
          health: 0,
          stamina: -3,
          heat: 0,
          suspicion: 0,
          wantedLevel: 0,
          hours: 0,
          warmth: 4,
        },
        outcomeText:
          'Машина подъезжает через четыре минуты. Водитель молчит и везёт, куда попросили. Девяносто — плата за то, чтобы не разговаривать.',
      },
    ],
  },
  {
    id: 'dock-fog-shift',
    title: 'Смена в тумане',
    description:
      'Туман лежит на причале так плотно, что не видно собственных рук. Бригадир машет из-под фонаря: «Разгрузка, платим наличными, вопросов не задаём».',
    tags: ['legal-work', 'weather'],
    weight: 2,
    conditions: {
      weather: ['fog'],
      minHour: 5,
      maxHour: 11,
      minStamina: 25,
    },
    choices: [
      {
        id: 'take-shift',
        label: 'Выйти на смену',
        consequences: {
          cash: 180,
          health: 0,
          stamina: -22,
          heat: 0,
          suspicion: 4,
          wantedLevel: 0,
          hours: 4,
          warmth: -6,
        },
        outcomeText:
          'Четыре часа ящиков, соли и мокрого каната. На руки — сто восемьдесят и запах, который не отмывается даже в душевой.',
      },
      {
        id: 'ask-papers',
        label: 'Спросить документы на груз',
        consequences: {
          cash: 0,
          health: 0,
          stamina: -6,
          heat: 0,
          suspicion: -2,
          wantedLevel: 0,
          hours: 1,
        },
        outcomeText:
          'Бригадир смеётся, но бумажку протягивает. На ней печать, которой давно нет в реестре. Ты возвращаешь её обратно и уходишь.',
      },
      {
        id: 'leave',
        label: 'Не связываться',
        consequences: {
          cash: 0,
          health: 0,
          stamina: -4,
          heat: 0,
          suspicion: 0,
          wantedLevel: 0,
          hours: 0,
        },
        outcomeText:
          'Ты поворачиваешь к городу. За спиной голос бригадира что-то говорит про «слабых». Туман уже съел и его, и причал.',
      },
    ],
  },
  {
    id: 'courier-no-questions',
    title: 'Курьер: без вопросов',
    description:
      'В чате подработки заказ: «Доставить пакет до отеля, не открывать, не фотографировать». Оплата вдвое выше обычной. Адрес отеля ты знаешь: там недавно был обыск.',
    tags: ['crime'],
    weight: 2,
    conditions: {
      minHour: 18,
      maxCash: 400,
      maxStamina: 60,
    },
    choices: [
      {
        id: 'deliver',
        label: 'Доставить как есть',
        consequences: {
          cash: 320,
          health: 0,
          stamina: -16,
          heat: 8,
          suspicion: 6,
          wantedLevel: 0,
          hours: 2,
          record: {
            label: 'Доставка пакета без проверки',
            severity: 1,
            witnesses: false,
            evidence: false,
          },
        },
        outcomeText:
          'Ты передаёшь пакет человеку без лица и получаешь перевод. Через минуту в отеле выключат свет — может, лампочка, а может, камера.',
      },
      {
        id: 'peek',
        label: 'Заглянуть в пакет',
        consequences: {
          cash: 0,
          health: 0,
          stamina: -10,
          heat: 18,
          suspicion: 14,
          wantedLevel: 0,
          hours: 1,
          evidence: true,
          witnesses: true,
        },
        outcomeText:
          'Внутри не наркотики и не деньги, а старая флешка с наклейкой твоего имени. Ты успеваешь её увидеть. Кто-то другой успевает заметить, что ты увидел.',
      },
      {
        id: 'refuse',
        label: 'Отказаться от заказа',
        consequences: {
          cash: 0,
          health: 0,
          stamina: -5,
          heat: -2,
          suspicion: -4,
          wantedLevel: 0,
          hours: 0,
        },
        outcomeText:
          'Ты удаляешь чат. Через секунду приходит подтверждение — с незнакомого номера.',
      },
    ],
  },
  {
    id: 'laundromat-night-shift',
    title: 'Прачечная в два часа ночи',
    description:
      'Завхоз предлагает смену: стирка, глажка, без лишних вопросов. В фойе камера с помутневшим объективом и автомат, который выдаёт чай только по карте.',
    tags: ['legal-work'],
    weight: 2,
    conditions: {
      minHour: 20,
      maxHour: 23,
      maxCash: 250,
    },
    choices: [
      {
        id: 'honest-shift',
        label: 'Работать до утра',
        consequences: {
          cash: 140,
          health: 0,
          stamina: -24,
          heat: 0,
          suspicion: 0,
          wantedLevel: 0,
          hours: 5,
          warmth: 6,
        },
        outcomeText:
          'Белые простыни, синий свет и кофе из автомата. К утру у тебя сто сорок и чувство, что ты всё-таки не на дне.',
      },
      {
        id: 'take-jacket',
        label: 'Прибрать забытую куртку',
        consequences: {
          cash: 60,
          health: 0,
          stamina: -12,
          heat: 4,
          suspicion: 10,
          wantedLevel: 0,
          hours: 1,
          record: {
            label: 'Присвоение забытой вещи',
            severity: 1,
            witnesses: true,
            evidence: true,
          },
        },
        outcomeText:
          'Куртка оказалась чужим владением с биркой и номером дела. Ты меняешь бирку на ценник и надеешься, что камера смотрит в другую сторону.',
      },
      {
        id: 'go-home',
        label: 'Уйти домой',
        consequences: {
          cash: 0,
          health: 0,
          stamina: 0,
          heat: 0,
          suspicion: 0,
          wantedLevel: 0,
          hours: 0,
        },
        outcomeText:
          'Ты возвращаешься в свою комнату, где батарея гудит на грани. День прошёл не в плюс, но и не в минус. Иногда это уже победа.',
      },
    ],
  },
  {
    id: 'scrap-yard-fence',
    title: 'Металл за забором',
    description:
      'Стройка огорожена сеткой, сверху колючка и камера с табличкой «Только для персонала». В углу сложены киловатты цветного кабеля. Прораб курит у вагончика и делает вид, что не видит.',
    tags: ['crime'],
    weight: 2,
    conditions: {
      maxCash: 300,
      minStamina: 30,
      minHour: 6,
      maxHour: 20,
    },
    choices: [
      {
        id: 'climb',
        label: 'Перелезть и срезать кабель',
        consequences: {
          cash: 210,
          health: -8,
          stamina: -20,
          heat: 10,
          suspicion: 8,
          wantedLevel: 0,
          hours: 1,
          pain: 6,
          injury: {
            label: 'Порез о колючую проволоку',
            severity: 1,
            bleedPerHour: 0.4,
            remainingHours: 14,
            permanent: false,
          },
          record: {
            label: 'Кража кабеля со стройки',
            severity: 1,
            witnesses: false,
            evidence: true,
          },
        },
        outcomeText:
          'Кабель тяжёлый, проволока острее, чем кажется. Ты уходишь с мешком и ссадиной, а камера за спиной мигает всё чаще.',
      },
      {
        id: 'deal',
        label: 'Договориться с прорабом',
        consequences: {
          cash: -40,
          health: 0,
          stamina: -8,
          heat: 0,
          suspicion: -2,
          wantedLevel: 0,
          hours: 1,
        },
        outcomeText:
          'Сорок — «за кофе». Прораб отворачивается ровно на минуту. Без героизма, без тревоги, без записи в деле.',
      },
      {
        id: 'legal-scrap',
        label: 'Сдать лом официально',
        consequences: {
          cash: 70,
          health: 0,
          stamina: -12,
          heat: 0,
          suspicion: 0,
          wantedLevel: 0,
          hours: 3,
        },
        outcomeText:
          'Три часа в очереди с ведром и паспортом. Семьдесят — почти смешно. Зато ничего не нужно прятать под матрасом.',
      },
    ],
  },
  {
    id: 'pawnshop-special-order',
    title: 'Особый заказ в ломбарде',
    description:
      'Хозяин ломбарда закрывает дверь на цепочку и говорит тише: «Нужен человек, который заберёт одну вещь. Предоплата сейчас, остальное после». Вещь описана слишком подробно.',
    tags: ['crime'],
    weight: 2,
    conditions: {
      minDebt: 150,
      minHour: 17,
      maxHour: 23,
    },
    choices: [
      {
        id: 'take-deposit',
        label: 'Взять предоплату',
        consequences: {
          cash: 260,
          health: 0,
          stamina: -8,
          heat: 14,
          suspicion: 10,
          wantedLevel: 0,
          hours: 1,
          record: {
            label: 'Заказ от ломбарда (предоплата)',
            severity: 2,
            witnesses: true,
            evidence: false,
          },
        },
        outcomeText:
          'Деньги в конверте пахнут табаком. Ты киваешь, хотя ещё не решил, что именно придётся сделать — и кому потом придётся объясняться.',
      },
      {
        id: 'call-precinct',
        label: 'Позвонить в участок',
        consequences: {
          cash: 0,
          health: 0,
          stamina: -6,
          heat: -8,
          suspicion: -12,
          wantedLevel: 0,
          hours: 1,
          flags: ['informant'],
        },
        outcomeText:
          'Ты звонишь с уличного телефона и называешь адрес. Дежурный не задаёт вопросов — может, потому что уже знает, а может, потому что ждал.',
      },
      {
        id: 'decline',
        label: 'Отказаться и уйти',
        consequences: {
          cash: 0,
          health: 0,
          stamina: -3,
          heat: 2,
          suspicion: 4,
          wantedLevel: 0,
          hours: 0,
        },
        outcomeText:
          'Ты выходишь на улицу. За стеклом ломбарда хозяин долго смотрит тебе вслед — не зло, а будто запоминает.',
      },
    ],
  },
  {
    id: 'pharmacy-fake-receipt',
    title: 'Чек с чужой фамилией',
    description:
      'В аптеке у кассы плакат: «Социальная программа — обезболивающее по льготе». У соседки по подъезду есть действующий полис. Она не спросит, если бумажка вернётся на место.',
    tags: ['crime', 'survival'],
    weight: 2,
    conditions: {
      maxCash: 150,
      maxHealth: 70,
    },
    choices: [
      {
        id: 'forge',
        label: 'Подделать чек',
        consequences: {
          cash: 120,
          health: 12,
          stamina: -6,
          heat: 8,
          suspicion: 12,
          wantedLevel: 0,
          hours: 1,
          pain: -8,
          record: {
            label: 'Мошенничество по льготному рецепту',
            severity: 1,
            witnesses: true,
            evidence: true,
          },
        },
        outcomeText:
          'Фармацевт не смотрит в глаза — в этом вся защита. Лекарство помогает, а чужое имя теперь живёт в твоей аптечке и в их базе.',
      },
      {
        id: 'ask-honestly',
        label: 'Попросить скидку честно',
        consequences: {
          cash: -30,
          health: 8,
          stamina: -4,
          heat: 0,
          suspicion: 0,
          wantedLevel: 0,
          hours: 1,
          pain: -5,
        },
        outcomeText:
          'Фармацевт вздыхает, скидывает тридцать с чека и говорит, что сегодня таких просят четверо. Почти утешение.',
      },
      {
        id: 'leave-empty',
        label: 'Уйти ни с чем',
        consequences: {
          cash: 0,
          health: -4,
          stamina: -4,
          heat: 0,
          suspicion: 0,
          wantedLevel: 0,
          hours: 0,
          pain: 4,
        },
        outcomeText:
          'Ты выходишь, прижимая руку к боку. На витрине светится «Здоровье — это выбор». Ты выбираешь не отвечать.',
      },
    ],
  },
  {
    id: 'checkpoint-old-evidence',
    title: 'Проверка по старой улике',
    description:
      'На выезде из района патруль с планшетом. В базе всплыл старый чек с твоим отпечатком: бумага из того дела, которое ты считал закрытым. Ордер не показывают, пока проверяют документы.',
    tags: ['police'],
    weight: 3,
    conditions: {
      minRecords: 1,
      minHeat: 20,
      minHour: 7,
      maxHour: 22,
    },
    choices: [
      {
        id: 'cooperate',
        label: 'Показать документы и заплатить штраф',
        consequences: {
          cash: -80,
          health: 0,
          stamina: -6,
          heat: 5,
          suspicion: 10,
          wantedLevel: 0,
          hours: 1,
        },
        outcomeText:
          'Восемьдесят — «за оформление». Планшет пищит, чек остаётся в деле, а твоё имя теперь подсвечено жёлтым.',
      },
      {
        id: 'lie',
        label: 'Сказать, что чек не твой',
        consequences: {
          cash: 0,
          health: 0,
          stamina: -8,
          heat: 12,
          suspicion: 18,
          wantedLevel: 1,
          hours: 1,
          evidence: true,
          record: {
            label: 'Ложные показания на блокпосту',
            severity: 2,
            witnesses: true,
            evidence: true,
          },
        },
        outcomeText:
          'Ты говоришь это слишком быстро. Сержант не спорит — он просто делает пометку, и в ней уже стоит «проверить повторно».',
      },
      {
        id: 'flee',
        label: 'Свернуть в переулок',
        consequences: {
          cash: 0,
          health: -10,
          stamina: -18,
          heat: 16,
          suspicion: 12,
          wantedLevel: 1,
          hours: 0,
          pain: 8,
          injury: {
            label: 'Ушиб при прыжке с бордюра',
            severity: 1,
            bleedPerHour: 0,
            remainingHours: 10,
            permanent: false,
          },
          record: {
            label: 'Уклонение от проверки',
            severity: 2,
            witnesses: true,
            evidence: false,
          },
        },
        outcomeText:
          'Ты сворачиваешь, спотыкаешься и слышишь за спиной шаги — не бегущие, а уверенные. Теперь это уже погоня.',
      },
    ],
  },
  {
    id: 'metro-warrant-scan',
    title: 'Турникет со сканером',
    description:
      'В метро поставили новые турникеты: карта, лицо, база розыска. На табличке честно написано «Данные передаются в полицию». За тобой очередь, впереди двое в гражданском.',
    tags: ['police'],
    weight: 3,
    conditions: {
      minWantedLevel: 2,
      minHour: 6,
      maxHour: 23,
    },
    choices: [
      {
        id: 'scan',
        label: 'Пройти как есть',
        consequences: {
          cash: 0,
          health: 0,
          stamina: -4,
          heat: 14,
          suspicion: 20,
          wantedLevel: 1,
          hours: 3,
          warrant: true,
        },
        outcomeText:
          'Турникет мигает красным вежливо, почти с извинением. Тебя просят «подождать в сторонке», и ты понимаешь: надолго.',
      },
      {
        id: 'buy-token',
        label: 'Купить билет за наличные',
        consequences: {
          cash: -60,
          health: 0,
          stamina: -6,
          heat: 0,
          suspicion: -4,
          wantedLevel: 0,
          hours: 1,
        },
        outcomeText:
          'Кассирша не задаёт вопросов и толкает жетон через щель. На выходе всё равно камера, но хоть не сканер лица.',
      },
      {
        id: 'turn-back',
        label: 'Развернуться на станции',
        consequences: {
          cash: 0,
          health: 0,
          stamina: -12,
          heat: -4,
          suspicion: 2,
          wantedLevel: 0,
          hours: 1,
        },
        outcomeText:
          'Ты делаешь вид, что забыл шарф, и идёшь обратно к лестнице. Город не любит, когда из него уходят, но пока отпускает.',
      },
    ],
  },
  {
    id: 'precinct-invitation',
    title: 'Приглашение в участок',
    description:
      'В почтовом ящике повестка «для беседы по делу». Без печати, но с твоим адресом и временем. В архиве сказали, что старую улику подняли заново.',
    tags: ['police'],
    weight: 3,
    conditions: {
      minSuspicion: 45,
      minRecords: 1,
    },
    choices: [
      {
        id: 'show-up',
        label: 'Прийти на беседу',
        consequences: {
          cash: 0,
          health: 0,
          stamina: -8,
          heat: -6,
          suspicion: -14,
          wantedLevel: 0,
          hours: 2,
          flags: ['cooperated'],
        },
        outcomeText:
          'Тебя сажают за стол, приносят воду и задают те же вопросы третий раз. Ты отвечаешь теми же словами. На этот раз им хватает.',
      },
      {
        id: 'lawyer',
        label: 'Нанять адвоката',
        consequences: {
          cash: -180,
          health: 0,
          stamina: -4,
          heat: -4,
          suspicion: -8,
          wantedLevel: 0,
          hours: 1,
        },
        outcomeText:
          'Адвокат говорит мало, но его присутствие меняет всё: протокол ведут аккуратнее, а паузы становятся короче.',
      },
      {
        id: 'ignore',
        label: 'Игнорировать повестку',
        consequences: {
          cash: 0,
          health: 0,
          stamina: -6,
          heat: 16,
          suspicion: 22,
          wantedLevel: 1,
          hours: 0,
          flags: ['failure-to-appear'],
        },
        outcomeText:
          'Ты рвёшь бумагу и выбрасываешь в урну. Через час в ящике вторая — с той же датой, но уже с штампом.',
      },
    ],
  },
  {
    id: 'collectors-at-door',
    title: 'Коллекторы у двери',
    description:
      'Три коротких звонка, потом стук. За дверью двое в одинаковых куртках с планшетами. На домофоне высвечивается «ООО Взыскание». Они знают сумму до последней копейки.',
    tags: ['collectors'],
    weight: 3,
    conditions: {
      minDebt: 200,
      minHour: 8,
      maxHour: 21,
    },
    choices: [
      {
        id: 'pay',
        label: 'Заплатить полностью',
        consequences: {
          cash: -240,
          health: 0,
          stamina: -2,
          heat: 0,
          suspicion: 0,
          wantedLevel: 0,
          debt: -240,
          hours: 0,
        },
        outcomeText:
          'Они уходят так же вежливо, как пришли. В кармане легче, в базе — пока тише. На месяц тише.',
      },
      {
        id: 'installment',
        label: 'Договориться о рассрочке',
        consequences: {
          cash: -60,
          health: 0,
          stamina: -6,
          heat: 0,
          suspicion: 2,
          wantedLevel: 0,
          debt: -40,
          hours: 1,
          flags: ['payment-plan'],
        },
        outcomeText:
          'Шестьдесят сегодня, сорок списывают, остальное по графику. Ты подписываешь, не дочитывая. Только так и подписывают.',
      },
      {
        id: 'ignore-door',
        label: 'Не открывать',
        consequences: {
          cash: 0,
          health: -8,
          stamina: -10,
          heat: 0,
          suspicion: 0,
          wantedLevel: 0,
          debt: 40,
          collectorStrikes: 1,
          hours: 1,
          pain: 4,
          flags: ['door-damaged'],
        },
        outcomeText:
          'Ты сидишь тихо, пока замок не дёргает кто-то с другой стороны. Утром на двери новая царапина и наклейка с номером дела.',
      },
    ],
  },
  {
    id: 'collectors-crowbar',
    title: 'Ломик вместо переговоров',
    description:
      'После третьего визита вежливость закончилась. В трубе под лестницей кто-то оставил монтировку, а на стене мелом: «Срок до утра». Сумма долга уже больше, чем ты помнишь.',
    tags: ['collectors', 'survival'],
    weight: 3,
    conditions: {
      minDebt: 600,
      minCollectorStrikes: 1,
    },
    choices: [
      {
        id: 'pay-all',
        label: 'Отдать всё, что есть',
        consequences: {
          cash: -340,
          health: 0,
          stamina: -6,
          heat: 0,
          suspicion: 0,
          wantedLevel: 0,
          debt: -300,
          hours: 0,
        },
        outcomeText:
          'Ты отдаёшь пачки, которые откладывал на еду. Ломик убирают так же аккуратно, как доставали. До утра ты всё-таки дожил.',
      },
      {
        id: 'fight-back',
        label: 'Дать отпор',
        consequences: {
          cash: 0,
          health: -26,
          stamina: -20,
          heat: 12,
          suspicion: 10,
          wantedLevel: 0,
          collectorStrikes: 1,
          debt: 20,
          pain: 18,
          injury: {
            label: 'Перелом ребра после драки в подъезде',
            severity: 2,
            bleedPerHour: 0.6,
            remainingHours: 36,
            permanent: false,
          },
        },
        outcomeText:
          'Монтировка оказалась в чужих руках раньше, чем в твоих. Ты удерживаешь дверь, но ребро не удерживаешь.',
      },
      {
        id: 'call-police',
        label: 'Вызвать полицию',
        consequences: {
          cash: 0,
          health: -4,
          stamina: -8,
          heat: -6,
          suspicion: -4,
          wantedLevel: 0,
          collectorStrikes: 1,
          hours: 2,
          flags: ['reported-collectors'],
        },
        outcomeText:
          'Наряд приезжает через два часа — после того, как коллекторы уходят. Протокол заводят, долг никто не отменяет. Но у подъезда теперь патруль.',
      },
    ],
  },
  {
    id: 'rent-eviction-notice',
    title: 'Листок на двери',
    description:
      'Управляющая приклеила к двери зелёный листок: «Задолженность по аренде. Освободить до конца недели». Рядом объявление о продаже квартиры — уже с новым номером телефона.',
    tags: ['survival', 'collectors'],
    weight: 2,
    conditions: {
      minDebt: 100,
      maxCash: 250,
      minHour: 9,
      maxHour: 18,
    },
    choices: [
      {
        id: 'pay-rent',
        label: 'Заплатить за месяц',
        consequences: {
          cash: -420,
          health: 0,
          stamina: -2,
          heat: 0,
          suspicion: 0,
          wantedLevel: 0,
          debt: -120,
          hours: 0,
        },
        outcomeText:
          'Листок снимают в тот же день. Квартира остаётся, но в холодильнике теперь почти ничего, кроме света.',
      },
      {
        id: 'beg-time',
        label: 'Попросить отсрочки',
        consequences: {
          cash: -80,
          health: 0,
          stamina: -8,
          heat: 0,
          suspicion: 2,
          wantedLevel: 0,
          debt: 40,
          hours: 1,
          flags: ['rent-grace'],
        },
        outcomeText:
          'Она долго смотрит на твои руки, потом говорит: «До пятницы». Восемьдесят — просто чтобы разговор считался состоявшимся.',
      },
      {
        id: 'move-out',
        label: 'Съехать',
        consequences: {
          cash: -120,
          health: 0,
          stamina: -18,
          heat: 0,
          suspicion: 0,
          wantedLevel: 0,
          hours: 3,
          warmth: -10,
          flags: ['homeless'],
        },
        outcomeText:
          'Три часа с сумкой по чужим подъездам. Ключ ты оставляешь под ковриком — как и перед тем, как всё это началось.',
      },
    ],
  },
  {
    id: 'vending-machine-glass',
    title: 'Стекло торгового автомата',
    description:
      'Ночью в подворотне автомат мигает рекламой энергетиков. Внутри еда, снаружи камера, направленная не на витрину, а на вход. Голод уже мешает думать.',
    tags: ['crime', 'survival'],
    weight: 2,
    conditions: {
      maxCash: 80,
      minHunger: 65,
      minHour: 0,
      maxHour: 5,
    },
    choices: [
      {
        id: 'smash',
        label: 'Разбить стекло',
        consequences: {
          cash: 0,
          health: 6,
          stamina: -8,
          heat: 6,
          suspicion: 8,
          wantedLevel: 0,
          hours: 0,
          hunger: -30,
          record: {
            label: 'Повреждение торгового автомата',
            severity: 1,
            witnesses: false,
            evidence: true,
          },
        },
        outcomeText:
          'Стекло дребезжит слишком громко для ночи. Ты забираешь еду и уходишь быстрее, чем загорается экран камеры.',
      },
      {
        id: 'ask-guard',
        label: 'Попросить у охранника',
        consequences: {
          cash: 0,
          health: 2,
          stamina: -4,
          heat: 0,
          suspicion: 0,
          wantedLevel: 0,
          hours: 0,
          hunger: -12,
        },
        outcomeText:
          'Охранник достаёт бутерброд из своей сумки и протягивает, не глядя. «Только не говори, что я добрый», — говорит он.',
      },
      {
        id: 'dumpster',
        label: 'Покопаться в контейнере',
        consequences: {
          cash: 0,
          health: -6,
          stamina: -10,
          heat: 0,
          suspicion: 2,
          wantedLevel: 0,
          hours: 1,
          hunger: -18,
        },
        outcomeText:
          'На дне контейнера нашёлся вчерашний салат и чей-то старый билет. Ты съедаешь первое и не понимаешь, зачем берёшь второе.',
      },
    ],
  },
  {
    id: 'cold-apartment',
    title: 'Батарея холоднее улицы',
    description:
      'В квартире девять градусов, а за окном метель. Батарея гудит, но не греет. На кухне осталась только мебель, которую жалко, и горелка, которую жалко ещё больше.',
    tags: ['survival', 'weather'],
    weight: 2,
    conditions: {
      weather: ['snow', 'sleet', 'freezing-rain'],
      maxWarmth: 30,
      maxCash: 300,
    },
    choices: [
      {
        id: 'buy-heater',
        label: 'Купить обогреватель',
        consequences: {
          cash: -260,
          health: 0,
          stamina: -2,
          heat: 0,
          suspicion: 0,
          wantedLevel: 0,
          hours: 1,
          warmth: 24,
        },
        outcomeText:
          'Обогреватель гудит на кондиционер, но комната наконец становится комнатой. Двести шестьдесят — цена нормального сна.',
      },
      {
        id: 'burn-furniture',
        label: 'Сжечь старый шкаф',
        consequences: {
          cash: 0,
          health: 0,
          stamina: -12,
          heat: 0,
          suspicion: 4,
          wantedLevel: 0,
          hours: 1,
          warmth: 14,
          pain: -2,
          flags: ['smoke-odour'],
        },
        outcomeText:
          'Шкаф горел ровно двадцать минут. Тепло вышло жаркое и горькое, а соседи теперь знают, что ты дома.',
      },
      {
        id: 'night-shelter',
        label: 'Переночевать в приюте',
        consequences: {
          cash: -40,
          health: 0,
          stamina: -14,
          heat: 0,
          suspicion: 0,
          wantedLevel: 0,
          hours: 6,
          warmth: 18,
        },
        outcomeText:
          'В приюте светло, тесно и почти тепло. Сорок — за койку. Ты засыпаешь под чужой храп и капель с потолка.',
      },
    ],
  },
  {
    id: 'after-hours-pharmacy',
    title: 'Аптека после закрытия',
    description:
      'Боковая дверь аптеки приоткрыта, внутри только фармацевт с усталым лицом. Старая травма ноет, а кашель не проходит третий день.',
    tags: ['survival', 'crime'],
    weight: 2,
    conditions: {
      maxHealth: 45,
      minInjuries: 1,
      minHour: 0,
      maxHour: 4,
    },
    choices: [
      {
        id: 'buy-bandage',
        label: 'Купить перевязку и лекарство',
        consequences: {
          cash: -180,
          health: 16,
          stamina: -2,
          heat: 0,
          suspicion: 0,
          wantedLevel: 0,
          hours: 1,
          pain: -14,
        },
        outcomeText:
          'Сто восемьдесят — за чистое полотно, таблетки и пять минут тишины. Фармацевт пропускает тебя через чёрный ход.',
      },
      {
        id: 'improvise',
        label: 'Обойтись подручными средствами',
        consequences: {
          cash: -20,
          health: 6,
          stamina: -10,
          heat: 0,
          suspicion: 0,
          wantedLevel: 0,
          hours: 1,
          pain: -6,
        },
        outcomeText:
          'Спирт, бинт из старой майки и терпение. Рана закрылась криво, но закрылась — и за это уже спасибо.',
      },
      {
        id: 'endure',
        label: 'Потерпеть до утра',
        consequences: {
          cash: 0,
          health: -12,
          stamina: -8,
          heat: 0,
          suspicion: 0,
          wantedLevel: 0,
          hours: 6,
          pain: 12,
        },
        outcomeText:
          'Утро приходит медленно, как автобус по гололёду. Кашель стихает к обеду, но бок напоминает о себе весь день.',
      },
    ],
  },
  {
    id: 'witness-at-crossing',
    title: 'Свидетель на переходе',
    description:
      'Под дождём на переходе стоит женщина с телефоном. Она снимала, когда ты проходил мимо во время проверки. Экран уже повёрнут в твою сторону, и на нём твоя физиономия.',
    tags: ['police', 'crime'],
    weight: 2,
    conditions: {
      weather: ['rain', 'drizzle'],
      minHeat: 30,
      minRecords: 1,
    },
    choices: [
      {
        id: 'talk',
        label: 'Заговорить и попросить удалить',
        consequences: {
          cash: 0,
          health: 0,
          stamina: -6,
          heat: -4,
          suspicion: -8,
          wantedLevel: 0,
          hours: 1,
          witnesses: false,
          flags: ['witness-friendly'],
        },
        outcomeText:
          'Она слушает, потом стирает запись и говорит: «Я тоже никого не видела». Дождь делает своё дело, и ничего не остаётся.',
      },
      {
        id: 'intimidate',
        label: 'Запугать и отобрать телефон',
        consequences: {
          cash: 60,
          health: 0,
          stamina: -8,
          heat: 16,
          suspicion: 20,
          wantedLevel: 1,
          hours: 0,
          witnesses: true,
          evidence: true,
          record: {
            label: 'Принуждение свидетеля',
            severity: 2,
            witnesses: true,
            evidence: true,
          },
        },
        outcomeText:
          'Телефон оказывается в твоём кармане, а страх — в её глазах. Шестьдесят за аппарат и ещё одна запись, теперь уже в полицейском протоколе.',
      },
      {
        id: 'walk-away',
        label: 'Сделать вид, что не заметил',
        consequences: {
          cash: 0,
          health: 0,
          stamina: -4,
          heat: 4,
          suspicion: 6,
          wantedLevel: 0,
          hours: 0,
          witnesses: true,
        },
        outcomeText:
          'Ты проходишь мимо, глядя прямо перед собой. За спиной тихий щелчок сохранённого видео. Город запоминает на твоих условиях.',
      },
    ],
  },
  {
    id: 'alley-evidence-bag',
    title: 'Пакет с уликой в переулке',
    description:
      'В контейнере за гаражами — полиэтиленовый пакет с биркой. Внутри старая электроника и чек, тот самый, из старого дела. Пакет явно бросил кто-то, кто торопился.',
    tags: ['crime', 'police'],
    weight: 3,
    conditions: {
      minRecords: 2,
      minHeat: 40,
      minHour: 0,
      maxHour: 5,
    },
    choices: [
      {
        id: 'turn-in',
        label: 'Сдать в участок',
        consequences: {
          cash: 0,
          health: 0,
          stamina: -10,
          heat: -12,
          suspicion: -16,
          wantedLevel: 0,
          hours: 2,
          evidence: false,
          flags: ['evidence-returned'],
        },
        outcomeText:
          'Дежурный принимает пакет, не задавая вопросов. Два часа на оформление и ощущение, что старая дверь наконец закрылась.',
      },
      {
        id: 'take-it',
        label: 'Забрать себе',
        consequences: {
          cash: 180,
          health: 0,
          stamina: -12,
          heat: 20,
          suspicion: 18,
          wantedLevel: 1,
          hours: 0,
          evidence: true,
          record: {
            label: 'Присвоение вещественного доказательства',
            severity: 3,
            witnesses: false,
            evidence: true,
          },
        },
        outcomeText:
          'Кто-то заплатит за электронику больше, чем стоит твоя репутация. Сто восемьдесят — и бирка с твоим будущим делом в кармане.',
      },
      {
        id: 'burn-it',
        label: 'Сжечь пакет',
        consequences: {
          cash: 0,
          health: 0,
          stamina: -8,
          heat: 8,
          suspicion: 12,
          wantedLevel: 0,
          hours: 1,
          evidence: false,
          flags: ['evidence-burned'],
        },
        outcomeText:
          'Бумага тлеет быстрее, чем пластик. Ты уходишь, когда от улики остаётся только запах и кто-то уже ищет, кому она была нужна.',
      },
    ],
  },
];
