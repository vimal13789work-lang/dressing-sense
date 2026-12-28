import { HAIRSTYLE_CATALOG, COLOR_SHADES, FACE_SHAPES, scoreStylesForShape } from './hairstyles.js';
import { analyzeFaceImage, MESH_CONTOURS } from './face-analyzer.js';

const I18N = {
  en: {
    tagline: 'Hair Studio & 3D Face Fit',
    uploadPhoto: 'Upload Photo',
    liveCamera: 'Live Camera',
    videoScan: '3D Video Scan',
    tryDemo: 'Try sample:',
    men: 'Men',
    women: 'Women',
    compare: 'Before / After',
    faceMesh: '3D Mesh',
    dropHere: 'Drop your photo here to analyze & auto-style',
    before: 'Before',
    after: 'After',
    dragHint: 'Drag hair to reposition · Scroll to resize',
    scanReady: '3D Head-Turn Preview',
    clearScan: 'Exit 3D View',
    leftAngle: 'Left',
    rightAngle: 'Right',
    faceReport: 'Face Analysis',
    ratioLabel: 'Length / Width',
    jawLabel: 'Jaw Balance',
    poseLabel: 'Head Pose',
    autoBest: 'Auto Best Fit',
    tabFit: 'Fit & 3D Pose',
    tabColor: 'Hair Shade',
    tabBlend: 'Blend & Finish',
    reset: 'Reset',
    size: 'Size',
    vertical: 'Height (Y)',
    horizontal: 'Left / Right (X)',
    tilt: 'Tilt',
    yaw: '3D Turn (Yaw)',
    orientation: 'Direction',
    flipH: 'Flip Horizontal',
    shadeIntensity: 'Shade Intensity',
    opacity: 'Opacity',
    brightness: 'Brightness',
    contrast: 'Contrast',
    hairlineSoft: 'Hairline Feather',
    galleryTitle: 'Choose a Hairstyle',
    gallerySub: 'Click any photo to apply it directly to your face',
    filterBest: 'Best Match',
    filterAll: 'All',
    privacyNote: 'Your photos and video scans stay private on your device. Nothing is uploaded to any server.',
    cameraTitle: 'Live Camera Photo',
    cameraSub: 'Align your face inside the oval guide and look straight ahead',
    timerSnap: '3s Timer',
    captureNow: 'Capture Photo',
    scanTitle: '3D Short Video Scan',
    scanSub: 'Record a 4-second head turn or upload a short clip so styles track your face angles',
    scanReadyCue: 'Ready: Look Center → Left → Right',
    uploadClip: 'Upload Short Video',
    startScan: 'Start 4s Scan',
    topPick: 'Top Pick',
    langSwitch: 'हिंग्लिश',
    analyzing: 'Analyzing face...',
    readyPrefix: 'Applied:',
  },
  hi: {
    tagline: 'हेयर स्टूडियो और 3D फेस फिट',
    uploadPhoto: 'फोटो अपलोड करें',
    liveCamera: 'लाइव कैमरा',
    videoScan: '3D वीडियो स्कैन',
    tryDemo: 'सैंपल देखें:',
    men: 'मेन',
    women: 'वुमन',
    compare: 'पहले / बाद में',
    faceMesh: '3D मेश',
    dropHere: 'अपनी फोटो यहाँ छोड़ें — ऑटो एनालाइज़ और स्टाइल के लिए',
    before: 'पहले',
    after: 'बाद में',
    dragHint: 'हेयर ड्रैग करके सेट करें · स्क्रॉल से साइज़ बदलें',
    scanReady: '3D हेड-टर्न प्रीव्यू',
    clearScan: '3D व्यू बंद करें',
    leftAngle: 'बाएँ',
    rightAngle: 'दाएँ',
    faceReport: 'फेस एनालिसिस',
    ratioLabel: 'लंबाई / चौड़ाई',
    jawLabel: 'जॉलाइन बैलेंस',
    poseLabel: 'हेड पोज़',
    autoBest: 'ऑटो बेस्ट फिट',
    tabFit: 'फिट और 3D पोज़',
    tabColor: 'हेयर शेड',
    tabBlend: 'ब्लेंड और फिनिश',
    reset: 'रीसेट',
    size: 'साइज़',
    vertical: 'ऊपर / नीचे (Y)',
    horizontal: 'बाएँ / दाएँ (X)',
    tilt: 'झुकाव (Tilt)',
    yaw: '3D घुमाव (Yaw)',
    orientation: 'दिशा',
    flipH: 'हॉरिज़ॉन्टल फ्लिप',
    shadeIntensity: 'शेड गहराई',
    opacity: 'ओपेसिटी',
    brightness: 'ब्राइटनेस',
    contrast: 'कंट्रास्ट',
    hairlineSoft: 'हेयरलाइन सॉफ्टनेस',
    galleryTitle: 'हेयरस्टाइल चुनें',
    gallerySub: 'किसी भी फोटो पर क्लिक करें — तुरंत आपके चेहरे पर लग जाएगी',
    filterBest: 'बेस्ट मैच',
    filterAll: 'सभी',
    privacyNote: 'आपकी फोटो और वीडियो आपके ही डिवाइस पर सेफ रहते हैं। कहीं अपलोड नहीं होते।',
    cameraTitle: 'लाइव कैमरे से फोटो लें',
    cameraSub: 'चेहरा ओवल गाइड के अंदर रखें और सीधे देखें',
    timerSnap: '3s टाइमर',
    captureNow: 'फोटो खींचें',
    scanTitle: '3D छोटा वीडियो स्कैन',
    scanSub: '4 सेकंड सिर घुमाकर स्कैन करें या छोटा वीडियो अपलोड करें',
    scanReadyCue: 'तैयार: सामने → बाएँ → दाएँ देखें',
    uploadClip: 'वीडियो अपलोड करें',
    startScan: '4s स्कैन शुरू करें',
    topPick: 'बेस्ट पिक',
    langSwitch: 'EN',
    analyzing: 'चेहरा स्कैन हो रहा है...',
    readyPrefix: 'अप्लाइड:',
  },
};

const state = {
  lang: 'en',
  filter: 'best',
  demoKey: 'man',
  preferredGender: 'men',
  overlayMeta: {},
  hairImages: new Map(),
  tintedCache: new Map(),
  baseImage: null,
  analysis: null,
  selectedStyleId: 'textured-quiff',
  compareMode: false,
  splitRatio: 0.5,
  showMesh: false,
  adjust: {
    scale: 100,
    offsetX: 0,
    offsetY: 0,
    tilt: 0,
    yaw: 0,
    flipH: false,
    shadeId: 'natural',
    tintStrength: 0,
    opacity: 97,
    brightness: 100,
    contrast: 100,
    feather: 28,
  },
  // 3D scan state
  scanFrames: [],
  scanIndex: 0,
  // Camera streams
  cameraStream: null,
  scanStream: null,
  isDraggingHair: false,
  isDraggingSplit: false,
  dragStart: { x: 0, y: 0, offsetX: 0, offsetY: 0 },
};

// DOM references
const el = {
  canvas: document.getElementById('studioCanvas'),
  canvasShell: document.getElementById('canvasShell'),
  dropOverlay: document.getElementById('dropOverlay'),
  splitDivider: document.getElementById('splitDivider'),
  statusBadge: document.getElementById('statusBadge'),
  statusText: document.getElementById('statusText'),
  photoInput: document.getElementById('photoInput'),
  videoUploadInput: document.getElementById('videoUploadInput'),
  demoManBtn: document.getElementById('demoManBtn'),
  demoWomanBtn: document.getElementById('demoWomanBtn'),
  btnUpload: document.getElementById('btnUpload'),
  btnCamera: document.getElementById('btnCamera'),
  btnVideoScan: document.getElementById('btnVideoScan'),
  btnLang: document.getElementById('btnLang'),
  langLabel: document.getElementById('langLabel'),
  btnDownload: document.getElementById('btnDownload'),
  btnCompare: document.getElementById('btnCompare'),
  btnMesh: document.getElementById('btnMesh'),
  btnAutoFit: document.getElementById('btnAutoFit'),
  btnResetFit: document.getElementById('btnResetFit'),
  btnFlip: document.getElementById('btnFlip'),
  faceShapeTitle: document.getElementById('faceShapeTitle'),
  engineLabel: document.getElementById('engineLabel'),
  bestPickBadge: document.getElementById('bestPickBadge'),
  analysisReason: document.getElementById('analysisReason'),
  metricRatio: document.getElementById('metricRatio'),
  metricJaw: document.getElementById('metricJaw'),
  metricPose: document.getElementById('metricPose'),
  galleryGrid: document.getElementById('galleryGrid'),
  galleryCount: document.getElementById('galleryCount'),
  swatchRow: document.getElementById('swatchRow'),
  scanScrubber: document.getElementById('scanScrubber'),
  scanFrameSlider: document.getElementById('scanFrameSlider'),
  scanAngleReadout: document.getElementById('scanAngleReadout'),
  scanThumbs: document.getElementById('scanThumbs'),
  btnClearScan: document.getElementById('btnClearScan'),
  cameraModal: document.getElementById('cameraModal'),
  cameraVideo: document.getElementById('cameraVideo'),
  cameraCountdown: document.getElementById('cameraCountdown'),
  cameraError: document.getElementById('cameraError'),
  btnCameraTimer: document.getElementById('btnCameraTimer'),
  btnCameraCapture: document.getElementById('btnCameraCapture'),
  scanModal: document.getElementById('scanModal'),
  scanVideo: document.getElementById('scanVideo'),
  scanGuide: document.getElementById('scanGuide'),
  scanPromptPill: document.getElementById('scanPromptPill'),
  scanProgress: document.getElementById('scanProgress'),
  scanProgressBar: document.getElementById('scanProgressBar'),
  scanError: document.getElementById('scanError'),
  btnStartScan: document.getElementById('btnStartScan'),
  btnUploadVideo: document.getElementById('btnUploadVideo'),
  toast: document.getElementById('toast'),
};

const ctx = el.canvas.getContext('2d');
let toastTimer = null;

function t(key) {
  return I18N[state.lang]?.[key] || I18N.en[key] || key;
}

function showToast(msg) {
  el.toast.textContent = msg;
  el.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    el.toast.hidden = true;
  }, 2600);
}

function setStatus(text, ready = false) {
  el.statusText.textContent = text;
  el.statusBadge.classList.toggle('ready', ready);
}

function applyLanguage() {
  document.querySelectorAll('[data-i18n]').forEach((node) => {
    const k = node.getAttribute('data-i18n');
    if (I18N[state.lang][k]) {
      node.textContent = I18N[state.lang][k];
    }
  });
  el.langLabel.textContent = t('langSwitch');
  el.btnDownload.setAttribute('aria-label', state.lang === 'hi' ? 'लुक डाउनलोड करें' : 'Download look');
  el.btnDownload.setAttribute('title', state.lang === 'hi' ? 'लुक डाउनलोड करें' : 'Download look');
  renderSwatches();
  renderAnalysis();
  renderGallery();
  const activeStyle = getSelectedStyle();
  if (activeStyle && state.analysis) {
    const sName = state.lang === 'hi' ? activeStyle.nameHi : activeStyle.nameEn;
    setStatus(`${t('readyPrefix')} ${sName}`, true);
  }
}

function getSelectedStyle() {
  return HAIRSTYLE_CATALOG.find((s) => s.id === state.selectedStyleId) || HAIRSTYLE_CATALOG[0];
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = (err) => reject(err);
    img.src = src;
  });
}

async function preloadAssets() {
  try {
    const res = await fetch('assets/overlay-meta.json?v=2');
    state.overlayMeta = await res.json();
  } catch (err) {
    console.error('Could not load overlay-meta.json', err);
  }

  await Promise.all(
    HAIRSTYLE_CATALOG.map(async (style) => {
      const meta = state.overlayMeta[style.id];
      const src = `${meta?.file || `assets/hair-${style.id}.png`}?v=2`;
      try {
        const img = await loadImage(src);
        state.hairImages.set(style.id, img);
      } catch (err) {
        console.warn('Hair image load failed:', style.id, err);
      }
    })
  );
}

function resetAdjustments(keepColor = false) {
  state.adjust.scale = 100;
  state.adjust.offsetX = 0;
  state.adjust.offsetY = 0;
  state.adjust.tilt = 0;
  state.adjust.yaw = state.analysis?.yaw || 0;
  state.adjust.flipH = false;
  if (!keepColor) {
    state.adjust.shadeId = 'natural';
    state.adjust.tintStrength = 0;
  }
  state.adjust.opacity = 97;
  state.adjust.brightness = 100;
  state.adjust.contrast = 100;
  state.adjust.feather = 28;
  syncSlidersFromState();
}

function syncSlidersFromState() {
  const a = state.adjust;
  document.getElementById('ctrlScale').value = a.scale;
  document.getElementById('valScale').textContent = `${a.scale}%`;
  document.getElementById('ctrlY').value = a.offsetY;
  document.getElementById('valY').textContent = `${a.offsetY} px`;
  document.getElementById('ctrlX').value = a.offsetX;
  document.getElementById('valX').textContent = `${a.offsetX} px`;
  document.getElementById('ctrlTilt').value = a.tilt;
  document.getElementById('valTilt').textContent = `${a.tilt}°`;
  document.getElementById('ctrlYaw').value = a.yaw;
  document.getElementById('valYaw').textContent = `${a.yaw}°`;
  el.btnFlip.setAttribute('aria-pressed', String(a.flipH));
  document.getElementById('ctrlTint').value = a.tintStrength;
  document.getElementById('valTint').textContent = `${a.tintStrength}%`;
  document.getElementById('ctrlOpacity').value = a.opacity;
  document.getElementById('valOpacity').textContent = `${a.opacity}%`;
  document.getElementById('ctrlBrightness').value = a.brightness;
  document.getElementById('valBrightness').textContent = `${a.brightness}%`;
  document.getElementById('ctrlContrast').value = a.contrast;
  document.getElementById('valContrast').textContent = `${a.contrast}%`;
  document.getElementById('ctrlFeather').value = a.feather;
  document.getElementById('valFeather').textContent = `${a.feather}%`;
}

// Luminance-preserving tinted hair cache for fast smooth rendering
function getProcessedHairCanvas(styleId) {
  const img = state.hairImages.get(styleId);
  if (!img) return null;

  const { shadeId, tintStrength, brightness, contrast, feather } = state.adjust;
  const cacheKey = `${styleId}|${shadeId}|${tintStrength}|${brightness}|${contrast}|${feather}`;
  if (state.tintedCache.has(cacheKey)) {
    return state.tintedCache.get(cacheKey);
  }

  const off = document.createElement('canvas');
  off.width = img.naturalWidth || img.width;
  off.height = img.naturalHeight || img.height;
  const octx = off.getContext('2d');

  octx.filter = `brightness(${brightness}%) contrast(${contrast}%)`;
  octx.drawImage(img, 0, 0, off.width, off.height);
  octx.filter = 'none';

  // Apply natural hair color tint preserving strand highlights & dark shadows
  if (shadeId !== 'natural' && tintStrength > 0) {
    const shade = COLOR_SHADES.find((s) => s.id === shadeId);
    if (shade) {
      const alpha = tintStrength / 100;
      const tintLayer = document.createElement('canvas');
      tintLayer.width = off.width;
      tintLayer.height = off.height;
      const tctx = tintLayer.getContext('2d');
      tctx.drawImage(off, 0, 0);
      tctx.globalCompositeOperation = 'source-atop';
      tctx.fillStyle = shade.hex;
      tctx.fillRect(0, 0, tintLayer.width, tintLayer.height);

      octx.save();
      octx.globalCompositeOperation = 'color';
      octx.globalAlpha = alpha * 0.92;
      octx.drawImage(tintLayer, 0, 0);

      // Subtle lightness lift for brighter shades (caramel, silver)
      if (shade.id === 'caramel' || shade.id === 'ash-silver' || shade.id === 'chestnut' || shade.id === 'auburn') {
        octx.globalCompositeOperation = 'soft-light';
        octx.globalAlpha = alpha * 0.45;
        octx.drawImage(tintLayer, 0, 0);
      } else if (shade.id === 'jet-black') {
        octx.globalCompositeOperation = 'multiply';
        octx.globalAlpha = alpha * 0.52;
        octx.drawImage(tintLayer, 0, 0);
      }
      octx.restore();
    }
  }

  // Subtle overall softness when feather slider > 0 (avoids cutting a pale notch across the hairline)
  if (feather > 40) {
    const blurPx = ((feather - 40) / 60) * 0.9;
    const temp = document.createElement('canvas');
    temp.width = off.width;
    temp.height = off.height;
    const tx = temp.getContext('2d');
    tx.filter = `blur(${blurPx.toFixed(2)}px)`;
    tx.drawImage(off, 0, 0);
    octx.clearRect(0, 0, off.width, off.height);
    octx.drawImage(temp, 0, 0);
  }

  // Keep cache small
  if (state.tintedCache.size > 18) {
    const firstKey = state.tintedCache.keys().next().value;
    state.tintedCache.delete(firstKey);
  }
  state.tintedCache.set(cacheKey, off);
  return off;
}

function drawMeshOverlay(targetCtx, cw, ch, landmarks) {
  if (!landmarks) return;
  targetCtx.save();
  targetCtx.strokeStyle = 'rgba(227, 178, 109, 0.78)';
  targetCtx.lineWidth = Math.max(1.2, cw / 520);
  targetCtx.lineCap = 'round';
  targetCtx.lineJoin = 'round';

  for (const path of MESH_CONTOURS) {
    targetCtx.beginPath();
    path.forEach((idx, i) => {
      const p = landmarks[idx];
      if (!p) return;
      if (i === 0) targetCtx.moveTo(p.x * cw, p.y * ch);
      else targetCtx.lineTo(p.x * cw, p.y * ch);
    });
    targetCtx.stroke();
  }

  // Highlight hairline anchor dot
  const top = landmarks[10];
  if (top) {
    targetCtx.fillStyle = '#6ad39a';
    targetCtx.beginPath();
    targetCtx.arc(top.x * cw, top.y * ch, Math.max(4, cw / 150), 0, Math.PI * 2);
    targetCtx.fill();
  }
  targetCtx.restore();
}

function drawHairOnContext(targetCtx, cw, ch) {
  const style = getSelectedStyle();
  const analysis = state.analysis;
  if (!style || !analysis) return;

  const hairCanvas = getProcessedHairCanvas(style.id);
  if (!hairCanvas) return;

  const meta = state.overlayMeta[style.id] || {
    hairlineY: 0.4,
    innerWidth: 0.62,
    innerCenterX: 0.5,
  };

  // Compute natural dimensions anchored to face cheekbone width & forehead hairline
  const faceW = analysis.faceWidth * cw;
  const userScale = state.adjust.scale / 100;
  const baseWidth = (faceW / Math.max(meta.innerWidth, 0.30)) * (style.scaleBoost || 1.0) * userScale;
  const aspect = hairCanvas.height / hairCanvas.width;
  const drawW = baseWidth;
  const drawH = drawW * aspect;

  // Compute 3D head-turn warp using yaw / pitch / roll
  const yawDeg = state.adjust.yaw;
  const yawRad = (yawDeg * Math.PI) / 180;
  const pitchRad = ((analysis.pitch || 0) * Math.PI) / 180;
  const totalRollRad = (((analysis.roll || 0) + state.adjust.tilt) * Math.PI) / 180;

  // Subtle horizontal compression & perspective shear simulates head rotation in 3D
  const yawCompressX = Math.max(0.76, Math.cos(yawRad * 0.85));
  const yawShiftX = Math.sin(yawRad) * faceW * 0.085;
  const yawSkewY = Math.sin(yawRad) * -0.055;
  const pitchShiftY = Math.sin(pitchRad) * faceW * 0.06;

  // Anchor coordinates inside portrait canvas
  const anchorX = analysis.hairlineX * cw + state.adjust.offsetX * (cw / 864) + yawShiftX;
  const anchorY =
    analysis.hairlineY * ch +
    (style.offsetYRatio || 0) * analysis.faceHeight * ch +
    state.adjust.offsetY * (ch / 1152) +
    pitchShiftY;

  const pivotLocalX = (meta.innerCenterX - 0.5) * drawW;
  const pivotLocalY = (meta.hairlineY - 0.5) * drawH;

  targetCtx.save();
  targetCtx.globalAlpha = state.adjust.opacity / 100;
  targetCtx.translate(anchorX, anchorY);
  targetCtx.rotate(totalRollRad);
  // 3D yaw perspective skew + flip
  const flipSign = state.adjust.flipH ? -1 : 1;
  targetCtx.transform(yawCompressX * flipSign, yawSkewY, 0, 1, 0, 0);

  // Subtle soft contact shadow right underneath the hairline for grounded realism
  targetCtx.shadowColor = 'rgba(20, 16, 12, 0.22)';
  targetCtx.shadowBlur = Math.max(6, faceW * 0.035);
  targetCtx.shadowOffsetY = Math.max(2, faceW * 0.012);

  targetCtx.drawImage(
    hairCanvas,
    -drawW * 0.5 - pivotLocalX * (state.adjust.flipH ? -1 : 1),
    -drawH * 0.5 - pivotLocalY,
    drawW,
    drawH
  );
  targetCtx.restore();
}

function renderCanvas() {
  if (!state.baseImage) return;

  const iw = state.baseImage.naturalWidth || state.baseImage.width || 864;
  const ih = state.baseImage.naturalHeight || state.baseImage.height || 1152;

  // Keep canvas matching portrait aspect ratio cleanly
  const targetW = 864;
  const targetH = Math.round((ih / iw) * targetW);
  if (el.canvas.width !== targetW || el.canvas.height !== targetH) {
    el.canvas.width = targetW;
    el.canvas.height = targetH;
  }
  const cw = el.canvas.width;
  const ch = el.canvas.height;

  ctx.clearRect(0, 0, cw, ch);

  if (state.compareMode) {
    const splitX = cw * state.splitRatio;
    // Draw full "Before" original portrait
    ctx.drawImage(state.baseImage, 0, 0, cw, ch);
    // Clip right side for "After" styled portrait
    ctx.save();
    ctx.beginPath();
    ctx.rect(splitX, 0, cw - splitX, ch);
    ctx.clip();
    ctx.drawImage(state.baseImage, 0, 0, cw, ch);
    drawHairOnContext(ctx, cw, ch);
    if (state.showMesh && state.analysis?.landmarks) {
      drawMeshOverlay(ctx, cw, ch, state.analysis.landmarks);
    }
    ctx.restore();
  } else {
    ctx.drawImage(state.baseImage, 0, 0, cw, ch);
    drawHairOnContext(ctx, cw, ch);
    if (state.showMesh && state.analysis?.landmarks) {
      drawMeshOverlay(ctx, cw, ch, state.analysis.landmarks);
    }
  }
}

function renderAnalysis() {
  const a = state.analysis;
  if (!a) return;

  const shapeInfo = FACE_SHAPES[a.shape] || FACE_SHAPES.oval;
  el.faceShapeTitle.textContent = state.lang === 'hi' ? shapeInfo.hi : shapeInfo.en;
  const engineMapHi = {
    Calibrated: 'कैलिब्रेटेड',
    'Smart Center Fit': 'स्मार्ट सेंटर फिट',
    '3D Landmarks (478 pts)': '3D लैंडमार्क्स (478 pts)',
  };
  el.engineLabel.textContent = state.lang === 'hi' ? (engineMapHi[a.source] || a.source) : a.source;
  el.metricRatio.textContent = String(a.ratio);
  el.metricJaw.textContent = String(a.jawRatio);
  el.metricPose.textContent = `${a.yaw}° / ${a.pitch}°`;

  const ranked = scoreStylesForShape(a.shape, state.preferredGender);
  const top = ranked[0];
  const activeStyle = getSelectedStyle();
  const topName = state.lang === 'hi' ? top.nameHi : top.nameEn;
  el.bestPickBadge.textContent = state.lang === 'hi' ? `बेस्ट: ${topName}` : `Best: ${topName}`;

  const reasonText =
    state.lang === 'hi'
      ? activeStyle?.reasonHi || shapeInfo.adviceHi
      : activeStyle?.reasonEn || shapeInfo.adviceEn;
  el.analysisReason.textContent = reasonText;
}

function renderGallery() {
  const shapeKey = state.analysis?.shape || 'oval';
  let list = scoreStylesForShape(shapeKey, state.filter === 'best' ? state.preferredGender : null);
  const overallTopId = scoreStylesForShape(shapeKey, state.preferredGender)[0]?.id;

  if (state.filter === 'men') {
    list = list.filter((s) => s.gender === 'men');
  } else if (state.filter === 'women') {
    list = list.filter((s) => s.gender === 'women');
  }

  el.galleryCount.textContent = `${list.length} ${state.lang === 'hi' ? 'स्टाइल्स' : 'styles'}`;
  el.galleryGrid.innerHTML = '';

  list.forEach((style) => {
    const meta = state.overlayMeta[style.id];
    const thumbSrc = `${meta?.thumb || `assets/thumb-${style.id}.jpg`}?v=2`;
    const isActive = style.id === state.selectedStyleId;
    const isTop = style.id === overallTopId;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `style-card${isActive ? ' active' : ''}`;
    btn.setAttribute('aria-pressed', String(isActive));
    btn.innerHTML = `
      <div class="style-thumb-wrap">
        <img src="${thumbSrc}" alt="${style.nameEn}" loading="lazy" />
        ${isTop ? `<span class="top-pick-tag">${t('topPick')}</span>` : ''}
        <span class="match-badge">${style.matchScore}%</span>
      </div>
      <div class="style-meta">
        <h3>${state.lang === 'hi' ? style.nameHi : style.nameEn}</h3>
        <p>${state.lang === 'hi' ? style.descHi : style.descEn}</p>
      </div>
    `;
    btn.addEventListener('click', () => selectStyle(style.id));
    el.galleryGrid.appendChild(btn);
  });
}

function renderSwatches() {
  el.swatchRow.innerHTML = '';
  COLOR_SHADES.forEach((shade) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `swatch${state.adjust.shadeId === shade.id ? ' active' : ''}`;
    btn.innerHTML = `
      <span class="swatch-dot" style="background:${shade.hex}"></span>
      <span>${state.lang === 'hi' ? shade.labelHi : shade.labelEn}</span>
    `;
    btn.addEventListener('click', () => {
      state.adjust.shadeId = shade.id;
      state.adjust.tintStrength = shade.defaultIntensity;
      syncSlidersFromState();
      renderSwatches();
      renderCanvas();
    });
    el.swatchRow.appendChild(btn);
  });
}

function selectStyle(styleId, announce = false) {
  state.selectedStyleId = styleId;
  // Reset positional nudges slightly so the new style lands cleanly on the hairline
  state.adjust.offsetX = 0;
  state.adjust.offsetY = 0;
  state.adjust.scale = 100;
  state.adjust.tilt = 0;
  syncSlidersFromState();
  renderAnalysis();
  renderGallery();
  renderCanvas();

  const style = getSelectedStyle();
  if (style) {
    const name = state.lang === 'hi' ? style.nameHi : style.nameEn;
    setStatus(`${t('readyPrefix')} ${name}`, true);
    if (announce) showToast(`${name} applied`);
  }
}

async function setPortraitAndAnalyze(imgEl, { demoKey = null, preferredGender = null, keepScan = false } = {}) {
  state.baseImage = imgEl;
  state.demoKey = demoKey;
  if (preferredGender) state.preferredGender = preferredGender;
  if (!keepScan) clearScanFrames();

  el.demoManBtn.classList.toggle('active', demoKey === 'man');
  el.demoWomanBtn.classList.toggle('active', demoKey === 'woman');

  setStatus(t('analyzing'), false);
  // First draw portrait immediately so UX feels instant
  state.analysis = await analyzeFaceImage(imgEl, demoKey);
  state.adjust.yaw = state.analysis.yaw || 0;

  // Auto-select the #1 best hairstyle for the detected face shape
  const ranked = scoreStylesForShape(state.analysis.shape, state.preferredGender);
  state.selectedStyleId = ranked[0].id;
  resetAdjustments(true);
  renderAnalysis();
  renderGallery();
  renderCanvas();

  const style = getSelectedStyle();
  setStatus(`${t('readyPrefix')} ${state.lang === 'hi' ? style.nameHi : style.nameEn}`, true);
}

async function loadDemo(key) {
  const src = key === 'woman' ? 'assets/sample-woman.jpg' : 'assets/sample-man.jpg';
  const img = await loadImage(src);
  await setPortraitAndAnalyze(img, { demoKey: key, preferredGender: key === 'woman' ? 'women' : 'men' });
}

function handleUploadedImageFile(file) {
  if (!file || !file.type.startsWith('image/')) {
    showToast(state.lang === 'hi' ? 'कृपया सही इमेज फाइल चुनें' : 'Please select a valid image file.');
    return;
  }
  const reader = new FileReader();
  reader.onload = async (ev) => {
    try {
      const img = await loadImage(ev.target.result);
      await setPortraitAndAnalyze(img, { demoKey: null, preferredGender: null });
      showToast(state.lang === 'hi' ? 'फोटो एनालाइज़ हो गई — बेस्ट हेयरस्टाइल लग गई!' : 'Face analyzed — best match applied!');
    } catch {
      showToast('Could not load that image.');
    }
  };
  reader.readAsDataURL(file);
}

// 3D Video Scan Frames
function clearScanFrames() {
  state.scanFrames = [];
  state.scanIndex = 0;
  el.scanScrubber.hidden = true;
  el.scanThumbs.innerHTML = '';
}

function applyScanFrame(index) {
  const frame = state.scanFrames[index];
  if (!frame) return;
  state.scanIndex = index;
  state.baseImage = frame.image;
  state.analysis = frame.analysis;
  state.adjust.yaw = frame.analysis.yaw || 0;
  syncSlidersFromState();
  el.scanAngleReadout.textContent = `Yaw ${frame.analysis.yaw}° · Pitch ${frame.analysis.pitch}°`;
  el.scanFrameSlider.value = String(index);

  el.scanThumbs.querySelectorAll('.scan-thumb').forEach((node, i) => {
    node.classList.toggle('active', i === index);
  });

  renderAnalysis();
  renderCanvas();
}

function renderScanScrubber() {
  if (!state.scanFrames.length) return;
  el.scanScrubber.hidden = false;
  el.scanFrameSlider.max = String(state.scanFrames.length - 1);
  const mid = Math.floor(state.scanFrames.length / 2);
  el.scanThumbs.innerHTML = '';

  state.scanFrames.forEach((f, idx) => {
    const thumb = document.createElement('img');
    thumb.src = f.dataUrl;
    thumb.alt = `Angle ${idx + 1}`;
    thumb.className = 'scan-thumb';
    thumb.addEventListener('click', () => applyScanFrame(idx));
    el.scanThumbs.appendChild(thumb);
  });

  // Sort frames smoothly from left yaw to right yaw for intuitive 3D scrubbing
  state.scanFrames.sort((a, b) => a.analysis.yaw - b.analysis.yaw);
  el.scanThumbs.innerHTML = '';
  state.scanFrames.forEach((f, idx) => {
    const thumb = document.createElement('img');
    thumb.src = f.dataUrl;
    thumb.alt = `Yaw ${f.analysis.yaw}°`;
    thumb.className = 'scan-thumb';
    thumb.addEventListener('click', () => applyScanFrame(idx));
    el.scanThumbs.appendChild(thumb);
  });

  const bestCenterIdx = state.scanFrames.reduce(
    (best, curr, idx, arr) =>
      Math.abs(curr.analysis.yaw) < Math.abs(arr[best].analysis.yaw) ? idx : best,
    Math.min(mid, state.scanFrames.length - 1)
  );
  applyScanFrame(bestCenterIdx);
}

async function processCapturedFrames(dataUrls) {
  setStatus(t('analyzing'), false);
  const frames = [];
  for (const dataUrl of dataUrls) {
    const image = await loadImage(dataUrl);
    const analysis = await analyzeFaceImage(image, null);
    frames.push({ dataUrl, image, analysis });
  }
  state.scanFrames = frames;
  const center = frames.reduce(
    (best, curr) => (Math.abs(curr.analysis.yaw) < Math.abs(best.analysis.yaw) ? curr : best),
    frames[0]
  );
  const ranked = scoreStylesForShape(center.analysis.shape, state.preferredGender);
  state.selectedStyleId = ranked[0].id;
  resetAdjustments(true);
  renderScanScrubber();
  renderGallery();
  showToast(
    state.lang === 'hi'
      ? `3D स्कैन तैयार (${frames.length} एंगल) — स्लाइडर घुमाकर देखें!`
      : `3D scan ready (${frames.length} angles) — drag the scrubber to inspect!`
  );
}

// Camera Modal Helpers
function stopStream(stream) {
  if (!stream) return;
  stream.getTracks().forEach((track) => track.stop());
}

async function openCameraModal() {
  el.cameraModal.hidden = false;
  el.cameraError.hidden = true;
  el.cameraCountdown.hidden = true;

  if (!navigator.mediaDevices?.getUserMedia) {
    el.cameraError.hidden = false;
    el.cameraError.textContent = 'Camera access is not supported in this browser. Please upload a photo instead.';
    return;
  }

  try {
    state.cameraStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 960 }, height: { ideal: 1280 } },
      audio: false,
    });
    el.cameraVideo.srcObject = state.cameraStream;
  } catch (err) {
    el.cameraError.hidden = false;
    el.cameraError.textContent = `Camera permission blocked or unavailable (${err.name}). You can upload a photo directly.`;
  }
}

function closeCameraModal() {
  el.cameraModal.hidden = true;
  stopStream(state.cameraStream);
  state.cameraStream = null;
}

function captureFromVideoElement(videoEl) {
  const vw = videoEl.videoWidth || 720;
  const vh = videoEl.videoHeight || 960;
  const snap = document.createElement('canvas');
  snap.width = vw;
  snap.height = vh;
  const sctx = snap.getContext('2d');
  // Mirror horizontally to match preview orientation
  sctx.translate(vw, 0);
  sctx.scale(-1, 1);
  sctx.drawImage(videoEl, 0, 0, vw, vh);
  return snap.toDataURL('image/jpeg', 0.9);
}

async function snapLivePhoto() {
  if (!state.cameraStream || !el.cameraVideo.videoWidth) {
    showToast('Camera is not ready yet.');
    return;
  }
  const dataUrl = captureFromVideoElement(el.cameraVideo);
  closeCameraModal();
  const img = await loadImage(dataUrl);
  await setPortraitAndAnalyze(img, { demoKey: null, preferredGender: null });
  showToast(state.lang === 'hi' ? 'फोटो कैप्चर हुई — बेस्ट स्टाइल लग गई!' : 'Photo captured — best hairstyle applied!');
}

function snapWithCountdown() {
  if (!state.cameraStream) return;
  let count = 3;
  el.cameraCountdown.hidden = false;
  el.cameraCountdown.textContent = String(count);
  const timer = setInterval(() => {
    count -= 1;
    if (count <= 0) {
      clearInterval(timer);
      el.cameraCountdown.hidden = true;
      snapLivePhoto();
    } else {
      el.cameraCountdown.textContent = String(count);
    }
  }, 900);
}

// 3D Video Scan Modal
async function openScanModal() {
  el.scanModal.hidden = false;
  el.scanError.hidden = true;
  el.scanProgress.hidden = true;
  el.scanProgressBar.style.width = '0%';
  el.scanGuide.classList.remove('recording');
  el.scanPromptPill.textContent = t('scanReadyCue');

  if (!navigator.mediaDevices?.getUserMedia) {
    el.scanError.hidden = false;
    el.scanError.textContent = 'Camera is unavailable here. Use "Upload Short Video" below to create a 3D preview!';
    return;
  }

  try {
    state.scanStream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 960 } },
      audio: false,
    });
    el.scanVideo.srcObject = state.scanStream;
  } catch (err) {
    el.scanError.hidden = false;
    el.scanError.textContent = `Camera unavailable (${err.name}). You can still upload a short video clip below!`;
  }
}

function closeScanModal() {
  el.scanModal.hidden = true;
  stopStream(state.scanStream);
  state.scanStream = null;
}

function runGuidedVideoScan() {
  if (!state.scanStream || !el.scanVideo.videoWidth) {
    showToast('Camera not ready — try uploading a short clip instead.');
    return;
  }

  el.btnStartScan.disabled = true;
  el.scanProgress.hidden = false;
  el.scanGuide.classList.add('recording');

  const durationMs = 4000;
  const totalFrames = 7;
  const stepMs = durationMs / (totalFrames - 1);
  const captured = [];
  const start = performance.now();

  const updateCue = (elapsed) => {
    const frac = elapsed / durationMs;
    if (frac < 0.25) el.scanPromptPill.textContent = state.lang === 'hi' ? '1/3 सामने देखें' : '1/3 Look straight ahead';
    else if (frac < 0.62) el.scanPromptPill.textContent = state.lang === 'hi' ? '2/3 धीरे से बाएँ घूमें' : '2/3 Slowly turn left';
    else el.scanPromptPill.textContent = state.lang === 'hi' ? '3/3 धीरे से दाएँ घूमें' : '3/3 Slowly turn right';
  };

  let nextCaptureAt = 0;
  const tick = async () => {
    const elapsed = performance.now() - start;
    const pct = Math.min(100, (elapsed / durationMs) * 100);
    el.scanProgressBar.style.width = `${pct}%`;
    updateCue(elapsed);

    if (elapsed >= nextCaptureAt && captured.length < totalFrames) {
      captured.push(captureFromVideoElement(el.scanVideo));
      nextCaptureAt += stepMs;
    }

    if (elapsed < durationMs) {
      requestAnimationFrame(tick);
    } else {
      el.btnStartScan.disabled = false;
      closeScanModal();
      await processCapturedFrames(captured);
    }
  };
  requestAnimationFrame(tick);
}

async function handleUploadedVideo(file) {
  if (!file || !file.type.startsWith('video/')) {
    showToast('Please select a valid video file.');
    return;
  }
  closeScanModal();
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.muted = true;
  video.playsInline = true;
  video.src = url;

  await new Promise((resolve, reject) => {
    video.onloadedmetadata = resolve;
    video.onerror = reject;
  });

  const dur = Math.min(video.duration || 3, 12);
  const count = 7;
  const urls = [];
  const off = document.createElement('canvas');
  off.width = video.videoWidth || 720;
  off.height = video.videoHeight || 960;
  const octx = off.getContext('2d');

  for (let i = 0; i < count; i++) {
    const time = Math.min(dur - 0.05, (i / (count - 1)) * dur);
    video.currentTime = Math.max(0, time);
    await new Promise((r) => {
      video.onseeked = r;
    });
    octx.drawImage(video, 0, 0, off.width, off.height);
    urls.push(off.toDataURL('image/jpeg', 0.88));
  }

  URL.revokeObjectURL(url);
  await processCapturedFrames(urls);
}

function downloadCurrentLook() {
  if (!state.baseImage) return;
  const prevCompare = state.compareMode;
  const prevMesh = state.showMesh;
  state.compareMode = false;
  state.showMesh = false;
  renderCanvas();

  const a = document.createElement('a');
  a.download = `dressing-sense-${state.selectedStyleId}.png`;
  a.href = el.canvas.toDataURL('image/png');
  a.click();

  state.compareMode = prevCompare;
  state.showMesh = prevMesh;
  renderCanvas();
  showToast(state.lang === 'hi' ? 'लुक डाउनलोड हो गया!' : 'Look saved as PNG!');
}

function bindEvents() {
  // Top buttons
  el.btnUpload.addEventListener('click', () => el.photoInput.click());
  el.photoInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) handleUploadedImageFile(file);
    e.target.value = '';
  });

  el.btnCamera.addEventListener('click', openCameraModal);
  el.btnCameraCapture.addEventListener('click', snapLivePhoto);
  el.btnCameraTimer.addEventListener('click', snapWithCountdown);

  el.btnVideoScan.addEventListener('click', openScanModal);
  el.btnStartScan.addEventListener('click', runGuidedVideoScan);
  el.btnUploadVideo.addEventListener('click', () => el.videoUploadInput.click());
  el.videoUploadInput.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) handleUploadedVideo(file);
    e.target.value = '';
  });

  document.querySelectorAll('[data-close]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-close');
      if (target === 'cameraModal') closeCameraModal();
      if (target === 'scanModal') closeScanModal();
    });
  });

  el.btnLang.addEventListener('click', () => {
    state.lang = state.lang === 'en' ? 'hi' : 'en';
    applyLanguage();
  });

  el.btnDownload.addEventListener('click', downloadCurrentLook);

  // Sample portrait buttons
  el.demoManBtn.addEventListener('click', () => loadDemo('man'));
  el.demoWomanBtn.addEventListener('click', () => loadDemo('woman'));

  // Compare toggle
  el.btnCompare.addEventListener('click', () => {
    state.compareMode = !state.compareMode;
    el.btnCompare.setAttribute('aria-pressed', String(state.compareMode));
    el.splitDivider.hidden = !state.compareMode;
    el.splitDivider.style.left = `${state.splitRatio * 100}%`;
    renderCanvas();
  });

  // 3D Mesh toggle
  el.btnMesh.addEventListener('click', () => {
    state.showMesh = !state.showMesh;
    el.btnMesh.setAttribute('aria-pressed', String(state.showMesh));
    if (state.showMesh && !state.analysis?.landmarks) {
      showToast(state.lang === 'hi' ? 'इस फोटो के लिए स्मार्ट सेंटर फिट इस्तेमाल हुआ है' : 'Using smart center fit (live mesh needs face landmarks).');
    }
    renderCanvas();
  });

  // Auto best fit button
  el.btnAutoFit.addEventListener('click', () => {
    if (!state.analysis) return;
    const ranked = scoreStylesForShape(state.analysis.shape, state.preferredGender);
    resetAdjustments(true);
    selectStyle(ranked[0].id, true);
  });

  el.btnResetFit.addEventListener('click', () => {
    resetAdjustments(false);
    renderSwatches();
    renderCanvas();
  });

  // Control tabs
  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach((b) => {
        b.classList.remove('active');
        b.setAttribute('aria-selected', 'false');
      });
      document.querySelectorAll('.tab-panel').forEach((p) => {
        p.hidden = true;
        p.classList.remove('active');
      });
      btn.classList.add('active');
      btn.setAttribute('aria-selected', 'true');
      const panel = document.getElementById(`panel-${btn.dataset.tab}`);
      if (panel) {
        panel.hidden = false;
        panel.classList.add('active');
      }
    });
  });

  // Filter tabs
  document.querySelectorAll('.filter-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.filter-btn').forEach((b) => {
        b.classList.remove('active');
        b.setAttribute('aria-selected', 'false');
      });
      btn.classList.add('active');
      btn.setAttribute('aria-selected', 'true');
      state.filter = btn.dataset.filter;
      renderGallery();
    });
  });

  // Sliders
  const bindSlider = (id, labelId, key, fmt) => {
    const input = document.getElementById(id);
    const label = document.getElementById(labelId);
    input.addEventListener('input', () => {
      state.adjust[key] = Number(input.value);
      label.textContent = fmt(state.adjust[key]);
      renderCanvas();
    });
  };

  bindSlider('ctrlScale', 'valScale', 'scale', (v) => `${v}%`);
  bindSlider('ctrlY', 'valY', 'offsetY', (v) => `${v} px`);
  bindSlider('ctrlX', 'valX', 'offsetX', (v) => `${v} px`);
  bindSlider('ctrlTilt', 'valTilt', 'tilt', (v) => `${v}°`);
  bindSlider('ctrlYaw', 'valYaw', 'yaw', (v) => `${v}°`);
  bindSlider('ctrlTint', 'valTint', 'tintStrength', (v) => `${v}%`);
  bindSlider('ctrlOpacity', 'valOpacity', 'opacity', (v) => `${v}%`);
  bindSlider('ctrlBrightness', 'valBrightness', 'brightness', (v) => `${v}%`);
  bindSlider('ctrlContrast', 'valContrast', 'contrast', (v) => `${v}%`);
  bindSlider('ctrlFeather', 'valFeather', 'feather', (v) => `${v}%`);

  el.btnFlip.addEventListener('click', () => {
    state.adjust.flipH = !state.adjust.flipH;
    el.btnFlip.setAttribute('aria-pressed', String(state.adjust.flipH));
    renderCanvas();
  });

  // Scan scrubber
  el.scanFrameSlider.addEventListener('input', (e) => {
    applyScanFrame(Number(e.target.value));
  });
  el.btnClearScan.addEventListener('click', () => {
    clearScanFrames();
    showToast('Exited 3D scan preview');
  });

  // Drag & Drop upload onto canvas shell
  el.canvasShell.addEventListener('dragover', (e) => {
    e.preventDefault();
    el.dropOverlay.hidden = false;
  });
  el.canvasShell.addEventListener('dragleave', () => {
    el.dropOverlay.hidden = true;
  });
  el.canvasShell.addEventListener('drop', (e) => {
    e.preventDefault();
    el.dropOverlay.hidden = true;
    const file = e.dataTransfer?.files?.[0];
    if (file) {
      if (file.type.startsWith('video/')) handleUploadedVideo(file);
      else handleUploadedImageFile(file);
    }
  });

  // Pointer drag hair directly on canvas
  el.canvas.addEventListener('pointerdown', (e) => {
    if (state.compareMode) return;
    state.isDraggingHair = true;
    el.canvas.classList.add('dragging');
    el.canvas.setPointerCapture(e.pointerId);
    state.dragStart = {
      x: e.clientX,
      y: e.clientY,
      offsetX: state.adjust.offsetX,
      offsetY: state.adjust.offsetY,
    };
  });
  el.canvas.addEventListener('pointermove', (e) => {
    if (!state.isDraggingHair) return;
    const rect = el.canvas.getBoundingClientRect();
    const scaleX = 864 / Math.max(rect.width, 1);
    const scaleY = 1152 / Math.max(rect.height, 1);
    const nx = Math.round(state.dragStart.offsetX + (e.clientX - state.dragStart.x) * scaleX);
    const ny = Math.round(state.dragStart.offsetY + (e.clientY - state.dragStart.y) * scaleY);
    state.adjust.offsetX = Math.max(-120, Math.min(120, nx));
    state.adjust.offsetY = Math.max(-140, Math.min(140, ny));
    syncSlidersFromState();
    renderCanvas();
  });
  const endHairDrag = () => {
    state.isDraggingHair = false;
    el.canvas.classList.remove('dragging');
  };
  el.canvas.addEventListener('pointerup', endHairDrag);
  el.canvas.addEventListener('pointercancel', endHairDrag);

  // Scroll wheel resize hair on canvas
  el.canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 2 : -2;
      state.adjust.scale = Math.max(65, Math.min(155, state.adjust.scale + delta));
      syncSlidersFromState();
      renderCanvas();
    },
    { passive: false }
  );

  // Split divider drag
  el.splitDivider.addEventListener('pointerdown', (e) => {
    state.isDraggingSplit = true;
    el.splitDivider.setPointerCapture(e.pointerId);
  });
  el.splitDivider.addEventListener('pointermove', (e) => {
    if (!state.isDraggingSplit) return;
    const rect = el.canvasShell.getBoundingClientRect();
    const ratio = Math.max(0.06, Math.min(0.94, (e.clientX - rect.left) / rect.width));
    state.splitRatio = ratio;
    el.splitDivider.style.left = `${ratio * 100}%`;
    el.splitDivider.setAttribute('aria-valuenow', String(Math.round(ratio * 100)));
    renderCanvas();
  });
  const endSplit = () => {
    state.isDraggingSplit = false;
  };
  el.splitDivider.addEventListener('pointerup', endSplit);
  el.splitDivider.addEventListener('pointercancel', endSplit);
  el.splitDivider.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowLeft') state.splitRatio = Math.max(0.06, state.splitRatio - 0.04);
    if (e.key === 'ArrowRight') state.splitRatio = Math.min(0.94, state.splitRatio + 0.04);
    el.splitDivider.style.left = `${state.splitRatio * 100}%`;
    renderCanvas();
  });
}

async function init() {
  renderSwatches();
  bindEvents();
  await preloadAssets();
  await loadDemo('man');
}

init();
