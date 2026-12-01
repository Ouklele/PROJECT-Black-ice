/**
 * PROJECT: BLACK ICE — справочник стран, валют, языков и городов для переездов.
 *
 * Автономные данные для ИИ-режиссёра: никаких импортов и DOM.
 * Курсы валют приблизительные и нужны только для игрового баланса:
 * `rubRate` — сколько рублей стоит одна единица валюты.
 * `housingPerDayRub` — ориентир стоимости жилья в сутки в рублях.
 * Шкалы сложности: 1 — почти незаметно, 5 — почти невозможно.
 */

export type CurrencyCode = 'RUB' | 'GBP' | 'EUR' | 'JPY' | 'USD' | 'RSD';

export type LangCode = 'ru' | 'en' | 'de' | 'ja' | 'sr';

export interface CityDistrict {
  id: string;
  name: string;
  summary: string;
  policePresence: 1 | 2 | 3 | 4 | 5;
}

export interface WorldCity {
  id: string;
  name: string;
  countryId: string;
  currencyCode: CurrencyCode;
  currencySymbol: string;
  rubRate: number;
  langCode: LangCode;
  legalizationDifficulty: 1 | 2 | 3 | 4 | 5;
  policeCheckDifficulty: 1 | 2 | 3 | 4 | 5;
  housingPerDayRub: number;
  streets: string;
  weather: string;
  gmNotes: string;
  districts?: CityDistrict[];
}

export interface WorldCountry {
  id: string;
  isoCode: string;
  name: string;
  currencyCode: CurrencyCode;
  currencySymbol: string;
  rubRate: number;
  langCode: LangCode;
  legalizationDifficulty: 1 | 2 | 3 | 4 | 5;
  policeCheckDifficulty: 1 | 2 | 3 | 4 | 5;
  housingPerDayRub: number;
  streets: string;
  weather: string;
  visaNotes: string;
  policeNotes: string;
  cities: WorldCity[];
}

export const WORLD_LOCATIONS: WorldCountry[] = [
  {
    id: 'ru',
    isoCode: 'RU',
    name: 'Россия',
    currencyCode: 'RUB',
    currencySymbol: '₽',
    rubRate: 1,
    langCode: 'ru',
    legalizationDifficulty: 1,
    policeCheckDifficulty: 3,
    housingPerDayRub: 1800,
    streets:
      'Мокрый асфальт, реагент на ботинках и очереди у круглосуточных аптек. Фонари горят через один, зато камеры — почти в каждом дворе.',
    weather:
      'Долгая зима с чёрным льдом, короткое лето с тополиным пухом и дождём. Весной всё тает вместе с документами на ремонт.',
    visaNotes:
      'Гражданам РФ переезд внутри страны не нужен. Прописка, аренда и работа упираются в бумаги, а не в границы.',
    policeNotes:
      'Проверки документов обычны в метро и на вокзалах. Старые дела и старые улики живут в базе дольше, чем свидетели.',
    cities: [
      {
        id: 'moscow',
        name: 'Москва',
        countryId: 'ru',
        currencyCode: 'RUB',
        currencySymbol: '₽',
        rubRate: 1,
        langCode: 'ru',
        legalizationDifficulty: 1,
        policeCheckDifficulty: 4,
        housingPerDayRub: 2200,
        streets:
          'Проспекты с рекламой кредитов, дворы с запахом мокрой штукатурки и ночные очереди у вокзалов. В центре дорого даже молчать.',
        weather:
          'Сырой холод, гололёд и ветер между домами. Зимой свет фар ложится на лёд, и город становится похож на витрину.',
        gmNotes:
          'Полицейские проверки чаще у метро и на выездах. Дешёвое жильё — у МКАД, но дорога съедает время. Старые связи находятся в районах, а не в центре.',
        districts: [
          { id: 'khamovniki', name: 'Хамовники', summary: 'Тихие дворы, дорогие витрины и камеры, которые смотрят на всё.', policePresence: 3 },
          { id: 'basmanny', name: 'Басманный', summary: 'Смесь старых коммуналок, кофеен и офисов, где люди не задают лишних вопросов.', policePresence: 3 },
          { id: 'arbat', name: 'Арбат', summary: 'Туристы, уличные музыканты и карманники, которые работают быстрее полиции.', policePresence: 4 },
          { id: 'maryino', name: 'Марьино', summary: 'Спальный район с длинными дворами, где легко исчезнуть и трудно найти такси.', policePresence: 2 },
          { id: 'kuzminki', name: 'Кузьминки', summary: 'Панельные дома, гаражи и круглосуточные шиномонтажи без лишних бумаг.', policePresence: 2 },
          { id: 'lefortovo', name: 'Лефортово', summary: 'Старые казармы, госпитали и запах мокрого железа после дождя.', policePresence: 3 },
          { id: 'chertanovo', name: 'Чертаново', summary: 'Дешёвые квартиры, злые собаки и люди, которые помнят тебя ещё до долга.', policePresence: 2 },
          { id: 'sokolinaya-gora', name: 'Соколиная Гора', summary: 'Заводы, склады и ломбарды, где деньги пахнут машинным маслом.', policePresence: 3 },
        ],
      },
      {
        id: 'saint-petersburg',
        name: 'Санкт-Петербург',
        countryId: 'ru',
        currencyCode: 'RUB',
        currencySymbol: '₽',
        rubRate: 1,
        langCode: 'ru',
        legalizationDifficulty: 1,
        policeCheckDifficulty: 3,
        housingPerDayRub: 1700,
        streets:
          'Каналы с чёрной водой, мокрый гранит и ветер, который продувает пальто насквозь. Дворы-колодцы не пропускают сигнал.',
        weather:
          'Мелкий дождь и туман большую часть года. Лёд на набережных коварен: блестит как асфальт, пока не станет поздно.',
        gmNotes:
          'Город знает всех, кто остаётся дольше недели. Полиция вежлива, пока не всплывает старое дело. Дешёвое жильё — на окраинах, работа — в центре.',
      },
      {
        id: 'yekaterinburg',
        name: 'Екатеринбург',
        countryId: 'ru',
        currencyCode: 'RUB',
        currencySymbol: '₽',
        rubRate: 1,
        langCode: 'ru',
        legalizationDifficulty: 1,
        policeCheckDifficulty: 3,
        housingPerDayRub: 1200,
        streets:
          'Широкие проспекты, бетонные заборы и ночные бары, где деньги меняют владельца быстрее, чем остывает кофе.',
        weather:
          'Резкий мороз сменяется слякотью за один день. На трассах гололёд, и эвакуатор стоит дороже ночлега.',
        gmNotes:
          'Меньше камер, больше людей с оружием. Проверки на трассе — обычное дело. Переезд сюда дешевле, но работу искать дольше.',
      },
    ],
  },
  {
    id: 'gb',
    isoCode: 'GB',
    name: 'Великобритания',
    currencyCode: 'GBP',
    currencySymbol: '£',
    rubRate: 115,
    langCode: 'en',
    legalizationDifficulty: 4,
    policeCheckDifficulty: 4,
    housingPerDayRub: 6500,
    streets:
      'Мокрая брусчатка, CCTV на каждом углу и пабы, где тебя запомнят раньше, чем ты назовёшь имя. Очереди вежливые, но герметичные.',
    weather:
      'Дождь идёт не стеной, а фоном. Сырость входит в кости, а туман прячет машины до последнего метра.',
    visaNotes:
      'Легализация дорогая и бумажная: виза, банковский счёт, подтверждение адреса. Работа без документов уходит в тень и в криминал.',
    policeNotes:
      'Камеры и банковские следы работают против тебя. Обыск при понятых, изъятие телефона и долгая проверка — стандарт.',
    cities: [
      {
        id: 'london',
        name: 'Лондон',
        countryId: 'gb',
        currencyCode: 'GBP',
        currencySymbol: '£',
        rubRate: 115,
        langCode: 'en',
        legalizationDifficulty: 5,
        policeCheckDifficulty: 5,
        housingPerDayRub: 7500,
        streets:
          'Чёрные кэбы, дождь на стекле и камеры, которые не мигают. В центре каждый шаг стоит денег, на окраине — ещё больше времени.',
        weather:
          'Серый свет, туман с Темзы и дождь, который не заканчивается, а делает паузу. Зимой темнеет раньше, чем закрываются офисы.',
        gmNotes:
          'Идеальный город для слежки и плохой для исчезновения. Проверки документов на вокзалах, банковские блокировки и дорогое жильё быстро съедают запас.',
      },
      {
        id: 'manchester',
        name: 'Манчестер',
        countryId: 'gb',
        currencyCode: 'GBP',
        currencySymbol: '£',
        rubRate: 115,
        langCode: 'en',
        legalizationDifficulty: 4,
        policeCheckDifficulty: 4,
        housingPerDayRub: 4500,
        streets:
          'Кирпичные фасады, трамвайные пути и районы, где полиция знает всех по именам. Ночью центр шумит, окраины молчат.',
        weather:
          'Дождь и ветер с Пеннин, редкое солнце и постоянная сырость. Зимой тротуары покрываются тонким льдом без предупреждения.',
        gmNotes:
          'Бумаги проверяют жёстче, чем в Лондоне, но людей меньше. Хорошее место, чтобы залечь, если нет старых долгов и узнаваемого лица.',
      },
    ],
  },
  {
    id: 'de',
    isoCode: 'DE',
    name: 'Германия',
    currencyCode: 'EUR',
    currencySymbol: '€',
    rubRate: 98,
    langCode: 'de',
    legalizationDifficulty: 4,
    policeCheckDifficulty: 4,
    housingPerDayRub: 5200,
    streets:
      'Чистые улицы с граффити на бетоне, велосипедные дорожки и бюрократия, которая знает о тебе больше, чем сосед. Ночью тихо до звона в ушах.',
    weather:
      'Серое небо и мелкий дождь. Зимой снег быстро превращается в кашу, а ветер с Балтики продувает всё насквозь.',
    visaNotes:
      'Нужны регистрация по адресу, медицинская страховка и подтверждение дохода. Без бумаг нельзя снять жильё и открыть счёт.',
    policeNotes:
      'Немецкая полиция медленно начинает и долго не отпускает. Проверки документов, налоговые следы и видеозаписи работают системно.',
    cities: [
      {
        id: 'berlin',
        name: 'Берлин',
        countryId: 'de',
        currencyCode: 'EUR',
        currencySymbol: '€',
        rubRate: 98,
        langCode: 'de',
        legalizationDifficulty: 5,
        policeCheckDifficulty: 4,
        housingPerDayRub: 5500,
        streets:
          'Клубы до утра, пустые вокзалы и районы, где никто не спрашивает, откуда ты. Бюрократия при этом не спит.',
        weather:
          'Серо, сыро и ветрено. Зимой тротуары посыпают солью, но во дворах лёд остаётся до марта.',
        gmNotes:
          'Легко раствориться в толпе, трудно получить документы. Аренда без регистрации — серая зона с высоким риском. Полиция приезжает по расписанию.',
      },
      {
        id: 'hamburg',
        name: 'Гамбург',
        countryId: 'de',
        currencyCode: 'EUR',
        currencySymbol: '€',
        rubRate: 98,
        langCode: 'de',
        legalizationDifficulty: 4,
        policeCheckDifficulty: 4,
        housingPerDayRub: 5000,
        streets:
          'Порт, туман и склады, где товар меняет хозяина до официального оформления. Ветер пахнет мазутом и деньгами.',
        weather:
          'Дождь с моря и туман над каналами. Зимой гололёд на мостах опаснее, чем на дорогах.',
        gmNotes:
          'Портовые связи решают больше документов. Проверки на складах жёсткие, но договориться можно. Жильё дорогое, зато работа есть всегда.',
      },
    ],
  },
  {
    id: 'jp',
    isoCode: 'JP',
    name: 'Япония',
    currencyCode: 'JPY',
    currencySymbol: '¥',
    rubRate: 0.62,
    langCode: 'ja',
    legalizationDifficulty: 5,
    policeCheckDifficulty: 4,
    housingPerDayRub: 4800,
    streets:
      'Неон, узкие переулки и автоматы, которые не спят. Всё работает по правилам, пока ты не выпадаешь из очереди.',
    weather:
      'Влажное лето и сухая холодная зима. На севере снег и лёд, на юге — дожди и тайфуны.',
    visaNotes:
      'Виза требует спонсора, работы и жилья. Просроченная виза закрывает почти все легальные двери и делает каждую проверку угрозой.',
    policeNotes:
      'Вежливые проверки документов могут длиться часами. Иностранец с плохим языком автоматически попадает в категорию подозреваемых.',
    cities: [
      {
        id: 'tokyo',
        name: 'Токио',
        countryId: 'jp',
        currencyCode: 'JPY',
        currencySymbol: '¥',
        rubRate: 0.62,
        langCode: 'ja',
        legalizationDifficulty: 5,
        policeCheckDifficulty: 5,
        housingPerDayRub: 5500,
        streets:
          'Поезда, неон и очереди. Квартиры крошечные, стены тонкие, а камеры встроены в фонари. Город вежлив и всевидящ.',
        weather:
          'Влажное лето, холодная зима и редкий снег, который сразу превращается в грязь. Тайфуны останавливают транспорт, но не полицию.',
        gmNotes:
          'Документы проверяют часто и вежливо. Без языка легко подписать то, чего не понимаешь. Жильё дорогое, но безопасное — если ты в списке.',
      },
      {
        id: 'osaka',
        name: 'Осака',
        countryId: 'jp',
        currencyCode: 'JPY',
        currencySymbol: '¥',
        rubRate: 0.62,
        langCode: 'ja',
        legalizationDifficulty: 5,
        policeCheckDifficulty: 4,
        housingPerDayRub: 4000,
        streets:
          'Торговые аркады, шум и люди, которые торгуются громче, чем в Токио. Здесь проще найти нелегальную работу и сложнее сохранить лицо.',
        weather:
          'Жаркое влажное лето и прохладная зима. Дожди приходят внезапно и заливают улицы за минуты.',
        gmNotes:
          'Больше теневой работы, меньше камер в переулках. Полиция строже к иностранцам. Хорошее место, чтобы исчезнуть, если есть документы.',
      },
    ],
  },
  {
    id: 'us',
    isoCode: 'US',
    name: 'США',
    currencyCode: 'USD',
    currencySymbol: '$',
    rubRate: 90,
    langCode: 'en',
    legalizationDifficulty: 5,
    policeCheckDifficulty: 4,
    housingPerDayRub: 7500,
    streets:
      'Широкие авеню, машины и неон, который не выключают. Между кварталами — граница, которую лучше не переходить после полуночи.',
    weather:
      'От снежных бурь до влажной жары. В городах соль и лёд на дорогах, на юге — ливни и наводнения.',
    visaNotes:
      'Виза, номер социального страхования, работа и кредитная история. Без кредитной истории ты платишь вперёд и больше.',
    policeNotes:
      'Проверки на дорогах, обыски по ордеру и адвокаты, которые стоят дороже штрафа. Молчание — не всегда право, но часто стратегия.',
    cities: [
      {
        id: 'new-york',
        name: 'Нью-Йорк',
        countryId: 'us',
        currencyCode: 'USD',
        currencySymbol: '$',
        rubRate: 90,
        langCode: 'en',
        legalizationDifficulty: 5,
        policeCheckDifficulty: 4,
        housingPerDayRub: 9000,
        streets:
          'Пар, мусорные мешки и толпа, которая несётся мимо. Здесь можно быть никем, но за это берут аренду каждый день.',
        weather:
          'Холодный ветер с океана зимой и душное лето. Снег быстро становится коричневой кашей, а лёд остаётся в переулках.',
        gmNotes:
          'Скорость важнее документов. Полиция реагирует быстро, но и криминал быстрый. Дорогое жильё заставляет брать рискованную работу.',
      },
      {
        id: 'chicago',
        name: 'Чикаго',
        countryId: 'us',
        currencyCode: 'USD',
        currencySymbol: '$',
        rubRate: 90,
        langCode: 'en',
        legalizationDifficulty: 5,
        policeCheckDifficulty: 4,
        housingPerDayRub: 6000,
        streets:
          'Ветреные бульвары, старые кирпичные дома и районы, где все знают, кто кого кормит. Ночью ветер режет лицо.',
        weather:
          'Суровая зима с ледяным ветром и снежными заносами. На озёрных дорогах гололёд — обычное дело.',
        gmNotes:
          'Полиция знает районы лучше тебя. Дешёвое жильё есть, но соседство с долгами и старыми делами. Машина здесь не роскошь, а выживание.',
      },
    ],
  },
  {
    id: 'rs',
    isoCode: 'RS',
    name: 'Сербия',
    currencyCode: 'RSD',
    currencySymbol: 'дин.',
    rubRate: 0.85,
    langCode: 'sr',
    legalizationDifficulty: 3,
    policeCheckDifficulty: 3,
    housingPerDayRub: 2200,
    streets:
      'Дым, старые трамваи и люди, которые чинят всё сами. Бюрократия медленная, зато вход в страну мягче.',
    weather:
      'Жаркое лето и холодная зима с мокрым снегом. На окраинах лёд держится дольше, чем чистят дороги.',
    visaNotes:
      'Для многих виза не нужна на короткий срок. Легализация проще, чем в ЕС, но заработок и жильё дешевле.',
    policeNotes:
      'Проверки мягче, но связи важнее бумаг. На дорогах берут наличные, а старые знакомства решают больше, чем база.',
    cities: [
      {
        id: 'belgrade',
        name: 'Белград',
        countryId: 'rs',
        currencyCode: 'RSD',
        currencySymbol: 'дин.',
        rubRate: 0.85,
        langCode: 'sr',
        legalizationDifficulty: 3,
        policeCheckDifficulty: 3,
        housingPerDayRub: 2400,
        streets:
          'Кафаны до утра, дым и река, на которой стоят баржи. Люди говорят громко, но за словами следят.',
        weather:
          'Летом пыль и жара, зимой сырой холод. Снег выпадает редко, но лёд на тротуарах держится неделями.',
        gmNotes:
          'Легче найти неформальную работу и договориться без документов. Полиция берёт наличные, но не любит чужих. Дешёвая жизнь кончается, как только нужна медицина.',
      },
      {
        id: 'novi-sad',
        name: 'Нови-Сад',
        countryId: 'rs',
        currencyCode: 'RSD',
        currencySymbol: 'дин.',
        rubRate: 0.85,
        langCode: 'sr',
        legalizationDifficulty: 3,
        policeCheckDifficulty: 2,
        housingPerDayRub: 1800,
        streets:
          'Широкие бульвары, старые дома и студенты, которые сдают углы. Тише, чем в Белграде, и проще залечь.',
        weather:
          'Континентальная зима с ветром и снегом. Лёд на мостах опасен, а соль на улицах экономят.',
        gmNotes:
          'Хорошее место для передышки и дешёвой аренды. Работы меньше, зато проверки реже. Все быстро узнают, что ты чужой.',
      },
    ],
  },
];
