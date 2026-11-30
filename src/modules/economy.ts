import { clamp, round2 } from '../core/rng';
import type { EconomyState, LedgerEntry, LedgerKind, ModuleEvent, WeatherState } from '../core/types';

const MAX_LEDGER = 40;

export interface PriceContext {
  weather: WeatherState;
  heat: number;
}

export interface SpendResult {
  state: EconomyState;
  ok: boolean;
}

export interface SettleResult {
  state: EconomyState;
  events: ModuleEvent[];
  collectorHit: boolean;
}

export interface RepayResult {
  state: EconomyState;
  paid: number;
}

export function createEconomy(hour = 0): EconomyState {
  return {
    cash: 140,
    bank: 0,
    debt: 420,
    dailyInterestRate: 0.022,
    rentPerDay: 35,
    ledger: [
      {
        id: 'ledger-initial',
        hour,
        label: 'Начальный капитал',
        amount: 140,
        balanceAfter: 140,
        kind: 'income',
      },
    ],
    lastSettledDay: 0,
    collectorStrikes: 0,
  };
}

function ledgerEntry(
  state: EconomyState,
  hour: number,
  label: string,
  amount: number,
  kind: LedgerKind,
): LedgerEntry {
  return {
    id: `ledger-${hour}-${state.ledger.length}-${label.length}`,
    hour,
    label,
    amount: round2(amount),
    balanceAfter: round2(state.cash),
    kind,
  };
}

function appendLedger(state: EconomyState, entry: LedgerEntry): EconomyState {
  const ledger = [...state.ledger, entry];
  return {
    ...state,
    ledger: ledger.length > MAX_LEDGER ? ledger.slice(ledger.length - MAX_LEDGER) : ledger,
  };
}

export function earn(state: EconomyState, amount: number, label: string, hour: number): EconomyState {
  const cash = round2(state.cash + Math.max(0, amount));
  const next = { ...state, cash };
  return appendLedger(next, ledgerEntry(next, hour, label, Math.max(0, amount), 'income'));
}

export function spend(state: EconomyState, amount: number, label: string, hour: number): SpendResult {
  const cost = round2(Math.max(0, amount));
  if (state.cash + 0.001 < cost) {
    return { state, ok: false };
  }
  const next = { ...state, cash: round2(state.cash - cost) };
  return {
    state: appendLedger(next, ledgerEntry(next, hour, label, -cost, 'expense')),
    ok: true,
  };
}

export function addDebt(state: EconomyState, amount: number, label: string, hour: number): EconomyState {
  const debt = round2(state.debt + Math.max(0, amount));
  const next = { ...state, debt };
  return appendLedger(next, ledgerEntry(next, hour, label, -Math.max(0, amount), 'debt'));
}

export function repayDebt(state: EconomyState, amount: number, hour: number): RepayResult {
  const paid = round2(Math.min(Math.max(0, amount), state.cash, state.debt));
  if (paid <= 0) {
    return { state, paid: 0 };
  }
  const next = {
    ...state,
    cash: round2(state.cash - paid),
    debt: round2(state.debt - paid),
  };
  return {
    state: appendLedger(next, ledgerEntry(next, hour, 'Платёж по долгу', -paid, 'debt')),
    paid,
  };
}

/**
 * Ежедневный расчёт: проценты капитализируются, аренда не прощается.
 * Недостача аренды уходит в долг.
 */
export function settleDay(state: EconomyState, day: number, hour: number): SettleResult {
  let next: EconomyState = { ...state, lastSettledDay: day };
  const events: ModuleEvent[] = [];

  const interest = round2(next.debt * next.dailyInterestRate);
  if (interest > 0) {
    next = { ...next, debt: round2(next.debt + interest) };
    next = appendLedger(
      next,
      ledgerEntry(next, hour, 'Проценты по долгу', -interest, 'debt'),
    );
    events.push({
      tone: 'warning',
      text: `Проценты по долгу: +${interest.toFixed(2)}$. Долг ${next.debt.toFixed(2)}$.`,
    });
  }

  if (next.cash >= next.rentPerDay) {
    next = { ...next, cash: round2(next.cash - next.rentPerDay) };
    next = appendLedger(
      next,
      ledgerEntry(next, hour, 'Аренда комнаты', -next.rentPerDay, 'rent'),
    );
    events.push({ tone: 'neutral', text: `Аренда оплачена: −${next.rentPerDay}$.` });
  } else {
    const shortfall = round2(next.rentPerDay - next.cash);
    const paid = next.cash;
    if (paid > 0) {
      next = appendLedger(
        next,
        ledgerEntry(next, hour, 'Аренда: частично', -paid, 'rent'),
      );
    }
    next = {
      ...next,
      cash: 0,
      debt: round2(next.debt + shortfall),
    };
    next = appendLedger(
      next,
      ledgerEntry(next, hour, 'Аренда: недостача в долг', -shortfall, 'debt'),
    );
    events.push({
      tone: 'bad',
      text: `На аренду не хватило ${shortfall.toFixed(2)}$. Недостача ушла в долг.`,
    });
  }

  let collectorHit = false;
  if (next.debt >= 900) {
    collectorHit = true;
    next = { ...next, collectorStrikes: next.collectorStrikes + 1 };
    events.push({
      tone: 'bad',
      text: 'Долг передан коллекторам. Они придут ночью. Их не интересуют объяснения.',
    });
  }

  return { state: next, events, collectorHit };
}

export function quote(base: number, context: PriceContext): number {
  const surfaceMarkup =
    context.weather.surface === 'black-ice' ? 0.18 : context.weather.surface === 'icy' ? 0.12 : 0;
  const heatMarkup = clamp(context.heat / 100, 0, 1) * 0.15;
  return round2(base * (1 + surfaceMarkup + heatMarkup));
}

export function debtPressure(state: EconomyState): number {
  return clamp(state.debt / 1200, 0, 1);
}
