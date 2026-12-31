/**
 * Dressing Sense — Landmark-Locked Part-by-Part 3D Face Mapper (100% Offline).
 *
 * Guarantees anatomical correctness by NEVER stamping raw unaligned photos across
 * the 3D head. Instead:
 *   1. Every frame is classified purely from MediaPipe 478 landmarks (nose-vs-cheek
 *      geometry, yaw/pitch, eye blink, mouth openness) — never blindly trusting slot labels.
 *   2. A clean sampled skin-tone base fills the FIXED canonical UV face template
 *      (`canonical_face_model.obj` v/vt layout, 1024×1024).
 *   3. Each facial part (forehead, left eye/brow, right eye/brow, nose, mouth/lips,
 *      left cheek/jaw, right cheek/jaw, chin) is warped independently from its BEST
 *      verified frame directly onto its fixed canonical UV triangles.
 *   4. Left (-X) and Right (+X) ears are strictly verified from nose direction and
 *      cropped behind the cheek landmark (lm[234] / lm[454]) onto dedicated ear UV
 *      textures — falling back to a clean matching skin-tone ear if unverified.
 *   5. Hair color & base wrap are estimated automatically from front/side photos so
 *      Top Crown / Back photos are completely optional.
 */

import { FACE_TRIS, FACE_OVAL } from './face-topology.js';
import { segmentHairMask } from './mediapipe-engine.js';

/**
 * Pure landmark geometry classifier — determines actual visible face side
 * from nose tip (lm[1]) vs cheek edges (lm[234] = -X, lm[454] = +X).
 */
export function classifyFaceView(landmarks, analysis = {}) {
  if (!landmarks || landmarks.length < 468) {
    return {
      valid: false,
      side: 'unknown',
      noseOffset: 0,
      leftSpan: 0,
      rightSpan: 0,
      faceW: 0,
      faceH: 0,
      yawEst: 0,
      isFront: false,
      isNegSide: false,
      isPosSide: false,
      eyeOpenLeft: 0.5,
      eyeOpenRight: 0.5,
      mouthNeutral: 0.5,
    };
  }
  const lmNose = landmarks[1];
  const lmCheekNeg = landmarks[234]; // viewer-left / -X border of canonical face
  const lmCheekPos = landmarks[454]; // viewer-right / +X border of canonical face
  const lmTop = landmarks[10];
  const lmChin = landmarks[152];

  const faceW = Math.max(0.04, Math.abs(lmCheekPos.x - lmCheekNeg.x));
  const faceH = Math.max(0.06, Math.abs(lmChin.y - lmTop.y));
  const midX = (lmCheekNeg.x + lmCheekPos.x) * 0.5;
  const noseOffset = (lmNose.x - midX) / faceW; // >0 nose points +X (exposes -X cheek/ear); <0 nose points -X (exposes +X cheek/ear)
  const leftSpan = Math.abs(lmNose.x - lmCheekNeg.x);
  const rightSpan = Math.abs(lmCheekPos.x - lmNose.x);

  const yawEst = Math.round(Math.max(-85, Math.min(85, -noseOffset * 95)));
  const pitchEst = Math.round(Number(analysis.pitch) || 0);
  const inBounds = lmNose.x > 0.03 && lmNose.x < 0.97 && lmNose.y > 0.03 && lmNose.y < 0.97;
  const wellFramed = faceW >= 0.12 && faceH >= 0.15 && inBounds;

  const isUp = pitchEst >= 18 && Math.abs(noseOffset) <= 0.28;
  const isDown = pitchEst <= -18 && Math.abs(noseOffset) <= 0.28;
  const isFront = !isUp && !isDown && Math.abs(noseOffset) <= 0.16;
  const isNegSide = noseOffset >= 0.16 && leftSpan > rightSpan * 1.18;
  const isPosSide = noseOffset <= -0.16 && rightSpan > leftSpan * 1.18;

  // Eye openness from actual upper/lower eyelid vertical gap relative to face height
  const eyeGapL = Math.abs((landmarks[159]?.y || 0) - (landmarks[145]?.y || 0)) / faceH;
  const eyeGapR = Math.abs((landmarks[386]?.y || 0) - (landmarks[374]?.y || 0)) / faceH;
  const lipGap = Math.abs((landmarks[14]?.y || 0) - (landmarks[13]?.y || 0)) / faceH;

  const blink = clamp(Number(analysis.blinkScore) || 0, 0, 1);
  const jawOpen = clamp(Number(analysis.jawOpen) || 0, 0, 1);
  const eyeOpenLeft = clamp(eyeGapL * 22 * (1 - blink * 0.65), 0.05, 1.0);
  const eyeOpenRight = clamp(eyeGapR * 22 * (1 - blink * 0.65), 0.05, 1.0);
  const mouthNeutral = clamp(1.0 - lipGap * 14 - jawOpen * 0.8, 0.05, 1.0);

  let side = 'front';
  let viewLabelEn = 'Front Face';
  let viewLabelHi = 'फ्रंट फेस';
  if (!wellFramed) {
    side = 'invalid';
    viewLabelEn = 'Face Too Small / Cut Off';
    viewLabelHi = 'चेहरा छोटा या कटा हुआ है';
  } else if (isNegSide) {
    side = 'left';
    viewLabelEn = 'Left Side';
    viewLabelHi = 'लेफ्ट साइड';
  } else if (isPosSide) {
    side = 'right';
    viewLabelEn = 'Right Side';
    viewLabelHi = 'राइट साइड';
  } else if (isUp) {
    side = 'up';
    viewLabelEn = 'Up / Forehead';
    viewLabelHi = 'ऊपर / माथा';
  } else if (isDown) {
    side = 'down';
    viewLabelEn = 'Down / Chin';
    viewLabelHi = 'नीचे / चिन';
  }

  return {
    valid: wellFramed,
    side,
    viewLabelEn,
    viewLabelHi,
    noseOffset: Number(noseOffset.toFixed(3)),
    leftSpan: Number(leftSpan.toFixed(3)),
    rightSpan: Number(rightSpan.toFixed(3)),
    faceW,
    faceH,
    yawEst,
    pitchEst,
    isFront,
    isUp,
    isDown,
    isNegSide,
    isPosSide,
    eyeOpenLeft,
    eyeOpenRight,
    mouthNeutral,
  };
}

/**
 * Assigns every triangle in FACE_TRIS to ONE fixed anatomical zone using the
 * canonical OBJ UV map (never changes, mathematically immune to part swaps!).
 */
export function buildCanonicalPartMap(canonUVs, tris = FACE_TRIS) {
  const partBuckets = {
    forehead: [],
    eyeBrowL: [],
    eyeBrowR: [],
    nose: [],
    mouth: [],
    cheekJawL: [],
    cheekJawR: [],
    chin: [],
  };

  for (let t = 0; t < tris.length; t += 3) {
    const a = tris[t], b = tris[t + 1], c = tris[t + 2];
    const cu = (canonUVs[a * 2] + canonUVs[b * 2] + canonUVs[c * 2]) / 3;
    const cv = (canonUVs[a * 2 + 1] + canonUVs[b * 2 + 1] + canonUVs[c * 2 + 1]) / 3;

    let part = 'forehead';
    if (cv < 0.275) {
      part = 'forehead';
    } else if (cv < 0.455 && cu < 0.44) {
      part = 'eyeBrowL';
    } else if (cv < 0.455 && cu > 0.56) {
      part = 'eyeBrowR';
    } else if (cv >= 0.275 && cv <= 0.625 && cu >= 0.40 && cu <= 0.60) {
      part = 'nose';
    } else if (cv >= 0.615 && cv <= 0.795 && cu >= 0.34 && cu <= 0.66) {
      part = 'mouth';
    } else if (cv > 0.795 && cu >= 0.30 && cu <= 0.70) {
      part = 'chin';
    } else if (cu < 0.50) {
      part = 'cheekJawL';
    } else {
      part = 'cheekJawR';
    }
    partBuckets[part].push([a, b, c]);
  }
  return partBuckets;
}

/**
 * Samples clean, unshadowed skin tone directly from landmark cheek & forehead patches.
 */
export function sampleCleanSkinTone(frame) {
  const img = frame?.image;
  const lm = frame?.analysis?.landmarks;
  if (!img || !lm || lm.length < 468) {
    const fb = frame?.analysis?.skinHex || '#be8d6c';
    return { skinHex: fb, sideHex: fb, leftHex: fb, rightHex: fb };
  }
  try {
    const iw = img.naturalWidth || img.width || 640;
    const ih = img.naturalHeight || img.height || 854;
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0, 256, 256);

    const medianRGB = (pts) => {
      if (!pts.length) return null;
      const pick = (ch) => {
        const arr = pts.map((p) => p[ch]).sort((a, b) => a - b);
        return arr[Math.floor(arr.length / 2)];
      };
      return [pick(0), pick(1), pick(2)];
    };

    const samplePtPixels = (idx, radius = 7) => {
      const p = lm[idx];
      if (!p) return [];
      const px = Math.round(clamp(p.x, 0.04, 0.96) * 256);
      const py = Math.round(clamp(p.y, 0.04, 0.96) * 256);
      const x0 = Math.max(0, px - radius), y0 = Math.max(0, py - radius);
      const w = Math.min(256 - x0, radius * 2), h = Math.min(256 - y0, radius * 2);
      const data = ctx.getImageData(x0, y0, w, h).data;
      const pts = [];
      for (let i = 0; i < data.length; i += 4) {
        const rr = data[i], gg = data[i + 1], bb = data[i + 2];
        const lum = rr * 0.299 + gg * 0.587 + bb * 0.114;
        if (lum < 36 || lum > 235) continue;
        // Skip extreme non-skin pixels (hair/shadows/glare/greenish casts)
        if (rr < gg * 0.88 || rr < bb * 0.95) continue;
        pts.push([rr, gg, bb]);
      }
      return pts;
    };

    // Sample BOTH cheeks independently using robust median RGB (ignores glare, pores & shadows!)
    const leftPixels = [
      ...samplePtPixels(117, 7), // left upper cheek
      ...samplePtPixels(50, 7),  // left mid cheek
      ...samplePtPixels(118, 6), // left inner cheek
    ];
    const rightPixels = [
      ...samplePtPixels(346, 7), // right upper cheek
      ...samplePtPixels(280, 7), // right mid cheek
      ...samplePtPixels(347, 6), // right inner cheek
    ];

    const leftRGB = leftPixels.length >= 6 ? medianRGB(leftPixels) : null;
    const rightRGB = rightPixels.length >= 6 ? medianRGB(rightPixels) : null;

    let combinedRGB = null;
    if (leftRGB && rightRGB) {
      // Combine both cheeks equally into ONE clean unified skin tone
      combinedRGB = [0, 1, 2].map((ch) => (leftRGB[ch] + rightRGB[ch]) * 0.5);
    } else if (leftRGB) {
      combinedRGB = leftRGB;
    } else if (rightRGB) {
      combinedRGB = rightRGB;
    } else {
      const fallback = frame.analysis.skinHex || '#be8d6c';
      return { skinHex: fallback, sideHex: fallback, leftHex: fallback, rightHex: fallback };
    }

    const skinHex = rgbToHex(combinedRGB[0], combinedRGB[1], combinedRGB[2]);
    const leftHex = leftRGB ? rgbToHex(leftRGB[0], leftRGB[1], leftRGB[2]) : skinHex;
    const rightHex = rightRGB ? rgbToHex(rightRGB[0], rightRGB[1], rightRGB[2]) : skinHex;
    // Return exact SAME unified cheek color for sideHex/bust/neck/ears (zero seam mismatch!)
    return { skinHex, sideHex: skinHex, leftHex, rightHex, aspect: iw / Math.max(1, ih) };
  } catch {
    const fallback = frame?.analysis?.skinHex || '#be8d6c';
    return { skinHex: fallback, sideHex: fallback, leftHex: fallback, rightHex: fallback };
  }
}

/**
 * Selects the BEST verified frame independently for EVERY facial part!
 */
export function selectBestFramesPerPart(classifiedFrames, partOverrides = null) {
  const valid = classifiedFrames.filter((e) => e.view.valid && e.frame?.image);
  if (!valid.length) return null;

  const bestFront = [...valid].sort((a, b) => Math.abs(a.view.noseOffset) - Math.abs(b.view.noseOffset))[0];
  const negCandidates = valid
    .filter((e) => e.view.isNegSide)
    .sort((a, b) => Math.abs(a.view.noseOffset - 0.34) - Math.abs(b.view.noseOffset - 0.34));
  const posCandidates = valid
    .filter((e) => e.view.isPosSide)
    .sort((a, b) => Math.abs(a.view.noseOffset + 0.34) - Math.abs(b.view.noseOffset + 0.34));

  const pickBest = (scoreFn) => [...valid].sort((a, b) => scoreFn(b) - scoreFn(a))[0];
  const ov = partOverrides || {};

  const forehead = ov.forehead?.frame?.image ? ov.forehead : bestFront;
  const eyeBrowL = ov.eyeBrowL?.frame?.image ? ov.eyeBrowL : pickBest((e) => e.view.eyeOpenLeft - Math.abs(e.view.noseOffset) * 1.1);
  const eyeBrowR = ov.eyeBrowR?.frame?.image ? ov.eyeBrowR : pickBest((e) => e.view.eyeOpenRight - Math.abs(e.view.noseOffset) * 1.1);
  const nose = ov.nose?.frame?.image ? ov.nose : bestFront;
  const mouth = ov.mouth?.frame?.image ? ov.mouth : pickBest((e) => e.view.mouthNeutral - Math.abs(e.view.noseOffset) * 1.4);
  const chin = ov.chin?.frame?.image ? ov.chin : pickBest((e) => 0.8 - Math.abs(e.view.noseOffset) * 1.5 + Math.max(0, (e.frame.analysis.pitch || 0) * 0.01));
  const cheekJawL = ov.cheekJawL?.frame?.image ? ov.cheekJawL : (negCandidates[0] || bestFront);
  const cheekJawR = ov.cheekJawR?.frame?.image ? ov.cheekJawR : (posCandidates[0] || bestFront);
  const sideNeg = ov.cheekJawL?.view?.isNegSide ? ov.cheekJawL : (negCandidates[0] || null);
  const sidePos = ov.cheekJawR?.view?.isPosSide ? ov.cheekJawR : (posCandidates[0] || null);

  return {
    primary: bestFront,
    forehead,
    eyeBrowL,
    eyeBrowR,
    nose,
    mouth,
    chin,
    cheekJawL,
    cheekJawR,
    sideNeg, // Verified viewer-left (-X) cheek/jaw/ear source
    sidePos, // Verified viewer-right (+X) cheek/jaw/ear source
    report: {
      totalValidated: valid.length,
      primaryYaw: bestFront.view.yawEst,
      hasNegSide: Boolean(sideNeg),
      hasPosSide: Boolean(sidePos),
      mouthNeutralPct: Math.round(mouth.view.mouthNeutral * 100),
    },
  };
}

/**
 * Bakes the 1024×1024 Canonical UV Face Texture PART-BY-PART!
 * Every single triangle is drawn from its selected source frame's exact MediaPipe
 * landmark coordinates directly into its fixed canonical OBJ UV coordinates.
 * Result: IMPOSSIBLE for an ear, mouth, eye, or nose to land in the wrong place!
 */
export function bakePartByPartCanonicalFace(classifiedFrames, canonUVs, skinHex = '#be8d6c', partOverrides = null) {
  const picks = selectBestFramesPerPart(classifiedFrames, partOverrides);
  if (!picks || !canonUVs || canonUVs.length < 468 * 2) return null;

  const size = 1024;
  const out = document.createElement('canvas');
  out.width = size;
  out.height = size;
  const ctx = out.getContext('2d');

  // Layer 0: Clean sampled skin-tone foundation covering entire face UV template
  ctx.fillStyle = skinHex;
  ctx.fillRect(0, 0, size, size);

  const partMap = buildCanonicalPartMap(canonUVs, FACE_TRIS);

  // Subtle helper to stamp one part's triangles from a verified frame onto fixed canonical UVs
  const stampPartTris = (entry, triList, alpha = 1.0, filter = 'none') => {
    if (!entry?.frame?.image || !entry.frame.analysis?.landmarks || !triList?.length) return;
    const img = entry.frame.image;
    const lm = entry.frame.analysis.landmarks;
    const sw = img.naturalWidth || img.width || 640;
    const sh = img.naturalHeight || img.height || 854;
    ctx.save();
    ctx.globalAlpha = alpha;
    if (filter !== 'none') ctx.filter = filter;
    for (const [a, b, c] of triList) {
      // Expand destination clip slightly by 0.6px to prevent hairline triangle seams
      drawTexturedTri(
        ctx, img,
        lm[a].x * sw, lm[a].y * sh,
        lm[b].x * sw, lm[b].y * sh,
        lm[c].x * sw, lm[c].y * sh,
        canonUVs[a * 2] * size, canonUVs[a * 2 + 1] * size,
        canonUVs[b * 2] * size, canonUVs[b * 2 + 1] * size,
        canonUVs[c * 2] * size, canonUVs[c * 2 + 1] * size
      );
    }
    ctx.restore();
  };

  // Eye-socket & inner-lip loops (excluded from FACE_TRIS, so must be painted explicitly
  // from real photo landmarks — otherwise eyes show blank Layer 0 skin tone!)
  const EYE_LIP_LOOPS = [
    [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246], // Left eye
    [362, 382, 381, 380, 374, 373, 390, 249, 263, 466, 388, 387, 386, 385, 384, 398], // Right eye
    [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95], // Inner lips
  ];

  const stampLoopFill = (entry, loop) => {
    if (!entry?.frame?.image || !entry.frame.analysis?.landmarks || !loop?.length) return;
    const img = entry.frame.image;
    const lm = entry.frame.analysis.landmarks;
    const sw = img.naturalWidth || img.width || 640;
    const sh = img.naturalHeight || img.height || 854;
    // Centroid in BOTH source photo coords and canonical UV coords (matches cad-head-engine EXTRA_CAPS!)
    let sx = 0, sy = 0, du = 0, dv = 0;
    for (const li of loop) {
      sx += lm[li].x * sw;
      sy += lm[li].y * sh;
      du += canonUVs[li * 2] * size;
      dv += canonUVs[li * 2 + 1] * size;
    }
    sx /= loop.length; sy /= loop.length;
    du /= loop.length; dv /= loop.length;
    ctx.save();
    for (let j = 0; j < loop.length; j++) {
      const a = loop[j];
      const b = loop[(j + 1) % loop.length];
      drawTexturedTri(
        ctx, img,
        sx, sy,
        lm[a].x * sw, lm[a].y * sh,
        lm[b].x * sw, lm[b].y * sh,
        du, dv,
        canonUVs[a * 2] * size, canonUVs[a * 2 + 1] * size,
        canonUVs[b * 2] * size, canonUVs[b * 2 + 1] * size
      );
    }
    ctx.restore();
  };

  // Layer 1: Full neutral primary base pass so transitions between adjacent zones stay seamless
  const allTris = [];
  for (let t = 0; t < FACE_TRIS.length; t += 3) {
    allTris.push([FACE_TRIS[t], FACE_TRIS[t + 1], FACE_TRIS[t + 2]]);
  }
  stampPartTris(picks.primary, allTris, 1.0);
  // Fill real eye openings & inner mouth from best open-eye / neutral-mouth frames!
  stampLoopFill(picks.eyeBrowL || picks.primary, EYE_LIP_LOOPS[0]);
  stampLoopFill(picks.eyeBrowR || picks.primary, EYE_LIP_LOOPS[1]);
  stampLoopFill(picks.mouth || picks.primary, EYE_LIP_LOOPS[2]);

  // Layer 2: Independent anatomical part upgrades (only where source frame beats primary cleanly!)
  if (picks.forehead !== picks.primary) stampPartTris(picks.forehead, partMap.forehead, 0.92);
  if (picks.eyeBrowL !== picks.primary) {
    stampPartTris(picks.eyeBrowL, partMap.eyeBrowL, 0.92);
    stampLoopFill(picks.eyeBrowL, EYE_LIP_LOOPS[0]);
  }
  if (picks.eyeBrowR !== picks.primary) {
    stampPartTris(picks.eyeBrowR, partMap.eyeBrowR, 0.92);
    stampLoopFill(picks.eyeBrowR, EYE_LIP_LOOPS[1]);
  }
  if (picks.nose !== picks.primary) stampPartTris(picks.nose, partMap.nose, 0.96);
  if (picks.mouth !== picks.primary) {
    stampPartTris(picks.mouth, partMap.mouth, 0.95);
    stampLoopFill(picks.mouth, EYE_LIP_LOOPS[2]);
  }
  if (picks.chin !== picks.primary) stampPartTris(picks.chin, partMap.chin, 0.90);

  // Layer 3: Verified side-profile cheek/jaw detail (strictly clipped to its OWN half!)
  if (picks.sideNeg) {
    const sideTris = partMap.cheekJawL.filter(([a, b, c]) => {
      const cu = (canonUVs[a * 2] + canonUVs[b * 2] + canonUVs[c * 2]) / 3;
      return cu < 0.34;
    });
    stampPartTris(picks.sideNeg, sideTris, 0.62);
  }
  if (picks.sidePos) {
    const sideTris = partMap.cheekJawR.filter(([a, b, c]) => {
      const cu = (canonUVs[a * 2] + canonUVs[b * 2] + canonUVs[c * 2]) / 3;
      return cu > 0.66;
    });
    stampPartTris(picks.sidePos, sideTris, 0.62);
  }

  // Layer 3b: Uniform combined-cheek skin tone pass across forehead, cheeks, temples,
  // jawline & chin — strictly protects eyes, eyebrows, lips, nose structure, & dark facial hair!
  try {
    const tRGB = hexToRgb(skinHex);
    const tLum = Math.max(24, tRGB[0] * 0.299 + tRGB[1] * 0.587 + tRGB[2] * 0.114);
    const protC = document.createElement('canvas');
    protC.width = size;
    protC.height = size;
    const pctx = protC.getContext('2d');
    pctx.fillStyle = '#fff'; // white = harmonize to combined cheek skin tone
    pctx.fillRect(0, 0, size, size);

    const drawProtLoop = (loop, fill, blurPx = 10, expand = 1.0) => {
      if (!loop?.length) return;
      let cx = 0, cy = 0;
      for (const li of loop) {
        cx += canonUVs[li * 2] * size;
        cy += canonUVs[li * 2 + 1] * size;
      }
      cx /= loop.length; cy /= loop.length;
      pctx.save();
      pctx.fillStyle = fill;
      pctx.filter = `blur(${blurPx}px)`;
      pctx.beginPath();
      loop.forEach((li, k) => {
        const vx = cx + (canonUVs[li * 2] * size - cx) * expand;
        const vy = cy + (canonUVs[li * 2 + 1] * size - cy) * expand;
        if (k === 0) pctx.moveTo(vx, vy);
        else pctx.lineTo(vx, vy);
      });
      pctx.closePath();
      pctx.fill();
      pctx.restore();
    };

    const EYE_SOCK_L = [33, 246, 161, 160, 159, 158, 157, 173, 133, 155, 154, 153, 145, 144, 163, 7];
    const EYE_SOCK_R = [362, 398, 384, 385, 386, 387, 388, 466, 263, 249, 390, 373, 374, 380, 381, 382];
    const BROW_L = [70, 63, 105, 66, 107, 55, 65, 52, 53, 46];
    const BROW_R = [300, 293, 334, 296, 336, 285, 295, 282, 283, 276];
    const OUTER_LIPS = [61, 185, 40, 39, 37, 0, 267, 269, 270, 409, 291, 375, 321, 405, 314, 17, 84, 181, 91, 146];
    const NOSE_BRIDGE = [168, 193, 122, 196, 3, 51, 45, 44, 1, 274, 275, 281, 248, 419, 351, 417];
    const NOSTRILS = [48, 115, 220, 45, 4, 275, 440, 344, 278, 327, 2, 98];

    // Keep nose bridge gently blended (preserves 3D shape) & nostrils crisp
    drawProtLoop(NOSE_BRIDGE, '#888', 14, 1.05);
    drawProtLoop(NOSTRILS, '#2e2e2e', 10, 1.12);
    // Fully protect real eyes, eyebrows & lips from color flattening
    drawProtLoop(EYE_SOCK_L, '#000', 11, 1.25);
    drawProtLoop(EYE_SOCK_R, '#000', 11, 1.25);
    drawProtLoop(BROW_L, '#000', 9, 1.22);
    drawProtLoop(BROW_R, '#000', 9, 1.22);
    drawProtLoop(OUTER_LIPS, '#000', 9, 1.18);

    const imgData = ctx.getImageData(0, 0, size, size);
    const maskData = pctx.getImageData(0, 0, size, size).data;
    const d = imgData.data;

    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 8) continue;
      const r = d[i], g = d[i + 1], b = d[i + 2];
      const skinUnify = maskData[i] / 255; // 1 = unify to cheek skinHex, 0 = keep feature
      if (skinUnify <= 0.02) continue;

      const lum = r * 0.299 + g * 0.587 + b * 0.114;
      // Preserve dark beard / mustache / lashes / deep hair shadows naturally
      const darkThreshold = tLum * 0.48;
      const darkKeep = lum < darkThreshold ? clamp((darkThreshold - lum) / (tLum * 0.24), 0, 0.85) : 0;
      const w = skinUnify * (1 - darkKeep * 0.65) * 0.96;
      if (w <= 0.01) continue;

      // Keep subtle 12% micro-relief so face stays 3D while matching bust cheek skin identically!
      const newLum = tLum + (lum - tLum) * 0.12;
      const mult = clamp(newLum / tLum, 0.78, 1.12);
      const tr = tRGB[0] * mult;
      const tg = tRGB[1] * mult;
      const tb = tRGB[2] * mult;

      d[i] = Math.round(r + (tr - r) * w);
      d[i + 1] = Math.round(g + (tg - g) * w);
      d[i + 2] = Math.round(b + (tb - b) * w);
    }
    ctx.putImageData(imgData, 0, 0);
  } catch {}

  // Layer 4: Smoothly alpha-feather outer FACE_OVAL so the 3D face melts seamlessly
  // directly into the underlying skin-toned 3D bust with zero hard jaw/cheek edge!
  if (FACE_OVAL?.length >= 12) {
    const mask = document.createElement('canvas');
    mask.width = size;
    mask.height = size;
    const mctx = mask.getContext('2d');
    mctx.fillStyle = '#000';
    mctx.filter = 'blur(48px)';
    mctx.beginPath();
    FACE_OVAL.forEach((idx, k) => {
      const vx = canonUVs[idx * 2] * size;
      const vy = canonUVs[idx * 2 + 1] * size;
      const ox = size * 0.5 + (vx - size * 0.5) * 0.86;
      const oy = size * 0.52 + (vy - size * 0.52) * 0.89;
      if (k === 0) mctx.moveTo(ox, oy);
      else mctx.lineTo(ox, oy);
    });
    mctx.closePath();
    mctx.fill();

    // Inner core reinforcement keeps eyes, nose, lips & mid-cheeks 100% opaque & razor-sharp
    const core = document.createElement('canvas');
    core.width = size;
    core.height = size;
    const cctx = core.getContext('2d');
    cctx.fillStyle = '#000';
    cctx.filter = 'blur(30px)';
    cctx.beginPath();
    FACE_OVAL.forEach((idx, k) => {
      const vx = canonUVs[idx * 2] * size;
      const vy = canonUVs[idx * 2 + 1] * size;
      const ox = size * 0.5 + (vx - size * 0.5) * 0.66;
      const oy = size * 0.52 + (vy - size * 0.52) * 0.70;
      if (k === 0) cctx.moveTo(ox, oy);
      else cctx.lineTo(ox, oy);
    });
    cctx.closePath();
    cctx.fill();

    mctx.filter = 'none';
    mctx.drawImage(core, 0, 0);

    ctx.save();
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(mask, 0, 0);
    ctx.restore();
    return { canvas: out, picks };
  }

  return { canvas: out, picks };
}

/**
 * Extracts & strictly validates Left (-X) and Right (+X) ear textures from side frames.
 * Orientation guarantee: u=1 faces cheek (+Z), u=0 faces outer/back helix (-Z).
 * If an ear is NOT clearly visible or fails skin-likeness validation, returns a clean
 * sculpted skin-tone ear texture — NEVER pastes a mouth/wall/hair onto an ear!
 */
export function buildVerifiedEarTextures(classifiedFrames, skinHex = '#be8d6c', earOverrides = null) {
  const tryExtractSide = (sideKey) => {
    const ovEntry = sideKey === 'neg' ? earOverrides?.leftEar : earOverrides?.rightEar;
    const pool = classifiedFrames
      .filter((e) => e.view.valid && e.frame?.image && (sideKey === 'neg' ? e.view.isNegSide : e.view.isPosSide))
      .filter((e) => Math.abs(e.view.noseOffset) >= 0.20)
      .sort((a, b) => Math.abs(b.view.noseOffset) - Math.abs(a.view.noseOffset));
    const candidates = ovEntry?.frame?.image ? [ovEntry, ...pool.filter((p) => p !== ovEntry)] : pool;

    const targetRGB = hexToRgb(skinHex);
    for (const entry of candidates) {
      const img = entry.frame.image;
      const lm = entry.frame.analysis.landmarks;
      const iw = img.naturalWidth || img.width || 640;
      const ih = img.naturalHeight || img.height || 854;
      const cheek = sideKey === 'neg' ? lm[234] : lm[454];
      const nose = lm[1];
      const top = lm[10];
      const chin = lm[152];
      const faceSpanY = Math.max(0.08, Math.abs(chin.y - top.y)) * ih;
      const dirX = Math.sign(cheek.x - nose.x) || (sideKey === 'neg' ? -1 : 1);

      // Ear center sits just behind the cheek/tragion landmark (never over cheek/mouth!)
      const earW = faceSpanY * 0.28;
      const earH = faceSpanY * 0.44;
      const earCX = cheek.x * iw + dirX * faceSpanY * 0.14;
      const earCY = cheek.y * ih + faceSpanY * 0.03;
      const sx = earCX - earW * 0.5;
      const sy = earCY - earH * 0.5;

      // Reject if ear crop falls outside photo frame
      if (sx < 2 || sy < 2 || sx + earW > iw - 2 || sy + earH > ih - 2) continue;

      const patch = document.createElement('canvas');
      patch.width = 256;
      patch.height = 256;
      const pctx = patch.getContext('2d');

      // Flip horizontally when needed so u=1 ALWAYS faces the cheek (+Z) on the 3D ear!
      pctx.save();
      if (sideKey === 'pos') {
        pctx.translate(256, 0);
        pctx.scale(-1, 1);
      }
      pctx.drawImage(img, sx, sy, earW, earH, 0, 0, 256, 256);
      pctx.restore();

      // Validate BOTH skin likeness AND real ear texture variance (rejects flat beige walls!)
      const data = pctx.getImageData(48, 48, 160, 160).data;
      let skinLike = 0;
      let total = 0;
      let lumSum = 0;
      let lumSq = 0;
      for (let i = 0; i < data.length; i += 16) {
        const r = data[i], g = data[i + 1], b = data[i + 2];
        const lum = r * 0.299 + g * 0.587 + b * 0.114;
        total++;
        lumSum += lum;
        lumSq += lum * lum;
        const dist = Math.hypot(r - targetRGB[0], g - targetRGB[1], b - targetRGB[2]);
        if (lum > 26 && lum < 238 && dist < 96 && r >= b * 0.94) skinLike++;
      }
      const ratio = total ? skinLike / total : 0;
      const meanLum = total ? lumSum / total : 0;
      const stdDev = total ? Math.sqrt(Math.max(0, lumSq / total - meanLum * meanLum)) : 0;
      if (entry !== ovEntry && (ratio < 0.32 || stdDev < 8)) continue;

      // Blend extracted ear smoothly over matching skin-tone base with feathered border
      const finalEar = buildFallbackEarTexture(skinHex);
      const fctx = finalEar.getContext('2d');
      const masked = document.createElement('canvas');
      masked.width = 256;
      masked.height = 256;
      const mctx = masked.getContext('2d');
      mctx.drawImage(patch, 0, 0);
      mctx.globalCompositeOperation = 'destination-in';
      const mg = mctx.createRadialGradient(128, 128, 44, 128, 128, 120);
      mg.addColorStop(0.0, 'rgba(0,0,0,0.92)');
      mg.addColorStop(0.70, 'rgba(0,0,0,0.75)');
      mg.addColorStop(1.0, 'rgba(0,0,0,0)');
      mctx.fillStyle = mg;
      mctx.fillRect(0, 0, 256, 256);

      fctx.drawImage(masked, 0, 0);
      return { canvas: finalEar, verified: true, confidence: Math.round(clamp(ratio * 100, 35, 99)) };
    }
    return { canvas: buildFallbackEarTexture(skinHex), verified: false, confidence: 0 };
  };

  return {
    negEar: tryExtractSide('neg'), // viewer-left (-X)
    posEar: tryExtractSide('pos'), // viewer-right (+X)
  };
}

/**
 * Generates a clean, subtly contoured skin-tone ear texture (safe anatomical default!).
 */
export function buildFallbackEarTexture(skinHex = '#be8d6c') {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  ctx.fillStyle = skinHex;
  ctx.fillRect(0, 0, 256, 256);

  // Soft anatomical concha / antihelix shading so sculpted ear looks realistic
  const g = ctx.createRadialGradient(148, 126, 12, 134, 128, 92);
  g.addColorStop(0.0, 'rgba(30, 14, 6, 0.24)');
  g.addColorStop(0.55, 'rgba(30, 14, 6, 0.08)');
  g.addColorStop(1.0, 'rgba(255, 238, 224, 0.05)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);

  ctx.strokeStyle = 'rgba(25, 12, 5, 0.14)';
  ctx.lineWidth = 10;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(130, 128, 66, Math.PI * 0.55, Math.PI * 1.55);
  ctx.stroke();

  return c;
}

/**
 * Automatically estimates natural hair color & subtle highlights from the front/side
 * photos so Top Crown & Back photos are NOT required!
 */
export function estimateDefaultHairProfile(primaryFrame, sideFrames = [], fallbackHex = '#1e1916') {
  const img = primaryFrame?.image;
  const lm = primaryFrame?.analysis?.landmarks;
  let hairHex = fallbackHex;
  let source = 'fallback';

  if (img) {
    try {
      // Method 1: Local hair_segmenter.tflite pixel mask (most accurate!)
      const seg = segmentHairMask(img);
      const iw = img.naturalWidth || img.width || 640;
      const ih = img.naturalHeight || img.height || 854;
      const tmp = document.createElement('canvas');
      tmp.width = 128;
      tmp.height = 128;
      const tctx = tmp.getContext('2d');
      tctx.drawImage(img, 0, 0, 128, 128);
      const px = tctx.getImageData(0, 0, 128, 128).data;

      if (seg && seg.mask?.length) {
        let r = 0, g = 0, b = 0, cnt = 0;
        for (let y = 0; y < 128; y++) {
          const my = Math.min(seg.height - 1, Math.floor((y / 128) * seg.height));
          for (let x = 0; x < 128; x++) {
            const mx = Math.min(seg.width - 1, Math.floor((x / 128) * seg.width));
            if (seg.mask[my * seg.width + mx] !== 1) continue;
            const i = (y * 128 + x) * 4;
            const rr = px[i], gg = px[i + 1], bb = px[i + 2];
            const lum = rr * 0.299 + gg * 0.587 + bb * 0.114;
            if (lum < 8 || lum > 220) continue;
            r += rr; g += gg; b += bb; cnt++;
          }
        }
        if (cnt >= 18) {
          hairHex = rgbToHex(r / cnt, g / cnt, b / cnt);
          source = 'hair-segmenter';
        }
      }

      // Method 2: Sample dark band just above forehead landmark lm[10] if segmenter had too few pixels
      if (source === 'fallback' && lm?.length >= 468) {
        const fx = clamp(lm[10].x, 0.2, 0.8);
        const fTop = clamp(lm[10].y - Math.abs(lm[152].y - lm[10].y) * 0.18, 0.02, 0.45);
        const x0 = Math.max(4, Math.round((fx - 0.10) * 128));
        const x1 = Math.min(124, Math.round((fx + 0.10) * 128));
        const y0 = Math.max(2, Math.round((fTop - 0.09) * 128));
        const y1 = Math.min(124, Math.round((fTop + 0.02) * 128));
        const samples = [];
        for (let y = y0; y <= y1; y++) {
          for (let x = x0; x <= x1; x++) {
            const i = (y * 128 + x) * 4;
            const rr = px[i], gg = px[i + 1], bb = px[i + 2];
            const lum = rr * 0.299 + gg * 0.587 + bb * 0.114;
            if (lum > 6 && lum < 160) samples.push({ rr, gg, bb, lum });
          }
        }
        if (samples.length >= 12) {
          // Use darkest 45% of pixels above forehead to avoid bright wall/background
          samples.sort((a, b) => a.lum - b.lum);
          const keep = samples.slice(0, Math.max(6, Math.floor(samples.length * 0.45)));
          const r = keep.reduce((s, p) => s + p.rr, 0) / keep.length;
          const g = keep.reduce((s, p) => s + p.gg, 0) / keep.length;
          const b = keep.reduce((s, p) => s + p.bb, 0) / keep.length;
          hairHex = rgbToHex(r, g, b);
          source = 'forehead-sample';
        }
      }
      // Side frames refinement if still fallback
      if (source === 'fallback' && sideFrames.length) {
        const s = sideFrames[0]?.frame?.analysis?.naturalHairHex;
        if (s) { hairHex = s; source = 'side-sample'; }
      }
      void iw; void ih;
    } catch {}
  }

  return {
    hairHex,
    rootHex: shiftHex(hairHex, -12),
    highlightHex: shiftHex(hairHex, 24),
    source,
    autoEstimated: true,
  };
}

/**
 * Sanity-checks optional back/top hair photos so a selfie or blank wall
 * never gets stamped onto the back or crown of the 3D head!
 */
export function validateOptionalHairPhoto(frame) {
  const img = frame?.image;
  if (!img) return false;
  // If MediaPipe detected a strong front face inside a "back"/"top" slot, reject it!
  if (frame.analysis?.landmarks?.length >= 468 && Math.abs(frame.analysis?.yaw || 0) < 55) {
    return false;
  }
  try {
    const c = document.createElement('canvas');
    c.width = 32;
    c.height = 32;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0, 32, 32);
    const d = ctx.getImageData(0, 0, 32, 32).data;
    let sum = 0, sq = 0, n = 0;
    for (let i = 0; i < d.length; i += 4) {
      const lum = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
      sum += lum; sq += lum * lum; n++;
    }
    const mean = sum / Math.max(1, n);
    const std = Math.sqrt(Math.max(0, sq / Math.max(1, n) - mean * mean));
    // Reject nearly blank/solid wall or pure black/white photos
    return mean > 10 && mean < 238 && std > 6;
  } catch {
    return false;
  }
}

/**
 * Classifies a frame into an angle bucket so video extraction ALWAYS keeps the
 * sharpest best frame from EVERY angle (front, 45°, side/ears, up/down) rather
 * than dropping softer side-profile ear shots!
 */
export function classifyVideoAngleBucket(view, analysis = {}) {
  if (!view?.valid) return 'other';
  const pitch = Number(analysis.pitch) || 0;
  if (view.noseOffset >= 0.30) return 'leftSide';
  if (view.noseOffset <= -0.30) return 'rightSide';
  if (view.isNegSide) return 'left45';
  if (view.isPosSide) return 'right45';
  if (pitch >= 10) return 'up';
  if (pitch <= -10) return 'down';
  return 'front';
}

/**
 * Measures real per-part anatomical sizes & aspect ratios from MediaPipe 478 landmarks
 * so the 3D dummy head morphs individual eyes, nose, and mouth proportions to match!
 */
export function measurePartProportions(landmarks) {
  if (!landmarks || landmarks.length < 468) return null;
  const dist = (a, b) => Math.hypot(
    (landmarks[a]?.x || 0) - (landmarks[b]?.x || 0),
    (landmarks[a]?.y || 0) - (landmarks[b]?.y || 0)
  );
  const faceW = Math.max(0.04, dist(234, 454));
  const faceH = Math.max(0.06, dist(10, 152));

  const eyeCenterLX = (landmarks[33].x + landmarks[133].x) * 0.5;
  const eyeCenterLY = (landmarks[33].y + landmarks[133].y) * 0.5;
  const eyeCenterRX = (landmarks[362].x + landmarks[263].x) * 0.5;
  const eyeCenterRY = (landmarks[362].y + landmarks[263].y) * 0.5;
  const eyeSpacing = Math.hypot(eyeCenterRX - eyeCenterLX, eyeCenterRY - eyeCenterLY);

  const eyeWL = Math.max(0.01, dist(33, 133));
  const eyeWR = Math.max(0.01, dist(362, 263));
  const eyeHL = dist(159, 145);
  const eyeHR = dist(386, 374);
  const eyeAspect = ((eyeHL / eyeWL) + (eyeHR / eyeWR)) * 0.5;

  const noseW = Math.max(0.01, dist(129, 358));
  const noseH = Math.max(0.01, dist(168, 2));
  const mouthW = Math.max(0.01, dist(61, 291));
  const mouthH = Math.max(0.005, dist(0, 17));

  return {
    eyeSpacingRatio: Number(clamp(eyeSpacing / faceW, 0.30, 0.58).toFixed(3)),
    eyeWidthRatio: Number(clamp(((eyeWL + eyeWR) * 0.5) / faceW, 0.14, 0.30).toFixed(3)),
    eyeAspect: Number(clamp(eyeAspect, 0.16, 0.55).toFixed(3)),
    noseWidthRatio: Number(clamp(noseW / faceW, 0.16, 0.36).toFixed(3)),
    noseLengthRatio: Number(clamp(noseH / faceH, 0.24, 0.44).toFixed(3)),
    mouthWidthRatio: Number(clamp(mouthW / faceW, 0.28, 0.54).toFixed(3)),
    lipAspect: Number(clamp(mouthH / mouthW, 0.18, 0.62).toFixed(3)),
  };
}

/**
 * Scores each of the 10 anatomical body parts [0..100] for a live camera frame.
 * Returns only parts clearly visible at the current head angle so continuous
 * live scanning NEVER overwrites a sharp eye/nose/lip/ear with a blurry or bad-angle frame!
 */
export function scoreLivePartCandidates(view, analysis = {}, sharpness = 12) {
  if (!view?.valid) return {};
  const sharpN = clamp((Number(sharpness) || 10) / 22, 0.25, 1.0);
  const absOff = Math.abs(view.noseOffset || 0);
  const pitch = Number(analysis.pitch) || 0;
  const pitchOk = clamp(1 - Math.abs(pitch) / 38, 0.2, 1.0);
  const frontness = clamp(1 - absOff * 2.8, 0, 1);

  const scores = {};
  if (absOff <= 0.24) {
    scores.forehead = Math.round(100 * sharpN * (0.55 + frontness * 0.45) * pitchOk);
    scores.nose = Math.round(100 * sharpN * (0.35 + frontness * 0.65) * pitchOk);
    scores.mouth = Math.round(100 * sharpN * (0.30 + frontness * 0.45 + (view.mouthNeutral || 0.5) * 0.25));
    scores.chin = Math.round(100 * sharpN * (0.45 + frontness * 0.40 + clamp(pitch / 22, 0, 0.15)));
  }
  if (view.noseOffset >= -0.22 && view.noseOffset <= 0.30) {
    scores.eyeBrowL = Math.round(100 * sharpN * (0.25 + frontness * 0.35 + (view.eyeOpenLeft || 0.5) * 0.40));
  }
  if (view.noseOffset <= 0.22 && view.noseOffset >= -0.30) {
    scores.eyeBrowR = Math.round(100 * sharpN * (0.25 + frontness * 0.35 + (view.eyeOpenRight || 0.5) * 0.40));
  }
  if (view.isNegSide) {
    const sideFit = clamp(1 - Math.abs(view.noseOffset - 0.32) * 2.5, 0.3, 1.0);
    scores.cheekJawL = Math.round(100 * sharpN * sideFit);
    if (view.noseOffset >= 0.22) scores.leftEar = Math.round(100 * sharpN * sideFit);
  }
  if (view.isPosSide) {
    const sideFit = clamp(1 - Math.abs(view.noseOffset + 0.32) * 2.5, 0.3, 1.0);
    scores.cheekJawR = Math.round(100 * sharpN * sideFit);
    if (view.noseOffset <= -0.22) scores.rightEar = Math.round(100 * sharpN * sideFit);
  }
  if (view.isUp) {
    scores.forehead = Math.max(scores.forehead || 0, Math.round(92 * sharpN * (0.65 + frontness * 0.35)));
  }
  if (view.isDown) {
    scores.chin = Math.max(scores.chin || 0, Math.round(92 * sharpN * (0.65 + frontness * 0.35)));
  }
  if (view.isFront) {
    // Allow front frame to seed cheeks softly until a true side profile arrives
    scores.cheekJawL = Math.max(scores.cheekJawL || 0, Math.round(45 * sharpN * frontness));
    scores.cheekJawR = Math.max(scores.cheekJawR || 0, Math.round(45 * sharpN * frontness));
  }
  return scores;
}

const PART_LABELS = {
  forehead:  { en: 'Forehead',    hi: 'माथा' },
  eyeBrowL:  { en: 'Left Eye',    hi: 'बाईं आँख' },
  eyeBrowR:  { en: 'Right Eye',   hi: 'दाईं आँख' },
  nose:      { en: 'Nose',        hi: 'नाक' },
  mouth:     { en: 'Lips',        hi: 'होंठ' },
  cheekJawL: { en: 'Left Cheek',  hi: 'बायाँ गाल' },
  cheekJawR: { en: 'Right Cheek', hi: 'दायाँ गाल' },
  chin:      { en: 'Chin',        hi: 'चिन' },
  leftEar:   { en: 'Left Ear',    hi: 'बायाँ कान' },
  rightEar:  { en: 'Right Ear',   hi: 'दायाँ कान' },
};

/**
 * Unified photo validator & part-detector for the 3D Attach popup.
 * Rejects dark/overexposed, blurry, blank, or non-face images cleanly and returns
 * cropped 72×72 previews + confidence scores for every usable part found!
 */
export function analyzePhotoFor3DAttach(imageEl, analysis = {}, sharpness = 12, existingScores = {}) {
  if (!imageEl) {
    return { valid: false, side: 'invalid', reasonEn: 'Photo could not be read.', reasonHi: 'फोटो पढ़ी नहीं जा सकी।', candidates: [] };
  }

  // 1. Check basic exposure/brightness (rejects black lens cover / blown-out white flash)
  try {
    const tc = document.createElement('canvas');
    tc.width = 48; tc.height = 48;
    const tctx = tc.getContext('2d');
    tctx.drawImage(imageEl, 0, 0, 48, 48);
    const px = tctx.getImageData(0, 0, 48, 48).data;
    let sum = 0;
    for (let i = 0; i < px.length; i += 4) sum += px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114;
    const mean = sum / (px.length / 4);
    if (mean < 22) {
      return { valid: false, side: 'invalid', reasonEn: 'Photo is too dark — invalid.', reasonHi: 'फोटो बहुत अंधेरी है — इनवैलिड।', candidates: [] };
    }
    if (mean > 240) {
      return { valid: false, side: 'invalid', reasonEn: 'Photo is overexposed/white — invalid.', reasonHi: 'फोटो बहुत ज़्यादा सफ़ेद/ओवरएक्सपोज़्ड है — इनवैलिड।', candidates: [] };
    }
  } catch {}

  // 2. Check sharpness / blur
  const sharpVal = Number(sharpness) || 0;
  if (sharpVal > 0 && sharpVal < 5.5) {
    return { valid: false, side: 'invalid', reasonEn: 'Photo is blurry/shaky — invalid.', reasonHi: 'फोटो धुंधली/हिली हुई है — इनवैलिड।', candidates: [] };
  }

  // 3. Landmark geometry & view classification
  const lm = analysis?.landmarks;
  const view = classifyFaceView(lm, analysis);
  if (!view.valid) {
    // Allow genuine hair/crown-only photos when no face is visible
    if (validateOptionalHairPhoto({ image: imageEl, analysis })) {
      return {
        valid: true,
        side: 'up',
        view,
        viewLabelEn: 'Top / Hair Crown',
        viewLabelHi: 'ऊपर / हेयर क्राउन',
        yawEst: 0,
        pitchEst: 55,
        sharpness: Math.round(sharpVal),
        candidates: [{
          id: 'hairCrown',
          labelEn: 'Hair / Crown',
          labelHi: 'बाल / क्राउन',
          score: 78,
          prevScore: 0,
          isBetter: true,
          isHair: true,
          dataUrl: cropRectDataUrl(imageEl, 0.20, 0.15, 0.80, 0.75),
        }],
      };
    }
    return {
      valid: false,
      side: 'invalid',
      view,
      reasonEn: !lm?.length ? 'No face detected — photo is invalid.' : 'Face is too small or cut off — photo is invalid.',
      reasonHi: !lm?.length ? 'चेहरा नहीं मिला — फोटो इनवैलिड है।' : 'चेहरा बहुत छोटा या कटा हुआ है — फोटो इनवैलिड है।',
      candidates: [],
    };
  }

  // 4. Score & crop real 72×72 thumbnails of each detected part
  const scores = scoreLivePartCandidates(view, analysis, sharpVal || 14);
  const iw = imageEl.naturalWidth || imageEl.width || 640;
  const ih = imageEl.naturalHeight || imageEl.height || 854;
  const cropLmBox = (indices, pad = 0.03) => {
    let x0 = 1, y0 = 1, x1 = 0, y1 = 0;
    for (const idx of indices) {
      const p = lm[idx];
      if (!p) continue;
      x0 = Math.min(x0, p.x); y0 = Math.min(y0, p.y);
      x1 = Math.max(x1, p.x); y1 = Math.max(y1, p.y);
    }
    if (x1 <= x0 || y1 <= y0) return cropRectDataUrl(imageEl, 0.2, 0.2, 0.8, 0.8);
    return cropRectDataUrl(imageEl, x0 - pad, y0 - pad, x1 + pad, y1 + pad);
  };
  const cropEarThumb = (sideKey) => {
    const cheek = sideKey === 'neg' ? lm[234] : lm[454];
    const nose = lm[1];
    const faceSpanY = Math.max(0.08, Math.abs(lm[152].y - lm[10].y));
    const dirX = Math.sign(cheek.x - nose.x) || (sideKey === 'neg' ? -1 : 1);
    const cx = cheek.x + dirX * faceSpanY * 0.14 * (ih / Math.max(1, iw));
    const cy = cheek.y + faceSpanY * 0.03;
    const hw = faceSpanY * 0.16 * (ih / Math.max(1, iw));
    const hh = faceSpanY * 0.24;
    return cropRectDataUrl(imageEl, cx - hw, cy - hh, cx + hw, cy + hh);
  };

  const partBoxMap = {
    forehead:  () => cropLmBox([10, 67, 109, 338, 297, 70, 300], 0.035),
    eyeBrowL:  () => cropLmBox([33, 133, 159, 145, 70, 107], 0.03),
    eyeBrowR:  () => cropLmBox([362, 263, 386, 374, 300, 336], 0.03),
    nose:      () => cropLmBox([168, 1, 2, 48, 278, 129, 358], 0.035),
    mouth:     () => cropLmBox([61, 291, 0, 17, 13, 14], 0.035),
    cheekJawL: () => cropLmBox([234, 127, 132, 172, 50, 117], 0.03),
    cheekJawR: () => cropLmBox([454, 356, 361, 397, 280, 346], 0.03),
    chin:      () => cropLmBox([152, 148, 377, 175, 17], 0.04),
    leftEar:   () => cropEarThumb('neg'),
    rightEar:  () => cropEarThumb('pos'),
  };

  const candidates = Object.entries(scores)
    .filter(([, sc]) => sc >= 35)
    .sort((a, b) => b[1] - a[1])
    .map(([id, score]) => {
      const prevScore = Number(existingScores?.[id]) || 0;
      const lbl = PART_LABELS[id] || { en: id, hi: id };
      return {
        id,
        labelEn: lbl.en,
        labelHi: lbl.hi,
        score,
        prevScore,
        isBetter: prevScore === 0 || score >= prevScore + 2,
        isEar: id === 'leftEar' || id === 'rightEar',
        dataUrl: partBoxMap[id] ? partBoxMap[id]() : '',
      };
    });

  if (!candidates.length) {
    return {
      valid: false,
      side: 'invalid',
      view,
      reasonEn: 'No usable face part found in this photo.',
      reasonHi: 'इस फोटो में कोई सही फेस पार्ट नहीं मिला।',
      candidates: [],
    };
  }

  return {
    valid: true,
    side: view.side,
    view,
    viewLabelEn: view.viewLabelEn,
    viewLabelHi: view.viewLabelHi,
    yawEst: view.yawEst,
    pitchEst: view.pitchEst,
    sharpness: Math.round(sharpVal),
    candidates,
  };
}

function cropRectDataUrl(img, x0, y0, x1, y1) {
  try {
    const iw = img.naturalWidth || img.width || 640;
    const ih = img.naturalHeight || img.height || 854;
    const sx = clamp(x0, 0, 0.96) * iw;
    const sy = clamp(y0, 0, 0.96) * ih;
    const sw = Math.max(12, (clamp(x1, 0.04, 1) - clamp(x0, 0, 0.96)) * iw);
    const sh = Math.max(12, (clamp(y1, 0.04, 1) - clamp(y0, 0, 0.96)) * ih);
    const c = document.createElement('canvas');
    c.width = 72; c.height = 72;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, 72, 72);
    return c.toDataURL('image/jpeg', 0.82);
  } catch {
    return '';
  }
}

/**
 * Generates crisp 72×72 thumbnail previews for every anatomical part pasted onto
 * the 3D dummy head so the user can see live in real time exactly which pixels
 * came from their video/photos for each body part!
 */
export function extractPartPreviews(picks, earTextures, canonFaceCanvas, skinHex = '#be8d6c', hairProfile = null, partMetrics = null) {
  const cropUV = (srcCanvas, u0, v0, u1, v1) => {
    if (!srcCanvas) return '';
    try {
      const c = document.createElement('canvas');
      c.width = 72;
      c.height = 72;
      const ctx = c.getContext('2d');
      ctx.fillStyle = skinHex;
      ctx.fillRect(0, 0, 72, 72);
      const sw = srcCanvas.width || 1024;
      const sh = srcCanvas.height || 1024;
      const sx = Math.max(0, u0 * sw);
      const sy = Math.max(0, v0 * sh);
      const cw = Math.max(16, (u1 - u0) * sw);
      const ch = Math.max(16, (v1 - v0) * sh);
      ctx.drawImage(srcCanvas, sx, sy, cw, ch, 0, 0, 72, 72);
      return c.toDataURL('image/jpeg', 0.82);
    } catch {
      return '';
    }
  };

  const fIdx = (entry) => {
    const n = entry?.frame?.frameIdx;
    return typeof n === 'number' ? `#${n + 1}` : 'Photo';
  };
  const pct = (v) => (typeof v === 'number' ? `${Math.round(v * 100)}%` : '');

  const parts = [
    { id: 'forehead', label: 'Forehead', status: picks?.forehead ? 'locked' : 'base', source: fIdx(picks?.forehead), dataUrl: cropUV(canonFaceCanvas, 0.24, 0.08, 0.76, 0.30) },
    { id: 'eyeBrowL', label: 'L Eye', status: picks?.eyeBrowL ? 'locked' : 'base', source: partMetrics ? `W:${pct(partMetrics.eyeWidthRatio)}` : fIdx(picks?.eyeBrowL), dataUrl: cropUV(canonFaceCanvas, 0.16, 0.28, 0.48, 0.48) },
    { id: 'eyeBrowR', label: 'R Eye', status: picks?.eyeBrowR ? 'locked' : 'base', source: partMetrics ? `AR:${partMetrics.eyeAspect.toFixed(2)}` : fIdx(picks?.eyeBrowR), dataUrl: cropUV(canonFaceCanvas, 0.52, 0.28, 0.84, 0.48) },
    { id: 'nose', label: 'Nose', status: picks?.nose ? 'locked' : 'base', source: partMetrics ? `W:${pct(partMetrics.noseWidthRatio)}` : fIdx(picks?.nose), dataUrl: cropUV(canonFaceCanvas, 0.36, 0.34, 0.64, 0.64) },
    { id: 'mouth', label: 'Lips', status: picks?.mouth ? 'locked' : 'base', source: partMetrics ? `W:${pct(partMetrics.mouthWidthRatio)}` : fIdx(picks?.mouth), dataUrl: cropUV(canonFaceCanvas, 0.30, 0.60, 0.70, 0.82) },
    { id: 'cheekJawL', label: 'L Cheek', status: picks?.sideNeg ? 'locked' : (picks?.primary ? 'front' : 'base'), source: fIdx(picks?.sideNeg || picks?.primary), dataUrl: cropUV(canonFaceCanvas, 0.04, 0.44, 0.38, 0.76) },
    { id: 'cheekJawR', label: 'R Cheek', status: picks?.sidePos ? 'locked' : (picks?.primary ? 'front' : 'base'), source: fIdx(picks?.sidePos || picks?.primary), dataUrl: cropUV(canonFaceCanvas, 0.62, 0.44, 0.96, 0.76) },
    { id: 'chin', label: 'Chin', status: picks?.chin ? 'locked' : 'base', source: fIdx(picks?.chin), dataUrl: cropUV(canonFaceCanvas, 0.30, 0.74, 0.70, 0.96) },
    {
      id: 'leftEar',
      label: 'L Ear',
      status: earTextures?.negEar?.verified ? 'locked' : 'base',
      source: earTextures?.negEar?.verified ? `${earTextures.negEar.confidence}%` : '3D Base',
      dataUrl: cropUV(earTextures?.negEar?.canvas, 0.05, 0.05, 0.95, 0.95),
    },
    {
      id: 'rightEar',
      label: 'R Ear',
      status: earTextures?.posEar?.verified ? 'locked' : 'base',
      source: earTextures?.posEar?.verified ? `${earTextures.posEar.confidence}%` : '3D Base',
      dataUrl: cropUV(earTextures?.posEar?.canvas, 0.05, 0.05, 0.95, 0.95),
    },
  ];

  return {
    parts,
    skinHex,
    hairHex: hairProfile?.hairHex || '#1e1916',
    hairSource: hairProfile?.source || 'auto',
    metrics: partMetrics || null,
  };
}

/* ---------- Small Drawing & Color Helpers ---------- */
function drawTexturedTri(ctx, img, sx0, sy0, sx1, sy1, sx2, sy2, dx0, dy0, dx1, dy1, dx2, dy2) {
  const denom = (sx1 - sx0) * (sy2 - sy0) - (sx2 - sx0) * (sy1 - sy0);
  if (Math.abs(denom) < 1e-4) return;

  // Slightly expand triangle clip outward by ~0.7px around centroid to prevent subpixel cracks
  const cx = (dx0 + dx1 + dx2) / 3;
  const cy = (dy0 + dy1 + dy2) / 3;
  const grow = (px, py) => {
    const vx = px - cx, vy = py - cy;
    const l = Math.hypot(vx, vy) || 1;
    return [px + (vx / l) * 0.7, py + (vy / l) * 0.7];
  };
  const [gx0, gy0] = grow(dx0, dy0);
  const [gx1, gy1] = grow(dx1, dy1);
  const [gx2, gy2] = grow(dx2, dy2);

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(gx0, gy0);
  ctx.lineTo(gx1, gy1);
  ctx.lineTo(gx2, gy2);
  ctx.closePath();
  ctx.clip();

  const a = ((dx1 - dx0) * (sy2 - sy0) - (dx2 - dx0) * (sy1 - sy0)) / denom;
  const b = ((dy1 - dy0) * (sy2 - sy0) - (dy2 - dy0) * (sy1 - sy0)) / denom;
  const c = ((dx2 - dx0) * (sx1 - sx0) - (dx1 - dx0) * (sx2 - sx0)) / denom;
  const d = ((dy2 - dy0) * (sx1 - sx0) - (dy1 - dy0) * (sx2 - sx0)) / denom;
  const e = dx0 - a * sx0 - c * sy0;
  const f = dy0 - b * sx0 - d * sy0;
  ctx.transform(a, b, c, d, e, f);
  ctx.drawImage(img, 0, 0);
  ctx.restore();
}

function clamp(v, lo, hi) { return Math.max(lo, Math.min(hi, v)); }
function rgbToHex(r, g, b) {
  const h = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`;
}
function hexToRgb(hex) {
  const clean = (hex || '#be8d6c').replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16) || 190,
    parseInt(clean.slice(2, 4), 16) || 141,
    parseInt(clean.slice(4, 6), 16) || 108,
  ];
}
function shiftHex(hex, delta) {
  const [r, g, b] = hexToRgb(hex);
  return rgbToHex(r + delta, g + delta, b + delta);
}
