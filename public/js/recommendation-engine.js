/**
 * Dressing Sense — Offline Multi-Factor Hairstyle Recommendation & Knowledge Engine.
 * Encodes classic barbering & salon geometry principles (100% offline — zero API calls).
 */
import { HAIRSTYLE_CATALOG, COLOR_SHADES, FACE_SHAPES } from './catalog.js';

// Structured Salon Reference Matrix (Shape -> Ideal Geometry Rules)
export const STYLING_CHART = {
  oval: {
    idealEn: 'Balanced volume, almost any cut works',
    idealHi: 'बैलेंस्ड वॉल्यूम — लगभग हर कट सूट करता है',
    goalEn: 'Maintain natural symmetry without hiding facial contours.',
    goalHi: 'चेहरे की प्राकृतिक समरूपता बनाए रखें।',
    heightTarget: 0.55,
    sideWidthTarget: 0.55,
    fringeBoost: 0.0,
    topColors: ['espresso', 'chestnut', 'chocolate', 'ash-brown'],
    avoidEn: 'Heavy blunt full-face bangs covering eyebrows',
    avoidHi: 'बहुत भारी फ्रिंज जो चेहरे की सिमिट्री छुपा दें',
  },
  round: {
    idealEn: 'Vertical crown height + clean tapered sides',
    idealHi: 'ऊपर ऊँचाई/वॉल्यूम + साइड्स साफ टेपर्ड',
    goalEn: 'Visually elongate the face and sharpen cheek angles.',
    goalHi: 'चेहरे को लंबा और जॉलाइन को ज़्यादा शार्प दिखाना।',
    heightTarget: 0.92,
    sideWidthTarget: 0.25,
    fringeBoost: -0.25,
    topColors: ['jet-black', 'espresso', 'dark-mocha', 'burgundy'],
    avoidEn: 'Wide rounded bobs or blunt straight-across bangs',
    avoidHi: 'गालों के पास गोल या चौड़े कट और भारी बैंग्स',
  },
  square: {
    idealEn: 'Soft texture, waves, or crisp diagonal side part',
    idealHi: 'सॉफ्ट वेव्स, टेक्सचर या क्लासिक साइड पार्ट',
    goalEn: 'Refine strong angular jaw corners while keeping confidence.',
    goalHi: 'मज़बूत जॉलाइन को सॉफ्ट और शार्प बैलेंस देना।',
    heightTarget: 0.65,
    sideWidthTarget: 0.52,
    fringeBoost: 0.12,
    topColors: ['chocolate', 'chestnut', 'caramel', 'ash-brown'],
    avoidEn: 'Sharp flat buzz cuts or blunt chin-square edges',
    avoidHi: 'बहुत शार्प फ्लैट किनारों वाले कट',
  },
  heart: {
    idealEn: 'Temple-balanced layers, curtain bangs, chin fullness',
    idealHi: 'टेम्पल बैलेंसिंग लेयर्स, कर्टेन बैंग्स, चिन वॉल्यूम',
    goalEn: 'Soften wider forehead and balance a tapered chin.',
    goalHi: 'चौड़े माथे और पतली चिन को खूबसूरती से बैलेंस करना।',
    heightTarget: 0.40,
    sideWidthTarget: 0.78,
    fringeBoost: 0.30,
    topColors: ['chestnut', 'honey-blonde', 'auburn', 'rose-brown'],
    avoidEn: 'Tall slicked-back volume with shaved ultra-tight sides',
    avoidHi: 'ऊपर बहुत ज़्यादा वॉल्यूम और साइड्स बिल्कुल खाली',
  },
  diamond: {
    idealEn: 'Fullness at forehead & jaw to balance cheekbones',
    idealHi: 'माथे और चिन के पास हल्का वॉल्यूम',
    goalEn: 'Harmonize prominent cheekbones with gentle top/lower width.',
    goalHi: 'उभरी चीकबोन्स को सॉफ्ट व बैलेंस्ड फ्रेम देना।',
    heightTarget: 0.50,
    sideWidthTarget: 0.75,
    fringeBoost: 0.28,
    topColors: ['dark-mocha', 'mahogany', 'caramel', 'ash-silver'],
    avoidEn: 'Ultra-tight slicked sides exposing sharp cheek angles',
    avoidHi: 'साइड्स बिल्कुल चिपकाकर रखना',
  },
  oblong: {
    idealEn: 'Fringes, curtain flow, and soft cheek-level width',
    idealHi: 'फ्रिंज, कर्टेन बैंग्स और साइड वॉल्यूम',
    goalEn: 'Visually shorten tall proportions and add natural fullness.',
    goalHi: 'चेहरे की लंबाई को कम व ज़्यादा बैलेंस्ड दिखाना।',
    heightTarget: 0.24,
    sideWidthTarget: 0.85,
    fringeBoost: 0.42,
    topColors: ['espresso', 'copper-spice', 'chocolate', 'auburn'],
    avoidEn: 'High pompadours paired with high skin fades',
    avoidHi: 'बहुत ऊँचा पॉम्पडोर और स्किन फेड',
  },
};

// Intrinsic style geometry traits (used for dynamic proportional scoring!)
const STYLE_TRAITS = {
  'textured-quiff': { height: 0.82, sideWidth: 0.35, fringe: 0.15, jawSoften: 0.45 },
  'classic-sidepart': { height: 0.55, sideWidth: 0.48, fringe: 0.22, jawSoften: 0.65 },
  'slick-back': { height: 0.76, sideWidth: 0.22, fringe: 0.0, jawSoften: 0.30 },
  'pompadour-fade': { height: 0.96, sideWidth: 0.20, fringe: 0.0, jawSoften: 0.35 },
  'french-crop': { height: 0.32, sideWidth: 0.45, fringe: 0.88, jawSoften: 0.55 },
  'curtain-flow': { height: 0.45, sideWidth: 0.82, fringe: 0.68, jawSoften: 0.86 },
  'butterfly-layers': { height: 0.58, sideWidth: 0.88, fringe: 0.62, jawSoften: 0.90 },
  'layered-bob': { height: 0.42, sideWidth: 0.70, fringe: 0.35, jawSoften: 0.78 },
  'soft-waves': { height: 0.48, sideWidth: 0.80, fringe: 0.30, jawSoften: 0.92 },
  'curtain-bangs': { height: 0.40, sideWidth: 0.74, fringe: 0.86, jawSoften: 0.82 },
  'textured-pixie': { height: 0.56, sideWidth: 0.40, fringe: 0.60, jawSoften: 0.52 },
};

/**
 * Computes a complete multi-factor ranked recommendation report from offline CV analysis.
 */
export function runRecommendationEngine(analysis, preferredGender = null, scanFrameCount = 0) {
  const shape = FACE_SHAPES[analysis?.shape] ? analysis.shape : 'oval';
  const chart = STYLING_CHART[shape];
  const ratio = analysis?.ratio ?? 1.36;
  const jawRatio = analysis?.jawRatio ?? 0.80;
  const upperPct = analysis?.thirds?.upper ?? 33;
  const undertone = analysis?.undertone ?? 'neutral';

  // Detect tall forehead (>35%) to reward soft bangs/fringe automatically
  const wantsFringe = Math.max(0, (upperPct - 32) / 10);
  // Detect angular/strong jaw to reward soft waves/layers
  const wantsSoften = Math.max(0, (jawRatio - 0.78) / 0.16);
  // Scan depth confidence bonus when user completed a multi-angle video scan
  const scanConfidence = Math.min(100, scanFrameCount >= 12 ? 96 : scanFrameCount >= 6 ? 90 : 82);

  const ranked = HAIRSTYLE_CATALOG.map((style) => {
    const tr = STYLE_TRAITS[style.id] || { height: 0.5, sideWidth: 0.5, fringe: 0.3, jawSoften: 0.5 };
    const shapeBase = style.shapeScores[shape] ?? 86;

    // Height & side width fit against face-shape geometric target
    const hDiff = Math.abs(tr.height - chart.heightTarget);
    const wDiff = Math.abs(tr.sideWidth - chart.sideWidthTarget);
    const proportionScore = Math.max(62, Math.min(99, Math.round(100 - hDiff * 36 - wDiff * 24)));

    // Forehead & jaw adaptation bonus
    const foreheadScore = Math.max(68, Math.min(99, Math.round(80 + tr.fringe * (wantsFringe + Math.max(0, chart.fringeBoost)) * 22 - (chart.fringeBoost < 0 ? tr.fringe * 14 : 0))));
    const jawScore = Math.max(68, Math.min(99, Math.round(78 + tr.jawSoften * wantsSoften * 20)));

    // Weighted overall score (0–99)
    const overall = Math.max(
      65,
      Math.min(
        99,
        Math.round(shapeBase * 0.45 + proportionScore * 0.25 + foreheadScore * 0.15 + jawScore * 0.15)
      )
    );

    return {
      ...style,
      matchScore: overall,
      breakdown: {
        shape: shapeBase,
        proportion: proportionScore,
        forehead: foreheadScore,
        jaw: jawScore,
      },
    };
  }).sort((a, b) => {
    if (preferredGender && a.gender !== b.gender) {
      if (a.gender === preferredGender) return -1;
      if (b.gender === preferredGender) return 1;
    }
    return b.matchScore - a.matchScore;
  });

  // Recommended hair shades filtered by detected skin undertone
  const idealShades = COLOR_SHADES.filter((c) => c.id !== 'natural' && c.undertone.includes(undertone)).slice(0, 4);

  return {
    shape,
    chart,
    scanConfidence,
    bestPick: ranked[0],
    topThree: ranked.slice(0, 3),
    ranked,
    idealShades,
    ratio,
    jawRatio,
  };
}

/**
 * Aggregates multi-frame 10s/15s 3D video scan analyses into a single rock-solid face profile.
 */
export function aggregateScanProfiles(frames) {
  const valid = (frames || []).filter((fr) => fr && fr.analysis);
  if (!valid.length) return null;
  const shapeVotes = {};
  let rSum = 0, jSum = 0, fSum = 0, gSum = 0, sSum = 0;
  let uSum = 0, mSum = 0, lSum = 0;
  const fwList = [];

  for (const fr of valid) {
    const a = fr.analysis;
    shapeVotes[a.shape] = (shapeVotes[a.shape] || 0) + 1;
    rSum += a.ratio || 1.36;
    jSum += a.jawRatio || 0.80;
    fSum += a.foreheadRatio || 0.83;
    gSum += a.goldenScore || 88;
    sSum += a.symmetry || 90;
    uSum += a.thirds?.upper ?? 33;
    mSum += a.thirds?.mid ?? 34;
    lSum += a.thirds?.lower ?? 33;
    fwList.push(a.faceWidth || 0.34);
  }

  const n = valid.length;
  const topShape = Object.entries(shapeVotes).sort((a, b) => b[1] - a[1])[0]?.[0] || 'oval';
  fwList.sort((a, b) => a - b);
  const medianFW = fwList[Math.floor(fwList.length / 2)] || 0.34;
  const center = valid.reduce((b, c) => (Math.abs(c.analysis.yaw || 0) < Math.abs(b.analysis.yaw || 0) ? c : b), valid[0]);

  return {
    ...center.analysis,
    shape: topShape,
    ratio: Number((rSum / n).toFixed(2)),
    jawRatio: Number((jSum / n).toFixed(2)),
    foreheadRatio: Number((fSum / n).toFixed(2)),
    goldenScore: Math.round(gSum / n),
    symmetry: Math.round(sSum / n),
    faceWidth: medianFW,
    thirds: {
      upper: Math.round(uSum / n),
      mid: Math.round(mSum / n),
      lower: Math.max(20, 100 - Math.round(uSum / n) - Math.round(mSum / n)),
    },
    source: `3D Multi-Angle (${n}f)`,
  };
}
