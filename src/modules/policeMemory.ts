import { clamp, round2 } from '../core/rng';
import type { CrimeRecord, PoliceState, WeatherState } from '../core/types';

const WANTED_LABELS = ['Чисто', 'Внимание', 'Интерес', 'Ордер', 'Розыск'] as const;
const MAX_RECORDS = 30;

export interface CrimeInput {
  id: string;
  label: string;
  severity: number;
  witnesses: boolean;
  evidence: boolean;
}

export function createPolice(): PoliceState {
  return {
    heat: 8,
    suspicion: 14,
    wantedLevel: 0,
    warrant: false,
    records: [],
    lastStopHour: -99,
    detentions: 0,
    precinct: '3-й участок',
  };
}

function recompute(state: PoliceState): PoliceState {
  const wantedLevel: PoliceState['wantedLevel'] = state.warrant
    ? state.heat >= 92
      ? 4
      : 3
    : state.heat >= 65
      ? 2
      : state.heat >= 30
        ? 1
        : 0;
  return { ...state, wantedLevel };
}

export function recordCrime(state: PoliceState, crime: CrimeInput, hour: number): PoliceState {
  const severity = clamp(crime.severity, 0, 100);
  const witnessFactor = crime.witnesses ? 0.62 : 0.34;
  const evidenceFactor = crime.evidence ? 1.15 : 0.85;
  const heatGain = round2(severity * witnessFactor * evidenceFactor);

  const record: CrimeRecord = {
    id: crime.id,
    hour,
    label: crime.label,
    severity: round2(severity),
    witnesses: crime.witnesses,
    evidence: crime.evidence,
    closed: false,
  };

  const records = [record, ...state.records].slice(0, MAX_RECORDS);
  const heat = clamp(round2(state.heat + heatGain), 0, 100);
  const suspicion = clamp(round2(state.suspicion + severity * 0.2), 0, 100);
  const warrant = state.warrant || heat >= 75;

  return recompute({
    ...state,
    heat,
    suspicion,
    warrant,
    records,
  });
}

export function tickPolice(state: PoliceState, hours: number): PoliceState {
  let heat = state.heat;
  let suspicion = state.suspicion;

  for (let i = 0; i < hours; i += 1) {
    heat -= state.warrant ? 0.06 : 0.26;
    suspicion -= 0.12;
  }

  heat = clamp(round2(heat), 0, 100);
  suspicion = clamp(round2(suspicion), 4, 100);
  const warrant = state.warrant ? heat >= 38 : false;

  return recompute({
    ...state,
    heat,
    suspicion,
    warrant,
  });
}

export function stopChance(state: PoliceState, weather: WeatherState, reputation: number): number {
  if (state.heat < 18) {
    return 0;
  }
  const fogFactor = weather.kind === 'fog' ? 1.25 : 1;
  const iceFactor = weather.surface === 'black-ice' ? 1.15 : weather.surface === 'icy' ? 1.08 : 1;
  const reputationFactor = 1 + (clamp(reputation, 0, 100) - 50) / 300;
  const base = Math.pow(state.heat / 100, 1.45) * 0.045;
  const warrantFactor = state.warrant ? 1.7 : 1;
  return clamp(base * fogFactor * iceFactor * reputationFactor * warrantFactor, 0, 0.55);
}

export function wantedLabel(state: PoliceState): string {
  return WANTED_LABELS[state.wantedLevel];
}

export function policePressure(state: PoliceState): number {
  return clamp(state.heat / 100, 0, 1);
}

// Пороговые значения внимания. Всё, что ниже NOTICED_HEAT, ещё не повод
// смотреть в сторону игрока; дальше идут «карандаш», «ориентировка» и т.д.
const NOTICED_HEAT = 12;
const DISTRICT_HEAT = 35;
const SERIOUS_HEAT = 60;
const CRITICAL_HEAT = 80;
const GRAVE_SEVERITY = 30;

export function policeAttentionLabel(state: PoliceState): string {
  if (state.heat >= CRITICAL_HEAT) {
    return 'КРИТИЧЕСКОЕ';
  }
  if (state.heat >= SERIOUS_HEAT) {
    return 'ВЫСОКОЕ';
  }
  if (state.heat >= DISTRICT_HEAT) {
    return 'ПОВЫШЕННОЕ';
  }
  if (state.heat >= NOTICED_HEAT) {
    return 'УМЕРЕННОЕ';
  }
  return 'НИЗКОЕ';
}

export function policeStatusLabel(state: PoliceState): string {
  if (state.wantedLevel >= 4) {
    return 'ЗАДЕРЖАНИЕ ПРИ КОНТАКТЕ';
  }
  if (state.warrant || state.wantedLevel >= 3) {
    return 'ФЕДЕРАЛЬНЫЙ РОЗЫСК / ОРДЕР';
  }
  if (state.heat >= DISTRICT_HEAT || state.wantedLevel >= 2) {
    return 'ОРИЕНТИРОВКА ПО РАЙОНУ';
  }
  if (state.records.length > 0 || state.heat >= NOTICED_HEAT) {
    return 'НА КАРАНДАШЕ У ОПЕРАТИВНИКОВ';
  }
  return 'ВНЕ ПОЛЯ ЗРЕНИЯ';
}

export function policeStatusHint(state: PoliceState): string {
  if (state.wantedLevel >= 4) {
    return 'На каждом выезде ждут засада и наручники, счёт заблокирован, документы уже в базе.';
  }
  if (state.warrant || state.wantedLevel >= 3) {
    return 'Счёт могут заблокировать, а на выездах — засада, разговоры с патрулём заканчиваются задержанием.';
  }
  if (state.heat >= DISTRICT_HEAT || state.wantedLevel >= 2) {
    return 'Могут задержать для беседы, карту пробивают по базе, лишняя остановка — уже риск.';
  }
  if (state.records.length > 0 || state.heat >= NOTICED_HEAT) {
    return 'Патрули не дёргают, но при проверке документов пробьют по базе и вспомнят каждый эпизод.';
  }
  return 'Пока не интересует никого, кроме уличных камер, но осторожность всё равно не лишняя.';
}

export function describeEvidence(record: CrimeRecord): string {
  const title = record.label.trim().length > 0 ? record.label.trim() : 'Эпизод без названия';
  const witnesses = record.witnesses ? 'свидетели: да' : 'свидетели: нет';
  const evidence = record.evidence ? 'улики: есть' : 'улики: нет';
  const weight = record.severity >= GRAVE_SEVERITY ? 'тяжкий эпизод' : 'мелкий эпизод';
  const status = record.closed ? 'закрыт' : 'в работе';
  return `${title} · ${witnesses} · ${evidence} · ${weight} · ${status}`;
}

export function openEpisodes(state: PoliceState): CrimeRecord[] {
  return state.records.filter((record) => !record.closed);
}
