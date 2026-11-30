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

export interface PlayerState {
  id: string;
  name: string;
  alias: string;
  age: number;
  origin: string;
  district: string;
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

export type LedgerKind = 'income' | 'expense' | 'rent' | 'debt' | 'fine';

export interface LedgerEntry {
  id: string;
  hour: number;
  label: string;
  amount: number;
  balanceAfter: number;
  kind: LedgerKind;
}

export interface EconomyState {
  cash: number;
  bank: number;
  debt: number;
  dailyInterestRate: number;
  rentPerDay: number;
  ledger: LedgerEntry[];
  lastSettledDay: number;
  collectorStrikes: number;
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
