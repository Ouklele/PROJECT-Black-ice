import type { ActionId, GameState, Injury, LogTone } from '../core/types';
import { dayNumber, formatGameClock, formatGameDate } from '../core/time';
import { debtPressure, quote } from '../modules/economy';
import { policePressure, wantedLabel } from '../modules/policeMemory';
import { surfaceLabel, weatherLabel } from '../modules/weatherSystem';
import { AI_PROVIDERS, aiStatusLabel, providerInfo } from '../ai/gameMaster';
import type { AiProvider, AiSettings } from '../ai/gameMaster';

const ACTIONS = new Set<ActionId>(['wait', 'work', 'gig', 'lay-low', 'eat', 'pay-debt', 'new']);

const TONE_LABELS: Record<LogTone, string> = {
  neutral: 'ЗАПИСЬ',
  good: 'ПРИБЫЛЬ',
  bad: 'УРОН',
  warning: 'РИСК',
  system: 'СИСТЕМА',
};

export interface AiUiState {
  settings: AiSettings;
  busy: boolean;
}

export interface UIOptions {
  onAction: (action: ActionId) => void;
  ai: AiUiState;
  onFreeAction?: (text: string) => void;
  onSaveAiSettings?: (settings: AiSettings) => void;
  onTestAi?: (settings: AiSettings) => Promise<string>;
}

export interface UIHandle {
  render: (state: GameState) => void;
}

export function mountUI(root: HTMLElement, options: UIOptions): UIHandle {
  root.addEventListener('click', (event) => {
    const target = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-action]');
    if (!target || target.disabled) {
      return;
    }
    const action = target.dataset.action as ActionId | undefined;
    if (!action || !ACTIONS.has(action)) {
      return;
    }
    if (action === 'new') {
      const confirmed = window.confirm(
        'Закрыть текущее досье и открыть новое? Старая память города останется в архиве.',
      );
      if (!confirmed) {
        return;
      }
    }
    options.onAction(action);
  });

  root.addEventListener('submit', (event) => {
    const form = event.target as HTMLFormElement;
    if (!form.matches('[data-gm-form]')) {
      return;
    }
    event.preventDefault();
    const field = form.querySelector<HTMLInputElement>('[name="command"]');
    const text = field?.value.trim() ?? '';
    if (!text || options.ai.busy) {
      return;
    }
    options.onFreeAction?.(text);
    if (field) {
      field.value = '';
    }
  });

  root.addEventListener('click', (event) => {
    const target = event.target as HTMLElement;

    if (target.closest('[data-ai-open]')) {
      const modal = root.querySelector<HTMLElement>('[data-ai-modal]');
      if (modal) {
        modal.hidden = false;
        modal.querySelector<HTMLSelectElement>('[name="ai-provider"]')?.focus();
      }
      return;
    }

    if (target.closest('[data-ai-close]')) {
      const modal = root.querySelector<HTMLElement>('[data-ai-modal]');
      if (modal) {
        modal.hidden = true;
      }
      return;
    }

    if (target.closest('[data-ai-save]')) {
      const settings = readAiForm(root, options.ai.settings);
      options.onSaveAiSettings?.(settings);
      const modal = root.querySelector<HTMLElement>('[data-ai-modal]');
      if (modal) {
        modal.hidden = true;
      }
      return;
    }

    if (target.closest('[data-ai-test]')) {
      const settings = readAiForm(root, options.ai.settings);
      const output = root.querySelector<HTMLElement>('[data-ai-test-result]');
      if (output) {
        output.textContent = 'ПРОВЕРКА СВЯЗИ…';
        output.dataset.tone = 'pending';
      }
      options
        .onTestAi?.(settings)
        .then((message) => {
          if (output) {
            output.textContent = message;
            output.dataset.tone = 'ok';
          }
        })
        .catch((error: unknown) => {
          if (output) {
            output.textContent = `ОШИБКА · ${error instanceof Error ? error.message : String(error)}`;
            output.dataset.tone = 'bad';
          }
        });
    }
  });

  root.addEventListener('change', (event) => {
    const select = event.target as HTMLSelectElement;
    if (!select.matches('[name="ai-provider"]')) {
      return;
    }
    const info = providerInfo(select.value as AiProvider);
    const base = root.querySelector<HTMLInputElement>('[name="ai-base"]');
    const model = root.querySelector<HTMLInputElement>('[name="ai-model"]');
    if (base) {
      base.value = info.baseUrl;
    }
    if (model) {
      model.value = info.model;
    }
  });

  return {
    render(state: GameState) {
      root.innerHTML = renderGame(state, options.ai);
      requestAnimationFrame(() => {
        const feed = root.querySelector<HTMLElement>('[data-feed]');
        if (feed) {
          feed.scrollTop = feed.scrollHeight;
        }
      });
    },
  };
}

function readAiForm(root: HTMLElement, previous: AiSettings): AiSettings {
  const providerSelect = root.querySelector<HTMLSelectElement>('[name="ai-provider"]');
  const provider = (providerSelect?.value ?? previous.provider) as AiProvider;
  const info = providerInfo(provider);
  const key = root.querySelector<HTMLInputElement>('[name="ai-key"]')?.value.trim() ?? '';
  const base = root.querySelector<HTMLInputElement>('[name="ai-base"]')?.value.trim() ?? '';
  const model = root.querySelector<HTMLInputElement>('[name="ai-model"]')?.value.trim() ?? '';

  return {
    provider,
    apiKey: key,
    baseUrl: base || info.baseUrl,
    model: model || info.model,
  };
}

function renderGame(state: GameState, ai: AiUiState): string {
  const active = state.status === 'active';
  return `
    <div class="app-shell" data-status="${state.status}">
      <div class="grain" aria-hidden="true"></div>
      ${renderTopbar(state)}
      <main class="main-grid">
        <div class="col-left">${renderDossier(state)}</div>
        <div class="col-center">
          ${renderChronicle(state)}
          ${renderActions(state, ai)}
        </div>
        <div class="col-right">
          ${renderWeather(state)}
          ${renderPolice(state)}
          ${renderEconomy(state)}
        </div>
      </main>
      <footer class="site-footer">
        <span>PROJECT: BLACK ICE · v0.1</span>
        <span>OFFLINE PWA · LOCAL AUTOSAVE</span>
        <span class="no-armor">NO PLOT ARMOR</span>
      </footer>
      ${active ? '' : renderEnding(state)}
      ${renderAiModal(ai.settings)}
    </div>
  `;
}

function renderTopbar(state: GameState): string {
  const statusLabel =
    state.status === 'active'
      ? 'ДОСЬЕ ОТКРЫТО'
      : state.status === 'dead'
        ? 'ЗАКРЫТО · СМЕРТЬ'
        : 'ЗАКРЫТО · СРОК';

  return `
    <header class="topbar">
      <div class="brand">
        <p class="brand-kicker">CITY ARCHIVE // LIVE FILE</p>
        <h1 class="brand-title">PROJECT:<span>BLACK ICE</span></h1>
      </div>
      <div class="case-tag">
        <span class="case-tag-label">ДЕЛО</span>
        <span class="case-tag-id">${esc(state.caseId)}</span>
        <span class="status-chip status-${state.status}">${statusLabel}</span>
        <button class="ai-settings-open" type="button" data-ai-open title="Настройки ИИ-режиссёра">
          НАСТРОЙКИ ИИ
        </button>
      </div>
      <div class="topbar-time">
        <span class="topbar-date">${formatGameDate(state.startedAt, state.hour)}</span>
        <span class="topbar-clock">${formatGameClock(state.startedAt, state.hour)}</span>
        <span class="topbar-day">ДЕНЬ ${dayNumber(state.hour)}</span>
      </div>
    </header>
  `;
}

function renderDossier(state: GameState): string {
  const player = state.player;
  const healthTone = player.health <= 30 ? 'blood' : player.health <= 60 ? 'rust' : 'ice';
  const hungerTone = player.hunger >= 70 ? 'blood' : player.hunger >= 45 ? 'rust' : 'ice';
  const warmthTone = player.warmth <= 25 ? 'blood' : player.warmth <= 45 ? 'rust' : 'ice';
  const staminaTone = player.stamina <= 20 ? 'blood' : player.stamina <= 45 ? 'rust' : 'ice';
  const painTone = player.pain >= 60 ? 'blood' : player.pain >= 25 ? 'rust' : 'ice';

  return `
    <section class="panel dossier">
      <div class="panel-head">
        <div>
          <p class="panel-kicker">СУБЪЕКТ / ФИЗИЧЕСКОЕ СОСТОЯНИЕ</p>
          <h2 class="panel-title">ДОСЬЕ</h2>
        </div>
        <span class="panel-index">01</span>
      </div>

      <div class="mugshot">
        ${mugshotSvg()}
        <span class="mugshot-stamp">${player.alive ? 'ЖИВ' : 'МЁРТВ'}</span>
        <span class="mugshot-code">${esc(state.caseId)}</span>
      </div>

      <div class="subject">
        <p class="subject-alias">«${esc(player.alias)}»</p>
        <h3 class="subject-name">${esc(player.name)}</h3>
        <p class="subject-meta">${player.age} лет · ${esc(player.district)}</p>
        <p class="subject-origin">${esc(player.origin)}</p>
      </div>

      <div class="tag-row">
        ${player.traits.map((trait) => `<span class="tag">${esc(trait)}</span>`).join('')}
        <span class="tag tag-rep">РЕП. ${Math.round(player.reputation)}</span>
      </div>

      <div class="vitals">
        ${renderMeter('ЗДОРОВЬЕ', player.health, healthTone)}
        ${renderMeter('ВЫНОСЛИВОСТЬ', player.stamina, staminaTone)}
        ${renderMeter('ГОЛОД', player.hunger, hungerTone)}
        ${renderMeter('ТЕПЛО', player.warmth, warmthTone)}
        ${renderMeter('БОЛЬ', player.pain, painTone)}
      </div>

      <div class="section-label">
        <span>ТРАВМЫ</span>
        <span>${player.injuries.length.toString().padStart(2, '0')}</span>
      </div>
      <div class="injuries">
        ${
          player.injuries.length
            ? player.injuries.map(renderInjury).join('')
            : `<p class="empty-line">Травм нет. Пока.</p>`
        }
      </div>

      <div class="section-label">
        <span>СОСТОЯНИЯ</span>
        <span>${player.conditions.length.toString().padStart(2, '0')}</span>
      </div>
      <div class="conditions">
        ${
          player.conditions.length
            ? player.conditions.map((condition) => `<span class="condition">${esc(condition)}</span>`).join('')
            : `<span class="condition condition-clear">НОРМА</span>`
        }
      </div>

      <div class="clock-strip">
        <span>В ГОРОДЕ</span>
        <strong>${player.hoursSurvived} ч</strong>
        <span class="clock-strip-note">${state.hour} ч кампании</span>
      </div>
    </section>
  `;
}

function renderInjury(injury: Injury): string {
  const dots = '●'.repeat(injury.severity) + '○'.repeat(3 - injury.severity);
  const detail = injury.permanent
    ? 'навсегда'
    : injury.bleedPerHour > 0
      ? `кровь ${injury.bleedPerHour}/ч · ${injury.remainingHours} ч`
      : `${injury.remainingHours} ч`;
  return `
    <div class="injury">
      <div>
        <span class="injury-name">${esc(injury.label)}</span>
        <span class="injury-detail">${detail}</span>
      </div>
      <span class="severity severity-${injury.severity}">${dots}</span>
    </div>
  `;
}

function renderMeter(label: string, value: number, tone: 'ice' | 'rust' | 'blood'): string {
  const width = Math.max(0, Math.min(100, Math.round(value)));
  return `
    <div class="stat">
      <div class="stat-head">
        <span class="stat-label">${label}</span>
        <span class="stat-value tone-text-${tone}">${width}</span>
      </div>
      <div class="meter" role="meter" aria-label="${label}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${width}">
        <span class="meter-fill tone-${tone}" style="width:${width}%"></span>
      </div>
    </div>
  `;
}

function renderChronicle(state: GameState): string {
  return `
    <section class="panel chronicle">
      <div class="panel-head">
        <div>
          <p class="panel-kicker">ХРОНИКА / LIVE FEED</p>
          <h2 class="panel-title">ЧТО ПРОИСХОДИТ</h2>
        </div>
        <span class="panel-index">${state.log.length.toString().padStart(2, '0')}</span>
      </div>
      <div class="feed" data-feed aria-live="polite">
        ${state.log
          .map(
            (entry) => `
              <article class="log-line log-${entry.tone}">
                <div class="log-head">
                  <span class="log-time">${formatGameClock(state.startedAt, entry.hour)}</span>
                  <span class="log-tone">${TONE_LABELS[entry.tone]}</span>
                </div>
                <p class="log-text">${esc(entry.text)}</p>
              </article>
            `,
          )
          .join('')}
      </div>
    </section>
  `;
}

function renderActions(state: GameState, ai: AiUiState): string {
  const active = state.status === 'active';
  const foodPrice = quote(12, { weather: state.weather, heat: state.police.heat });
  const canEat = state.economy.cash >= foodPrice;
  const canHide = state.economy.cash >= 15;
  const canPay = state.economy.debt > 0 && state.economy.cash >= 5;
  const payAmount = Math.min(state.economy.cash, state.economy.debt);
  const mode = ai.settings.provider === 'local' ? 'local' : ai.settings.apiKey ? 'online' : 'fallback';

  return `
    <section class="panel actions-panel">
      <div class="panel-head">
        <div>
          <p class="panel-kicker">РЕШЕНИЯ / ПОСЛЕДСТВИЯ</p>
          <h2 class="panel-title">ДЕЙСТВИЯ</h2>
        </div>
        <span class="panel-index">02</span>
      </div>

      <div class="actions-grid">
        ${actionButton({
          action: 'wait',
          title: 'ПЕРЕЖДАТЬ ЧАС',
          meta: '1 ч · 0$',
          hint: 'Тишина, голод, патрули. Время тоже стоит денег.',
          enabled: active,
        })}
        ${actionButton({
          action: 'work',
          title: 'СМЕНА В ДОКАХ',
          meta: '4 ч · +42–60$',
          hint: 'Законно и тяжело. Лёд не спрашивает про стаж.',
          enabled: active && state.player.stamina >= 22,
        })}
        ${actionButton({
          action: 'gig',
          title: 'СКОЛЬЗКАЯ РАБОТА',
          meta: '3 ч · +95–160$',
          hint: 'Деньги быстрые. Память полиции — долгая.',
          enabled: active && state.player.stamina >= 30,
          danger: true,
        })}
        ${actionButton({
          action: 'lay-low',
          title: 'ЛЕЧЬ НА ДНО',
          meta: '6 ч · −15$',
          hint: 'Снизить тепло. Не показываться. Дышать.',
          enabled: active && canHide,
        })}
        ${actionButton({
          action: 'eat',
          title: 'ПОЕСТЬ',
          meta: `1 ч · −${formatMoney(foodPrice)}`,
          hint: 'Голод не лечится волей. Только едой.',
          enabled: active && canEat,
        })}
        ${actionButton({
          action: 'pay-debt',
          title: 'ПОГАСИТЬ ДОЛГ',
          meta: `${formatMoney(payAmount)} → долг`,
          hint: 'Всё, что есть. Проценты всё равно не спят.',
          enabled: active && canPay,
        })}
      </div>

      <p class="actions-footnote">
        Автосохранение после каждого действия. Отмены нет.
      </p>

      <form class="gm-input" data-gm-form autocomplete="off">
        <span class="gm-prompt" aria-hidden="true">&gt;</span>
        <input
          class="gm-field"
          name="command"
          type="text"
          maxlength="400"
          placeholder="Введите свое действие..."
          aria-label="Свободное действие"
          ${active && !ai.busy ? '' : 'disabled'}
        />
        <button class="gm-submit" type="submit" ${active && !ai.busy ? '' : 'disabled'}>
          ${ai.busy ? 'ДУМАЕТ…' : 'ВЫПОЛНИТЬ [Enter]'}
        </button>
      </form>
      <div class="gm-status-row">
        <span class="gm-status" data-mode="${mode}" data-busy="${ai.busy ? 'true' : 'false'}">
          ${aiStatusLabel(ai.settings, ai.busy)}
        </span>
        <span class="gm-hint">Свободный ввод · гибридный ИИ-режиссёр</span>
      </div>
    </section>
  `;
}

function actionButton(options: {
  action: ActionId;
  title: string;
  meta: string;
  hint: string;
  enabled: boolean;
  danger?: boolean;
}): string {
  return `
    <button
      class="action${options.danger ? ' action-danger' : ''}"
      type="button"
      data-action="${options.action}"
      ${options.enabled ? '' : 'disabled'}
    >
      <span class="action-top">
        <span class="action-title">${options.title}</span>
        <span class="action-meta">${options.meta}</span>
      </span>
      <span class="action-hint">${options.hint}</span>
    </button>
  `;
}

function renderAiModal(settings: AiSettings): string {
  const info = providerInfo(settings.provider);
  const options = AI_PROVIDERS.map(
    (provider) =>
      `<option value="${provider.id}" ${provider.id === settings.provider ? 'selected' : ''}>${provider.label}</option>`,
  ).join('');

  return `
    <div class="ai-modal" data-ai-modal hidden>
      <div class="ai-modal-card" role="dialog" aria-modal="true" aria-label="Настройки ИИ">
        <div class="ai-modal-head">
          <div>
            <p class="panel-kicker">ГИБРИДНЫЙ РЕЖИССЁР</p>
            <h2 class="panel-title">НАСТРОЙКИ ИИ</h2>
          </div>
          <button class="ai-modal-close" type="button" data-ai-close aria-label="Закрыть">✕</button>
        </div>

        <label class="ai-row">
          <span class="ai-label">ПРОВАЙДЕР</span>
          <select class="ai-field" name="ai-provider">${options}</select>
        </label>

        <label class="ai-row">
          <span class="ai-label">API-КЛЮЧ</span>
          <input
            class="ai-field"
            name="ai-key"
            type="password"
            placeholder="${info.needsKey ? 'ключ провайдера' : 'для локального сервера не нужен'}"
            value="${esc(settings.apiKey)}"
            autocomplete="off"
          />
        </label>

        <label class="ai-row">
          <span class="ai-label">АДРЕС / BASE URL</span>
          <input class="ai-field" name="ai-base" type="text" value="${esc(settings.baseUrl)}" />
        </label>

        <label class="ai-row">
          <span class="ai-label">МОДЕЛЬ</span>
          <input class="ai-field" name="ai-model" type="text" value="${esc(settings.model)}" />
        </label>

        <p class="ai-hint">${esc(info.hint)}</p>
        <p class="ai-test-result" data-ai-test-result data-tone="idle">
          Ключи хранятся только в localStorage этого браузера.
        </p>

        <div class="ai-modal-actions">
          <button class="ai-btn" type="button" data-ai-test>ПРОВЕРИТЬ СВЯЗЬ</button>
          <button class="ai-btn ai-btn-primary" type="button" data-ai-save>СОХРАНИТЬ</button>
        </div>
      </div>
    </div>
  `;
}

function renderWeather(state: GameState): string {
  const weather = state.weather;
  const iceTone = weather.iceRisk >= 0.6 ? 'blood' : weather.iceRisk >= 0.3 ? 'rust' : 'ice';
  const gripTone = weather.grip <= 0.4 ? 'blood' : weather.grip <= 0.7 ? 'rust' : 'ice';
  const surfaceTone =
    weather.surface === 'black-ice' || weather.surface === 'icy'
      ? 'blood'
      : weather.surface === 'wet' || weather.surface === 'damp'
        ? 'rust'
        : 'ice';

  return `
    <section class="panel weather">
      <div class="panel-head">
        <div>
          <p class="panel-kicker">СРЕДА / АСФАЛЬТ</p>
          <h2 class="panel-title">ПОГОДА</h2>
        </div>
        <span class="panel-index">03</span>
      </div>

      <div class="weather-main">
        <div>
          <p class="weather-temp">${formatTemp(weather.temperatureC)}</p>
          <p class="weather-kind">${weatherLabel(weather.kind)}</p>
        </div>
        <span class="surface-badge tone-badge-${surfaceTone}">${surfaceLabel(weather.surface)}</span>
      </div>

      ${
        weather.surface === 'black-ice' || weather.surface === 'icy'
          ? `<div class="hazard-strip">${weather.surface === 'black-ice' ? 'ЧЁРНЫЙ ЛЁД' : 'ГОЛОЛЁД'} · СЦЕПЛЕНИЕ ${Math.round(weather.grip * 100)}%</div>`
          : ''
      }

      <div class="weather-meters">
        ${renderMeter('РИСК ЛЬДА', weather.iceRisk * 100, iceTone)}
        ${renderMeter('СЦЕПЛЕНИЕ', weather.grip * 100, gripTone)}
      </div>

      <div class="weather-facts">
        <div><span>ВЕТЕР</span><strong>${weather.windKph.toFixed(1)} км/ч</strong></div>
        <div><span>ВЛАЖНОСТЬ</span><strong>${Math.round(weather.humidity * 100)}%</strong></div>
        <div><span>ОСАДКИ</span><strong>${weather.precipitationMm.toFixed(2)} мм</strong></div>
        <div><span>АСФАЛЬТ</span><strong>${Math.round(weather.wetness * 100)}% влаги</strong></div>
      </div>

      <div class="section-label">
        <span>ПРОГНОЗ / 6 Ч</span>
        <span>${riskWord(weather.iceRisk)}</span>
      </div>
      <div class="forecast">
        ${weather.forecast
          .map(
            (entry) => `
              <div class="forecast-row">
                <span class="forecast-time">${formatGameClock(state.startedAt, state.hour + entry.inHours)}</span>
                <span class="forecast-kind">${weatherLabel(entry.kind)}</span>
                <span class="forecast-temp">${formatTemp(entry.temperatureC)}</span>
                <span class="forecast-ice ${entry.iceRisk >= 0.6 ? 'is-critical' : entry.iceRisk >= 0.3 ? 'is-high' : ''}">${Math.round(entry.iceRisk * 100)}%</span>
              </div>
            `,
          )
          .join('')}
      </div>
    </section>
  `;
}

function renderPolice(state: GameState): string {
  const pressure = policePressure(state.police);
  const heatTone = pressure >= 0.7 ? 'blood' : pressure >= 0.4 ? 'rust' : 'ice';
  const recent = state.police.records.slice(0, 3);

  return `
    <section class="panel police">
      <div class="panel-head">
        <div>
          <p class="panel-kicker">${esc(state.police.precinct)} / АРХИВ</p>
          <h2 class="panel-title">ПОЛИЦИЯ</h2>
        </div>
        <span class="panel-index">04</span>
      </div>

      <div class="police-main">
        <div>
          <p class="police-wanted tone-text-${heatTone}">${wantedLabel(state.police)}</p>
          <p class="police-sub">УРОВЕНЬ ${state.police.wantedLevel} / 4</p>
        </div>
        ${state.police.warrant ? `<span class="warrant-stamp">ОРДЕР</span>` : `<span class="no-warrant">БЕЗ ОРДЕРА</span>`}
      </div>

      ${renderMeter('ТЕПЛО', state.police.heat, heatTone)}
      ${renderMeter('ПОДОЗРЕНИЕ', state.police.suspicion, state.police.suspicion >= 60 ? 'rust' : 'ice')}

      <div class="section-label">
        <span>СВЕЖИЕ ДЕЛА</span>
        <span>${state.police.records.length.toString().padStart(2, '0')}</span>
      </div>
      <div class="records">
        ${
          recent.length
            ? recent
                .map(
                  (record) => `
                    <div class="record">
                      <div class="record-top">
                        <span class="record-label">${esc(record.label)}</span>
                        <span class="record-hour">${formatGameClock(state.startedAt, record.hour)}</span>
                      </div>
                      <div class="record-meta">
                        <span>ТЯЖЕСТЬ ${Math.round(record.severity)}</span>
                        <span>${record.witnesses ? 'СВИДЕТЕЛИ' : 'БЕЗ СВИДЕТЕЛЕЙ'}</span>
                        <span>${record.evidence ? 'УЛИКИ' : 'БЕЗ УЛИК'}</span>
                      </div>
                    </div>
                  `,
                )
                .join('')
            : `<p class="empty-line">Дел нет. Это не значит, что тебя не помнят.</p>`
        }
      </div>

      <p class="police-note">Записи не исчезают. Тепло спадает медленно. Ордер — почти никогда.</p>
    </section>
  `;
}

function renderEconomy(state: GameState): string {
  const economy = state.economy;
  const pressure = debtPressure(economy);
  const tone = pressure >= 0.75 ? 'blood' : pressure >= 0.4 ? 'rust' : 'ice';
  const ledger = economy.ledger.slice(-5).reverse();

  return `
    <section class="panel economy">
      <div class="panel-head">
        <div>
          <p class="panel-kicker">КАССА / ОБЯЗАТЕЛЬСТВА</p>
          <h2 class="panel-title">ЭКОНОМИКА</h2>
        </div>
        <span class="panel-index">05</span>
      </div>

      <div class="cash-block">
        <span class="cash-label">НАЛИЧНЫЕ</span>
        <strong class="cash-value">${formatMoney(economy.cash)}</strong>
      </div>

      <div class="economy-facts">
        <div><span>ДОЛГ</span><strong class="tone-text-${tone}">${formatMoney(economy.debt)}</strong></div>
        <div><span>АРЕНДА</span><strong>${formatMoney(economy.rentPerDay)}/день</strong></div>
        <div><span>ПРОЦЕНТ</span><strong>${(economy.dailyInterestRate * 100).toFixed(1)}%/день</strong></div>
        <div><span>УДАРЫ</span><strong>${economy.collectorStrikes}</strong></div>
      </div>

      ${renderMeter('ДОЛГОВОЕ ДАВЛЕНИЕ', pressure * 100, tone)}

      <div class="section-label">
        <span>ОПЕРАЦИИ</span>
        <span>${economy.ledger.length.toString().padStart(2, '0')}</span>
      </div>
      <div class="ledger">
        ${ledger
          .map(
            (entry) => `
              <div class="ledger-row">
                <div class="ledger-main">
                  <span class="ledger-label">${esc(entry.label)}</span>
                  <span class="ledger-meta">${formatGameClock(state.startedAt, entry.hour)} · ${entry.kind.toUpperCase()}</span>
                </div>
                <span class="ledger-amount ${entry.amount >= 0 ? 'is-plus' : 'is-minus'}">${entry.amount >= 0 ? '+' : '−'}${formatMoney(Math.abs(entry.amount))}</span>
              </div>
            `,
          )
          .join('')}
      </div>
      <p class="economy-note">Долг капитализируется каждый день. Аренда не прощается.</p>
    </section>
  `;
}

function renderEnding(state: GameState): string {
  const ending = state.ending;
  if (!ending) {
    return '';
  }
  const title = state.status === 'dead' ? 'СМЕРТЬ' : 'СРОК';
  return `
    <div class="ending-overlay" role="dialog" aria-modal="true" aria-labelledby="ending-title">
      <div class="ending-card panel">
        <div class="ending-stamp">ДОСЬЕ ЗАКРЫТО</div>
        <p class="panel-kicker">${title} / ФИНАЛ БЕЗ ПЕРЕСМОТРА</p>
        <h2 id="ending-title" class="ending-title">${esc(ending.title)}</h2>
        <p class="ending-text">${esc(ending.text)}</p>

        <div class="ending-stats">
          <div><span>ДНЕЙ В ГОРОДЕ</span><strong>${dayNumber(state.hour)}</strong></div>
          <div><span>ЧАСОВ</span><strong>${state.hour}</strong></div>
          <div><span>НАЛИЧНЫЕ</span><strong>${formatMoney(state.economy.cash)}</strong></div>
          <div><span>ДОЛГ</span><strong>${formatMoney(state.economy.debt)}</strong></div>
          <div><span>ДЕЛА</span><strong>${state.police.records.length}</strong></div>
          <div><span>ТРАВМЫ</span><strong>${state.player.injuries.length}</strong></div>
        </div>

        <button class="new-game" type="button" data-action="new">ЗАВЕСТИ НОВОЕ ДОСЬЕ</button>
        <p class="ending-note">
          Новый seed. Новая память города. Старое досье остаётся мёртвым.
        </p>
      </div>
    </div>
  `;
}

function mugshotSvg(): string {
  return `
    <svg class="mugshot-svg" viewBox="0 0 160 190" aria-hidden="true">
      <defs>
        <linearGradient id="mug-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stop-color="#0e171e"></stop>
          <stop offset="1" stop-color="#070b10"></stop>
        </linearGradient>
        <pattern id="mug-lines" width="4" height="4" patternUnits="userSpaceOnUse">
          <path d="M0 0h4" stroke="#9fe8ff" stroke-opacity="0.06" stroke-width="1"></path>
        </pattern>
      </defs>
      <rect width="160" height="190" fill="url(#mug-bg)"></rect>
      <rect width="160" height="190" fill="url(#mug-lines)"></rect>
      <circle cx="80" cy="72" r="31" fill="#17252e" stroke="#2b4451" stroke-width="1.5"></circle>
      <path d="M24 190c5-42 25-58 56-58s51 16 56 58Z" fill="#17252e" stroke="#2b4451" stroke-width="1.5"></path>
      <path d="M56 70c7 6 15 9 24 9s17-3 24-9" fill="none" stroke="#3b5a67" stroke-width="1.5"></path>
      <path d="M68 88c8 4 16 4 24 0" fill="none" stroke="#3b5a67" stroke-width="1.5"></path>
      <path d="M10 48V10h38M150 48V10h-38M10 142v38h38M150 142v38h-38" fill="none" stroke="#9fe8ff" stroke-opacity="0.35" stroke-width="1.5"></path>
      <text x="12" y="182" fill="#5f93a3" font-size="7" font-family="monospace" letter-spacing="1">NO CLEAR PHOTO</text>
    </svg>
  `;
}

function formatTemp(value: number): string {
  const rounded = value.toFixed(1).replace('.', ',');
  return `${value > 0 ? '+' : ''}${rounded}°C`;
}

function formatMoney(value: number): string {
  const normalized = Math.round(Math.abs(value) * 100) / 100;
  const text = Number.isInteger(normalized) ? normalized.toString() : normalized.toFixed(2);
  return `${value < 0 ? '−' : ''}${text}$`;
}

function riskWord(iceRisk: number): string {
  if (iceRisk >= 0.6) {
    return 'КРИТИЧНО';
  }
  if (iceRisk >= 0.3) {
    return 'ВЫСОКО';
  }
  if (iceRisk >= 0.1) {
    return 'СРЕДНЕ';
  }
  return 'НИЗКО';
}

function esc(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}
