/**
 * Handles localStorage persistence for auto-saves and manual Agni-Kund shrine saves.
 */
const SAVE_KEY = 'astra_chronicles_save_v1';

export class SaveSystem {
  static hasSave() {
    try {
      return Boolean(localStorage.getItem(SAVE_KEY));
    } catch {
      return false;
    }
  }

  static save(state) {
    try {
      const payload = {
        version: 1,
        savedAt: Date.now(),
        ...state,
      };
      localStorage.setItem(SAVE_KEY, JSON.stringify(payload));
      return true;
    } catch (err) {
      console.warn('SaveSystem: failed to persist save', err);
      return false;
    }
  }

  static load() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return null;
      return JSON.parse(raw);
    } catch (err) {
      console.warn('SaveSystem: failed to parse save', err);
      return null;
    }
  }

  static clear() {
    try {
      localStorage.removeItem(SAVE_KEY);
    } catch {
      // Ignore storage failures
    }
  }
}
