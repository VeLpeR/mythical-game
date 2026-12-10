/**
 * Handles localStorage persistence for auto-saves and manual Agni-Kund shrine saves.
 */
const SAVE_KEY = 'astra_chronicles_save_v1';
const SLOT_KEYS = {
  1: SAVE_KEY,
  2: 'astra_chronicles_save_slot_2',
  3: 'astra_chronicles_save_slot_3',
};

export class SaveSystem {
  static _key(slot = 1) {
    return SLOT_KEYS[slot] || SAVE_KEY;
  }

  static hasSave(slot = 1) {
    try {
      return Boolean(localStorage.getItem(this._key(slot)));
    } catch {
      return false;
    }
  }

  static save(state, slot = 1) {
    try {
      const payload = {
        version: 1,
        slot,
        savedAt: Date.now(),
        ...state,
      };
      localStorage.setItem(this._key(slot), JSON.stringify(payload));
      return true;
    } catch (err) {
      console.warn('SaveSystem: failed to persist save', err);
      return false;
    }
  }

  static load(slot = 1) {
    try {
      const raw = localStorage.getItem(this._key(slot));
      if (!raw) return null;
      return JSON.parse(raw);
    } catch (err) {
      console.warn('SaveSystem: failed to parse save', err);
      return null;
    }
  }

  static getSlotSummary(slot = 1) {
    const data = this.load(slot);
    if (!data) return null;
    return {
      slot,
      savedAt: data.savedAt || 0,
      storyAct: data.quests?.storyAct || 1,
      dharma: data.player?.dharma ?? 0,
      weapon: data.player?.activeWeapon || 'khadga',
    };
  }

  static exportJson(slot = 1) {
    const raw = localStorage.getItem(this._key(slot));
    return raw || null;
  }

  static importJson(jsonText, slot = 1) {
    try {
      const parsed = JSON.parse(jsonText);
      if (!parsed || typeof parsed !== 'object' || !parsed.player) return false;
      parsed.version = 1;
      parsed.slot = slot;
      parsed.savedAt = Date.now();
      localStorage.setItem(this._key(slot), JSON.stringify(parsed));
      return true;
    } catch {
      return false;
    }
  }

  static clear(slot = 1) {
    try {
      localStorage.removeItem(this._key(slot));
    } catch {
      // Ignore storage failures
    }
  }
}
