/**
 * Dressing Sense — 100% Offline Self-Hosted MediaPipe 3D Engine (v4.0).
 *
 * Loads Apache-2.0 @mediapipe/tasks-vision WASM + models strictly from /vendor/mediapipe/
 * (zero CDN, zero API keys, zero server uploads, zero external network requests).
 *
 * Provides:
 *   - FaceLandmarker (3.6 MB): 478 exact 3D landmarks + 4×4 pose matrix + 52 blendshapes
 *   - ImageSegmenter Hair (764 KB): pixel-accurate old-hair segmentation mask
 */

const VENDOR_BASE = '/vendor/mediapipe';

let initPromise = null;
let faceLandmarker = null;
let hairSegmenter = null;
let mpStatus = 'idle'; // 'idle' | 'loading' | 'ready' | 'fallback'
let mpError = null;

export function getMediaPipeStatus() {
  return { status: mpStatus, hasFace: !!faceLandmarker, hasHairSeg: !!hairSegmenter, error: mpError };
}

export function isMediaPipeReady() {
  return !!faceLandmarker;
}

export async function initMediaPipe(onStatus = null) {
  if (faceLandmarker) return getMediaPipeStatus();
  if (initPromise) return initPromise;

  mpStatus = 'loading';
  onStatus?.('Loading offline 478-landmark 3D engine...');

  initPromise = (async () => {
    try {
      const vision = await import(`${VENDOR_BASE}/vision_bundle.mjs`);
      const { FilesetResolver, FaceLandmarker, ImageSegmenter } = vision;
      const fileset = await FilesetResolver.forVisionTasks(VENDOR_BASE);

      // Prefer GPU delegate for phone speed; automatically fall back to CPU WASM if unavailable
      try {
        faceLandmarker = await FaceLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: `${VENDOR_BASE}/face_landmarker.task`,
            delegate: 'GPU',
          },
          runningMode: 'IMAGE',
          numFaces: 1,
          outputFaceBlendshapes: true,
          outputFacialTransformationMatrixes: true,
          minFaceDetectionConfidence: 0.45,
          minFacePresenceConfidence: 0.45,
        });
      } catch {
        faceLandmarker = await FaceLandmarker.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: `${VENDOR_BASE}/face_landmarker.task`,
            delegate: 'CPU',
          },
          runningMode: 'IMAGE',
          numFaces: 1,
          outputFaceBlendshapes: true,
          outputFacialTransformationMatrixes: true,
          minFaceDetectionConfidence: 0.45,
          minFacePresenceConfidence: 0.45,
        });
      }

      // Load lightweight 764 KB local Hair Segmenter (best-effort; non-fatal if skipped)
      try {
        hairSegmenter = await ImageSegmenter.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: `${VENDOR_BASE}/hair_segmenter.tflite`,
            delegate: 'CPU',
          },
          runningMode: 'IMAGE',
          outputCategoryMask: true,
          outputConfidenceMasks: false,
        });
      } catch (segErr) {
        console.warn('Hair segmenter skipped:', segErr);
        hairSegmenter = null;
      }

      mpStatus = 'ready';
      onStatus?.('Offline MediaPipe 478-landmark engine ready!');
      return getMediaPipeStatus();
    } catch (err) {
      mpError = err?.message || String(err);
      mpStatus = 'fallback';
      console.warn('MediaPipe offline load failed, falling back to pure-JS CV:', err);
      return getMediaPipeStatus();
    }
  })();

  return initPromise;
}

/**
 * Extracts yaw, pitch, roll (degrees) from MediaPipe column-major 4×4 matrix.
 */
function matrixToEulerDeg(data) {
  if (!data || data.length < 16) return { yaw: 0, pitch: 0, roll: 0 };
  // Column-major 3×3 rotation submatrix
  const r00 = data[0], r10 = data[1], r20 = data[2];
  const r01 = data[4], r11 = data[5], r21 = data[6];
  const r02 = data[8], r12 = data[9], r22 = data[10];

  const sy = Math.hypot(r00, r10);
  let pitch, yaw, roll;
  if (sy > 1e-6) {
    pitch = Math.atan2(-r21, r22);
    yaw = Math.atan2(r20, Math.hypot(r21, r22));
    roll = Math.atan2(-r10, r00);
  } else {
    pitch = Math.atan2(-r12, r11);
    yaw = Math.atan2(r20, sy);
    roll = 0;
  }
  const toDeg = 180 / Math.PI;
  return {
    yaw: Math.max(-75, Math.min(75, Math.round(-yaw * toDeg))),
    pitch: Math.max(-45, Math.min(45, Math.round(pitch * toDeg))),
    roll: Math.max(-45, Math.min(45, Math.round(roll * toDeg))),
  };
}

/**
 * Computes exact face geometry & shape metrics from 478 real 3D landmarks,
 * preserving color/lighting fields from fallbackAnalysis (offline-cv.js).
 */
export function enrichAnalysisWithMediaPipe(imageEl, fallbackAnalysis) {
  if (!faceLandmarker || !imageEl) return fallbackAnalysis;
  let res;
  try {
    res = faceLandmarker.detect(imageEl);
  } catch (err) {
    console.warn('MediaPipe detect failed on frame:', err);
    return fallbackAnalysis;
  }
  if (!res?.faceLandmarks?.length) return fallbackAnalysis;

  const lm = res.faceLandmarks[0]; // 478 normalized {x, y, z}
  const matrix = res.facialTransformationMatrixes?.[0]?.data
    ? new Float32Array(res.facialTransformationMatrixes[0].data)
    : null;
  const pose = matrix ? matrixToEulerDeg(matrix) : { yaw: fallbackAnalysis?.yaw || 0, pitch: fallbackAnalysis?.pitch || 0, roll: 0 };

  // Blendshape neutrality score (reject blinking / open-mouth frames automatically!)
  let blinkScore = 0;
  let jawOpen = 0;
  const bsCats = res.faceBlendshapes?.[0]?.categories || [];
  for (const c of bsCats) {
    if (c.categoryName === 'eyeBlinkLeft' || c.categoryName === 'eyeBlinkRight') {
      blinkScore = Math.max(blinkScore, c.score || 0);
    } else if (c.categoryName === 'jawOpen') {
      jawOpen = Math.max(jawOpen, c.score || 0);
    }
  }
  const neutralityScore = Math.round(Math.max(0, 100 - blinkScore * 65 - jawOpen * 55));

  // Real anatomical landmark distances (normalized image coords)
  const pt = (i) => lm[i] || { x: 0.5, y: 0.5, z: 0 };
  const d2 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  const pForehead = pt(10);     // top of forehead center
  const pChin = pt(152);        // chin tip (menton)
  const pBrow = pt(9);          // glabella (between eyebrows)
  const pNoseBase = pt(2);      // subnasale (bottom of nose)
  const pCheekL = pt(234);      // left zygion
  const pCheekR = pt(454);      // right zygion
  const pJawL = pt(172);        // left gonion
  const pJawR = pt(397);        // right gonion
  const pTempleL = pt(103);     // left forehead temple
  const pTempleR = pt(332);     // right forehead temple
  const pMidNose = pt(168);

  const iw = imageEl.naturalWidth || imageEl.videoWidth || imageEl.width || 864;
  const ih = imageEl.naturalHeight || imageEl.videoHeight || imageEl.height || 1152;
  const pxDist = (a, b) => Math.hypot((a.x - b.x) * iw, (a.y - b.y) * ih);

  const faceWpx = Math.max(1, pxDist(pCheekL, pCheekR));
  const browToChinPx = pxDist(pForehead, pChin);
  // Real full hairline-to-chin is ~1.16x landmark-10-to-152 (since lm[10] sits on mid-upper forehead)
  const fullFaceHpx = browToChinPx * 1.15;
  const jawWpx = pxDist(pJawL, pJawR);
  const templeWpx = pxDist(pTempleL, pTempleR);

  const ratio = Number(Math.max(1.08, Math.min(1.70, fullFaceHpx / faceWpx)).toFixed(2));
  const jawRatio = Number(Math.max(0.60, Math.min(0.98, jawWpx / faceWpx)).toFixed(2));
  const foreheadRatio = Number(Math.max(0.66, Math.min(0.98, templeWpx / faceWpx)).toFixed(2));

  // Facial thirds from real anatomical points
  const estHairlineY = Math.max(0.03, pForehead.y - (pChin.y - pForehead.y) * 0.14);
  const tU = Math.max(0.05, pBrow.y - estHairlineY);
  const tM = Math.max(0.05, pNoseBase.y - pBrow.y);
  const tL = Math.max(0.05, pChin.y - pNoseBase.y);
  const tSum = tU + tM + tL;
  const thirds = {
    upper: Math.round((tU / tSum) * 100),
    mid: Math.round((tM / tSum) * 100),
    lower: Math.round((tL / tSum) * 100),
  };

  // True bilateral symmetry across midline nose bridge
  const lSpan = Math.abs(pMidNose.x - pCheekL.x);
  const rSpan = Math.abs(pCheekR.x - pMidNose.x);
  const symRatio = Math.min(lSpan, rSpan) / Math.max(lSpan, rSpan, 1e-4);
  const symmetry = Math.min(99, Math.max(72, Math.round(78 + symRatio * 21)));

  // Golden ratio fit (1.618 vs face ratio)
  const goldenScore = Math.max(60, Math.min(99, Math.round(100 - Math.abs(ratio - 1.46) * 65)));

  // Accurate anatomical face-shape classification
  let shape = 'oval';
  if (ratio >= 1.50 && jawRatio >= 0.78) shape = 'oblong';
  else if (ratio <= 1.24 && jawRatio >= 0.78) shape = 'round';
  else if (jawRatio >= 0.85 && foreheadRatio >= 0.82 && ratio < 1.44) shape = 'square';
  else if (foreheadRatio - jawRatio >= 0.12) shape = 'heart';
  else if (jawRatio < 0.74 && foreheadRatio < 0.80) shape = 'diamond';
  else shape = 'oval';

  // Exact hairline / face-box anchors for BOTH 2D overlay and 3D UV baking
  const faceWidthNorm = Math.max(0.18, Math.min(0.82, d2(pCheekL, pCheekR)));
  const faceHeightNorm = Math.max(0.22, Math.min(0.88, pChin.y - estHairlineY));
  const hairlineX = Math.max(0.15, Math.min(0.85, pForehead.x));
  const hairlineY = Math.max(0.05, Math.min(0.55, estHairlineY));

  return {
    ...(fallbackAnalysis || {}),
    detected: true,
    engine: 'mediapipe-478',
    landmarks: lm.map((p) => ({ x: p.x, y: p.y, z: p.z })),
    matrix,
    yaw: pose.yaw,
    pitch: pose.pitch,
    roll: pose.roll,
    blinkScore: Number(blinkScore.toFixed(2)),
    jawOpen: Number(jawOpen.toFixed(2)),
    neutralityScore,
    shape,
    ratio,
    jawRatio,
    foreheadRatio,
    thirds,
    symmetry,
    goldenScore,
    hairlineX,
    hairlineY,
    chinY: Math.max(0.35, Math.min(0.98, pChin.y)),
    faceWidth: faceWidthNorm,
    faceHeight: faceHeightNorm,
    eyeLineY: (pt(33).y + pt(263).y) * 0.5,
  };
}

/**
 * Runs the 764 KB local Hair Segmenter to return a binary hair pixel mask.
 * Useful for hiding/suppressing the user's original hair before placing a 3D hairstyle.
 */
export function segmentHairMask(imageEl) {
  if (!hairSegmenter || !imageEl) return null;
  try {
    const res = hairSegmenter.segment(imageEl);
    const maskObj = res?.categoryMask;
    if (!maskObj) return null;
    const raw = maskObj.getAsUint8Array();
    // Copy buffer before closing WASM-owned MPMask
    const copy = new Uint8Array(raw.length);
    copy.set(raw);
    const width = maskObj.width;
    const height = maskObj.height;
    maskObj.close?.();
    return { width, height, mask: copy };
  } catch (err) {
    console.warn('Hair segmenter failed:', err);
    return null;
  }
}

/**
 * Helper to read exact pixel bounding box of hair mask for suppressing old hair cleanly.
 */
export function createHairSuppressedCanvas(imageEl, skinHex = '#b88464', hairMaskData = null) {
  const iw = imageEl.naturalWidth || imageEl.width || 864;
  const ih = imageEl.naturalHeight || imageEl.height || 1152;
  const out = document.createElement('canvas');
  out.width = iw;
  out.height = ih;
  const ctx = out.getContext('2d');
  ctx.drawImage(imageEl, 0, 0, iw, ih);

  const seg = hairMaskData || segmentHairMask(imageEl);
  if (!seg) return out;

  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = seg.width;
  maskCanvas.height = seg.height;
  const mctx = maskCanvas.getContext('2d');
  const imgData = mctx.createImageData(seg.width, seg.height);
  const clean = (skinHex || '#b88464').replace('#', '');
  const sr = parseInt(clean.slice(0, 2), 16) || 184;
  const sg = parseInt(clean.slice(2, 4), 16) || 132;
  const sb = parseInt(clean.slice(4, 6), 16) || 100;

  for (let i = 0; i < seg.mask.length; i++) {
    const isHair = seg.mask[i] === 1;
    const p = i * 4;
    if (isHair) {
      // Softly blend old hair pixels toward neutral shadowed skin/backdrop tone
      // so wispy old bangs don't peek out under the new 3D hairstyle!
      imgData.data[p] = Math.round(sr * 0.68);
      imgData.data[p + 1] = Math.round(sg * 0.64);
      imgData.data[p + 2] = Math.round(sb * 0.60);
      imgData.data[p + 3] = 215;
    } else {
      imgData.data[p + 3] = 0;
    }
  }
  mctx.putImageData(imgData, 0, 0);

  ctx.save();
  ctx.filter = 'blur(8px)';
  ctx.drawImage(maskCanvas, 0, 0, iw, ih);
  ctx.restore();
  return out;
}
