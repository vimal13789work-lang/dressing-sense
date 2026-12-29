/**
 * Dressing Sense — Pro Suite UI Controller (v6.0, Auto & Manual Modes).
 * Modularized cleanly out of app.js so all 60+ Pro controls stay crisp & fast.
 */

import {
  LIGHTING_RIGS, STUDIO_BACKGROUNDS, HAIR_TYPES, CLIMATES, BARBER_CHECKLIST,
  REGIONAL_PACKS, computeGrowthAndCost, scoreQuizRecommendations,
  exportStoryCard9x16, exportBarberBlueprintPNG, recordCanvasWebM,
  hashPin, createDsBundle, createVoiceCommandListener,
} from './pro-features.js';
import {
  idbGetAllLooks, idbSaveLook, getProfiles, addProfile,
} from './idb-store.js';
import { HAIRSTYLE_CATALOG, COLOR_SHADES } from './catalog.js';

export function initProSuite(ctx) {
  const {
    state, head3d, canvas, $, showToast, renderCanvas, runAutoMagic,
    selectStyle, loadImage, downloadDataUrl, pushHistory, getSnapshot, applySnapshot,
  } = ctx;

  // Ensure state.pro defaults exist
  state.pro = {
    mode: 'auto',
    bgId: 'original',
    fadeHeight: 'mid',
    volume: 100,
    length: 100,
    greyPct: 0,
    fadeWeek: 1,
    browTint: 0,
    lipTint: 0,
    lipHex: '#b65b61',
    blendMode: 'source-over',
    lightRig: 'salon',
    hairType: '2A',
    climate: 'moderate',
    growthMonths: 3,
    quiz: { maintenance: 'low', helmet: false, dressCode: 'smart' },
    checklist: BARBER_CHECKLIST.map((t, i) => ({ text: t, checked: i < 2 })),
    activeProfileId: 'me',
    regLang: 'en',
    bounceTimer: null,
    ...(state.pro || {}),
  };

  let voiceRec = null;

  const setProMode = (mode) => {
    state.pro.mode = mode;
    $('proModeAuto')?.classList.toggle('active', mode === 'auto');
    $('proModeAuto')?.setAttribute('aria-pressed', String(mode === 'auto'));
    $('proModeManual')?.classList.toggle('active', mode === 'manual');
    $('proModeManual')?.setAttribute('aria-pressed', String(mode === 'manual'));
    if (mode === 'auto') {
      applyAutoProFx();
    }
  };

  const applyAutoProFx = () => {
    const shape = state.analysis?.shape || 'oval';
    state.pro.fadeHeight = shape === 'round' ? 'high' : shape === 'oblong' ? 'low' : 'mid';
    state.pro.volume = shape === 'round' ? 112 : shape === 'oblong' ? 96 : 104;
    state.pro.length = 100;
    state.pro.browTint = state.analysis?.landmarks?.length >= 468 ? 30 : 0;
    state.pro.lipTint = state.preferredGender === 'women' && state.analysis?.landmarks?.length >= 468 ? 28 : 0;
    state.pro.bgId = 'original';
    state.pro.blendMode = 'source-over';
    state.pro.lightRig = state.analysis?.undertone === 'warm' ? 'sunlight' : state.analysis?.undertone === 'cool' ? 'cool' : 'salon';
    head3d.setLightRig(state.pro.lightRig);
    syncFxUI();
    renderCanvas();
  };

  const syncFxUI = () => {
    const p = state.pro;
    $('proVol').value = String(p.volume);
    $('lblProVol').textContent = `${p.volume}%`;
    $('proLen').value = String(p.length);
    $('lblProLen').textContent = `${p.length}%`;
    $('proGrey').value = String(p.greyPct);
    $('lblProGrey').textContent = `${p.greyPct}%`;
    $('proFadeWk').value = String(p.fadeWeek);
    $('lblProFadeWk').textContent = `Week ${p.fadeWeek}`;
    $('proBrow').value = String(p.browTint);
    $('lblProBrow').textContent = `${p.browTint}%`;
    $('proLip').value = String(p.lipTint);
    $('lblProLip').textContent = `${p.lipTint}%`;
    document.querySelectorAll('#proFadeRow .mini-chip').forEach((b) => b.classList.toggle('active', b.dataset.fade === p.fadeHeight));
    document.querySelectorAll('#proBlendRow .mini-chip').forEach((b) => b.classList.toggle('active', b.dataset.blend === p.blendMode));
    renderBgSwatches();
    renderLightRigs();
  };

  const renderBgSwatches = () => {
    const box = $('proBgRow');
    if (!box) return;
    box.innerHTML = '';
    STUDIO_BACKGROUNDS.forEach((bg) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'mini-chip' + (state.pro.bgId === bg.id ? ' active' : '');
      b.textContent = bg.label;
      b.addEventListener('click', () => {
        state.pro.bgId = bg.id;
        state.photo.bokeh = bg.id === 'blur' ? 28 : 0;
        renderBgSwatches();
        renderCanvas();
      });
      box.appendChild(b);
    });
  };

  const renderLightRigs = () => {
    const box = $('proLightRow');
    if (!box) return;
    box.innerHTML = '';
    LIGHTING_RIGS.forEach((rig) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'mini-chip' + (state.pro.lightRig === rig.id ? ' active' : '');
      b.textContent = rig.label;
      b.addEventListener('click', () => {
        state.pro.lightRig = rig.id;
        head3d.setLightRig(rig.id);
        renderLightRigs();
        renderCanvas();
        showToast(`3D Light: ${rig.label}`);
      });
      box.appendChild(b);
    });
  };

  const renderPlanTab = () => {
    const htBox = $('proHairTypeRow');
    if (htBox) {
      htBox.innerHTML = '';
      HAIR_TYPES.forEach((t) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'mini-chip' + (state.pro.hairType === t.id ? ' active' : '');
        b.textContent = t.label;
        b.addEventListener('click', () => { state.pro.hairType = t.id; renderPlanTab(); });
        htBox.appendChild(b);
      });
    }
    const clBox = $('proClimateRow');
    if (clBox) {
      clBox.innerHTML = '';
      CLIMATES.forEach((cl) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'mini-chip' + (state.pro.climate === cl.id ? ' active' : '');
        b.textContent = cl.label;
        b.addEventListener('click', () => { state.pro.climate = cl.id; renderPlanTab(); });
        clBox.appendChild(b);
      });
    }
    const months = Number($('proGrowthMo')?.value ?? state.pro.growthMonths);
    state.pro.growthMonths = months;
    if ($('lblProGrowth')) $('lblProGrowth').textContent = months === 0 ? 'Now' : `${months} mo`;
    const gc = computeGrowthAndCost({
      months,
      fadeHeight: state.pro.fadeHeight,
      hasColor: state.adjust.shadeId !== 'natural',
      hairType: state.pro.hairType,
      currency: 'INR',
    });
    const climTip = CLIMATES.find((c) => c.id === state.pro.climate)?.tip || '';
    if ($('proGrowthCard')) {
      $('proGrowthCard').innerHTML = `<strong>Growth:</strong> ${gc.stageNote}<br/><strong>Est. Yearly Cost:</strong> ${gc.sym}${gc.yearlyTotal.toLocaleString()} (${gc.visitsPerYear} visits/yr)<br/><strong>Routine:</strong> ${gc.routine}<br/><strong>Climate Tip:</strong> ${climTip}`;
    }

    const quizTop = scoreQuizRecommendations({
      gender: state.preferredGender,
      maintenance: state.pro.quiz.maintenance,
      helmet: state.pro.quiz.helmet,
      dressCode: state.pro.quiz.dressCode,
      shape: state.analysis?.shape || 'oval',
    });
    if ($('proQuizResult')) {
      $('proQuizResult').innerHTML = '<strong>Top Quiz Matches:</strong> ' + quizTop.map((s) => `${s.nameEn} (${s.quizScore}%)`).join(' · ');
    }

    const ckBox = $('proChecklist');
    if (ckBox) {
      ckBox.innerHTML = '';
      state.pro.checklist.forEach((item, idx) => {
        const lbl = document.createElement('label');
        lbl.className = 'pro-check-item';
        lbl.innerHTML = `<input type="checkbox" ${item.checked ? 'checked' : ''} /><span>${item.text}</span>`;
        lbl.querySelector('input').addEventListener('change', (e) => {
          state.pro.checklist[idx].checked = e.target.checked;
        });
        ckBox.appendChild(lbl);
      });
    }
  };

  const renderProfiles = async () => {
    const box = $('proProfileRow');
    if (!box) return;
    const list = getProfiles();
    box.innerHTML = '';
    list.forEach((pr) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'mini-chip' + (state.pro.activeProfileId === pr.id ? ' active' : '');
      b.textContent = pr.name;
      b.addEventListener('click', () => {
        state.pro.activeProfileId = pr.id;
        renderProfiles();
        showToast(`Active profile: ${pr.name}`);
      });
      box.appendChild(b);
    });
    const all = await idbGetAllLooks();
    if ($('idbCountLbl')) $('idbCountLbl').textContent = String(all.length);
  };

  const applyRegionalPack = (code) => {
    const pack = REGIONAL_PACKS[code] || REGIONAL_PACKS.en;
    state.pro.regLang = code;
    document.querySelectorAll('.bnav-btn').forEach((btn) => {
      const k = btn.dataset.nav;
      const sp = btn.querySelector('span');
      if (!sp) return;
      if (k === 'styles') sp.textContent = pack.navStyles;
      else if (k === 'studio') sp.textContent = pack.navStudio;
      else if (k === 'color') sp.textContent = pack.navColor;
      else if (k === 'scan') sp.textContent = pack.navScan;
      else if (k === 'saved') sp.textContent = pack.navSaved;
    });
    if ($('btnOpenPro')) $('btnOpenPro').textContent = pack.proTitle;
    document.querySelectorAll('#proLangRow .mini-chip').forEach((b) => b.classList.toggle('active', b.dataset.reglang === code));
    showToast(`Language: ${code.toUpperCase()}`);
  };

  const switchProTab = (tab) => {
    document.querySelectorAll('.pro-tab').forEach((b) => b.classList.toggle('active', b.dataset.protab === tab));
    $('proPaneFx').hidden = tab !== 'fx';
    $('proPane3d').hidden = tab !== '3d';
    $('proPanePlan').hidden = tab !== 'plan';
    $('proPaneExport').hidden = tab !== 'export';
    $('proPaneCfg').hidden = tab !== 'cfg';
    if (tab === 'fx') syncFxUI();
    if (tab === '3d') renderLightRigs();
    if (tab === 'plan') renderPlanTab();
    if (tab === 'cfg') renderProfiles();
  };

  // Bind Open / Mode / Tabs
  $('btnOpenPro')?.addEventListener('click', () => {
    switchProTab('fx');
    $('proModal').hidden = false;
  });
  $('proModeAuto')?.addEventListener('click', () => setProMode('auto'));
  $('proModeManual')?.addEventListener('click', () => setProMode('manual'));
  document.querySelectorAll('.pro-tab').forEach((b) => b.addEventListener('click', () => switchProTab(b.dataset.protab)));

  // FX sliders (Manual mode updates immediately)
  const bindRange = (id, key, fmt) => {
    $(id)?.addEventListener('input', (e) => {
      state.pro[key] = Number(e.target.value);
      const lbl = $(id.replace('pro', 'lblPro'));
      if (lbl) lbl.textContent = fmt(state.pro[key]);
      renderCanvas();
    });
  };
  bindRange('proVol', 'volume', (v) => `${v}%`);
  bindRange('proLen', 'length', (v) => `${v}%`);
  bindRange('proGrey', 'greyPct', (v) => `${v}%`);
  bindRange('proFadeWk', 'fadeWeek', (v) => `Week ${v}`);
  bindRange('proBrow', 'browTint', (v) => `${v}%`);
  bindRange('proLip', 'lipTint', (v) => `${v}%`);

  document.querySelectorAll('#proFadeRow .mini-chip').forEach((b) => b.addEventListener('click', () => {
    state.pro.fadeHeight = b.dataset.fade;
    syncFxUI();
    renderCanvas();
  }));
  document.querySelectorAll('#proBlendRow .mini-chip').forEach((b) => b.addEventListener('click', () => {
    state.pro.blendMode = b.dataset.blend;
    syncFxUI();
    renderCanvas();
  }));

  $('btnProAutoFx')?.addEventListener('click', () => { applyAutoProFx(); showToast('Auto-optimized Pro FX!'); });
  $('btnProResetFx')?.addEventListener('click', () => {
    Object.assign(state.pro, { bgId: 'original', fadeHeight: 'mid', volume: 100, length: 100, greyPct: 0, fadeWeek: 1, browTint: 0, lipTint: 0, blendMode: 'source-over' });
    syncFxUI();
    renderCanvas();
    showToast('Pro FX reset');
  });

  // Custom transparent Hair PNG importer
  $('btnImportHairPng')?.addEventListener('click', () => $('customHairInput')?.click());
  $('customHairInput')?.addEventListener('change', async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const dataUrl = await new Promise((res, rej) => {
        const r = new FileReader(); r.onload = (ev) => res(ev.target.result); r.onerror = rej; r.readAsDataURL(f);
      });
      const im = await loadImage(dataUrl);
      const id = 'custom-' + Date.now().toString(36);
      HAIRSTYLE_CATALOG.unshift({
        id, nameEn: f.name.replace(/\.(png|webp)$/i, '').slice(0, 18), nameHi: 'कस्टम स्टाइल',
        gender: state.preferredGender, length: 'medium', scaleBoost: 1.0, offsetYRatio: 0,
        faceShapes: ['oval', 'round', 'square', 'heart', 'diamond', 'oblong'],
      });
      state.hairImages.set(id, im);
      state.overlayMeta[id] = { hairlineY: 0.40, innerWidth: 0.65, innerCenterX: 0.50 };
      selectStyle(id);
      showToast('Custom Hair PNG imported offline!');
    } catch {
      showToast('Could not import image.');
    } finally {
      e.target.value = '';
    }
  });

  // 3D Tools: Export .OBJ + Record 3s Turntable / Wipe WebM
  $('btnExportObj')?.addEventListener('click', () => {
    if (!head3d.atlasCanvas && state.baseImage && state.analysis) {
      head3d.buildAtlas([{ image: state.baseImage, analysis: state.analysis }], state.analysis);
    }
    const obj = head3d.exportOBJ();
    if (!obj) { showToast('Open 3D Model first to export .OBJ.'); return; }
    const blob = new Blob([obj], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    downloadDataUrl(url, `dressing-sense-head-${state.analysis?.shape || 'model'}.obj`);
    setTimeout(() => URL.revokeObjectURL(url), 2500);
    showToast('Exported 3D Head (.OBJ)!');
  });

  $('btnRecord3dWebm')?.addEventListener('click', async () => {
    if (!state.mode3d) { showToast('Open 3D Model first to record turntable.'); return; }
    $('proModal').hidden = true;
    showToast('Recording 3s 360° turntable WebM…');
    try {
      const startYaw = head3d.rotY;
      const blob = await recordCanvasWebM(canvas, 3000, (p) => {
        head3d.rotY = startYaw + p * Math.PI * 2;
        renderCanvas();
      });
      head3d.rotY = startYaw; renderCanvas();
      const url = URL.createObjectURL(blob);
      downloadDataUrl(url, 'dressing-sense-3d-turntable.webm');
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      showToast('3D turntable WebM saved!');
    } catch (err) {
      showToast(err.message || 'Video export unsupported.');
    }
  });

  $('btnRecordRevealWebm')?.addEventListener('click', async () => {
    $('proModal').hidden = true;
    const prevMode = state.compareMode;
    state.compareMode = 'split-h';
    showToast('Recording 3s Before/After reveal…');
    try {
      const blob = await recordCanvasWebM(canvas, 3000, (p) => {
        state.splitRatio = p;
        renderCanvas();
      });
      state.compareMode = prevMode; renderCanvas();
      const url = URL.createObjectURL(blob);
      downloadDataUrl(url, 'dressing-sense-reveal.webm');
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      showToast('Reveal video WebM saved!');
    } catch (err) {
      state.compareMode = prevMode; renderCanvas();
      showToast(err.message || 'Video export unsupported.');
    }
  });

  // Plan Tab controls
  $('proGrowthMo')?.addEventListener('input', renderPlanTab);
  $('qMaintLow')?.addEventListener('click', () => { state.pro.quiz.maintenance = 'low'; $('qMaintLow').classList.add('active'); $('qMaintHigh').classList.remove('active'); renderPlanTab(); });
  $('qMaintHigh')?.addEventListener('click', () => { state.pro.quiz.maintenance = 'high'; $('qMaintHigh').classList.add('active'); $('qMaintLow').classList.remove('active'); renderPlanTab(); });
  $('qHelmet')?.addEventListener('click', (e) => { state.pro.quiz.helmet = !state.pro.quiz.helmet; e.currentTarget.classList.toggle('active', state.pro.quiz.helmet); renderPlanTab(); });
  $('qDressSmart')?.addEventListener('click', () => { state.pro.quiz.dressCode = 'smart'; $('qDressSmart').classList.add('active'); $('qDressBold').classList.remove('active'); renderPlanTab(); });
  $('qDressBold')?.addEventListener('click', () => { state.pro.quiz.dressCode = 'bold'; $('qDressBold').classList.add('active'); $('qDressSmart').classList.remove('active'); renderPlanTab(); });

  $('btnExportBlueprint')?.addEventListener('click', () => {
    const st = HAIRSTYLE_CATALOG.find((s) => s.id === state.selectedStyleId) || HAIRSTYLE_CATALOG[0];
    const gc = computeGrowthAndCost({ months: state.pro.growthMonths, fadeHeight: state.pro.fadeHeight, hasColor: state.adjust.shadeId !== 'natural', hairType: state.pro.hairType });
    const dataUrl = exportBarberBlueprintPNG({
      styledCanvas: canvas,
      styleName: st.nameEn,
      shape: state.analysis?.shape || 'oval',
      fadeHeight: state.pro.fadeHeight,
      crownLen: state.pro.volume >= 110 ? 'Long / Layered' : 'Medium Textured',
      neckline: state.pro.fadeHeight === 'zero' || state.pro.fadeHeight === 'high' ? 'Skin Tapered' : 'Rounded Natural',
      routine: gc.routine,
      checklist: state.pro.checklist.filter((x) => x.checked).map((x) => x.text),
    });
    downloadDataUrl(dataUrl, `dressing-sense-blueprint-${st.id}.png`);
    showToast('Barber Blueprint PNG downloaded!');
  });

  // Export Tab: 9:16 Story Card, .dsbundle, Auto-Bounce, Voice Commands
  $('btnExportStory')?.addEventListener('click', () => {
    const st = HAIRSTYLE_CATALOG.find((s) => s.id === state.selectedStyleId) || HAIRSTYLE_CATALOG[0];
    const sh = COLOR_SHADES.find((c) => c.id === state.adjust.shadeId)?.labelEn || 'Natural';
    const dataUrl = exportStoryCard9x16({
      baseImage: state.baseImage,
      styledCanvas: canvas,
      styleName: st.nameEn,
      shapeLabel: (state.analysis?.shape || 'Oval').replace(/^./, (m) => m.toUpperCase()),
      shadeLabel: sh,
    });
    downloadDataUrl(dataUrl, `dressing-sense-story-9x16-${st.id}.png`);
    showToast('9:16 Story Card saved!');
  });

  $('btnExportBundle')?.addEventListener('click', async () => {
    const st = HAIRSTYLE_CATALOG.find((s) => s.id === state.selectedStyleId) || HAIRSTYLE_CATALOG[0];
    const thumb = canvas.toDataURL('image/jpeg', 0.6);
    const json = createDsBundle({
      styleName: st.nameEn,
      snapshot: getSnapshot(),
      briefText: $('barberBriefText')?.textContent || '',
      thumb,
    });
    await idbSaveLook({ id: 'bnd-' + Date.now(), styleName: st.nameEn, thumb, snapshot: getSnapshot(), profileId: state.pro.activeProfileId });
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    downloadDataUrl(url, `look-${st.id}.dsbundle`);
    setTimeout(() => URL.revokeObjectURL(url), 2500);
    showToast('Portable .dsbundle exported & saved to IndexedDB!');
  });

  $('btnImportBundle')?.addEventListener('click', () => $('dsBundleInput')?.click());
  $('dsBundleInput')?.addEventListener('change', async (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    try {
      const obj = JSON.parse(await f.text());
      if (obj?.snapshot) {
        pushHistory();
        applySnapshot(obj.snapshot);
        showToast(`Loaded bundle: ${obj.styleName || 'Look'}`);
      } else {
        showToast('Invalid .dsbundle file.');
      }
    } catch {
      showToast('Could not parse .dsbundle.');
    } finally {
      e.target.value = '';
    }
  });

  $('btnAutoBounce')?.addEventListener('click', () => {
    if (state.pro.bounceTimer) {
      clearInterval(state.pro.bounceTimer);
      state.pro.bounceTimer = null;
      $('btnAutoBounce').classList.remove('active');
      showToast('Auto-Bounce stopped');
      return;
    }
    state.compareMode = 'split-h';
    $('proModal').hidden = true;
    $('btnAutoBounce').classList.add('active');
    let t = 0;
    state.pro.bounceTimer = setInterval(() => {
      t += 0.06;
      state.splitRatio = 0.5 + Math.sin(t) * 0.42;
      renderCanvas();
    }, 32);
    showToast('Before/After Auto-Bounce active!');
  });

  $('btnVoiceCmd')?.addEventListener('click', () => {
    if (!voiceRec) {
      voiceRec = createVoiceCommandListener(
        (cmd) => {
          $('proVoiceStatus').textContent = `Heard: "${cmd}"`;
          if (cmd.includes('next')) {
            const idx = HAIRSTYLE_CATALOG.findIndex((s) => s.id === state.selectedStyleId);
            selectStyle(HAIRSTYLE_CATALOG[(idx + 1) % HAIRSTYLE_CATALOG.length].id);
          } else if (cmd.includes('prev')) {
            const idx = HAIRSTYLE_CATALOG.findIndex((s) => s.id === state.selectedStyleId);
            selectStyle(HAIRSTYLE_CATALOG[(idx - 1 + HAIRSTYLE_CATALOG.length) % HAIRSTYLE_CATALOG.length].id);
          } else if (cmd.includes('auto') || cmd.includes('magic')) {
            runAutoMagic();
          } else if (cmd.includes('3d')) {
            $('btn3dModel')?.click();
          } else if (cmd.includes('reset')) {
            $('btnProResetFx')?.click();
          }
        },
        (err) => { $('proVoiceStatus').textContent = err; }
      );
    }
    try { voiceRec?.start(); $('proVoiceStatus').textContent = 'Listening offline command…'; } catch {}
  });

  // Config Tab: Profiles, PIN, Regional Languages, A11y
  $('btnAddProfile')?.addEventListener('click', () => {
    const inp = $('newProfileName');
    if (!inp?.value.trim()) return;
    addProfile(inp.value.trim());
    inp.value = '';
    renderProfiles();
  });

  $('btnSetPin')?.addEventListener('click', async () => {
    const v = ($('pinInput')?.value || '').trim();
    if (!v) {
      localStorage.removeItem('ds_pin_hash');
      showToast('Local PIN lock cleared.');
      return;
    }
    const h = await hashPin(v);
    localStorage.setItem('ds_pin_hash', h);
    $('pinInput').value = '';
    showToast('Local SHA-256 PIN lock enabled!');
  });

  document.querySelectorAll('#proLangRow .mini-chip').forEach((b) => b.addEventListener('click', () => applyRegionalPack(b.dataset.reglang)));
  $('btnA11yLarge')?.addEventListener('click', (e) => {
    document.body.classList.toggle('a11y-large');
    e.currentTarget.classList.toggle('active');
  });
  $('btnA11yContrast')?.addEventListener('click', (e) => {
    document.body.classList.toggle('a11y-contrast');
    e.currentTarget.classList.toggle('active');
  });
}
