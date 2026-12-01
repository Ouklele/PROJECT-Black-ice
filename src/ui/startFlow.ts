/**
 * PROJECT: BLACK ICE вЂ” СЃС‚Р°СЂС‚РѕРІРѕРµ РјРµРЅСЋ Рё РєРѕРЅСЃС‚СЂСѓРєС‚РѕСЂ РїРµСЂСЃРѕРЅР°Р¶Р°.
 *
 * Р­РєСЂР°РЅ Р¶РёРІС‘С‚ РїРѕРІРµСЂС… РёРіСЂС‹ Рё РЅРµ Р·РЅР°РµС‚ Рѕ РµС‘ СЃРѕСЃС‚РѕСЏРЅРёРё: РѕРЅ СЃРѕР±РёСЂР°РµС‚ `NewGameSetup`
 * Рё РѕС‚РґР°С‘С‚ РµРіРѕ РЅР°СЂСѓР¶Сѓ РѕРґРЅРёРј РєРѕР»Р±СЌРєРѕРј.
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

function traitLabel(map: Map<string, string>, id: string): string {
  return map.get(id) ?? id.replace(/[-_]+/g, ' ');
}

const STEP_TITLES = ['РџР РћРЁР›РћР•', 'Р РћР›Р¬', 'РРњРЇ Р Р РђР™РћРќ', 'Р§Р•Р РўР« Р РР—РЄРЇРќ'];

function shortQuestion(prompt: string): string {
  return prompt.length > 42 ? `${prompt.slice(0, 42).trim()}вЂ¦` : prompt;
}

function esc(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

/** РЎС‚Р°СЂС‹Рµ СЃСѓРјРјС‹ РІ В«РґРѕР»Р»Р°СЂР°С…В» РєРѕРЅСЃС‚СЂСѓРєС‚РѕСЂР° РїРµСЂРµРІРѕРґРёРј РІ СЂСѓР±Р»Рё: Г—10, Р±РµР· РїСЂР°РІРєРё РґР°РЅРЅС‹С…. */
function legacyToRubles(value: number): number {
  if (!Number.isFinite(value) || value <= 0) {
    return 0;
  }
  return value >= 1000 ? Math.round(value) : Math.round(value * 10);
}

function moneyText(value: number): string {
  return `${legacyToRubles(value).toLocaleString('ru-RU')} в‚Ѕ`;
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
    district: CHARACTER_CREATION.namePool.districts[0] ?? 'РџРѕСЂС‚',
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
              <span>${esc(START_MENU.actions.find((action) => action.id === 'new-game')?.label ?? 'РќРѕРІР°СЏ РёРіСЂР°')}</span>
              <small>${esc(START_MENU.actions.find((action) => action.id === 'new-game')?.hint ?? '')}</small>
            </button>
            <button class="start-action" type="button" data-start="continue" ${options.hasSave ? '' : 'disabled'}>
              <span>РџСЂРѕРґРѕР»Р¶РёС‚СЊ</span>
              <small>${options.hasSave ? 'Р’РµСЂРЅСѓС‚СЊСЃСЏ Рє РїРѕСЃР»РµРґРЅРµРјСѓ СЃРѕС…СЂР°РЅС‘РЅРЅРѕРјСѓ С…РѕРґСѓ.' : 'РЎРѕС…СЂР°РЅРµРЅРёСЏ РїРѕРєР° РЅРµС‚.'}</small>
            </button>
          </div>

          <details class="start-details">
            <summary>РљР°Рє СЌС‚Рѕ СЂР°Р±РѕС‚Р°РµС‚</summary>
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
                <span class="step-card-meta">${moneyText(item.startingCash)} РЅР°Р» В· РґРѕР»Рі ${moneyText(item.startingDebt)}</span>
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
                <span class="step-card-meta">РЎРР›Р¬РќРћ: ${esc(item.strengths.join(' В· '))}</span>
                <span class="step-card-hook">РЎР›РђР‘Рћ: ${esc(item.weaknesses.join(' В· '))}</span>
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
          <span>РРјСЏ РІ РґРѕРєСѓРјРµРЅС‚Р°С…</span>
          <input type="text" data-field="name" maxlength="40" value="${esc(draft.name)}" placeholder="РќР°РїСЂРёРјРµСЂ, Р’РёРєС‚РѕСЂ РЎРѕРєРѕР»РѕРІ" />
        </label>
        <label class="step-field">
          <span>РљР»РёС‡РєР° РЅР° СѓР»РёС†Рµ</span>
          <input type="text" data-field="alias" maxlength="32" value="${esc(draft.alias)}" placeholder="РќР°РїСЂРёРјРµСЂ, РЎС‚РµРєР»Рѕ" />
        </label>
        <label class="step-field">
          <span>Р’РѕР·СЂР°СЃС‚</span>
          <input type="number" data-field="age" min="18" max="70" value="${esc(draft.age)}" />
        </label>
        <label class="step-field">
          <span>Р Р°Р№РѕРЅ</span>
          <select data-field="district">
            ${CHARACTER_CREATION.namePool.districts
              .map(
                (district) =>
                  `<option value="${esc(district)}" ${district === draft.district ? 'selected' : ''}>${esc(district)}</option>`,
              )
              .join('')}
          </select>
        </label>
        <p class="step-note">РџСЂРѕС€Р»РѕРµ: ${esc(originItem.label)}. ${esc(originItem.hook)}</p>
      </div>
    `;
  }

  function renderFinalStep(): string {
    const archetypeItem = archetype();
    const traitPool = [...new Set([...archetypeItem.defaultTraitIds, ...CHARACTER_CREATION.traitIds])].slice(0, 20);
    return `
      <div class="step-form">
        <div class="step-block">
          <span class="step-block-title">Р§РµСЂС‚С‹ (2вЂ“4)</span>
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
          <span class="step-block-title">РР·СЉСЏРЅ (СЂРѕРІРЅРѕ РѕРґРёРЅ)</span>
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
                  <option value="">вЂ” РЅРµ РѕС‚РІРµС‡Р°С‚СЊ вЂ”</option>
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
          <span>РЎРІРѕР№ РєСЂСЋС‡РѕРє РґР»СЏ СЂРµР¶РёСЃСЃС‘СЂР°</span>
          <input type="text" data-field="customHook" maxlength="160" value="${esc(draft.customHook)}" placeholder="РћРґРЅР° РґРµС‚Р°Р»СЊ, Р·Р° РєРѕС‚РѕСЂСѓСЋ Р·Р°С†РµРїРёС‚СЃСЏ РіРѕСЂРѕРґ" />
        </label>

        <div class="step-review">
          <p><span>РљРўРћ</span> ${esc(draft.name || 'Р±РµР· РёРјРµРЅРё')} ${draft.alias ? `В«${esc(draft.alias)}В»` : ''}, ${esc(draft.age)}</p>
          <p><span>Р“Р”Р•</span> ${esc(draft.district)} В· ${esc(origin().label)}</p>
          <p><span>Р РћР›Р¬</span> ${esc(archetypeItem.label)}</p>
          <p><span>РљРћРЁР•Р›РЃРљ</span> ${moneyText(origin().startingCash)} РЅР°Р» В· РґРѕР»Рі ${moneyText(origin().startingDebt)}</p>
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
            <p class="start-version">Р”РћРЎР¬Р• / РЁРђР“ ${draft.step + 1} РР— ${STEP_TITLES.length}</p>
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
            <button class="start-action" type="button" data-nav="back">${draft.step === 0 ? 'Р’ РњР•РќР®' : 'РќРђР—РђР”'}</button>
            <button class="start-action is-primary" type="button" data-nav="${last ? 'start' : 'next'}">
              ${last ? 'РћРўРљР Р«РўР¬ Р”РћРЎР¬Р•' : 'Р”РђР›Р¬РЁР•'}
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

