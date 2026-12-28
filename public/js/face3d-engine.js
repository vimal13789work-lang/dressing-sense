/**
 * Dressing Sense — Parametric 3D Face Property & Morph Engine (100% Offline).
 *
 * Converts detected face properties (from 1 photo, multiple photos, or a 10s+ video scan)
 * into a unified 3D Anatomical Morph Vector used to sculpt the WebGL 3D Head Model
 * matching the real user's face structure, proportions, skin tone, and hair color.
 */

export function extractFace3DProps(analysis, viewCount = 1) {
  const a = analysis || {};
  const shape = a.shape || 'oval';
  const ratio = clamp(Number(a.ratio) || 1.36, 1.12, 1.62);
  const jawRatio = clamp(Number(a.jawRatio) || 0.80, 0.64, 0.96);
  const foreheadRatio = clamp(Number(a.foreheadRatio) || 0.84, 0.70, 0.96);
  const sym = clamp(Number(a.symmetry) || 92, 70, 99);
  const thirds = a.thirds || { upper: 33, mid: 34, lower: 33 };

  // Derived anatomical 3D morph multipliers from real face measurements
  const widthScale = clamp(0.92 - (ratio - 1.35) * 0.34, 0.72, 0.98);
  const heightScale = clamp(1.06 + (ratio - 1.35) * 0.32, 0.96, 1.24);
  const depthScale = clamp(0.92 + (shape === 'round' ? 0.05 : shape === 'oblong' ? -0.04 : 0), 0.84, 1.02);

  // Jaw width & corner sharpness (square -> broader, heart/diamond -> tapered)
  const jawTaper = clamp(1.0 - jawRatio, 0.06, 0.36);
  const jawSquareness = shape === 'square' ? 0.95 : shape === 'round' ? 0.35 : clamp((jawRatio - 0.68) * 3.0, 0.2, 0.85);
  const foreheadScale = clamp(0.84 + (foreheadRatio - 0.78) * 0.85, 0.76, 0.98);

  // Cheekbone fullness & nose/chin relief
  const cheekProminence = shape === 'diamond' ? 0.085 : shape === 'round' ? 0.07 : shape === 'square' ? 0.045 : 0.05;
  const noseRelief = shape === 'oval' || shape === 'oblong' ? 0.105 : 0.095;
  const chinRelief = shape === 'heart' || shape === 'diamond' ? 0.068 : 0.048;

  // Compact Face-Structure Fingerprint ID (identifies the reconstructed model properties)
  const shapeCode = shape.slice(0, 3).toUpperCase();
  const idCode = `DS-${shapeCode}-${Math.round(ratio * 100)}-${Math.round(jawRatio * 100)}-${Math.round(foreheadRatio * 100)}`;

  // Undertone-aware fill light tint so skin tone reads naturally on the 3D bust
  const undertone = a.undertone || 'neutral';
  const keyTint = undertone === 'warm' ? [1.02, 0.99, 0.94] : undertone === 'cool' ? [0.96, 0.99, 1.03] : [1.0, 1.0, 1.0];

  return {
    idCode,
    shape,
    viewCount,
    ratio,
    jawRatio,
    foreheadRatio,
    symmetry: sym,
    thirds,
    undertone,
    skinDepth: a.skinDepth || 'medium',
    skinHex: a.skinHex || '#c59070',
    naturalHairHex: a.naturalHairHex || '#1e1916',
    morph: {
      rx: widthScale,
      ry: heightScale,
      rz: depthScale,
      jawTaper,
      jawSquareness,
      foreheadScale,
      cheekProminence,
      noseRelief,
      chinRelief,
      upperBias: (thirds.upper - 33) * 0.006,
      lowerBias: (thirds.lower - 33) * 0.006,
    },
    keyTint,
    summaryLabel: `${shape.charAt(0).toUpperCase() + shape.slice(1)} · Jaw ${Math.round(jawRatio * 100)}% · Sym ${sym}%`,
  };
}

/**
 * Evaluates a morphed 3D head surface point from the extracted face properties!
 */
export function morphedAnatomicalPoint(theta, phi, morph, radiusMul = 1.0) {
  const sinPhi = Math.sin(phi);
  const cosPhi = Math.cos(phi);
  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);

  let rx = morph.rx || 0.84;
  let ry = morph.ry || 1.10;
  let rz = morph.rz || 0.92;

  // Forehead shaping (upper third)
  if (sinPhi > 0.25) {
    const up = Math.min(1, (sinPhi - 0.25) / 0.75);
    rx *= 1.0 - (1.0 - (morph.foreheadScale || 0.92)) * up * 0.55;
    rz *= 1.0 + up * 0.04;
  }

  // Smooth rounded human jawline & chin (no V-cone point!)
  if (sinPhi < -0.08) {
    const down = Math.min(1, (-0.08 - sinPhi) / 0.92);
    const smoothD = down * down * (3 - 2 * down); // smoothstep curve
    const sqFactor = 1.0 - (morph.jawSquareness || 0.5) * 0.28;
    rx *= 1.0 - smoothD * (morph.jawTaper || 0.20) * 0.62 * sqFactor;
    if (cosT > 0) rz *= 1.0 - smoothD * 0.16;
  }

  let x = sinT * cosPhi * rx;
  let y = sinPhi * ry;
  let z = cosT * cosPhi * rz;

  // Front anatomical sculpting (gentle, natural — zero bulbous warp)
  if (cosT > 0.35) {
    const nd = Math.hypot(sinT / 0.14, (sinPhi + 0.02 + (morph.upperBias || 0)) / 0.20);
    if (nd < 1.0) z += (1.0 - nd * nd) * (morph.noseRelief || 0.075);

    const bd = Math.hypot(sinT / 0.44, (sinPhi - 0.24 - (morph.upperBias || 0)) / 0.10);
    if (bd < 1.0) z += (1.0 - bd * bd) * 0.028;

    const cdL = Math.hypot((sinT + 0.42) / 0.26, (sinPhi + 0.04) / 0.20);
    const cdR = Math.hypot((sinT - 0.42) / 0.26, (sinPhi + 0.04) / 0.20);
    if (cdL < 1.0) z += (1.0 - cdL * cdL) * ((morph.cheekProminence || 0.04) * 0.65);
    if (cdR < 1.0) z += (1.0 - cdR * cdR) * ((morph.cheekProminence || 0.04) * 0.65);

    const chd = Math.hypot(sinT / 0.24, (sinPhi + 0.56 + (morph.lowerBias || 0)) / 0.18);
    if (chd < 1.0) z += (1.0 - chd * chd) * (morph.chinRelief || 0.04);
  }

  // Smooth rounded ears on left/right temples
  if (Math.abs(sinT) > 0.91 && Math.abs(cosT) < 0.34 && sinPhi > -0.20 && sinPhi < 0.16) {
    const ed = Math.hypot((sinPhi + 0.02) / 0.18, cosT / 0.30);
    if (ed < 1.0) x += Math.sign(sinT) * Math.pow(1.0 - ed * ed, 1.5) * 0.055;
  }

  return [x * radiusMul, y * radiusMul, z * radiusMul];
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}
