/**
 * PROJECT: BLACK ICE — выбор событий из `noirEvents.ts`.
 *
 * Событийная база больше не является «карточками ходов»: она используется
 * только для стартовой сцены забега и как строительный материал оффлайн-фоллбэка
 * ИИ-режиссёра. Выбор учитывает погоду, поверхность и район игрока.
 */

import type { GameState } from '../core/types';
import type { EventChoice, EventConditions, EventTag, NoirEvent } from './noirEvents';
import { NOIR_EVENTS } from './noirEvents';

/** Район → тематические теги, к которым он тяготеет. */
const DISTRICT_TAGS: Record<string, EventTag[]> = {
  Порт: ['crime', 'collectors', 'police'],
  Северный: ['weather', 'survival', 'police'],
  Карский: ['crime', 'legal-work', 'police'],
  Вокзальный: ['crime', 'survival', 'collectors'],
  Промзона: ['legal-work', 'survival', 'weather'],
  'Нижний город': ['crime', 'police', 'collectors'],
};

export function districtTags(district: string): EventTag[] {
  return DISTRICT_TAGS[district] ?? ['survival', 'crime'];
}

/** Проверяет, подходит ли событие под текущее состояние мира. */
export function eventMatchesConditions(state: GameState, conditions: EventConditions): boolean {
  const { player, economy, police, weather } = state;

  if (conditions.flags && conditions.flags.length > 0) return false;
  if (conditions.minHour !== undefined && state.hour < conditions.minHour) return false;
  if (conditions.maxHour !== undefined && state.hour > conditions.maxHour) return false;
  if (conditions.weather && !conditions.weather.includes(weather.kind)) return false;
  if (conditions.surface && !conditions.surface.includes(weather.surface)) return false;
  if (conditions.minWindKph !== undefined && weather.windKph < conditions.minWindKph) return false;
  if (conditions.minIceRisk !== undefined && weather.iceRisk < conditions.minIceRisk) return false;
  if (conditions.minGrip !== undefined && weather.grip < conditions.minGrip) return false;
  if (conditions.maxGrip !== undefined && weather.grip > conditions.maxGrip) return false;
  if (conditions.minCash !== undefined && economy.cash < conditions.minCash) return false;
  if (conditions.maxCash !== undefined && economy.cash > conditions.maxCash) return false;
  if (conditions.minDebt !== undefined && economy.debt < conditions.minDebt) return false;
  if (conditions.minHealth !== undefined && player.health < conditions.minHealth) return false;
  if (conditions.maxHealth !== undefined && player.health > conditions.maxHealth) return false;
  if (conditions.minStamina !== undefined && player.stamina < conditions.minStamina) return false;
  if (conditions.maxStamina !== undefined && player.stamina > conditions.maxStamina) return false;
  if (conditions.minHunger !== undefined && player.hunger < conditions.minHunger) return false;
  if (conditions.maxWarmth !== undefined && player.warmth > conditions.maxWarmth) return false;
  if (conditions.minHeat !== undefined && police.heat < conditions.minHeat) return false;
  if (conditions.minSuspicion !== undefined && police.suspicion < conditions.minSuspicion) return false;
  if (conditions.minWantedLevel !== undefined && police.wantedLevel < conditions.minWantedLevel) return false;
  if (conditions.minRecords !== undefined && police.records.length < conditions.minRecords) return false;
  if (conditions.minInjuries !== undefined && player.injuries.length < conditions.minInjuries) return false;
  if (
    conditions.minCollectorStrikes !== undefined &&
    economy.collectorStrikes < conditions.minCollectorStrikes
  ) {
    return false;
  }
  if (conditions.hasWarrant !== undefined && police.warrant !== conditions.hasWarrant) return false;
  return true;
}

/**
 * Стартовая сцена забега: события, подходящие по погоде и поверхности,
 * с бонусом к весу за теги района. Возвращает `null`, если ничего не подошло.
 */
export function pickOpeningEvent(state: GameState): NoirEvent | null {
  const affinity = districtTags(state.player.district);
  const candidates = NOIR_EVENTS.filter((event) => eventMatchesConditions(state, event.conditions));
  if (!candidates.length) {
    return null;
  }

  const scored = candidates.map((event) => {
    const tags = event.tags ?? [];
    const districtScore = tags.filter((tag) => affinity.includes(tag)).length * 1.6;
    const weatherScore = tags.includes('weather') && state.weather.iceRisk >= 0.5 ? 1.2 : 0;
    return { event, weight: Math.max(0.2, (event.weight ?? 1) + districtScore + weatherScore) };
  });

  return weightedPick(scored);
}

/** Любое подходящее событие — сырьё для оффлайн-фоллбэка. */
export function pickFallbackEvent(state: GameState): NoirEvent | null {
  const candidates = NOIR_EVENTS.filter((event) => eventMatchesConditions(state, event.conditions));
  if (!candidates.length) {
    return null;
  }
  return weightedPick(candidates.map((event) => ({ event, weight: Math.max(0.2, event.weight ?? 1) })));
}

/** Случайный вариант внутри события. */
export function pickChoice(event: NoirEvent): EventChoice | null {
  if (!event.choices.length) {
    return null;
  }
  return event.choices[Math.floor(Math.random() * event.choices.length)] ?? null;
}

function weightedPick(items: Array<{ event: NoirEvent; weight: number }>): NoirEvent | null {
  const total = items.reduce((sum, item) => sum + item.weight, 0);
  if (total <= 0) {
    return items[0]?.event ?? null;
  }
  let roll = Math.random() * total;
  for (const item of items) {
    roll -= item.weight;
    if (roll <= 0) {
      return item.event;
    }
  }
  return items[items.length - 1]?.event ?? null;
}
