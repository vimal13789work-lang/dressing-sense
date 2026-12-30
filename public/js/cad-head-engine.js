/**
 * Dressing Sense — v7.0 AutoCAD-Style Standard Anatomical 3D Head Bust Engine.
 *
 * Uses Google's official Apache-2.0 `canonical_face_model.obj` (468 artist-sculpted
 * neutral human face vertices in real centimeter proportions) seamlessly paired with
 * a lofted anatomical 3D cranium + ears + chin-shelf + neck + beveled shoulders bust.
 *
 * Every user measurement (width, face height, jaw ratio, forehead ratio, nose relief,
 * chin projection) morphs the STANDARD head bust proportionally — zero fisheye warp,
 * zero floating mask, zero sphere/egg look!
 */

const CANONICAL_OBJ_URL = '/vendor/mediapipe/canonical_face_model.obj';

let cachedCanonical = null;
let loadPromise = null;

/**
 * Loads & parses the 45 KB official canonical_face_model.obj once locally (100% offline).
 */
export async function loadCanonicalFaceOBJ() {
  if (cachedCanonical) return cachedCanonical;
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    try {
      const res = await fetch(CANONICAL_OBJ_URL);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const txt = await res.text();
      cachedCanonical = parseOBJ(txt);
      return cachedCanonical;
    } catch (err) {
      console.warn('canonical_face_model.obj unavailable:', err);
      return null;
    }
  })();
  return loadPromise;
}

export function getCanonicalFaceOBJ() {
  return cachedCanonical;
}

function parseOBJ(txt) {
  const verts = [];
  const rawUvs = [];
  const tris = [];
  const uvPairs = [];
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const parts = line.split(/\s+/);
    if (parts[0] === 'v') {
      // Scale real cm (~15.5w x 17.7h x 10.0d) down into clean normalized CAD units (~1.55w x 1.77h)
      verts.push(Number(parts[1]) * 0.1, Number(parts[2]) * 0.1, Number(parts[3]) * 0.1);
    } else if (parts[0] === 'vt') {
      rawUvs.push(Number(parts[1]), 1.0 - Number(parts[2]));
    } else if (parts[0] === 'f') {
      const corners = parts.slice(1).map((tok) => {
        const seg = tok.split('/');
        return {
          vi: parseInt(seg[0], 10) - 1,
          ti: seg[1] ? parseInt(seg[1], 10) - 1 : -1,
        };
      });
      for (const c of corners) {
        if (c.vi >= 0 && c.ti >= 0) uvPairs.push([c.vi, c.ti]);
      }
      for (let i = 1; i + 1 < corners.length; i++) {
        tris.push(corners[0].vi, corners[i].vi, corners[i + 1].vi);
      }
    }
  }
  const vertCount = verts.length / 3;
  // Build vertex-aligned canonical UVs using explicit f v/vt pairs (fixes 2694 index mismatches!)
  const uvs = new Float32Array(vertCount * 2);
  for (const [vi, ti] of uvPairs) {
    if (vi < vertCount && ti * 2 + 1 < rawUvs.length) {
      uvs[vi * 2] = rawUvs[ti * 2];
      uvs[vi * 2 + 1] = rawUvs[ti * 2 + 1];
    }
  }
  return {
    verts: new Float32Array(verts),
    uvs,
    tris: new Uint16Array(tris),
    vertCount,
  };
}

/**
 * Computes exact proportional CAD morph multipliers from detected face properties.
 */
export function computeCADMorph(analysis, extraFrames = [], partMetrics = null) {
  const a = analysis || {};
  const shape = a.shape || 'oval';
  const ratio = clamp(Number(a.ratio) || 1.36, 1.12, 1.62);
  const jawRatio = clamp(Number(a.jawRatio) || 0.80, 0.64, 0.96);
  const foreheadRatio = clamp(Number(a.foreheadRatio) || 0.84, 0.70, 0.96);

  // Neutral canonical ratio ~1.36; scale proportionally around 1.0
  const widthMul = clamp(1.0 - (ratio - 1.36) * 0.30, 0.84, 1.14);
  const heightMul = clamp(1.0 + (ratio - 1.36) * 0.32, 0.88, 1.16);
  let depthMul = clamp(1.0 + (shape === 'round' ? 0.04 : shape === 'oblong' ? -0.04 : 0), 0.90, 1.08);
  const jawScale = clamp(jawRatio / 0.80, 0.84, 1.16);
  const foreheadScale = clamp(foreheadRatio / 0.84, 0.88, 1.12);
  const cheekMul = shape === 'diamond' ? 1.07 : shape === 'round' ? 1.05 : shape === 'square' ? 1.02 : 1.0;
  const chinProj = shape === 'heart' || shape === 'diamond' ? 0.06 : 0.0;
  const neckScale = clamp((widthMul + jawScale) * 0.5, 0.88, 1.14);

  // Per-part size & aspect-ratio morphs from real detected landmarks (safely clamped!)
  const pm = partMetrics || a.partMetrics || null;
  const eyeScaleX = pm ? clamp(pm.eyeWidthRatio / 0.21, 0.86, 1.16) : 1.0;
  const noseScaleX = pm ? clamp(pm.noseWidthRatio / 0.24, 0.86, 1.16) : 1.0;
  const noseScaleY = pm ? clamp(pm.noseLengthRatio / 0.33, 0.88, 1.14) : 1.0;
  const mouthScaleX = pm ? clamp(pm.mouthWidthRatio / 0.38, 0.86, 1.16) : 1.0;
  const mouthScaleY = pm ? clamp(pm.lipAspect / 0.36, 0.86, 1.16) : 1.0;

  // Refine skull front-to-back depth slightly when real ±90° side-profile frames are supplied
  const list = Array.isArray(extraFrames) ? extraFrames : [];
  const hasSide = list.some((f) => f.angleId === 'left90' || f.angleId === 'right90' || Math.abs(f.analysis?.yaw || 0) >= 60);
  const hasBack = list.some((f) => f.angleId === 'back' || Math.abs(f.analysis?.yaw || 0) >= 135);
  const hasTop = list.some((f) => f.angleId === 'top' || (f.analysis?.pitch || 0) >= 55);
  if (hasSide) {
    const sideF = list.find((f) => f.angleId === 'left90' || f.angleId === 'right90');
    const sideRatio = Number(sideF?.analysis?.ratio);
    if (Number.isFinite(sideRatio) && sideRatio > 0.9 && sideRatio < 1.8) {
      depthMul = clamp(depthMul * (0.94 + (1.42 - sideRatio) * 0.14), 0.90, 1.14);
    }
  }
  const is360 = hasSide && (hasBack || hasTop);
  const shapeCode = shape.slice(0, 3).toUpperCase();
  const idCode = `CAD-${shapeCode}-${Math.round(ratio * 100)}-${Math.round(jawRatio * 100)}${is360 ? '-360' : ''}`;

  return {
    shape,
    widthMul,
    heightMul,
    depthMul,
    jawScale,
    foreheadScale,
    cheekMul,
    chinProj,
    neckScale,
    eyeScaleX,
    noseScaleX,
    noseScaleY,
    mouthScaleX,
    mouthScaleY,
    is360,
    summaryLabel: `${shape.charAt(0).toUpperCase() + shape.slice(1)} · W ${Math.round(widthMul * 100)}% · H ${Math.round(heightMul * 100)}% · Jaw ${Math.round(jawRatio * 100)}%${is360 ? ' · 360°' : ''}`,
    idCode,
  };
}

/**
 * Generates the morphed 468-vertex canonical face geometry mapped either to:
 *  - real detected photo landmark UVs (when MediaPipe 478 detected landmarks), OR
 *  - canonical centered face UV projection.
 */
export function buildMorphedCanonicalFace(gl, morph, liveLandmarks = null, extraCapLoops = [], useCanonicalUV = true) {
  const canon = cachedCanonical;
  if (!gl || !canon) return null;

  const baseCount = canon.vertCount;
  const count = baseCount + extraCapLoops.length;
  const pos = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2);
  const norm = new Float32Array(count * 3);

  // Apply gentle anatomical morphing directly to the official artist-sculpted neutral face!
  const applyMorph = (x0, y0, z0) => {
    let x = x0 * morph.widthMul;
    let y = y0 * morph.heightMul;
    let z = z0 * morph.depthMul;

    // Jaw width taper/broadening below mid-face (y0 < -0.15)
    if (y0 < -0.15) {
      const jt = Math.min(1, (-0.15 - y0) / 0.78);
      x *= 1.0 + (morph.jawScale - 1.0) * jt * jt;
      if (y0 < -0.60) z += morph.chinProj * ((-0.60 - y0) / 0.34);
    }
    // Forehead width shaping above eyes (y0 > 0.30)
    if (y0 > 0.30) {
      const ft = Math.min(1, (y0 - 0.30) / 0.55);
      x *= 1.0 + (morph.foreheadScale - 1.0) * ft;
    }
    // Cheekbone flare
    const cb = Math.exp(-Math.pow((y0 + 0.04) / 0.28, 2));
    x *= 1.0 + (morph.cheekMul - 1.0) * cb * 0.65;

    // Smooth per-part Gaussian proportion morphs (eyes, nose, mouth) from real video/photo ratios
    if (morph.eyeScaleX && Math.abs(morph.eyeScaleX - 1.0) > 0.005) {
      const ewL = Math.exp(-Math.pow((x0 + 0.32) / 0.16, 2) - Math.pow((y0 - 0.28) / 0.12, 2));
      const ewR = Math.exp(-Math.pow((x0 - 0.32) / 0.16, 2) - Math.pow((y0 - 0.28) / 0.12, 2));
      x += (x0 + 0.32) * (morph.eyeScaleX - 1.0) * ewL * 0.65;
      x += (x0 - 0.32) * (morph.eyeScaleX - 1.0) * ewR * 0.65;
    }
    if (morph.noseScaleX && morph.noseScaleY) {
      const nw = Math.exp(-Math.pow(x0 / 0.17, 2) - Math.pow((y0 + 0.02) / 0.24, 2));
      x += x0 * (morph.noseScaleX - 1.0) * nw * 0.72;
      y += (y0 + 0.02) * (morph.noseScaleY - 1.0) * nw * 0.60;
    }
    if (morph.mouthScaleX && morph.mouthScaleY) {
      const mw = Math.exp(-Math.pow(x0 / 0.24, 2) - Math.pow((y0 + 0.40) / 0.15, 2));
      x += x0 * (morph.mouthScaleX - 1.0) * mw * 0.75;
      y += (y0 + 0.40) * (morph.mouthScaleY - 1.0) * mw * 0.65;
    }

    // Exact CAD lock onto buildStandardHeadBust front (measured from canonical_face_model.obj):
    //   Cheek 234/454: X = ±0.766 (meets ear/cheek wall at ±0.79), Z = -0.060 (meets bust zc -0.10)
    //   Chin 152:      Y = -0.583 (sits flush on under-chin shelf), Z = +0.543 (clears recessed bust +0.38)
    //   Forehead 10:   Y = +0.794, Z = +0.563 (tucks smoothly beneath Stage 2 hair shell +0.625)
    return [x * 1.00, y * 0.78 + 0.15, z * 0.90 + 0.16];
  };

  const hasLive = liveLandmarks && liveLandmarks.length >= 468;
  for (let i = 0; i < baseCount; i++) {
    const cx = canon.verts[i * 3];
    const cy = canon.verts[i * 3 + 1];
    const cz = canon.verts[i * 3 + 2];
    const [x, y, z] = applyMorph(cx, cy, cz);
    pos[i * 3] = x;
    pos[i * 3 + 1] = y;
    pos[i * 3 + 2] = z;

    if (!useCanonicalUV && hasLive) {
      uv[i * 2] = clamp(liveLandmarks[i].x, 0, 1);
      uv[i * 2 + 1] = clamp(liveLandmarks[i].y, 0, 1);
    } else {
      uv[i * 2] = canon.uvs[i * 2];
      uv[i * 2 + 1] = canon.uvs[i * 2 + 1];
    }
  }

  // Close eye-opening & inner-lip loops with centroid fan triangles so zero holes show!
  const capTris = [];
  if (extraCapLoops.length && (useCanonicalUV || hasLive)) {
    extraCapLoops.forEach((loop, k) => {
      let sx = 0, sy = 0, sz = 0, su = 0, sv = 0;
      for (const li of loop) {
        sx += pos[li * 3]; sy += pos[li * 3 + 1]; sz += pos[li * 3 + 2];
        su += uv[li * 2]; sv += uv[li * 2 + 1];
      }
      const ci = baseCount + k;
      pos[ci * 3] = sx / loop.length;
      pos[ci * 3 + 1] = sy / loop.length;
      pos[ci * 3 + 2] = sz / loop.length;
      uv[ci * 2] = su / loop.length;
      uv[ci * 2 + 1] = sv / loop.length;
      for (let j = 0; j < loop.length; j++) {
        capTris.push(ci, loop[j], loop[(j + 1) % loop.length]);
      }
    });
  }

  const idx = new Uint16Array(canon.tris.length + capTris.length);
  idx.set(canon.tris, 0);
  idx.set(capTris, canon.tris.length);

  // Smooth outward vertex normals oriented relative to head center (keeps cheeks/temples outward!)
  const headCenter = [0, 0.12, -0.22];
  const wireArr = [];
  for (let t = 0; t < idx.length; t += 3) {
    let a = idx[t], b = idx[t + 1], c = idx[t + 2];
    const ax = pos[a * 3], ay = pos[a * 3 + 1], az = pos[a * 3 + 2];
    const ux = pos[b * 3] - ax, uy = pos[b * 3 + 1] - ay, uz = pos[b * 3 + 2] - az;
    const vx = pos[c * 3] - ax, vy = pos[c * 3 + 1] - ay, vz = pos[c * 3 + 2] - az;
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const cx = (ax + pos[b * 3] + pos[c * 3]) / 3 - headCenter[0];
    const cy = (ay + pos[b * 3 + 1] + pos[c * 3 + 1]) / 3 - headCenter[1];
    const cz = (az + pos[b * 3 + 2] + pos[c * 3 + 2]) / 3 - headCenter[2];
    if (nx * cx + ny * cy + nz * cz < 0) {
      idx[t + 1] = c; idx[t + 2] = b;
      nx = -nx; ny = -ny; nz = -nz;
      const tmp = b; b = c; c = tmp;
    }
    norm[a * 3] += nx; norm[a * 3 + 1] += ny; norm[a * 3 + 2] += nz;
    norm[b * 3] += nx; norm[b * 3 + 1] += ny; norm[b * 3 + 2] += nz;
    norm[c * 3] += nx; norm[c * 3 + 1] += ny; norm[c * 3 + 2] += nz;

    if (t < canon.tris.length && (t / 3) % 2 === 0) {
      wireArr.push(a, b, b, c, c, a);
    }
  }
  for (let i = 0; i < count; i++) {
    const l = Math.hypot(norm[i * 3], norm[i * 3 + 1], norm[i * 3 + 2]) || 1;
    norm[i * 3] /= l; norm[i * 3 + 1] /= l; norm[i * 3 + 2] /= l;
  }

  return makeMeshBuffers(gl, pos, norm, uv, idx, new Uint16Array(wireArr));
}

/**
 * Builds a REAL LOFTED ANATOMICAL 3D HEAD BUST (shoulders base → neck → under-chin shelf →
 * jaw/occiput → full parietal cranium → rounded crown) + sculpted left/right ears!
 *
 * Looks unmistakably like a standard AutoCAD / Blender / ZBrush 3D head mannequin from 360°!
 */
export function buildStandardHeadBust(gl, morph, segLon = 48, includeEars = false) {
  const wm = morph?.widthMul || 1.0;
  const hm = morph?.heightMul || 1.0;
  const dm = morph?.depthMul || 1.0;
  const jm = morph?.jawScale || 1.0;
  const fm = morph?.foreheadScale || 1.0;
  const nm = morph?.neckScale || 1.0;

  // Anatomical cross-section rings: [y, rx, rzFront, rzBack, zCenter, uvV, zone]
  // zone: 0 = shoulders/collar, 1 = neck, 2 = head skin/jaw, 3 = crown/hair
  const rings = [
    [-1.56, 0.01, 0.01, 0.01, -0.22, 1.00, 0], // closed flat bust bottom center
    [-1.56, 1.24 * nm, 0.56, 0.58, -0.24, 0.99, 0], // flat-cut beveled shoulder base
    [-1.46, 1.26 * nm, 0.58, 0.62, -0.24, 0.96, 0], // upper bust rim
    [-1.28, 0.94 * nm, 0.50, 0.55, -0.22, 0.91, 0], // trapezius slope
    [-1.12, 0.50 * nm, 0.42, 0.44, -0.20, 0.86, 1], // neck base
    [-0.90, 0.42 * nm, 0.39, 0.40, -0.22, 0.81, 1], // mid neck
    [-0.68, 0.42 * nm, 0.40, 0.42, -0.20, 0.77, 1], // upper neck / throat
    [-0.62, 0.54 * jm, 0.48 * dm, 0.52 * dm, -0.06, 0.73, 2], // under-chin shelf!
    [-0.44, 0.66 * wm * jm, 0.64 * dm, 0.62 * dm, -0.06, 0.67, 2], // jawline / mandibular angle
    [-0.18, 0.74 * wm, 0.76 * dm, 0.74 * dm, -0.08, 0.59, 2], // cheeks / mouth level
    [ 0.12, 0.79 * wm, 0.77 * dm, 0.84 * dm, -0.10, 0.49, 2], // eyes / upper cheek
    [ 0.42, 0.80 * wm * fm, 0.74 * dm, 0.90 * dm, -0.12, 0.38, 2], // brow / lower forehead
    [ 0.74, 0.77 * wm * fm, 0.68 * dm, 0.90 * dm, -0.14, 0.28, 3], // upper forehead / hairline
    [ 1.02, 0.68 * wm, 0.58 * dm, 0.80 * dm, -0.15, 0.17, 3], // upper cranium
    [ 1.24, 0.48 * wm, 0.40 * dm, 0.58 * dm, -0.16, 0.08, 3], // parietal dome
    [ 1.36, 0.22 * wm, 0.18 * dm, 0.26 * dm, -0.16, 0.03, 3], // near crown apex
    [ 1.40, 0.01, 0.01, 0.01, -0.16, 0.00, 3], // closed crown apex
  ];

  const pos = [];
  const uv = [];
  const norm = [];
  const idx = [];
  const wireArr = [];

  for (let r = 0; r < rings.length; r++) {
    const [rawY, rx, rzF, rzB, zc, v, zone] = rings[r];
    const y = rawY * (zone >= 2 ? (0.94 + (hm - 1.0) * 0.65) : 1.0);
    for (let s = 0; s <= segLon; s++) {
      const u = s / segLon;
      // theta = 0 is straight front (+Z), +-PI is straight back (-Z)
      const theta = (u - 0.5) * Math.PI * 2;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);
      const rz = cosT >= 0 ? rzF : rzB;

      let x = sinT * rx;
      let z = zc + cosT * rz;

      // Smoothly recess the front face pocket when real canonical 468-vertex face sits on top
      // (eliminates bust cheek/jaw poke-through at front & 3/4 angles while keeping clean chin shelf!)
      if (zone === 2 && cosT > 0.12) {
        if (Math.abs(rawY + 0.44) < 0.15) {
          x *= 1.0 + Math.pow(Math.abs(sinT), 2) * 0.02;
        }
        const recess = Math.pow((cosT - 0.12) / 0.88, 1.25) * 0.22;
        z -= recess;
      }

      // Slight occiput rounding on the back of skull
      if (zone >= 2 && cosT < -0.25 && rawY > -0.25 && rawY < 0.90) {
        z -= Math.pow(-cosT - 0.25, 1.4) * 0.06;
      }

      // Subtle flat neck muscles (sternocleidomastoid hint)
      if (zone === 1 && Math.abs(sinT) > 0.35 && cosT > -0.1) {
        x *= 1.0 + Math.sin(Math.abs(sinT) * Math.PI) * 0.04;
      }

      pos.push(x, y, z);
      norm.push(0, 0, 0);
      uv.push(u, v);
    }
  }

  const stride = segLon + 1;
  for (let r = 0; r < rings.length - 1; r++) {
    for (let s = 0; s < segLon; s++) {
      const a = r * stride + s;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      idx.push(a, b, c, b, d, c);
      if (r % 1 === 0 && s % 2 === 0) wireArr.push(a, b, a, c);
    }
  }

  // Optional legacy embedded ears (disabled when head3d.js renders dedicated UV-isolated ear meshes)
  if (includeEars) {
    for (const side of [-1, 1]) {
      appendSculptedEar(pos, norm, uv, idx, wireArr, side, 0.77 * wm, 0.06 * hm, -0.18 * dm);
    }
  }

  // Compute smooth outward normals for entire bust
  const posArr = new Float32Array(pos);
  const normArr = new Float32Array(norm);
  const idxArr = new Uint16Array(idx);
  for (let t = 0; t < idxArr.length; t += 3) {
    const a = idxArr[t], b = idxArr[t + 1], c = idxArr[t + 2];
    const ax = posArr[a * 3], ay = posArr[a * 3 + 1], az = posArr[a * 3 + 2];
    const ux = posArr[b * 3] - ax, uy = posArr[b * 3 + 1] - ay, uz = posArr[b * 3 + 2] - az;
    const vx = posArr[c * 3] - ax, vy = posArr[c * 3 + 1] - ay, vz = posArr[c * 3 + 2] - az;
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    normArr[a * 3] += nx; normArr[a * 3 + 1] += ny; normArr[a * 3 + 2] += nz;
    normArr[b * 3] += nx; normArr[b * 3 + 1] += ny; normArr[b * 3 + 2] += nz;
    normArr[c * 3] += nx; normArr[c * 3 + 1] += ny; normArr[c * 3 + 2] += nz;
  }
  for (let i = 0; i < normArr.length; i += 3) {
    const l = Math.hypot(normArr[i], normArr[i + 1], normArr[i + 2]) || 1;
    normArr[i] /= l; normArr[i + 1] /= l; normArr[i + 2] /= l;
  }

  return makeMeshBuffers(gl, posArr, normArr, new Float32Array(uv), idxArr, new Uint16Array(wireArr));
}

/**
 * Builds an independent sculpted 3D ear mesh for side = -1 (viewer-left / -X)
 * or side = +1 (viewer-right / +X) with clean full-range [0..1, 0..1] planar UVs
 * so ONLY the verified matching ear photo (or clean skin tone) maps onto it!
 */
export function buildSculptedEarMesh(gl, morph, side = -1) {
  const wm = morph?.widthMul || 1.0;
  const hm = morph?.heightMul || 1.0;
  const dm = morph?.depthMul || 1.0;
  const pos = [];
  const norm = [];
  const uv = [];
  const idx = [];
  const wireArr = [];

  const earBaseX = 0.77 * wm;
  const ey = 0.06 * hm;
  const ez = -0.18 * dm;
  appendSculptedEar(pos, norm, uv, idx, wireArr, side, earBaseX, ey, ez);

  const posArr = new Float32Array(pos);
  const normArr = new Float32Array(norm);
  const idxArr = new Uint16Array(idx);
  const ex = side * earBaseX;
  for (let t = 0; t < idxArr.length; t += 3) {
    let a = idxArr[t], b = idxArr[t + 1], c = idxArr[t + 2];
    const ax = posArr[a * 3], ay = posArr[a * 3 + 1], az = posArr[a * 3 + 2];
    const ux = posArr[b * 3] - ax, uy = posArr[b * 3 + 1] - ay, uz = posArr[b * 3 + 2] - az;
    const vx = posArr[c * 3] - ax, vy = posArr[c * 3 + 1] - ay, vz = posArr[c * 3 + 2] - az;
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;
    const cx = (ax + posArr[b * 3] + posArr[c * 3]) / 3 - ex;
    const cy = (ay + posArr[b * 3 + 1] + posArr[c * 3 + 1]) / 3 - ey;
    const cz = (az + posArr[b * 3 + 2] + posArr[c * 3 + 2]) / 3 - ez;
    if (nx * cx + ny * cy + nz * cz < 0) {
      idxArr[t + 1] = c; idxArr[t + 2] = b;
      nx = -nx; ny = -ny; nz = -nz;
    }
    normArr[a * 3] += nx; normArr[a * 3 + 1] += ny; normArr[a * 3 + 2] += nz;
    normArr[b * 3] += nx; normArr[b * 3 + 1] += ny; normArr[b * 3 + 2] += nz;
    normArr[c * 3] += nx; normArr[c * 3 + 1] += ny; normArr[c * 3 + 2] += nz;
  }
  for (let i = 0; i < normArr.length; i += 3) {
    const l = Math.hypot(normArr[i], normArr[i + 1], normArr[i + 2]) || 1;
    normArr[i] /= l; normArr[i + 1] /= l; normArr[i + 2] /= l;
  }
  return makeMeshBuffers(gl, posArr, normArr, new Float32Array(uv), idxArr, new Uint16Array(wireArr));
}

function appendSculptedEar(pos, norm, uv, idx, wireArr, side, ex, ey, ez) {
  const baseVert = pos.length / 3;
  const latN = 12, lonN = 16;
  const erx = 0.088;
  const ery = 0.25;
  const erz = 0.145;
  for (let lat = 0; lat <= latN; lat++) {
    const phi = (lat / latN) * Math.PI - Math.PI * 0.5;
    for (let lon = 0; lon <= lonN; lon++) {
      const th = (lon / lonN) * Math.PI * 2;
      // Flattened C-shaped ear shell tilted slightly backward with gentle helix ridge
      const flare = Math.cos(th) < -1e-6 ? 1.28 : 0.68;
      const conchaDip = (Math.abs(phi) < 0.55 && Math.cos(th) > -0.4 && Math.cos(th) < 0.55) ? -0.018 : 0.0;
      const outSpan = Math.max(0, side * Math.sin(th) + 0.30);
      const x = side * ex + side * (Math.cos(phi) * outSpan * erx * flare + conchaDip);
      const y = ey + Math.sin(phi) * ery;
      const z = ez + Math.cos(phi) * Math.cos(th) * erz - (y - ey) * 0.16;
      pos.push(x, y, z);
      norm.push(0, 0, 0);
      // Clean full-range planar side UV: u=1 faces cheek/front (+Z), u=0 faces back rim (-Z)
      const rawU = clamp(0.5 + ((z - ez) / (erz * 2.2)), 0.04, 0.96);
      const rawV = clamp(0.5 - (y - ey) / (ery * 2.15), 0.04, 0.96);
      uv.push(rawU, rawV);
    }
  }
  const stride = lonN + 1;
  for (let lat = 0; lat < latN; lat++) {
    for (let lon = 0; lon < lonN; lon++) {
      const a = baseVert + lat * stride + lon;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
      if (lat % 2 === 0 && lon % 2 === 0) wireArr.push(a, b, a, c);
    }
  }
}

/**
/**
 * Returns the exact anatomical dimensions of the morphed 3D head bust so hair
 * shells & front PNG overlays lock tightly to the user's real skull size!
 */
export function measureHeadBustDimensions(morph) {
  const wm = morph?.widthMul || 1.0;
  const hm = morph?.heightMul || 1.0;
  const dm = morph?.depthMul || 1.0;
  const fm = morph?.foreheadScale || 1.0;
  const nm = morph?.neckScale || 1.0;
  const hScale = 0.94 + (hm - 1.0) * 0.65;

  const headHalfWidth = 0.79 * wm;
  const foreheadHalfWidth = 0.77 * wm * fm;
  const depthFront = 0.74 * dm;
  const depthBack = 0.90 * dm;
  const crownTopY = 1.40 * hScale;
  const hairlineY = 0.74 * hScale;
  const templeY = 0.42 * hScale;
  const earY = 0.12 * hScale;
  const napeY = -0.56;
  const neckRadius = 0.42 * nm;

  return {
    wm, hm, dm, fm, nm, hScale,
    headHalfWidth,
    foreheadHalfWidth,
    depthFront,
    depthBack,
    crownTopY,
    hairlineY,
    templeY,
    earY,
    napeY,
    neckRadius,
    foreheadRatio: foreheadHalfWidth / Math.max(0.4, headHalfWidth),
  };
}

/**
 * Derives 3D volume, crown lift, back taper/fade, length drop & sculpted wave
 * amplitude from a hairstyle's catalog entry (`id`, `length`, `texture`).
 */
export function getStyleHair3DProfile(style) {
  const id = typeof style === 'string' ? style : (style?.id || '');
  const length = (typeof style === 'object' ? style?.length : '') || 'short';
  const texture = (typeof style === 'object' ? style?.texture : '') || 'straight';

  const presets = {
    'pompadour-fade':   { crownLift: 0.11, sideScale: 0.99,  backScale: 1.00, waveAmp: 0.010, napeV: 0.69, fadeBand: true,  shortTrim: true,  mode: 'short-fade' },
    'textured-quiff':   { crownLift: 0.08, sideScale: 0.995, backScale: 1.005, waveAmp: 0.013, napeV: 0.69, fadeBand: true,  shortTrim: true,  mode: 'short-fade' },
    'classic-sidepart': { crownLift: 0.03, sideScale: 1.00,  backScale: 1.005, waveAmp: 0.003, napeV: 0.70, fadeBand: false, shortTrim: true,  mode: 'short-taper' },
    'french-crop':      { crownLift: 0.025, sideScale: 0.99, backScale: 1.00, waveAmp: 0.006, napeV: 0.68, fadeBand: true,  shortTrim: true,  mode: 'short-fade' },
    'slick-back':       { crownLift: 0.04, sideScale: 0.995, backScale: 1.02, waveAmp: 0.003, napeV: 0.71, fadeBand: true,  shortTrim: true,  mode: 'medium-taper' },
    'textured-pixie':   { crownLift: 0.05, sideScale: 1.005, backScale: 1.015, waveAmp: 0.008, napeV: 0.70, fadeBand: false, shortTrim: true,  mode: 'short-taper' },
    'curtain-flow':     { crownLift: 0.04, sideScale: 1.04,  backScale: 1.04, waveAmp: 0.016, napeV: 0.79, fadeBand: false, shortTrim: false, mode: 'medium' },
    'layered-bob':      { crownLift: 0.03, sideScale: 1.045, backScale: 1.04, waveAmp: 0.006, napeV: 0.80, fadeBand: false, shortTrim: false, mode: 'medium' },
    'curtain-bangs':    { crownLift: 0.04, sideScale: 1.045, backScale: 1.045, waveAmp: 0.013, napeV: 0.84, fadeBand: false, shortTrim: false, mode: 'medium' },
    'butterfly-layers': { crownLift: 0.045, sideScale: 1.065, backScale: 1.065, waveAmp: 0.019, napeV: 0.96, fadeBand: false, shortTrim: false, mode: 'long' },
    'soft-waves':       { crownLift: 0.04, sideScale: 1.06,  backScale: 1.065, waveAmp: 0.022, napeV: 0.96, fadeBand: false, shortTrim: false, mode: 'long' },
  };
  if (presets[id]) return { id, length, texture, ...presets[id] };

  const isLong = length === 'long';
  const isMed = length === 'medium';
  return {
    id, length, texture,
    crownLift: isLong ? 0.04 : 0.045,
    sideScale: isLong ? 1.06 : isMed ? 1.04 : 1.00,
    backScale: isLong ? 1.06 : isMed ? 1.04 : 1.005,
    waveAmp: texture === 'wavy' ? 0.014 : 0.004,
    napeV: isLong ? 0.96 : isMed ? 0.80 : 0.70,
    fadeBand: false,
    shortTrim: !isLong && !isMed,
    mode: isLong ? 'long' : isMed ? 'medium' : 'short-taper',
  };
}

/**
 * Builds the Stage 2 3D Hair Shell mesh directly from the measured head bust
 * dimensions and per-style 3D profile (even snug clearance on front, sides, crown & back!).
 */
export function buildStandardHairShell(gl, morph, radiusMul = 1.032, segLon = 48, profile = null) {
  const dims = measureHeadBustDimensions(morph);
  const { wm, hm, dm, fm } = dims;
  const p = profile || getStyleHair3DProfile(null);

  const sideM = p.sideScale || 1.0;
  const backM = p.backScale || 1.0;
  const lift = p.crownLift || 0.03;
  const waveAmp = p.waveAmp || 0.003;

  // Directly mirrors buildStandardHeadBust radii so clearance is uniform on ALL 4 sides!
  const controlRings = [
    [-1.16, 0.86 * wm * sideM,       0.70 * dm, 0.70 * dm * backM, -0.14, 0.96], // shoulder-drape hem (long hair)
    [-0.84, 0.74 * wm * sideM,       0.66 * dm, 0.66 * dm * backM, -0.10, 0.84], // neck / lower cascade
    [-0.56, 0.64 * wm,               0.62 * dm, 0.62 * dm * backM, -0.07, 0.72], // chin / jaw / nape bottom rim
    [-0.22, 0.74 * wm,               0.74 * dm, 0.74 * dm * backM, -0.08, 0.60], // mid sideburn / lower back hair
    [ 0.12, 0.79 * wm * sideM,       0.76 * dm, 0.84 * dm * backM, -0.10, 0.50], // temple / ear arch / back hair
    [ 0.42, 0.80 * wm * fm * sideM,  0.73 * dm, 0.90 * dm * backM, -0.12, 0.39], // brow / hairline band
    [ 0.74, 0.77 * wm * fm,          0.68 * dm, 0.90 * dm * backM, -0.14, 0.28], // upper hairline / crown base
    [ 1.02 + lift * 0.50, 0.68 * wm, 0.58 * dm, 0.80 * dm * backM, -0.15, 0.17], // full crown dome
    [ 1.24 + lift * 0.80, 0.48 * wm, 0.40 * dm, 0.58 * dm * backM, -0.16, 0.08], // top dome
    [ 1.36 + lift,        0.22 * wm, 0.18 * dm, 0.26 * dm * backM, -0.16, 0.02], // apex ring
    [ 1.40 + lift,        0.01,      0.01,      0.01,              -0.16, 0.00], // crown apex
  ];

  // Subdivide each vertical span smoothly so the crown/side/back silhouette is silky-round!
  const rings = [];
  for (let i = 0; i < controlRings.length - 1; i++) {
    const a = controlRings[i];
    const b = controlRings[i + 1];
    rings.push(a);
    const mid = a.map((val, k) => {
      const m = (val + b[k]) * 0.5;
      if (i >= 4 && (k === 1 || k === 2 || k === 3)) return m * 1.018;
      return m;
    });
    rings.push(mid);
  }
  rings.push(controlRings[controlRings.length - 1]);

  const pos = [];
  const uv = [];
  const norm = [];
  const idx = [];
  const wireArr = [];
  const centerY = 0.24;
  for (let r = 0; r < rings.length; r++) {
    const [rawY, rx, rzF, rzB, zc, v] = rings[r];
    const baseY = rawY * (rawY >= -0.4 ? (0.94 + (hm - 1.0) * 0.65) : 1.0);
    // Lift crown smoothly upward with radiusMul while keeping nape anchored snugly near neck
    const yScale = rawY >= 0.0 ? (1.0 + (radiusMul - 1.0) * 0.72) : 1.0;
    const y = rawY >= 0.0 ? centerY + (baseY - centerY) * yScale : baseY;
    const waveMask = v > 0.16 && v < 0.88 ? Math.sin(((v - 0.16) / 0.72) * Math.PI) : 0;
    for (let s = 0; s <= segLon; s++) {
      const u = s / segLon;
      const theta = (u - 0.5) * Math.PI * 2;
      const sinT = Math.sin(theta), cosT = Math.cos(theta);
      const rz = cosT >= 0 ? rzF : rzB;
      // Subtle 3D sculpted wave ripples on sides & back for wavy/textured styles (2π-periodic!)
      const backOrSide = cosT < 0.35 ? Math.min(1, (0.35 - cosT) / 0.75) : 0;
      const ripple = waveAmp * waveMask * backOrSide * (Math.sin(theta * 6 + v * 11) * 0.65 + Math.cos(theta * 4 - v * 7) * 0.35);
      // Even, snug skull clearance on front, sides & back (zero helmet/balloon gap!)
      const frontLift = (cosT > 0.20 && rawY > 0.28) ? (cosT - 0.20) * (0.022 + lift * 0.14) : 0.0;
      const sideBoost = Math.abs(sinT) * (rawY >= -0.22 && rawY <= 1.25 ? 0.008 : 0.0);
      const backBoost = (cosT < -0.1 && rawY >= -0.45 && rawY <= 1.25) ? (-cosT) * 0.010 : 0.0;
      const x = sinT * (rx * radiusMul + sideBoost + ripple);
      const z = zc + cosT * (rz * radiusMul + backBoost + ripple) + frontLift;
      pos.push(x, y, z);
      const l = Math.hypot(x, y - 0.2, z - zc) || 1;
      norm.push(x / l, (y - 0.2) / l, (z - zc) / l);
      uv.push(u, v);
    }
  }
  const stride = segLon + 1;
  for (let r = 0; r < rings.length - 1; r++) {
    for (let s = 0; s < segLon; s++) {
      const a = r * stride + s, b = a + 1, c = a + stride, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  return makeMeshBuffers(gl, new Float32Array(pos), new Float32Array(norm), new Float32Array(uv), new Uint16Array(idx), new Uint16Array(wireArr));
}

/**
 * Builds an AutoCAD-style XZ Studio Floor Reference Grid right beneath the flat bust base!
 */
export function buildCADFloorGrid(gl, y = -1.58, halfSize = 2.4, divs = 12) {
  const pts = [];
  const axisX = [];
  const axisZ = [];
  const step = (halfSize * 2) / divs;
  for (let i = 0; i <= divs; i++) {
    const p = -halfSize + i * step;
    if (Math.abs(p) < 1e-4) {
      axisX.push(-halfSize, y, 0, halfSize, y, 0);
      axisZ.push(0, y, -halfSize, 0, y, halfSize);
    } else {
      pts.push(-halfSize, y, p, halfSize, y, p);
      pts.push(p, y, -halfSize, p, y, halfSize);
    }
  }
  const mk = (arr) => {
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(arr), gl.STATIC_DRAW);
    return { buf, count: arr.length / 3 };
  };
  return {
    grid: mk(pts),
    axisX: mk(axisX),
    axisZ: mk(axisZ),
  };
}

function makeMeshBuffers(gl, pos, norm, uv, idx, wireIdx) {
  const mkBuf = (type, arr) => {
    const buf = gl.createBuffer();
    gl.bindBuffer(type, buf);
    gl.bufferData(type, arr, gl.STATIC_DRAW);
    return buf;
  };
  return {
    pos: mkBuf(gl.ARRAY_BUFFER, pos),
    norm: mkBuf(gl.ARRAY_BUFFER, norm),
    uv: mkBuf(gl.ARRAY_BUFFER, uv),
    idx: mkBuf(gl.ELEMENT_ARRAY_BUFFER, idx),
    wireIdx: mkBuf(gl.ELEMENT_ARRAY_BUFFER, wireIdx),
    count: idx.length,
    wireCount: wireIdx.length,
    rawPos: pos,
    rawNorm: norm,
    rawUV: uv,
    rawIdx: idx,
  };
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}
