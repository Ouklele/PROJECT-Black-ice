/**
 * PROJECT: BLACK ICE — AI Game Master.
 *
 * Гибридный режиссёр: свободный ввод игрока уходит в локальную или облачную
 * модель, а при любой ошибке (нет сети, нет ключа, таймаут, битый JSON)
 * управление бесшовно переходит к заготовленной логике `noirEvents.ts`.
 *
 * Никаких зависимостей: только fetch, localStorage и модули игры.
 */

import type { GameState, Injury, LogTone, PoliceState } from '../core/types';
import { NOIR_EVENTS } from '../data/noirEvents';
import type { EventConditions, EventConsequences, NoirEvent } from '../data/noirEvents';
import { addDebt, earn, spend } from '../modules/economy';
import { damagePlayer, makeInjury, tickPlayer } from '../modules/playerState';
import { recordCrime } from '../modules/policeMemory';

export type AiProvider = 'local' | 'groq' | 'openrouter' | 'gemini';

export interface AiSettings {
  provider: AiProvider;
  apiKey: string;
  baseUrl: string;
  model: string;
}

export interface AiProviderInfo {
  id: AiProvider;
  label: string;
  baseUrl: string;
  model: string;
  needsKey: boolean;
  hint: string;
}

export const AI_PROVIDERS: readonly AiProviderInfo[] = [
  {
    id: 'local',
    label: 'Local Ollama / LM Studio',
    baseUrl: 'http://localhost:11434/v1',
    model: 'qwen2.5:7b',
    needsKey: false,
    hint: 'Без лимитов и интернета. Для Ollama разреши источник: OLLAMA_ORIGINS=*',
  },
  {
    id: 'groq',
    label: 'Groq',
    baseUrl: 'https://api.groq.com/openai/v1',
    model: 'llama-3.3-70b-versatile',
    needsKey: true,
    hint: 'Быстрый облачный Inference. Ключ: console.groq.com/keys',
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'meta-llama/llama-3.3-70b-instruct:free',
    needsKey: true,
    hint: 'Используй бесплатные модели с суффиксом :free. Ключ: openrouter.ai/keys',
  },
  {
    id: 'gemini',
    label: 'Gemini (AI Studio)',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
    model: 'gemini-2.0-flash',
    needsKey: true,
    hint: 'Ключ Google AI Studio: aistudio.google.com/apikey',
  },
];

const STORAGE_KEY = 'black-ice.ai.settings.v1';
const REQUEST_TIMEOUT_MS = 30_000;

/** Состояние ИИ, которое показывает терминал. */
export type AiMode = 'online' | 'local' | 'fallback';

export interface AiInjuryDelta {
  label: string;
  severity?: number;
  bleedPerHour?: number;
  permanent?: boolean;
}

export interface AiDeltas {
  money?: number;
  health?: number;
  fatigue?: number;
  policeHeat?: number;
  newInjury?: AiInjuryDelta | null;
  newClue?: string | null;
}

export interface AiTurn {
  narrative: string;
  nextSituation: string;
  deltas: AiDeltas;
}

export interface AiTurnResult {
  state: GameState;
  source: 'ai' | 'fallback';
  note?: string;
}

export function providerInfo(provider: AiProvider): AiProviderInfo {
  return AI_PROVIDERS.find((item) => item.id === provider) ?? AI_PROVIDERS[0]!;
}

export function defaultSettings(provider: AiProvider = 'local'): AiSettings {
  const info = providerInfo(provider);
  return { provider, apiKey: '', baseUrl: info.baseUrl, model: info.model };
}

export function loadAiSettings(): AiSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return defaultSettings('local');
    }
    const parsed = JSON.parse(raw) as Partial<AiSettings>;
    const provider = isProvider(parsed.provider) ? parsed.provider : 'local';
    const fallback = defaultSettings(provider);
    return {
      provider,
      apiKey: typeof parsed.apiKey === 'string' ? parsed.apiKey : '',
      baseUrl: typeof parsed.baseUrl === 'string' && parsed.baseUrl ? parsed.baseUrl : fallback.baseUrl,
      model: typeof parsed.model === 'string' && parsed.model ? parsed.model : fallback.model,
    };
  } catch {
    return defaultSettings('local');
  }
}

export function saveAiSettings(settings: AiSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    /* приватный режим — настройки просто не сохранятся */
  }
}

export function aiMode(settings: AiSettings): AiMode {
  if (settings.provider === 'local') {
    return 'local';
  }
  return settings.apiKey.trim() ? 'online' : 'fallback';
}

export function aiStatusLabel(settings: AiSettings, busy = false): string {
  if (busy) {
    return 'AI GM: ДУМАЕТ…';
  }
  const mode = aiMode(settings);
  if (mode === 'local') {
    return 'AI GM: LOCAL';
  }
  if (mode === 'online') {
    return 'AI GM: ONLINE';
  }
  return 'AI GM: OFFLINE FALLBACK';
}

/* ------------------------------------------------------------------ */
/* Промпт                                                              */
/* ------------------------------------------------------------------ */

export function buildSystemPrompt(): string {
  return [
    'Ты — нуарный игровой режиссёр текстовой RPG "PROJECT: BLACK ICE".',
    'Сеттинг: современный холодный город, чёрный лёд, бедность, полиция, долги. Никакой сюжетной брони: последствия реальны.',
    'Игрок вводит свободное действие. Ты оцениваешь его реалистично и жёстко, но без бессмысленной жестокости.',
    'Правила:',
    '1. Не убивай игрока мгновенно; здоровье не опускай ниже 1, если действие не является очевидным самоубийством.',
    '2. Учитывай погоду, лёд, травмы, голод, тепло, долги и внимание полиции из входного JSON.',
    '3. Изменения скромные: деньги в пределах ±300, здоровье ±25, усталость ±25, внимание полиции ±20.',
    '4. Пиши по-русски, мрачно, коротко, без пафоса и без морализаторства.',
    '5. Ответ — ТОЛЬКО валидный JSON без markdown и комментариев, строго такой формы:',
    '{"narrative":"2-4 предложения о последствиях","deltas":{"money":0,"health":0,"fatigue":0,"policeHeat":0,"newInjury":null,"newClue":null},"nextSituation":"1-2 предложения о новой обстановке"}',
    'newInjury: null или {"label":"название травмы","severity":1|2|3,"bleedPerHour":0-3,"permanent":false}.',
    'newClue: null или короткая улика, которую полиция может связать с игроком.',
  ].join('\n');
}

export function buildUserMessage(state: GameState, situation: string, action: string): string {
  const snapshot = {
    hour: state.hour,
    status: state.status,
    player: {
      alias: state.player.alias,
      district: state.player.district,
      health: state.player.health,
      stamina: state.player.stamina,
      hunger: state.player.hunger,
      warmth: state.player.warmth,
      pain: state.player.pain,
      injuries: state.player.injuries.map((injury) => injury.label),
      conditions: state.player.conditions,
    },
    economy: {
      cash: state.economy.cash,
      bank: state.economy.bank,
      debt: state.economy.debt,
    },
    police: {
      heat: state.police.heat,
      suspicion: state.police.suspicion,
      wantedLevel: state.police.wantedLevel,
      warrant: state.police.warrant,
      records: state.police.records.slice(0, 3).map((record) => record.label),
    },
    weather: {
      kind: state.weather.kind,
      temperatureC: state.weather.temperatureC,
      windKph: state.weather.windKph,
      surface: state.weather.surface,
      iceRisk: state.weather.iceRisk,
      grip: state.weather.grip,
    },
  };

  return [
    `Состояние мира: ${JSON.stringify(snapshot)}`,
    `Текущая ситуация: ${situation}`,
    `Свободное действие игрока: ${action}`,
    'Верни только JSON по схеме.',
  ].join('\n');
}

/* ------------------------------------------------------------------ */
/* Парсер                                                              */
/* ------------------------------------------------------------------ */

export function parseAiTurn(raw: string): AiTurn {
  const cleaned = raw
    .replace(/```json/gi, '')
    .replace(/```/g, '')
    .trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start === -1 || end <= start) {
    throw new Error('AI GM: в ответе нет JSON-объекта.');
  }

  const parsed = JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
  const narrative = typeof parsed.narrative === 'string' ? parsed.narrative.trim() : '';
  if (!narrative) {
    throw new Error('AI GM: пустое поле narrative.');
  }

  const nextSituation =
    typeof parsed.nextSituation === 'string' && parsed.nextSituation.trim()
      ? parsed.nextSituation.trim()
      : 'Город молчит. Следующий шаг — за тобой.';

  const rawDeltas =
    parsed.deltas && typeof parsed.deltas === 'object' ? (parsed.deltas as Record<string, unknown>) : {};

  const deltas: AiDeltas = {
    money: clampNumber(rawDeltas.money, -300, 300),
    health: clampNumber(rawDeltas.health, -25, 25),
    fatigue: clampNumber(rawDeltas.fatigue, -25, 25),
    policeHeat: clampNumber(rawDeltas.policeHeat, -20, 20),
    newInjury: parseInjury(rawDeltas.newInjury),
    newClue:
      typeof rawDeltas.newClue === 'string' && rawDeltas.newClue.trim()
        ? rawDeltas.newClue.trim().slice(0, 120)
        : null,
  };

  return { narrative, nextSituation, deltas };
}

function clampNumber(value: unknown, min: number, max: number): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return undefined;
  }
  return Math.max(min, Math.min(max, Math.round(value * 10) / 10));
}

function parseInjury(value: unknown): AiInjuryDelta | null {
  if (!value || typeof value !== 'object') {
    return null;
  }
  const raw = value as Record<string, unknown>;
  if (typeof raw.label !== 'string' || !raw.label.trim()) {
    return null;
  }
  const severity = typeof raw.severity === 'number' ? Math.max(1, Math.min(3, Math.round(raw.severity))) : 1;
  return {
    label: raw.label.trim().slice(0, 60),
    severity,
    bleedPerHour: typeof raw.bleedPerHour === 'number' ? Math.max(0, Math.min(3, raw.bleedPerHour)) : 0,
    permanent: raw.permanent === true,
  };
}

/* ------------------------------------------------------------------ */
/* Провайдеры                                                          */
/* ------------------------------------------------------------------ */

interface ChatMessage {
  role: 'system' | 'user';
  content: string;
}

export async function testAiConnection(settings: AiSettings): Promise<string> {
  const reply = await requestCompletion(settings, [
    { role: 'system', content: 'Отвечай одним словом.' },
    { role: 'user', content: 'Ответь: OK' },
  ]);
  const text = reply.trim().slice(0, 40) || 'пустой ответ';
  return `Связь есть · ${providerInfo(settings.provider).label} · ${text}`;
}

async function requestCompletion(settings: AiSettings, messages: ChatMessage[]): Promise<string> {
  if (settings.provider === 'local' && !settings.baseUrl.trim()) {
    throw new Error('Не задан адрес локального сервера.');
  }
  if (settings.provider !== 'local' && !settings.apiKey.trim()) {
    throw new Error('Не задан API-ключ.');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return settings.provider === 'gemini'
      ? await requestGemini(settings, messages, controller.signal)
      : await requestOpenAiCompatible(settings, messages, controller.signal);
  } finally {
    clearTimeout(timer);
  }
}

async function requestOpenAiCompatible(
  settings: AiSettings,
  messages: ChatMessage[],
  signal: AbortSignal,
): Promise<string> {
  const base = settings.baseUrl.trim().replace(/\/+$/, '');
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (settings.apiKey.trim()) {
    headers.Authorization = `Bearer ${settings.apiKey.trim()}`;
  }
  if (settings.provider === 'openrouter') {
    headers['HTTP-Referer'] = location.origin;
    headers['X-Title'] = 'PROJECT: BLACK ICE';
  }

  const response = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers,
    signal,
    body: JSON.stringify({
      model: settings.model.trim(),
      messages,
      temperature: 0.8,
      max_tokens: 700,
    }),
  });

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ${response.statusText}`);
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) {
    throw new Error('Пустой ответ модели.');
  }
  return content;
}

async function requestGemini(
  settings: AiSettings,
  messages: ChatMessage[],
  signal: AbortSignal,
): Promise<string> {
  const base = settings.baseUrl.trim().replace(/\/+$/, '');
  const model = settings.model.trim();
  const system = messages
    .filter((message) => message.role === 'system')
    .map((message) => message.content)
    .join('\n');
  const user = messages
    .filter((message) => message.role === 'user')
    .map((message) => message.content)
    .join('\n');

  const response = await fetch(
    `${base}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(settings.apiKey.trim())}`,
    {
      method: 'POST',
      signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        systemInstruction: system ? { parts: [{ text: system }] } : undefined,
        contents: [{ role: 'user', parts: [{ text: user }] }],
        generationConfig: { temperature: 0.8, maxOutputTokens: 700 },
      }),
    },
  );

  if (!response.ok) {
    throw new Error(`HTTP ${response.status} ${response.statusText}`);
  }

  const data = (await response.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const content = data.candidates?.[0]?.content?.parts?.[0]?.text;
  if (typeof content !== 'string' || !content.trim()) {
    throw new Error('Пустой ответ модели.');
  }
  return content;
}

/* ------------------------------------------------------------------ */
/* Применение результата                                               */
/* ------------------------------------------------------------------ */

export function applyAiTurn(state: GameState, turn: AiTurn): GameState {
  const next = cloneState(state);
  const actionLabel = 'ИИ-режиссёр';

  applyMoney(next, turn.deltas.money ?? 0, actionLabel);
  applyHealth(next, turn.deltas.health ?? 0);

  if (turn.deltas.fatigue) {
    next.player = {
      ...next.player,
      stamina: clamp(next.player.stamina - turn.deltas.fatigue, 0, 100),
    };
  }

  if (turn.deltas.newInjury) {
    next.player = applyInjury(next.player, turn.deltas.newInjury);
  }

  applyHeat(next, turn.deltas.policeHeat ?? 0);

  if (turn.deltas.newClue) {
    next.police = addClue(next.police, turn.deltas.newClue, next.hour);
  }

  pushLog(next, 'neutral', turn.narrative);
  pushLog(next, 'system', turn.nextSituation);

  advanceOneHour(next);
  return next;
}

export async function runFreeAction(
  state: GameState,
  input: string,
  settings: AiSettings,
): Promise<AiTurnResult> {
  const action = input.trim().slice(0, 400);
  if (!action) {
    return { state, source: 'fallback', note: 'Пустой ввод.' };
  }

  const situation = state.log.length
    ? state.log[state.log.length - 1]!.text
    : 'Холодный переулок. Тишина давит на уши.';

  try {
    const raw = await requestCompletion(settings, [
      { role: 'system', content: buildSystemPrompt() },
      { role: 'user', content: buildUserMessage(state, situation, action) },
    ]);
    const turn = parseAiTurn(raw);
    return { state: applyAiTurn(state, turn), source: 'ai' };
  } catch (error) {
    const note = error instanceof Error ? error.message : 'Неизвестная ошибка сети.';
    return { state: runFallback(state, action), source: 'fallback', note };
  }
}

/* ------------------------------------------------------------------ */
/* Fallback на noirEvents.ts                                           */
/* ------------------------------------------------------------------ */

export function runFallback(state: GameState, input: string): GameState {
  const event = pickEvent(state);
  const next = cloneState(state);
  const action = input.trim().slice(0, 120) || 'промолчать';

  if (event) {
    const choice = event.choices[Math.floor(Math.random() * event.choices.length)];
    if (choice) {
      applyConsequences(next, choice.consequences);
      pushLog(next, 'warning', `СВОБОДНЫЙ ХОД · «${action}»`);
      pushLog(next, 'neutral', choice.outcomeText);
      pushLog(next, 'system', `Обстановка: ${event.title}. ${event.description}`);
      advanceOneHour(next);
      return next;
    }
  }

  pushLog(next, 'warning', `СВОБОДНЫЙ ХОД · «${action}»`);
  pushLog(
    next,
    'neutral',
    'Город не отвечает прямо. Ты делаешь шаг, и шаг стоит сил: холод забирает больше, чем отдаёт.',
  );
  pushLog(next, 'system', 'Обстановка: та же улица, только темнее. Решай быстрее.');
  next.player = {
    ...next.player,
    stamina: clamp(next.player.stamina - 4, 0, 100),
  };
  advanceOneHour(next);
  return next;
}

function pickEvent(state: GameState): NoirEvent | null {
  const matching = NOIR_EVENTS.filter((event) => matchesConditions(state, event.conditions));
  if (!matching.length) {
    return null;
  }
  const total = matching.reduce((sum, event) => sum + (event.weight ?? 1), 0);
  let roll = Math.random() * total;
  for (const event of matching) {
    roll -= event.weight ?? 1;
    if (roll <= 0) {
      return event;
    }
  }
  return matching[0] ?? null;
}

function matchesConditions(state: GameState, conditions: EventConditions): boolean {
  const { player, economy, police, weather } = state;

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
  if (conditions.minCollectorStrikes !== undefined && economy.collectorStrikes < conditions.minCollectorStrikes) {
    return false;
  }
  if (conditions.hasWarrant !== undefined && police.warrant !== conditions.hasWarrant) return false;
  return true;
}

function applyConsequences(state: GameState, consequences: EventConsequences): void {
  applyMoney(state, consequences.cash, 'Улица');
  applyHealth(state, consequences.health);

  state.player = {
    ...state.player,
    stamina: clamp(state.player.stamina + consequences.stamina, 0, 100),
    hunger: clamp(state.player.hunger + (consequences.hunger ?? 0), 0, 100),
    warmth: clamp(state.player.warmth + (consequences.warmth ?? 0), 0, 100),
    pain: clamp(state.player.pain + (consequences.pain ?? 0), 0, 100),
  };

  if (consequences.bank) {
    state.economy = { ...state.economy, bank: Math.max(0, state.economy.bank + consequences.bank) };
  }
  if (consequences.debt) {
    state.economy = {
      ...state.economy,
      debt: Math.max(0, Math.round((state.economy.debt + consequences.debt) * 100) / 100),
    };
  }
  if (consequences.collectorStrikes) {
    state.economy = {
      ...state.economy,
      collectorStrikes: Math.max(0, state.economy.collectorStrikes + consequences.collectorStrikes),
    };
  }

  state.police = {
    ...state.police,
    suspicion: clamp(state.police.suspicion + consequences.suspicion, 0, 100),
  };
  applyHeat(state, consequences.heat);

  if (consequences.wantedLevel) {
    const level = clamp(state.police.wantedLevel + consequences.wantedLevel, 0, 4) as 0 | 1 | 2 | 3 | 4;
    state.police = { ...state.police, wantedLevel: level };
  }

  if (consequences.injury) {
    state.player = applyInjury(state.player, consequences.injury);
  }

  if (consequences.record) {
    const record = consequences.record;
    state.police = recordCrime(
      state.police,
      {
        id: `ai-${state.hour}-${Math.random().toString(36).slice(2, 8)}`,
        label: record.label,
        severity: record.severity,
        witnesses: record.witnesses,
        evidence: record.evidence,
      },
      state.hour,
    );
  }

  if (consequences.warrant) {
    state.police = { ...state.police, warrant: true };
  }

  if (consequences.hours && consequences.hours > 0) {
    for (let i = 0; i < consequences.hours; i += 1) {
      advanceOneHour(state);
    }
  }
}

/* ------------------------------------------------------------------ */
/* Внутренние помощники                                                */
/* ------------------------------------------------------------------ */

function cloneState(state: GameState): GameState {
  return {
    ...state,
    player: { ...state.player, injuries: [...state.player.injuries], conditions: [...state.player.conditions] },
    economy: { ...state.economy, ledger: [...state.economy.ledger] },
    police: { ...state.police, records: [...state.police.records] },
    weather: { ...state.weather, forecast: [...state.weather.forecast] },
    log: [...state.log],
  };
}

function applyMoney(state: GameState, amount: number, label: string): void {
  if (!amount) {
    return;
  }
  if (amount > 0) {
    state.economy = earn(state.economy, amount, label, state.hour);
    return;
  }
  const cost = Math.abs(amount);
  const result = spend(state.economy, cost, label, state.hour);
  if (result.ok) {
    state.economy = result.state;
  } else {
    const paid = state.economy.cash;
    const rest = Math.round((cost - paid) * 100) / 100;
    if (paid > 0) {
      state.economy = { ...state.economy, cash: 0 };
    }
    state.economy = addDebt(state.economy, rest, `${label} · не хватило`, state.hour);
  }
}

function applyHealth(state: GameState, delta: number): void {
  if (!delta) {
    return;
  }
  if (delta < 0) {
    const result = damagePlayer(state.player, -delta, 'Последствия свободного хода');
    state.player = result.state;
    return;
  }
  state.player = {
    ...state.player,
    health: clamp(state.player.health + delta, 1, 100),
    pain: clamp(state.player.pain - delta * 0.4, 0, 100),
  };
}

function applyHeat(state: GameState, delta: number): void {
  if (!delta) {
    return;
  }
  state.police = { ...state.police, heat: clamp(state.police.heat + delta, 0, 100) };
}

function applyInjury(player: GameState['player'], injury: AiInjuryDelta | EventConsequences['injury']): GameState['player'] {
  if (!injury) {
    return player;
  }
  const severity = (injury.severity ?? 1) as 1 | 2 | 3;
  const built: Injury = makeInjury(
    `ai-${player.hoursSurvived}-${Math.random().toString(36).slice(2, 7)}`,
    injury.label,
    severity,
    injury.bleedPerHour ?? 0,
    36,
    injury.permanent ?? false,
  );
  const result = damagePlayer(player, 0, injury.label, { injury: built });
  return result.state;
}

function addClue(police: PoliceState, clue: string, hour: number): PoliceState {
  return recordCrime(
    police,
    {
      id: `clue-${hour}-${Math.random().toString(36).slice(2, 7)}`,
      label: `УЛИКА: ${clue}`,
      severity: 14,
      witnesses: false,
      evidence: true,
    },
    hour,
  );
}

function advanceOneHour(state: GameState): void {
  state.hour += 1;
  state.player = { ...state.player, hoursSurvived: state.player.hoursSurvived + 1 };
  const tick = tickPlayer(state.player, 1, {
    temperatureC: state.weather.temperatureC,
    resting: false,
  });
  state.player = tick.state;

  if (state.player.health <= 0 || !state.player.alive) {
    state.status = 'dead';
    state.player = { ...state.player, health: 0, alive: false };
    state.ending = {
      title: 'ДЕЛО ЗАКРЫТО · СМЕРТЬ',
      text: `${state.player.deathCause ?? 'Тело не выдержало холода и крови'}. Город не остановился.`,
    };
  }
}

function pushLog(state: GameState, tone: LogTone, text: string): void {
  state.log = [
    ...state.log,
    {
      id: `ai-${state.hour}-${Math.random().toString(36).slice(2, 9)}`,
      hour: state.hour,
      tone,
      text,
    },
  ].slice(-120);
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function isProvider(value: unknown): value is AiProvider {
  return value === 'local' || value === 'groq' || value === 'openrouter' || value === 'gemini';
}
