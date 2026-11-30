import type { GameState } from './types';

const SAVE_KEY = 'black-ice:save:v1';
const SAVE_VERSION = 1;

interface SaveEnvelope {
  version: number;
  savedAt: number;
  state: GameState;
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
    return candidate;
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
