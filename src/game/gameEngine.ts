import { SeededRng, clamp, hashString } from '../core/rng';
import { GAME_START_MS, dayNumber, formatGameStamp } from '../core/time';
import type {
  ActionId,
  GameState,
  LogTone,
  ModuleEvent,
} from '../core/types';
import {
  addInjury,
  createPlayer,
  damagePlayer,
  makeInjury,
  tickPlayer,
} from '../modules/playerState';
import {
  addDebt,
  createEconomy,
  earn,
  quote,
  repayDebt,
  settleDay,
  spend,
} from '../modules/economy';
import {
  createPolice,
  recordCrime,
  stopChance,
  tickPolice,
} from '../modules/policeMemory';
import { createWeather, tickWeather, weatherAdvisory } from '../modules/weatherSystem';

const SAVE_VERSION = 1;
const LOG_LIMIT = 120;
const CASE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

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

function pushEvents(game: GameState, events: ModuleEvent[]): void {
  for (const event of events) {
    pushLog(game, event.tone, event.text);
  }
}

export function createNewGame(seed = (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0): GameState {
  const gameSeed = seed >>> 0;
  const player = createPlayer(gameSeed);
  const economy = createEconomy(0);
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
    `${player.name}, ${player.age}. На улице — «${player.alias}». В кармане ${economy.cash}$. Долг — ${economy.debt}$.`,
  );
  pushLog(
    game,
    'system',
    `Аренда ${economy.rentPerDay}$/день. Проценты ${(economy.dailyInterestRate * 100).toFixed(1)}%/день. Сюжетной брони нет.`,
  );

  return game;
}

export function dispatch(state: GameState, action: ActionId): GameState {
  if (action === 'new') {
    return createNewGame();
  }
  if (state.status !== 'active') {
    return state;
  }

  switch (action) {
    case 'wait':
      return waitHour(state);
    case 'work':
      return workDocks(state);
    case 'gig':
      return runGig(state);
    case 'lay-low':
      return layLow(state);
    case 'eat':
      return eat(state);
    case 'pay-debt':
      return payDebt(state);
    default:
      return state;
  }
}

function waitHour(state: GameState): GameState {
  const draft = structuredClone(state);
  pushLog(draft, 'neutral', 'Ты пережидаешь час. Город делает то же самое.');
  advanceTime(draft, 1, 'rest');
  return draft;
}

function workDocks(state: GameState): GameState {
  const draft = structuredClone(state);
  if (draft.player.stamina < 22) {
    pushLog(draft, 'warning', 'На смену не хватает сил. Сначала нужно прийти в себя.');
    return draft;
  }

  const rng = new SeededRng(hashString(`${draft.seed}:work:${draft.hour}`));
  const weatherPenalty = draft.weather.surface === 'black-ice' ? 5 : draft.weather.surface === 'icy' ? 3 : 0;
  const pay = Math.max(20, 42 + rng.int(0, 18) - weatherPenalty);
  draft.economy = earn(draft.economy, pay, 'Смена в доках', draft.hour);
  draft.player = {
    ...draft.player,
    stamina: clamp(draft.player.stamina - 26, 0, 100),
    hunger: clamp(draft.player.hunger + 5, 0, 100),
    warmth: clamp(draft.player.warmth - 3, 0, 100),
  };
  pushLog(draft, 'good', `Смена в доках: +${pay}$. Металл холодный, деньги грязные.`);

  const injuryChance =
    0.055 + draft.weather.iceRisk * 0.4 + (draft.player.stamina < 35 ? 0.08 : 0);
  if (rng.chance(injuryChance)) {
    const label = rng.pick(['Сорванная спина', 'Падение на решётке', 'Разбитое плечо']);
    const damage = rng.int(5, 13);
    const injury = makeInjury(
      `injury-${draft.hour}-dock`,
      label,
      rng.chance(0.18) ? 3 : 2,
      0,
      24 + rng.int(0, 16),
    );
    const result = damagePlayer(draft.player, damage, 'Падение на мокром металле', { injury });
    draft.player = result.state;
    pushEvents(draft, result.events);
    pushLog(draft, 'bad', `Травма: ${label}. Смена закончилась раньше.`);
    if (checkDeath(draft)) {
      return draft;
    }
  }

  advanceTime(draft, 4, 'work');
  return draft;
}

function runGig(state: GameState): GameState {
  const draft = structuredClone(state);
  if (draft.player.stamina < 30) {
    pushLog(draft, 'warning', 'Для скользкой работы нужны силы. Сейчас ты слишком пуст.');
    return draft;
  }

  const rng = new SeededRng(hashString(`${draft.seed}:gig:${draft.hour}`));
  const pay = 95 + rng.int(0, 65) + Math.round(draft.weather.iceRisk * 18);
  draft.economy = earn(draft.economy, pay, 'Скользкая работа', draft.hour);
  draft.player = {
    ...draft.player,
    stamina: clamp(draft.player.stamina - 24, 0, 100),
    hunger: clamp(draft.player.hunger + 4, 0, 100),
    warmth: clamp(draft.player.warmth - 4, 0, 100),
  };

  const severity = 18 + rng.int(0, 18);
  const witnesses = rng.chance(0.38);
  const evidence = rng.chance(0.3);
  draft.police = recordCrime(
    draft.police,
    {
      id: `crime-${draft.hour}-gig`,
      label: 'Курьер без вопросов',
      severity,
      witnesses,
      evidence,
    },
    draft.hour,
  );

  pushLog(
    draft,
    'warning',
    `Скользкая работа: +${pay}$. ${witnesses ? 'Тебя видели.' : 'Свидетелей нет.'} Тепло полиции: ${draft.police.heat.toFixed(1)}.`,
  );
  if (draft.police.warrant) {
    pushLog(draft, 'bad', 'На тебя выписан ордер. Остановка теперь означает наручники.');
  }

  const injuryChance = 0.06 + draft.weather.iceRisk * 0.45 + draft.police.heat / 500;
  if (rng.chance(injuryChance)) {
    const injury = makeInjury(
      `injury-${draft.hour}-gig`,
      'Удар при падении',
      2,
      0.25,
      18,
    );
    const result = damagePlayer(draft.player, rng.int(4, 11), 'Погоня по чёрному льду', { injury });
    draft.player = result.state;
    pushEvents(draft, result.events);
    pushLog(draft, 'bad', 'Ты упал на бегу. Куртка порвана, бок горит.');
    if (checkDeath(draft)) {
      return draft;
    }
  }

  advanceTime(draft, 3, 'work');
  return draft;
}

function layLow(state: GameState): GameState {
  const draft = structuredClone(state);
  const cost = 15;
  const payment = spend(draft.economy, cost, 'Комната на ночь', draft.hour);
  if (!payment.ok) {
    pushLog(draft, 'warning', `На комнату нужно ${cost}$. У тебя ${draft.economy.cash.toFixed(2)}$.`);
    return draft;
  }

  draft.economy = payment.state;
  draft.police = {
    ...draft.police,
    heat: clamp(draft.police.heat - 14, 0, 100),
    suspicion: clamp(draft.police.suspicion - 3, 4, 100),
  };
  pushLog(draft, 'neutral', 'Ты уходишь в тень: шторы задёрнуты, телефон выключен. Шесть часов тишины.');
  advanceTime(draft, 6, 'rest');
  return draft;
}

function eat(state: GameState): GameState {
  const draft = structuredClone(state);
  const price = quote(12, { weather: draft.weather, heat: draft.police.heat });
  const payment = spend(draft.economy, price, 'Еда и горячий чай', draft.hour);
  if (!payment.ok) {
    pushLog(draft, 'warning', `На еду нужно ${price.toFixed(2)}$. В кармане пусто.`);
    return draft;
  }

  draft.economy = payment.state;
  draft.player = {
    ...draft.player,
    hunger: clamp(draft.player.hunger - 38, 0, 100),
    warmth: clamp(draft.player.warmth + 4, 0, 100),
    stamina: clamp(draft.player.stamina + 5, 0, 100),
    pain: clamp(draft.player.pain - 2, 0, 100),
  };
  pushLog(draft, 'good', `Еда: −${price.toFixed(2)}$. Желудок на время замолкает.`);
  advanceTime(draft, 1, 'rest');
  return draft;
}

function payDebt(state: GameState): GameState {
  const draft = structuredClone(state);
  if (draft.economy.debt <= 0) {
    pushLog(draft, 'system', 'Долг закрыт. В городе это ничего не значит.');
    return draft;
  }
  if (draft.economy.cash < 5) {
    pushLog(draft, 'warning', 'Платить нечем. Долг подождёт. Проценты — нет.');
    return draft;
  }

  const before = draft.economy.debt;
  const result = repayDebt(draft.economy, Math.min(draft.economy.cash, draft.economy.debt), draft.hour);
  draft.economy = result.state;
  pushLog(
    draft,
    'good',
    `Долг: ${before.toFixed(2)} → ${draft.economy.debt.toFixed(2)}$. Заплачено ${result.paid.toFixed(2)}$.`,
  );
  return draft;
}

function advanceTime(game: GameState, hours: number, activity: 'rest' | 'work'): void {
  for (let i = 0; i < hours; i += 1) {
    if (game.status !== 'active') {
      return;
    }

    const previousHour = game.hour;
    const previousSurface = game.weather.surface;
    game.hour += 1;
    game.weather = tickWeather(game.weather, 1);

    if (previousSurface !== game.weather.surface) {
      const advisory = weatherAdvisory(game.weather);
      if (advisory) {
        pushLog(game, 'warning', advisory);
      }
    }

    const playerTick = tickPlayer(game.player, 1, {
      temperatureC: game.weather.temperatureC,
      resting: activity === 'rest',
    });
    game.player = playerTick.state;
    pushEvents(game, playerTick.events);

    if (checkDeath(game)) {
      return;
    }

    game.police = tickPolice(game.police, 1);

    const dayBoundary = Math.floor(game.hour / 24) !== Math.floor(previousHour / 24);
    if (dayBoundary) {
      const settle = settleDay(game.economy, Math.floor(game.hour / 24), game.hour);
      game.economy = settle.state;
      pushLog(game, 'system', `ДЕНЬ ${dayNumber(game.hour)} · Город выставил счёт.`);
      pushEvents(game, settle.events);

      if (settle.collectorHit) {
        const collectorRng = new SeededRng(hashString(`${game.seed}:collector:${game.hour}`));
        const damage = 7 + collectorRng.int(0, 9);
        const injury = makeInjury(
          `injury-${game.hour}-collector`,
          game.economy.debt >= 1500 ? 'Сломанные рёбра' : 'Отбитые почки',
          game.economy.debt >= 1500 ? 3 : 2,
          0,
          40,
        );
        const result = damagePlayer(game.player, damage, 'Коллекторы', { injury });
        game.player = result.state;
        pushEvents(game, result.events);
        pushLog(game, 'bad', 'Ночью в дверь не стучали. Просто вошли.');
        if (checkDeath(game)) {
          return;
        }
      }
    }

    maybeAmbient(game);
    if (checkDeath(game)) {
      return;
    }

    maybePoliceStop(game);
    if (checkDeath(game)) {
      return;
    }
  }
}

function maybeAmbient(game: GameState): void {
  const rng = new SeededRng(hashString(`${game.seed}:ambient:${game.hour}`));
  if (!rng.chance(0.035)) {
    return;
  }

  const roll = rng.next();
  if (roll < 0.32) {
    const found = rng.int(5, 22);
    game.economy = earn(game.economy, found, 'Найдено на улице', game.hour);
    pushLog(game, 'good', `На мокром тротуаре — мятая купюра. +${found}$.`);
    return;
  }

  if (roll < 0.55) {
    const stolen = Math.min(game.economy.cash, rng.int(4, 16));
    if (stolen > 0) {
      game.economy = spend(game.economy, stolen, 'Отобрали в переулке', game.hour).state;
    }
    const result = damagePlayer(game.player, rng.int(3, 9), 'Случайная стычка');
    game.player = result.state;
    pushEvents(game, result.events);
    pushLog(game, 'bad', 'В переулке двое. Разговор короткий. Кошелёк легче.');
    return;
  }

  if (roll < 0.72) {
    game.police = {
      ...game.police,
      heat: clamp(game.police.heat + 2, 0, 100),
      suspicion: clamp(game.police.suspicion + 3, 0, 100),
    };
    pushLog(game, 'warning', 'Патрульная машина проходит медленно. Водитель смотрит на тебя на секунду дольше нужного.');
    return;
  }

  if (roll < 0.86) {
    const advisory = weatherAdvisory(game.weather);
    if (advisory) {
      pushLog(game, 'warning', advisory);
    }
    return;
  }

  game.player = {
    ...game.player,
    stamina: clamp(game.player.stamina - 3, 0, 100),
    warmth: clamp(game.player.warmth - 2, 0, 100),
  };
  pushLog(game, 'neutral', 'Ветер пробирается под куртку. Час тянется дольше, чем должен.');
}

function maybePoliceStop(game: GameState): void {
  if (game.status !== 'active' || game.player.health <= 0) {
    return;
  }

  const rng = new SeededRng(hashString(`${game.seed}:stop:${game.hour}`));
  const chance = stopChance(game.police, game.weather, game.player.reputation);
  if (chance <= 0 || !rng.chance(chance)) {
    return;
  }

  game.police = { ...game.police, lastStopHour: game.hour };

  if (game.police.warrant) {
    const seized = game.economy.cash;
    if (seized > 0) {
      game.economy = spend(game.economy, seized, 'Изъято при задержании', game.hour).state;
    }
    game.police = {
      ...game.police,
      detentions: game.police.detentions + 1,
      heat: 100,
      wantedLevel: 4,
    };
    game.status = 'incarcerated';
    game.ending = {
      title: 'ДЕЛО ЗАКРЫТО · СРОК',
      text: `Наручники. ${seized.toFixed(2)}$ изъяты. ${game.police.precinct} закрыл дело без суеты. Досье не пересматривается.`,
    };
    pushLog(
      game,
      'bad',
      `Остановка по ордеру. ${seized > 0 ? `Изъято ${seized.toFixed(2)}$. ` : ''}Наручники.`,
    );
    return;
  }

  const fine = 18 + rng.int(0, 40);
  if (rng.chance(0.65)) {
    const payment = spend(game.economy, fine, `Штраф · ${game.police.precinct}`, game.hour);
    if (payment.ok) {
      game.economy = payment.state;
      pushLog(game, 'bad', `Проверка документов. Штраф ${fine}$. Дешевле, чем объяснять.`);
    } else {
      game.economy = addDebt(game.economy, fine, 'Штраф в долг', game.hour);
      pushLog(game, 'bad', `Штраф ${fine}$ записан в долг. Участок не принимает извинения.`);
    }
  } else {
    pushLog(game, 'warning', 'Патруль смотрит в документы дольше нужного. Отпускают. Пока.');
  }

  game.police = {
    ...game.police,
    heat: clamp(game.police.heat - (rng.chance(0.65) ? 10 : 6), 0, 100),
  };
}

function checkDeath(game: GameState, cause = 'Тело не выдержало холода и крови'): boolean {
  if (game.status !== 'active') {
    return true;
  }
  if (game.player.health > 0 && game.player.alive) {
    return false;
  }
  die(game, game.player.deathCause ?? cause);
  return true;
}

function die(game: GameState, cause: string): void {
  if (game.status !== 'active') {
    return;
  }
  game.status = 'dead';
  game.player = {
    ...game.player,
    health: 0,
    alive: false,
    deathCause: cause,
  };
  game.ending = {
    title: 'ДЕЛО ЗАКРЫТО · СМЕРТЬ',
    text: `${cause}. Город не остановился. Досье не пересматривается.`,
  };
  pushLog(game, 'bad', `СМЕРТЬ · ${cause}`);
}
