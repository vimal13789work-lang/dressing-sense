const KEYS = {
  lookbook: 'ds_lookbook_v2',
  favorites: 'ds_favorites_v2',
  recent: 'ds_recent_v2',
  prefs: 'ds_prefs_v2',
  customColors: 'ds_custom_colors_v2',
};

function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJSON(key, val) {
  try {
    localStorage.setItem(key, JSON.stringify(val));
    return true;
  } catch {
    return false;
  }
}

export const storage = {
  getLookbook: () => readJSON(KEYS.lookbook, []),
  saveLookbook: (list) => writeJSON(KEYS.lookbook, list.slice(0, 40)),

  getFavorites: () => new Set(readJSON(KEYS.favorites, [])),
  saveFavorites: (set) => writeJSON(KEYS.favorites, Array.from(set)),

  getRecent: () => readJSON(KEYS.recent, []),
  pushRecent: (styleId) => {
    const prev = readJSON(KEYS.recent, []).filter((id) => id !== styleId);
    const next = [styleId, ...prev].slice(0, 10);
    writeJSON(KEYS.recent, next);
    return next;
  },

  getPrefs: () => ({
    theme: 'light',
    lang: 'en',
    density: 'normal',
    watermark: false,
    exportFormat: 'png',
    exportScale: 1,
    exportQuality: 92,
    tourSeen: false,
    ...readJSON(KEYS.prefs, {}),
  }),
  savePrefs: (prefs) => writeJSON(KEYS.prefs, prefs),

  getCustomColors: () => readJSON(KEYS.customColors, []),
  addCustomColor: (hex) => {
    const prev = readJSON(KEYS.customColors, []).filter((c) => c !== hex);
    const next = [hex, ...prev].slice(0, 8);
    writeJSON(KEYS.customColors, next);
    return next;
  },

  exportAll() {
    return JSON.stringify(
      {
        app: 'dressing-sense',
        version: 2,
        exportedAt: new Date().toISOString(),
        lookbook: this.getLookbook(),
        favorites: Array.from(this.getFavorites()),
        recent: this.getRecent(),
        prefs: this.getPrefs(),
        customColors: this.getCustomColors(),
      },
      null,
      2
    );
  },

  importAll(jsonStr) {
    const data = JSON.parse(jsonStr);
    if (data.lookbook && Array.isArray(data.lookbook)) this.saveLookbook(data.lookbook);
    if (data.favorites && Array.isArray(data.favorites)) writeJSON(KEYS.favorites, data.favorites);
    if (data.recent && Array.isArray(data.recent)) writeJSON(KEYS.recent, data.recent);
    if (data.prefs && typeof data.prefs === 'object') this.savePrefs({ ...this.getPrefs(), ...data.prefs });
    if (data.customColors && Array.isArray(data.customColors)) writeJSON(KEYS.customColors, data.customColors);
    return true;
  },

  clearAll() {
    Object.values(KEYS).forEach((k) => {
      try {
        localStorage.removeItem(k);
      } catch {}
    });
  },
};

export class HistoryStack {
  constructor(limit = 40) {
    this.limit = limit;
    this.past = [];
    this.future = [];
  }

  push(snapshot) {
    const serialized = JSON.stringify(snapshot);
    if (this.past.length && this.past[this.past.length - 1] === serialized) return;
    this.past.push(serialized);
    if (this.past.length > this.limit) this.past.shift();
    this.future = [];
  }

  undo(current) {
    if (!this.past.length) return null;
    this.future.push(JSON.stringify(current));
    return JSON.parse(this.past.pop());
  }

  redo(current) {
    if (!this.future.length) return null;
    this.past.push(JSON.stringify(current));
    return JSON.parse(this.future.pop());
  }

  canUndo() {
    return this.past.length > 0;
  }

  canRedo() {
    return this.future.length > 0;
  }
}
