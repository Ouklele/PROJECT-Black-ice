/**
 * PROJECT: BLACK ICE — деньги, валюты и локали.
 *
 * Базовая валюта расчётов — рубль. Курсы фиксированные: игра не про биржу,
 * а про то, что в чужой стране твой кэш тает по правилам чужого города.
 */

import type { CurrencyCode } from './types';

export interface CurrencyInfo {
  code: CurrencyCode;
  symbol: string;
  label: string;
  /** Сколько рублей стоит одна единица валюты. */
  rubPerUnit: number;
}

export const CURRENCIES: Record<CurrencyCode, CurrencyInfo> = {
  RUB: { code: 'RUB', symbol: '₽', label: 'рубли', rubPerUnit: 1 },
  USD: { code: 'USD', symbol: '$', label: 'доллары', rubPerUnit: 92 },
  EUR: { code: 'EUR', symbol: '€', label: 'евро', rubPerUnit: 100 },
  GBP: { code: 'GBP', symbol: '£', label: 'фунты', rubPerUnit: 118 },
};

export interface CountryPreset {
  country: string;
  city: string;
  currencyCode: CurrencyCode;
  language: string;
}

/** Страны, куда может уехать игрок: валюта, город по умолчанию, язык. */
export const COUNTRY_PRESETS: Record<string, CountryPreset> = {
  RU: { country: 'RU', city: 'Москва', currencyCode: 'RUB', language: 'ru' },
  GB: { country: 'GB', city: 'Лондон', currencyCode: 'GBP', language: 'en' },
  DE: { country: 'DE', city: 'Берлин', currencyCode: 'EUR', language: 'de' },
  US: { country: 'US', city: 'Чикаго', currencyCode: 'USD', language: 'en' },
};

export function currencyInfo(code: CurrencyCode): CurrencyInfo {
  return CURRENCIES[code] ?? CURRENCIES.RUB;
}

export function currencySymbol(code: CurrencyCode): string {
  return currencyInfo(code).symbol;
}

/** Конвертация по фиксированному курсу, округление до копеек. */
export function convertCurrency(amount: number, from: CurrencyCode, to: CurrencyCode): number {
  if (from === to || !Number.isFinite(amount)) {
    return amount;
  }
  const rub = amount * currencyInfo(from).rubPerUnit;
  return Math.round((rub / currencyInfo(to).rubPerUnit) * 100) / 100;
}

const GROUP_FORMAT = new Intl.NumberFormat('ru-RU', {
  maximumFractionDigits: 0,
});

const FRACTION_FORMAT = new Intl.NumberFormat('ru-RU', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** «2 400 ₽», «1 250 £». Дробные значения показываются с копейками. */
export function formatMoney(amount: number, code: CurrencyCode = 'RUB'): string {
  const value = Number.isFinite(amount) ? amount : 0;
  const abs = Math.abs(value);
  const text = Number.isInteger(abs) || abs >= 100 ? GROUP_FORMAT.format(abs) : FRACTION_FORMAT.format(abs);
  return `${value < 0 ? '−' : ''}${text} ${currencySymbol(code)}`;
}

/** «+2 400 ₽» / «−1 500 ₽» — для ленты и итогов хода. */
export function formatDelta(amount: number, code: CurrencyCode = 'RUB'): string {
  if (!amount) {
    return formatMoney(0, code);
  }
  const sign = amount > 0 ? '+' : '';
  return `${sign}${formatMoney(amount, code)}`;
}

export function isCurrencyCode(value: unknown): value is CurrencyCode {
  return value === 'RUB' || value === 'GBP' || value === 'EUR' || value === 'USD';
}
