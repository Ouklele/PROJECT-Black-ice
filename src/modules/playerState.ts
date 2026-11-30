import { SeededRng, clamp, round1 } from '../core/rng';
import type { Injury, ModuleEvent, PlayerState } from '../core/types';

const FIRST_NAMES = [
  'Марк',
  'Илья',
  'Роман',
  'Даниил',
  'Кирилл',
  'Артём',
  'Лев',
  'Матвей',
  'Семён',
  'Влад',
] as const;

const LAST_NAMES = [
  'Волков',
  'Крамер',
  'Соловьёв',
  'Гай',
  'Рейн',
  'Орлов',
  'Штерн',
  'Ким',
  'Мороз',
  'Ясенев',
] as const;

const ALIASES = [
  'Тихий',
  'Срез',
  'Пепел',
  'Ключ',
  'Дым',
  'Ноль',
  'Стекло',
  'Ворон',
  'Шов',
  'Лёд',
  'Сухой',
  'Сивый',
] as const;

const ORIGINS = [
  'Порт, погрузочный район',
  'Северная промзона, барак у депо',
  'Съёмная комната над баром «Гвоздь»',
  'Общежитие у товарной станции',
  'Дом на Карской, третий этаж без лифта',
  'Заводская общага, блок Д',
] as const;

const DISTRICTS = ['Порт', 'Северный', 'Карский', 'Вокзальный', 'Промзона', 'Нижний город'] as const;

const TRAITS = [
  'Холодные руки',
  'Долгая память',
  'Тихий шаг',
  'Слабые колени',
  'Крепкий сон',
  'Пустой взгляд',
  'Быстрая реакция',
  'Шрамы на костяшках',
] as const;

export interface PlayerTickContext {
  temperatureC: number;
  resting: boolean;
}

export interface PlayerTickResult {
  state: PlayerState;
  events: ModuleEvent[];
}

export interface DamageResult {
  state: PlayerState;
  events: ModuleEvent[];
  died: boolean;
}

export function createPlayer(seed: number): PlayerState {
  const rng = new SeededRng(seed ^ 0x1ce1ce1);
  const first = rng.pick(FIRST_NAMES);
  const last = rng.pick(LAST_NAMES);
  const alias = rng.pick(ALIASES);
  const traits: string[] = [];
  while (traits.length < 2) {
    const trait = rng.pick(TRAITS);
    if (!traits.includes(trait)) {
      traits.push(trait);
    }
  }

  return {
    id: `player-${seed.toString(16)}`,
    name: `${first} ${last}`,
    alias,
    age: rng.int(23, 41),
    origin: rng.pick(ORIGINS),
    district: rng.pick(DISTRICTS),
    health: 100,
    stamina: rng.int(72, 88),
    hunger: rng.int(18, 34),
    warmth: rng.int(56, 70),
    pain: 0,
    injuries: [],
    conditions: [],
    traits,
    alive: true,
    hoursSurvived: 0,
    reputation: rng.int(8, 22),
  };
}

export function makeInjury(
  id: string,
  label: string,
  severity: 1 | 2 | 3,
  bleedPerHour = 0,
  healHours = 24,
  permanent = false,
): Injury {
  return {
    id,
    label,
    severity,
    bleedPerHour,
    remainingHours: permanent ? 0 : healHours,
    permanent,
  };
}

export function addInjury(state: PlayerState, injury: Injury): PlayerState {
  const existing = state.injuries.find((item) => item.label === injury.label);
  const injuries = existing
    ? state.injuries.map((item) => {
        if (item.label !== injury.label) {
          return item;
        }
        return {
          ...item,
          severity: Math.max(item.severity, injury.severity) as 1 | 2 | 3,
          bleedPerHour: Math.max(item.bleedPerHour, injury.bleedPerHour),
          remainingHours: Math.max(item.remainingHours, injury.remainingHours),
          permanent: item.permanent || injury.permanent,
        };
      })
    : [...state.injuries, injury];

  return syncConditions({
    ...state,
    injuries,
    pain: clamp(state.pain + injury.severity * 9, 0, 100),
  });
}

export function damagePlayer(
  state: PlayerState,
  amount: number,
  cause: string,
  options: { bleed?: number; injury?: Injury } = {},
): DamageResult {
  let next: PlayerState = {
    ...state,
    health: clamp(round1(state.health - Math.max(0, amount)), 0, 100),
    pain: clamp(state.pain + amount * 0.45, 0, 100),
  };
  const events: ModuleEvent[] = [];

  if (amount >= 2) {
    events.push({ tone: 'bad', text: `−${round1(amount)} HP · ${cause}` });
  }

  if (options.bleed && options.bleed > 0) {
    next = addInjury(
      next,
      makeInjury(
        `bleed-${state.hoursSurvived}-${Math.round(amount)}`,
        'Открытая рана',
        amount >= 25 ? 3 : 2,
        options.bleed,
        30,
      ),
    );
  }

  if (options.injury) {
    next = addInjury(next, options.injury);
  }

  if (next.health <= 0) {
    next = {
      ...next,
      health: 0,
      alive: false,
      deathCause: cause,
      conditions: syncConditions(next),
    };
    events.push({ tone: 'bad', text: `Смерть: ${cause}` });
  }

  return { state: next, events, died: next.health <= 0 };
}

export function tickPlayer(state: PlayerState, hours: number, context: PlayerTickContext): PlayerTickResult {
  let next: PlayerState = {
    ...state,
    injuries: state.injuries.map((injury) => ({ ...injury })),
  };
  const events: ModuleEvent[] = [];
  const healed: string[] = [];

  for (let i = 0; i < hours; i += 1) {
    if (!next.alive) {
      break;
    }

    const previousHealth = next.health;
    const previousHunger = next.hunger;
    const previousWarmth = next.warmth;

    const bleeding = next.injuries.reduce((sum, injury) => sum + injury.bleedPerHour, 0);
    const starving = next.hunger > 85 ? 0.55 : next.hunger > 70 ? 0.15 : 0;
    const freezing = next.warmth < 15 ? 0.5 : 0;
    const exhausted = next.stamina <= 5 ? 0.2 : 0;
    const regeneration =
      bleeding <= 0 && next.hunger < 60 && next.warmth > 40 && next.health < 100 ? 0.12 : 0;

    next = {
      ...next,
      health: clamp(round1(next.health - bleeding - starving - freezing - exhausted + regeneration), 0, 100),
      hunger: clamp(round1(next.hunger + 0.75), 0, 100),
      pain: clamp(round1(next.pain - 0.9), 0, 100),
      warmth: clamp(
        round1(
          context.resting
            ? next.warmth + 0.45
            : context.temperatureC < 12
              ? next.warmth - (0.18 + (12 - context.temperatureC) * 0.022)
              : next.warmth + 0.1,
        ),
        0,
        100,
      ),
      stamina: clamp(
        round1(
          next.stamina +
            (context.resting ? 1.6 : 0.35) * (next.hunger > 70 ? 0.35 : 1),
        ),
        0,
        100,
      ),
      hoursSurvived: next.hoursSurvived + 1,
      injuries: next.injuries
        .map((injury) => {
          if (injury.permanent) {
            return injury;
          }
          const remainingHours = injury.remainingHours - 1;
          if (remainingHours <= 0) {
            healed.push(injury.label);
          }
          return { ...injury, remainingHours };
        })
        .filter((injury) => injury.permanent || injury.remainingHours > 0),
    };

    if (previousHealth > 30 && next.health <= 30 && next.health > 0) {
      events.push({ tone: 'bad', text: 'Пульс сбивается. Держаться осталось недолго.' });
    }
    if (previousHunger < 70 && next.hunger >= 70) {
      events.push({ tone: 'warning', text: 'Голод скручивает желудок. Пора что-то решать.' });
    }
    if (previousWarmth > 25 && next.warmth <= 25) {
      events.push({ tone: 'warning', text: 'Пальцы не слушаются. Переохлаждение.' });
    }
    if (next.stamina <= 15 && next.stamina + 0.5 > 15) {
      events.push({ tone: 'warning', text: 'Ноги ватные. Истощение.' });
    }

    if (next.health <= 0) {
      next = {
        ...next,
        health: 0,
        alive: false,
        deathCause: next.deathCause ?? 'Тело не выдержало холода и крови',
        conditions: syncConditions(next),
      };
      events.push({ tone: 'bad', text: 'Свет в переулке гаснет.' });
      break;
    }
  }

  for (const label of [...new Set(healed)]) {
    if (!next.injuries.some((injury) => injury.label === label)) {
      events.push({ tone: 'good', text: `Травма зажила: ${label}.` });
    }
  }

  next = syncConditions(next);
  return { state: next, events };
}

export function isDead(state: PlayerState): boolean {
  return !state.alive || state.health <= 0;
}

function syncConditions(state: PlayerState): string[] {
  const conditions = new Set<string>();
  if (state.hunger >= 70) {
    conditions.add('Голод');
  }
  if (state.warmth <= 25) {
    conditions.add('Переохлаждение');
  }
  if (state.injuries.some((injury) => injury.bleedPerHour > 0)) {
    conditions.add('Кровотечение');
  }
  if (state.injuries.some((injury) => injury.severity === 3)) {
    conditions.add('Тяжёлая травма');
  }
  if (state.pain >= 60) {
    conditions.add('Шок');
  }
  if (state.stamina <= 15) {
    conditions.add('Истощение');
  }
  return [...conditions];
}
