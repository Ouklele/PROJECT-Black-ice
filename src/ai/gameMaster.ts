/**
 * PROJECT: BLACK ICE — AI Game Master.
 *
 * Гибридный режиссёр: свободный ввод игрока уходит в локальную или облачную
 * модель, а при любой ошибке (нет сети, нет ключа, таймаут, битый JSON)
 * управление бесшовно переходит к заготовленной логике `noirEvents.ts`.
 *
 * Никаких зависимостей: только fetch, localStorage и модули игры.
 */

import type { GameState, Injury, LogTone, NpcProfile, PlayerState, PoliceState } from '../core/types';
import { formatDelta, formatMoney } from '../core/money';
import type { EventConsequences } from '../data/noirEvents';
import { pickChoice, pickFallbackEvent } from '../data/eventPicker';
import { NPC_TRAITS, findNpcTrait, rollNpcProfile } from '../data/npcTraits';
import type { Account } from '../modules/economy';
import { addDebt, earn, spend } from '../modules/economy';
import { adjustNpcAttitude, damagePlayer, findNpc, makeInjury, tickPlayer, upsertNpc } from '../modules/playerState';
import { recordCrime } from '../modules/policeMemory';
import { weatherLabel } from '../modules/weatherSystem';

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
  /** Устаревшее поле: старые ответы модели трактуются как наличные. */
  money?: number;
  /** Наличные в кармане. */
  cash?: number;
  /** Банковская карта. */
  card?: number;
  health?: number;
  fatigue?: number;
  policeHeat?: number;
  newInjury?: AiInjuryDelta | null;
  newClue?: string | null;
  /** Прирост языковых навыков от практики: { "en": 2 }. */
  languageDelta?: Record<string, number>;
}

export interface AiNpcUpdate {
  id?: string;
  name: string;
  alias?: string;
  role: string;
  traits: string[];
  attitude: number;
  notes?: string;
}

export interface AiTurn {
  narrative: string;
  nextSituation: string;
  deltas: AiDeltas;
  /** Новый или обновлённый персонаж сцены; null — если сцена без NPC. */
  npcUpdate: AiNpcUpdate | null;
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
    'Ты — режиссёр криминальной драмы "PROJECT: BLACK ICE": текстовой RPG в духе Mafia II.',
    'Мир: промозглый город, чёрный лёд под фонарями, мокрый бетон, дешёвый табак, долги, чужие пальто и очень внимательные люди в форме.',
    '',
    'СТИЛЬ. Каждый ответ — полноценная художественная сцена, а не отчёт.',
    '— narrative: 2–4 абзаца, всего 6–12 предложений. Абзацы разделяй символом \\n\\n.',
    '— Пиши плоть мира: свет на льду, пар изо рта, запах мокрой шерсти и жареного лука, звук шагов, скрип тормозов, язык тела, взгляды, паузы.',
    '— Живые диалоги: реплики NPC в «…», с их интонацией, словарком и привычками из traits/voice.',
    '— ЗАПРЕЩЕНО писать сухие сводки: «Работа выполнена: +128 ₽», «Вы получили 200 кредитов», «Действие успешно». Никаких таблиц, списков и канцелярита.',
    '— Не морализируй, не объясняй мораль сцены. Показывай последствия через детали.',
    '',
    'ЖЁСТКОСТЬ МИРА.',
    '1. Никакой сюжетной брони. Последствия реальны: холод, кровь, долги, чужие обиды.',
    '2. Здоровье не опускай ниже 1, если действие не является очевидным самоубийством. Смерть возможна только при прямом риске.',
    '3. Учитывай погоду, лёд и сцепление, травмы, голод, тепло, усталость, долги и внимание полиции из входного JSON. Лёд — внезапная угроза: игрок не видит цифр, но поскальзывается в самый неудобный момент.',
    '4. Изменения скромные и заслуженные: наличные ±5000, карта ±5000, здоровье ±25, усталость ±25, внимание полиции ±20.',
    '',
    'ДЕНЬГИ: НАЛИЧНЫЕ И КАРТА.',
    '5. cash — наличные в кармане. Их теряют при потере сознания, побеге, карманниках и уличном грабеже. Только наличными дают взятку патрулю, платят на чёрном рынке и уходят от камер.',
    '6. card — банковская карта. Уличный грабёж её не трогает, но при высоком розыске и ордере счёт могут заблокировать, а каждая операция оставляет след. Для теневых сделок карта бесполезна.',
    '7. Снятие и внесение наличных — только через банкомат, и только если за игроком нет хвоста. Если игрок пытается заплатить картой там, где нужны наличные, сцена должна это показать: отказ, подозрение, неудобная пауза.',
    '8. Все суммы — в валюте региона (currencyCode из JSON: ₽, £, €, $). В тексте пиши сумму с символом, например «1 800 ₽».',
    '',
    'ЯЗЫКОВОЙ БАРЬЕР.',
    '9. Если currentCountry не "RU" и навык местного языка у игрока ниже 60, реплики местных жителей пиши на языке страны: en для GB/US, de для DE, ja для JP и так далее.',
    '10. Сразу после такой реплики в круглых скобках дай русский перевод. Чем ниже навык, тем более ломаным, неполным и рваным должен быть перевод: пропуски обозначай [...], путай слова, теряй окончания.',
    '11. При навыке ниже 20 перевода почти нет — только обрывки и догадка по интонации. При навыке 60 и выше все говорят по-русски, максимум лёгкий акцент в описании.',
    '',
    'ПАМЯТЬ И ЛЮДИ.',
    '12. activeNpcs — уже встреченные люди. Если персонаж появляется снова, используй его id (или точное имя и кличку) и обнови через npcUpdate; не создавай дубль.',
    '13. Сохраняй черты и отношение персонажа, пока поступок игрока не даст веской причины их изменить. Не превращай всех в друзей или врагов за один ход.',
    '14. npcUpdate: null, если в сцене нет конкретного человека. Иначе {"id":"id существующего NPC или пропусти","name":"имя","alias":"кличка или пропусти","role":"роль в городе","traits":["2-4 черты"],"attitude":-100,"notes":"короткая заметка"}.',
    '15. traits — 2–4 коротких чёрточки характера, речи или привычки. attitude — целое от −100 (ненависть) до +100 (верность); шаг ±2…±15 за существенный поступок.',
    '16. bioNotes игрока — крючки для сцен: подхватывай один-два уместных, не пересказывай биографию целиком.',
    '',
    'ФОРМАТ. Ответ — ТОЛЬКО валидный JSON без markdown и комментариев:',
    '{"narrative":"2-4 абзаца через \\n\\n","deltas":{"cash":0,"card":0,"health":0,"fatigue":0,"policeHeat":0,"newInjury":null,"newClue":null,"languageDelta":{}},"npcUpdate":null,"nextSituation":"1-2 предложения о новой обстановке"}',
    'newInjury: null или {"label":"название травмы","severity":1|2|3,"bleedPerHour":0-3,"permanent":false}.',
    'newClue: null или короткая улика, которую полиция может связать с игроком.',
    'nextSituation — крючок следующей сцены: где игрок, что изменилось, кто смотрит. Без вопросов к игроку.',
  ].join('\n');
}

/** Подбирает голос и напряжение черты из общего справочника NPC. */
function traitVoice(traits: string[]): string {
  const found: string[] = [];
  for (const trait of traits) {
    const match = findNpcTrait(trait);
    if (match) {
      found.push(`${match.name}: ${match.voice}`);
    }
    if (found.length >= 3) {
      break;
    }
  }
  return found.join(' | ');
}

export function buildUserMessage(state: GameState, situation: string, action: string): string {
  const { player } = state;
  const currency = state.economy.currencyCode;
  const localLanguage =
    player.currentCountry === 'RU' ? 'ru' : (({ GB: 'en', US: 'en', DE: 'de', JP: 'ja' } as Record<string, string>)[player.currentCountry] ?? 'en');
  const snapshot = {
    hour: state.hour,
    status: state.status,
    location: {
      country: player.currentCountry,
      city: player.currentCity,
      district: player.district,
      localLanguage,
      localSkill: player.languages[localLanguage] ?? 0,
    },
    identity: {
      name: player.name,
      alias: player.alias,
      age: player.age,
      origin: player.origin,
      district: player.district,
      archetype: player.archetype,
      bioNotes: (player.bioNotes ?? []).slice(-6),
      languages: player.languages,
    },
    condition: {
      health: player.health,
      stamina: player.stamina,
      hunger: player.hunger,
      warmth: player.warmth,
      pain: player.pain,
      injuries: player.injuries.map((injury) => `${injury.label} (${injury.severity})`),
      conditions: player.conditions,
      reputation: player.reputation,
    },
    npcs: (player.activeNpcs ?? []).map((npc) => ({
      id: npc.id,
      name: npc.name,
      alias: npc.alias ?? null,
      role: npc.role,
      traits: npc.traits,
      voice: traitVoice(npc.traits) || null,
      attitude: npc.attitude,
      notes: npc.notes ?? null,
      metAtHour: npc.metAtHour,
    })),
    economy: {
      currency,
      cash: formatMoney(state.economy.cash, currency),
      card: formatMoney(state.economy.card, currency),
      debt: formatMoney(state.economy.debt, currency),
      rentPerDay: formatMoney(state.economy.rentPerDay, currency),
    },
    inventory: (player.inventory ?? []).map((item) => item.label),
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
    `Текущая ситуация: ${situation.slice(0, 400)}`,
    `Свободное действие игрока: ${action}`,
    'Верни только JSON по схеме. Пиши сцену, а не отчёт. Знакомого персонажа обновляй через npcUpdate по id/имени, иначе npcUpdate: null.',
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
    money: clampNumber(rawDeltas.money, -5000, 5000),
    cash: clampNumber(rawDeltas.cash, -5000, 5000),
    card: clampNumber(rawDeltas.card, -5000, 5000),
    health: clampNumber(rawDeltas.health, -25, 25),
    fatigue: clampNumber(rawDeltas.fatigue, -25, 25),
    policeHeat: clampNumber(rawDeltas.policeHeat, -20, 20),
    newInjury: parseInjury(rawDeltas.newInjury),
    newClue:
      typeof rawDeltas.newClue === 'string' && rawDeltas.newClue.trim()
        ? rawDeltas.newClue.trim().slice(0, 120)
        : null,
    languageDelta: parseLanguageDelta(rawDeltas.languageDelta),
  };

  return { narrative, nextSituation, deltas, npcUpdate: parseNpcUpdate(parsed.npcUpdate) };
}

/** Прирост языковых навыков: только известные коды, только вверх, 0..5 за ход. */
export function parseLanguageDelta(value: unknown): Record<string, number> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return {};
  }
  const result: Record<string, number> = {};
  for (const [rawCode, rawGain] of Object.entries(value as Record<string, unknown>)) {
    const code = rawCode.trim().toLowerCase();
    if (!/^[a-z]{2}$/.test(code) || typeof rawGain !== 'number' || !Number.isFinite(rawGain)) {
      continue;
    }
    const gain = Math.max(0, Math.min(5, Math.round(rawGain)));
    if (gain > 0) {
      result[code] = gain;
    }
  }
  return result;
}

/**
 * Разбирает `npcUpdate` из ответа модели. Любой мусор превращается в `null`,
 * а числа и списки мягко подрезаются к допустимым границам.
 */
export function parseNpcUpdate(value: unknown): AiNpcUpdate | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  const raw = value as Record<string, unknown>;
  const name = typeof raw.name === 'string' ? raw.name.trim().slice(0, 40) : '';
  if (!name) {
    return null;
  }

  const traits = Array.isArray(raw.traits)
    ? raw.traits
        .filter((trait): trait is string => typeof trait === 'string')
        .map((trait) => trait.trim().slice(0, 32))
        .filter((trait, index, list) => Boolean(trait) && list.indexOf(trait) === index)
        .slice(0, 4)
    : [];

  const attitude =
    typeof raw.attitude === 'number' && Number.isFinite(raw.attitude)
      ? Math.max(-100, Math.min(100, Math.round(raw.attitude)))
      : 0;

  const id = typeof raw.id === 'string' ? raw.id.trim().slice(0, 48) : '';
  const alias = typeof raw.alias === 'string' ? raw.alias.trim().slice(0, 32) : '';
  const role = typeof raw.role === 'string' ? raw.role.trim().slice(0, 48) : '';
  const notes = typeof raw.notes === 'string' ? raw.notes.trim().slice(0, 200) : '';

  return {
    ...(id ? { id } : {}),
    name,
    ...(alias ? { alias } : {}),
    role: role || 'неизвестная фигура',
    traits,
    attitude,
    ...(notes ? { notes } : {}),
  };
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
      temperature: 0.85,
      max_tokens: 1000,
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
        generationConfig: { temperature: 0.85, maxOutputTokens: 1000 },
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
  const currency = next.economy.currencyCode;
  const summary: string[] = [];

  const cashDelta = (turn.deltas.cash ?? 0) + (turn.deltas.cash === undefined ? turn.deltas.money ?? 0 : 0);
  if (cashDelta) {
    applyCash(next, cashDelta, 'cash', actionLabel);
    summary.push(`${formatDelta(cashDelta, currency)} нал`);
  }

  const cardDelta = turn.deltas.card ?? 0;
  if (cardDelta) {
    applyCash(next, cardDelta, 'card', actionLabel);
    summary.push(`${formatDelta(cardDelta, currency)} карта`);
  }

  const health = turn.deltas.health ?? 0;
  if (health) {
    applyHealth(next, health);
    summary.push(health < 0 ? `здоровье −${Math.abs(Math.round(health))}` : `здоровье +${Math.round(health)}`);
  }

  if (turn.deltas.fatigue) {
    next.player = {
      ...next.player,
      stamina: clamp(next.player.stamina - turn.deltas.fatigue, 0, 100),
    };
    summary.push(
      turn.deltas.fatigue > 0
        ? `усталость +${Math.round(turn.deltas.fatigue)}`
        : `силы +${Math.abs(Math.round(turn.deltas.fatigue))}`,
    );
  }

  if (turn.deltas.newInjury) {
    next.player = applyInjury(next.player, turn.deltas.newInjury);
    summary.push(`травма: ${turn.deltas.newInjury.label}`);
  }

  const heat = turn.deltas.policeHeat ?? 0;
  if (heat) {
    applyHeat(next, heat);
    summary.push(heat > 0 ? '+внимание полиции' : '−внимание полиции');
  }

  if (turn.deltas.newClue) {
    next.police = addClue(next.police, turn.deltas.newClue, next.hour);
    summary.push('улика');
  }

  if (turn.deltas.languageDelta) {
    for (const [code, gain] of Object.entries(turn.deltas.languageDelta)) {
      const before = next.player.languages[code] ?? 0;
      const after = clamp(before + gain, 0, 100);
      if (after > before) {
        next.player = {
          ...next.player,
          languages: { ...next.player.languages, [code]: after },
        };
        summary.push(`язык ${code.toUpperCase()} +${Math.round(after - before)}`);
      }
    }
  }

  pushLog(next, 'neutral', turn.narrative);
  if (turn.npcUpdate) {
    applyNpcUpdate(next, turn.npcUpdate);
  }
  pushLog(next, 'system', turn.nextSituation);
  if (summary.length) {
    pushLog(next, 'system', `ИТОГ · ${summary.join(' · ')}`);
  }

  advanceOneHour(next);
  return next;
}

/**
 * Гарантирует каждому встреченному NPC 2–3 черты: сначала сохраняет уже
 * известные и присланные моделью, затем добирает детерминированный ролл из
 * `npcTraits.ts`. Профиль не меняется от хода к ходу при том же seed.
 */
function resolveNpcTraits(state: GameState, update: AiNpcUpdate): string[] {
  const key = update.id || update.name;
  const existing = findNpc(state.player, key) ?? findNpc(state.player, update.name);
  const merged = [...(existing?.traits ?? []), ...update.traits]
    .map((trait) => trait.trim())
    .filter(Boolean)
    .filter((trait, index, list) => list.findIndex((item) => item.toLowerCase() === trait.toLowerCase()) === index)
    .slice(0, 3);

  if (merged.length >= 2) {
    return merged;
  }

  const rolled = rollNpcProfile(`${key}|${update.role}|${state.caseId}`, 2);
  for (const trait of rolled) {
    if (merged.length >= 3) {
      break;
    }
    if (!merged.some((item) => item.toLowerCase() === trait.name.toLowerCase())) {
      merged.push(trait.name);
    }
  }
  return merged;
}

function applyNpcUpdate(state: GameState, update: AiNpcUpdate): void {
  const traits = resolveNpcTraits(state, update);
  const profile: NpcProfile = {
    id: update.id ?? '',
    name: update.name,
    ...(update.alias ? { alias: update.alias } : {}),
    role: update.role,
    traits,
    attitude: update.attitude,
    ...(update.notes ? { notes: update.notes } : {}),
    metAtHour: state.hour,
  };
  state.player = upsertNpc(state.player, profile);
  pushLog(
    state,
    'neutral',
    `КОНТАКТ · ${profile.name} (${profile.role}) · отношение ${clamp(profile.attitude, -100, 100)}`,
  );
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

type OutcomeTone = 'good' | 'bad' | 'neutral';

interface FallbackWeights {
  cashMul: number;
  staminaBonus: number;
  heatBonus: number;
}

export function runFallback(state: GameState, input: string): GameState {
  const next = cloneState(state);
  const action = input.trim().slice(0, 160) || 'промолчать';
  const weights = fallbackWeights(next.player);
  const event = pickFallbackEvent(next);
  const choice = event ? pickChoice(event) : null;
  const currency = next.economy.currencyCode;
  const before = {
    cash: next.economy.cash,
    card: next.economy.card,
    health: next.player.health,
    heat: next.police.heat,
  };
  const paragraphs: string[] = [sceneOpening(next)];
  let tone: OutcomeTone = 'neutral';

  if (event && choice) {
    const consequences = weightedConsequences(choice.consequences, weights);
    applyConsequences(next, consequences);
    tone = outcomeTone(consequences);
    paragraphs.push(`${actionLead(action)} ${choice.outcomeText.trim()}`);
    paragraphs.push(
      `Город отвечает по-своему. ${event.description.trim()} ${
        event.title ? `Это называется коротко: «${event.title}».` : ''
      }`.trim(),
    );
  } else {
    next.player = {
      ...next.player,
      stamina: clamp(next.player.stamina - clamp(4 - weights.staminaBonus, 1, 8), 0, 100),
    };
    paragraphs.push(
      `${actionLead(action)} Никто не окликает, никто не спешит на помощь. Город просто становится на пару градусов злее и ждёт, пока ты сам себе объяснишь, зачем пришёл.`,
    );
  }

  const target = loudestNpc(next.player);
  if (target) {
    const voice = npcVoiceLine(target);
    if (voice) {
      paragraphs.push(voice);
    }
  }

  const beat = touchNpc(next.player, tone);
  next.player = beat.player;
  if (beat.line) {
    paragraphs.push(beat.line);
  }

  paragraphs.push(nextSituationLine(event ? event.title : null));

  pushLog(next, 'neutral', paragraphs.join('\n\n'));

  const summary = summarizeTurn(next, before, currency);
  if (summary) {
    pushLog(next, 'system', `ИТОГ · ${summary}`);
  }

  advanceOneHour(next);
  return next;
}

/** Первый абзац: свет, холод, район. */
function sceneOpening(state: GameState): string {
  const hour = state.hour % 24;
  const light =
    hour < 5
      ? 'Фонари горят вполсилы, будто им тоже не платят за ночь.'
      : hour < 11
        ? 'Утро приходит серым, без обещаний.'
        : hour < 17
          ? 'День висит низко и не греет.'
          : 'Вечер стекает по стенам вместе с водой.';
  const temp = state.weather.temperatureC;
  return [
    `${light} ${formatTemp(temp)}, ${weatherLabel(state.weather.kind).toLowerCase()}.`,
    `В ${state.player.district} пахнет мокрым бетоном и остывшим железом.`,
    `Лёд под ногами держится тонко, как чужая вежливость, и так же внезапно уходит из-под каблука.`,
    `${state.player.origin ? `${state.player.origin}. ` : ''}Ты помнишь, зачем вышел. Это пока единственное, что здесь бесплатно.`,
  ].join(' ');
}

function formatTemp(value: number): string {
  const rounded = Math.abs(value).toFixed(1).replace('.', ',');
  return `${value < 0 ? '−' : '+'}${rounded}°C`;
}

function actionLead(action: string): string {
  return `«${action}» — так это выглядело в твоей голове. На деле тело делает шаг раньше мысли.`;
}

function loudestNpc(player: PlayerState): NpcProfile | null {
  let target: NpcProfile | null = null;
  for (const npc of player.activeNpcs ?? []) {
    if (!target || Math.abs(npc.attitude) > Math.abs(target.attitude)) {
      target = npc;
    }
  }
  return target;
}

/** Реплика NPC из его черт: голос и напряжение берутся из справочника. */
function npcVoiceLine(npc: NpcProfile): string | null {
  for (const trait of npc.traits) {
    const needle = trait.trim().toLowerCase();
    const match = NPC_TRAITS.find(
      (entry) => entry.id.toLowerCase() === needle || entry.name.toLowerCase() === needle,
    );
    if (match) {
      return `${npc.name} смотрит мимо, будто разговор давно идёт без тебя: ${match.voice} Потом добавляет тише: «${match.tension}»`;
    }
  }
  if (!npc.traits.length) {
    return null;
  }
  return `${npc.name} (${npc.role}) коротко уточняет: «${npc.traits[0]}? Опять?» — и не ждёт ответа.`;
}

function nextSituationLine(title: string | null): string {
  const hook = title ? `После «${title}» ` : '';
  return `${hook}улица не опустела. Кто-то стоит у водосточной трубы и не курит, просто держит сигарету. Лёд блестит там, где ты ещё не шёл. Дальше — твой шаг.`;
}

function summarizeTurn(
  state: GameState,
  before: { cash: number; card: number; health: number; heat: number },
  currency: GameState['economy']['currencyCode'],
): string {
  const parts: string[] = [];
  if (state.economy.cash !== before.cash) {
    parts.push(`${formatDelta(state.economy.cash - before.cash, currency)} нал`);
  }
  if (state.economy.card !== before.card) {
    parts.push(`${formatDelta(state.economy.card - before.card, currency)} карта`);
  }
  if (state.player.health !== before.health) {
    parts.push(
      state.player.health < before.health
        ? `здоровье −${Math.round(before.health - state.player.health)}`
        : `здоровье +${Math.round(state.player.health - before.health)}`,
    );
  }
  if (state.police.heat !== before.heat) {
    parts.push(state.police.heat > before.heat ? '+внимание полиции' : '−внимание полиции');
  }
  return parts.join(' · ');
}

/**
 * Ключевые слова архетипа и района дают небольшие сдвиги: кто-то лучше
 * выжимает деньги, кто-то легче терпит холод, кто-то тише для полиции.
 * Неизвестный архетип или пустой район просто не дают модификаторов.
 */
function fallbackWeights(player: PlayerState): FallbackWeights {
  const archetype = (player.archetype ?? '').toLowerCase();
  const district = (player.district ?? '').toLowerCase();
  let cashMul = 1;
  let staminaBonus = 0;
  let heatBonus = 0;

  if (hasKeyword(archetype, ['громила', 'enforcer'])) {
    staminaBonus += 4;
    heatBonus += 1;
  } else if (hasKeyword(archetype, ['наблюдател', 'observer'])) {
    heatBonus -= 2;
  } else if (hasKeyword(archetype, ['связной', 'fixer'])) {
    cashMul += 0.15;
  } else if (hasKeyword(archetype, ['призрак', 'ghost'])) {
    heatBonus -= 3;
  } else if (hasKeyword(archetype, ['врач', 'medic'])) {
    staminaBonus += 2;
  } else if (hasKeyword(archetype, ['оператор', 'operator'])) {
    heatBonus -= 1;
    cashMul += 0.05;
  } else if (hasKeyword(archetype, ['водител', 'wheelman'])) {
    staminaBonus += 3;
  } else if (hasKeyword(archetype, ['должник', 'debtor'])) {
    cashMul += 0.1;
  }

  if (hasKeyword(district, ['порт'])) {
    cashMul += 0.1;
    heatBonus += 1;
  } else if (hasKeyword(district, ['северный'])) {
    staminaBonus -= 1;
    heatBonus -= 1;
  } else if (hasKeyword(district, ['карский'])) {
    cashMul += 0.05;
    heatBonus += 1;
  } else if (hasKeyword(district, ['вокзальный'])) {
    cashMul += 0.1;
    heatBonus += 1;
  } else if (hasKeyword(district, ['промзона'])) {
    staminaBonus += 2;
    cashMul += 0.05;
  } else if (hasKeyword(district, ['нижний'])) {
    heatBonus += 1;
    cashMul += 0.05;
  }

  return {
    cashMul: clamp(cashMul, 0.85, 1.25),
    staminaBonus: clamp(staminaBonus, -3, 5),
    heatBonus: clamp(heatBonus, -3, 3),
  };
}

function hasKeyword(value: string, keywords: readonly string[]): boolean {
  return keywords.some((keyword) => value.includes(keyword));
}

/**
 * Мягко пересчитывает последствия события: доход множится на «хватку» игрока,
 * выносливость получает поправку, рост внимания полиции — районную поправку.
 */
function weightedConsequences(consequences: EventConsequences, weights: FallbackWeights): EventConsequences {
  const cash = consequences.cash > 0 ? Math.round(consequences.cash * weights.cashMul) : consequences.cash;
  const stamina = Math.round(consequences.stamina + weights.staminaBonus);
  const heat = consequences.heat > 0 ? Math.max(0, Math.round(consequences.heat + weights.heatBonus)) : consequences.heat;
  return { ...consequences, cash, stamina, heat };
}

function outcomeTone(consequences: EventConsequences): OutcomeTone {
  let score = 0;
  if (consequences.health > 0) score += 1;
  if (consequences.health < 0) score -= 2;
  if (consequences.cash > 0) score += 1;
  if (consequences.cash < 0) score -= 1;
  if (consequences.heat > 0) score -= 1;
  if (consequences.heat < 0) score += 1;
  if (score > 0) {
    return 'good';
  }
  if (score < 0) {
    return 'bad';
  }
  return 'neutral';
}

/**
 * Если игрок уже кого-то знает, самый «громкий» контакт (по модулю отношения)
 * становится свидетелем хода: одна строка в лог и сдвиг отношения.
 */
function touchNpc(player: PlayerState, tone: OutcomeTone): { player: PlayerState; line: string | null } {
  let target: NpcProfile | null = null;
  for (const npc of player.activeNpcs ?? []) {
    if (!target || Math.abs(npc.attitude) > Math.abs(target.attitude)) {
      target = npc;
    }
  }
  if (!target) {
    return { player, line: null };
  }

  const delta = tone === 'bad' ? -3 : tone === 'good' ? 2 : 0;
  const targetId = target.id;
  const nextPlayer = delta ? adjustNpcAttitude(player, targetId, delta) : player;
  const updated = (nextPlayer.activeNpcs ?? []).find((npc) => npc.id === targetId) ?? target;
  const tail =
    delta < 0 ? 'Взгляд тяжелеет.' : delta > 0 ? 'Этот кивок запомнят.' : 'Ничего не сказано вслух.';

  return {
    player: nextPlayer,
    line: `${updated.name} (${updated.role}) видит это. ${tail} Отношение: ${updated.attitude}.`,
  };
}

function applyConsequences(state: GameState, consequences: EventConsequences): void {
  applyCash(state, consequences.cash, 'cash', 'Улица');
  applyHealth(state, consequences.health);

  state.player = {
    ...state.player,
    stamina: clamp(state.player.stamina + consequences.stamina, 0, 100),
    hunger: clamp(state.player.hunger + (consequences.hunger ?? 0), 0, 100),
    warmth: clamp(state.player.warmth + (consequences.warmth ?? 0), 0, 100),
    pain: clamp(state.player.pain + (consequences.pain ?? 0), 0, 100),
  };

  if (consequences.bank) {
    state.economy = {
      ...state.economy,
      card: Math.max(0, Math.round((state.economy.card + consequences.bank) * 100) / 100),
    };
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
    player: {
      ...state.player,
      injuries: [...state.player.injuries],
      conditions: [...state.player.conditions],
      bioNotes: [...(state.player.bioNotes ?? [])],
      activeNpcs: (state.player.activeNpcs ?? []).map((npc) => ({ ...npc, traits: [...npc.traits] })),
    },
    economy: { ...state.economy, ledger: [...state.economy.ledger] },
    police: { ...state.police, records: [...state.police.records] },
    weather: { ...state.weather, forecast: [...state.weather.forecast] },
    log: [...state.log],
  };
}

function applyCash(state: GameState, amount: number, account: Account, label: string): void {
  if (!amount) {
    return;
  }
  if (amount > 0) {
    state.economy = earn(state.economy, amount, label, state.hour, account);
    return;
  }
  const cost = Math.abs(amount);
  const result = spend(state.economy, cost, label, state.hour, account);
  if (result.ok) {
    state.economy = result.state;
    return;
  }
  const available = account === 'card' ? state.economy.card : state.economy.cash;
  const rest = Math.round((cost - available) * 100) / 100;
  if (available > 0) {
    const drained = spend(state.economy, available, label, state.hour, account);
    state.economy = drained.state;
  }
  state.economy = addDebt(
    state.economy,
    rest,
    account === 'card' ? `${label} · овердрафт` : `${label} · не хватило`,
    state.hour,
  );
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
