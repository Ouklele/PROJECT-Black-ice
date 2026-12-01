import type { InventoryItem, PlayerState, GameState, NpcProfile, EconomyState } from './types';
import { isCurrencyCode } from './money';

const SAVE_KEY = 'black-ice:save:v1';
const SAVE_VERSION = 1;

interface SaveEnvelope {
  version: number;
  savedAt: number;
  state: GameState;
}

function isNpcProfile(value: unknown): value is NpcProfile {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const candidate = value as Partial<NpcProfile>;
  return typeof candidate.id === 'string' && typeof candidate.name === 'string';
}

function isInventoryItem(value: unknown): value is InventoryItem {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const candidate = value as Partial<InventoryItem>;
  return typeof candidate.id === 'string' && typeof candidate.label === 'string';
}

function normalizeLanguages(value: unknown): Record<string, number> {
  if (!value || typeof value !== 'object') {
    return { ru: 100 };
  }
  const result: Record<string, number> = {};
  for (const [code, skill] of Object.entries(value as Record<string, unknown>)) {
    if (typeof skill === 'number' && Number.isFinite(skill)) {
      result[code] = Math.max(0, Math.min(100, Math.round(skill)));
    }
  }
  return Object.keys(result).length ? result : { ru: 100 };
}

function normalizeEconomy(state: GameState): EconomyState {
  const raw = state.economy as Partial<EconomyState> & { bank?: number };
  const legacyBank = typeof raw.bank === 'number' ? raw.bank : 0;
  return {
    ...state.economy,
    cash: typeof raw.cash === 'number' && Number.isFinite(raw.cash) ? raw.cash : 0,
    card: typeof raw.card === 'number' && Number.isFinite(raw.card) ? raw.card : legacyBank,
    debt: typeof raw.debt === 'number' && Number.isFinite(raw.debt) ? raw.debt : 0,
    currencyCode: isCurrencyCode(raw.currencyCode) ? raw.currencyCode : 'RUB',
    dailyInterestRate:
      typeof raw.dailyInterestRate === 'number' ? raw.dailyInterestRate : 0.022,
    rentPerDay: typeof raw.rentPerDay === 'number' && raw.rentPerDay > 0 ? raw.rentPerDay : 1800,
    lastSettledDay: typeof raw.lastSettledDay === 'number' ? raw.lastSettledDay : 0,
    collectorStrikes: typeof raw.collectorStrikes === 'number' ? raw.collectorStrikes : 0,
    ledger: Array.isArray(raw.ledger)
      ? raw.ledger.slice(-40).map((entry) => ({
          ...entry,
          currency: isCurrencyCode(entry.currency) ? entry.currency : 'RUB',
        }))
      : [],
  };
}

/**
 * Дозаполняет поля, появившиеся в новых версиях, чтобы старые сохранения
 * не ломали игру и не требовали сброса досье.
 */
function normalizeState(state: GameState): GameState {
  const player = state.player as Partial<PlayerState>;
  return {
    ...state,
    economy: normalizeEconomy(state),
    player: {
      ...state.player,
      archetype:
        typeof player.archetype === 'string' && player.archetype.trim()
          ? player.archetype
          : 'Неопознанный',
      bioNotes: Array.isArray(player.bioNotes)
        ? player.bioNotes.filter((note): note is string => typeof note === 'string').slice(-12)
        : [],
      activeNpcs: Array.isArray(player.activeNpcs)
        ? player.activeNpcs.filter(isNpcProfile).slice(-8).map((npc) => ({
            ...npc,
            traits: Array.isArray(npc.traits) ? npc.traits.filter((trait) => typeof trait === 'string') : [],
            attitude: typeof npc.attitude === 'number' ? npc.attitude : 0,
            metAtHour: typeof npc.metAtHour === 'number' ? npc.metAtHour : 0,
          }))
        : [],
      currentCountry:
        typeof player.currentCountry === 'string' && player.currentCountry.trim()
          ? player.currentCountry
          : 'RU',
      currentCity:
        typeof player.currentCity === 'string' && player.currentCity.trim()
          ? player.currentCity
          : 'Москва',
      languages: normalizeLanguages(player.languages),
      inventory: Array.isArray(player.inventory)
        ? player.inventory.filter(isInventoryItem).slice(-24)
        : [],
    },
  };
}

function isGameState(value: unknown): value is GameState {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const candidate = value as Partial<GameState>;
  return (
    typeof candidate.version === 'number' &&
    typeof candidate.caseId === 'string' &&
    typeof candidate.seed === 'number' &&
    typeof candidate.hour === 'number' &&
    typeof candidate.status === 'string' &&
    typeof candidate.player === 'object' &&
    typeof candidate.economy === 'object' &&
    typeof candidate.police === 'object' &&
    typeof candidate.weather === 'object' &&
    Array.isArray(candidate.log)
  );
}

export function saveGame(state: GameState): void {
  try {
    const envelope: SaveEnvelope = {
      version: SAVE_VERSION,
      savedAt: Date.now(),
      state,
    };
    localStorage.setItem(SAVE_KEY, JSON.stringify(envelope));
  } catch (error) {
    console.warn('[BLACK ICE] Автосохранение недоступно.', error);
  }
}

export function loadGame(): GameState | null {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) {
      return null;
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') {
      return null;
    }
    const envelope = parsed as Partial<SaveEnvelope> & { state?: unknown };
    const candidate = isGameState(envelope.state) ? envelope.state : isGameState(parsed) ? parsed : null;
    if (!candidate || candidate.version !== SAVE_VERSION) {
      return null;
    }
    return normalizeState(candidate);
  } catch (error) {
    console.warn('[BLACK ICE] Сейв повреждён. Досье будет открыто заново.', error);
    return null;
  }
}

export function clearSave(): void {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch (error) {
    console.warn('[BLACK ICE] Не удалось удалить сейв.', error);
  }
}
