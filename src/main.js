import { GameEngine } from './engine/GameEngine.js';

window.addEventListener('DOMContentLoaded', () => {
  const canvas = document.getElementById('game-canvas');
  const engine = new GameEngine(canvas);
  // Expose for debugging/inspection if needed
  window.__ASTRA_ENGINE__ = engine;
});
