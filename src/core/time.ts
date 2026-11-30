/** 27.11.2026, 19:00 по Москве. */
export const GAME_START_MS = Date.UTC(2026, 10, 27, 16, 0, 0);

const dateFormatter = new Intl.DateTimeFormat('ru-RU', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  timeZone: 'Europe/Moscow',
});

const clockFormatter = new Intl.DateTimeFormat('ru-RU', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
  timeZone: 'Europe/Moscow',
});

export function gameDate(startedAt: number, hour: number): Date {
  return new Date(startedAt + hour * 3_600_000);
}

export function formatGameDate(startedAt: number, hour: number): string {
  return dateFormatter.format(gameDate(startedAt, hour));
}

export function formatGameClock(startedAt: number, hour: number): string {
  return clockFormatter.format(gameDate(startedAt, hour));
}

export function formatGameStamp(startedAt: number, hour: number): string {
  return `${formatGameDate(startedAt, hour)} · ${formatGameClock(startedAt, hour)}`;
}

export function dayNumber(hour: number): number {
  return Math.floor(hour / 24) + 1;
}

export function hourOfDay(hour: number): number {
  return ((hour % 24) + 24) % 24;
}
