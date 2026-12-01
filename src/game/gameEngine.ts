import { SeededRng } from '../core/rng';
import { GAME_START_MS, formatGameStamp } from '../core/time';
import { formatMoney } from '../core/money';
import type {
  ActionId,
  GameState,
  LogTone,
  NewGameSetup,
  SurfaceState,
  WeatherKind,
} from '../core/types';
import { createPlayer } from '../modules/playerState';
import { createEconomy } from '../modules/economy';
import { createPolice } from '../modules/policeMemory';
import { createWeather, weatherAdvisory } from '../modules/weatherSystem';
import { pickOpeningEvent } from '../data/eventPicker';

const SAVE_VERSION = 1;
const LOG_LIMIT = 120;
const CASE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const WEATHER_RU: Record<WeatherKind, string> = {
  clear: 'ясно',
  overcast: 'пасмурно',
  fog: 'туман',
  drizzle: 'морось',
  rain: 'дождь',
  'freezing-rain': 'ледяной дождь',
  sleet: 'мокрый снег',
  snow: 'снег',
};

const SURFACE_RU: Record<SurfaceState, string> = {
  dry: 'сухо',
  damp: 'сыро',
  wet: 'мокро',
  icy: 'гололёдно',
  'black-ice': 'чёрный лёд',
};

function makeCaseId(seed: number): string {
  const rng = new SeededRng(seed ^ 0xca5e1d);
  let code = '';
  for (let i = 0; i < 6; i += 1) {
    code += CASE_ALPHABET[rng.int(0, CASE_ALPHABET.length - 1)];
  }
  return `BI-${code}`;
}

function pushLog(game: GameState, tone: LogTone, text: string, hour = game.hour): void {
  game.log.push({
    id: `log-${hour}-${game.log.length}-${text.length}`,
    hour,
    tone,
    text,
  });
  if (game.log.length > LOG_LIMIT) {
    game.log.splice(0, game.log.length - LOG_LIMIT);
  }
}

/** Общая сцена для случаев, когда ни одно событие не подошло под погоду. */
function fallbackOpening(game: GameState): string {
  const weather = WEATHER_RU[game.weather.kind] ?? 'серо';
  const surface = SURFACE_RU[game.weather.surface] ?? 'скользко';
  const temperature = Math.round(game.weather.temperatureC);
  return `СЦЕНА 01 · ${game.player.district}, ${game.player.origin.toLowerCase()}. ${temperature}°, ${weather}; под ногами ${surface}. Улица ждёт, кто двинется первым.`;
}

export function createNewGame(
  seed = (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0,
  setup: NewGameSetup = {},
): GameState {
  const gameSeed = seed >>> 0;
  const player = createPlayer(gameSeed, setup);
  const economy = createEconomy(0, {
    seed: gameSeed,
    currencyCode: setup.currencyCode ?? 'RUB',
  });
  if (typeof setup.startingCash === 'number' && Number.isFinite(setup.startingCash)) {
    economy.cash = Math.max(0, Math.round(setup.startingCash));
    economy.ledger = economy.ledger.map((entry) =>
      entry.id === 'ledger-initial'
        ? { ...entry, amount: economy.cash, balanceAfter: economy.cash }
        : entry,
    );
  }
  if (typeof setup.startingDebt === 'number' && Number.isFinite(setup.startingDebt)) {
    economy.debt = Math.max(0, Math.round(setup.startingDebt));
  }
  const weather = createWeather(gameSeed, 0);
  const caseId = makeCaseId(gameSeed);

  const game: GameState = {
    version: SAVE_VERSION,
    caseId,
    seed: gameSeed,
    startedAt: GAME_START_MS,
    hour: 0,
    status: 'active',
    player,
    economy,
    police: createPolice(),
    weather,
    log: [],
  };

  pushLog(game, 'system', `ДОСЬЕ ${caseId} · ОТКРЫТО`);
  pushLog(
    game,
    'neutral',
    `${formatGameStamp(game.startedAt, 0)}. ${player.district}, ${player.origin.toLowerCase()}.`,
  );

  const advisory = weatherAdvisory(weather);
  if (advisory) {
    pushLog(game, 'warning', advisory);
  }

  pushLog(
    game,
    'neutral',
    `${player.name}, ${player.age}. На улице — «${player.alias}». В кармане ${formatMoney(economy.cash, economy.currencyCode)}. Долг — ${formatMoney(economy.debt, economy.currencyCode)}.`,
  );
  pushLog(
    game,
    'system',
    `Аренда ${formatMoney(economy.rentPerDay, economy.currencyCode)}/день. Проценты ${(economy.dailyInterestRate * 100).toFixed(1)}%/день. Сюжетной брони нет.`,
  );

  // Стартовая сцена: событие служит только декорацией, последствия не применяются.
  const opening = pickOpeningEvent(game);
  if (opening) {
    pushLog(game, 'neutral', `СЦЕНА 01 · ${opening.title}. ${opening.description}`);
  } else {
    pushLog(game, 'neutral', fallbackOpening(game));
  }
  pushLog(game, 'system', 'СВОБОДНЫЙ ВВОД · опиши действие: что ты делаешь?');

  return game;
}

/**
 * Игровой цикл переведён на свободный ввод: карточных действий больше нет.
 * Экспорт сохранён ради совместимости с UI — обрабатывается только «новый забег».
 */
export function dispatch(state: GameState, action: ActionId): GameState {
  if (action === 'new') {
    return createNewGame();
  }
  return state;
}
