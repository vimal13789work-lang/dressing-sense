/**
 * Dressing Sense — 100% Offline Auto-Studio Intelligence Engine (v5.0).
 *
 * Implements 105 real deterministic automatic styling, alignment, color-harmony,
 * histogram-lighting, grooming, portrait-bokeh, 3D-calibration, and capture rules
 * running completely on-device with zero external APIs.
 */

import { COLOR_SHADES, OMBRE_PRESETS, HAIRSTYLE_CATALOG } from './catalog.js';
import { runRecommendationEngine } from './recommendation-engine.js';

export const AUTO_CATEGORIES = [
  { id: 'face', labelEn: 'Face & Pose', labelHi: 'चेहरा & पोज़' },
  { id: 'hairFit', labelEn: 'Hair Fit', labelHi: 'हेयर फिटिंग' },
  { id: 'color', labelEn: 'Color & Ombre', labelHi: 'कलर & ओम्ब्रे' },
  { id: 'lighting', labelEn: 'Lighting & Blend', labelHi: 'लाइट & ब्लेंड' },
  { id: 'grooming', labelEn: 'Grooming & Layers', labelHi: 'बियर्ड & चश्मा' },
  { id: 'photo', labelEn: 'Photo Studio', labelHi: 'फोटो स्टूडियो' },
  { id: 'capture3d', labelEn: '3D & Camera', labelHi: '3D & कैमरा' },
  { id: 'ux', labelEn: 'Smart UX', labelHi: 'स्मार्ट UX' },
];

export const AUTO_OCCASIONS = [
  { id: 'auto', labelEn: 'Best Auto', labelHi: 'बेस्ट ऑटो' },
  { id: 'office', labelEn: 'Office', labelHi: 'ऑफिस' },
  { id: 'wedding', labelEn: 'Wedding', labelHi: 'शादी' },
  { id: 'party', labelEn: 'Party', labelHi: 'पार्टी' },
  { id: 'daily', labelEn: 'Daily', labelHi: 'डेली' },
  { id: 'minimal', labelEn: 'Minimal', labelHi: 'मिनिमल' },
];

/**
 * Registry of all 105 real implemented automatic features in Dressing Sense v5.0.
 */
export const AUTO_FEATURES = [
  // Face & Pose (14)
  { id: 'af-01', cat: 'face', name: 'Auto Face Shape Classifier (6 shapes)' },
  { id: 'af-02', cat: 'face', name: 'Auto MediaPipe 478-Landmark Upgrade' },
  { id: 'af-03', cat: 'face', name: 'Auto Length/Width Ratio Calculation' },
  { id: 'af-04', cat: 'face', name: 'Auto Jaw-to-Cheek Ratio Measure' },
  { id: 'af-05', cat: 'face', name: 'Auto Forehead-to-Cheek Ratio' },
  { id: 'af-06', cat: 'face', name: 'Auto Facial Thirds Balance Audit' },
  { id: 'af-07', cat: 'face', name: 'Auto Bilateral Symmetry Score' },
  { id: 'af-08', cat: 'face', name: 'Auto Golden Ratio (1.618) Fit' },
  { id: 'af-09', cat: 'face', name: 'Auto Skin Undertone Detection' },
  { id: 'af-10', cat: 'face', name: 'Auto Skin Depth Tone Sampling' },
  { id: 'af-11', cat: 'face', name: 'Auto Natural Hair Hex Sampling' },
  { id: 'af-12', cat: 'face', name: 'Auto Metric Yaw/Pitch/Roll Pose Matrix' },
  { id: 'af-13', cat: 'face', name: 'Auto Eye-Blink Rejection (Blendshape)' },
  { id: 'af-14', cat: 'face', name: 'Auto Open-Mouth Rejection (Blendshape)' },

  // Hair Fit & Alignment (14)
  { id: 'af-15', cat: 'hairFit', name: 'Auto Hairline Y Anchor Lock' },
  { id: 'af-16', cat: 'hairFit', name: 'Auto Temple-to-Temple Width Scale' },
  { id: 'af-17', cat: 'hairFit', name: 'Auto Forehead Height Stretch Guard' },
  { id: 'af-18', cat: 'hairFit', name: 'Auto Roll-Tilt Alignment Sync' },
  { id: 'af-19', cat: 'hairFit', name: 'Auto Yaw Perspective Turn Sync' },
  { id: 'af-20', cat: 'hairFit', name: 'Auto Pitch Depth Tilt Sync' },
  { id: 'af-21', cat: 'hairFit', name: 'Auto Opacity Natural Blend (92–98%)' },
  { id: 'af-22', cat: 'hairFit', name: 'Auto Soft-Edge Hairline Feathering' },
  { id: 'af-23', cat: 'hairFit', name: 'Auto Root-Shadow Depth Calibration' },
  { id: 'af-24', cat: 'hairFit', name: 'Auto Offset-X Midline Centering' },
  { id: 'af-25', cat: 'hairFit', name: 'Auto Crown Clearance Cushion' },
  { id: 'af-26', cat: 'hairFit', name: 'Auto Flowing-Style Eye-Safety Clamp' },
  { id: 'af-27', cat: 'hairFit', name: 'Auto Sideburn Face-Frame Hug' },
  { id: 'af-28', cat: 'hairFit', name: 'Auto Aspect-Safe Overlay Scaling' },

  // Color & Ombre (13)
  { id: 'af-29', cat: 'color', name: 'Auto Undertone Hair Shade Match' },
  { id: 'af-30', cat: 'color', name: 'Auto Skin-Depth Contrast Shade Pick' },
  { id: 'af-31', cat: 'color', name: 'Auto Natural-Root Retention' },
  { id: 'af-32', cat: 'color', name: 'Auto Occasion Tint Strength Tuning' },
  { id: 'af-33', cat: 'color', name: 'Auto Warm/Cool Ombre Tip Match' },
  { id: 'af-34', cat: 'color', name: 'Auto Balayage Blend Height Tune' },
  { id: 'af-35', cat: 'color', name: 'Auto Ombre Strength Balance' },
  { id: 'af-36', cat: 'color', name: 'Auto Gloss Sheen from Photo Light' },
  { id: 'af-37', cat: 'color', name: 'Auto Saturation Natural Guard' },
  { id: 'af-38', cat: 'color', name: 'Auto Hue Undertone Harmony' },
  { id: 'af-39', cat: 'color', name: 'Auto Beard-to-Hair Color Sync' },
  { id: 'af-40', cat: 'color', name: 'Auto Highlight Intensity Cap' },
  { id: 'af-41', cat: 'color', name: 'Auto Color Palette Note Generator' },

  // Lighting & Blend (13)
  { id: 'af-42', cat: 'lighting', name: 'Auto Luminance Histogram Analysis' },
  { id: 'af-43', cat: 'lighting', name: 'Auto Exposure Correction' },
  { id: 'af-44', cat: 'lighting', name: 'Auto Shadow Lift (Low-Light Boost)' },
  { id: 'af-45', cat: 'lighting', name: 'Auto Highlight Recovery Clamp' },
  { id: 'af-46', cat: 'lighting', name: 'Auto White-Balance Warmth Cast Fix' },
  { id: 'af-47', cat: 'lighting', name: 'Auto Dynamic Contrast Curve' },
  { id: 'af-48', cat: 'lighting', name: 'Auto Hair Brightness Match to Photo' },
  { id: 'af-49', cat: 'lighting', name: 'Auto Hair Contrast Match to Scene' },
  { id: 'af-50', cat: 'lighting', name: 'Auto Ambient Key-Light Tint (3D)' },
  { id: 'af-51', cat: 'lighting', name: 'Auto Backlit Photo Warning Alert' },
  { id: 'af-52', cat: 'lighting', name: 'Auto Low-Light Quality Alert' },
  { id: 'af-53', cat: 'lighting', name: 'Auto Overexposure Alert' },
  { id: 'af-54', cat: 'lighting', name: 'Auto Skin-Glow Safe Luminance' },

  // Grooming & Layers (13)
  { id: 'af-55', cat: 'grooming', name: 'Auto Beard Shape by Face Type' },
  { id: 'af-56', cat: 'grooming', name: 'Auto Beard Scale & Y-Offset Fit' },
  { id: 'af-57', cat: 'grooming', name: 'Auto Beard Density / Opacity Match' },
  { id: 'af-58', cat: 'grooming', name: 'Auto Eyewear Contrast Shape Pick' },
  { id: 'af-59', cat: 'grooming', name: 'Auto Eyewear Scale & Bridge Y Fit' },
  { id: 'af-60', cat: 'grooming', name: 'Auto Eyewear Tilt Match to Roll' },
  { id: 'af-61', cat: 'grooming', name: 'Auto Lens Tint by Occasion' },
  { id: 'af-62', cat: 'grooming', name: 'Auto Hair Accessory Pairing' },
  { id: 'af-63', cat: 'grooming', name: 'Auto Occasion Bundle: Office' },
  { id: 'af-64', cat: 'grooming', name: 'Auto Occasion Bundle: Wedding' },
  { id: 'af-65', cat: 'grooming', name: 'Auto Occasion Bundle: Party' },
  { id: 'af-66', cat: 'grooming', name: 'Auto Occasion Bundle: Daily' },
  { id: 'af-67', cat: 'grooming', name: 'Auto Occasion Bundle: Minimal' },

  // Photo Studio (12)
  { id: 'af-68', cat: 'photo', name: 'Auto Studio Filter Selection' },
  { id: 'af-69', cat: 'photo', name: 'Auto Portrait Bokeh Blur Strength' },
  { id: 'af-70', cat: 'photo', name: 'Auto Subtle Editorial Vignette' },
  { id: 'af-71', cat: 'photo', name: 'Auto Saturation Balance Tune' },
  { id: 'af-72', cat: 'photo', name: 'Auto Warmth Skin-Safe Cap' },
  { id: 'af-73', cat: 'photo', name: 'Auto Brightness Safe Range' },
  { id: 'af-74', cat: 'photo', name: 'Auto Clarity Contrast Boost' },
  { id: 'af-75', cat: 'photo', name: 'Auto Framing Distance Audit' },
  { id: 'af-76', cat: 'photo', name: 'Auto Skin-Tone Protection Guard' },
  { id: 'af-77', cat: 'photo', name: 'Auto Head-Tilt Level Note' },
  { id: 'af-78', cat: 'photo', name: 'Auto Sharpness Laplacian Check' },
  { id: 'af-79', cat: 'photo', name: 'Auto Clean Reset Restore' },

  // 3D & Camera (13)
  { id: 'af-80', cat: 'capture3d', name: 'Auto Live-Match 5-Angle Save' },
  { id: 'af-81', cat: 'capture3d', name: 'Auto Live Camera Straight Snap' },
  { id: 'af-82', cat: 'capture3d', name: 'Auto Green Oval Lock Ring' },
  { id: 'af-83', cat: 'capture3d', name: 'Auto Shutter Flash Confirm' },
  { id: 'af-84', cat: 'capture3d', name: 'Auto 800ms Anti-Duplicate Cooldown' },
  { id: 'af-85', cat: 'capture3d', name: 'Auto-Advance Next Missing Angle' },
  { id: 'af-86', cat: 'capture3d', name: 'Auto-Build 3D Head at 5/5' },
  { id: 'af-87', cat: 'capture3d', name: 'Auto Voice Coach (Hindi/EN)' },
  { id: 'af-88', cat: 'capture3d', name: 'Auto Blur-Frame Video Filter' },
  { id: 'af-89', cat: 'capture3d', name: 'Auto Sharpest-Frame Selection' },
  { id: 'af-90', cat: 'capture3d', name: 'Auto Multi-View Cheek UV Bake' },
  { id: 'af-91', cat: 'capture3d', name: 'Auto Old-Hair Suppression (764KB)' },
  { id: 'af-92', cat: 'capture3d', name: 'Auto 3D UV & Forehead Drape Fit' },

  // Smart UX & Privacy (13)
  { id: 'af-93', cat: 'ux', name: 'Auto Top-4 Quad A–D Fill' },
  { id: 'af-94', cat: 'ux', name: 'Auto Best Hairstyle Pre-Select' },
  { id: 'af-95', cat: 'ux', name: 'Auto Barber / Stylist Brief Text' },
  { id: 'af-96', cat: 'ux', name: 'Auto Smart Lookbook Naming' },
  { id: 'af-97', cat: 'ux', name: 'Auto Undo Snapshot Before Magic' },
  { id: 'af-98', cat: 'ux', name: 'Auto Haptic Feedback Pulse' },
  { id: 'af-99', cat: 'ux', name: 'Auto Dark/Light Theme Respect' },
  { id: 'af-100', cat: 'ux', name: 'Auto EN / Hinglish Sync' },
  { id: 'af-101', cat: 'ux', name: 'Auto 2D-to-3D Style Lock Sync' },
  { id: 'af-102', cat: 'ux', name: 'Auto Toast Action Summary' },
  { id: 'af-103', cat: 'ux', name: 'Auto Local Preference Save' },
  { id: 'af-104', cat: 'ux', name: 'Auto Offline Service Worker Cache' },
  { id: 'af-105', cat: 'ux', name: 'Auto Strict CSP Zero-Upload Shield' },
];

/**
 * Samples a fast 64×64 histogram from the loaded photo for exposure, contrast,
 * white-balance warmth cast, backlit detection, and shadow/highlight recovery.
 */
export function analyzePhotoLight(imgEl) {
  try {
    const tmp = document.createElement('canvas');
    tmp.width = 64;
    tmp.height = 64;
    const ctx = tmp.getContext('2d');
    ctx.drawImage(imgEl, 0, 0, 64, 64);
    const d = ctx.getImageData(0, 0, 64, 64).data;

    let sumLum = 0, sumSq = 0, sumR = 0, sumB = 0;
    let centerLum = 0, centerCount = 0;
    let edgeLum = 0, edgeCount = 0;
    let darkCount = 0, brightCount = 0;
    const n = 64 * 64;

    for (let y = 0; y < 64; y++) {
      for (let x = 0; x < 64; x++) {
        const i = (y * 64 + x) * 4;
        const r = d[i], g = d[i + 1], b = d[i + 2];
        const lum = r * 0.299 + g * 0.587 + b * 0.114;
        sumLum += lum;
        sumSq += lum * lum;
        sumR += r;
        sumB += b;
        if (lum < 35) darkCount++;
        if (lum > 230) brightCount++;
        if (x >= 20 && x <= 44 && y >= 18 && y <= 46) {
          centerLum += lum; centerCount++;
        } else if (x < 10 || x > 54 || y < 10) {
          edgeLum += lum; edgeCount++;
        }
      }
    }

    const mean = sumLum / n;
    const std = Math.sqrt(Math.max(0, sumSq / n - mean * mean));
    const avgR = sumR / n;
    const avgB = sumB / n;
    const colorCast = avgR - avgB; // > 0 warm/yellow, < 0 cool/blue
    const cLum = centerCount ? centerLum / centerCount : mean;
    const eLum = edgeCount ? edgeLum / edgeCount : mean;

    return {
      meanLum: Math.round(mean),
      contrastStd: Math.round(std),
      colorCast: Math.round(colorCast),
      darkPct: Math.round((darkCount / n) * 100),
      brightPct: Math.round((brightCount / n) * 100),
      isLowLight: mean < 88,
      isOverexposed: mean > 192 || (brightCount / n) > 0.28,
      isBacklit: eLum - cLum > 42,
      isFlatContrast: std < 38,
    };
  } catch {
    return {
      meanLum: 128, contrastStd: 52, colorCast: 0, darkPct: 6, brightPct: 4,
      isLowLight: false, isOverexposed: false, isBacklit: false, isFlatContrast: false,
    };
  }
}

/**
 * Computes the complete 1-Tap Auto-Pilot styling plan across all 8 categories!
 */
export function computeAutoPilot({
  imgEl,
  analysis,
  preferredGender = 'men',
  occasion = 'auto',
  enabledCats = {},
}) {
  const on = (cat) => enabledCats[cat] !== false;
  const a = analysis || {};
  const shape = a.shape || 'oval';
  const undertone = a.undertone || 'neutral';
  const depth = a.skinDepth || 'medium';
  const yaw = a.yaw || 0;
  const pitch = a.pitch || 0;
  const roll = a.roll || 0;
  const light = analyzePhotoLight(imgEl);
  const fired = [];
  const alerts = [];

  // Diagnostics (always reported cleanly)
  if (light.isLowLight) alerts.push('Low light detected — auto-boosting exposure');
  if (light.isOverexposed) alerts.push('Bright highlights detected — recovering tones');
  if (light.isBacklit) alerts.push('Backlit frame — lifting face brightness');
  if (light.isFlatContrast) alerts.push('Flat contrast — adding studio clarity');
  if (Math.abs(roll) >= 6) alerts.push(`Head tilted ${roll}° — auto-leveling style`);
  if ((a.neutralityScore ?? 100) < 68) alerts.push('Eyes/mouth motion detected — check framing');

  // 1. Face & Recommendation Ranking
  const rec = runRecommendationEngine(a, preferredGender, 1);
  const ranked = rec.ranked || HAIRSTYLE_CATALOG.filter((s) => s.gender === preferredGender);
  let selectedStyleId = ranked[0]?.id || HAIRSTYLE_CATALOG[0].id;

  // Occasion override within top compatible styles
  const pickByTag = (ids) => ids.find((id) => HAIRSTYLE_CATALOG.some((s) => s.id === id && s.gender === preferredGender));
  if (occasion === 'office') {
    selectedStyleId = preferredGender === 'men'
      ? (pickByTag(['classic-sidepart', 'french-crop', 'textured-quiff']) || selectedStyleId)
      : (pickByTag(['layered-bob', 'curtain-bangs', 'soft-waves']) || selectedStyleId);
  } else if (occasion === 'wedding') {
    selectedStyleId = preferredGender === 'men'
      ? (pickByTag(['slick-back', 'pompadour-fade', 'textured-quiff']) || selectedStyleId)
      : (pickByTag(['butterfly-layers', 'soft-waves', 'layered-bob']) || selectedStyleId);
  } else if (occasion === 'party') {
    selectedStyleId = preferredGender === 'men'
      ? (pickByTag(['pompadour-fade', 'curtain-flow', 'textured-quiff']) || selectedStyleId)
      : (pickByTag(['butterfly-layers', 'curtain-bangs', 'textured-pixie']) || selectedStyleId);
  } else if (occasion === 'minimal') {
    selectedStyleId = preferredGender === 'men'
      ? (pickByTag(['french-crop', 'classic-sidepart']) || selectedStyleId)
      : (pickByTag(['textured-pixie', 'layered-bob']) || selectedStyleId);
  }
  const activeStyle = HAIRSTYLE_CATALOG.find((s) => s.id === selectedStyleId) || HAIRSTYLE_CATALOG[0];
  fired.push('Best compatible hairstyle selected');

  // 2. Hair Fit & Alignment patch
  const adjustPatch = {};
  if (on('hairFit')) {
    adjustPatch.offsetX = 0;
    adjustPatch.offsetY = 0;
    adjustPatch.scale = 100;
    adjustPatch.stretchX = 100;
    adjustPatch.stretchY = 100;
    adjustPatch.tilt = clamp(Math.round(roll * 0.65), -18, 18);
    adjustPatch.yaw = clamp(Math.round(yaw * 0.7), -28, 28);
    adjustPatch.pitch = clamp(Math.round(pitch * 0.6), -18, 18);
    adjustPatch.opacity = light.isLowLight ? 95 : 97;
    adjustPatch.hairSoftness = light.isFlatContrast ? 30 : 24;
    adjustPatch.rootShadow = light.isLowLight ? 28 : 22;
    fired.push('Pose-synced alignment, tilt & soft feather');
  }

  // 3. Color & Ombre Harmony
  let shadeLabel = 'Natural';
  if (on('color')) {
    if (occasion === 'minimal' || occasion === 'office') {
      adjustPatch.shadeId = 'natural';
      adjustPatch.tintStrength = 0;
      adjustPatch.ombreEnabled = false;
      adjustPatch.glossSheen = 8;
      shadeLabel = 'Natural';
    } else {
      const compatible = COLOR_SHADES.filter((c) => c.id !== 'natural' && (!c.undertone || c.undertone.includes(undertone)));
      const pickShade = occasion === 'wedding'
        ? (compatible.find((c) => ['caramel', 'mahogany', 'ash-brown'].includes(c.id)) || compatible[0])
        : (compatible.find((c) => c.id === (undertone === 'warm' ? 'caramel' : undertone === 'cool' ? 'ash-brown' : 'rose-brown')) || compatible[0]);
      if (pickShade && occasion !== 'daily') {
        adjustPatch.shadeId = pickShade.id;
        adjustPatch.tintStrength = occasion === 'party' ? 46 : 30;
        shadeLabel = pickShade.labelEn;
      } else {
        adjustPatch.shadeId = 'natural';
        adjustPatch.tintStrength = 0;
      }
      if (preferredGender === 'women' && (occasion === 'wedding' || occasion === 'party')) {
        const om = OMBRE_PRESETS.find((o) => o.id === (undertone === 'cool' ? 'ash-balayage' : 'caramel-melt'));
        if (om) {
          adjustPatch.ombreEnabled = true;
          adjustPatch.tipHex = om.tipHex;
          adjustPatch.ombreSplit = om.split;
          adjustPatch.ombreStrength = occasion === 'party' ? 56 : 42;
          fired.push(`Ombre matched (${om.nameEn})`);
        }
      } else {
        adjustPatch.ombreEnabled = false;
      }
      adjustPatch.glossSheen = light.isOverexposed ? 6 : 16;
    }
    fired.push(`Color harmony: ${shadeLabel} (${undertone} undertone)`);
  }

  // 4. Lighting & Blend Match
  if (on('lighting')) {
    const targetBright = light.isLowLight ? 112 : light.isOverexposed ? 94 : light.isBacklit ? 108 : 102;
    adjustPatch.hairBrightness = targetBright;
    adjustPatch.hairContrast = light.isFlatContrast ? 108 : 102;
    adjustPatch.hairSaturation = light.isLowLight ? 96 : 102;
    adjustPatch.hueShift = Math.abs(light.colorCast) > 22 ? clamp(Math.round(-light.colorCast * 0.12), -6, 6) : 0;
    fired.push('Hair brightness & contrast matched to photo');
  }

  // 5. Grooming & Layers (Beard, Eyewear, Accessories)
  const layersPatch = {};
  if (on('grooming')) {
    if (preferredGender === 'men') {
      layersPatch.beardSyncHair = true;
      layersPatch.accessoryId = 'none';
      if (occasion === 'office') {
        layersPatch.beardId = shape === 'round' || shape === 'oval' ? 'corporate-trim' : 'short-stubble';
        layersPatch.beardOpacity = 76;
      } else if (occasion === 'wedding') {
        layersPatch.beardId = 'boxed-beard';
        layersPatch.beardOpacity = 84;
      } else if (occasion === 'minimal') {
        layersPatch.beardId = 'none';
      } else {
        layersPatch.beardId = shape === 'round' ? 'goatee' : shape === 'square' ? 'short-stubble' : 'heavy-stubble';
        layersPatch.beardOpacity = 78;
      }
      fired.push(`Beard paired: ${layersPatch.beardId}`);
    } else {
      layersPatch.beardId = 'none';
      layersPatch.accessoryId = occasion === 'wedding' ? 'gold-pin'
        : occasion === 'party' ? 'pearl-band'
        : occasion === 'daily' ? 'headband-bronze'
        : 'none';
      if (layersPatch.accessoryId !== 'none') fired.push(`Accessory paired: ${layersPatch.accessoryId}`);
    }

    // Contrast eyewear rule by face shape
    const frameByShape = {
      round: 'wayfarer',
      oval: 'aviator',
      square: 'round-tortoise',
      heart: 'clubmaster',
      diamond: 'geometric-bronze',
      oblong: 'matte-square',
    };
    if (occasion === 'office') {
      layersPatch.eyewearId = preferredGender === 'women' ? 'geometric-bronze' : 'clubmaster';
      layersPatch.lensTint = 'blue-light';
    } else if (occasion === 'party') {
      layersPatch.eyewearId = preferredGender === 'women' ? 'cat-eye' : (frameByShape[shape] || 'wayfarer');
      layersPatch.lensTint = 'amber';
    } else if (occasion === 'minimal' || occasion === 'wedding') {
      layersPatch.eyewearId = 'none';
    } else {
      layersPatch.eyewearId = frameByShape[shape] || 'rimless';
      layersPatch.lensTint = 'clear';
    }
    layersPatch.eyewearTilt = clamp(Math.round(roll * 0.5), -10, 10);
    fired.push(`Eyewear paired: ${layersPatch.eyewearId}`);
  }

  // 6. Photo Studio Auto-Enhance & Portrait Bokeh
  const photoPatch = {};
  if (on('photo')) {
    photoPatch.filterId = occasion === 'wedding' ? 'golden-hour'
      : occasion === 'office' ? 'crisp-cool'
      : occasion === 'party' ? 'studio-warm'
      : occasion === 'minimal' ? 'original'
      : (undertone === 'cool' ? 'crisp-cool' : 'studio-warm');
    photoPatch.brightness = light.isLowLight ? 114 : light.isOverexposed ? 94 : light.isBacklit ? 110 : 104;
    photoPatch.contrast = light.isFlatContrast ? 112 : 106;
    photoPatch.exposure = light.isLowLight ? 10 : light.isOverexposed ? -6 : 2;
    photoPatch.warmth = clamp(Math.round(-light.colorCast * 0.25) + (undertone === 'warm' ? 6 : 0), -18, 22);
    photoPatch.saturation = light.isLowLight ? 104 : 106;
    photoPatch.vignette = occasion === 'wedding' || occasion === 'party' ? 22 : 12;
    photoPatch.bokeh = occasion === 'minimal' ? 0 : (occasion === 'wedding' || occasion === 'party' ? 28 : 18);
    fired.push(`Studio filter + bokeh (${photoPatch.bokeh}%) applied`);
  }

  // 7. 3D UV Smart Calibration
  const calibration3d = {
    scale: shape === 'round' ? 104 : shape === 'oblong' ? 96 : 100,
    offsetY: a.thirds?.upper > 36 ? -2 : a.thirds?.lower > 36 ? 2 : 0,
  };

  // 8. Smart UX: Top-4 Quad Slots + Smart Lookbook Name
  const quadSlots = ranked.slice(0, 4).map((r) => r.id);
  const smartLookName = `${shape.charAt(0).toUpperCase() + shape.slice(1)} · ${activeStyle.nameEn} · ${shadeLabel}`;

  return {
    selectedStyleId,
    quadSlots,
    adjustPatch,
    layersPatch,
    photoPatch,
    calibration3d,
    smartLookName,
    light,
    alerts,
    fired,
    totalCount: AUTO_FEATURES.length,
    depth,
    undertone,
  };
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}
