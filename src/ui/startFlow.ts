/**
 * PROJECT: BLACK ICE — стартовое меню и конструктор персонажа.
 *
 * Экран живёт поверх игры и не знает о её состоянии: он собирает `NewGameSetup`
 * и отдаёт его наружу одним колбэком.
 */

import { CHARACTER_CREATION } from '../data/characterCreation';
import type { Archetype, Origin } from '../data/characterCreation';
import { START_MENU } from '../data/startMenu';
import { NPC_TRAITS } from '../data/npcTraits';
import type { NewGameSetup } from '../core/types';

export interface StartFlowOptions {
  hasSave: boolean;
  onStart: (setup: NewGameSetup) => void;
  onContinue: () => void;
}

export interface StartFlowHandle {
  destroy(): void;
}

type Screen = 'menu' | 'creation';

interface Draft {
  screen: Screen;
  step: number;
  originId: string;
  archetypeId: string;
  name: string;
  alias: string;
  age: string;
  district: string;
  traitIds: string[];
  flawId: string;
  answers: Record<string, string>;
  customHook: string;
}

const TRAIT_NAMES = new Map(NPC_TRAITS.map((trait) => [trait.id, trait.name]));
const FLAW_NAMES = new Map(NPC_TRAITS.map((trait) => [trait.id, trait.name]));

const STEP_TITLES = ['ПРОШЛОЕ', 'РОЛЬ', 'ИМЯ И РАЙОН', 'ЧЕРТЫ И ИЗЪЯН'];

function traitLabel(map: Map<string, string>, id: string): string {
  return map.get(id) ?? id.replace(/[-_]+/g, ' ');
}

function shortQuestion(prompt: string): string {
  return prompt.length > 42 ? `${prompt.slice(0, 42).trim()}…` : prompt;
}

function esc(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

/** Старые суммы в «долларах» конструктора переводим в рубли: ×10, без правки данных. */
function legacyToRubles(value: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    return 0;
  }
  return value >= 1000 ? Math.round(value) : Math.round(value * 10);
}

function moneyText(value: number): string {
  return `${legacyToRubles(value).toLocaleString('ru-RU')} ₽`;
}

export function mountStartFlow(options: StartFlowOptions): StartFlowHandle {
  const host = document.createElement('div');
  host.className = 'start-flow';
  document.body.append(host);

  const draft: Draft = {
    screen: 'menu',
    step: 0,
    originId: CHARACTER_CREATION.origins[0]?.id ?? '',
    archetypeId: CHARACTER_CREATION.archetypes[0]?.id ?? '',
    name: '',
    alias: '',
    age: '29',
    district: CHARACTER_CREATION.namePool.districts[0] ?? 'Порт',
    traitIds: [...(CHARACTER_CREATION.archetypes[0]?.defaultTraitIds ?? [])].slice(0, 4),
    flawId: CHARACTER_CREATION.archetypes[0]?.defaultFlawId ?? CHARACTER_CREATION.flawIds[0] ?? '',
    answers: {},
    customHook: '',
  };

  const origin = (): Origin =>
    CHARACTER_CREATION.origins.find((item) => item.id === draft.originId) ?? CHARACTER_CREATION.origins[0]!;
  const archetype = (): Archetype =>
    CHARACTER_CREATION.archetypes.find((item) => item.id === draft.archetypeId) ?? CHARACTER_CREATION.archetypes[0]!;

  function renderMenu(): string {
    return `
      <div class="start-screen">
        <div class="start-grain" aria-hidden="true"></div>
        <div class="start-card">
          <p class="start-version">${esc(START_MENU.versionLabel)}</p>
          <h1 class="start-title">${esc(START_MENU.title)}</h1>
          <p class="start-subtitle">${esc(START_MENU.subtitle)}</p>
          <p class="start-tagline">${esc(START_MENU.tagline)}</p>

          <div class="start-prologue">
            ${START_MENU.prologue
              .map(
                (paragraph) =>
                  `<p class="${paragraph.emphasis ? 'is-emphasis' : ''}">${esc(paragraph.text)}</p>`,
              )
              .join('')}
          </div>

          <div class="start-actions">
            <button class="start-action is-primary" type="button" data-start="new">
              <span>${esc(START_MENU.actions.find((action) => action.id === 'new-game')?.label ?? 'Новая игра')}</span>
              <small>${esc(START_MENU.actions.find((action) => action.id === 'new-game')?.hint ?? '')}</small>
            </button>
            <button class="start-action" type="button" data-start="continue" ${options.hasSave ? '' : 'disabled'}>
              <span>Продолжить</span>
              <small>${options.hasSave ? 'Вернуться к последнему сохранённому ходу.' : 'Сохранения пока нет.'}</small>
            </button>
          </div>

          <details class="start-details">
            <summary>Как это работает</summary>
            <ul>
              ${START_MENU.controlsHint.map((line) => `<li>${esc(line)}</li>`).join('')}
            </ul>
            <p>${esc(START_MENU.warning)}</p>
          </details>
        </div>
      </div>
    `;
  }

  function renderOriginStep(): string {
    return `
      <div class="step-grid">
        ${CHARACTER_CREATION.origins
          .map(
            (item) => `
              <button class="step-card ${item.id === draft.originId ? 'is-selected' : ''}" type="button" data-origin="${item.id}">
                <span class="step-card-title">${esc(item.label)}</span>
                <span class="step-card-text">${esc(item.summary)}</span>
                <span class="step-card-meta">${moneyText(item.startingCash)} нал · долг ${moneyText(item.startingDebt)}</span>
                <span class="step-card-hook">${esc(item.hook)}</span>
              </button>
            `,
          )
          .join('')}
      </div>
    `;
  }

  function renderArchetypeStep(): string {
    return `
      <div class="step-grid">
        ${CHARACTER_CREATION.archetypes
          .map(
            (item) => `
              <button class="step-card ${item.id === draft.archetypeId ? 'is-selected' : ''}" type="button" data-archetype="${item.id}">
                <span class="step-card-title">${esc(item.label)}</span>
                <span class="step-card-text">${esc(item.summary)}</span>
                <span class="step-card-meta">СИЛЬНО: ${esc(item.strengths.join(' · '))}</span>
                <span class="step-card-hook">СЛАБО: ${esc(item.weaknesses.join(' · '))}</span>
              </button>
            `,
          )
          .join('')}
      </div>
    `;
  }

  function renderIdentityStep(): string {
    const originItem = origin();
    return `
      <div class="step-form">
        <label class="step-field">
          <span>Имя в документах</span>
          <input type="text" data-field="name" maxlength="40" value="${esc(draft.name)}" placeholder="Например, Виктор Соколов" />
        </label>
        <label class="step-field">
          <span>Кличка на улице</span>
          <input type="text" data-field="alias" maxlength="32" value="${esc(draft.alias)}" placeholder="Например, Стекло" />
        </label>
        <label class="step-field">
          <span>Возраст</span>
          <input type="number" data-field="age" min="18" max="70" value="${esc(draft.age)}" />
        </label>
        <label class="step-field">
          <span>Район</span>
          <select data-field="district">
            ${CHARACTER_CREATION.namePool.districts
              .map(
                (district) =>
                  `<option value="${esc(district)}" ${district === draft.district ? 'selected' : ''}>${esc(district)}</option>`,
              )
              .join('')}
          </select>
        </label>
        <p class="step-note">Прошлое: ${esc(originItem.label)}. ${esc(originItem.hook)}</p>
      </div>
    `;
  }

  function renderFinalStep(): string {
    const archetypeItem = archetype();
    const traitPool = [...new Set([...archetypeItem.defaultTraitIds, ...CHARACTER_CREATION.traitIds])].slice(0, 20);
    return `
      <div class="step-form">
        <div class="step-block">
          <span class="step-block-title">Черты (2–4)</span>
          <div class="chip-row">
            ${traitPool
              .map(
                (id) => `
                  <button class="chip ${draft.traitIds.includes(id) ? 'is-selected' : ''}" type="button" data-trait="${id}">
                    ${esc(traitLabel(TRAIT_NAMES, id))}
                  </button>
                `,
              )
              .join('')}
          </div>
        </div>

        <div class="step-block">
          <span class="step-block-title">Изъян (ровно один)</span>
          <div class="chip-row">
            ${CHARACTER_CREATION.flawIds
              .map(
                (id) => `
                  <button class="chip chip-flaw ${draft.flawId === id ? 'is-selected' : ''}" type="button" data-flaw="${id}">
                    ${esc(traitLabel(FLAW_NAMES, id))}
                  </button>
                `,
              )
              .join('')}
          </div>
        </div>

        ${CHARACTER_CREATION.questions
          .map(
            (question) => `
              <label class="step-field">
                <span>${esc(shortQuestion(question.prompt))}</span>
                <select data-answer="${question.id}">
                  <option value="">— не отвечать —</option>
                  ${question.answers
                    .map(
                      (answer) =>
                        `<option value="${answer.id}" ${draft.answers[question.id] === answer.id ? 'selected' : ''}>${esc(answer.label)}</option>`,
                    )
                    .join('')}
                </select>
              </label>
            `,
          )
          .join('')}

        <label class="step-field">
          <span>Свой крючок для режиссёра</span>
          <input type="text" data-field="customHook" maxlength="160" value="${esc(draft.customHook)}" placeholder="Одна деталь, за которую зацепится город" />
        </label>

        <div class="step-review">
          <p><span>КТО</span> ${esc(draft.name || 'без имени')} ${draft.alias ? `«${esc(draft.alias)}»` : ''}, ${esc(draft.age)}</p>
          <p><span>ГДЕ</span> ${esc(draft.district)} · ${esc(origin().label)}</p>
          <p><span>РОЛЬ</span> ${esc(archetypeItem.label)}</p>
          <p><span>КОШЕЛЁК</span> ${moneyText(origin().startingCash)} нал · долг ${moneyText(origin().startingDebt)}</p>
        </div>
      </div>
    `;
  }

  function renderCreation(): string {
    const body =
      draft.step === 0
        ? renderOriginStep()
        : draft.step === 1
          ? renderArchetypeStep()
          : draft.step === 2
            ? renderIdentityStep()
            : renderFinalStep();
    const last = draft.step >= STEP_TITLES.length - 1;

    return `
      <div class="start-screen">
        <div class="start-grain" aria-hidden="true"></div>
        <div class="start-card is-wide">
          <div class="creation-head">
            <p class="start-version">ДОСЬЕ / ШАГ ${draft.step + 1} ИЗ ${STEP_TITLES.length}</p>
            <h2 class="start-title is-small">${esc(STEP_TITLES[draft.step] ?? '')}</h2>
            <p class="start-subtitle">${esc(CHARACTER_CREATION.steps[draft.step]?.description ?? '')}</p>
          </div>

          <div class="step-progress">
            ${STEP_TITLES.map(
              (title, index) =>
                `<span class="${index === draft.step ? 'is-current' : index < draft.step ? 'is-done' : ''}">${esc(title)}</span>`,
            ).join('')}
          </div>

          <div class="step-body">${body}</div>

          <div class="creation-nav">
            <button class="start-action" type="button" data-nav="back">${draft.step === 0 ? 'В МЕНЮ' : 'НАЗАД'}</button>
            <button class="start-action is-primary" type="button" data-nav="${last ? 'start' : 'next'}">
              ${last ? 'ОТКРЫТЬ ДОСЬЕ' : 'ДАЛЬШЕ'}
            </button>
          </div>
        </div>
      </div>
    `;
  }

  function render(): void {
    host.innerHTML = draft.screen === 'menu' ? renderMenu() : renderCreation();
  }

  function buildSetup(): NewGameSetup {
    const originItem = origin();
    const archetypeItem = archetype();
    const bioNotes: string[] = [originItem.summary, originItem.hook];

    for (const question of CHARACTER_CREATION.questions) {
      const answerId = draft.answers[question.id];
      const answer = question.answers.find((item) => item.id === answerId);
      if (answer) {
        bioNotes.push(answer.gmHook);
      }
    }
    if (draft.customHook.trim()) {
      bioNotes.push(draft.customHook.trim());
    }

    const traits = draft.traitIds
      .map((id) => traitLabel(TRAIT_NAMES, id))
      .concat(draft.flawId ? [traitLabel(FLAW_NAMES, draft.flawId)] : []);

    return {
      name: draft.name.trim() || undefined,
      alias: draft.alias.trim() || undefined,
      age: Number.parseInt(draft.age, 10) || undefined,
      origin: originItem.label,
      district: draft.district,
      archetype: archetypeItem.label,
      bioNotes,
      traits,
      startingCash: legacyToRubles(originItem.startingCash),
      startingDebt: legacyToRubles(originItem.startingDebt),
    };
  }

  host.addEventListener('click', (event) => {
    const target = event.target;
    if (!(target instanceof Element)) {
      return;
    }

    const startButton = target.closest<HTMLElement>('[data-start]');
    if (startButton) {
      if (startButton.dataset.start === 'new') {
        draft.screen = 'creation';
        draft.step = 0;
        render();
      } else if (startButton.dataset.start === 'continue') {
        options.onContinue();
        destroy();
      }
      return;
    }

    const originButton = target.closest<HTMLElement>('[data-origin]');
    if (originButton?.dataset.origin) {
      draft.originId = originButton.dataset.origin;
      render();
      return;
    }

    const archetypeButton = target.closest<HTMLElement>('[data-archetype]');
    if (archetypeButton?.dataset.archetype) {
      draft.archetypeId = archetypeButton.dataset.archetype;
      draft.traitIds = [...(archetype().defaultTraitIds ?? [])].slice(0, 4);
      draft.flawId = archetype().defaultFlawId ?? CHARACTER_CREATION.flawIds[0] ?? '';
      render();
      return;
    }

    const traitButton = target.closest<HTMLElement>('[data-trait]');
    if (traitButton?.dataset.trait) {
      const id = traitButton.dataset.trait;
      if (draft.traitIds.includes(id)) {
        draft.traitIds = draft.traitIds.filter((item) => item !== id);
      } else if (draft.traitIds.length < 4) {
        draft.traitIds = [...draft.traitIds, id];
      }
      render();
      return;
    }

    const flawButton = target.closest<HTMLElement>('[data-flaw]');
    if (flawButton?.dataset.flaw) {
      draft.flawId = flawButton.dataset.flaw;
      render();
      return;
    }

    const navButton = target.closest<HTMLElement>('[data-nav]');
    if (navButton) {
      const nav = navButton.dataset.nav;
      if (nav === 'back') {
        if (draft.step === 0) {
          draft.screen = 'menu';
        } else {
          draft.step -= 1;
        }
        render();
      } else if (nav === 'next') {
        draft.step = Math.min(STEP_TITLES.length - 1, draft.step + 1);
        render();
      } else if (nav === 'start') {
        options.onStart(buildSetup());
        destroy();
      }
    }
  });

  host.addEventListener('input', (event) => {
    const target = event.target;
    if (!(target instanceof HTMLInputElement)) {
      return;
    }
    const field = target.dataset.field;
    if (field === 'name') {
      draft.name = target.value;
    } else if (field === 'alias') {
      draft.alias = target.value;
    } else if (field === 'age') {
      draft.age = target.value;
    } else if (field === 'customHook') {
      draft.customHook = target.value;
    }
  });

  host.addEventListener('change', (event) => {
    const target = event.target;
    if (target instanceof HTMLSelectElement) {
      if (target.dataset.field === 'district') {
        draft.district = target.value;
      } else if (target.dataset.answer) {
        draft.answers[target.dataset.answer] = target.value;
      }
    }
  });

  host.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && draft.screen === 'creation') {
      draft.screen = 'menu';
      render();
    }
  });

  function destroy(): void {
    host.remove();
  }

  render();
  return { destroy };
}
