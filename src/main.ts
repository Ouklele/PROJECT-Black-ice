import './style.css';
import type { ActionId, GameState } from './core/types';
import { loadGame, saveGame } from './core/persistence';
import { createNewGame, dispatch } from './game/gameEngine';
import { mountUI } from './ui/dossier';
import type { AiUiState } from './ui/dossier';
import { NoirAudioEngine } from './audio/noirAudio';
import { loadAiSettings, runFreeAction, saveAiSettings, testAiConnection } from './ai/gameMaster';

const root = document.querySelector<HTMLElement>('#app');

if (!root) {
  throw new Error('[BLACK ICE] Не найден корневой узел #app.');
}

const loaded = loadGame();
let state: GameState = loaded ?? createNewGame();

if (!loaded) {
  saveGame(state);
}

const audio = new NoirAudioEngine(0.55);
const ai: AiUiState = {
  settings: loadAiSettings(),
  busy: false,
};

function syncAtmosphere(): void {
  audio.startAmbient(state.weather.kind);
}

const ui = mountUI(root, {
  ai,
  onAction(action: ActionId) {
    audio.playSfx('click');
    state = dispatch(state, action);
    saveGame(state);
    syncAtmosphere();
    ui.render(state);
  },
  onFreeAction(text: string) {
    if (ai.busy || state.status !== 'active') {
      return;
    }
    ai.busy = true;
    audio.playSfx('click');
    ui.render(state);

    void runFreeAction(state, text, ai.settings).then((result) => {
      state = result.state;
      if (result.source === 'fallback' && result.note) {
        console.warn('[BLACK ICE] AI GM fallback:', result.note);
      }
      audio.playSfx(result.source === 'ai' ? 'click' : 'police_radio');
      ai.busy = false;
      saveGame(state);
      syncAtmosphere();
      ui.render(state);
    });
  },
  onSaveAiSettings(settings) {
    ai.settings = settings;
    saveAiSettings(settings);
    ui.render(state);
  },
  onTestAi(settings) {
    return testAiConnection(settings);
  },
});

ui.render(state);

// Браузеры блокируют звук до первого жеста: будим контекст и запускаем эмбиент.
window.addEventListener(
  'pointerdown',
  () => {
    syncAtmosphere();
  },
  { once: true },
);

window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') {
    const modal = root.querySelector<HTMLElement>('[data-ai-modal]');
    if (modal) {
      modal.hidden = true;
    }
  }
});

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    console.info('[BLACK ICE] Досье доступно офлайн.');
  });
}
