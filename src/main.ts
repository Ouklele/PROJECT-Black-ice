import './style.css';
import type { ActionId, GameState } from './core/types';
import { loadGame, saveGame } from './core/persistence';
import { createNewGame, dispatch } from './game/gameEngine';
import { mountUI } from './ui/dossier';

const root = document.querySelector<HTMLElement>('#app');

if (!root) {
  throw new Error('[BLACK ICE] Не найден корневой узел #app.');
}

const loaded = loadGame();
let state: GameState = loaded ?? createNewGame();

if (!loaded) {
  saveGame(state);
}

const ui = mountUI(root, {
  onAction(action: ActionId) {
    state = dispatch(state, action);
    saveGame(state);
    ui.render(state);
  },
});

ui.render(state);

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    console.info('[BLACK ICE] Досье доступно офлайн.');
  });
}
