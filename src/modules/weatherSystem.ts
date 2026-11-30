import { SeededRng, clamp, clamp01, round1, round2 } from '../core/rng';
import type { ForecastEntry, SurfaceState, WeatherKind, WeatherState } from '../core/types';

const KIND_LABELS: Record<WeatherKind, string> = {
  clear: 'Ясно',
  overcast: 'Пасмурно',
  fog: 'Туман',
  drizzle: 'Морось',
  rain: 'Дождь',
  'freezing-rain': 'Ледяной дождь',
  sleet: 'Мокрый снег',
  snow: 'Снег',
};

const SURFACE_LABELS: Record<SurfaceState, string> = {
  dry: 'Сухо',
  damp: 'Влажно',
  wet: 'Мокро',
  icy: 'Гололёд',
  'black-ice': 'Чёрный лёд',
};

const PRECIPITATION_MM: Record<WeatherKind, number> = {
  clear: 0,
  overcast: 0,
  fog: 0,
  drizzle: 0.18,
  rain: 1.15,
  'freezing-rain': 0.85,
  sleet: 0.7,
  snow: 0.55,
};

const TRANSITIONS: Record<WeatherKind, ReadonlyArray<readonly [WeatherKind, number]>> = {
  clear: [
    ['clear', 6],
    ['overcast', 3],
    ['fog', 1.2],
    ['drizzle', 0.7],
    ['snow', 0.4],
  ],
  overcast: [
    ['clear', 1.6],
    ['overcast', 4],
    ['fog', 1.4],
    ['drizzle', 2],
    ['rain', 0.8],
    ['sleet', 0.6],
    ['snow', 0.8],
  ],
  fog: [
    ['overcast', 2.4],
    ['fog', 2.2],
    ['clear', 0.8],
    ['drizzle', 1.2],
    ['freezing-rain', 0.3],
  ],
  drizzle: [
    ['overcast', 2.2],
    ['drizzle', 3],
    ['rain', 2],
    ['fog', 1],
    ['freezing-rain', 0.4],
    ['sleet', 0.7],
    ['snow', 0.5],
  ],
  rain: [
    ['overcast', 2],
    ['rain', 3.4],
    ['drizzle', 2],
    ['sleet', 0.8],
    ['freezing-rain', 0.5],
    ['snow', 0.4],
  ],
  'freezing-rain': [
    ['overcast', 1.6],
    ['freezing-rain', 2.4],
    ['sleet', 1.8],
    ['snow', 1.2],
    ['rain', 0.4],
    ['drizzle', 0.6],
  ],
  sleet: [
    ['overcast', 1.8],
    ['sleet', 2.4],
    ['snow', 2],
    ['rain', 1],
    ['freezing-rain', 1.2],
    ['drizzle', 0.8],
  ],
  snow: [
    ['overcast', 2],
    ['snow', 3],
    ['sleet', 1.4],
    ['clear', 0.7],
    ['freezing-rain', 0.3],
  ],
};

export function weatherLabel(kind: WeatherKind): string {
  return KIND_LABELS[kind];
}

export function surfaceLabel(surface: SurfaceState): string {
  return SURFACE_LABELS[surface];
}

export function deriveSurface(
  wetness: number,
  temperatureC: number,
  kind: WeatherKind,
): SurfaceState {
  if (wetness < 0.12) {
    return 'dry';
  }

  if (temperatureC <= 0.5) {
    const freezingBias = kind === 'freezing-rain' || kind === 'sleet';
    if (wetness >= 0.65) {
      return 'icy';
    }
    if (wetness >= 0.22) {
      return freezingBias || temperatureC <= -1.5 ? 'black-ice' : 'icy';
    }
    return 'damp';
  }

  if (wetness >= 0.58) {
    return 'wet';
  }
  if (wetness >= 0.2) {
    return 'damp';
  }
  return 'dry';
}

export function computeIceRisk(wetness: number, temperatureC: number, kind: WeatherKind): number {
  if (wetness < 0.12) {
    return 0;
  }
  const freeze = clamp01((1.5 - temperatureC) / 6);
  const precipitationFactor =
    kind === 'freezing-rain' ? 1.25 : kind === 'snow' ? 0.55 : kind === 'sleet' ? 1.1 : 0.95;
  return clamp01(wetness * (0.2 + 0.8 * freeze) * precipitationFactor);
}

export function computeGrip(surface: SurfaceState, iceRisk: number): number {
  const base: Record<SurfaceState, number> = {
    dry: 1,
    damp: 0.9,
    wet: 0.72,
    icy: 0.4,
    'black-ice': 0.22,
  };
  return clamp01(base[surface] - iceRisk * 0.12);
}

export function createWeather(seed: number, hour = 0): WeatherState {
  const rng = new SeededRng(seed ^ 0x51ed270b);
  const temperatureC = -1.4;
  const kind: WeatherKind = 'freezing-rain';
  const wetness = 0.5;
  const surface = deriveSurface(wetness, temperatureC, kind);
  const iceRisk = computeIceRisk(wetness, temperatureC, kind);

  const base: WeatherState = {
    hour,
    temperatureC,
    kind,
    windKph: 13,
    humidity: 0.82,
    precipitationMm: 0.62,
    wetness,
    surface,
    iceRisk,
    grip: computeGrip(surface, iceRisk),
    forecast: [],
    rngState: rng.state,
    seed,
  };

  return { ...base, forecast: buildForecast(base, 6) };
}

function correctKind(kind: WeatherKind, temperatureC: number, rng: SeededRng): WeatherKind {
  if (kind === 'rain' && temperatureC < 0.2) {
    return temperatureC < -2 ? 'snow' : rng.chance(0.6) ? 'freezing-rain' : 'sleet';
  }
  if (kind === 'drizzle' && temperatureC < -0.5) {
    return rng.chance(0.55) ? 'freezing-rain' : 'sleet';
  }
  if (kind === 'snow' && temperatureC > 1.5) {
    return 'sleet';
  }
  if (kind === 'sleet' && temperatureC > 2.5) {
    return 'rain';
  }
  if (kind === 'freezing-rain' && temperatureC > 1) {
    return 'rain';
  }
  return kind;
}

function stepWeather(state: WeatherState): WeatherState {
  const rng = new SeededRng(state.rngState);
  const hour = state.hour + 1;
  const hourOfDay = ((hour % 24) + 24) % 24;
  const diurnal = -Math.cos(((hourOfDay - 3) / 24) * Math.PI * 2) * 3.4;
  const seasonal = -1.8;
  const target = seasonal + diurnal;

  const temperatureC = clamp(
    state.temperatureC + (target - state.temperatureC) * 0.12 + (rng.next() - 0.5) * 0.55,
    -18,
    12,
  );

  const transitioned = rng.weighted(TRANSITIONS[state.kind]);
  const kind = correctKind(transitioned, temperatureC, rng);

  const precipitationMm = PRECIPITATION_MM[kind] * (0.6 + rng.next() * 0.9);
  const humidity = clamp(
    state.humidity + (kind === 'clear' ? -0.035 : 0.02) + (rng.next() - 0.5) * 0.02,
    0.35,
    0.98,
  );
  const windKph = clamp(
    state.windKph + (rng.next() - 0.5) * 4 + (kind === 'clear' ? 0.5 : -0.2),
    2,
    55,
  );

  let wetness = state.wetness;
  if (precipitationMm > 0.05) {
    wetness += precipitationMm * (kind === 'snow' ? 0.012 : 0.028);
  }
  wetness -= 0.008 + windKph * 0.0006;
  if (temperatureC < -2) {
    wetness -= 0.004;
  }
  wetness = clamp(wetness, 0, 1);

  const surface = deriveSurface(wetness, temperatureC, kind);
  const iceRisk = computeIceRisk(wetness, temperatureC, kind);

  return {
    ...state,
    hour,
    temperatureC: round1(temperatureC),
    kind,
    windKph: round1(windKph),
    humidity: round2(humidity),
    precipitationMm: round2(precipitationMm),
    wetness: round2(wetness),
    surface,
    iceRisk: round2(iceRisk),
    grip: round2(computeGrip(surface, iceRisk)),
    rngState: rng.state,
  };
}

function buildForecast(state: WeatherState, count: number): ForecastEntry[] {
  let simulated = state;
  const forecast: ForecastEntry[] = [];

  for (let i = 1; i <= count; i += 1) {
    simulated = stepWeather(simulated);
    forecast.push({
      inHours: i,
      kind: simulated.kind,
      temperatureC: simulated.temperatureC,
      surface: simulated.surface,
      iceRisk: simulated.iceRisk,
    });
  }

  return forecast;
}

export function tickWeather(state: WeatherState, hours: number): WeatherState {
  let next = state;
  for (let i = 0; i < hours; i += 1) {
    next = stepWeather(next);
  }
  return { ...next, forecast: buildForecast(next, 6) };
}

export function weatherAdvisory(weather: WeatherState): string | null {
  if (weather.surface === 'black-ice') {
    return 'Чёрный лёд. Асфальт выглядит сухим до первого шага.';
  }
  if (weather.surface === 'icy') {
    return 'Гололёд. Сцепление почти потеряно.';
  }
  if (weather.kind === 'fog') {
    return 'Туман. Патрули видят позже. Ты тоже.';
  }
  if (weather.kind === 'snow') {
    return 'Снег заметает следы. И твои, и чужие.';
  }
  if (weather.kind === 'freezing-rain') {
    return 'Ледяной дождь стучит по жести. Каждый шаг — ставка.';
  }
  return null;
}
