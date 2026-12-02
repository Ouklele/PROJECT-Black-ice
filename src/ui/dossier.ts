import type { ActionId, GameState, Injury, LogTone } from '../core/types';
import { dayNumber, formatGameClock, formatGameDate } from '../core/time';
import { formatMoney } from '../core/money';
import { debtPressure } from '../modules/economy';
import {
  describeEvidence,
  openEpisodes,
  policeAttentionLabel,
  policeStatusHint,
  policeStatusLabel,
} from '../modules/policeMemory';
import { weatherLabel } from '../modules/weatherSystem';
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
          ${renderEconomy(state)}
          ${renderPolice(state)}
        </div>
      </main>
      <footer class="site-footer">
        <span>PROJECT: BLACK ICE · v0.000002</span>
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
        <p class="subject-archetype">АРХЕТИП · ${esc(player.archetype)}</p>
      </div>

      <div class="tag-row">
        ${player.traits.map((trait) => `<span class="tag">${esc(trait)}</span>`).join('')}
        <span class="tag tag-rep">РЕП. ${Math.round(player.reputation)}</span>
      </div>

      ${
        player.bioNotes.length
          ? `
        <div class="bio-notes">
          <div class="section-label">
            <span>КРЮЧКИ БИОГРАФИИ</span>
            <span>${player.bioNotes.length.toString().padStart(2, '0')}</span>
          </div>
          <ul class="bio-list">
            ${player.bioNotes.map((note) => `<li>${esc(note)}</li>`).join('')}
          </ul>
        </div>
      `
          : ''
      }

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
          .map((entry) => {
            const summary = entry.text.startsWith('ИТОГ ·');
            return `
              <article class="log-line log-${entry.tone}${summary ? ' log-summary' : ''}">
                <div class="log-head">
                  <span class="log-time">${formatGameClock(state.startedAt, entry.hour)}</span>
                  <span class="log-tone">${TONE_LABELS[entry.tone]}</span>
                </div>
                ${renderLogText(entry.text)}
              </article>
            `;
          })
          .join('')}
      </div>
    </section>
  `;
}

/** Многоабзацный литературный текст: абзацы, реплики в «…» и сводка хода. */
function renderLogText(text: string): string {
  const paragraphs = text
    .split(/\n{2,}/)
    .map((part) => part.trim())
    .filter(Boolean);

  return paragraphs
    .map((paragraph) => {
      if (paragraph.startsWith('ИТОГ ·')) {
        return `<p class="log-summary-line">${esc(paragraph)}</p>`;
      }
      const withQuotes = esc(paragraph).replace(
        /«[^»]{1,240}»/g,
        (match) => `<span class="log-speech">${match}</span>`,
      );
      return `<p class="log-text">${withQuotes}</p>`;
    })
    .join('');
}

function renderActions(state: GameState, ai: AiUiState): string {
  const active = state.status === 'active';
  const mode = ai.settings.provider === 'local' ? 'local' : ai.settings.apiKey ? 'online' : 'fallback';

  return `
    <section class="panel actions-panel">
      <div class="panel-head">
        <div>
          <p class="panel-kicker">СВОБОДНЫЙ ВВОД / ПОСЛЕДСТВИЯ</p>
          <h2 class="panel-title">ТЕРМИНАЛ</h2>
        </div>
        <span class="panel-index">02</span>
      </div>

      <p class="gm-brief">
        Сюжет ведёт режиссёр: опиши любое действие словами. Погода, травмы, долги
        и память полиции решают, чем это обернётся.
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

      ${renderContacts(state)}

      <div class="gm-footer-row">
        <p class="actions-footnote">Автосохранение после каждого хода. Отмены нет.</p>
        <button class="gm-new" type="button" data-action="new" ${active ? '' : 'disabled'}>
          НОВОЕ ДОСЬЕ
        </button>
      </div>
    </section>
  `;
}

function renderContacts(state: GameState): string {
  const npcs = state.player.activeNpcs;

  return `
    <div class="gm-contacts">
      <div class="section-label">
        <span>КОНТАКТЫ</span>
        <span>${npcs.length.toString().padStart(2, '0')}</span>
      </div>
      ${
        npcs.length
          ? npcs
              .map(
                (npc) => `
            <div class="gm-contact">
              <span class="gm-contact-name">${esc(npc.alias ? `${npc.name} «${npc.alias}»` : npc.name)}</span>
              <span class="gm-contact-role">${esc(npc.role)}</span>
              <span class="gm-contact-att" data-tone="${attitudeTone(npc.attitude)}">
                ${attitudeLabel(npc.attitude)} ${npc.attitude > 0 ? '+' : ''}${Math.round(npc.attitude)}
              </span>
            </div>
          `,
              )
              .join('')
          : '<p class="gm-contacts-empty">Пока никого. Город представит сам.</p>'
      }
    </div>
  `;
}

function attitudeTone(value: number): 'ally' | 'warm' | 'neutral' | 'wary' | 'enemy' {
  if (value >= 60) return 'ally';
  if (value >= 20) return 'warm';
  if (value > -20) return 'neutral';
  if (value > -60) return 'wary';
  return 'enemy';
}

function attitudeLabel(value: number): string {
  if (value >= 60) return 'СОЮЗНИК';
  if (value >= 20) return 'ДРУЖЕСТВЕННЫЙ';
  if (value > -20) return 'НЕЙТРАЛЬНЫЙ';
  if (value > -60) return 'НАСТОРОЖЕННЫЙ';
  return 'ВРАГ';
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

  return `
    <section class="panel weather weather-compact">
      <div class="panel-head">
        <div>
          <p class="panel-kicker">СРЕДА / СВОДКА</p>
          <h2 class="panel-title">ПОГОДА</h2>
        </div>
        <span class="panel-index">03</span>
      </div>

      <div class="weather-brief">
        <span class="weather-brief-day">ДЕНЬ ${dayNumber(state.hour)}</span>
        <span class="weather-brief-time">${formatGameClock(state.startedAt, state.hour)}</span>
        <span class="weather-brief-state">${formatTemp(weather.temperatureC)} • ${weatherLabel(weather.kind)}</span>
      </div>
    </section>
  `;
}

function renderPolice(state: GameState): string {
  const police = state.police;
  const status = policeStatusLabel(police);
  const hint = policeStatusHint(police);
  const attention = policeAttentionLabel(police);
  const heatTone = police.heat >= 60 ? 'blood' : police.heat >= 35 ? 'rust' : 'ice';
  const episodes = openEpisodes(police).slice(0, 4);

  return `
    <section class="panel police">
      <div class="panel-head">
        <div>
          <p class="panel-kicker">${esc(police.precinct)} / АРХИВ</p>
          <h2 class="panel-title">ПОЛИЦИЯ</h2>
        </div>
        <span class="panel-index">04</span>
      </div>

      <div class="police-main">
        <p class="police-wanted tone-text-${heatTone}">${status}</p>
        ${police.warrant ? `<span class="warrant-stamp">ОРДЕР</span>` : `<span class="no-warrant">БЕЗ ОРДЕРА</span>`}
      </div>

      <p class="police-hint">${hint}</p>

      <div class="police-attention">
        <div class="police-attention-head">
          <span>ВНИМАНИЕ ПОЛИЦИИ</span>
          <strong class="tone-text-${heatTone}">${attention}</strong>
        </div>
        <div class="meter" role="meter" aria-label="Внимание полиции" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(police.heat)}">
          <span class="meter-fill tone-${heatTone}" style="width:${Math.round(police.heat)}%"></span>
        </div>
      </div>

      <div class="section-label">
        <span>УЛИКИ И ЭПИЗОДЫ</span>
        <span>${police.records.length.toString().padStart(2, '0')}</span>
      </div>
      <div class="records">
        ${
          episodes.length
            ? episodes
                .map(
                  (record) => `
                    <div class="record">
                      <div class="record-top">
                        <span class="record-label">${esc(record.label)}</span>
                        <span class="record-hour">${formatGameClock(state.startedAt, record.hour)}</span>
                      </div>
                      <p class="record-meta">${esc(describeEvidence(record))}</p>
                    </div>
                  `,
                )
                .join('')
            : `<p class="empty-line">Ничего не числится. Это не значит, что тебя не помнят.</p>`
        }
      </div>

      <p class="police-note">Записи не исчезают. Внимание спадает медленно. Ордер — почти никогда.</p>
    </section>
  `;
}

const INVENTORY_KIND_LABEL: Record<string, string> = {
  document: 'ДОК',
  device: 'ТЕХ',
  weapon: 'ОРУЖ',
  clothing: 'ОДЕЖ',
  vehicle: 'ТРАНС',
  property: 'ИМУЩ',
  evidence: 'УЛИКА',
  misc: 'ПРОЧ',
};

function renderEconomy(state: GameState): string {
  const economy = state.economy;
  const code = economy.currencyCode;
  const pressure = debtPressure(economy);
  const tone = pressure >= 0.75 ? 'blood' : pressure >= 0.4 ? 'rust' : 'ice';
  const ledger = economy.ledger.slice(-4).reverse();
  const inventory = state.player.inventory ?? [];

  return `
    <section class="panel economy">
      <div class="panel-head">
        <div>
          <p class="panel-kicker">ИМУЩЕСТВО / КОШЕЛЁК</p>
          <h2 class="panel-title">ИМУЩЕСТВО И КОШЕЛЁК</h2>
        </div>
        <span class="panel-index">05</span>
      </div>

      <div class="wallet">
        <div class="wallet-main">
          <span class="wallet-label">НАЛИЧНЫЕ</span>
          <strong class="wallet-cash">${formatMoney(economy.cash, code)}</strong>
          <span class="wallet-note">только нал — взятки, чёрный рынок, без следа</span>
        </div>
        <div class="wallet-side">
          <div><span>КАРТА</span><strong>${formatMoney(economy.card, code)}</strong></div>
          <div><span>ДОЛГ</span><strong class="tone-text-${tone}">${formatMoney(economy.debt, code)}</strong></div>
          <div><span>АРЕНДА / ДЕНЬ</span><strong>${formatMoney(economy.rentPerDay, code)}</strong></div>
          <div><span>ВАЛЮТА</span><strong>${code}</strong></div>
        </div>
      </div>

      <div class="section-label">
        <span>ИМУЩЕСТВО</span>
        <span>${inventory.length.toString().padStart(2, '0')}</span>
      </div>
      <ul class="inventory">
        ${
          inventory.length
            ? inventory
                .map(
                  (item) => `
                    <li class="inventory-item">
                      <span class="inventory-kind">${esc(INVENTORY_KIND_LABEL[item.kind] ?? 'ПРОЧ')}</span>
                      <span class="inventory-label">${esc(item.label)}</span>
                      ${item.note ? `<span class="inventory-note">${esc(item.note)}</span>` : ''}
                    </li>
                  `,
                )
                .join('')
            : `<li class="empty-line">Пусто. Даже карманы не врут.</li>`
        }
      </ul>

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
                <span class="ledger-amount ${entry.amount >= 0 ? 'is-plus' : 'is-minus'}">${entry.amount >= 0 ? '+' : '−'}${formatMoney(Math.abs(entry.amount), entry.currency ?? code)}</span>
              </div>
            `,
          )
          .join('')}
      </div>
      <p class="economy-note">Долг капитализируется каждый день. Аренда не прощается. Карта светится при розыске.</p>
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
          <div><span>НАЛИЧНЫЕ</span><strong>${formatMoney(state.economy.cash, state.economy.currencyCode)}</strong></div>
          <div><span>ДОЛГ</span><strong>${formatMoney(state.economy.debt, state.economy.currencyCode)}</strong></div>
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

function esc(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}
