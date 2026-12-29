/**
 * Dressing Sense — Unlimited Offline IndexedDB Lookbook & Multi-Profile Store (v6.0).
 * Replaces the 5 MB localStorage ceiling so users/barbers can save 100+ HD looks offline.
 * Gracefully falls back to in-memory/localStorage if IndexedDB is blocked.
 */

const DB_NAME = 'dressing_sense_pro_db';
const DB_VER = 1;
const STORE_LOOKS = 'looks';

let dbPromise = null;

function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') { resolve(null); return; }
    try {
      const req = indexedDB.open(DB_NAME, DB_VER);
      req.onupgradeneeded = (ev) => {
        const db = ev.target.result;
        if (!db.objectStoreNames.contains(STORE_LOOKS)) {
          const st = db.createObjectStore(STORE_LOOKS, { keyPath: 'id' });
          st.createIndex('profileId', 'profileId', { unique: false });
          st.createIndex('eventBoard', 'eventBoard', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

export async function idbSaveLook(entry) {
  const db = await openDB();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_LOOKS, 'readwrite');
      tx.objectStore(STORE_LOOKS).put({
        ...entry,
        profileId: entry.profileId || 'me',
        eventBoard: entry.eventBoard || 'daily',
        createdAt: entry.createdAt || Date.now(),
      });
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function idbGetAllLooks(profileId = null) {
  const db = await openDB();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_LOOKS, 'readonly');
      const req = tx.objectStore(STORE_LOOKS).getAll();
      req.onsuccess = () => {
        const all = (req.result || []).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        resolve(profileId ? all.filter((x) => (x.profileId || 'me') === profileId) : all);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

export async function idbDeleteLook(id) {
  const db = await openDB();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_LOOKS, 'readwrite');
      tx.objectStore(STORE_LOOKS).delete(id);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function idbClearAll() {
  const db = await openDB();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_LOOKS, 'readwrite');
      tx.objectStore(STORE_LOOKS).clear();
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

/**
 * Simple duplicate/similarity guard for Lookbook entries.
 */
export function findSimilarLook(looks, styleId, shadeId, beardId) {
  return (looks || []).find((l) =>
    l.snapshot?.selectedStyleId === styleId &&
    (l.snapshot?.adjust?.shadeId || 'natural') === (shadeId || 'natural') &&
    (l.snapshot?.layers?.beardId || 'none') === (beardId || 'none')
  ) || null;
}

/**
 * Local multi-profile manager (persisted in localStorage, looks keyed in IndexedDB).
 */
const PROF_KEY = 'ds_profiles_v6';
export function getProfiles() {
  try {
    const raw = JSON.parse(localStorage.getItem(PROF_KEY) || '[]');
    if (Array.isArray(raw) && raw.length) return raw;
  } catch {}
  return [{ id: 'me', name: 'Me (Default)' }];
}

export function addProfile(name) {
  const clean = String(name || '').trim().slice(0, 28);
  if (!clean) return getProfiles();
  const list = getProfiles();
  const id = 'p-' + Date.now().toString(36);
  list.push({ id, name: clean });
  try { localStorage.setItem(PROF_KEY, JSON.stringify(list)); } catch {}
  return list;
}
