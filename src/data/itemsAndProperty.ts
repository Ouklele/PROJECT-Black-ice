/**
 * PROJECT: BLACK ICE — предметы, транспорт и жильё в рублях.
 *
 * Автономные данные для ИИ-режиссёра: никаких импортов и DOM.
 * Цены приблизительные, для игрового баланса. `searchRisk` — риск при обыске
 * (1 — почти не замечают, 5 — изымают и заводят дело). Для транспорта
 * `blackIceRisk` — риск заноса на чёрном льду (5 — максимальный).
 */

export type ItemCategory = 'documents' | 'personal' | 'transport' | 'property' | 'shadow';

export type PaymentMethod = 'cash' | 'card' | 'any';

export type Legality = 'legal' | 'grey' | 'illegal';

export interface ItemEffects {
  warmth?: number;
  safety?: number;
  mobility?: number;
  sleepQuality?: number;
  privacy?: number;
  policeRisk?: number;
  searchRisk?: number;
}

export interface TransportProfile {
  winterGrip: 1 | 2 | 3 | 4 | 5;
  blackIceRisk: 1 | 2 | 3 | 4 | 5;
  breakdownRisk: 1 | 2 | 3 | 4 | 5;
  speed: 1 | 2 | 3 | 4 | 5;
}

export interface HousingProfile {
  sleepQuality: 1 | 2 | 3 | 4 | 5;
  warmth: 1 | 2 | 3 | 4 | 5;
  privacy: 1 | 2 | 3 | 4 | 5;
  dailyCostRub: number;
}

export interface GameItem {
  id: string;
  name: string;
  category: ItemCategory;
  description: string;
  priceRub: number;
  paymentMethod: PaymentMethod;
  legality: Legality;
  searchRisk: 1 | 2 | 3 | 4 | 5;
  effects: ItemEffects;
  transport?: TransportProfile;
  housing?: HousingProfile;
  tags: string[];
  gmNotes: string;
}

export const ITEM_CATEGORY_LABELS: Record<ItemCategory, string> = {
  documents: 'Документы',
  personal: 'Личные вещи',
  transport: 'Транспорт',
  property: 'Жильё и недвижимость',
  shadow: 'Теневое и уличное',
};

export const ITEMS_AND_PROPERTY: GameItem[] = [
  // ---------------------------------------------------------------- документы
  {
    id: 'rf-passport',
    name: 'Паспорт РФ',
    category: 'documents',
    description:
      'Потертый паспорт с заломами на первой странице и штампом о регистрации, который давно ничего не значит.',
    priceRub: 5000,
    paymentMethod: 'any',
    legality: 'legal',
    searchRisk: 1,
    effects: { safety: 2, policeRisk: -4 },
    tags: ['id', 'legal', 'registration'],
    gmNotes:
      'Без него полиция имеет право задержать до выяснения. С ним можно снять койку, получить перевод и пройти часть проверок. Штамп о регистрации — отдельная ложь.',
  },
  {
    id: 'fake-passport',
    name: 'Левый паспорт',
    category: 'documents',
    description:
      'Чужая фамилия, настоящая бумага, аккуратная печать. В базе такой человек либо умер, либо никогда не существовал.',
    priceRub: 65000,
    paymentMethod: 'cash',
    legality: 'illegal',
    searchRisk: 5,
    effects: { safety: 3, policeRisk: 14, searchRisk: 3 },
    tags: ['id', 'forged', 'cash-only'],
    gmNotes:
      'Работает до первой сверки отпечатков или звонка в отдел. Покупается только за нал и только через людей, которые знают, кому продают.',
  },
  {
    id: 'sim-card-unregistered',
    name: 'Сим-карта без регистрации',
    category: 'documents',
    description:
      'Маленький пакетик с симкой, оформленной на чужое имя. Номер живёт ровно до первого серьёзного запроса.',
    priceRub: 700,
    paymentMethod: 'cash',
    legality: 'grey',
    searchRisk: 3,
    effects: { policeRisk: 3, searchRisk: 2 },
    tags: ['phone', 'identity', 'grey'],
    gmNotes:
      'Даёт анонимность в переписке, но не в геолокации. При обыске вызывает вопросы, особенно вместе с чужим паспортом.',
  },
  // ------------------------------------------------------------- личные вещи
  {
    id: 'button-phone',
    name: 'Кнопочный телефон',
    category: 'personal',
    description:
      'Тяжёлый аппарат с треснувшим экраном, который держит заряд неделю и не умеет рассказывать о тебе лишнего.',
    priceRub: 2500,
    paymentMethod: 'any',
    legality: 'legal',
    searchRisk: 1,
    effects: { safety: 1, policeRisk: -2 },
    tags: ['phone', 'low-tech', 'battery'],
    gmNotes:
      'Не выдаёт местоположение так охотно, как смартфон. Годится для звонков, но плохо для переводов и карт.',
  },
  {
    id: 'lighter',
    name: 'Зажигалка',
    category: 'personal',
    description:
      'Дешёвая пластиковая зажигалка с стёртым логотипом. Иногда важнее, чем кажется, когда нужно согреться или сжечь бумагу.',
    priceRub: 150,
    paymentMethod: 'any',
    legality: 'legal',
    searchRisk: 1,
    effects: { warmth: 1 },
    tags: ['fire', 'small', 'warmth'],
    gmNotes:
      'Может поджечь улику, согреть руки или стать причиной пожара. Полиция не смотрит на неё, пока рядом нет чего-то горящего.',
  },
  {
    id: 'cash-stash',
    name: 'Наличка в заначке',
    category: 'personal',
    description:
      'Пачка рублей, перетянутая аптечной резинкой, спрятанная в подкладке куртки. Деньги, которые не видно в приложении.',
    priceRub: 25000,
    paymentMethod: 'cash',
    legality: 'legal',
    searchRisk: 3,
    effects: { safety: 2, policeRisk: 2 },
    tags: ['money', 'cash', 'emergency'],
    gmNotes:
      'Помогает, когда карты заблокированы или нужен взятка/залог. При обыске наличные без объяснения происхождения становятся отдельным вопросом.',
  },
  {
    id: 'winter-gloves',
    name: 'Зимние перчатки',
    category: 'personal',
    description:
      'Плотные перчатки с протёртыми пальцами. Сохраняют тепло и оставляют меньше отпечатков.',
    priceRub: 1800,
    paymentMethod: 'any',
    legality: 'legal',
    searchRisk: 1,
    effects: { warmth: 4, searchRisk: -2 },
    tags: ['warmth', 'winter', 'cover'],
    gmNotes:
      'Снижают риск обморожения и оставляют меньше следов. В помещении перчатки без причины вызывают подозрение.',
  },
  {
    id: 'thermos',
    name: 'Термос с чаем',
    category: 'personal',
    description:
      'Металлический термос с вмятиной на боку. Внутри — крепкий чай с сахаром, которого хватит на полдня.',
    priceRub: 1200,
    paymentMethod: 'any',
    legality: 'legal',
    searchRisk: 1,
    effects: { warmth: 6, sleepQuality: 1 },
    tags: ['warmth', 'food', 'survival'],
    gmNotes:
      'Даёт тепло и паузу в холоде. Может быть предлогом остановиться там, где нельзя, и поводом для разговора.',
  },
  // ---------------------------------------------------------------- транспорт
  {
    id: 'beater-winter-tires',
    name: 'Убитая б/у тачка на зимней резине',
    category: 'transport',
    description:
      'Старая седан-развалюха с ржавыми порогами, но с честной зимней резиной. Заводится с третьего раза и не задаёт вопросов.',
    priceRub: 120000,
    paymentMethod: 'cash',
    legality: 'grey',
    searchRisk: 3,
    effects: { mobility: 4, safety: 1, policeRisk: 2 },
    transport: { winterGrip: 3, blackIceRisk: 2, breakdownRisk: 4, speed: 2 },
    tags: ['car', 'winter', 'cheap', 'grey'],
    gmNotes:
      'Держит лёд лучше лысой резины, но может сломаться в самый неподходящий момент. Документы на неё лучше не показывать без нужды.',
  },
  {
    id: 'beater-bald-tires',
    name: 'Убитая б/у тачка на лысой резине',
    category: 'transport',
    description:
      'Та же развалюха, но резина гладкая, как асфальт после дождя. Дешевле только велосипед без тормозов.',
    priceRub: 85000,
    paymentMethod: 'cash',
    legality: 'grey',
    searchRisk: 4,
    effects: { mobility: 4, safety: -3, policeRisk: 3 },
    transport: { winterGrip: 1, blackIceRisk: 5, breakdownRisk: 5, speed: 2 },
    tags: ['car', 'bald-tires', 'danger', 'grey'],
    gmNotes:
      'На чёрном льду почти неуправляема: риск заноса максимальный. Зато своя машина и никто не спрашивает, куда ты едешь.',
  },
  {
    id: 'used-foreign-car',
    name: 'Подержанная иномарка',
    category: 'transport',
    description:
      'Аккуратная машина с пробегом, зимними шинами и чистым салоном. Выглядит как человек, у которого всё в порядке.',
    priceRub: 650000,
    paymentMethod: 'any',
    legality: 'legal',
    searchRisk: 1,
    effects: { mobility: 5, safety: 3, policeRisk: -3 },
    transport: { winterGrip: 4, blackIceRisk: 1, breakdownRisk: 2, speed: 4 },
    tags: ['car', 'reliable', 'legal', 'status'],
    gmNotes:
      'Хорошо держит лёд и не привлекает внимания. Дорогая покупка быстро съедает запас и создаёт бумажный след, который легко проверить.',
  },
  {
    id: 'transit-pass',
    name: 'Проездной',
    category: 'transport',
    description:
      'Карта на месяц, привязанная к чужому имени. Работает на турникетах и не требует прогрева двигателя.',
    priceRub: 3000,
    paymentMethod: 'any',
    legality: 'legal',
    searchRisk: 2,
    effects: { mobility: 3, policeRisk: -1 },
    transport: { winterGrip: 2, blackIceRisk: 2, breakdownRisk: 1, speed: 1 },
    tags: ['transit', 'monthly', 'cheap'],
    gmNotes:
      'Меньше риска на льду, чем за рулём, но больше контакта с камерами и контролёрами. Позволяет перемещаться по городу без машины.',
  },
  // ------------------------------------------------------- жильё и имущество
  {
    id: 'hostel-bunk',
    name: 'Койка в хостеле',
    category: 'property',
    description:
      'Верхняя койка в комнате на восемь человек, шкафчик с замком и общий душ, где всегда кто-то ждёт.',
    priceRub: 900,
    paymentMethod: 'any',
    legality: 'legal',
    searchRisk: 1,
    effects: { sleepQuality: 2, warmth: 3, privacy: 1, safety: 1 },
    housing: { sleepQuality: 2, warmth: 3, privacy: 1, dailyCostRub: 900 },
    tags: ['housing', 'cheap', 'shared', 'daily'],
    gmNotes:
      'Дешёвый ночлег без документов и вопросов. Соседи слышат всё, а вещи пропадают чаще, чем хочется. Полиция может прийти без ордера в общую зону.',
  },
  {
    id: 'rented-studio',
    name: 'Съёмная однушка',
    category: 'property',
    description:
      'Маленькая квартира с холодной батареей и дверью, которую можно закрыть. Роскошь по местным меркам.',
    priceRub: 3800,
    paymentMethod: 'any',
    legality: 'legal',
    searchRisk: 1,
    effects: { sleepQuality: 4, warmth: 4, privacy: 4, safety: 3 },
    housing: { sleepQuality: 4, warmth: 4, privacy: 4, dailyCostRub: 3800 },
    tags: ['housing', 'private', 'daily', 'expensive'],
    gmNotes:
      'Даёт нормальный сон и возможность хранить вещи. Требует денег вперёд и документов; хозяин может прийти с проверкой или продать тебя полиции.',
  },
  {
    id: 'garage-stash',
    name: 'Гараж-отстойник',
    category: 'property',
    description:
      'Железный гараж в кооперативе, где пахнет бензином и чужими секретами. Кровать — старый матрас, зато стены крепкие.',
    priceRub: 30000,
    paymentMethod: 'cash',
    legality: 'grey',
    searchRisk: 3,
    effects: { sleepQuality: 1, warmth: 2, privacy: 5, safety: 3, policeRisk: 2 },
    housing: { sleepQuality: 1, warmth: 2, privacy: 5, dailyCostRub: 1000 },
    tags: ['housing', 'garage', 'privacy', 'grey'],
    gmNotes:
      'Идеально для тайника, машины и вещей, которые не должны быть дома. Плохо для сна и здоровья. Соседи по кооперативу видят больше, чем кажется.',
  },
  // ------------------------------------------------------ теневое и уличное
  {
    id: 'first-aid-kit',
    name: 'Аптечка',
    category: 'shadow',
    description:
      'Пластиковая коробка с бинтами, антисептиком и обезболивающим. Половина срока годности уже прошла, но лучше, чем ничего.',
    priceRub: 1500,
    paymentMethod: 'any',
    legality: 'legal',
    searchRisk: 1,
    effects: { safety: 3, searchRisk: 1 },
    tags: ['medical', 'survival', 'legal'],
    gmNotes:
      'Позволяет остановить кровь и дожить до врача. Не заменяет лечение тяжёлой травмы. При обыске вопросов почти не вызывает.',
  },
  {
    id: 'trauma-pistol',
    name: 'Травмат',
    category: 'shadow',
    description:
      'Тяжёлый пистолет с потёртой рукоятью. Стреляет резиной, но разговор с ним становится короче.',
    priceRub: 45000,
    paymentMethod: 'cash',
    legality: 'illegal',
    searchRisk: 5,
    effects: { safety: 4, policeRisk: 20, searchRisk: 5 },
    tags: ['weapon', 'illegal', 'cash-only', 'search-risk'],
    gmNotes:
      'Меняет баланс в драке и мгновенно превращает обыск в уголовное дело. Без разрешения носится только за нал и только до первой проверки.',
  },
  {
    id: 'knife',
    name: 'Нож',
    category: 'shadow',
    description:
      'Складной нож с тугим замком. В кармане почти незаметен, в деле — быстрее, чем успеваешь пожалеть.',
    priceRub: 4500,
    paymentMethod: 'cash',
    legality: 'illegal',
    searchRisk: 4,
    effects: { safety: 2, policeRisk: 10, searchRisk: 4 },
    tags: ['weapon', 'illegal', 'cash-only', 'concealed'],
    gmNotes:
      'Даёт шанс в уличной драке, но при обыске считается оружием. Плохо сочетается с легальным паспортом и хорошей репутацией.',
  },
  {
    id: 'crowbar',
    name: 'Фомка',
    category: 'shadow',
    description:
      'Обрезанный ломик, обмотанный изолентой. Открывает двери, ящики и чужие разговоры.',
    priceRub: 1500,
    paymentMethod: 'cash',
    legality: 'illegal',
    searchRisk: 4,
    effects: { safety: 2, policeRisk: 8, searchRisk: 4 },
    tags: ['tool', 'burglary', 'illegal', 'cash-only'],
    gmNotes:
      'Нужна для взлома и силового решения. Следы на двери и характерные вмятины связывают с местом преступления.',
  },
  {
    id: 'lockpicks',
    name: 'Отмычки',
    category: 'shadow',
    description:
      'Набор тонких металлических полосок в свёртке. Тихо открывают то, что должно было остаться закрытым.',
    priceRub: 9000,
    paymentMethod: 'cash',
    legality: 'illegal',
    searchRisk: 5,
    effects: { safety: 1, policeRisk: 12, searchRisk: 5 },
    tags: ['tool', 'infiltration', 'illegal', 'cash-only'],
    gmNotes:
      'Позволяют войти без шума, если хватает навыка и времени. При обыске почти гарантированно означают подозрение в краже со взломом.',
  },
];
