import { convertCurrency, formatMoney } from '../core/money';
import { clamp, round2, SeededRng } from '../core/rng';
import type {
  CurrencyCode,
  EconomyState,
  LedgerEntry,
  LedgerKind,
  ModuleEvent,
  WeatherState,
} from '../core/types';

const MAX_LEDGER = 40;

/** Стартовый кэш: от полутора до четырёх с половиной тысяч — на пару дней без работы. */
const START_CASH_MIN = 1500;
const START_CASH_MAX = 4500;
const START_DEBT = 6000;
const START_RENT = 1800;
const START_INTEREST = 0.022;

/** Долг, после которого долг «уходит» коллекторам. */
const COLLECTOR_THRESHOLD = 30000;

/** Нормировщик долгового давления: 30 000 ₽ — это уже край. */
const DEBT_PRESSURE_SCALE = 30000;

export type Account = 'cash' | 'card';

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

export interface TransferResult {
  state: EconomyState;
  moved: number;
  ok: boolean;
}

export interface CreateEconomyOptions {
  currencyCode?: CurrencyCode;
  seed?: number;
}

export function createEconomy(hour = 0, options: CreateEconomyOptions = {}): EconomyState {
  const roll = options.seed === undefined ? Math.random() : new SeededRng(options.seed).next();
  const cash = Math.round(START_CASH_MIN + roll * (START_CASH_MAX - START_CASH_MIN));
  const currencyCode = options.currencyCode ?? 'RUB';

  return {
    cash,
    card: 0,
    debt: START_DEBT,
    currencyCode,
    dailyInterestRate: START_INTEREST,
    rentPerDay: START_RENT,
    ledger: [
      {
        id: 'ledger-initial',
        hour,
        label: 'Начальный капитал',
        amount: cash,
        balanceAfter: cash,
        kind: 'income',
        currency: currencyCode,
      },
    ],
    lastSettledDay: 0,
    collectorStrikes: 0,
  };
}

export function balanceOf(state: EconomyState, account: Account): number {
  return account === 'card' ? state.card : state.cash;
}

function withAccount(state: EconomyState, account: Account, value: number): EconomyState {
  return account === 'card' ? { ...state, card: value } : { ...state, cash: value };
}

function ledgerEntry(
  state: EconomyState,
  hour: number,
  label: string,
  amount: number,
  kind: LedgerKind,
  balanceAfter: number,
): LedgerEntry {
  return {
    id: `ledger-${hour}-${state.ledger.length}-${Math.abs(Math.round(amount))}`,
    hour,
    label,
    amount: round2(amount),
    balanceAfter: round2(balanceAfter),
    kind,
    currency: state.currencyCode,
  };
}

function appendLedger(state: EconomyState, entry: LedgerEntry): EconomyState {
  const ledger = [...state.ledger, entry];
  return {
    ...state,
    ledger: ledger.length > MAX_LEDGER ? ledger.slice(ledger.length - MAX_LEDGER) : ledger,
  };
}

export function earn(
  state: EconomyState,
  amount: number,
  label: string,
  hour: number,
  account: Account = 'cash',
): EconomyState {
  const gain = round2(Math.max(0, amount));
  const next = withAccount(state, account, round2(balanceOf(state, account) + gain));
  return appendLedger(
    next,
    ledgerEntry(next, hour, label, gain, 'income', balanceOf(next, account)),
  );
}

export function spend(
  state: EconomyState,
  amount: number,
  label: string,
  hour: number,
  account: Account = 'cash',
): SpendResult {
  const cost = round2(Math.max(0, amount));
  const available = balanceOf(state, account);
  if (available + 0.001 < cost) {
    return { state, ok: false };
  }
  const next = withAccount(state, account, round2(available - cost));
  return {
    state: appendLedger(
      next,
      ledgerEntry(next, hour, label, -cost, 'expense', balanceOf(next, account)),
    ),
    ok: true,
  };
}

export function addDebt(
  state: EconomyState,
  amount: number,
  label: string,
  hour: number,
): EconomyState {
  const added = round2(Math.max(0, amount));
  const next = { ...state, debt: round2(state.debt + added) };
  return appendLedger(next, ledgerEntry(next, hour, label, -added, 'debt', next.cash));
}

export function repayDebt(
  state: EconomyState,
  amount: number,
  hour: number,
  account: Account = 'cash',
): RepayResult {
  const paid = round2(
    Math.min(Math.max(0, amount), balanceOf(state, account), state.debt),
  );
  if (paid <= 0) {
    return { state, paid: 0 };
  }
  const paidState = withAccount(state, account, round2(balanceOf(state, account) - paid));
  const next = { ...paidState, debt: round2(state.debt - paid) };
  return {
    state: appendLedger(
      next,
      ledgerEntry(next, hour, 'Платёж по долгу', -paid, 'debt', balanceOf(next, account)),
    ),
    paid,
  };
}

/** Наличные → карта через банкомат. Без комиссии, но и без чудес. */
export function deposit(state: EconomyState, amount: number, hour: number): TransferResult {
  const moved = round2(Math.min(Math.max(0, amount), state.cash));
  if (moved <= 0) {
    return { state, moved: 0, ok: false };
  }
  const next = {
    ...state,
    cash: round2(state.cash - moved),
    card: round2(state.card + moved),
  };
  return {
    state: appendLedger(
      next,
      ledgerEntry(next, hour, 'Внесено через банкомат', -moved, 'transfer', next.card),
    ),
    moved,
    ok: true,
  };
}

/** Карта → наличные. Тот же банкомат, обратный ход. */
export function withdraw(state: EconomyState, amount: number, hour: number): TransferResult {
  const moved = round2(Math.min(Math.max(0, amount), state.card));
  if (moved <= 0) {
    return { state, moved: 0, ok: false };
  }
  const next = {
    ...state,
    card: round2(state.card - moved),
    cash: round2(state.cash + moved),
  };
  return {
    state: appendLedger(
      next,
      ledgerEntry(next, hour, 'Снято в банкомате', moved, 'transfer', next.cash),
    ),
    moved,
    ok: true,
  };
}

/**
 * Ежедневный расчёт: проценты капитализируются, аренда не прощается.
 * Аренда списывается сначала с карты, потом с наличных; недостача уходит в долг.
 */
export function settleDay(state: EconomyState, day: number, hour: number): SettleResult {
  let next: EconomyState = { ...state, lastSettledDay: day };
  const events: ModuleEvent[] = [];
  const money = (value: number): string => formatMoney(value, next.currencyCode);

  const interest = round2(next.debt * next.dailyInterestRate);
  if (interest > 0) {
    next = { ...next, debt: round2(next.debt + interest) };
    next = appendLedger(
      next,
      ledgerEntry(next, hour, 'Проценты по долгу', -interest, 'debt', next.cash),
    );
    events.push({
      tone: 'warning',
      text: `Проценты по долгу: ${money(interest)}. Долг ${money(next.debt)}.`,
    });
  }

  const rent = round2(next.rentPerDay);
  const fromCard = round2(Math.min(next.card, rent));
  const fromCash = round2(Math.min(next.cash, round2(rent - fromCard)));
  const shortfall = round2(rent - fromCard - fromCash);

  if (fromCard > 0 || fromCash > 0) {
    next = {
      ...next,
      card: round2(next.card - fromCard),
      cash: round2(next.cash - fromCash),
    };
  }

  if (fromCard > 0) {
    next = appendLedger(
      next,
      ledgerEntry(next, hour, 'Аренда комнаты · карта', -fromCard, 'rent', next.cash),
    );
  }
  if (fromCash > 0) {
    next = appendLedger(
      next,
      ledgerEntry(next, hour, 'Аренда комнаты · наличные', -fromCash, 'rent', next.cash),
    );
  }

  if (shortfall > 0) {
    next = { ...next, debt: round2(next.debt + shortfall) };
    next = appendLedger(
      next,
      ledgerEntry(next, hour, 'Аренда: недостача в долг', -shortfall, 'debt', next.cash),
    );
    events.push({
      tone: 'bad',
      text: `На аренду не хватило ${money(shortfall)}. Недостача ушла в долг: ${money(next.debt)}.`,
    });
  } else {
    events.push({ tone: 'neutral', text: `Аренда оплачена: −${money(rent)}.` });
  }

  let collectorHit = false;
  if (next.debt >= COLLECTOR_THRESHOLD) {
    collectorHit = true;
    next = { ...next, collectorStrikes: next.collectorStrikes + 1 };
    events.push({
      tone: 'bad',
      text: `Долг ${money(next.debt)} передан коллекторам. Они придут ночью. Их не интересуют объяснения.`,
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
  return clamp(state.debt / DEBT_PRESSURE_SCALE, 0, 1);
}

/** Рубли — до целого, остальное — до копеек. */
function roundForCurrency(value: number, code: CurrencyCode): number {
  return code === 'RUB' ? Math.round(value) : round2(value);
}

/**
 * Перевод экономики в другую валюту региона. Старые записи ленты не
 * переписываются: они помнят свою валюту и своё время.
 */
export function convertEconomy(
  state: EconomyState,
  to: CurrencyCode,
  hour = 0,
): EconomyState {
  const from = state.currencyCode;
  if (from === to) {
    return state;
  }

  const cash = roundForCurrency(convertCurrency(state.cash, from, to), to);
  const card = roundForCurrency(convertCurrency(state.card, from, to), to);
  const debt = roundForCurrency(convertCurrency(state.debt, from, to), to);
  const rentPerDay = roundForCurrency(convertCurrency(state.rentPerDay, from, to), to);

  const next: EconomyState = { ...state, cash, card, debt, rentPerDay, currencyCode: to };
  return appendLedger(
    next,
    ledgerEntry(next, hour, 'Обмен валюты', round2(cash + card), 'transfer', cash),
  );
}
