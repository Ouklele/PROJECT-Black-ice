# ARCHITECTURE — PROJECT: BLACK ICE

> Хардкорная текстовая life & street RPG в сеттинге современного нуара.
> Нет сюжетной брони. Нет «правильного» прохождения. Есть холодная математика,
> мокрый асфальт и последствия.

## 1. Цели и ограничения

| Цель | Решение |
| --- | --- |
| Кроссплатформенность (desktop / Android / iOS) | PWA: Vite + TypeScript + Tailwind CSS, standalone-манифест, offline-кэш |
| Нет сюжетной брони | Любой урон может убить; травмы и смерти сохраняются навсегда |
| Безжалостная экономика | Аренда, ежедневные проценты по долгу, штрафы, коллекторы |
| Долгая память полиции | Журнал преступлений, улики, свидетели, тепло, ордер, арест |
| Динамическая погода | Почасовой прогноз, влажность, гололёд и чёрный лёд, влияющие на риск |
| Детерминизм и воспроизводимость | Seed кампании + сериализуемое состояние RNG |
| Простая поддерживаемость | 4 изолированных модуля, общий `GameState`, тонкий UI-слой |

**Главный принцип:** модули ничего не знают об DOM и друг о друге. Движок
(`gameEngine`) — единственное место, где пересекаются состояния игрока, экономики,
полиции и погоды.

## 2. Стек

- **TypeScript 5.x**, strict mode, без UI-фреймворка.
- **Vite 7** — dev-server и production-сборка.
- **Tailwind CSS 4** через `@tailwindcss/vite`.
- **vite-plugin-pwa** — манифест, service worker, offline fallback.
- **localStorage** — версионированное автосохранение; в будущем — IndexedDB для
  нескольких слотов и истории.
- **Vanilla DOM** + шаблонные строки. Рендер идемпотентен: состояние → HTML.

## 3. Структура проекта

```text
PROJECT-Black-ice/
├─ AGENTS.md                  # правило автосохранения в git
├─ ARCHITECTURE.md            # этот документ
├─ opencode.json              # разрешения на git-команды
├─ index.html
├─ package.json
├─ vite.config.ts             # Vite + Tailwind + PWA
├─ tsconfig.json
├─ public/
│  ├─ icon.svg
│  └─ icon-maskable.svg
└─ src/
   ├─ main.ts                 # bootstrap, загрузка сейва, dispatch
   ├─ style.css               # Tailwind + нуар-тема, сканлайны, досье
   ├─ core/
   │  ├─ types.ts             # все доменные типы и GameState
   │  ├─ rng.ts               # mulberry32, SeededRng, hashString
   │  ├─ time.ts              # игровое время, форматирование
   │  └─ persistence.ts       # save/load/versioning/migration
   ├─ modules/
   │  ├─ playerState.ts       # здоровье, травмы, голод, тепло, смерть
   │  ├─ economy.ts           # наличные, долг, аренда, транзакции
   │  ├─ policeMemory.ts      # тепло, улики, ордер, патрули
   │  └─ weatherSystem.ts     # погода, поверхность, гололёд, прогноз
   ├─ game/
   │  └─ gameEngine.ts        # оркестрация, действия, часовой цикл, финалы
   └─ ui/
      └─ dossier.ts           # экран-досье, рендер модулей, обработка кнопок
```

## 4. Поток данных

```text
         ┌──────────────────────────────────────────────┐
         │                  GameState                   │
         │  player │ economy │ police │ weather │ log   │
         └────┬─────────┬─────────┬─────────┬───────────┘
              │         │         │         │
   действие   ▼         ▼         ▼         ▼
         ┌──────────────────────────────────────────────┐
         │                gameEngine                    │
         │  dispatch → advanceTime → cross-effects      │
         │  checkDeath / arrest / rent / collectors      │
         └──────────────────┬───────────────────────────┘
                            │ новый GameState
                            ▼
         ┌──────────────────────────────────────────────┐
         │        persistence.save(state)               │
         │        ui.render(state)                      │
         └──────────────────────────────────────────────┘
```

1. UI отправляет `ActionId` (wait / work / gig / lay-low / eat / pay-debt).
2. `dispatch` клонирует состояние (structuredClone) и применяет действие.
3. `advanceTime` идёт по часам: погода → игрок → полиция → события → смерть.
4. Каждый модуль возвращает новое состояние и список `ModuleEvent` для хроники.
5. После действия сейв пишется в localStorage, UI перерисовывается целиком.

**Инвариант:** UI никогда не мутирует `GameState`. Движок никогда не трогает DOM.

## 5. GameState

```ts
interface GameState {
  version: number;
  caseId: string;        // "BI-XXXXXX", номер досье
  seed: number;          // детерминизм кампании
  startedAt: number;     // epoch ms, 27.11.2026 19:00 MSK
  hour: number;          // часы с начала кампании
  status: 'active' | 'dead' | 'incarcerated';
  ending?: { title: string; text: string };
  player: PlayerState;
  economy: EconomyState;
  police: PoliceState;
  weather: WeatherState;
  log: LogEntry[];       // хроника, ограничена 120 записями
}
```

Все модули сериализуемы в JSON. Никаких классов с методами и ссылок на DOM в
состоянии. RNG хранится числом (`rngState` у погоды, seed кампании у движка).

## 6. Модуль PlayerState

**Ответственность:** тело, травмы, ресурсы выживания, окончательная смерть.

### Данные

```ts
interface PlayerState {
  id: string;
  name: string;
  alias: string;
  age: number;
  origin: string;
  district: string;
  health: number;      // 0..100
  stamina: number;     // 0..100
  hunger: number;      // 0 (сыт) .. 100 (голоден)
  warmth: number;      // 0..100
  pain: number;        // 0..100
  injuries: Injury[];  // severity 1..3, bleedPerHour, remainingHours, permanent
  conditions: string[];// "Голод", "Переохлаждение", "Кровотечение"...
  traits: string[];
  alive: boolean;
  deathCause?: string;
  hoursSurvived: number;
  reputation: number;  // 0..100, влияет на патрули и заказы
}
```

### Правила

- `damagePlayer` не имеет «пола»: 0 HP = смерть, `status = 'dead'`, финал навсегда.
- Тяжёлые травмы (`severity = 3`) могут быть постоянными: штраф к выносливости
  и повышенный риск повторного урона.
- Кровотечение каждый час снимает HP; тяжёлое кровотечение убивает быстрее, чем
  игрок успевает дойти до «врача» (в текущем скелете — переждать/лечь на дно).
- Голод > 70 блокирует восстановление выносливости, > 85 снимает HP.
- Тепло < 25 включает «Переохлаждение»; при 0 — быстрый урон.
- Каждый час: голод +0.75, тепло зависит от температуры, травмы заживают,
  боль спадает, здоровье медленно восстанавливается при хороших условиях.
- Смерть проверяется в движке после каждого источника урона и каждого часа.

### API

```ts
createPlayer(seed): PlayerState
damagePlayer(state, amount, cause, opts): { state, events, died }
addInjury(state, injury): PlayerState
tickPlayer(state, hours, ctx): { state, events }
isDead(state): boolean
```

## 7. Модуль Economy

**Ответственность:** наличные, банк, долг, аренда, цены, журнал транзакций.

### Данные

```ts
interface EconomyState {
  cash: number;
  bank: number;
  debt: number;
  dailyInterestRate: number; // 0.022 = 2.2% в день
  rentPerDay: number;        // 35
  ledger: LedgerEntry[];     // последние 40 операций
  lastSettledDay: number;
  collectorStrikes: number;
}
```

### Правила

- Наличные — единственный мгновенный ресурс. Банк — в roadmap (нужен счёт и
  «чистые» деньги).
- Недостача аренды **не прощается**: разница уходит в долг.
- Долг ежедневно капитализируется: `debt += debt * rate`.
- При долге ≥ 900 приходит коллектор: урон здоровью + травма, счётчик ударов.
  Это не скриптовое поражение — игрок может умереть от последствий.
- Цены зависят от погоды (гололёд +15%) и полицейского давления (наценка за риск).
- Каждая операция пишет `LedgerEntry` с балансом после операции.

### API

```ts
createEconomy(): EconomyState
earn(state, amount, label, hour): EconomyState
spend(state, amount, label, hour): { state, ok }
quote(base, ctx): number
settleDay(state, day, hour): { state, events, collectorHit }
```

## 8. Модуль PoliceMemory

**Ответственность:** долгая память города. Не «звёзды розыска», а журнал дел.

### Данные

```ts
interface PoliceState {
  heat: number;        // 0..100 — насколько город смотрит на игрока
  suspicion: number;   // 0..100 — фоновое внимание района
  wantedLevel: 0..4;
  warrant: boolean;    // ордер: остановка = арест
  records: CrimeRecord[];
  lastStopHour: number;
  detentions: number;
  precinct: string;
}

interface CrimeRecord {
  id, hour, label, severity, witnesses, evidence, closed;
}
```

### Правила

- `recordCrime` добавляет тепло с учётом свидетелей и улик:
  `heat += severity * (0.35..0.65) * (0.8..1.2)`.
- Тепло спадает медленно (0.28/час), при ордере — почти не спадает (0.08/час).
- `wantedLevel` вычисляется из тепла: 0 — чисто, 1 — внимание, 2 — интерес,
  3 — ордер, 4 — розыск.
- Ордер выдаётся при heat ≥ 75. Остановка с ордером = арест и финал
  «Дело закрыто. Срок». Без ордера — штраф или предупреждение.
- Патрули чаще в тумане; гололёд снижает скорость реакции, но повышает шанс
  привлечь внимание аварией.
- Записи не удаляются со временем: архив — часть «долгой памяти». Закрытые дела
  остаются в досье.

### API

```ts
createPolice(): PoliceState
recordCrime(state, crime): PoliceState
tickPolice(state, hours): PoliceState
stopChance(state, weather, reputation): number
wantedLabel(state): string
```

## 9. Модуль WeatherSystem

**Ответственность:** почасовой климат, состояние покрытия, риск гололёда, прогноз.

### Данные

```ts
interface WeatherState {
  hour, temperatureC, kind, windKph, humidity, precipitationMm;
  wetness: number;      // 0..1 — сколько влаги держит асфальт
  surface: SurfaceState;// dry | damp | wet | icy | black-ice
  iceRisk: number;      // 0..1
  grip: number;         // 0..1
  forecast: ForecastEntry[];
  rngState: number;
  seed: number;
}
```

### Модель

1. **Температура** — сезонная база + суточная синусоида + случайное блуждание.
2. **Осадки** — марковские переходы между состояниями (ясно, пасмурно, туман,
   морось, дождь, ледяной дождь, мокрый снег, снег) с поправкой на температуру.
3. **Влажность покрытия** (`wetness`) накапливается от осадков и высыхает от
   ветра. Это ключ к чёрному льду: дождь → похолодание → прозрачная корка.
4. **Поверхность**:
   - `dry` / `damp` / `wet` — обычные состояния;
   - `icy` — видимый лёд при `wetness > 0.62` и температуре ≤ 0.4 °C;
   - `black-ice` — тонкая корка при `wetness 0.2..0.62`, температуре ≤ −1 °C,
     особенно после ледяного дождя.
5. **iceRisk** = влага × заморозка × тип осадков; **grip** падает от риска и
   состояния покрытия.
6. **Прогноз** — симуляция копии состояния на 6 часов вперёд (тот же RNG-поток,
   но изолированный), поэтому прогноз честный, а не декоративный.

### Влияние на игру

| Состояние | Смена в доках | Скользкая работа | Патрули |
| --- | --- | --- | --- |
| dry | базовый риск | базовый | базовые |
| damp | +5% травм | +5% | базовые |
| wet | +12% | +10% | +5% |
| icy | +30% | +22% | +10% |
| black-ice | +45% | +35% | +15% |

Погода также меняет оплату (простой в порту при гололёде), расход тепла и
вероятность случайных уличных событий.

### API

```ts
createWeather(seed, hour): WeatherState
tickWeather(state, hours): WeatherState
deriveSurface(wetness, tempC, kind): SurfaceState
computeIceRisk(wetness, tempC, kind): number
weatherLabel(kind): string
surfaceLabel(surface): string
```

## 10. GameEngine: часовой цикл

```text
advanceTime(state, hours, activity):
  for each hour:
    hour += 1
    weather = tickWeather(weather, 1)
    logWeatherTransition(prevSurface → surface)
    player = tickPlayer(player, 1, temperature, activity)
    police = tickPolice(police, 1)
    if crossed midnight: economy.settleDay()
      if debt ≥ 900: collector damage + injury
    ambientEvent(rng(hour)): кошелёк / драка / сирены / холод
    policeStopCheck(rng(hour))
    checkDeath()                // приоритет выше всех событий
    if status != active: break
```

### Действия скелета

| Действие | Время | Деньги | Риски |
| --- | --- | --- | --- |
| Переждать час | 1 ч | 0 | голод, холод, патруль |
| Смена в доках | 4 ч | 42–60 $ | травма от льда, выносливость |
| Скользкая работа | 3 ч | 95–160 $ | тепло полиции, травма, арест |
| Лечь на дно | 6 ч | −15 $ | голод, потеря времени |
| Поесть | 0 ч | −14 $ | — |
| Погасить долг | 0 ч | −cash | — |

### Финалы

- **Смерть** — HP ≤ 0. Причина фиксируется, сейв остаётся «мёртвым».
- **Арест** — остановка при ордере. Наличные изымаются, статус `incarcerated`.
- Оба финала необратимы: только новое досье с новым seed.

## 11. Сохранение

- Ключ: `black-ice:save:v1`.
- Формат: JSON `GameState` + `version`.
- Автосохранение после каждого действия и при старте новой игры.
- При несовпадении версии — миграции; при ошибке парсинга — новое досье,
  повреждённый сейв не блокирует запуск.
- `structuredClone` для действий исключает случайную мутацию предыдущего сейва.
- Roadmap: IndexedDB, 3 слота, экспорт/импорт JSON, хеш целостности.

## 12. PWA

- `display: standalone`, `theme_color: #06080b`.
- Service worker (Workbox) кэширует shell и статику; `navigateFallback` на
  `index.html`.
- Иконки: SVG any + maskable.
- UI адаптивен: три колонки на desktop, одна на телефоне.
- Никаких внешних шрифтов и CDN — приложение полностью работает офлайн.

## 13. Нуар-интерфейс

- Палитра: почти чёрный `#06080b`, холодный лёд `#9fe8ff`, ржавчина `#d08a5a`,
  кровь `#ff5d5d`, бумага `#d7e3e8`.
- Моноширинный шрифт, тонкие рамки, «штампы» досье, сканлайны и зерно.
- Экран = досье: слева тело и травмы, в центре хроника и действия, справа
  погода, полиция и деньги.
- Все значения подаются как факты дела, без объяснений «как играть».

## 14. Roadmap

1. **v0.1 (текущий скелет):** 4 модуля, часовой цикл, 6 действий, death/arrest,
   автосейв, PWA, нуар-досье.
2. **v0.2:** районы и перемещение, NPC, заказы, укрытия, лечение, цены по районам.
3. **v0.3:** полицейские дела (свидетели, обыски, допросы), адвокат, суд.
4. **v0.4:** расширенная экономика (банк, кредиторы, чёрный рынок), работа/бизнес.
5. **v0.5:** погодные ЧП (аварии, закрытые мосты), сезонные циклы, прогноз на 48 ч.
6. **v1.0:** контент-пайплайн, баланс, доступность, локализация, аудио.

## 15. Правила разработки

- Любое изменение баланса — только через константы модуля, не через UI.
- Новый эффект сначала появляется в модуле, затем в `advanceTime`.
- Каждая новая механика обязана иметь сериализуемое состояние и запись в хронике.
- Смерть и тяжёлые травмы не откатываются, кроме загрузки более старого сейва
  (в будущем — слоты; сейчас автосейв один).
- После изменений — `git add .`, `git commit`, `git push origin main`.
