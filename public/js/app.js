import {
  HAIRSTYLE_CATALOG, COLOR_SHADES, OMBRE_PRESETS, BEARD_STYLES, EYEWEAR_STYLES,
  LENS_TINTS, ACCESSORIES, PHOTO_FILTERS, LOOK_PRESETS, FACE_SHAPES,
} from './catalog.js';
import { analyzeFaceOffline } from './offline-cv.js';
import { initMediaPipe, isMediaPipeReady, enrichAnalysisWithMediaPipe } from './mediapipe-engine.js';
import { StudioRenderer } from './renderer.js';
import { OfflineHead3D } from './head3d.js';
import { loadCanonicalFaceOBJ } from './cad-head-engine.js';
import { classifyFaceView, classifyVideoAngleBucket, scoreLivePartCandidates, analyzePhotoFor3DAttach } from './face-part-mapper.js';
import { runRecommendationEngine, aggregateScanProfiles } from './recommendation-engine.js';
import { AUTO_CATEGORIES, AUTO_OCCASIONS, AUTO_FEATURES, computeAutoPilot } from './auto-studio.js';
import { initProSuite } from './pro-ui.js';
import { I18N } from './i18n.js';
import { storage, HistoryStack } from './storage.js';

const ASSET_VER = 'v4';
const renderer = new StudioRenderer();
const head3d = new OfflineHead3D();
const history = new HistoryStack(40);
const prefs = storage.getPrefs();

const state = {
  lang: prefs.lang || 'en',
  theme: prefs.theme || 'light',
  density: prefs.density || 'normal',
  activeNav: 'styles',
  filter: 'best',
  search: '',
  lengthFilter: 'all',
  occasionFilter: 'all',
  sortBy: 'match',
  demoKey: 'man',
  preferredGender: 'men',
  overlayMeta: {},
  hairImages: new Map(),
  baseImage: null,
  analysis: null,
  selectedStyleId: 'textured-quiff',
  favorites: storage.getFavorites(),
  recent: storage.getRecent(),
  lookbook: storage.getLookbook(),
  quadSlots: ['textured-quiff', 'classic-sidepart', 'slick-back', 'pompadour-fade'],
  compareMode: 'single',
  splitRatio: 0.5,
  peekOriginal: false,
  mode3d: false,
  hairOn3D: false,
  spin3dTimer: null,
  scanCancelled: false,
  scanPrepTimer: null,
  voiceGuide: (() => { try { return localStorage.getItem('ds_voice_guide') !== '0'; } catch { return true; } })(),
  autoSaveScan: (() => { try { return localStorage.getItem('ds_auto_save_scan') !== '0'; } catch { return true; } })(),
  camAutoSnap: (() => { try { return localStorage.getItem('ds_cam_auto_snap') !== '0'; } catch { return true; } })(),
  autoOccasion: 'auto',
  autoEnabledCats: (() => { try { return JSON.parse(localStorage.getItem('ds_auto_cats') || '{}'); } catch { return {}; } })(),
  lastAutoSummary: null,
  scanTab: 'clips',
  scanMode: (() => { try { return localStorage.getItem('ds_scan_mode') === 'quick5' ? 'quick5' : 'full8'; } catch { return 'full8'; } })(),
  scanFacing: 'user',
  clipDurationSec: 3,
  activeAngleIdx: 0,
  clipSlots: new Array(8).fill(null),
  countdownTimer: null,
  lockHair: false,
  brushActive: false,
  brushMode: 'erase',
  brushSize: 28,
  brushSoft: 65,
  starRating: 5,
  watermark: prefs.watermark || false,
  exportFormat: prefs.exportFormat || 'png',
  exportScale: prefs.exportScale || 1,
  exportQuality: prefs.exportQuality || 92,
  adjust: {
    scale: 100, offsetX: 0, offsetY: 0, stretchX: 100, stretchY: 100,
    tilt: 0, yaw: 0, pitch: 0, flipH: false, opacity: 97,
    shadeId: 'natural', customHex: '#6c3b23', tintStrength: 0,
    ombreEnabled: false, tipHex: '#b6894b', ombreSplit: 56, ombreStrength: 58,
    glossSheen: 0, hairBrightness: 100, hairContrast: 100, hairSaturation: 100,
    hueShift: 0, rootShadow: 22, hairSoftness: 25,
  },
  layers: {
    showHair: true, showBeard: true, showEyewear: true, showAccessory: true,
    beardId: 'none', beardSyncHair: true, beardColor: '#211c18', beardScale: 100, beardY: 0, beardOpacity: 80,
    eyewearId: 'none', lensTint: 'clear', eyewearScale: 100, eyewearY: 0, eyewearTilt: 0, eyewearOpacity: 96,
    accessoryId: 'none',
  },
  photo: {
    filterId: 'original', brightness: 100, contrast: 100, exposure: 0,
    warmth: 0, saturation: 100, vignette: 0, bokeh: 0, rotateDeg: 0, mirror: false, zoom: 100,
  },
  guides: { mesh: false, golden: false, thirds: false, symmetry: false, anchor: false },
  scanFrames: [],
  scanIndex: 0,
  turntableTimer: null,
  cameraStream: null,
  cameraFacing: 'user',
  scanStream: null,
  activePointers: new Map(),
  pinchStart: null,
  lastTapAt: 0,
  isDraggingSplit: false,
  isPainting: false,
};

const $ = (id) => document.getElementById(id);
const canvas = $('studioCanvas');
const canvasShell = $('canvasShell');
let toastTimer = null;

function t(k) { return I18N[state.lang]?.[k] || I18N.en[k] || k; }
function haptic(ms = 10) { try { navigator.vibrate?.(ms); } catch {} }
function showToast(msg) {
  const node = $('toast');
  node.textContent = msg;
  node.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { node.hidden = true; }, 2500);
}
function showStageError(msg = '') {
  const box = $('stageError');
  box.textContent = msg;
  box.hidden = !msg;
}
function setStatus(txt) { $('statusText').textContent = txt; }

function getSnapshot() {
  return {
    selectedStyleId: state.selectedStyleId,
    adjust: { ...state.adjust },
    layers: { ...state.layers },
    photo: { ...state.photo },
  };
}
function pushHistory() {
  history.push(getSnapshot());
  $('btnUndo').disabled = !history.canUndo();
  $('btnRedo').disabled = !history.canRedo();
}
function applySnapshot(snap) {
  if (!snap) return;
  state.selectedStyleId = snap.selectedStyleId;
  Object.assign(state.adjust, snap.adjust);
  Object.assign(state.layers, snap.layers);
  Object.assign(state.photo, snap.photo);
  syncAllUI();
  renderCanvas();
  $('btnUndo').disabled = !history.canUndo();
  $('btnRedo').disabled = !history.canRedo();
}

function getActiveStyle() {
  return HAIRSTYLE_CATALOG.find((s) => s.id === state.selectedStyleId) || HAIRSTYLE_CATALOG[0];
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function scoreStylesForShape(shapeKey, preferredGender = null) {
  const analysis = state.analysis || { shape: shapeKey || 'oval' };
  return runRecommendationEngine({ ...analysis, shape: shapeKey || analysis.shape }, preferredGender, state.scanFrames.length).ranked;
}

function renderCanvas() {
  if (state.mode3d) {
    const img = state.hairImages.get(state.selectedStyleId);
    const processed = (state.hairOn3D && img)
      ? renderer.getProcessedHairCanvas(state.selectedStyleId, img, state.overlayMeta[state.selectedStyleId], state.adjust)
      : null;
    head3d.showWireframe = state.guides.mesh || head3d.viewMode === 'wire';
    head3d.render(canvas, state, processed, { showHairOn3D: state.hairOn3D && state.layers.showHair });
    return;
  }
  renderer.render(canvas, state);
}

function switchNav(name) {
  state.activeNav = name;
  document.querySelectorAll('.bnav-btn, .dtab').forEach((btn) => {
    const active = btn.dataset.nav === name;
    btn.classList.toggle('active', active);
    if (btn.hasAttribute('aria-selected')) btn.setAttribute('aria-selected', String(active));
  });
  document.querySelectorAll('.tab-view').forEach((v) => {
    const active = v.id === `view-${name}`;
    v.hidden = !active;
    v.classList.toggle('active', active);
  });
  haptic(8);
}

function applyTheme(theme) {
  state.theme = theme;
  document.documentElement.setAttribute('data-theme', theme);
  $('themeLightBtn').classList.toggle('active', theme === 'light');
  $('themeDarkBtn').classList.toggle('active', theme === 'dark');
  savePrefs();
}

function applyDensity(density) {
  state.density = density;
  $('galleryGrid').classList.toggle('compact', density === 'compact');
  $('densNormBtn').classList.toggle('active', density === 'normal');
  $('densCompactBtn').classList.toggle('active', density === 'compact');
  savePrefs();
}

function savePrefs() {
  storage.savePrefs({
    theme: state.theme, lang: state.lang, density: state.density,
    watermark: state.watermark, exportFormat: state.exportFormat,
    exportScale: state.exportScale, exportQuality: state.exportQuality, tourSeen: true,
  });
}

function applyLanguage() {
  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const k = el.getAttribute('data-i18n');
    if (I18N[state.lang]?.[k]) el.textContent = I18N[state.lang][k];
  });
  document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    const k = el.getAttribute('data-i18n-placeholder');
    if (I18N[state.lang]?.[k]) el.setAttribute('placeholder', I18N[state.lang][k]);
  });
  $('langLabel').textContent = t('langToggle');
  renderAllLists();
  renderAnalysisPanel();
}

function syncSliders() {
  const a = state.adjust, p = state.photo, l = state.layers;
  const set = (id, vid, val, fmt) => { if ($(id)) $(id).value = val; if ($(vid)) $(vid).textContent = fmt(val); };
  set('cScale', 'vScale', a.scale, (v) => `${v}%`);
  set('cOffsetY', 'vOffsetY', a.offsetY, (v) => `${v}`);
  set('cOffsetX', 'vOffsetX', a.offsetX, (v) => `${v}`);
  set('cStretchX', 'vStretchX', a.stretchX, (v) => `${v}%`);
  set('cStretchY', 'vStretchY', a.stretchY, (v) => `${v}%`);
  set('cTilt', 'vTilt', a.tilt, (v) => `${v}°`);
  set('cYaw', 'vYaw', a.yaw, (v) => `${v}°`);
  set('cPitch', 'vPitch', a.pitch, (v) => `${v}°`);
  set('cTint', 'vTint', a.tintStrength, (v) => `${v}%`);
  set('cOmbreSplit', 'vOmbreSplit', a.ombreSplit, (v) => `${v}%`);
  set('cOmbreStr', 'vOmbreStr', a.ombreStrength, (v) => `${v}%`);
  set('cHOp', 'vHOp', a.opacity, (v) => `${v}%`);
  set('cGloss', 'vGloss', a.glossSheen, (v) => `${v}%`);
  set('cHBri', 'vHBri', a.hairBrightness, (v) => `${v}%`);
  set('cHCon', 'vHCon', a.hairContrast, (v) => `${v}%`);
  set('cHSat', 'vHSat', a.hairSaturation, (v) => `${v}%`);
  set('cHue', 'vHue', a.hueShift, (v) => `${v}°`);
  set('cShadow', 'vShadow', a.rootShadow, (v) => `${v}%`);
  set('cSoft', 'vSoft', a.hairSoftness, (v) => `${v}%`);
  set('cBeardScale', 'vBeardScale', l.beardScale, (v) => `${v}%`);
  set('cBeardY', 'vBeardY', l.beardY, (v) => `${v}`);
  set('cBeardOp', 'vBeardOp', l.beardOpacity, (v) => `${v}%`);
  set('cEyeScale', 'vEyeScale', l.eyewearScale, (v) => `${v}%`);
  set('cEyeY', 'vEyeY', l.eyewearY, (v) => `${v}`);
  set('cEyeTilt', 'vEyeTilt', l.eyewearTilt, (v) => `${v}°`);
  set('cBokeh', 'vBokeh', p.bokeh, (v) => `${v}%`);
  set('cPBri', 'vPBri', p.brightness, (v) => `${v}%`);
  set('cPCon', 'vPCon', p.contrast, (v) => `${v}%`);
  set('cPWarm', 'vPWarm', p.warmth, (v) => `${v}`);
  set('cPSat', 'vPSat', p.saturation, (v) => `${v}%`);
  set('cPVig', 'vPVig', p.vignette, (v) => `${v}%`);
  set('cBrushSize', 'vBrushSize', state.brushSize, (v) => `${v} px`);
  set('cBrushSoft', 'vBrushSoft', state.brushSoft, (v) => `${v}%`);
  set('cExpQ', 'vExpQ', state.exportQuality, (v) => `${v}%`);

  $('chkOmbre').checked = a.ombreEnabled;
  $('ombreColorPicker').value = a.tipHex;
  $('customColorPicker').value = a.customHex;
  $('chkBeardSync').checked = l.beardSyncHair;
  $('btnFlip').setAttribute('aria-pressed', String(a.flipH));
  $('btnLockHair').setAttribute('aria-pressed', String(state.lockHair));
  $('btnMirrorPhoto').setAttribute('aria-pressed', String(p.mirror));
  $('chkWatermark').checked = state.watermark;
  $('expFormat').value = state.exportFormat;
  $('expScale').value = String(state.exportScale);
  $('tglHair').setAttribute('aria-pressed', String(l.showHair));
  $('tglBeard').setAttribute('aria-pressed', String(l.showBeard));
  $('tglEyewear').setAttribute('aria-pressed', String(l.showEyewear));
  $('tglAccessory').setAttribute('aria-pressed', String(l.showAccessory));
  Object.entries(state.guides).forEach(([k, v]) => {
    const id = `g${k.charAt(0).toUpperCase()}${k.slice(1)}`;
    if ($(id)) $(id).setAttribute('aria-pressed', String(v));
  });
  $('btnMeshQuick').setAttribute('aria-pressed', String(state.guides.mesh));
}

function syncAllUI() {
  syncSliders();
  renderAllLists();
  renderAnalysisPanel();
  renderLookbook();
}

function renderQuickStrip() {
  const shape = state.analysis?.shape || 'oval';
  const ranked = scoreStylesForShape(shape, state.preferredGender);
  const strip = $('quickStrip');
  strip.innerHTML = '';
  ranked.forEach((s) => {
    const thumb = `${state.overlayMeta[s.id]?.thumb || `assets/thumb-${s.id}.jpg`}?${ASSET_VER}`;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `qstrip-item${s.id === state.selectedStyleId ? ' active' : ''}`;
    btn.innerHTML = `<span class="qstrip-thumb"><img src="${thumb}" alt="${s.nameEn}" loading="lazy" /></span><span class="qstrip-name">${state.lang === 'hi' ? s.nameHi : s.nameEn}</span>`;
    btn.addEventListener('click', () => selectStyle(s.id));
    strip.appendChild(btn);
  });
}

function renderGallery() {
  const shape = state.analysis?.shape || 'oval';
  let list = scoreStylesForShape(shape, state.filter === 'best' ? state.preferredGender : null);
  const topId = scoreStylesForShape(shape, state.preferredGender)[0]?.id;

  if (state.filter === 'men') list = list.filter((s) => s.gender === 'men');
  else if (state.filter === 'women') list = list.filter((s) => s.gender === 'women');
  else if (state.filter === 'favorites') list = list.filter((s) => state.favorites.has(s.id));

  if (state.lengthFilter !== 'all') list = list.filter((s) => s.length === state.lengthFilter);
  if (state.occasionFilter !== 'all') list = list.filter((s) => s.occasions.includes(state.occasionFilter));
  if (state.search.trim()) {
    const q = state.search.toLowerCase();
    list = list.filter((s) =>
      `${s.nameEn} ${s.nameHi} ${s.descEn} ${s.texture} ${s.length} ${s.occasions.join(' ')}`.toLowerCase().includes(q)
    );
  }

  if (state.sortBy === 'name') list.sort((a, b) => a.nameEn.localeCompare(b.nameEn));
  else if (state.sortBy === 'trending') list.sort((a, b) => Number(b.trending) - Number(a.trending) || b.matchScore - a.matchScore);

  const grid = $('galleryGrid');
  grid.innerHTML = '';
  if (!list.length) {
    grid.innerHTML = `<p class="helper-note" style="grid-column:1/-1;padding:12px 4px;">No styles match this filter.</p>`;
    return;
  }

  list.forEach((s) => {
    const thumb = `${state.overlayMeta[s.id]?.thumb || `assets/thumb-${s.id}.jpg`}?${ASSET_VER}`;
    const isFav = state.favorites.has(s.id);
    const card = document.createElement('div');
    card.className = `style-card${s.id === state.selectedStyleId ? ' active' : ''}`;
    card.setAttribute('role', 'button');
    card.setAttribute('tabindex', '0');
    card.innerHTML = `
      <div class="style-thumb-wrap">
        <img src="${thumb}" alt="${s.nameEn}" loading="lazy" />
        ${s.id === topId ? `<span class="top-pick-tag">${t('topPick')}</span>` : (s.trending ? '<span class="top-pick-tag">Trending</span>' : '')}
        <span class="match-badge">${s.matchScore}%</span>
        <button type="button" class="fav-star-btn${isFav ? ' lit' : ''}" aria-label="Favorite">${isFav ? '★' : '☆'}</button>
      </div>
      <div class="style-meta">
        <h3>${state.lang === 'hi' ? s.nameHi : s.nameEn}</h3>
        <p>${state.lang === 'hi' ? s.descHi : s.descEn}</p>
        <div class="tag-row"><span class="meta-tag">${s.length}</span><span class="meta-tag">${s.salonTime}</span></div>
      </div>
    `;
    card.addEventListener('click', (e) => {
      if (e.target.closest('.fav-star-btn')) {
        e.stopPropagation();
        if (state.favorites.has(s.id)) state.favorites.delete(s.id);
        else state.favorites.add(s.id);
        storage.saveFavorites(state.favorites);
        haptic(10);
        renderGallery();
        return;
      }
      selectStyle(s.id);
    });
    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); selectStyle(s.id); }
    });
    grid.appendChild(card);
  });
}

function renderRecent() {
  const sec = $('recentSection');
  const row = $('recentRow');
  if (!state.recent.length) { sec.hidden = true; return; }
  sec.hidden = false;
  row.innerHTML = '';
  state.recent.forEach((id) => {
    const s = HAIRSTYLE_CATALOG.find((x) => x.id === id);
    if (!s) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `pill-card${id === state.selectedStyleId ? ' active' : ''}`;
    btn.textContent = state.lang === 'hi' ? s.nameHi : s.nameEn;
    btn.addEventListener('click', () => selectStyle(id));
    row.appendChild(btn);
  });
}

function renderLookPresets() {
  const grid = $('lookPresetGrid');
  grid.innerHTML = '';
  LOOK_PRESETS.forEach((p) => {
    const st = HAIRSTYLE_CATALOG.find((s) => s.id === p.styleId);
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'preset-btn';
    btn.innerHTML = `<strong>${state.lang === 'hi' ? p.nameHi : p.nameEn}</strong><span>${st ? (state.lang === 'hi' ? st.nameHi : st.nameEn) : ''}</span>`;
    btn.addEventListener('click', () => applyLookPreset(p));
    grid.appendChild(btn);
  });
}

function renderSwatches() {
  const grid = $('swatchGrid');
  grid.innerHTML = '';
  COLOR_SHADES.forEach((c) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `swatch${state.adjust.shadeId === c.id ? ' active' : ''}`;
    btn.innerHTML = `<span class="swatch-dot" style="background:${c.hex}"></span><span>${state.lang === 'hi' ? c.labelHi : c.labelEn}</span>`;
    btn.addEventListener('click', () => {
      pushHistory();
      state.adjust.shadeId = c.id;
      state.adjust.tintStrength = c.intensity;
      syncSliders();
      renderSwatches();
      renderCanvas();
    });
    grid.appendChild(btn);
  });
}

function renderSimplePillRow(containerId, items, activeId, onPick, labelFn) {
  const el = $(containerId);
  el.innerHTML = '';
  items.forEach((item) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `pill-card${item.id === activeId ? ' active' : ''}`;
    btn.textContent = labelFn(item);
    btn.addEventListener('click', () => onPick(item));
    el.appendChild(btn);
  });
}

function renderAllLists() {
  renderQuickStrip();
  renderGallery();
  renderRecent();
  renderLookPresets();
  renderSwatches();
  renderSimplePillRow('ombreRow', OMBRE_PRESETS, '', (p) => {
    pushHistory();
    state.adjust.ombreEnabled = p.id !== 'none';
    state.adjust.tipHex = p.tipHex;
    state.adjust.ombreSplit = p.split;
    state.adjust.ombreStrength = p.strength;
    syncSliders();
    renderCanvas();
  }, (p) => state.lang === 'hi' ? p.nameHi : p.nameEn);

  renderSimplePillRow('beardRow', BEARD_STYLES, state.layers.beardId, (b) => {
    pushHistory();
    state.layers.beardId = b.id;
    state.layers.showBeard = true;
    renderAllLists();
    renderCanvas();
  }, (b) => state.lang === 'hi' ? b.nameHi : b.nameEn);

  renderSimplePillRow('eyewearRow', EYEWEAR_STYLES, state.layers.eyewearId, (g) => {
    pushHistory();
    state.layers.eyewearId = g.id;
    state.layers.showEyewear = true;
    renderAllLists();
    renderCanvas();
  }, (g) => state.lang === 'hi' ? g.nameHi : g.nameEn);

  renderSimplePillRow('lensTintRow', LENS_TINTS, state.layers.lensTint, (l) => {
    state.layers.lensTint = l.id;
    renderAllLists();
    renderCanvas();
  }, (l) => state.lang === 'hi' ? l.labelHi : l.labelEn);

  renderSimplePillRow('accessoryRow', ACCESSORIES, state.layers.accessoryId, (a) => {
    pushHistory();
    state.layers.accessoryId = a.id;
    state.layers.showAccessory = true;
    renderAllLists();
    renderCanvas();
  }, (a) => state.lang === 'hi' ? a.nameHi : a.nameEn);

  renderSimplePillRow('photoFilterRow', PHOTO_FILTERS, state.photo.filterId, (f) => {
    pushHistory();
    state.photo.filterId = f.id;
    Object.assign(state.photo, f.vals);
    syncSliders();
    renderAllLists();
    renderCanvas();
  }, (f) => state.lang === 'hi' ? f.nameHi : f.nameEn);
}

function renderAnalysisPanel() {
  const a = state.analysis;
  if (!a) return;
  const info = FACE_SHAPES[a.shape] || FACE_SHAPES.oval;
  const st = getActiveStyle();

  $('aFaceShape').textContent = state.lang === 'hi' ? info.hi : info.en;
  $('aEngine').textContent = a.source;
  $('aAdvice').textContent = state.lang === 'hi' ? (st.reasonHi || info.adviceHi) : (st.reasonEn || info.adviceEn);
  $('aGolden').textContent = `${a.goldenScore}%`;
  $('aSym').textContent = `${a.symmetry}%`;
  $('aRatio').textContent = String(a.ratio);
  $('aJaw').textContent = String(a.jawRatio);
  $('aUndertone').textContent = a.undertone;
  $('aSkinDepth').textContent = a.skinDepth;
  $('detSkinDot').style.background = a.skinHex || '#c69a7c';
  $('detSkinTxt').textContent = `Skin ${a.skinHex || ''}`;
  $('detHairDot').style.background = a.naturalHairHex || '#1e1916';
  $('detHairTxt').textContent = `Hair ${a.naturalHairHex || ''}`;

  const u = a.thirds?.upper ?? 33, m = a.thirds?.mid ?? 34, l = a.thirds?.lower ?? 33;
  $('tUpper').style.width = `${u}%`; $('tUpper').textContent = `${u}%`;
  $('tMid').style.width = `${m}%`; $('tMid').textContent = `${m}%`;
  $('tLower').style.width = `${l}%`; $('tLower').textContent = `${l}%`;

  const q = a.quality || { lighting: 90, framing: 90, sharpness: 90, contrast: 90, overall: 90 };
  $('qOverall').textContent = `${q.overall}/100`;
  $('qbLight').style.width = `${q.lighting}%`; $('qvLight').textContent = String(q.lighting);
  $('qbFrame').style.width = `${q.framing}%`; $('qvFrame').textContent = String(q.framing);
  $('qbSharp').style.width = `${q.sharpness}%`; $('qvSharp').textContent = String(q.sharpness);
  $('qbCon').style.width = `${q.contrast}%`; $('qvCon').textContent = String(q.contrast);

  $('barberBriefText').textContent = state.lang === 'hi' ? st.barberHi : st.barberEn;
  $('aAvoidText').textContent = state.lang === 'hi' ? info.avoidHi : info.avoidEn;

  // Render Multi-Factor Compatibility Chart
  const rec = runRecommendationEngine(a, state.preferredGender, state.scanFrames.length);
  $('recGoalBadge').textContent = `${rec.scanConfidence}% Conf.`;
  $('recGoalText').textContent = state.lang === 'hi' ? rec.chart.goalHi : rec.chart.goalEn;
  const chartList = $('matchChartList');
  if (chartList) {
    chartList.innerHTML = '';
    rec.ranked.slice(0, 6).forEach((item, idx) => {
      const row = document.createElement('div');
      row.className = `chart-row${idx === 0 ? ' top' : ''}`;
      const nm = state.lang === 'hi' ? item.nameHi : item.nameEn;
      row.innerHTML = `<span>${nm}</span><div><i style="width:${item.matchScore}%"></i></div><b>${item.matchScore}%</b>`;
      row.style.cursor = 'pointer';
      row.addEventListener('click', () => selectStyle(item.id));
      chartList.appendChild(row);
    });
  }
  const colorRow = $('recColorRow');
  if (colorRow) {
    colorRow.innerHTML = '';
    rec.idealShades.forEach((sh) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'det-chip';
      btn.style.cursor = 'pointer';
      btn.innerHTML = `<span class="det-dot" style="background:${sh.hex}"></span><span>${state.lang === 'hi' ? sh.labelHi : sh.labelEn}</span>`;
      btn.addEventListener('click', () => {
        pushHistory();
        state.adjust.shadeId = sh.id;
        state.adjust.tintStrength = sh.intensity;
        syncSliders(); renderSwatches(); renderCanvas();
      });
      colorRow.appendChild(btn);
    });
  }
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderLookbook() {
  const list = $('lookbookList');
  $('lookbookCount').textContent = `${state.lookbook.length} saved`;
  if (!state.lookbook.length) {
    list.innerHTML = `<p class="helper-note">${t('noSavedYet')}</p>`;
    return;
  }
  list.innerHTML = '';
  state.lookbook.forEach((item) => {
    const row = document.createElement('div');
    row.className = 'saved-item';
    const stars = '★'.repeat(Math.max(1, Math.min(5, item.rating || 5)));
    const safeName = escapeHtml(item.name);
    const safeStyle = escapeHtml(item.styleName);
    const safeNotes = escapeHtml(item.notes);
    row.innerHTML = `
      <img src="${escapeHtml(item.thumb)}" alt="${safeName}" />
      <div>
        <strong>${safeName}</strong>
        <small>${stars} · ${safeStyle}</small>
        ${safeNotes ? `<small>${safeNotes}</small>` : ''}
      </div>
      <div class="saved-actions">
        <button type="button" class="mini-chip" data-act="load">Load</button>
        <button type="button" class="link-btn" data-act="del">Delete</button>
      </div>
    `;
    row.querySelector('[data-act="load"]').addEventListener('click', () => {
      pushHistory();
      applySnapshot(item.snapshot);
      showToast(`Loaded "${item.name}"`);
    });
    row.querySelector('[data-act="del"]').addEventListener('click', () => {
      state.lookbook = state.lookbook.filter((x) => x.id !== item.id);
      storage.saveLookbook(state.lookbook);
      renderLookbook();
    });
    list.appendChild(row);
  });
}

function selectStyle(styleId) {
  const enteringHair3D = state.mode3d && !state.hairOn3D;
  if (state.selectedStyleId === styleId && !enteringHair3D) return;
  pushHistory();
  state.selectedStyleId = styleId;
  if (enteringHair3D) {
    state.hairOn3D = true;
    head3d.showAtlas = false;
  }
  if (state.mode3d) updateStage3dCard();
  state.adjust.offsetX = 0;
  state.adjust.offsetY = 0;
  state.adjust.scale = 100;
  state.adjust.stretchX = 100;
  state.adjust.stretchY = 100;
  state.adjust.tilt = 0;
  state.recent = storage.pushRecent(styleId);
  renderer.resetMask();
  syncSliders();
  renderQuickStrip();
  renderGallery();
  renderRecent();
  renderAnalysisPanel();
  renderCanvas();
  const s = getActiveStyle();
  setStatus(state.lang === 'hi' ? s.nameHi : s.nameEn);
  haptic(10);
}

function applyLookPreset(preset) {
  pushHistory();
  state.selectedStyleId = preset.styleId;
  state.adjust.shadeId = preset.shadeId || 'natural';
  state.adjust.tintStrength = preset.tint ?? 0;
  if (preset.ombreId) {
    const om = OMBRE_PRESETS.find((o) => o.id === preset.ombreId);
    if (om) {
      state.adjust.ombreEnabled = true;
      state.adjust.tipHex = om.tipHex;
      state.adjust.ombreSplit = om.split;
      state.adjust.ombreStrength = om.strength;
    }
  } else {
    state.adjust.ombreEnabled = false;
  }
  state.layers.beardId = preset.beardId || 'none';
  state.layers.eyewearId = preset.eyewearId || 'none';
  state.layers.accessoryId = preset.accessoryId || 'none';
  const pf = PHOTO_FILTERS.find((f) => f.id === preset.filterId) || PHOTO_FILTERS[0];
  state.photo.filterId = pf.id;
  Object.assign(state.photo, pf.vals);
  renderer.resetMask();
  syncAllUI();
  renderCanvas();
  showToast(`${state.lang === 'hi' ? preset.nameHi : preset.nameEn} applied!`);
  haptic(15);
}

function setCompareMode(mode) {
  state.compareMode = mode;
  document.querySelectorAll('[data-cmp]').forEach((b) => b.classList.toggle('active', b.dataset.cmp === mode));
  const isSplit = mode === 'split-h' || mode === 'split-v';
  $('splitDivider').hidden = !isSplit;
  $('splitDivider').classList.toggle('vertical', mode === 'split-v');
  $('statusBadge').hidden = mode === 'quad' || mode === 'side-by-side';
  $('btnCompareCycle').setAttribute('aria-pressed', String(mode !== 'single'));
  if (isSplit) {
    $('splitDivider').style.left = mode === 'split-h' ? `${state.splitRatio * 100}%` : '0';
    $('splitDivider').style.top = mode === 'split-v' ? `${state.splitRatio * 100}%` : '0';
  }
  renderCanvas();
}

async function analyzeAndApply(imgEl, { demoKey = null, preferredGender = null } = {}) {
  showStageError('');
  state.baseImage = imgEl;
  state.demoKey = demoKey;
  if (preferredGender) state.preferredGender = preferredGender;
  renderer.resetMask();
  clearScan();

  $('demoManBtn').classList.toggle('active', demoKey === 'man');
  $('demoWomanBtn').classList.toggle('active', demoKey === 'woman');

  state.analysis = analyzeFaceOffline(imgEl, demoKey);
  if (isMediaPipeReady()) {
    state.analysis = enrichAnalysisWithMediaPipe(imgEl, state.analysis);
  }
  state.adjust.yaw = state.analysis.yaw || 0;
  state.adjust.pitch = state.analysis.pitch || 0;

  const ranked = scoreStylesForShape(state.analysis.shape, state.preferredGender);
  state.selectedStyleId = ranked[0].id;
  state.quadSlots = ranked.slice(0, 4).map((r) => r.id);
  state.adjust.offsetX = 0; state.adjust.offsetY = 0; state.adjust.scale = 100; state.adjust.tilt = 0;
  state.adjust.stretchX = 100; state.adjust.stretchY = 100;

  syncAllUI();
  renderCanvas();
  const s = getActiveStyle();
  setStatus(`${state.lang === 'hi' ? s.nameHi : s.nameEn} · ${FACE_SHAPES[state.analysis.shape].en.split(' ')[0]}`);
}

async function loadDemo(key) {
  const src = key === 'woman' ? `assets/sample-woman.jpg?${ASSET_VER}` : `assets/sample-man.jpg?${ASSET_VER}`;
  try {
    const img = await loadImage(src);
    await analyzeAndApply(img, { demoKey: key, preferredGender: key === 'woman' ? 'women' : 'men' });
  } catch {
    showStageError(`Could not load sample "${key}" portrait right now. You can upload your own photo anytime.`);
    showToast('Sample image unavailable — try uploading your photo.');
  }
}

function handleImageFile(file) {
  if (!file || !file.type.startsWith('image/')) { showToast('Please choose an image file.'); return; }
  const reader = new FileReader();
  reader.onload = async (ev) => {
    try {
      const img = await loadImage(ev.target.result);
      await analyzeAndApply(img, { demoKey: null, preferredGender: null });
      showToast('Analyzed 100% offline — best style applied!');
      haptic(16);
    } catch { showToast('Could not read that image.'); }
  };
  reader.readAsDataURL(file);
}

function stop3dSpin() {
  if (state.spin3dTimer) { clearInterval(state.spin3dTimer); state.spin3dTimer = null; }
  if ($('btn3dSpin')) {
    $('btn3dSpin').setAttribute('aria-pressed', 'false');
    $('btn3dSpin').textContent = 'Auto Spin';
  }
}

function updateStage3dCard() {
  const card = $('stage3dCard');
  if (!card) return;
  card.hidden = !state.mode3d;
  if (!state.mode3d) return;
  syncLiveBuildUI();
  const info = head3d.atlasInfo;
  const cov = info?.coveragePct ?? 45;
  const views = info?.viewsUsed ?? (state.scanFrames.length || 1);
  const eng = info?.engine || (head3d.glReady ? 'WebGL 3D' : '3D');
  $('stage3dCov').textContent = `${eng} · ${cov}%`;
  if ($('f3dIdCode')) $('f3dIdCode').textContent = info?.idCode || 'DS-3D';
  if ($('f3dSummary')) $('f3dSummary').textContent = info?.summaryLabel || 'Face morphed';
  if ($('stage3dAlignGrid')) $('stage3dAlignGrid').hidden = state.hairOn3D;
  if (!state.hairOn3D) {
    const earNote = `Ears L:${info?.leftEarVerified ? '✓' : '3D'} R:${info?.rightEarVerified ? '✓' : '3D'}`;
    const hairNote = info?.hairAutoEstimated ? 'Hair: Auto' : 'Hair: Photo+Auto';
    $('stage3dTitle').textContent = 'Step 1: Bare 3D Face Model Ready';
    $('stage3dMeta').textContent = `${views} view${views === 1 ? '' : 's'} part-locked · ${earNote} · ${hairNote}`;
    $('btnApplyHair3d').textContent = 'Step 2: Apply Hair on 3D →';
  } else {
    const st = getActiveStyle();
    $('stage3dTitle').textContent = `Step 2: ${st.nameEn} on 3D Head`;
    $('stage3dMeta').textContent = `${views} view${views === 1 ? '' : 's'} · Drag to rotate 360° with Z-buffered hair shell`;
    $('btnApplyHair3d').textContent = 'Show Bare 3D Head';
  }
  $('btnToggleAtlas').setAttribute('aria-pressed', String(head3d.showAtlas));
  $('btnToggleAtlas').textContent = head3d.showAtlas ? 'Back to 3D' : 'Show Atlas';
  $('btn3dWire').setAttribute('aria-pressed', String(state.guides.mesh));
  $('btn3dModel').setAttribute('aria-pressed', 'true');
  $('statusBadge').hidden = true;
  $('canvasHint').textContent = head3d.showAtlas
    ? 'Multi-view 3D UV texture atlas stitched offline'
    : 'Drag to rotate 3D head · Pinch/scroll zoom · Double-tap reset';
  renderLivePartsPanel();
}

function renderLivePartsPanel(forceShow = false) {
  const panel = $('livePartsPanel');
  const grid = $('livePartsGrid');
  if (!panel || !grid) return;
  const pv = head3d.partPreviews;
  if (forceShow && pv) panel.hidden = false;
  const btn = $('btnToggleParts');
  if (btn) btn.setAttribute('aria-pressed', String(!panel.hidden));
  if (!pv || !pv.parts?.length) {
    grid.innerHTML = '';
    return;
  }
  if ($('swatchSkin')) $('swatchSkin').style.background = pv.skinHex || '#be8d6c';
  if ($('swatchHair')) $('swatchHair').style.background = pv.hairHex || '#1e1916';
  grid.innerHTML = pv.parts.map((p) => `
    <div class="part-tile ${p.status === 'locked' ? 'locked' : ''}">
      ${p.dataUrl ? `<img src="${p.dataUrl}" alt="${p.label}" />` : ''}
      <strong>${p.label}</strong>
      <span>${p.status === 'locked' ? `✓ ${p.source}` : p.source}</span>
    </div>
  `).join('');
}

function setBuildProgress(pct, text) {
  const card = $('stage3dCard');
  const prog = $('build3dProgress');
  if (!card || !prog) return;
  card.hidden = false;
  prog.hidden = pct >= 100;
  $('build3dBarFill').style.width = `${Math.max(0, Math.min(100, pct))}%`;
  $('build3dStepText').textContent = text;
}

function computeFrameSharpness(c) {
  const sw = 96;
  const sh = Math.max(72, Math.round((c.height / Math.max(1, c.width)) * sw));
  const tmp = document.createElement('canvas');
  tmp.width = sw; tmp.height = sh;
  const tx = tmp.getContext('2d', { willReadFrequently: true });
  tx.drawImage(c, 0, 0, sw, sh);
  const d = tx.getImageData(0, 0, sw, sh).data;
  const g = new Float32Array(sw * sh);
  for (let i = 0; i < sw * sh; i++) {
    g[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
  }
  let sum = 0, sq = 0, n = 0;
  for (let y = Math.floor(sh * 0.2); y < Math.floor(sh * 0.78); y += 2) {
    for (let x = Math.floor(sw * 0.2); x < Math.floor(sw * 0.8); x += 2) {
      const i = y * sw + x;
      const lap = -4 * g[i] + g[i - 1] + g[i + 1] + g[i - sw] + g[i + sw];
      sum += lap; sq += lap * lap; n++;
    }
  }
  const mean = n ? sum / n : 0;
  return n ? Math.max(0, sq / n - mean * mean) : 0;
}

// 3D Video Scan & Auto-Turntable
function stopTurntable() {
  if (state.turntableTimer) { clearInterval(state.turntableTimer); state.turntableTimer = null; }
  $('btnTurntable').textContent = t('scanPlay');
}
function clearScan() {
  stopTurntable();
  stop3dSpin();
  state.scanFrames = [];
  state.scanIndex = 0;
  head3d.clearAtlas();
  $('scanBar').hidden = true;
}
function exit3dMode() {
  stop3dSpin();
  stopLiveBuild(false);
  setLiveBuildAlert('');
  head3d.showAtlas = false;
  state.mode3d = false;
  state.hairOn3D = false;
  $('btn3dModel').setAttribute('aria-pressed', 'false');
  $('stage3dCard').hidden = true;
  $('statusBadge').hidden = state.compareMode === 'quad' || state.compareMode === 'side-by-side';
  $('canvasHint').textContent = t('touchHint');
  setStatus(state.lang === 'hi' ? getActiveStyle().nameHi : getActiveStyle().nameEn);
  renderCanvas();
}
function applyScanFrame(idx, keepConsensus = false) {
  const f = state.scanFrames[idx];
  if (!f) return;
  state.scanIndex = idx;
  state.baseImage = f.image;
  if (!keepConsensus) {
    state.analysis = f.analysis;
  }
  state.adjust.yaw = f.analysis.yaw || 0;
  $('scanFrameSlider').value = String(idx);
  $('scanAngleReadout').textContent = `Yaw ${f.analysis.yaw}° · Pitch ${f.analysis.pitch}°`;
  $('scanThumbs').querySelectorAll('.scan-thumb').forEach((n, i) => n.classList.toggle('active', i === idx));
  renderCanvas();
}

async function ingestScanFrames(items) {
  if (!items || !items.length) { showToast('No frames captured.'); return; }
  setBuildProgress(10, '0/3 Loading offline 478-landmark & 3D dummy head...');
  await Promise.all([initMediaPipe(), loadCanonicalFaceOBJ()]);

  // Enter Bare 3D Dummy Head view IMMEDIATELY so the user watches every part paste LIVE!
  state.mode3d = true;
  state.hairOn3D = false;
  head3d.showAtlas = false;
  head3d.livePasteLabel = 'Preparing dummy head...';
  if ($('livePartsPanel')) $('livePartsPanel').hidden = false;
  updateStage3dCard();

  const frames = [];
  const nextFrame = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 10)));

  for (let i = 0; i < items.length; i++) {
    const raw = items[i];
    const dataUrl = typeof raw === 'string' ? raw : raw?.dataUrl;
    const hintYaw = typeof raw === 'object' && raw !== null ? raw.hintYaw : undefined;
    const hintPitch = typeof raw === 'object' && raw !== null ? raw.hintPitch : undefined;
    const angleId = typeof raw === 'object' && raw !== null ? (raw.angleId || '') : '';
    const slotLabel = typeof raw === 'object' && raw !== null ? (raw.slotLabel || '') : '';
    if (!dataUrl) continue;

    try {
      const img = await loadImage(dataUrl);
      let analysis = analyzeFaceOffline(img, null);
      const isRearOrTop = angleId === 'back' || angleId === 'top';
      if (!isRearOrTop && isMediaPipeReady()) {
        analysis = enrichAnalysisWithMediaPipe(img, analysis);
      }
      if (analysis.engine !== 'mediapipe-478') {
        if (hintYaw !== undefined && isRearOrTop) analysis.yaw = hintYaw;
        if (hintPitch !== undefined && isRearOrTop) analysis.pitch = hintPitch;
      }

      const view = classifyFaceView(analysis.landmarks, analysis);
      const frameObj = { dataUrl, image: img, analysis, angleId, slotLabel, frameIdx: i, view };
      frames.push(frameObj);
      state.baseImage = img;

      // Progressive realtime rebuild & live pose follow as each frame pastes onto dummy head!
      const liveFaceFrames = frames.filter((f) => f.angleId !== 'back' && f.angleId !== 'top');
      const liveConsensus = aggregateScanProfiles(liveFaceFrames.length ? liveFaceFrames : frames) || analysis;
      state.analysis = liveConsensus;

      let partLabel = `Frame ${i + 1}/${items.length}`;
      let targetYaw = 0;
      let targetPitch = 4;
      if (angleId === 'back') {
        partLabel = `LIVE #${i + 1} · Back Hair`;
        targetYaw = 180;
      } else if (angleId === 'top') {
        partLabel = `LIVE #${i + 1} · Top Crown`;
        targetYaw = 0; targetPitch = 36;
      } else if (view.valid && view.isNegSide) {
        partLabel = `LIVE #${i + 1} · L Cheek & L Ear`;
        targetYaw = Math.max(-68, view.yawEst || -48);
      } else if (view.valid && view.isPosSide) {
        partLabel = `LIVE #${i + 1} · R Cheek & R Ear`;
        targetYaw = Math.min(68, view.yawEst || 48);
      } else if (view.valid) {
        partLabel = `LIVE #${i + 1} · Eyes / Nose / Lips`;
        targetYaw = Math.max(-18, Math.min(18, view.yawEst || 0));
      }

      head3d.livePasteLabel = partLabel;
      head3d.setPose(targetYaw, targetPitch);
      head3d.buildAtlas(frames, state.analysis);
      updateStage3dCard();
      renderLivePartsPanel(true);
      renderCanvas();

      const pct = 14 + Math.round(((i + 1) / items.length) * 80);
      setBuildProgress(pct, `${partLabel} (${i + 1}/${items.length})`);
      await nextFrame();
    } catch {}
  }

  head3d.livePasteLabel = '';
  if (!frames.length) {
    setBuildProgress(100, '');
    showToast('Could not read video frames or photos.');
    return;
  }

  frames.sort((a, b) => (a.analysis.yaw || 0) - (b.analysis.yaw || 0));
  state.scanFrames = frames;

  const faceFrames = frames.filter((f) => f.angleId !== 'back' && f.angleId !== 'top');
  const consensus = aggregateScanProfiles(faceFrames.length ? faceFrames : frames);
  if (consensus) {
    state.analysis = consensus;
    const rec = runRecommendationEngine(consensus, state.preferredGender, frames.length);
    state.selectedStyleId = rec.bestPick.id;
  }

  head3d.buildAtlas(frames, state.analysis);
  head3d.showAtlas = false;
  head3d.reset();

  // Populate angle scrubber strip
  $('scanBar').hidden = false;
  $('scanFrameSlider').max = String(frames.length - 1);
  const strip = $('scanThumbs');
  strip.innerHTML = '';
  frames.forEach((f, i) => {
    const im = document.createElement('img');
    im.src = f.dataUrl; im.className = 'scan-thumb'; im.alt = `Angle ${i + 1}`;
    im.addEventListener('click', () => {
      head3d.setPose(f.analysis.yaw || 0, f.analysis.pitch || 0);
      applyScanFrame(i, true);
    });
    strip.appendChild(im);
  });

  state.mode3d = true;
  state.hairOn3D = false;
  const mid = frames.reduce((b, c, i, a) => Math.abs(c.analysis.yaw || 0) < Math.abs(a[b].analysis.yaw || 0) ? i : b, 0);
  applyScanFrame(mid, true);

  setBuildProgress(100, 'All parts mapped!');
  updateStage3dCard();
  renderLivePartsPanel(true);
  renderAllLists();
  renderAnalysisPanel();
  renderCanvas();
  showToast(`Bare 3D Head ready (${frames.length} views) — rotate to check, then tap Step 2!`);
  haptic(18);
}

async function handleMultiPhotoUpload(fileList) {
  const files = Array.from(fileList || []).filter((f) => f.type.startsWith('image/')).slice(0, 15);
  if (!files.length) { showToast('Please select 2 or more photos.'); return; }
  $('scanModal').hidden = true; stopStream(state.scanStream); state.scanStream = null;
  setBuildProgress(8, `Loading ${files.length} photos offline...`);
  const urls = [];
  for (const file of files) {
    try {
      const dataUrl = await new Promise((res, rej) => {
        const r = new FileReader();
        r.onload = (ev) => res(ev.target.result);
        r.onerror = rej;
        r.readAsDataURL(file);
      });
      urls.push(dataUrl);
    } catch {}
  }
  await ingestScanFrames(urls);
}

let camAutoSnapTimer = null;

function stopCamAutoSnap() {
  if (camAutoSnapTimer) { clearInterval(camAutoSnapTimer); camAutoSnapTimer = null; }
  $('cameraOval')?.classList.remove('matched');
  if ($('cameraStatusPill')) $('cameraStatusPill').hidden = true;
}

function syncCamAutoSnapBtn() {
  const b = $('btnCamAutoSnap');
  if (!b) return;
  b.classList.toggle('active', state.camAutoSnap);
  b.classList.add('mini-chip-auto');
  b.setAttribute('aria-pressed', String(state.camAutoSnap));
  b.textContent = state.camAutoSnap ? 'Auto-Snap ON' : 'Auto-Snap OFF';
}

async function startCamAutoSnap() {
  stopCamAutoSnap();
  if (!state.camAutoSnap || !state.cameraStream) return;
  const pill = $('cameraStatusPill');
  if (pill) { pill.hidden = false; pill.textContent = 'Loading auto-match…'; }
  await initMediaPipe();
  if (!isMediaPipeReady() || !state.cameraStream || $('cameraModal').hidden || !state.camAutoSnap) {
    if (pill) pill.hidden = true;
    return;
  }
  if (pill) pill.textContent = 'Auto-Snap: Look straight…';
  let busy = false;
  let steady = 0;
  camAutoSnapTimer = setInterval(async () => {
    if (busy || !state.cameraStream || $('cameraModal').hidden || !state.camAutoSnap || !$('cameraVideo').videoWidth) return;
    busy = true;
    try {
      const url = snapVideoFrame($('cameraVideo'));
      const im = await loadImage(url);
      const mp = enrichAnalysisWithMediaPipe(im, { detected: false, yaw: 0, pitch: 0 });
      if (mp.engine === 'mediapipe-478') {
        const okPose = Math.abs(mp.yaw || 0) <= 12 && Math.abs(mp.pitch || 0) <= 10;
        const okEyes = (mp.neutralityScore ?? 100) >= 66;
        if (okPose && okEyes) {
          steady++;
          $('cameraOval')?.classList.add('matched');
          if (pill) pill.textContent = `Perfect match! Auto-saving… (${steady}/3)`;
          if (steady >= 3) {
            stopCamAutoSnap();
            await captureCameraPhoto();
            busy = false;
            return;
          }
        } else {
          steady = 0;
          $('cameraOval')?.classList.remove('matched');
          if (pill) pill.textContent = !okEyes ? 'Keep eyes open…' : `Look straight (Yaw ${mp.yaw || 0}°)`;
        }
      } else {
        steady = 0;
        $('cameraOval')?.classList.remove('matched');
        if (pill) pill.textContent = 'Center face inside oval…';
      }
    } catch {}
    busy = false;
  }, 220);
}

function stopStream(stream) { stream?.getTracks().forEach((tr) => tr.stop()); }
async function openCamera() {
  $('cameraModal').hidden = false;
  $('cameraError').hidden = true;
  stopCamAutoSnap();
  syncCamAutoSnapBtn();
  if (!navigator.mediaDevices?.getUserMedia) {
    $('cameraError').hidden = false;
    $('cameraError').textContent = 'Camera unavailable in this browser. Upload a photo instead.';
    return;
  }
  try {
    stopStream(state.cameraStream);
    state.cameraStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: state.cameraFacing, width: { ideal: 960 }, height: { ideal: 1280 } },
      audio: false,
    });
    $('cameraVideo').srcObject = state.cameraStream;
    $('cameraVideo').style.transform = state.cameraFacing === 'user' ? 'scaleX(-1)' : 'none';
    if (state.camAutoSnap) startCamAutoSnap();
  } catch (e) {
    $('cameraError').hidden = false;
    $('cameraError').textContent = `Camera permission blocked (${e.name}). Upload a photo instead.`;
  }
}
function snapVideoFrame(video, shouldMirror = state.cameraFacing === 'user') {
  const vw = video.videoWidth || 720, vh = video.videoHeight || 960;
  const off = document.createElement('canvas');
  off.width = vw; off.height = vh;
  const cx = off.getContext('2d');
  if (shouldMirror) { cx.translate(vw, 0); cx.scale(-1, 1); }
  cx.drawImage(video, 0, 0, vw, vh);
  return off.toDataURL('image/jpeg', 0.9);
}
async function captureCameraPhoto() {
  if (!state.cameraStream || !$('cameraVideo').videoWidth) return;
  stopCamAutoSnap();
  if (state.countdownTimer) { clearInterval(state.countdownTimer); state.countdownTimer = null; $('cameraCountdown').hidden = true; }
  $('camFlash').hidden = false;
  setTimeout(() => { $('camFlash').hidden = true; }, 120);
  const url = snapVideoFrame($('cameraVideo'));
  $('cameraModal').hidden = true;
  stopStream(state.cameraStream);
  state.cameraStream = null;
  await analyzeAndApply(await loadImage(url), { demoKey: null });
  showToast('Captured offline — best hairstyle applied!');
}

const SCAN_ANGLES_FULL8 = [
  {
    id: 'front', arrow: '●', label: 'Front', hiLabel: 'सीधा', hintYaw: 0, hintPitch: 0, needsTimer: false,
    enTip: 'Look straight at the camera with calm open eyes.',
    hiTip: 'सीधे कैमरे की तरफ शांत चेहरे से देखें।',
    enVoice: 'Look straight ahead',
    hiVoice: 'सीधे कैमरे की तरफ देखें',
  },
  {
    id: 'left45', arrow: '↖', label: 'Left 45°', hiLabel: 'बाएँ 45°', hintYaw: -36, hintPitch: 0, needsTimer: false,
    enTip: 'Turn your head slightly LEFT (halfway toward your shoulder).',
    hiTip: 'धीरे-धीरे सिर थोड़ा बाएँ (45°) घुमाएँ।',
    enVoice: 'Turn slightly left',
    hiVoice: 'थोड़ा बाएँ घुमाएँ',
  },
  {
    id: 'right45', arrow: '↗', label: 'Right 45°', hiLabel: 'दाएँ 45°', hintYaw: 36, hintPitch: 0, needsTimer: false,
    enTip: 'Turn your head slightly RIGHT (halfway toward your shoulder).',
    hiTip: 'धीरे-धीरे सिर थोड़ा दाएँ (45°) घुमाएँ।',
    enVoice: 'Turn slightly right',
    hiVoice: 'थोड़ा दाएँ घुमाएँ',
  },
  {
    id: 'left90', arrow: '←', label: 'Left Side', hiLabel: 'बायाँ साइड', hintYaw: -90, hintPitch: 0, needsTimer: true,
    enTip: 'Full LEFT ear & side profile (90°). Tap Timer or Flip cam!',
    hiTip: 'पूरा बायाँ कान और साइड प्रोफ़ाइल (90°) दिखाएँ।',
    enVoice: 'Show your full left ear profile',
    hiVoice: 'पूरा बायाँ साइड प्रोफ़ाइल दिखाएँ',
  },
  {
    id: 'right90', arrow: '→', label: 'Right Side', hiLabel: 'दायाँ साइड', hintYaw: 90, hintPitch: 0, needsTimer: true,
    enTip: 'Full RIGHT ear & side profile (90°). Tap Timer or Flip cam!',
    hiTip: 'पूरा दायाँ कान और साइड प्रोफ़ाइल (90°) दिखाएँ।',
    enVoice: 'Show your full right ear profile',
    hiVoice: 'पूरा दायाँ साइड प्रोफ़ाइल दिखाएँ',
  },
  {
    id: 'back', arrow: '↺', label: 'Back (Optional)', hiLabel: 'पीछे (वैकल्पिक)', hintYaw: 180, hintPitch: 0, needsTimer: true,
    enTip: 'Optional: hold behind head for back hair (auto-estimated if skipped).',
    hiTip: 'वैकल्पिक: सिर के पीछे रखें (छोड़ने पर ऑटो बाल अनुमान लगेगा)।',
    enVoice: 'Optional back photo, hold camera behind your head',
    hiVoice: 'वैकल्पिक पीछे की फोटो, कैमरा सिर के पीछे रखें',
  },
  {
    id: 'top', arrow: '⊤', label: 'Top (Optional)', hiLabel: 'ऊपर (वैकल्पिक)', hintYaw: 0, hintPitch: 80, needsTimer: true,
    enTip: 'Optional: crown photo (hair is auto-estimated from face/sides by default).',
    hiTip: 'वैकल्पिक: ऊपर की फोटो (बाय डिफ़ॉल्ट चेहरे/साइड से ऑटो बाल लगेंगे)।',
    enVoice: 'Optional top photo, or skip to build 3D now',
    hiVoice: 'वैकल्पिक ऊपर की फोटो, या सीधे 3D मॉडल बनाएँ',
  },
  {
    id: 'up', arrow: '↑', label: 'Chin Up', hiLabel: 'थोड़ा ऊपर', hintYaw: 0, hintPitch: 16, needsTimer: false,
    enTip: 'Gently tilt chin UP to capture crisp jawline & throat.',
    hiTip: 'हल्का सा ऊपर देखें ताकि जॉलाइन साफ़ आए।',
    enVoice: 'Tilt chin slightly up',
    hiVoice: 'हल्का सा ऊपर देखें',
  },
];

const SCAN_ANGLES_QUICK5 = [
  SCAN_ANGLES_FULL8[0],
  SCAN_ANGLES_FULL8[1],
  SCAN_ANGLES_FULL8[2],
  SCAN_ANGLES_FULL8[7],
  {
    id: 'down', arrow: '↓', label: 'Down', hiLabel: 'नीचे', hintYaw: 0, hintPitch: -16, needsTimer: false,
    enTip: 'Gently tilt your chin DOWN to show upper hairline.',
    hiTip: 'हल्का सा नीचे देखें ताकि हेयरलाइन दिखे।',
    enVoice: 'Tilt slightly down',
    hiVoice: 'हल्का सा नीचे देखें',
  },
];

function getScanAngles() {
  return state.scanMode === 'quick5' ? SCAN_ANGLES_QUICK5 : SCAN_ANGLES_FULL8;
}

function playBeep(freq = 880, durMs = 95, vol = 0.14) {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    if (!playBeep.ctx) playBeep.ctx = new AudioCtx();
    const ctx = playBeep.ctx;
    if (ctx.state === 'suspended') ctx.resume();
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    g.gain.setValueAtTime(vol, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durMs / 1000);
    osc.connect(g); g.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + durMs / 1000);
  } catch {}
}

function stopVoice() {
  try {
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  } catch {}
}

function speakCue(text) {
  if (!state.voiceGuide || !text || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const isHi = state.lang === 'hi';
    u.lang = isHi ? 'hi-IN' : 'en-IN';
    u.rate = 0.96;
    u.pitch = 1.0;
    const voices = window.speechSynthesis.getVoices?.() || [];
    const match = voices.find((v) => v.lang?.toLowerCase().startsWith(isHi ? 'hi' : 'en-in'))
      || voices.find((v) => v.lang?.toLowerCase().startsWith(isHi ? 'hi' : 'en'));
    if (match) u.voice = match;
    window.speechSynthesis.speak(u);
  } catch {}
}

let poseAutoTimer = null;

function syncAutoSaveButton() {
  const b = $('btnPoseAuto');
  if (!b) return;
  b.classList.toggle('active', state.autoSaveScan);
  b.setAttribute('aria-pressed', String(state.autoSaveScan));
  b.textContent = state.autoSaveScan
    ? (state.lang === 'hi' ? 'ऑटो-सेव ON' : 'Auto-Save ON')
    : (state.lang === 'hi' ? 'ऑटो-सेव OFF' : 'Auto-Save OFF');
}

function syncScanModePills() {
  const is8 = state.scanMode !== 'quick5';
  if ($('btnScanMode8')) {
    $('btnScanMode8').classList.toggle('active', is8);
    $('btnScanMode8').setAttribute('aria-pressed', String(is8));
  }
  if ($('btnScanMode5')) {
    $('btnScanMode5').classList.toggle('active', !is8);
    $('btnScanMode5').setAttribute('aria-pressed', String(!is8));
  }
}

function switchScanMode(mode) {
  const next = mode === 'quick5' ? 'quick5' : 'full8';
  if (state.scanMode === next) return;
  stopScanAll();
  state.scanMode = next;
  try { localStorage.setItem('ds_scan_mode', next); } catch {}
  state.clipSlots = new Array(getScanAngles().length).fill(null);
  state.activeAngleIdx = 0;
  syncScanModePills();
  renderScanSlots();
  renderAutoRoadmap(-1, 2);
  if (state.autoSaveScan && state.scanStream && state.scanTab === 'clips') startPoseAutoCapture();
}

async function flipScanCamera() {
  stopScanAll();
  state.scanFacing = state.scanFacing === 'user' ? 'environment' : 'user';
  const v = $('scanVideo');
  if (v) v.style.transform = state.scanFacing === 'user' ? 'scaleX(-1)' : 'none';
  stopStream(state.scanStream);
  state.scanStream = null;
  try {
    state.scanStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: state.scanFacing } },
      audio: false,
    });
    v.srcObject = state.scanStream;
    showToast(state.scanFacing === 'environment' ? 'Rear camera active (great for Back/Top!)' : 'Front selfie camera active');
    if (state.autoSaveScan && state.scanTab === 'clips' && !getScanAngles()[state.activeAngleIdx]?.needsTimer) {
      startPoseAutoCapture();
    }
  } catch (e) {
    state.scanFacing = state.scanFacing === 'user' ? 'environment' : 'user';
    showToast(`Camera switch unavailable (${e.name})`);
  }
}

function stopScanAll() {
  state.scanCancelled = true;
  if (state.scanPrepTimer) { clearInterval(state.scanPrepTimer); state.scanPrepTimer = null; }
  if (poseAutoTimer) { clearInterval(poseAutoTimer); poseAutoTimer = null; }
  stopVoice();
  $('scanCountdown').hidden = true;
  $('scanProgress').hidden = true;
  $('scanProgressBar').style.width = '0%';
  $('scanGuide').classList.remove('recording', 'matched');
  $('scanDirArrow').classList.remove('pulse');
  if ($('scanFlash')) $('scanFlash').hidden = true;
  $('btnStopScan').hidden = true;
  $('btnStopAuto').hidden = true;
  if ($('btnRecordAngle')) $('btnRecordAngle').disabled = false;
  if ($('btnSnapAngle')) $('btnSnapAngle').disabled = false;
  if ($('btnUploadAngle')) $('btnUploadAngle').disabled = false;
  if ($('btnTimerAngle')) $('btnTimerAngle').disabled = false;
  syncAutoSaveButton();
  if ($('btnStartScan')) $('btnStartScan').disabled = false;
  if ($('btnScan15s')) $('btnScan15s').disabled = false;
}

/**
 * Hands-free MediaPipe Auto-Match Auto-Save (works seamlessly for Front, ±45°, Chin Up/Down,
 * AND auto-grabs ±90° profiles when turned far enough; prompts 3s Timer + Beep for Back/Top!).
 */
async function startPoseAutoCapture() {
  if (!state.scanStream || !state.autoSaveScan || state.scanTab !== 'clips') return;
  const angles = getScanAngles();
  stopScanAll();
  state.scanCancelled = false;
  const isHi = state.lang === 'hi';
  syncAutoSaveButton();
  $('btnStopScan').hidden = false;
  $('scanCue').textContent = isHi ? 'ऑफलाइन 478-लैंडमार्क इंजन तैयार…' : 'Starting live auto-match…';
  await initMediaPipe();
  if (!isMediaPipeReady() || state.scanCancelled || !state.scanStream || !state.autoSaveScan || state.scanTab !== 'clips') {
    if (!isMediaPipeReady() && !state.scanCancelled) {
      $('btnStopScan').hidden = true;
      $('scanCue').textContent = 'Auto-match unavailable — tap Snap / Timer / Upload!';
    }
    return;
  }
  $('scanGuide').classList.add('recording');
  $('scanDirArrow').classList.add('pulse');

  const firstIdx = state.clipSlots[state.activeAngleIdx] ? advanceToNextEmptyAngle(state.activeAngleIdx) : state.activeAngleIdx;
  if (firstIdx >= 0) state.activeAngleIdx = firstIdx;
  renderScanSlots();
  let ang = angles[state.activeAngleIdx];
  speakCue(isHi ? `ऑटो-सेव चालू। ${ang.hiVoice}` : `Auto-save active. ${ang.enVoice}`);

  let busy = false;
  let holdTicks = 0;
  let cooldownUntil = 0;
  poseAutoTimer = setInterval(async () => {
    if (state.scanCancelled || busy || !state.scanStream || $('scanModal').hidden || !$('scanVideo').videoWidth) return;
    if (Date.now() < cooldownUntil) return;
    const curAngles = getScanAngles();
    ang = curAngles[state.activeAngleIdx];
    if (!ang) return;

    // Back / Top cannot be face-detected; guide user calmly to tap 3s Timer or Upload!
    if (ang.id === 'back' || ang.id === 'top') {
      holdTicks = 0;
      $('scanGuide').classList.remove('matched');
      $('scanCue').textContent = isHi
        ? `${ang.arrow} ${ang.hiLabel}: 3s Timer दबाएँ (बीप के साथ सेव) या Flip ⇄ करें`
        : `${ang.arrow} ${ang.label}: tap 3s Timer (auto-beep!) or Upload`;
      return;
    }

    busy = true;
    try {
      const v = $('scanVideo');
      const dataUrl = snapVideoFrame(v, state.scanFacing === 'user');
      const im = await loadImage(dataUrl);
      const mp = enrichAnalysisWithMediaPipe(im, { detected: false, yaw: 0, pitch: 0 });
      if (mp.engine === 'mediapipe-478') {
        const y = mp.yaw || 0, p = mp.pitch || 0;
        const okEyes = (mp.neutralityScore ?? 100) >= 60;
        let hit = false;
        if (ang.id === 'front') hit = Math.abs(y) <= 12 && Math.abs(p) <= 10;
        else if (ang.id === 'left45' || ang.id === 'left') hit = y <= -18 && y >= -62;
        else if (ang.id === 'right45' || ang.id === 'right') hit = y >= 18 && y <= 62;
        else if (ang.id === 'left90') hit = y <= -50;
        else if (ang.id === 'right90') hit = y >= 50;
        else if (ang.id === 'up') hit = p >= 8;
        else if (ang.id === 'down') hit = p <= -8;

        if (hit && okEyes) {
          holdTicks++;
          $('scanGuide').classList.add('matched');
          $('scanCue').textContent = `${ang.arrow} Locked! Auto-saving… (${y}°/${p}°)`;
          if (holdTicks >= 2) {
            holdTicks = 0;
            cooldownUntil = Date.now() + 850;
            playBeep(980, 90, 0.14);
            if ($('scanFlash')) {
              $('scanFlash').hidden = false;
              setTimeout(() => { if ($('scanFlash')) $('scanFlash').hidden = true; }, 110);
            }
            state.clipSlots[state.activeAngleIdx] = {
              angleId: ang.id,
              thumbUrl: dataUrl,
              items: [{ dataUrl, angleId: ang.id, hintYaw: ang.hintYaw, hintPitch: ang.hintPitch, slotLabel: ang.label }],
            };
            const nextIdx = advanceToNextEmptyAngle(state.activeAngleIdx);
            $('scanGuide').classList.remove('matched');
            renderScanSlots();
            haptic(18);
            if (nextIdx >= 0) {
              const nxt = curAngles[nextIdx];
              showToast(`✓ ${ang.label} auto-saved! Next: ${nxt.label}`);
              speakCue(isHi ? `${ang.hiLabel} सेव हो गया! अब ${nxt.hiVoice}` : `${ang.label} saved! Now ${nxt.enVoice}`);
            } else {
              speakCue(isHi ? 'सभी एंगल सेव हो गए! 360° 3D हेड बन रहा है।' : 'All angles saved! Building your 360° 3D head.');
              stopScanAll();
              showToast(`All ${curAngles.length}/${curAngles.length} angles saved — building 3D Head!`);
              setTimeout(() => { build3DFrom5Clips(); }, 600);
            }
          }
        } else {
          holdTicks = 0;
          $('scanGuide').classList.remove('matched');
          $('scanCue').textContent = !okEyes
            ? `${ang.arrow} Open eyes · ${isHi ? ang.hiLabel : ang.label}`
            : `${ang.arrow} ${isHi ? ang.hiLabel : ang.label} · Yaw ${y}° / Pitch ${p}°`;
        }
      } else {
        holdTicks = 0;
        $('scanGuide').classList.remove('matched');
        $('scanCue').textContent = (ang.id === 'left90' || ang.id === 'right90')
          ? `${ang.arrow} Hold side profile & tap 3s Timer / Snap`
          : `${ang.arrow} Center face inside oval (${isHi ? ang.hiLabel : ang.label})`;
      }
    } catch {}
    busy = false;
  }, 190);
}

function runPrepCountdown(subText, voiceText, onReady) {
  if (state.scanPrepTimer) { clearInterval(state.scanPrepTimer); state.scanPrepTimer = null; }
  state.scanCancelled = false;
  let c = 3;
  $('scanCountdown').hidden = false;
  $('scanCountdownNum').textContent = String(c);
  $('scanCountdownSub').textContent = subText;
  playBeep(660, 80, 0.12);
  speakCue(voiceText);
  state.scanPrepTimer = setInterval(() => {
    if (state.scanCancelled) {
      clearInterval(state.scanPrepTimer);
      state.scanPrepTimer = null;
      $('scanCountdown').hidden = true;
      return;
    }
    c--;
    if (c <= 0) {
      clearInterval(state.scanPrepTimer);
      state.scanPrepTimer = null;
      $('scanCountdown').hidden = true;
      playBeep(1120, 140, 0.18);
      onReady();
    } else {
      $('scanCountdownNum').textContent = String(c);
      playBeep(720 + (3 - c) * 90, 75, 0.12);
      if (c === 1 && !('speechSynthesis' in window && window.speechSynthesis.speaking)) speakCue('1');
    }
  }, 950);
}

function timerSnapAngle(slotIdx = state.activeAngleIdx) {
  if (!state.scanStream || !$('scanVideo').videoWidth) {
    showToast('Camera unavailable — tap Upload in More ▾.');
    return;
  }
  const angles = getScanAngles();
  const ang = angles[slotIdx];
  if (!ang) return;
  const isHi = state.lang === 'hi';
  stopScanAll();
  $('btnStopScan').hidden = false;
  const voiceIntro = isHi
    ? `${ang.hiLabel}. ${ang.hiTip} तीन, दो, एक.`
    : `${ang.label}. ${ang.enTip} 3, 2, 1.`;
  runPrepCountdown(isHi ? ang.hiTip : ang.enTip, voiceIntro, () => {
    if ($('scanFlash')) {
      $('scanFlash').hidden = false;
      setTimeout(() => { if ($('scanFlash')) $('scanFlash').hidden = true; }, 120);
    }
    snapAnglePhoto(slotIdx);
    stopScanAll();
    if (state.autoSaveScan && state.scanTab === 'clips') startPoseAutoCapture();
  });
}

function syncVoiceButton() {
  const btn = $('btnScanVoice');
  if (!btn) return;
  btn.classList.toggle('on', state.voiceGuide);
  btn.setAttribute('aria-pressed', String(state.voiceGuide));
  btn.textContent = state.voiceGuide ? '🔊' : '🔇';
}

function switchScanTab(tab) {
  state.scanTab = tab;
  document.querySelectorAll('.scan-tab').forEach((b) => {
    const on = b.dataset.scantab === tab;
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', String(on));
  });
  $('scanPaneClips').hidden = tab !== 'clips';
  $('scanPaneAuto').hidden = tab !== 'auto';
  $('scanPaneGallery').hidden = tab !== 'gallery';
  const camErr = !$('scanError').hidden;
  $('scanDirBanner').hidden = tab === 'gallery' || camErr;
  $('scanCue').hidden = tab === 'gallery' || camErr;
  if (tab === 'auto') {
    renderAutoRoadmap(-1, 2);
    $('scanDirArrow').textContent = '●';
    $('scanDirText').textContent = state.lang === 'hi' ? `${getScanAngles().length}-एंगल प्लान` : `${getScanAngles().length}-Angle Plan`;
  } else if (tab === 'clips') {
    renderScanSlots();
  }
}

function renderAutoRoadmap(activeIdx = -1, perSec = 2) {
  const box = $('scanAutoRoadmap');
  if (!box) return;
  const isHi = state.lang === 'hi';
  box.innerHTML = '';
  getScanAngles().forEach((ang, i) => {
    const chip = document.createElement('span');
    chip.className = 'scan-chip' + (i === activeIdx ? ' active' : (activeIdx > i ? ' done' : ''));
    chip.textContent = `${i + 1}. ${ang.arrow} ${isHi ? ang.hiLabel : ang.label}`;
    box.appendChild(chip);
  });
}

function renderScanSlots() {
  const grid = $('scanSlotsGrid');
  if (!grid) return;
  const angles = getScanAngles();
  const isHi = state.lang === 'hi';
  if (state.activeAngleIdx >= angles.length) state.activeAngleIdx = 0;
  const active = angles[state.activeAngleIdx] || angles[0];
  let doneCount = 0;
  grid.innerHTML = '';

  angles.forEach((ang, i) => {
    const slot = state.clipSlots[i];
    if (slot) doneCount++;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'scan-slot' + (i === state.activeAngleIdx ? ' active' : '') + (slot ? ' done' : '');
    if (slot?.thumbUrl) {
      btn.innerHTML = `<img class="scan-slot-thumb" src="${slot.thumbUrl}" alt="${ang.label}" /><span>${isHi ? ang.hiLabel : ang.label}</span><span class="scan-slot-check">✓</span>`;
    } else {
      btn.innerHTML = `<span class="scan-slot-arrow">${ang.arrow}</span><span>${i + 1}. ${isHi ? ang.hiLabel : ang.label}</span>`;
    }
    btn.addEventListener('click', () => {
      state.activeAngleIdx = i;
      renderScanSlots();
      speakCue(isHi ? ang.hiTip : ang.enTip);
      const sel = grid.children[i];
      if (sel?.scrollIntoView) sel.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    });
    grid.appendChild(btn);
  });

  const activeDone = !!state.clipSlots[state.activeAngleIdx];
  $('scanDirArrow').textContent = active.arrow;
  $('scanDirText').textContent = `${state.activeAngleIdx + 1}/${angles.length} ${isHi ? active.hiLabel : active.label}${activeDone ? ' ✓' : ''}`;
  if ($('scanActiveInfo')) {
    $('scanActiveInfo').innerHTML = isHi
      ? `<b>${active.arrow} ${active.hiLabel}:</b> ${active.hiTip}`
      : `<b>${active.arrow} ${active.label}:</b> ${active.enTip}`;
  }
  if ($('btnRecordAngle')) {
    $('btnRecordAngle').textContent = activeDone
      ? (isHi ? `फिर रिकॉर्ड (${state.clipDurationSec}s)` : `Retake Clip (${state.clipDurationSec}s)`)
      : (isHi ? `क्लिप रिकॉर्ड (${state.clipDurationSec}s)` : `Record Clip (${state.clipDurationSec}s)`);
  }
  if ($('scanShutterLabel')) {
    $('scanShutterLabel').textContent = active.needsTimer
      ? (isHi ? '3s टाइमर' : '3s Timer')
      : (isHi ? 'स्नैप' : 'Snap');
  }
  if ($('scanShutterIcon')) $('scanShutterIcon').textContent = active.needsTimer ? '⏱' : '◎';
  $('scanCue').textContent = active.needsTimer
    ? (isHi ? `${active.arrow} ${active.hiLabel}: 3s Timer दबाएँ या ⇄ Rear Cam` : `${active.arrow} ${active.label}: tap 3s Timer (auto-beep) or ⇄ Cam`)
    : (isHi ? `${active.arrow} ${active.hiLabel} — ${active.hiTip}` : `${active.arrow} ${active.label} — ${active.enTip}`);

  const buildBtn = $('btnBuild5Clip3D');
  buildBtn.disabled = doneCount === 0;
  buildBtn.classList.toggle('ready', doneCount >= 3);
  buildBtn.textContent = isHi
    ? `3D मॉडल (${doneCount}/${angles.length})`
    : `Build 3D (${doneCount}/${angles.length})`;
  syncScanModePills();
}

function advanceToNextEmptyAngle(fromIdx) {
  const angles = getScanAngles();
  for (let offset = 1; offset <= angles.length; offset++) {
    const idx = (fromIdx + offset) % angles.length;
    if (!state.clipSlots[idx]) {
      state.activeAngleIdx = idx;
      return idx;
    }
  }
  return -1;
}

async function openScanModal() {
  $('scanModal').hidden = false;
  $('scanError').hidden = true;
  $('scanCue').hidden = false;
  $('scanGuide').hidden = false;
  if ($('scanMoreDrawer')) $('scanMoreDrawer').hidden = true;
  if ($('btnToggleScanMore')) {
    $('btnToggleScanMore').setAttribute('aria-expanded', 'false');
    $('btnToggleScanMore').textContent = 'More ▾';
  }
  if ($('scanSlotsGrid')) $('scanSlotsGrid').hidden = true;
  if ($('scanManualDockRow')) $('scanManualDockRow').hidden = true;
  if ($('scanModePills')) $('scanModePills').hidden = true;
  updateScanLiveChips(new Set());
  const ov = $('scanLiveOverlay');
  if (ov) ov.getContext('2d')?.clearRect(0, 0, ov.width, ov.height);
  stopScanAll();
  syncVoiceButton();
  syncScanModePills();
  switchScanTab(state.scanTab || 'clips');
  renderScanSlots();
  if ($('scanDirArrow')) $('scanDirArrow').textContent = '●';
  if ($('scanDirText')) $('scanDirText').textContent = '1-Video Auto Scan';
  if ($('scanCue')) $('scanCue').textContent = state.lang === 'hi'
    ? 'Start दबाएँ — धीरे-धीरे सीधा, बाएँ, दाएँ घुमाएँ'
    : 'Tap Start — slowly turn left, center, right';
  renderAutoRoadmap(-1, 2);

  const v = $('scanVideo');
  if (v) v.style.transform = state.scanFacing === 'user' ? 'scaleX(-1)' : 'none';

  if (!navigator.mediaDevices?.getUserMedia) {
    $('scanError').hidden = false;
    $('scanGuide').hidden = true;
    $('scanDirBanner').hidden = true;
    $('scanCue').hidden = true;
    $('scanError').textContent = 'Camera unavailable — tap Video button below to upload 1 video!';
    return;
  }
  try {
    state.scanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: state.scanFacing } }, audio: false });
    $('scanVideo').srcObject = state.scanStream;
  } catch (e) {
    $('scanError').hidden = false;
    $('scanGuide').hidden = true;
    $('scanDirBanner').hidden = true;
    $('scanCue').hidden = true;
    $('scanError').textContent = `Camera unavailable (${e.name}). Tap Video button below to upload 1 video!`;
  }
}

function recordAngleClip(slotIdx = state.activeAngleIdx) {
  if (!state.scanStream || !$('scanVideo').videoWidth) {
    showToast('Camera unavailable — tap Upload Angle in More ▾.');
    return;
  }
  const angles = getScanAngles();
  const ang = angles[slotIdx];
  const durSec = state.clipDurationSec || 3;
  const durMs = durSec * 1000;
  const isHi = state.lang === 'hi';

  $('btnRecordAngle').disabled = true;
  $('btnSnapAngle').disabled = true;
  $('btnUploadAngle').disabled = true;
  $('btnStopScan').hidden = false;
  $('scanDirArrow').textContent = ang.arrow;
  $('scanDirText').textContent = `${slotIdx + 1}/${angles.length} ${isHi ? ang.hiLabel : ang.label} · ${durSec}s`;

  const subTxt = isHi ? ang.hiTip : ang.enTip;
  const voiceIntro = isHi
    ? `${ang.hiLabel}. ${ang.hiTip} तीन, दो, एक.`
    : `${ang.label}. ${ang.enTip} 3, 2, 1.`;

  runPrepCountdown(subTxt, voiceIntro, () => {
    $('scanProgress').hidden = false;
    $('scanGuide').classList.add('recording');
    $('scanDirArrow').classList.add('pulse');
    speakCue(isHi ? ang.hiVoice : ang.enVoice);

    const sampleTarget = 8;
    const step = durMs / (sampleTarget - 1);
    const candidates = [];
    const t0 = performance.now();
    let next = 0;

    const tick = async () => {
      if (state.scanCancelled) { stopScanAll(); return; }
      const elap = performance.now() - t0;
      const rem = Math.max(0, (durMs - elap) / 1000);
      $('scanProgressBar').style.width = `${Math.min(100, (elap / durMs) * 100)}%`;
      $('scanCue').textContent = `${ang.arrow} ${isHi ? ang.hiLabel : ang.label} · Hold ${rem.toFixed(1)}s`;

      if (elap >= next && candidates.length < sampleTarget) {
        const dataUrl = snapVideoFrame($('scanVideo'), state.scanFacing === 'user');
        candidates.push({ dataUrl, progress: elap / durMs });
        next += step;
      }
      if (elap < durMs) {
        requestAnimationFrame(tick);
      } else {
        const scored = [];
        for (const c of candidates) {
          let sharp = 1;
          try {
            const im = await loadImage(c.dataUrl);
            const off = document.createElement('canvas');
            off.width = 240; off.height = Math.round((im.height / Math.max(1, im.width)) * 240);
            off.getContext('2d').drawImage(im, 0, 0, off.width, off.height);
            sharp = computeFrameSharpness(off) * (0.85 + c.progress * 0.35);
          } catch {}
          scored.push({ dataUrl: c.dataUrl, sharp });
        }
        const best = scored.sort((a, b) => b.sharp - a.sharp).slice(0, ang.id === 'back' || ang.id === 'top' ? 1 : 3);
        const items = best.map((b) => ({
          dataUrl: b.dataUrl,
          angleId: ang.id,
          hintYaw: ang.hintYaw,
          hintPitch: ang.hintPitch,
          slotLabel: ang.label,
        }));
        state.clipSlots[slotIdx] = {
          angleId: ang.id,
          thumbUrl: best[0]?.dataUrl || '',
          items,
        };
        stopScanAll();
        const nextIdx = advanceToNextEmptyAngle(slotIdx);
        renderScanSlots();
        playBeep(980, 95, 0.15);
        if (nextIdx >= 0) {
          const nxt = angles[nextIdx];
          speakCue(isHi ? `${ang.hiLabel} हो गया! अब ${nxt.hiLabel} लें।` : `${ang.label} saved! Next: ${nxt.label}.`);
          showToast(`${ang.label} clip saved! Next: ${nxt.label}`);
        } else {
          speakCue(isHi ? 'सभी एंगल तैयार! अब 3D मॉडल बनाएँ।' : 'All angles ready! Tap Build 3D.');
          showToast(`All ${angles.length}/${angles.length} angles captured — tap Build 3D!`);
        }
        haptic(16);
      }
    };
    requestAnimationFrame(tick);
  });
}

function snapAnglePhoto(slotIdx = state.activeAngleIdx) {
  if (!state.scanStream || !$('scanVideo').videoWidth) {
    showToast('Camera unavailable — tap Upload Angle in More ▾.');
    return;
  }
  const angles = getScanAngles();
  const ang = angles[slotIdx];
  const isHi = state.lang === 'hi';
  const dataUrl = snapVideoFrame($('scanVideo'), state.scanFacing === 'user');
  state.clipSlots[slotIdx] = {
    angleId: ang.id,
    thumbUrl: dataUrl,
    items: [{ dataUrl, angleId: ang.id, hintYaw: ang.hintYaw, hintPitch: ang.hintPitch, slotLabel: ang.label }],
  };
  const nextIdx = advanceToNextEmptyAngle(slotIdx);
  renderScanSlots();
  speakCue(nextIdx >= 0
    ? (isHi ? `${ang.hiLabel} फोटो सेव! अब ${angles[nextIdx].hiLabel}।` : `${ang.label} saved! Next: ${angles[nextIdx].label}.`)
    : (isHi ? 'सभी एंगल तैयार!' : 'All angles ready!'));
  haptic(14);
}

async function handleAngleUpload(file, slotIdx = state.activeAngleIdx) {
  if (!file) return;
  const angles = getScanAngles();
  const ang = angles[slotIdx];
  const isHi = state.lang === 'hi';
  if (file.type.startsWith('image/')) {
    const dataUrl = await new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = (ev) => res(ev.target.result);
      r.onerror = rej;
      r.readAsDataURL(file);
    });
    state.clipSlots[slotIdx] = {
      angleId: ang.id,
      thumbUrl: dataUrl,
      items: [{ dataUrl, angleId: ang.id, hintYaw: ang.hintYaw, hintPitch: ang.hintPitch, slotLabel: ang.label }],
    };
    advanceToNextEmptyAngle(slotIdx);
    renderScanSlots();
    showToast(`${ang.label} photo added!`);
    return;
  }
  if (file.type.startsWith('video/')) {
    $('scanCue').textContent = `Reading ${ang.label} clip offline...`;
    const url = URL.createObjectURL(file);
    try {
      const v = document.createElement('video');
      v.muted = true; v.playsInline = true; v.src = url;
      await new Promise((res, rej) => { v.onloadedmetadata = res; v.onerror = rej; });
      const dur = Math.min(Math.max(v.duration || 2, 0.8), 15);
      const count = 8;
      const off = document.createElement('canvas');
      off.width = Math.min(640, v.videoWidth || 640);
      off.height = Math.round(((v.videoHeight || 854) / Math.max(1, v.videoWidth || 640)) * off.width);
      const cx = off.getContext('2d');
      const candidates = [];
      for (let i = 0; i < count; i++) {
        const t = Math.min(dur - 0.05, (i / Math.max(1, count - 1)) * dur);
        v.currentTime = Math.max(0, t);
        await new Promise((r) => {
          const tm = setTimeout(r, 800);
          v.onseeked = () => { clearTimeout(tm); r(); };
        });
        cx.drawImage(v, 0, 0, off.width, off.height);
        const sharp = computeFrameSharpness(off) * (0.85 + (i / count) * 0.35);
        candidates.push({ dataUrl: off.toDataURL('image/jpeg', 0.88), sharp });
      }
      const best = candidates.sort((a, b) => b.sharp - a.sharp).slice(0, ang.id === 'back' || ang.id === 'top' ? 1 : 3);
      state.clipSlots[slotIdx] = {
        angleId: ang.id,
        thumbUrl: best[0]?.dataUrl || '',
        items: best.map((b) => ({
          dataUrl: b.dataUrl, angleId: ang.id, hintYaw: ang.hintYaw, hintPitch: ang.hintPitch, slotLabel: ang.label,
        })),
      };
      advanceToNextEmptyAngle(slotIdx);
      renderScanSlots();
      showToast(isHi ? `${ang.hiLabel} वीडियो से बेस्ट फ्रेम लिए गए!` : `${ang.label} clip added!`);
    } catch {
      showToast(`Could not read ${ang.label} video clip.`);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

async function build3DFrom5Clips() {
  const allItems = [];
  state.clipSlots.forEach((slot) => {
    if (slot?.items?.length) allItems.push(...slot.items);
  });
  if (!allItems.length) {
    showToast('Capture or upload at least 1 angle first.');
    return;
  }
  stopScanAll();
  $('scanModal').hidden = true;
  stopStream(state.scanStream); state.scanStream = null;
  await ingestScanFrames(allItems);
}

function updateScanLiveChips(seenSet) {
  const wrap = $('scanLivePartChips');
  if (!wrap) return;
  wrap.querySelectorAll('span[data-lp]').forEach((el) => {
    el.classList.toggle('hit', Boolean(seenSet && seenSet.has(el.dataset.lp)));
  });
}

function drawLiveCameraParts(overlay, landmarks, view) {
  if (!overlay) return;
  const rect = overlay.getBoundingClientRect();
  const cw = Math.max(1, Math.round(rect.width || 480));
  const ch = Math.max(1, Math.round(rect.height || 640));
  if (overlay.width !== cw || overlay.height !== ch) {
    overlay.width = cw;
    overlay.height = ch;
  }
  const ctx = overlay.getContext('2d');
  ctx.clearRect(0, 0, cw, ch);
  if (!landmarks || landmarks.length < 468) return;

  const pt = (i) => ({ x: landmarks[i].x * cw, y: landmarks[i].y * ch });
  const drawTag = (label, x, y, color = '#7dffb2') => {
    ctx.save();
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill();
    ctx.font = '700 10px system-ui, sans-serif';
    const tw = ctx.measureText(label).width + 10;
    ctx.fillStyle = 'rgba(12, 34, 22, 0.80)';
    ctx.beginPath(); ctx.roundRect(x - tw * 0.5, y - 20, tw, 15, 6); ctx.fill();
    ctx.fillStyle = color;
    ctx.textAlign = 'center';
    ctx.fillText(label, x, y - 9);
    ctx.restore();
  };

  // Subtle face oval outline
  ctx.save();
  ctx.strokeStyle = 'rgba(125, 255, 178, 0.55)';
  ctx.lineWidth = 1.6;
  const ovalIdx = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];
  ctx.beginPath();
  ovalIdx.forEach((idx, k) => {
    const p = pt(idx);
    if (k === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y);
  });
  ctx.closePath();
  ctx.stroke();
  ctx.restore();

  drawTag('Forehead', pt(151).x, pt(151).y);
  drawTag('L Eye', (pt(33).x + pt(133).x) * 0.5, (pt(33).y + pt(133).y) * 0.5);
  drawTag('R Eye', (pt(362).x + pt(263).x) * 0.5, (pt(362).y + pt(263).y) * 0.5);
  drawTag('Nose', pt(1).x, pt(1).y);
  drawTag('Lips', (pt(13).x + pt(14).x) * 0.5, (pt(13).y + pt(14).y) * 0.5 + 14);
  drawTag('Chin', pt(152).x, pt(152).y + 18);
  if (view?.isNegSide) drawTag('L Ear', pt(234).x - 18, pt(234).y, '#ffd166');
  if (view?.isPosSide) drawTag('R Ear', pt(454).x + 18, pt(454).y, '#ffd166');
}

/* ---------- Map Found — User-Approved Part Attach Popup ---------- */
let pendingAttach = null;

function openPartAttachModal(result, frameObj) {
  const modal = $('partAttachModal');
  const grid = $('partAttachGrid');
  const meta = $('partAttachMeta');
  const title = $('partAttachTitle');
  const desc = $('partAttachDesc');
  const yesBtn = $('btnAttachPartsYes');
  const noBtn = $('btnAttachPartsNo');
  if (!modal || !grid) return;

  pendingAttach = { result, frameObj };
  const isHi = state.lang === 'hi';
  const viewLbl = isHi ? (result.viewLabelHi || result.viewLabelEn) : (result.viewLabelEn || result.side);
  if (title) title.textContent = isHi ? 'मैप मिला — 3D हेड पर लगाएँ?' : 'Map Found — Attach to 3D Head?';
  if (meta) meta.textContent = `${viewLbl} · ${result.candidates.length} part${result.candidates.length === 1 ? '' : 's'} · Sharpness ${result.sharpness || 'OK'}`;
  if (desc) {
    desc.textContent = isHi
      ? 'जो पार्ट्स लगाने हैं उन्हें चेक रखें। अनचेक पार्ट्स पर आपका पुराना 3D मॉडल सुरक्षित रहेगा।'
      : 'Check the parts you want to attach. Unchecked parts keep your current 3D model unchanged.';
  }
  if (yesBtn) yesBtn.textContent = isHi ? 'हाँ, लगा दो' : 'Yes, Attach';
  if (noBtn) noBtn.textContent = isHi ? 'नहीं, छोड़ो' : 'No, Skip';

  grid.innerHTML = '';
  for (const c of result.candidates) {
    const lbl = document.createElement('label');
    const preChecked = c.isBetter || c.isEar || c.isHair;
    lbl.className = `attach-part-card${preChecked ? ' checked' : ''}`;
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.value = c.id;
    cb.checked = preChecked;
    cb.addEventListener('change', () => lbl.classList.toggle('checked', cb.checked));

    const img = document.createElement('img');
    img.src = c.dataUrl || '';
    img.alt = c.labelEn;

    const name = document.createElement('strong');
    name.textContent = isHi ? c.labelHi : c.labelEn;

    const status = document.createElement('span');
    if (c.prevScore === 0) {
      status.className = 'attach-badge-better';
      status.textContent = `${c.score}% · New`;
    } else if (c.score >= c.prevScore + 2) {
      status.className = 'attach-badge-better';
      status.textContent = `${c.score}% ↑ (${c.prevScore}%)`;
    } else {
      status.textContent = `${c.score}% · Same`;
    }

    lbl.append(cb, img, name, status);
    grid.appendChild(lbl);
  }
  modal.hidden = false;
}

function closePartAttachModal(skipped = false) {
  const modal = $('partAttachModal');
  if (modal) modal.hidden = true;
  if (skipped && pendingAttach) {
    const isHi = state.lang === 'hi';
    const msg = isHi
      ? 'छोड़ दिया गया — आपका पुराना 3D मॉडल वैसा ही सुरक्षित है।'
      : 'Skipped — your previous 3D model is unchanged.';
    setLiveBuildAlert(msg, 'info');
    showToast(msg);
  }
  pendingAttach = null;
}

function applyApprovedPartAttachments() {
  if (!pendingAttach) return;
  const grid = $('partAttachGrid');
  const chosenIds = Array.from(grid?.querySelectorAll('input[type="checkbox"]:checked') || []).map((el) => el.value);
  const { result, frameObj } = pendingAttach;
  const isHi = state.lang === 'hi';

  if (!chosenIds.length) {
    closePartAttachModal(true);
    return;
  }

  head3d.partOverrides = head3d.partOverrides || {};
  const attachedNames = [];
  for (const id of chosenIds) {
    const cand = result.candidates.find((c) => c.id === id);
    if (!cand) continue;
    const srcFrame = cand.frameObj || frameObj;
    const entry = { frame: srcFrame, view: cand.view || result.view };
    if (id === 'hairCrown') {
      state.scanFrames = [...(state.scanFrames || []).filter((f) => f.angleId !== 'top'), { ...srcFrame, angleId: 'top' }];
    } else {
      liveBuild.bestScores[id] = cand.score;
      liveBuild.bestFrames[id] = srcFrame;
      head3d.partOverrides[id] = entry;
      // Avoid overwriting consensus list duplicates
      if (!state.scanFrames.includes(srcFrame)) state.scanFrames.push(srcFrame);
    }
    attachedNames.push(isHi ? cand.labelHi : cand.labelEn);
  }

  const allFrames = [...new Set([...(state.scanFrames || []), ...getLiveUniqueFrames()])].filter((f) => f && f.image && f.analysis);
  if (allFrames.length) {
    const consensus = aggregateScanProfiles(allFrames.filter((f) => f.angleId !== 'top' && f.angleId !== 'back')) || state.analysis;
    state.analysis = consensus;
    state.mode3d = true;
    state.hairOn3D = false;
    head3d.showAtlas = false;
    if ($('stage3dCard')) $('stage3dCard').hidden = false;
    if ($('livePartsPanel')) $('livePartsPanel').hidden = false;
    head3d.buildAtlas(allFrames, state.analysis, { partOverrides: head3d.partOverrides });
    const targetYaw = result.view?.isNegSide ? -46 : result.view?.isPosSide ? 46 : 0;
    head3d.setPose(targetYaw, result.view?.isUp ? 16 : 6);
    updateStage3dCard();
    renderLivePartsPanel(true);
    renderCanvas();
  }

  const modal = $('partAttachModal');
  if (modal) modal.hidden = true;
  pendingAttach = null;

  const summary = attachedNames.slice(0, 5).join(', ');
  const msg = isHi ? `अटैच हो गया: ${summary}` : `Attached to 3D head: ${summary}`;
  setLiveBuildAlert(msg, 'success');
  showToast(msg);
  syncLiveBuildUI();
}

async function handlePartPhotoFile(file) {
  if (!file || !file.type.startsWith('image/')) {
    const msg = state.lang === 'hi' ? 'फोटो इनवैलिड है — कृपया कोई इमेज चुनें।' : 'Photo is invalid — please select an image file.';
    setLiveBuildAlert(msg, 'error');
    showToast(msg);
    return;
  }
  const isHi = state.lang === 'hi';
  try {
    setLiveBuildAlert(isHi ? 'फोटो एनालाइज हो रही है...' : 'Analyzing photo offline…', 'info');
    await Promise.all([initMediaPipe(), loadCanonicalFaceOBJ()]);
    const dataUrl = await new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = (ev) => res(ev.target.result);
      r.onerror = rej;
      r.readAsDataURL(file);
    });
    const img = await loadImage(dataUrl);
    const sharp = computeFrameSharpness(img);
    const rawAn = analyzeFaceOffline(img, null);
    const mp = enrichAnalysisWithMediaPipe(img, rawAn);
    const result = analyzePhotoFor3DAttach(img, mp, sharp, liveBuild.bestScores);

    if (!result.valid) {
      const errMsg = isHi ? result.reasonHi : result.reasonEn;
      setLiveBuildAlert(errMsg, 'error');
      showToast(errMsg);
      return;
    }

    const frameObj = {
      dataUrl,
      image: img,
      analysis: mp,
      angleId: result.side === 'left' ? 'left45' : result.side === 'right' ? 'right45' : result.side === 'up' ? 'top' : 'front',
      frameIdx: ++liveBuild.frameCounter - 1,
      view: result.view,
    };

    const hasExistingModel = Boolean(head3d.atlasCanvas && (Object.keys(liveBuild.bestScores).length > 0 || state.mode3d));
    if (!hasExistingModel) {
      // First-time model: attach immediately with zero friction!
      state.baseImage = img;
      state.analysis = mp;
      state.scanFrames = [frameObj];
      state.mode3d = true;
      state.hairOn3D = false;
      for (const c of result.candidates) {
        if (!c.isHair) {
          liveBuild.bestScores[c.id] = c.score;
          liveBuild.bestFrames[c.id] = frameObj;
        }
      }
      if ($('stage3dCard')) $('stage3dCard').hidden = false;
      if ($('livePartsPanel')) $('livePartsPanel').hidden = false;
      head3d.buildAtlas([frameObj], mp);
      updateStage3dCard();
      renderLivePartsPanel(true);
      renderCanvas();
      setLiveBuildAlert(isHi ? `मैप मिला (${result.viewLabelHi}) — बेस मॉडल बन गया!` : `Map found (${result.viewLabelEn}) — Base 3D model built!`, 'success');
      syncLiveBuildUI();
      return;
    }

    // Existing model: ALWAYS ask Yes/No per part instead of silently overwriting!
    setLiveBuildAlert(isHi ? `मैप मिला: ${result.viewLabelHi}` : `Map found: ${result.viewLabelEn}`, 'success');
    openPartAttachModal(result, frameObj);
  } catch (err) {
    const msg = isHi ? 'फोटो इनवैलिड है या पढ़ी नहीं जा सकी।' : `Photo is invalid (${err?.message || 'read error'}).`;
    setLiveBuildAlert(msg, 'error');
    showToast(msg);
  }
}

/* ---------- Continuous Live Hidden-Camera → 3D Dummy-Head Builder ---------- */
const liveBuild = {
  active: false,
  mode: 'idle', // 'idle' | 'base' | 'refine'
  showVideo: false,
  facing: 'user',
  stream: null,
  timer: null,
  refineTimer: null,
  refineEndsAt: 0,
  refineImproved: [],
  refinePending: null, // { bestView, candidates: { [partId]: candidateWithFrame } }
  busy: false,
  bestScores: {},
  bestFrames: {},
  frameCounter: 0,
  snapCount: 0,
  lastAlertMsg: '',
};

function setLiveBuildAlert(msg = '', kind = 'error') {
  const el = $('liveBuildAlert');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('success', 'info');
  if (msg && (kind === 'success' || kind === 'info')) el.classList.add(kind);
  el.hidden = !msg;
}

function syncLiveBuildUI() {
  const startBtn = $('btnLiveBuildStart');
  const refineBtn = $('btnRefineModel');
  const vidBtn = $('btnToggleLiveVideo');
  const flipBtn = $('btnLiveBuildFlip');
  const resetBtn = $('btnLiveBuildReset');
  const pip = $('liveCamPip');
  const video = $('liveBuildVideo');

  const isBase = liveBuild.active && liveBuild.mode === 'base';
  const isRefine = liveBuild.active && liveBuild.mode === 'refine';
  const hasModel = Boolean(state.baseImage || Object.keys(liveBuild.bestFrames).length || state.scanFrames.length);
  const remSec = isRefine ? Math.max(1, Math.ceil((liveBuild.refineEndsAt - Date.now()) / 1000)) : 5;

  if (startBtn) {
    startBtn.hidden = isRefine;
    startBtn.classList.toggle('active', isBase);
    startBtn.textContent = isBase ? '■ Done / Lock' : '● Base Model';
  }
  if (refineBtn) {
    refineBtn.hidden = isBase || !hasModel;
    refineBtn.classList.toggle('active', isRefine);
    refineBtn.textContent = isRefine ? `■ Stop (${remSec}s)` : '↺ Refine Model (5s)';
  }
  if (vidBtn) {
    vidBtn.hidden = !liveBuild.active;
    vidBtn.setAttribute('aria-pressed', String(liveBuild.showVideo));
    vidBtn.textContent = liveBuild.showVideo ? 'Hide Video' : 'Show Video';
  }
  if (flipBtn) flipBtn.hidden = !liveBuild.active;
  if (resetBtn) resetBtn.hidden = !liveBuild.active && !Object.keys(liveBuild.bestFrames).length;
  if (pip) {
    // Keep element rendered (non-display:none) while active so mobile browsers keep decoding frames!
    pip.hidden = !liveBuild.active;
    pip.classList.toggle('pip-hidden', liveBuild.active && !liveBuild.showVideo);
  }
  if (video) video.style.transform = liveBuild.facing === 'user' ? 'scaleX(-1)' : 'none';
}

function getLiveUniqueFrames() {
  const seen = new Set();
  const out = [];
  for (const f of Object.values(liveBuild.bestFrames)) {
    if (!f || seen.has(f)) continue;
    seen.add(f);
    out.push(f);
  }
  return out;
}

function stopLiveBuild(lock = true) {
  const wasMode = liveBuild.mode;
  const pendingRef = liveBuild.refinePending;
  if (liveBuild.timer) {
    clearTimeout(liveBuild.timer);
    clearInterval(liveBuild.timer);
    liveBuild.timer = null;
  }
  if (liveBuild.refineTimer) {
    clearInterval(liveBuild.refineTimer);
    liveBuild.refineTimer = null;
  }
  stopStream(liveBuild.stream);
  liveBuild.stream = null;
  liveBuild.active = false;
  liveBuild.mode = 'idle';
  liveBuild.refineEndsAt = 0;
  liveBuild.refineImproved = [];
  liveBuild.refinePending = null;
  liveBuild.busy = false;
  liveBuild.showVideo = false;
  const video = $('liveBuildVideo');
  if (video) video.srcObject = null;
  const ov = $('liveBuildOverlay');
  if (ov) ov.getContext('2d')?.clearRect(0, 0, ov.width, ov.height);

  head3d.livePasteLabel = '';
  syncLiveBuildUI();

  if (lock) {
    const isHi = state.lang === 'hi';
    if (wasMode === 'refine') {
      const candList = pendingRef ? Object.values(pendingRef.candidates || {}).sort((a, b) => b.score - a.score) : [];
      if (candList.length > 0) {
        const result = {
          valid: true,
          side: pendingRef.side,
          view: pendingRef.view,
          viewLabelEn: pendingRef.viewLabelEn,
          viewLabelHi: pendingRef.viewLabelHi,
          sharpness: pendingRef.sharpness,
          candidates: candList,
        };
        setLiveBuildAlert(isHi ? 'मैप मिला — कौन से पार्ट अटैच करें?' : 'Map found — choose parts to attach!', 'success');
        openPartAttachModal(result, pendingRef.frameObj);
      } else {
        const msg = isHi
          ? 'फोटो इनवैलिड या कोई बेहतर चेहरा/पार्ट नहीं मिला — पुराना मॉडल सुरक्षित रखा गया।'
          : 'No valid or clearer face/part found — kept previous model unchanged.';
        setLiveBuildAlert(msg, 'info');
        showToast(msg);
      }
      renderCanvas();
      return;
    }

    const unique = getLiveUniqueFrames();
    const lockedCount = Object.keys(liveBuild.bestScores).length;
    if (unique.length) {
      state.scanFrames = [...unique].sort((a, b) => (a.analysis.yaw || 0) - (b.analysis.yaw || 0));
      const consensus = aggregateScanProfiles(unique) || state.analysis;
      state.analysis = consensus;
      head3d.buildAtlas(state.scanFrames, state.analysis);
    }
    head3d.reset();
    updateStage3dCard();
    renderLivePartsPanel(true);
    renderCanvas();
    if (lockedCount > 0) {
      showToast(isHi
        ? `बेस मॉडल लॉक हुआ! ${lockedCount}/10 पार्ट्स लाइव चिपके।`
        : `Base Model locked! ${lockedCount}/10 parts pasted live.`);
    }
  }
}

function resetLiveBuildParts() {
  liveBuild.bestScores = {};
  liveBuild.bestFrames = {};
  liveBuild.refinePending = null;
  liveBuild.frameCounter = 0;
  liveBuild.snapCount = 0;
  liveBuild.lastAlertMsg = '';
  head3d.partOverrides = {};
  setLiveBuildAlert('');
  head3d.livePasteLabel = liveBuild.active ? 'LIVE · Scanning (1s)…' : '';
  if (state.baseImage && state.analysis && !liveBuild.active) {
    head3d.buildAtlas([{ image: state.baseImage, analysis: state.analysis }], state.analysis, { partOverrides: {} });
  }
  renderLivePartsPanel(true);
  renderCanvas();
  syncLiveBuildUI();
  showToast('Live part slots cleared — turn head slowly!');
}

function toggleLiveBuildVideo() {
  if (!liveBuild.active) return;
  liveBuild.showVideo = !liveBuild.showVideo;
  syncLiveBuildUI();
}

async function flipLiveBuildCamera() {
  if (!liveBuild.active) return;
  liveBuild.facing = liveBuild.facing === 'user' ? 'environment' : 'user';
  stopStream(liveBuild.stream);
  liveBuild.stream = null;
  syncLiveBuildUI();
  try {
    liveBuild.stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: liveBuild.facing }, width: { ideal: 640 }, height: { ideal: 854 } },
      audio: false,
    });
    const v = $('liveBuildVideo');
    if (v) {
      v.srcObject = liveBuild.stream;
      v.play?.().catch(() => {});
    }
    setLiveBuildAlert('');
  } catch (e) {
    liveBuild.facing = liveBuild.facing === 'user' ? 'environment' : 'user';
    setLiveBuildAlert(`Camera switch unavailable (${e.name}).`);
    syncLiveBuildUI();
  }
}

async function startRefineModel() {
  if (liveBuild.active) {
    stopLiveBuild(true);
    return;
  }
  await startLiveBuild('refine', 5000);
}

async function startLiveBuild(mode = 'base', durationMs = 0) {
  if (liveBuild.active) {
    stopLiveBuild(true);
    return;
  }
  const isRefine = mode === 'refine';

  try {
    // Close scan modal if open & immediately open the 3D card!
    stopScanAll();
    if ($('scanModal')) $('scanModal').hidden = true;
    stopStream(state.scanStream);
    state.scanStream = null;
    setLiveBuildAlert('');

    state.mode3d = true;
    state.hairOn3D = false;
    head3d.showAtlas = false;
    head3d.livePasteLabel = isRefine ? 'REFINE (5s) · Preparing camera…' : 'BASE · Loading AI…';
    if ($('stage3dCard')) $('stage3dCard').hidden = false;
    if ($('livePartsPanel')) $('livePartsPanel').hidden = false;
    updateStage3dCard();

    await Promise.all([initMediaPipe(), loadCanonicalFaceOBJ()]);

    // Build the bare 3D dummy head & initial part tiles immediately even when
    // launched straight from the 3D Scan modal before clicking "3D Model"!
    if (state.baseImage && state.analysis) {
      if (isMediaPipeReady() && state.analysis.engine !== 'mediapipe-478' && !state.scanFrames.length) {
        state.analysis = enrichAnalysisWithMediaPipe(state.baseImage, state.analysis);
        head3d.clearAtlas();
      }
      if (!head3d.atlasCanvas || !head3d.partPreviews) {
        const seedFrames = state.scanFrames.length
          ? state.scanFrames
          : [{ image: state.baseImage, analysis: state.analysis }];
        head3d.buildAtlas(seedFrames, state.analysis);
      }
      head3d.reset();
      updateStage3dCard();
      renderLivePartsPanel(true);
      renderCanvas();
    }

    if (!navigator.mediaDevices?.getUserMedia) {
      head3d.livePasteLabel = '';
      setLiveBuildAlert('Camera unavailable in this browser. Use Live Video or Multi Photos instead.');
      renderCanvas();
      syncLiveBuildUI();
      return;
    }

    try {
      liveBuild.stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: liveBuild.facing }, width: { ideal: 640 }, height: { ideal: 854 } },
        audio: false,
      });
    } catch (e) {
      head3d.livePasteLabel = '';
      setLiveBuildAlert(`Camera unavailable (${e.name}). Allow camera access or use Live Video / Multi Photos.`);
      renderCanvas();
      syncLiveBuildUI();
      return;
    }
  } catch (err) {
    head3d.livePasteLabel = '';
    setLiveBuildAlert(`Live build init error: ${err?.message || err}`);
    console.error('startLiveBuild error:', err);
    syncLiveBuildUI();
    return;
  }

  const video = $('liveBuildVideo');
  if (video) {
    video.srcObject = liveBuild.stream;
    video.play?.().catch(() => {});
  }

  liveBuild.active = true;
  liveBuild.mode = isRefine ? 'refine' : 'base';
  liveBuild.showVideo = false; // Keep tiny rendered element while hidden so mobile browsers keep decoding!
  liveBuild.busy = false;
  liveBuild.snapCount = 0;
  liveBuild.lastAlertMsg = '';
  liveBuild.refineImproved = [];
  liveBuild.refineEndsAt = isRefine ? (Date.now() + (durationMs || 5000)) : 0;
  head3d.livePasteLabel = isRefine
    ? `REFINE ${Math.ceil((durationMs || 5000) / 1000)}s · Show face / left / right`
    : 'BASE · Starting (1s pace)…';
  syncLiveBuildUI();
  renderCanvas();

  if (isRefine) {
    setLiveBuildAlert(
      state.lang === 'hi'
        ? 'रिफाइन स्कैन (5s): धीरे-धीरे आगे, बाएँ या दाएँ देखें — बेहतर चेहरा/कान/गाल मिलते ही अपडेट होगा।'
        : 'Refine scan (5s): look straight, left, or right — only clearer parts will update.',
      'info'
    );
    liveBuild.refineTimer = setInterval(() => {
      if (!liveBuild.active || liveBuild.mode !== 'refine') return;
      if (Date.now() >= liveBuild.refineEndsAt) {
        stopLiveBuild(true);
        return;
      }
      syncLiveBuildUI();
    }, 250);
  }

  const LIVE_INTERVAL_MS = 1000;
  const off = document.createElement('canvas');
  const partNice = {
    forehead: 'Forehead', eyeBrowL: 'L Eye', eyeBrowR: 'R Eye',
    nose: 'Nose', mouth: 'Lips', cheekJawL: 'L Cheek', cheekJawR: 'R Cheek',
    chin: 'Chin', leftEar: 'L Ear', rightEar: 'R Ear',
  };
  const partNiceHi = {
    forehead: 'माथा', eyeBrowL: 'बाईं आँख', eyeBrowR: 'दाईं आँख',
    nose: 'नाक', mouth: 'होंठ', cheekJawL: 'बायाँ गाल', cheekJawR: 'दायाँ गाल',
    chin: 'चिन', leftEar: 'बायाँ कान', rightEar: 'दायाँ कान',
  };
  const remTag = () => (isRefine ? `REFINE ${Math.max(1, Math.ceil((liveBuild.refineEndsAt - Date.now()) / 1000))}s` : 'LIVE');

  const scheduleNextTick = (delayMs = LIVE_INTERVAL_MS) => {
    if (!liveBuild.active) return;
    if (liveBuild.timer) clearTimeout(liveBuild.timer);
    liveBuild.timer = setTimeout(runOneLiveTick, delayMs);
  };

  const runOneLiveTick = async () => {
    if (!liveBuild.active) return;
    if (isRefine && Date.now() >= liveBuild.refineEndsAt) {
      stopLiveBuild(true);
      return;
    }
    if (!video || !isMediaPipeReady()) {
      scheduleNextTick(500);
      return;
    }
    if (video.paused && video.srcObject) {
      video.play?.().catch(() => {});
    }
    if (!video.videoWidth || !video.videoHeight) {
      scheduleNextTick(500);
      return;
    }

    liveBuild.busy = true;
    try {
      const vw = video.videoWidth;
      const vh = video.videoHeight;
      off.width = Math.min(480, vw);
      off.height = Math.round((vh / Math.max(1, vw)) * off.width);
      const cx = off.getContext('2d');
      cx.save();
      if (liveBuild.facing === 'user') {
        cx.translate(off.width, 0);
        cx.scale(-1, 1);
      }
      cx.drawImage(video, 0, 0, off.width, off.height);
      cx.restore();

      const sharp = computeFrameSharpness(off);
      const rawAn = analyzeFaceOffline(off, null);
      const mp = enrichAnalysisWithMediaPipe(off, rawAn);
      const view = classifyFaceView(mp.landmarks, mp);
      liveBuild.snapCount++;

      // Update optional live PiP overlay ONLY when user toggled Show Video ON
      if (liveBuild.showVideo) {
        drawLiveCameraParts($('liveBuildOverlay'), mp.landmarks, view);
      }
      const lockedTotal = Object.keys(liveBuild.bestScores).length;
      // Strict guard: ignore unrelated/blank/blurry/tiny frames completely so existing model stays safe!
      if (!view.valid || (view.faceW || 0) < 0.13 || sharp < 5.5) {
        head3d.livePasteLabel = `${remTag()} #${liveBuild.snapCount} · Photo invalid / no face (${lockedTotal}/10)`;
        renderCanvas();
        return;
      }

      if (isRefine) {
        liveBuild.frameCounter++;
        const dataUrl = off.toDataURL('image/jpeg', 0.88);
        const img = await loadImage(dataUrl);
        if (!liveBuild.active) return;

        const analyzed = analyzePhotoFor3DAttach(img, mp, sharp, liveBuild.bestScores);
        if (!analyzed.valid) {
          head3d.livePasteLabel = `${remTag()} #${liveBuild.snapCount} · Invalid photo skipped`;
          renderCanvas();
          return;
        }
        const frameObj = {
          dataUrl,
          image: img,
          analysis: mp,
          angleId: analyzed.side === 'left' ? 'left45' : analyzed.side === 'right' ? 'right45' : analyzed.side === 'up' ? 'top' : 'front',
          frameIdx: liveBuild.frameCounter - 1,
          view: analyzed.view,
        };
        if (!liveBuild.refinePending) {
          liveBuild.refinePending = {
            side: analyzed.side,
            view: analyzed.view,
            viewLabelEn: analyzed.viewLabelEn,
            viewLabelHi: analyzed.viewLabelHi,
            sharpness: analyzed.sharpness,
            frameObj,
            candidates: {},
          };
        }
        const rp = liveBuild.refinePending;
        for (const c of analyzed.candidates) {
          const prev = rp.candidates[c.id];
          if (!prev || c.score > prev.score) {
            rp.candidates[c.id] = { ...c, frameObj, view: analyzed.view };
          }
        }
        const isHi = state.lang === 'hi';
        const cnt = Object.keys(rp.candidates).length;
        const foundMsg = isHi
          ? `मैप मिला (${analyzed.viewLabelHi}) · ${cnt} पार्ट्स तैयार (5s बाद चुनें)`
          : `Map found (${analyzed.viewLabelEn}) · ${cnt} part${cnt === 1 ? '' : 's'} queued (confirm in popup)`;
        setLiveBuildAlert(foundMsg, 'success');
        head3d.livePasteLabel = `${remTag()} #${liveBuild.snapCount} · Found ${cnt} part${cnt === 1 ? '' : 's'}`;
        renderCanvas();
        return;
      }

      const partScores = scoreLivePartCandidates(view, mp, sharp);
      const minGain = 4;
      const upgraded = [];
      for (const [partId, sc] of Object.entries(partScores)) {
        const prev = liveBuild.bestScores[partId] || 0;
        if (prev === 0 || sc >= prev + minGain) {
          upgraded.push({ partId, sc });
        }
      }

      // Only re-bake the 1024×1024 dummy head texture when a part ACTUALLY improves!
      if (upgraded.length) {
        liveBuild.frameCounter++;
        const dataUrl = off.toDataURL('image/jpeg', 0.88);
        const img = await loadImage(dataUrl);
        if (!liveBuild.active) return;

        const frameObj = {
          dataUrl,
          image: img,
          analysis: mp,
          angleId: view.isNegSide ? 'left45' : view.isPosSide ? 'right45' : 'front',
          frameIdx: liveBuild.frameCounter - 1,
          view,
        };
        for (const u of upgraded) {
          liveBuild.bestScores[u.partId] = u.sc;
          liveBuild.bestFrames[u.partId] = frameObj;
        }
        state.baseImage = img;

        const unique = getLiveUniqueFrames();
        const consensus = aggregateScanProfiles(unique) || mp;
        state.analysis = consensus;

        // Smoothly rotate dummy head toward the side currently being pasted
        const targetYaw = view.isNegSide
          ? Math.max(-68, view.yawEst || -46)
          : view.isPosSide
            ? Math.min(68, view.yawEst || 46)
            : Math.max(-18, Math.min(18, view.yawEst || 0));
        const targetPitch = Math.max(-18, Math.min(20, (mp.pitch || 0) * 0.4 + 4));
        const topUp = upgraded.sort((a, b) => b.sc - a.sc)[0];
        const newLocked = Object.keys(liveBuild.bestScores).length;
        const isHi = state.lang === 'hi';
        const topLabel = isHi ? (partNiceHi[topUp.partId] || topUp.partId) : (partNice[topUp.partId] || topUp.partId);
        const sideLabel = view.isNegSide
          ? (isHi ? 'लेफ्ट साइड/कान मिला!' : 'Left Face / Ear Found!')
          : view.isPosSide
            ? (isHi ? 'राइट साइड/कान मिला!' : 'Right Face / Ear Found!')
            : (isHi ? 'फ्रंट फेस मिला!' : 'Front Face Found!');

        if (upgraded.some((u) => u.partId === 'leftEar' || u.partId === 'rightEar')) {
          setLiveBuildAlert(`${sideLabel} (${topLabel} ${topUp.sc}%)`, 'success');
        }

        head3d.livePasteLabel = `${remTag()} #${liveBuild.snapCount} · ${partNice[topUp.partId] || topUp.partId} ${topUp.sc}% (${newLocked}/10)`;
        head3d.setPose(targetYaw, targetPitch);
        // Skip repeated hair_segmenter.tflite during live ticks (runs once on lock!)
        head3d.buildAtlas(unique, state.analysis, { skipHairSeg: true });
        updateStage3dCard();
        renderLivePartsPanel(true);
        renderCanvas();
        syncLiveBuildUI();
      } else {
        head3d.livePasteLabel = `${remTag()} #${liveBuild.snapCount} · Same/clear (${lockedTotal}/10)`;
        renderCanvas();
      }
    } catch (err) {
      const msg = `Live scan issue: ${err?.message || err}`;
      console.warn('liveBuild tick error:', err);
      if (liveBuild.lastAlertMsg !== msg) {
        liveBuild.lastAlertMsg = msg;
        setLiveBuildAlert(msg);
      }
    } finally {
      liveBuild.busy = false;
      if (!isRefine || Date.now() < liveBuild.refineEndsAt) {
        scheduleNextTick(LIVE_INTERVAL_MS);
      }
    }
  };

  scheduleNextTick(350);
}

async function runSimpleOneVideoScan(durationMs = 9000) {
  if (!state.scanStream || !$('scanVideo').videoWidth) {
    showToast('Camera unavailable — tap Video button to upload a video!');
    return;
  }
  stopScanAll();
  state.scanCancelled = false;
  const isHi = state.lang === 'hi';
  const btn = $('btnOneVideoStart');
  if (btn) { btn.disabled = true; btn.textContent = 'Preparing AI…'; }
  $('btnStopScan').hidden = false;

  await Promise.all([initMediaPipe(), loadCanonicalFaceOBJ()]);
  if (btn) btn.textContent = 'Recording…';

  const seenParts = new Set();
  updateScanLiveChips(seenParts);
  const buckets = new Map();
  const fallback = [];
  const off = document.createElement('canvas');
  const overlay = $('scanLiveOverlay');

  $('scanProgress').hidden = false;
  $('scanGuide').classList.add('recording');
  $('scanDirArrow').classList.add('pulse');
  speakCue(isHi
    ? 'एक ही वीडियो में धीरे-धीरे सीधा, बाएँ, और दाएँ घुमाएँ।'
    : 'One simple video. Slowly look straight, then left, then right.');

  const t0 = performance.now();
  let lastSnap = 0;

  const tick = async () => {
    if (state.scanCancelled || $('scanModal').hidden || !state.scanStream) {
      if (btn) { btn.disabled = false; btn.textContent = '▶ Start 1-Video Scan'; }
      return;
    }
    const elap = performance.now() - t0;
    const pct = Math.min(100, (elap / durationMs) * 100);
    $('scanProgressBar').style.width = `${pct}%`;

    // Calm 3-step visual cue over ONE continuous video
    if (pct < 33) {
      $('scanDirArrow').textContent = '●';
      $('scanDirText').textContent = `Straight · ${seenParts.size}/10 parts`;
      $('scanCue').textContent = isHi ? 'सीधे कैमरे में देखें (आँखें खुली)' : 'Look straight (eyes open)';
    } else if (pct < 66) {
      $('scanDirArrow').textContent = '←';
      $('scanDirText').textContent = `Turn Left · ${seenParts.size}/10 parts`;
      $('scanCue').textContent = isHi ? 'धीरे-धीरे बाएँ घुमाएँ (बायाँ कान दिखे)' : 'Slowly turn LEFT (show left ear)';
    } else {
      $('scanDirArrow').textContent = '→';
      $('scanDirText').textContent = `Turn Right · ${seenParts.size}/10 parts`;
      $('scanCue').textContent = isHi ? 'धीरे-धीरे दाएँ घुमाएँ (दायाँ कान दिखे)' : 'Slowly turn RIGHT (show right ear)';
    }

    if (elap - lastSnap >= 280) {
      lastSnap = elap;
      const v = $('scanVideo');
      const dataUrl = snapVideoFrame(v, state.scanFacing === 'user');
      off.width = Math.min(480, v.videoWidth || 480);
      off.height = Math.round(((v.videoHeight || 640) / Math.max(1, v.videoWidth || 480)) * off.width);
      const cx = off.getContext('2d');
      if (state.scanFacing === 'user') { cx.translate(off.width, 0); cx.scale(-1, 1); }
      cx.drawImage(v, 0, 0, off.width, off.height);
      const sharp = computeFrameSharpness(off);

      let bucket = 'other';
      let score = sharp;
      if (isMediaPipeReady()) {
        try {
          const mp = enrichAnalysisWithMediaPipe(off, { detected: false, yaw: 0, pitch: 0 });
          const view = classifyFaceView(mp.landmarks, mp);
          drawLiveCameraParts(overlay, mp.landmarks, view);
          if (view.valid) {
            bucket = classifyVideoAngleBucket(view, mp);
            score = sharp * (0.75 + view.mouthNeutral * 0.15 + Math.min(view.eyeOpenLeft, view.eyeOpenRight) * 0.15);
            ['forehead', 'eyeBrowL', 'eyeBrowR', 'nose', 'mouth', 'chin'].forEach((k) => seenParts.add(k));
            if (view.isNegSide) { seenParts.add('cheekJawL'); if (Math.abs(view.noseOffset) >= 0.22) seenParts.add('leftEar'); }
            if (view.isPosSide) { seenParts.add('cheekJawR'); if (Math.abs(view.noseOffset) >= 0.22) seenParts.add('rightEar'); }
            if (view.isFront) { seenParts.add('cheekJawL'); seenParts.add('cheekJawR'); }
            updateScanLiveChips(seenParts);
          }
        } catch {}
      }
      if (bucket !== 'other') {
        if (!buckets.has(bucket)) buckets.set(bucket, []);
        buckets.get(bucket).push({ dataUrl, sharp, score });
      }
      fallback.push({ dataUrl, sharp, score });
    }

    if (elap < durationMs) {
      requestAnimationFrame(tick);
    } else {
      const kept = [];
      for (const b of ['front', 'left45', 'right45', 'leftSide', 'rightSide', 'up', 'down']) {
        const list = buckets.get(b);
        if (!list?.length) continue;
        list.sort((a, b2) => b2.score - a.score);
        for (const c of list.slice(0, 2)) kept.push(c.dataUrl);
      }
      if (!kept.length) fallback.sort((a, b) => b.sharp - a.sharp).slice(0, 10).forEach((c) => kept.push(c.dataUrl));

      if (btn) { btn.disabled = false; btn.textContent = '▶ Start 1-Video Scan'; }
      if (overlay) overlay.getContext('2d')?.clearRect(0, 0, overlay.width, overlay.height);
      stopScanAll();
      $('scanModal').hidden = true;
      stopStream(state.scanStream); state.scanStream = null;
      speakCue(isHi ? 'वीडियो पूरा! अब हर पार्ट 3D डमी हेड पर लग रहा है।' : 'Video done! Pasting every part live on your 3D head.');
      await ingestScanFrames(kept);
    }
  };
  requestAnimationFrame(tick);
}

function runTimedScan(durationMs = 10000) {
  if (!state.scanStream || !$('scanVideo').videoWidth) {
    showToast('Camera unavailable — use Gallery or Upload Angle.');
    return;
  }
  const angles = getScanAngles();
  const perMs = durationMs / angles.length;
  const perSec = Math.max(1, Math.round(perMs / 1000));
  const isHi = state.lang === 'hi';

  $('btnStartScan').disabled = true;
  $('btnScan15s').disabled = true;
  $('btnStopAuto').hidden = false;
  renderAutoRoadmap(-1, perSec);

  const subTxt = isHi
    ? `हर एंगल ~${perSec}s: धीरे-धीरे चारों ओर घूम जाएँ`
    : `Hold each angle ~${perSec}s through all ${angles.length} angles`;
  const voiceIntro = isHi
    ? `तैयार हो जाएँ। ${angles.length} एंगल स्कैन। तीन, दो, एक.`
    : `Get ready for ${angles.length}-angle 3D scan. 3, 2, 1.`;

  runPrepCountdown(subTxt, voiceIntro, () => {
    $('scanProgress').hidden = false;
    $('scanGuide').classList.add('recording');
    $('scanDirArrow').classList.add('pulse');
    const count = Math.max(angles.length * 2, durationMs >= 14000 ? 20 : 16);
    const step = durationMs / (count - 1);
    const items = [];
    const t0 = performance.now();
    let next = 0;
    let lastPhase = -1;

    const tick = async () => {
      if (state.scanCancelled) { stopScanAll(); return; }
      const elap = performance.now() - t0;
      const phaseIdx = Math.min(angles.length - 1, Math.floor(elap / perMs));
      const phaseRem = Math.max(0, ((phaseIdx + 1) * perMs - elap) / 1000);
      const ang = angles[phaseIdx];

      $('scanProgressBar').style.width = `${Math.min(100, (elap / durationMs) * 100)}%`;
      $('scanDirArrow').textContent = ang.arrow;
      $('scanDirText').textContent = `${phaseIdx + 1}/${angles.length} ${isHi ? ang.hiLabel : ang.label}`;
      $('scanCue').textContent = `${ang.arrow} ${isHi ? ang.hiLabel : ang.label} · Hold ${phaseRem.toFixed(1)}s`;

      if (phaseIdx !== lastPhase) {
        lastPhase = phaseIdx;
        renderAutoRoadmap(phaseIdx, perSec);
        playBeep(820, 65, 0.1);
        speakCue(isHi ? ang.hiVoice : ang.enVoice);
      }

      if (elap >= next && items.length < count) {
        items.push({
          dataUrl: snapVideoFrame($('scanVideo'), state.scanFacing === 'user'),
          angleId: ang.id,
          hintYaw: ang.hintYaw,
          hintPitch: ang.hintPitch,
          slotLabel: ang.label,
        });
        next += step;
      }

      if (elap < durationMs) {
        requestAnimationFrame(tick);
      } else {
        speakCue(isHi ? 'स्कैन पूरा! अब 360° 3D मॉडल बन रहा है।' : 'Scan complete! Building your 360° 3D head.');
        stopScanAll();
        $('scanModal').hidden = true;
        stopStream(state.scanStream); state.scanStream = null;
        await ingestScanFrames(items);
      }
    };
    requestAnimationFrame(tick);
  });
}

async function handleVideoUpload(file) {
  if (!file || !file.type.startsWith('video/')) { showToast('Please pick a valid video file.'); return; }
  $('scanModal').hidden = true; stopStream(state.scanStream); state.scanStream = null;
  setBuildProgress(4, 'Loading landmark engine & opening video offline...');
  await Promise.all([initMediaPipe(), loadCanonicalFaceOBJ()]);

  const url = URL.createObjectURL(file);
  try {
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.src = url;
    await new Promise((res, rej) => { v.onloadedmetadata = res; v.onerror = rej; });

    const dur = Math.min(Math.max(v.duration || 4, 1), 30);
    const sampleCount = Math.min(28, Math.max(12, Math.round(dur * 2.5)));
    const buckets = new Map(); // angleBucket -> [{ dataUrl, sharp, score }]
    const fallbackCands = [];
    const off = document.createElement('canvas');
    off.width = Math.min(720, v.videoWidth || 720);
    off.height = Math.round(((v.videoHeight || 960) / Math.max(1, v.videoWidth || 720)) * off.width);
    const cx = off.getContext('2d');

    for (let i = 0; i < sampleCount; i++) {
      const targetT = Math.min(dur - 0.05, (i / Math.max(1, sampleCount - 1)) * dur);
      v.currentTime = Math.max(0, targetT);
      await new Promise((r, rej) => {
        const tm = setTimeout(r, 900);
        v.onseeked = () => { clearTimeout(tm); r(); };
        v.onerror = () => { clearTimeout(tm); rej(new Error('seek error')); };
      });
      cx.drawImage(v, 0, 0, off.width, off.height);
      const sharp = computeFrameSharpness(off);
      const dataUrl = off.toDataURL('image/jpeg', 0.88);
      let bucket = 'other';
      let score = sharp;
      if (isMediaPipeReady()) {
        try {
          const mp = enrichAnalysisWithMediaPipe(off, { detected: false, yaw: 0, pitch: 0 });
          const view = classifyFaceView(mp.landmarks, mp);
          if (view.valid) {
            bucket = classifyVideoAngleBucket(view, mp);
            score = sharp * (0.75 + view.mouthNeutral * 0.15 + Math.min(view.eyeOpenLeft, view.eyeOpenRight) * 0.15);
          }
        } catch {}
      }
      if (bucket !== 'other') {
        if (!buckets.has(bucket)) buckets.set(bucket, []);
        buckets.get(bucket).push({ dataUrl, sharp, score });
      }
      fallbackCands.push({ dataUrl, sharp, score });
      setBuildProgress(4 + Math.round(((i + 1) / sampleCount) * 10), `Scanning video angle ${i + 1}/${sampleCount} (${bucket})...`);
    }

    // Keep the sharpest 2 frames per detected angle bucket so ears, cheeks, front, and jaw ALL survive!
    const kept = [];
    const bucketOrder = ['front', 'left45', 'right45', 'leftSide', 'rightSide', 'up', 'down'];
    for (const b of bucketOrder) {
      const list = buckets.get(b);
      if (!list?.length) continue;
      list.sort((a, b2) => b2.score - a.score);
      for (const c of list.slice(0, b === 'front' ? 2 : 2)) kept.push(c.dataUrl);
    }
    if (!kept.length) {
      fallbackCands.sort((a, b) => b.sharp - a.sharp).slice(0, 12).forEach((c) => kept.push(c.dataUrl));
    }

    showToast(`Extracted ${kept.length} angle-balanced frames — pasting live!`);
    await ingestScanFrames(kept);
  } catch {
    setBuildProgress(100, '');
    showToast('Could not extract frames from that video. Try Multi Photos (2–15)!');
  } finally {
    URL.revokeObjectURL(url);
  }
}

function downloadDataUrl(url, filename) {
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
}
function exportLook() {
  const { dataUrl } = renderer.exportImage(state, {
    format: state.exportFormat, scale: state.exportScale, quality: state.exportQuality, watermark: state.watermark,
  });
  downloadDataUrl(dataUrl, `dressing-sense-${state.selectedStyleId}.${state.exportFormat}`);
  showToast(`Saved ${state.exportFormat.toUpperCase()} (${state.exportScale}×)`);
}

function runAutoMagic(occasion = state.autoOccasion || 'auto') {
  if (!state.baseImage || !state.analysis) {
    showToast('Load a photo first to run Auto Magic.');
    return;
  }
  state.autoOccasion = occasion;
  pushHistory();
  const plan = computeAutoPilot({
    imgEl: state.baseImage,
    analysis: state.analysis,
    preferredGender: state.preferredGender,
    occasion,
    enabledCats: state.autoEnabledCats,
  });

  state.selectedStyleId = plan.selectedStyleId;
  state.quadSlots = plan.quadSlots;
  Object.assign(state.adjust, plan.adjustPatch);
  Object.assign(state.layers, plan.layersPatch);
  Object.assign(state.photo, plan.photoPatch);
  if (state.mode3d && head3d.atlasCanvas) {
    head3d.setCalibration({ scale: plan.calibration3d.scale, offsetY: plan.calibration3d.offsetY });
  }
  if ($('saveName')) $('saveName').value = plan.smartLookName;

  state.lastAutoSummary = plan;
  syncAllUI();
  renderCanvas();
  renderAutoModal();
  const style = getActiveStyle();
  showToast(`Auto Magic: ${style.nameEn} · ${plan.fired.length} rules applied!`);
  haptic(16);
}

function renderAutoModal() {
  const occBox = $('autoOccasionRow');
  const catGrid = $('autoCatGrid');
  const listBox = $('autoFeatureList');
  if (!occBox || !catGrid || !listBox) return;

  const isHi = state.lang === 'hi';
  occBox.innerHTML = '';
  AUTO_OCCASIONS.forEach((o) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'mini-chip' + (state.autoOccasion === o.id ? ' active' : '');
    b.textContent = isHi ? o.labelHi : o.labelEn;
    b.addEventListener('click', () => {
      state.autoOccasion = o.id;
      runAutoMagic(o.id);
    });
    occBox.appendChild(b);
  });

  catGrid.innerHTML = '';
  let activeCount = 0;
  AUTO_CATEGORIES.forEach((cat) => {
    const checked = state.autoEnabledCats[cat.id] !== false;
    const catCount = AUTO_FEATURES.filter((f) => f.cat === cat.id).length;
    if (checked) activeCount += catCount;
    const lbl = document.createElement('label');
    lbl.className = 'auto-cat-item';
    lbl.innerHTML = `<span>${isHi ? cat.labelHi : cat.labelEn} (${catCount})</span><input type="checkbox" ${checked ? 'checked' : ''} />`;
    lbl.querySelector('input').addEventListener('change', (e) => {
      state.autoEnabledCats[cat.id] = e.target.checked;
      try { localStorage.setItem('ds_auto_cats', JSON.stringify(state.autoEnabledCats)); } catch {}
      renderAutoModal();
    });
    catGrid.appendChild(lbl);
  });

  const sumBox = $('autoSummaryBox');
  if (sumBox && state.lastAutoSummary) {
    const p = state.lastAutoSummary;
    const alertHtml = p.alerts.length
      ? `<ul class="auto-alert-list">${p.alerts.map((al) => `<li>${al}</li>`).join('')}</ul>`
      : '';
    sumBox.innerHTML = `<strong>Applied: ${p.smartLookName}</strong><br/>${p.fired.slice(0, 4).join(' · ')} (${activeCount}/${p.totalCount} active)${alertHtml}`;
  }

  const q = ($('autoFeatureSearch')?.value || '').trim().toLowerCase();
  const filtered = AUTO_FEATURES.filter((f) => !q || f.name.toLowerCase().includes(q) || f.cat.toLowerCase().includes(q));
  if ($('autoFeatCountLabel')) {
    $('autoFeatCountLabel').textContent = `Showing ${filtered.length} / ${AUTO_FEATURES.length} Automatic Features (${activeCount} ON)`;
  }
  listBox.innerHTML = '';
  filtered.forEach((f) => {
    const on = state.autoEnabledCats[f.cat] !== false;
    const row = document.createElement('div');
    row.className = 'auto-feat-row' + (on ? '' : ' off');
    row.innerHTML = `<span class="auto-feat-dot">${on ? '✓' : '–'}</span><span>${f.name}</span>`;
    listBox.appendChild(row);
  });
}

function buildCommands() {
  const cmds = [
    { label: 'Run Auto Magic (105 Auto Rules)', hint: 'Auto', run: () => runAutoMagic() },
    { label: 'Open 105 Auto Features Panel', hint: 'Auto', run: () => { renderAutoModal(); $('autoModal').hidden = false; } },
    { label: 'Upload Photo (Offline)', hint: 'Input', run: () => $('photoInput').click() },
    { label: 'Open Live Camera', hint: 'Input', run: openCamera },
    { label: 'Open 3D Video Scan', hint: 'Input', run: openScanModal },
    { label: 'Auto Best Match Hairstyle', hint: 'Action', run: () => { const top = scoreStylesForShape(state.analysis?.shape || 'oval', state.preferredGender)[0]; if (top) selectStyle(top.id); } },
    { label: 'Toggle Light / Dark Theme', hint: 'View', run: () => applyTheme(state.theme === 'dark' ? 'light' : 'dark') },
    { label: 'Toggle EN / हिंग्लिश', hint: 'Lang', run: () => { state.lang = state.lang === 'en' ? 'hi' : 'en'; applyLanguage(); savePrefs(); } },
    { label: 'Toggle 2×2 Quad Comparison', hint: 'Compare', run: () => { setCompareMode('quad'); switchNav('saved'); } },
    { label: 'Toggle 3D Face Mesh', hint: 'Guide', run: () => { state.guides.mesh = !state.guides.mesh; syncSliders(); renderCanvas(); } },
    { label: 'Toggle Golden Ratio Grid', hint: 'Guide', run: () => { state.guides.golden = !state.guides.golden; syncSliders(); renderCanvas(); } },
    { label: 'Open Eraser Brush', hint: 'Tool', run: () => { switchNav('studio'); activateSubtab('brush'); setBrush(true); } },
    { label: 'Export Before/After Collage', hint: 'Export', run: () => downloadDataUrl(renderer.exportCollage(state), 'dressing-sense-collage.png') },
    { label: 'Download Barber Brief Card', hint: 'Export', run: () => downloadDataUrl(renderer.exportBarberCard(state, $('barberBriefText').textContent), 'dressing-sense-brief.png') },
    { label: 'Open Settings & Privacy', hint: 'System', run: () => { $('settingsModal').hidden = false; } },
    { label: 'Keyboard Shortcuts', hint: 'Help', run: () => { $('keysModal').hidden = false; } },
  ];
  HAIRSTYLE_CATALOG.forEach((s) => cmds.push({ label: `Try: ${s.nameEn}`, hint: s.gender, run: () => selectStyle(s.id) }));
  return cmds;
}
function renderCommands(q = '') {
  const list = $('cmdList');
  list.innerHTML = '';
  const term = q.toLowerCase();
  buildCommands().filter((c) => c.label.toLowerCase().includes(term)).slice(0, 18).forEach((c) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'cmd-item';
    b.innerHTML = `<span>${c.label}</span><small>${c.hint}</small>`;
    b.addEventListener('click', () => { $('cmdModal').hidden = true; c.run(); });
    list.appendChild(b);
  });
}

function activateSubtab(name) {
  document.querySelectorAll('[data-sub]').forEach((b) => b.classList.toggle('active', b.dataset.sub === name));
  document.querySelectorAll('.subview').forEach((v) => { v.hidden = v.id !== `sub-${name}`; });
}
function setBrush(active) {
  state.brushActive = active;
  $('btnBrushToggle').setAttribute('aria-pressed', String(active));
  $('btnBrushToggle').textContent = active ? 'Painting ON' : 'Start Painting';
  $('brushPill').hidden = !active;
  $('brushPillText').textContent = state.brushMode === 'erase' ? 'Eraser Mode' : 'Restore Mode';
  canvas.classList.toggle('painting', active);
}

function bindEvents() {
  // Nav (bottom mobile + desktop tabs)
  document.querySelectorAll('[data-nav]').forEach((btn) => btn.addEventListener('click', () => switchNav(btn.dataset.nav)));
  document.querySelectorAll('[data-sub]').forEach((btn) => btn.addEventListener('click', () => activateSubtab(btn.dataset.sub)));
  document.querySelectorAll('[data-csub]').forEach((btn) => btn.addEventListener('click', () => {
    document.querySelectorAll('[data-csub]').forEach((b) => b.classList.toggle('active', b === btn));
    document.querySelectorAll('.csubview').forEach((v) => { v.hidden = v.id !== `csub-${btn.dataset.csub}`; });
  }));

  // Header & inputs
  $('btnUpload').addEventListener('click', () => $('photoInput').click());
  $('photoInput').addEventListener('change', (e) => { if (e.target.files?.[0]) handleImageFile(e.target.files[0]); e.target.value = ''; });
  $('btnCamera').addEventListener('click', openCamera);
  $('btnVideoScan').addEventListener('click', openScanModal);
  $('btnUndo').addEventListener('click', () => applySnapshot(history.undo(getSnapshot())));
  $('btnRedo').addEventListener('click', () => applySnapshot(history.redo(getSnapshot())));
  $('btnLang').addEventListener('click', () => { state.lang = state.lang === 'en' ? 'hi' : 'en'; applyLanguage(); savePrefs(); });
  const openSettingsHub = () => { $('settingsModal').hidden = false; };
  $('btnSettings').addEventListener('click', openSettingsHub);
  $('bnavSettings')?.addEventListener('click', openSettingsHub);
  const setManualUiAll = (showAll) => {
    document.body.classList.toggle('manual-ui-all', showAll);
    $('btnUiAutoClean')?.classList.toggle('active', !showAll);
    $('btnUiManualAll')?.classList.toggle('active', showAll);
    try { localStorage.setItem('ds_manual_ui', showAll ? '1' : '0'); } catch {}
  };
  try { setManualUiAll(localStorage.getItem('ds_manual_ui') === '1'); } catch { setManualUiAll(false); }
  $('btnUiAutoClean')?.addEventListener('click', () => { setManualUiAll(false); switchNav('styles'); $('settingsModal').hidden = true; showToast('Clean Auto Mode ON'); });
  $('btnUiManualAll')?.addEventListener('click', () => { setManualUiAll(true); $('settingsModal').hidden = true; showToast('All manual controls visible'); });
  $('btnToggleManual3d')?.addEventListener('click', () => {
    const open = document.body.classList.toggle('manual-3d-open');
    $('btnToggleManual3d').setAttribute('aria-expanded', String(open));
    $('btnToggleManual3d').textContent = open ? 'Hide 3D ▴' : 'Manual 3D ▾';
  });
  document.querySelectorAll('[data-setting-nav]').forEach((b) => {
    b.addEventListener('click', () => {
      $('settingsModal').hidden = true;
      switchNav(b.dataset.settingNav);
    });
  });
  document.querySelectorAll('[data-setting-click]').forEach((b) => {
    b.addEventListener('click', () => {
      const target = $(b.dataset.settingClick);
      $('settingsModal').hidden = true;
      if (target) target.click();
    });
  });
  $('btnCmd').addEventListener('click', () => { $('cmdModal').hidden = false; renderCommands(''); $('cmdInput').focus(); });
  $('btnQuickDownload').addEventListener('click', exportLook);

  // Stage quick actions
  $('demoManBtn').addEventListener('click', () => loadDemo('man'));
  $('demoWomanBtn').addEventListener('click', () => loadDemo('woman'));
  $('btnAutoMagic').addEventListener('click', () => runAutoMagic());
  $('btnOpenAutoPanel').addEventListener('click', () => { renderAutoModal(); $('autoModal').hidden = false; });
  $('btnApplyAutoNow').addEventListener('click', () => { runAutoMagic(); $('autoModal').hidden = true; });
  $('btnAutoResetAll').addEventListener('click', () => {
    state.autoEnabledCats = {};
    try { localStorage.removeItem('ds_auto_cats'); } catch {}
    renderAutoModal();
    showToast('All 105 auto features enabled!');
  });
  $('autoFeatureSearch').addEventListener('input', renderAutoModal);
  $('btn3dModel').addEventListener('click', async () => {
    if (state.mode3d) {
      exit3dMode();
      return;
    }
    if (state.baseImage && state.analysis) {
      const btn = $('btn3dModel');
      const prevTxt = btn.textContent;
      if (!isMediaPipeReady() && !state.scanFrames.length) {
        btn.disabled = true;
        btn.textContent = 'Building 3D…';
        showToast('Loading offline CAD 3D Head Bust engine...');
        await Promise.all([initMediaPipe(), loadCanonicalFaceOBJ()]);
        btn.disabled = false;
        btn.textContent = prevTxt;
      } else {
        await loadCanonicalFaceOBJ();
      }
      if (isMediaPipeReady() && state.analysis.engine !== 'mediapipe-478' && !state.scanFrames.length) {
        state.analysis = enrichAnalysisWithMediaPipe(state.baseImage, state.analysis);
        head3d.clearAtlas();
      }
      if (!head3d.atlasCanvas) {
        const frames = state.scanFrames.length ? state.scanFrames : [{ image: state.baseImage, analysis: state.analysis }];
        head3d.buildAtlas(frames, state.analysis);
      }
    }
    head3d.reset();
    head3d.showAtlas = false;
    state.mode3d = true;
    state.hairOn3D = false; // Always show Bare 3D Head FIRST!
    updateStage3dCard();
    renderCanvas();
    showToast(head3d.hasCanonicalFace
      ? 'CAD 3D Head Bust ready — spin 360° or tap Clay / Wire / Back!'
      : 'CAD 3D Bust ready — rotate & tap Step 2 to apply hair!');
  });
  // AutoCAD Render Mode (Photo / Clay / CAD Wire), Projection (Ortho / 22°), & Orbit Views
  document.querySelectorAll('#cadModeRow [data-cadmode]').forEach((b) => b.addEventListener('click', () => {
    head3d.setViewMode(b.dataset.cadmode);
    document.querySelectorAll('#cadModeRow [data-cadmode]').forEach((x) => x.classList.toggle('active', x === b));
    state.guides.mesh = b.dataset.cadmode === 'wire';
    renderCanvas();
    haptic(8);
  }));
  $('btnCadProj')?.addEventListener('click', (e) => {
    const next = head3d.projection === 'ortho' ? 'persp' : 'ortho';
    head3d.setProjection(next);
    e.currentTarget.textContent = next === 'ortho' ? 'Ortho' : '22° Lens';
    e.currentTarget.classList.toggle('active', next === 'ortho');
    renderCanvas();
    showToast(next === 'ortho' ? 'Orthographic CAD (zero lens warp)' : 'Telephoto 22° Portrait Lens');
  });
  document.querySelectorAll('#cadOrbitRow [data-cadyaw]').forEach((b) => b.addEventListener('click', () => {
    head3d.setPose(Number(b.dataset.cadyaw), Number(b.dataset.cadpitch));
    head3d.showAtlas = false;
    renderCanvas();
    haptic(8);
  }));
  $('btnApplyHair3d').addEventListener('click', () => {
    state.hairOn3D = !state.hairOn3D;
    head3d.showAtlas = false;
    updateStage3dCard();
    renderCanvas();
    showToast(state.hairOn3D ? 'Step 2: Hairstyle locked to 3D head!' : 'Showing Bare 3D Head');
    haptic(12);
  });
  $('btnToggleAtlas').addEventListener('click', () => {
    head3d.showAtlas = !head3d.showAtlas;
    updateStage3dCard();
    renderCanvas();
  });
  $('btn3dWire').addEventListener('click', () => {
    state.guides.mesh = !state.guides.mesh;
    syncSliders();
    updateStage3dCard();
    renderCanvas();
  });
  $('btn3dSpin').addEventListener('click', () => {
    if (state.spin3dTimer) {
      stop3dSpin();
      return;
    }
    let dir = 1;
    $('btn3dSpin').setAttribute('aria-pressed', 'true');
    $('btn3dSpin').textContent = 'Stop Spin';
    state.spin3dTimer = setInterval(() => {
      head3d.nudge(0.055 * dir, 0);
      if (head3d.rotY >= 0.78 || head3d.rotY <= -0.78) dir *= -1;
      renderCanvas();
    }, 40);
  });
  $('btnRebuild3d').addEventListener('click', openScanModal);
  $('btnExit3d').addEventListener('click', exit3dMode);
  $('cUvScale')?.addEventListener('input', (e) => {
    const v = Number(e.target.value);
    $('vUvScale').textContent = `${v}%`;
    head3d.setCalibration({ scale: v });
    renderCanvas();
  });
  $('cUvY')?.addEventListener('input', (e) => {
    const v = Number(e.target.value);
    $('vUvY').textContent = String(v);
    head3d.setCalibration({ offsetY: v });
    renderCanvas();
  });

  $('btnCompareCycle').addEventListener('click', () => {
    if (state.mode3d) exit3dMode();
    const modes = ['single', 'split-h', 'side-by-side', 'quad'];
    setCompareMode(modes[(modes.indexOf(state.compareMode) + 1) % modes.length]);
  });
  const peekStart = () => { state.peekOriginal = true; renderCanvas(); };
  const peekEnd = () => { state.peekOriginal = false; renderCanvas(); };
  $('btnPeek').addEventListener('pointerdown', peekStart);
  $('btnPeek').addEventListener('pointerup', peekEnd);
  $('btnPeek').addEventListener('pointerleave', peekEnd);
  $('btnPeek').addEventListener('pointercancel', peekEnd);
  $('btnMeshQuick').addEventListener('click', () => { state.guides.mesh = !state.guides.mesh; syncSliders(); renderCanvas(); });
  $('btnFocus').addEventListener('click', () => {
    const on = document.body.classList.toggle('focus-mode');
    $('btnFocus').setAttribute('aria-pressed', String(on));
  });

  // Styles tab filters
  $('styleSearch').addEventListener('input', (e) => { state.search = e.target.value; renderGallery(); });
  document.querySelectorAll('.filter-pill').forEach((btn) => btn.addEventListener('click', () => {
    document.querySelectorAll('.filter-pill').forEach((b) => b.classList.toggle('active', b === btn));
    state.filter = btn.dataset.filter;
    renderGallery();
  }));
  $('lengthFilter').addEventListener('change', (e) => { state.lengthFilter = e.target.value; renderGallery(); });
  $('occasionFilter').addEventListener('change', (e) => { state.occasionFilter = e.target.value; renderGallery(); });
  $('sortSelect').addEventListener('change', (e) => { state.sortBy = e.target.value; renderGallery(); });
  $('btnAutoBest').addEventListener('click', () => {
    const top = scoreStylesForShape(state.analysis?.shape || 'oval', state.preferredGender)[0];
    if (top) selectStyle(top.id);
    showToast('Best match applied!');
  });
  $('btnSurprise').addEventListener('click', () => {
    const pick = HAIRSTYLE_CATALOG[Math.floor(Math.random() * HAIRSTYLE_CATALOG.length)];
    selectStyle(pick.id);
    showToast(`Surprise: ${pick.nameEn}`);
  });

  // Bind sliders concisely
  const bindS = (id, vid, obj, key, fmt) => {
    $(id).addEventListener('input', () => {
      obj[key] = Number($(id).value);
      $(vid).textContent = fmt(obj[key]);
      renderCanvas();
    });
    $(id).addEventListener('change', () => pushHistory());
  };
  bindS('cScale', 'vScale', state.adjust, 'scale', (v) => `${v}%`);
  bindS('cOffsetY', 'vOffsetY', state.adjust, 'offsetY', (v) => `${v}`);
  bindS('cOffsetX', 'vOffsetX', state.adjust, 'offsetX', (v) => `${v}`);
  bindS('cStretchX', 'vStretchX', state.adjust, 'stretchX', (v) => `${v}%`);
  bindS('cStretchY', 'vStretchY', state.adjust, 'stretchY', (v) => `${v}%`);
  bindS('cTilt', 'vTilt', state.adjust, 'tilt', (v) => `${v}°`);
  bindS('cYaw', 'vYaw', state.adjust, 'yaw', (v) => `${v}°`);
  bindS('cPitch', 'vPitch', state.adjust, 'pitch', (v) => `${v}°`);
  bindS('cTint', 'vTint', state.adjust, 'tintStrength', (v) => `${v}%`);
  bindS('cOmbreSplit', 'vOmbreSplit', state.adjust, 'ombreSplit', (v) => `${v}%`);
  bindS('cOmbreStr', 'vOmbreStr', state.adjust, 'ombreStrength', (v) => `${v}%`);
  bindS('cHOp', 'vHOp', state.adjust, 'opacity', (v) => `${v}%`);
  bindS('cGloss', 'vGloss', state.adjust, 'glossSheen', (v) => `${v}%`);
  bindS('cHBri', 'vHBri', state.adjust, 'hairBrightness', (v) => `${v}%`);
  bindS('cHCon', 'vHCon', state.adjust, 'hairContrast', (v) => `${v}%`);
  bindS('cHSat', 'vHSat', state.adjust, 'hairSaturation', (v) => `${v}%`);
  bindS('cHue', 'vHue', state.adjust, 'hueShift', (v) => `${v}°`);
  bindS('cShadow', 'vShadow', state.adjust, 'rootShadow', (v) => `${v}%`);
  bindS('cSoft', 'vSoft', state.adjust, 'hairSoftness', (v) => `${v}%`);
  bindS('cBeardScale', 'vBeardScale', state.layers, 'beardScale', (v) => `${v}%`);
  bindS('cBeardY', 'vBeardY', state.layers, 'beardY', (v) => `${v}`);
  bindS('cBeardOp', 'vBeardOp', state.layers, 'beardOpacity', (v) => `${v}%`);
  bindS('cEyeScale', 'vEyeScale', state.layers, 'eyewearScale', (v) => `${v}%`);
  bindS('cEyeY', 'vEyeY', state.layers, 'eyewearY', (v) => `${v}`);
  bindS('cEyeTilt', 'vEyeTilt', state.layers, 'eyewearTilt', (v) => `${v}°`);
  bindS('cBokeh', 'vBokeh', state.photo, 'bokeh', (v) => `${v}%`);
  bindS('cPBri', 'vPBri', state.photo, 'brightness', (v) => `${v}%`);
  bindS('cPCon', 'vPCon', state.photo, 'contrast', (v) => `${v}%`);
  bindS('cPWarm', 'vPWarm', state.photo, 'warmth', (v) => `${v}`);
  bindS('cPSat', 'vPSat', state.photo, 'saturation', (v) => `${v}%`);
  bindS('cPVig', 'vPVig', state.photo, 'vignette', (v) => `${v}%`);

  $('cBrushSize').addEventListener('input', () => { state.brushSize = Number($('cBrushSize').value); $('vBrushSize').textContent = `${state.brushSize} px`; });
  $('cBrushSoft').addEventListener('input', () => { state.brushSoft = Number($('cBrushSoft').value); $('vBrushSoft').textContent = `${state.brushSoft}%`; });
  $('btnBrushToggle').addEventListener('click', () => setBrush(!state.brushActive));
  $('btnDoneBrush').addEventListener('click', () => setBrush(false));
  $('btnModeErase').addEventListener('click', () => { state.brushMode = 'erase'; $('btnModeErase').classList.add('active'); $('btnModeRestore').classList.remove('active'); $('brushPillText').textContent = 'Eraser Mode'; });
  $('btnModeRestore').addEventListener('click', () => { state.brushMode = 'restore'; $('btnModeRestore').classList.add('active'); $('btnModeErase').classList.remove('active'); $('brushPillText').textContent = 'Restore Mode'; });
  $('btnClearMask').addEventListener('click', () => { renderer.resetMask(); renderCanvas(); showToast('Mask cleared'); });

  $('btnFlip').addEventListener('click', () => { pushHistory(); state.adjust.flipH = !state.adjust.flipH; syncSliders(); renderCanvas(); });
  $('btnLockHair').addEventListener('click', () => { state.lockHair = !state.lockHair; syncSliders(); showToast(state.lockHair ? 'Hair layer locked' : 'Hair layer unlocked'); });
  $('btnResetFit').addEventListener('click', () => {
    pushHistory();
    Object.assign(state.adjust, { scale: 100, offsetX: 0, offsetY: 0, stretchX: 100, stretchY: 100, tilt: 0, flipH: false });
    state.adjust.yaw = state.analysis?.yaw || 0;
    syncSliders(); renderCanvas();
  });

  // Layers visibility
  [['tglHair', 'showHair'], ['tglBeard', 'showBeard'], ['tglEyewear', 'showEyewear'], ['tglAccessory', 'showAccessory']].forEach(([id, k]) => {
    $(id).addEventListener('click', () => { state.layers[k] = !state.layers[k]; syncSliders(); renderCanvas(); });
  });
  $('chkBeardSync').addEventListener('change', (e) => { state.layers.beardSyncHair = e.target.checked; renderCanvas(); });

  // Photo controls
  $('btnAutoEnhance').addEventListener('click', () => {
    pushHistory();
    Object.assign(state.photo, { filterId: 'studio-warm', brightness: 105, contrast: 108, warmth: 8, saturation: 106, vignette: 10 });
    syncSliders(); renderAllLists(); renderCanvas(); showToast('Auto-enhanced locally');
  });
  $('btnRotL').addEventListener('click', () => { state.photo.rotateDeg = (state.photo.rotateDeg - 90) % 360; renderCanvas(); });
  $('btnRotR').addEventListener('click', () => { state.photo.rotateDeg = (state.photo.rotateDeg + 90) % 360; renderCanvas(); });
  $('btnMirrorPhoto').addEventListener('click', () => { state.photo.mirror = !state.photo.mirror; syncSliders(); renderCanvas(); });
  $('btnResetPhoto').addEventListener('click', () => {
    Object.assign(state.photo, { filterId: 'original', brightness: 100, contrast: 100, exposure: 0, warmth: 0, saturation: 100, vignette: 0, bokeh: 0, rotateDeg: 0, mirror: false });
    syncSliders(); renderAllLists(); renderCanvas();
  });

  // Guides
  [['gMesh', 'mesh'], ['gGolden', 'golden'], ['gThirds', 'thirds'], ['gSymmetry', 'symmetry'], ['gAnchor', 'anchor']].forEach(([id, k]) => {
    $(id).addEventListener('click', () => { state.guides[k] = !state.guides[k]; syncSliders(); renderCanvas(); });
  });

  // Color lab extras
  $('customColorPicker').addEventListener('input', (e) => {
    state.adjust.shadeId = 'custom';
    state.adjust.customHex = e.target.value;
    if (state.adjust.tintStrength < 20) state.adjust.tintStrength = 62;
    syncSliders(); renderSwatches(); renderCanvas();
  });
  $('chkOmbre').addEventListener('change', (e) => { state.adjust.ombreEnabled = e.target.checked; renderCanvas(); });
  $('ombreColorPicker').addEventListener('input', (e) => { state.adjust.tipHex = e.target.value; state.adjust.ombreEnabled = true; $('chkOmbre').checked = true; renderCanvas(); });
  $('btnMatchUndertone').addEventListener('click', () => {
    const ut = state.analysis?.undertone || 'neutral';
    const picks = COLOR_SHADES.filter((c) => c.undertone.includes(ut) && c.id !== 'natural');
    const chosen = picks[Math.floor(Math.random() * picks.length)] || COLOR_SHADES[3];
    state.adjust.shadeId = chosen.id; state.adjust.tintStrength = chosen.intensity;
    syncSliders(); renderSwatches(); renderCanvas();
    showToast(`Matched ${chosen.labelEn} for ${ut} undertone`);
  });
  $('btnMatchLight').addEventListener('click', () => {
    const l = state.analysis?.quality?.lighting || 90;
    state.adjust.hairBrightness = Math.max(85, Math.min(115, Math.round(88 + (l / 100) * 18)));
    state.adjust.hairContrast = 104;
    syncSliders(); renderCanvas(); showToast('Matched photo lighting');
  });

  // Analysis brief actions
  $('btnCopyBrief').addEventListener('click', () => {
    navigator.clipboard?.writeText(`${getActiveStyle().nameEn}: ${$('barberBriefText').textContent}`).then(() => showToast('Barber brief copied!')).catch(() => showToast('Select text to copy.'));
  });
  $('btnDownloadCard').addEventListener('click', () => downloadDataUrl(renderer.exportBarberCard(state, $('barberBriefText').textContent), 'dressing-sense-stylist-card.png'));
  $('btnPrintBrief').addEventListener('click', () => window.print());

  // Compare & Quad slots
  document.querySelectorAll('[data-cmp]').forEach((b) => b.addEventListener('click', () => setCompareMode(b.dataset.cmp)));
  document.querySelectorAll('[data-slot]').forEach((b) => b.addEventListener('click', () => {
    const idx = Number(b.dataset.slot);
    state.quadSlots[idx] = state.selectedStyleId;
    showToast(`Pinned to Slot ${String.fromCharCode(65 + idx)}`);
    if (state.compareMode === 'quad') renderCanvas();
  }));

  // Export & Save Lookbook
  $('expFormat').addEventListener('change', (e) => { state.exportFormat = e.target.value; savePrefs(); });
  $('expScale').addEventListener('change', (e) => { state.exportScale = Number(e.target.value); savePrefs(); });
  $('cExpQ').addEventListener('input', (e) => { state.exportQuality = Number(e.target.value); $('vExpQ').textContent = `${state.exportQuality}%`; savePrefs(); });
  $('chkWatermark').addEventListener('change', (e) => { state.watermark = e.target.checked; savePrefs(); });
  $('btnExportLook').addEventListener('click', exportLook);
  $('btnExportCollage').addEventListener('click', () => downloadDataUrl(renderer.exportCollage(state), 'dressing-sense-collage.png'));
  $('btnCopyImg').addEventListener('click', async () => {
    try {
      const { canvas: out } = renderer.exportImage(state, { format: 'png', scale: 1 });
      out.toBlob(async (blob) => {
        if (blob && navigator.clipboard && window.ClipboardItem) {
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
          showToast('Image copied to clipboard!');
        } else showToast('Clipboard image copy unsupported here.');
      });
    } catch { showToast('Copy unavailable.'); }
  });
  $('btnShareImg').addEventListener('click', async () => {
    const { canvas: out } = renderer.exportImage(state, { format: 'png', scale: 1, watermark: state.watermark });
    out.toBlob(async (blob) => {
      const file = blob ? new File([blob], 'dressing-sense-look.png', { type: 'image/png' }) : null;
      if (file && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ title: 'Dressing Sense Look', files: [file] }).catch(() => {});
      } else {
        exportLook();
      }
    });
  });

  document.querySelectorAll('#starPicker button').forEach((b) => b.addEventListener('click', () => {
    state.starRating = Number(b.dataset.star);
    document.querySelectorAll('#starPicker button').forEach((s) => s.classList.toggle('lit', Number(s.dataset.star) <= state.starRating));
  }));
  $('btnSaveLook').addEventListener('click', () => {
    const st = getActiveStyle();
    const name = $('lookNameInput').value.trim() || `${st.nameEn} Look`;
    const notes = $('lookNotesInput').value.trim();
    const { dataUrl } = renderer.exportImage(state, { format: 'jpeg', scale: 1, quality: 70 });
    const entry = {
      id: `lk_${Date.now()}`, name, notes, rating: state.starRating,
      styleName: st.nameEn, thumb: dataUrl, snapshot: getSnapshot(),
    };
    state.lookbook = [entry, ...state.lookbook].slice(0, 40);
    storage.saveLookbook(state.lookbook);
    $('lookNameInput').value = ''; $('lookNotesInput').value = '';
    renderLookbook(); showToast('Look saved offline!'); haptic(14);
  });

  // 3D scan controls
  $('scanFrameSlider').addEventListener('input', (e) => applyScanFrame(Number(e.target.value), true));
  $('btnClearScan').addEventListener('click', () => { clearScan(); exit3dMode(); });
  $('btnTurntable').addEventListener('click', () => {
    if (state.turntableTimer) { stopTurntable(); return; }
    if (!state.scanFrames.length) return;
    $('btnTurntable').textContent = t('scanPause');
    let dir = 1;
    state.turntableTimer = setInterval(() => {
      let next = state.scanIndex + dir;
      if (next >= state.scanFrames.length || next < 0) { dir *= -1; next = state.scanIndex + dir; }
      applyScanFrame(Math.max(0, Math.min(state.scanFrames.length - 1, next)), true);
    }, 320);
  });

  // Camera & Scan Modals
  $('btnCamFlip').addEventListener('click', () => {
    if (state.countdownTimer) { clearInterval(state.countdownTimer); state.countdownTimer = null; $('cameraCountdown').hidden = true; }
    state.cameraFacing = state.cameraFacing === 'user' ? 'environment' : 'user';
    openCamera();
  });
  $('btnCamGrid').addEventListener('click', () => { $('camGrid').hidden = !$('camGrid').hidden; });
  $('btnCamTimer').addEventListener('click', () => {
    if (!state.cameraStream) return;
    if (state.countdownTimer) clearInterval(state.countdownTimer);
    let c = 3; $('cameraCountdown').hidden = false; $('cameraCountdown').textContent = '3';
    state.countdownTimer = setInterval(() => {
      c--;
      if (c <= 0) {
        clearInterval(state.countdownTimer); state.countdownTimer = null;
        $('cameraCountdown').hidden = true; captureCameraPhoto();
      } else $('cameraCountdown').textContent = String(c);
    }, 850);
  });
  $('btnCamAutoSnap').addEventListener('click', () => {
    state.camAutoSnap = !state.camAutoSnap;
    try { localStorage.setItem('ds_cam_auto_snap', state.camAutoSnap ? '1' : '0'); } catch {}
    syncCamAutoSnapBtn();
    if (state.camAutoSnap && state.cameraStream) startCamAutoSnap();
    else stopCamAutoSnap();
  });
  $('btnCameraCapture').addEventListener('click', captureCameraPhoto);
  // 5-Angle Guided Capture Studio (v3.1)
  $('btnScanVoice').addEventListener('click', () => {
    state.voiceGuide = !state.voiceGuide;
    syncVoiceButton();
    if (state.voiceGuide) {
      speakCue(state.lang === 'hi' ? 'वॉइस गाइड चालू है।' : 'Voice guide is on.');
    } else {
      stopVoice();
    }
    try { localStorage.setItem('ds_voice_guide', state.voiceGuide ? '1' : '0'); } catch {}
  });
  document.querySelectorAll('.scan-tab').forEach((b) => b.addEventListener('click', () => {
    stopScanAll();
    switchScanTab(b.dataset.scantab);
  }));
  $('btnClipDur3').addEventListener('click', () => {
    state.clipDurationSec = 3;
    $('btnClipDur3').classList.add('active');
    $('btnClipDur4').classList.remove('active');
    renderScanSlots();
  });
  $('btnClipDur4').addEventListener('click', () => {
    state.clipDurationSec = 4;
    $('btnClipDur4').classList.add('active');
    $('btnClipDur3').classList.remove('active');
    renderScanSlots();
  });
  $('btnScanMode8')?.addEventListener('click', () => switchScanMode('full8'));
  $('btnScanMode5')?.addEventListener('click', () => switchScanMode('quick5'));
  $('btnFlipScanCam')?.addEventListener('click', flipScanCamera);
  $('btnOneVideoStart')?.addEventListener('click', () => startLiveBuild('base'));
  $('btnLiveBuildStart')?.addEventListener('click', () => startLiveBuild('base'));
  $('btnRefineModel')?.addEventListener('click', () => startRefineModel());
  $('btnAddPartPhoto')?.addEventListener('click', () => $('partPhotoInput')?.click());
  $('partPhotoInput')?.addEventListener('change', (e) => {
    if (e.target.files?.[0]) handlePartPhotoFile(e.target.files[0]);
    e.target.value = '';
  });
  $('btnAttachPartsYes')?.addEventListener('click', () => applyApprovedPartAttachments());
  $('btnAttachPartsNo')?.addEventListener('click', () => closePartAttachModal(true));
  $('btnAttachPartsClose')?.addEventListener('click', () => closePartAttachModal(true));
  $('partAttachModal')?.addEventListener('click', (e) => {
    if (e.target === $('partAttachModal')) closePartAttachModal(true);
  });
  $('btnToggleLiveVideo')?.addEventListener('click', () => toggleLiveBuildVideo());
  $('btnLiveBuildFlip')?.addEventListener('click', () => flipLiveBuildCamera());
  $('btnLiveBuildReset')?.addEventListener('click', () => resetLiveBuildParts());
  $('btnOneVideoUpload')?.addEventListener('click', () => $('videoUploadInput').click());
  $('btnToggleScanMore')?.addEventListener('click', () => {
    const d = $('scanMoreDrawer');
    if (!d) return;
    const open = d.hidden;
    d.hidden = !open;
    if ($('scanSlotsGrid')) $('scanSlotsGrid').hidden = !open;
    if ($('scanManualDockRow')) $('scanManualDockRow').hidden = !open;
    if ($('scanModePills')) $('scanModePills').hidden = !open;
    $('btnToggleScanMore').setAttribute('aria-expanded', String(open));
    $('btnToggleScanMore').textContent = open ? 'Less ▴' : 'More ▾';
  });
  $('btnRecordAngle').addEventListener('click', () => recordAngleClip(state.activeAngleIdx));
  $('btnSnapAngle').addEventListener('click', () => {
    const ang = getScanAngles()[state.activeAngleIdx];
    if (ang?.needsTimer) timerSnapAngle(state.activeAngleIdx);
    else snapAnglePhoto(state.activeAngleIdx);
  });
  $('btnTimerAngle')?.addEventListener('click', () => timerSnapAngle(state.activeAngleIdx));
  $('btnClearScanSlots')?.addEventListener('click', () => {
    stopScanAll();
    state.clipSlots = new Array(getScanAngles().length).fill(null);
    state.activeAngleIdx = 0;
    renderScanSlots();
    showToast('Scan slots cleared.');
  });
  $('btnUploadAngle').addEventListener('click', () => $('angleUploadInput').click());
  $('angleUploadInput').addEventListener('change', (e) => {
    if (e.target.files?.[0]) handleAngleUpload(e.target.files[0], state.activeAngleIdx);
    e.target.value = '';
  });
  $('btnStopScan').addEventListener('click', () => { stopScanAll(); renderScanSlots(); });
  $('btnStopAuto').addEventListener('click', () => { stopScanAll(); renderAutoRoadmap(-1, 2); });
  $('btnPoseAuto').addEventListener('click', () => {
    state.autoSaveScan = !state.autoSaveScan;
    try { localStorage.setItem('ds_auto_save_scan', state.autoSaveScan ? '1' : '0'); } catch {}
    syncAutoSaveButton();
    if (state.autoSaveScan && state.scanStream && state.scanTab === 'clips') {
      startPoseAutoCapture();
    } else {
      stopScanAll();
      renderScanSlots();
    }
  });
  $('btnBuild5Clip3D').addEventListener('click', build3DFrom5Clips);
  $('btnStartScan').addEventListener('click', () => runTimedScan(10000));
  $('btnScan15s').addEventListener('click', () => runTimedScan(15000));
  $('btnUploadVideo').addEventListener('click', () => $('videoUploadInput').click());
  $('btnUploadMultiPhotos').addEventListener('click', () => $('multiPhotoInput').click());
  $('btn3dLiveVideo')?.addEventListener('click', () => $('videoUploadInput').click());
  $('btn3dMultiPhotos')?.addEventListener('click', () => $('multiPhotoInput').click());
  $('btnToggleParts')?.addEventListener('click', () => {
    const p = $('livePartsPanel');
    if (!p) return;
    p.hidden = !p.hidden;
    $('btnToggleParts').setAttribute('aria-pressed', String(!p.hidden));
    if (!p.hidden) renderLivePartsPanel(true);
  });
  $('multiPhotoInput').addEventListener('change', (e) => {
    if (e.target.files?.length) handleMultiPhotoUpload(e.target.files);
    e.target.value = '';
  });
  $('videoUploadInput').addEventListener('change', (e) => { if (e.target.files?.[0]) handleVideoUpload(e.target.files[0]); e.target.value = ''; });

  // Settings / Backup / Modals
  $('themeLightBtn').addEventListener('click', () => applyTheme('light'));
  $('themeDarkBtn').addEventListener('click', () => applyTheme('dark'));
  $('densNormBtn').addEventListener('click', () => applyDensity('normal'));
  $('densCompactBtn').addEventListener('click', () => applyDensity('compact'));
  $('btnExportJson').addEventListener('click', () => {
    const blob = new Blob([storage.exportAll()], { type: 'application/json' });
    const objUrl = URL.createObjectURL(blob);
    downloadDataUrl(objUrl, 'dressing-sense-backup.json');
    setTimeout(() => URL.revokeObjectURL(objUrl), 2500);
  });
  $('btnImportJson').addEventListener('click', () => $('importJsonInput').click());
  $('importJsonInput').addEventListener('change', (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    f.text().then((txt) => {
      storage.importAll(txt);
      state.lookbook = storage.getLookbook();
      state.favorites = storage.getFavorites();
      state.recent = storage.getRecent();
      renderLookbook(); renderGallery(); renderRecent(); showToast('Backup restored offline!');
    }).catch(() => showToast('Invalid backup file.')).finally(() => { e.target.value = ''; });
  });
  $('btnWipeData').addEventListener('click', () => {
    storage.clearAll();
    state.lookbook = []; state.favorites = new Set(); state.recent = [];
    renderLookbook(); renderGallery(); renderRecent();
    showToast('All local data cleared.');
  });
  $('btnOpenTour').addEventListener('click', () => { $('settingsModal').hidden = true; $('tourModal').hidden = false; });
  $('btnOpenKeys').addEventListener('click', () => { $('settingsModal').hidden = true; $('keysModal').hidden = false; });
  $('cmdInput').addEventListener('input', (e) => renderCommands(e.target.value));

  document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => {
    const id = b.dataset.close;
    $(id).hidden = true;
    if (id === 'cameraModal') {
      stopCamAutoSnap();
      if (state.countdownTimer) { clearInterval(state.countdownTimer); state.countdownTimer = null; $('cameraCountdown').hidden = true; }
      stopStream(state.cameraStream); state.cameraStream = null;
    }
    if (id === 'scanModal') {
      stopScanAll();
      stopStream(state.scanStream); state.scanStream = null;
    }
  }));

  // Drag-and-drop & clipboard paste
  canvasShell.addEventListener('dragover', (e) => { e.preventDefault(); $('dropOverlay').hidden = false; });
  canvasShell.addEventListener('dragleave', () => { $('dropOverlay').hidden = true; });
  canvasShell.addEventListener('drop', (e) => {
    e.preventDefault(); $('dropOverlay').hidden = true;
    const files = Array.from(e.dataTransfer?.files || []);
    if (!files.length) return;
    if (files.length > 1) {
      handleMultiPhotoUpload(files);
    } else if (files[0].type.startsWith('video/')) {
      handleVideoUpload(files[0]);
    } else {
      handleImageFile(files[0]);
    }
  });
  window.addEventListener('paste', (e) => {
    const item = Array.from(e.clipboardData?.items || []).find((i) => i.type.startsWith('image/'));
    if (item) handleImageFile(item.getAsFile());
  });

  // Mobile-native multi-touch gestures (1-finger drag / paint, 2-finger pinch zoom & rotate, double-tap reset)
  canvas.addEventListener('pointerdown', (e) => {
    if (state.compareMode === 'split-h' || state.compareMode === 'split-v') return;
    canvas.setPointerCapture(e.pointerId);

    if (state.brushActive) {
      state.isPainting = true;
      const rect = canvas.getBoundingClientRect();
      renderer.paintMask((e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height, state.brushSize, state.brushSoft / 100, state.brushMode);
      renderCanvas();
      return;
    }

    const now = Date.now();
    if (state.activePointers.size === 0 && now - state.lastTapAt < 280) {
      if (state.mode3d) {
        head3d.reset();
        renderCanvas();
        showToast('3D view reset');
      } else {
        state.adjust.offsetX = 0; state.adjust.offsetY = 0; state.adjust.scale = 100; state.adjust.tilt = 0;
        syncSliders(); renderCanvas(); showToast('Fit centered');
      }
    }
    state.lastTapAt = now;

    state.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (state.activePointers.size === 2) {
      const [p1, p2] = Array.from(state.activePointers.values());
      state.pinchStart = {
        dist: Math.hypot(p2.x - p1.x, p2.y - p1.y),
        angle: Math.atan2(p2.y - p1.y, p2.x - p1.x),
        scale: state.adjust.scale,
        tilt: state.adjust.tilt,
        zoom: head3d.zoom,
      };
    } else if (state.activePointers.size === 1) {
      state.dragStart = { x: e.clientX, y: e.clientY, ox: state.adjust.offsetX, oy: state.adjust.offsetY };
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (state.brushActive && state.isPainting) {
      const rect = canvas.getBoundingClientRect();
      renderer.paintMask((e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height, state.brushSize, state.brushSoft / 100, state.brushMode);
      renderCanvas();
      return;
    }
    if (!state.activePointers.has(e.pointerId) || (state.lockHair && !state.mode3d)) return;
    state.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (state.activePointers.size === 2 && state.pinchStart) {
      const [p1, p2] = Array.from(state.activePointers.values());
      const d = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      const ang = Math.atan2(p2.y - p1.y, p2.x - p1.x);
      if (state.mode3d) {
        head3d.zoom = Math.max(0.75, Math.min(1.55, (state.pinchStart.zoom || 1) * (d / Math.max(state.pinchStart.dist, 1))));
      } else {
        state.adjust.scale = Math.max(60, Math.min(160, Math.round(state.pinchStart.scale * (d / Math.max(state.pinchStart.dist, 1)))));
        state.adjust.tilt = Math.max(-30, Math.min(30, Math.round(state.pinchStart.tilt + ((ang - state.pinchStart.angle) * 180) / Math.PI)));
        syncSliders();
      }
      renderCanvas();
    } else if (state.activePointers.size === 1 && state.dragStart) {
      if (state.mode3d) {
        const dx = e.clientX - state.dragStart.x;
        const dy = e.clientY - state.dragStart.y;
        head3d.nudge(dx * 0.008, dy * 0.005);
        state.dragStart.x = e.clientX;
        state.dragStart.y = e.clientY;
        renderCanvas();
      } else {
        const rect = canvas.getBoundingClientRect();
        state.adjust.offsetX = Math.max(-140, Math.min(140, Math.round(state.dragStart.ox + (e.clientX - state.dragStart.x) * (864 / Math.max(rect.width, 1)))));
        state.adjust.offsetY = Math.max(-160, Math.min(160, Math.round(state.dragStart.oy + (e.clientY - state.dragStart.y) * (1152 / Math.max(rect.height, 1)))));
        syncSliders(); renderCanvas();
      }
    }
  });
  const endPtr = (e) => {
    state.activePointers.delete(e.pointerId);
    if (state.activePointers.size < 2) state.pinchStart = null;
    if (state.activePointers.size === 1) {
      const [rem] = Array.from(state.activePointers.values());
      state.dragStart = { x: rem.x, y: rem.y, ox: state.adjust.offsetX, oy: state.adjust.offsetY };
    }
    if (state.isPainting) { state.isPainting = false; pushHistory(); }
  };
  canvas.addEventListener('pointerup', endPtr);
  canvas.addEventListener('pointercancel', endPtr);
  canvas.addEventListener('wheel', (e) => {
    if (state.lockHair && !state.mode3d) return;
    e.preventDefault();
    if (state.mode3d) {
      head3d.zoom = Math.max(0.75, Math.min(1.45, head3d.zoom + (e.deltaY < 0 ? 0.05 : -0.05)));
    } else {
      state.adjust.scale = Math.max(60, Math.min(160, state.adjust.scale + (e.deltaY < 0 ? 2 : -2)));
      syncSliders();
    }
    renderCanvas();
  }, { passive: false });

  // Split divider drag
  $('splitDivider').addEventListener('pointerdown', (e) => { state.isDraggingSplit = true; $('splitDivider').setPointerCapture(e.pointerId); });
  $('splitDivider').addEventListener('pointermove', (e) => {
    if (!state.isDraggingSplit) return;
    const rect = canvasShell.getBoundingClientRect();
    const r = state.compareMode === 'split-v'
      ? (e.clientY - rect.top) / rect.height
      : (e.clientX - rect.left) / rect.width;
    state.splitRatio = Math.max(0.06, Math.min(0.94, r));
    $('splitDivider').style.left = state.compareMode === 'split-v' ? '0' : `${state.splitRatio * 100}%`;
    $('splitDivider').style.top = state.compareMode === 'split-v' ? `${state.splitRatio * 100}%` : '0';
    renderCanvas();
  });
  const endSplit = () => { state.isDraggingSplit = false; };
  $('splitDivider').addEventListener('pointerup', endSplit);
  $('splitDivider').addEventListener('pointercancel', endSplit);

  // Keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
      if (e.key === 'Escape') { $('cmdModal').hidden = true; }
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); $('cmdModal').hidden = false; renderCommands(''); $('cmdInput').focus(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); applySnapshot(history.undo(getSnapshot())); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); applySnapshot(history.redo(getSnapshot())); return; }
    if (e.key === 'Escape') {
      document.querySelectorAll('.modal-backdrop').forEach((m) => { m.hidden = true; });
      stopCamAutoSnap();
      if (state.countdownTimer) { clearInterval(state.countdownTimer); state.countdownTimer = null; $('cameraCountdown').hidden = true; }
      stopScanAll();
      stopStream(state.cameraStream); state.cameraStream = null;
      stopStream(state.scanStream); state.scanStream = null;
      return;
    }
    const k = e.key.toLowerCase();
    const step = e.shiftKey ? 10 : 2;
    if (k === 'c') $('btnCompareCycle').click();
    else if (k === 'm') $('btnMeshQuick').click();
    else if (k === 'g') $('gGolden').click();
    else if (k === 'b' && !state.peekOriginal) { state.peekOriginal = true; renderCanvas(); }
    else if (k === '[') {
      const idx = HAIRSTYLE_CATALOG.findIndex((s) => s.id === state.selectedStyleId);
      selectStyle(HAIRSTYLE_CATALOG[(idx - 1 + HAIRSTYLE_CATALOG.length) % HAIRSTYLE_CATALOG.length].id);
    } else if (k === ']') {
      const idx = HAIRSTYLE_CATALOG.findIndex((s) => s.id === state.selectedStyleId);
      selectStyle(HAIRSTYLE_CATALOG[(idx + 1) % HAIRSTYLE_CATALOG.length].id);
    }
    else if (k === 'e') { switchNav('studio'); activateSubtab('brush'); setBrush(!state.brushActive); }
    else if (k === 'r') $('btnResetFit').click();
    else if (k === 't') applyTheme(state.theme === 'dark' ? 'light' : 'dark');
    else if (k === 'l') $('btnLang').click();
    else if (k === 'd') exportLook();
    else if (k === '?') $('keysModal').hidden = false;
    else if (e.key === 'ArrowLeft') { state.adjust.offsetX = Math.max(-140, state.adjust.offsetX - step); syncSliders(); renderCanvas(); }
    else if (e.key === 'ArrowRight') { state.adjust.offsetX = Math.min(140, state.adjust.offsetX + step); syncSliders(); renderCanvas(); }
    else if (e.key === 'ArrowUp') { state.adjust.offsetY = Math.max(-160, state.adjust.offsetY - step); syncSliders(); renderCanvas(); }
    else if (e.key === 'ArrowDown') { state.adjust.offsetY = Math.min(160, state.adjust.offsetY + step); syncSliders(); renderCanvas(); }
  });
  window.addEventListener('keyup', (e) => {
    if (e.key.toLowerCase() === 'b' && state.peekOriginal) { state.peekOriginal = false; renderCanvas(); }
  });
}

async function init() {
  applyTheme(state.theme);
  applyDensity(state.density);
  bindEvents();

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }

  try {
    const res = await fetch(`assets/overlay-meta.json?${ASSET_VER}`);
    state.overlayMeta = await res.json();
  } catch (err) {
    console.warn('Could not load overlay-meta.json', err);
  }

  await Promise.all(
    HAIRSTYLE_CATALOG.map(async (s) => {
      const src = `${state.overlayMeta[s.id]?.file || `assets/hair-${s.id}.png`}?${ASSET_VER}`;
      try { state.hairImages.set(s.id, await loadImage(src)); } catch {}
    })
  );

  applyLanguage();
  initProSuite({
    state, head3d, renderer, canvas, $, showToast, renderCanvas, runAutoMagic,
    selectStyle, loadImage, downloadDataUrl, pushHistory, getSnapshot, applySnapshot,
  });
  await loadDemo('man');
  pushHistory();
  // Quietly warm up self-hosted 478-landmark MediaPipe engine in background
  setTimeout(() => { initMediaPipe().catch(() => {}); }, 800);
}

init();
