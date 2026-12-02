export type WeatherKind =
  | 'clear'
  | 'overcast'
  | 'fog'
  | 'drizzle'
  | 'rain'
  | 'freezing-rain'
  | 'sleet'
  | 'snow';

export type SurfaceState = 'dry' | 'damp' | 'wet' | 'icy' | 'black-ice';

export interface ForecastEntry {
  inHours: number;
  kind: WeatherKind;
  temperatureC: number;
  surface: SurfaceState;
  iceRisk: number;
}

export interface WeatherState {
  hour: number;
  temperatureC: number;
  kind: WeatherKind;
  windKph: number;
  humidity: number;
  precipitationMm: number;
  wetness: number;
  surface: SurfaceState;
  iceRisk: number;
  grip: number;
  forecast: ForecastEntry[];
  rngState: number;
  seed: number;
}

export interface Injury {
  id: string;
  label: string;
  severity: 1 | 2 | 3;
  bleedPerHour: number;
  remainingHours: number;
  permanent: boolean;
}

/**
 * Профиль встреченного персонажа. Хранится в состоянии игрока, чтобы характер
 * и отношение NPC переживали сохранение между ходами.
 */
export interface NpcProfile {
  id: string;
  name: string;
  alias?: string;
  role: string;
  /** Набор черт (id или читаемые названия из npcTraits.ts). */
  traits: string[];
  /** Отношение к игроку: −100 (ненависть) … +100 (верность). */
  attitude: number;
  notes?: string;
  metAtHour: number;
}

export interface PlayerState {
  id: string;
  name: string;
  alias: string;
  age: number;
  origin: string;
  district: string;
  /** Архетип из создания персонажа; задаёт тон режиссёру. */
  archetype: string;
  /** Крючки биографии: факты, за которые цепляется ИИ-режиссёр. */
  bioNotes: string[];
  /** Реестр встреченных NPC — сохраняется между ходами. */
  activeNpcs: NpcProfile[];
  /** Страна пребывания (ISO-подобный код: RU, GB, DE, JP, US). */
  currentCountry: string;
  /** Город пребывания. */
  currentCity: string;
  /** Навыки языков 0..100, ключи — коды: ru, en, de, ja. */
  languages: Record<string, number>;
  /** Имущество и инвентарь: документы, техника, транспорт, улики. */
  inventory: InventoryItem[];
  health: number;
  stamina: number;
  hunger: number;
  warmth: number;
  pain: number;
  injuries: Injury[];
  conditions: string[];
  traits: string[];
  alive: boolean;
  deathCause?: string;
  hoursSurvived: number;
  reputation: number;
}

/** Данные, собранные стартовым меню и конструктором персонажа. */
export interface NewGameSetup {
  name?: string;
  alias?: string;
  age?: number;
  origin?: string;
  district?: string;
  archetype?: string;
  bioNotes?: string[];
  traits?: string[];
  startingCash?: number;
  startingDebt?: number;
  country?: string;
  city?: string;
  currencyCode?: CurrencyCode;
  languages?: Record<string, number>;
}

export type LedgerKind = 'income' | 'expense' | 'rent' | 'debt' | 'fine' | 'transfer';

export type CurrencyCode = 'RUB' | 'GBP' | 'EUR' | 'USD';

export interface LedgerEntry {
  id: string;
  hour: number;
  label: string;
  amount: number;
  balanceAfter: number;
  kind: LedgerKind;
  /** Валюта записи на момент операции. */
  currency?: CurrencyCode;
}

export interface EconomyState {
  /** Наличные в кармане. */
  cash: number;
  /** Деньги на банковской карте. */
  card: number;
  /** Долг (в валюте текущего региона). */
  debt: number;
  /** Валюта региона, в котором находится игрок. */
  currencyCode: CurrencyCode;
  dailyInterestRate: number;
  rentPerDay: number;
  ledger: LedgerEntry[];
  lastSettledDay: number;
  collectorStrikes: number;
}

export type InventoryKind =
  | 'document'
  | 'device'
  | 'weapon'
  | 'clothing'
  | 'vehicle'
  | 'property'
  | 'evidence'
  | 'misc';

export interface InventoryItem {
  id: string;
  label: string;
  kind: InventoryKind;
  note?: string;
}

export interface CrimeRecord {
  id: string;
  hour: number;
  label: string;
  severity: number;
  witnesses: boolean;
  evidence: boolean;
  closed: boolean;
}

export interface PoliceState {
  heat: number;
  suspicion: number;
  wantedLevel: 0 | 1 | 2 | 3 | 4;
  warrant: boolean;
  records: CrimeRecord[];
  lastStopHour: number;
  detentions: number;
  precinct: string;
}

export type LogTone = 'neutral' | 'good' | 'bad' | 'warning' | 'system';

export interface LogEntry {
  id: string;
  hour: number;
  tone: LogTone;
  text: string;
}

export interface ModuleEvent {
  tone: LogTone;
  text: string;
}

export interface Ending {
  title: string;
  text: string;
}

export type RunStatus = 'active' | 'dead' | 'incarcerated';

export interface GameState {
  version: number;
  caseId: string;
  seed: number;
  startedAt: number;
  hour: number;
  status: RunStatus;
  ending?: Ending;
  player: PlayerState;
  economy: EconomyState;
  police: PoliceState;
  weather: WeatherState;
  log: LogEntry[];
}

export type ActionId =
  | 'wait'
  | 'work'
  | 'gig'
  | 'lay-low'
  | 'eat'
  | 'pay-debt'
  | 'new';
