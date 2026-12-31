/**
 * Dressing Sense — v7.0 AutoCAD-Style Standard Anatomical 3D Head Bust Engine.
 *
 * ZERO fisheye lens warp, ZERO egg/sphere look, 100% offline WebGL 1.0:
 *   - Uses Google's Apache-2.0 `canonical_face_model.obj` (468 sculpted human vertices)
 *     paired seamlessly with a lofted anatomical cranium + ears + chin-shelf + neck +
 *     flat-cut beveled shoulders bust (`cad-head-engine.js`).
 *   - Morphs the STANDARD adult head proportions to match the user's real detected
 *     face width, height, jaw width, forehead width, and neck thickness.
 *   - Default ORTHOGRAPHIC CAD camera (toggleable to telephoto 22° portrait perspective).
 *   - AutoCAD-style XZ reference floor grid + live rotating XYZ axis gizmo.
 *   - 3 render modes: `photo`, `clay` (pure sculpted statue), `wire` (CAD wireframe).
 *   - Stage 2 locks a tailored dual-layer 3D hair shell directly to the standard cranium.
 */

import { extractFace3DProps } from './face3d-engine.js';
import { createHairSuppressedCanvas } from './mediapipe-engine.js';
import { LIGHTING_RIGS } from './pro-features.js';
import { HAIRSTYLE_CATALOG } from './catalog.js';
import {
  loadCanonicalFaceOBJ,
  getCanonicalFaceOBJ,
  computeCADMorph,
  buildMorphedCanonicalFace,
  buildStandardHeadBust,
  buildSculptedEarMesh,
  measureHeadBustDimensions,
  getStyleHair3DProfile,
  buildStandardHairShell,
  buildCADFloorGrid,
} from './cad-head-engine.js';
import {
  classifyFaceView,
  sampleCleanSkinTone,
  bakePartByPartCanonicalFace,
  buildVerifiedEarTextures,
  estimateDefaultHairProfile,
  validateOptionalHairPhoto,
  extractPartPreviews,
  measurePartProportions,
} from './face-part-mapper.js';

const EXTRA_CAPS = [
  [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246], // Left eye
  [362, 382, 381, 380, 374, 373, 390, 249, 263, 466, 388, 387, 386, 385, 384, 398], // Right eye
  [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95], // Lips
];

export class OfflineHead3D {
  constructor() {
    this.rotY = 0;          // Full 360° orbit yaw (radians)
    this.rotX = 0.08;       // Subtle elevated AutoCAD orbit pitch (radians)
    this.zoom = 1.0;
    this.showWireframe = false;
    this.showAtlas = false;

    // CAD Viewport controls
    this.viewMode = 'photo';     // 'photo' | 'clay' | 'wire'
    this.projection = 'ortho';   // 'ortho' (zero lens distortion!) | 'persp' (telephoto 22°)
    this.showGrid = true;
    this.lightRigId = 'salon';

    // Stage 1 calibration controls
    this.uvOffsetX = 0;
    this.uvOffsetY = 0;
    this.uvScale = 100;

    this.atlasCanvas = null;
    this.atlasInfo = null;
    this.consensus = null;
    this.faceProps = null;
    this.cadMorph = null;
    this.rawFrames = [];

    // WebGL state
    this.glCanvas = null;
    this.gl = null;
    this.glReady = false;
    this.program = null;
    this.lineProgram = null;
    this.bustBuffers = null;
    this.leftEarBuffers = null;
    this.rightEarBuffers = null;
    this.faceBuffers = null;
    this.hairInnerBuffers = null;
    this.hairBuffers = null;
    this.gridBuffers = null;
    this.hasCanonicalFace = false;
    this.headTex = null;
    this.headTexNoHair = null;
    this.leftEarTex = null;
    this.rightEarTex = null;
    this.faceTex = null;
    this.faceTexNoHair = null;
    this.hasHairSuppressedTex = false;
    this.hairTex = null;
    this.hairTexKey = '';
    this.hairMeshKey = '';
    this.headDims = null;
    this.partReport = null;
    this.partPreviews = null;
    this.partOverrides = {};
    this.livePasteLabel = '';

    this.initWebGL();
    // Kick off 45 KB official canonical head OBJ load immediately (100% offline)
    loadCanonicalFaceOBJ().then(() => {
      if (this.rawFrames.length && this.consensus) {
        this.buildAtlas(this.rawFrames, this.consensus);
      }
    });
  }

  initWebGL() {
    try {
      const c = document.createElement('canvas');
      c.width = 864;
      c.height = 1152;
      const gl = c.getContext('webgl', { antialias: true, alpha: true, preserveDrawingBuffer: true })
        || c.getContext('experimental-webgl', { antialias: true, alpha: true, preserveDrawingBuffer: true });
      if (!gl) return;

      const vsSrc = `
        attribute vec3 aPos;
        attribute vec3 aNorm;
        attribute vec2 aUV;
        uniform mat4 uMVP;
        uniform mat3 uNormMat;
        varying vec3 vNorm;
        varying vec2 vUV;
        void main() {
          gl_Position = uMVP * vec4(aPos, 1.0);
          vNorm = normalize(uNormMat * aNorm);
          vUV = aUV;
        }
      `;

      const fsSrc = `
        precision mediump float;
        uniform sampler2D uTex;
        uniform float uOpacity;
        uniform float uIsHair;
        uniform float uUseClay;
        uniform float uShadeMul;
        uniform vec3 uClayColor;
        uniform vec3 uKeyDir;
        uniform vec3 uFillDir;
        uniform vec3 uKeyTint;
        varying vec3 vNorm;
        varying vec2 vUV;
        void main() {
          vec4 tex = uUseClay > 0.5 ? vec4(uClayColor, 1.0) : texture2D(uTex, vUV);
          if (uIsHair > 0.5 && tex.a < 0.14) discard;
          if (uIsHair < 0.5 && tex.a < 0.14) discard;
          if (tex.a < 0.02) discard;

          vec3 N = normalize(vNorm);
          vec3 keyD = normalize(uKeyDir);
          vec3 fillD = normalize(uFillDir);
          float diffKey = max(dot(N, keyD), 0.0);
          float diffFill = max(dot(N, fillD), 0.0);
          // Subtle specular highlight for crisp CAD clay/statue readability
          vec3 H = normalize(keyD + vec3(0.0, 0.0, 1.0));
          float spec = pow(max(dot(N, H), 0.0), 22.0) * (uUseClay > 0.5 ? 0.14 : (uIsHair > 0.5 ? 0.16 : 0.06));
          float rim = pow(1.0 - max(abs(N.z), 0.0), 2.6);

          float light = uUseClay > 0.5
            ? (0.34 + diffKey * 0.62 + diffFill * 0.24 + rim * 0.14)
            : uIsHair > 0.5
              ? (0.72 + diffKey * 0.34 + diffFill * 0.14 + rim * 0.18)
              : (0.68 + diffKey * 0.34 + diffFill * 0.16 + rim * 0.08);

          vec3 col = tex.rgb * light * uShadeMul * (uIsHair > 0.5 ? vec3(1.0) : uKeyTint) + vec3(spec);
          gl_FragColor = vec4(col, tex.a * uOpacity);
        }
      `;

      const lineVs = `
        attribute vec3 aPos;
        uniform mat4 uMVP;
        void main() { gl_Position = uMVP * vec4(aPos, 1.0); }
      `;
      const lineFs = `
        precision mediump float;
        uniform vec4 uColor;
        void main() { gl_FragColor = uColor; }
      `;

      this.program = createProgram(gl, vsSrc, fsSrc);
      this.lineProgram = createProgram(gl, lineVs, lineFs);
      if (!this.program) return;

      this.glCanvas = c;
      this.gl = gl;
      this.headTex = createTexture(gl, false);
      this.headTexNoHair = createTexture(gl, false);
      this.leftEarTex = createTexture(gl, true);
      this.rightEarTex = createTexture(gl, true);
      this.faceTex = createTexture(gl, true);
      this.faceTexNoHair = createTexture(gl, true);
      this.hairTex = createTexture(gl, false);

      const defaultMorph = computeCADMorph(null);
      this.cadMorph = defaultMorph;
      this.bustBuffers = buildStandardHeadBust(gl, defaultMorph, 48, false);
      this.leftEarBuffers = buildSculptedEarMesh(gl, defaultMorph, -1);
      this.rightEarBuffers = buildSculptedEarMesh(gl, defaultMorph, 1);
      this.hairInnerBuffers = buildStandardHairShell(gl, defaultMorph, 1.032);
      this.hairBuffers = buildStandardHairShell(gl, defaultMorph, 1.068);
      this.gridBuffers = buildCADFloorGrid(gl, -1.62, 2.5, 10);
      this.glReady = true;
    } catch (err) {
      console.warn('WebGL unavailable:', err);
      this.glReady = false;
    }
  }

  setViewMode(mode) {
    if (mode === 'photo' || mode === 'clay' || mode === 'wire') {
      this.viewMode = mode;
      this.showWireframe = mode === 'wire';
    }
  }

  setProjection(proj) {
    this.projection = proj === 'persp' ? 'persp' : 'ortho';
  }

  setLightRig(id) {
    this.lightRigId = id || 'salon';
  }

  setPose(yawDeg, pitchDeg) {
    this.rotY = Math.max(-Math.PI, Math.min(Math.PI, (yawDeg * Math.PI) / 180));
    this.rotX = Math.max(-0.78, Math.min(0.78, (pitchDeg * Math.PI) / 180));
  }

  nudge(dYawRad, dPitchRad) {
    this.rotY += dYawRad;
    if (this.rotY > Math.PI) this.rotY -= Math.PI * 2;
    if (this.rotY < -Math.PI) this.rotY += Math.PI * 2;
    this.rotX = Math.max(-0.78, Math.min(0.78, this.rotX + dPitchRad));
  }

  reset() {
    // Classic AutoCAD establishing view looking slightly down onto bust & floor grid
    this.rotY = 0;
    this.rotX = 0.06;
    this.zoom = 1.0;
  }

  resetCalibration() {
    this.uvOffsetX = 0;
    this.uvOffsetY = 0;
    this.uvScale = 100;
    if (this.rawFrames.length) this.buildAtlas(this.rawFrames, this.consensus);
  }

  setCalibration({ offsetX, offsetY, scale }) {
    if (offsetX !== undefined) this.uvOffsetX = offsetX;
    if (offsetY !== undefined) this.uvOffsetY = offsetY;
    if (scale !== undefined) this.uvScale = scale;
    if (this.rawFrames.length) this.buildAtlas(this.rawFrames, this.consensus);
  }

  clearAtlas() {
    this.atlasCanvas = null;
    this.atlasInfo = null;
    this.consensus = null;
    this.rawFrames = [];
    this.showAtlas = false;
    this.hasCanonicalFace = false;
    this.hasHairSuppressedTex = false;
    this.partReport = null;
    this.partPreviews = null;
    this.partOverrides = {};
    this.hairMeshKey = '';
    this.headDims = null;
    this.livePasteLabel = '';
    this._cachedHairProfile = null;
  }

  exportOBJ() {
    const src = (this.hasCanonicalFace && this.faceBuffers?.rawPos)
      ? this.faceBuffers
      : this.bustBuffers;
    if (!src?.rawPos || !src?.rawIdx) return null;
    const lines = [
      '# Dressing Sense v7.0 — AutoCAD Standard Anatomical 3D Head Bust',
      `# Morph: ${this.cadMorph?.idCode || 'CAD-STD'}`,
      'o DressingSenseHeadBust',
    ];
    for (let i = 0; i < src.rawPos.length; i += 3) {
      lines.push(`v ${src.rawPos[i].toFixed(4)} ${src.rawPos[i + 1].toFixed(4)} ${src.rawPos[i + 2].toFixed(4)}`);
    }
    if (src.rawUV) {
      for (let i = 0; i < src.rawUV.length; i += 2) {
        lines.push(`vt ${src.rawUV[i].toFixed(4)} ${(1 - src.rawUV[i + 1]).toFixed(4)}`);
      }
    }
    if (src.rawNorm) {
      for (let i = 0; i < src.rawNorm.length; i += 3) {
        lines.push(`vn ${src.rawNorm[i].toFixed(4)} ${src.rawNorm[i + 1].toFixed(4)} ${src.rawNorm[i + 2].toFixed(4)}`);
      }
    }
    for (let i = 0; i < src.rawIdx.length; i += 3) {
      const a = src.rawIdx[i] + 1, b = src.rawIdx[i + 1] + 1, c = src.rawIdx[i + 2] + 1;
      lines.push(`f ${a}/${a}/${a} ${b}/${b}/${b} ${c}/${c}/${c}`);
    }
    return lines.join('\n');
  }

  buildAtlas(frames, consensusAnalysis, opts = {}) {
    const valid = (frames || []).filter((f) => f && f.image && f.analysis);
    if (!valid.length) return null;

    this.rawFrames = valid;
    const analysis = consensusAnalysis || valid[0].analysis;
    this.consensus = analysis;
    this.faceProps = extractFace3DProps(analysis, valid.length);

    // Separate explicit optional rear/top hair shots from face frames
    const faceCandidates = valid.filter((f) => f.angleId !== 'back' && f.angleId !== 'top');
    const classified = faceCandidates.map((frame) => ({
      frame,
      view: classifyFaceView(frame.analysis?.landmarks, frame.analysis),
    }));
    const validMP = classified.filter((e) => e.view.valid);

    // Pick primary front-most frame purely from actual nose-vs-cheek alignment (fallback: smallest |yaw|)
    const primaryEntry = validMP.length
      ? [...validMP].sort((a, b) => Math.abs(a.view.noseOffset) - Math.abs(b.view.noseOffset))[0]
      : null;
    const primary = primaryEntry?.frame
      || [...(faceCandidates.length ? faceCandidates : valid)]
        .sort((a, b) => Math.abs(a.analysis.yaw || 0) - Math.abs(b.analysis.yaw || 0))[0];

    const partMetrics = primaryEntry ? measurePartProportions(primary.analysis?.landmarks) : null;
    this.cadMorph = computeCADMorph(analysis, valid, partMetrics);

    const sideNegEntry = validMP.find((e) => e.view.isNegSide) || null;
    const sidePosEntry = validMP.find((e) => e.view.isPosSide) || null;

    // Sanity-check optional Back/Top photos so selfies or blank walls never overwrite hair!
    const rawBack = valid.find((f) => f.angleId === 'back')
      || valid.find((f) => Math.abs(f.analysis.yaw || 0) >= 135);
    const rawTop = valid.find((f) => f.angleId === 'top')
      || valid.find((f) => (f.analysis.pitch || 0) >= 55);
    const backFrame = rawBack && validateOptionalHairPhoto(rawBack) ? rawBack : null;
    const topFrame = rawTop && validateOptionalHairPhoto(rawTop) ? rawTop : null;

    // 1. Sample clean unified skin tone from BOTH cheeks (combined Left+Right median)
    const cleanSkin = primaryEntry
      ? sampleCleanSkinTone(primary)
      : { skinHex: sampleFaceEdgeColors(primary.image, primary.analysis).midHex || analysis.skinHex || '#be8d6c', sideHex: null };
    const skinHex = cleanSkin.skinHex || analysis.skinHex || '#be8d6c';
    const sideSkinHex = skinHex;

    // 2. Estimate natural hair color & wrap automatically (reuse cache during live updates to save mobile CPU!)
    const useCachedHair = Boolean(opts?.skipHairSeg && this._cachedHairProfile);
    const hairProfile = useCachedHair
      ? this._cachedHairProfile
      : estimateDefaultHairProfile(
          primary,
          [sideNegEntry, sidePosEntry].filter(Boolean),
          analysis.naturalHairHex || '#1e1916'
        );
    if (!useCachedHair) this._cachedHairProfile = hairProfile;
    const hairHex = (backFrame && sampleAverageHex(backFrame.image, 0.25, 0.65))
      || (topFrame && sampleAverageHex(topFrame.image, 0.25, 0.75))
      || hairProfile.hairHex;

    // 3. Build clean 1024×512 equirectangular bust atlas (uniform combined-cheek skin tone
    //    across the entire head, temples, ears & neck — zero blotch or cheek-to-bust seam!)
    const aw = 1024, ah = 512;
    const atlas = document.createElement('canvas');
    atlas.width = aw; atlas.height = ah;
    const ctx = atlas.getContext('2d');

    const baseG = ctx.createLinearGradient(0, 0, 0, ah);
    baseG.addColorStop(0.00, sideSkinHex);
    baseG.addColorStop(0.75, sideSkinHex);
    baseG.addColorStop(0.84, shadeHex(sideSkinHex, -10));
    // Matte studio mannequin pedestal collar on shoulders
    baseG.addColorStop(0.89, '#312c29');
    baseG.addColorStop(1.00, '#221e1c');
    ctx.fillStyle = baseG;
    ctx.fillRect(0, 0, aw, ah);

    // Save clean skin-only bust atlas for Stage 2 (+ Hair) so bare-head hair cap
    // NEVER peeks out above or behind the styled hairstyle!
    const atlasNoHair = document.createElement('canvas');
    atlasNoHair.width = aw;
    atlasNoHair.height = ah;
    atlasNoHair.getContext('2d').drawImage(atlas, 0, 0);

    // Smooth auto-estimated natural hair wrap: frames upper hairline (v~0.28)
    // and sweeps cleanly BEHIND both ears (u<0.23 and u>0.77) — zero jaw/cheek bleed!
    // Extended horizontally from -48 to aw+48 before blur so u=0 / u=1 (180° back) has ZERO seam!
    ctx.save();
    ctx.fillStyle = shadeHex(hairHex, 4);
    ctx.filter = 'blur(14px)';
    ctx.beginPath();
    ctx.moveTo(-48, -16);
    ctx.lineTo(aw + 48, -16);
    ctx.lineTo(aw + 48, ah * 0.70);
    ctx.lineTo(aw, ah * 0.70);
    ctx.quadraticCurveTo(aw * 0.85, ah * 0.71, aw * 0.79, ah * 0.56);
    ctx.quadraticCurveTo(aw * 0.76, ah * 0.37, aw * 0.68, ah * 0.32);
    ctx.quadraticCurveTo(aw * 0.59, ah * 0.28, aw * 0.50, ah * 0.28);
    ctx.quadraticCurveTo(aw * 0.41, ah * 0.28, aw * 0.32, ah * 0.32);
    ctx.quadraticCurveTo(aw * 0.24, ah * 0.37, aw * 0.21, ah * 0.56);
    ctx.quadraticCurveTo(aw * 0.15, ah * 0.71, 0, ah * 0.70);
    ctx.lineTo(-48, ah * 0.70);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Strictly 2π-periodic hair strands over crown/back (mathematically seamless at u=0 / u=1!)
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1.5;
    const strandCount = 160;
    for (let i = 0; i < strandCount; i++) {
      const u = i / strandCount;
      const sx = u * aw;
      const t = u * Math.PI * 2;
      const dx1 = Math.sin(t * 3) * 4;
      const dx2 = Math.cos(t * 5) * 3;
      const inFront = sx > aw * 0.24 && sx < aw * 0.76;
      const y0 = inFront ? 0 : ah * 0.04;
      const y1 = inFront ? ah * 0.23 : ah * 0.64;
      for (const shift of [-aw, 0, aw]) {
        if (sx + shift < -12 || sx + shift > aw + 12) continue;
        ctx.beginPath();
        ctx.moveTo(sx + shift, y0);
        ctx.quadraticCurveTo(sx + shift + dx1, ah * 0.26, sx + shift + dx2, y1);
        ctx.stroke();
      }
    }
    ctx.restore();

    // Optional verified Back/Top photos blended ONLY on rear/crown band
    if (backFrame?.image) {
      drawFeatheredAtlasPatch(ctx, backFrame.image, 0, ah * 0.40, aw * 0.38, ah * 0.68, 0.78);
      drawFeatheredAtlasPatch(ctx, backFrame.image, aw, ah * 0.40, aw * 0.38, ah * 0.68, 0.78);
    }
    if (topFrame?.image) {
      drawFeatheredCrownPatch(ctx, topFrame.image, aw, ah * 0.28, 0.80);
    }

    // Soft under-chin shadow on throat ring (makes jawline pop cleanly in 3D!)
    const chinAO = ctx.createLinearGradient(0, ah * 0.71, 0, ah * 0.85);
    chinAO.addColorStop(0.0, 'rgba(18,12,9,0)');
    chinAO.addColorStop(0.45, 'rgba(18,12,9,0.34)');
    chinAO.addColorStop(1.0, 'rgba(18,12,9,0.06)');
    ctx.fillStyle = chinAO;
    ctx.fillRect(0, ah * 0.71, aw, ah * 0.14);
    const nhCtx = atlasNoHair.getContext('2d');
    nhCtx.fillStyle = chinAO;
    nhCtx.fillRect(0, ah * 0.71, aw, ah * 0.14);

    // Track real verified yaw coverage
    let minYaw = 0, maxYaw = 0, hasLeft = false, hasRight = false, hasCenter = false, hasUp = false, hasDown = false;
    for (const e of (validMP.length ? validMP : classified)) {
      const yaw = e.view.valid ? e.view.yawEst : (e.frame.analysis.yaw || 0);
      const pitch = e.frame.analysis.pitch || 0;
      if (yaw < minYaw) minYaw = yaw;
      if (yaw > maxYaw) maxYaw = yaw;
      if (yaw <= -14) hasLeft = true;
      else if (yaw >= 14) hasRight = true;
      else hasCenter = true;
      if (pitch <= -6) hasDown = true;
      if (pitch >= 6) hasUp = true;
    }

    // 4. Rebuild morphed base bust + isolated Left/Right ear meshes + part-locked canonical face!
    this.hasCanonicalFace = false;
    this.hasHairSuppressedTex = false;
    this.partReport = null;

    let leftEarVerified = false;
    let rightEarVerified = false;

    if (this.glReady && this.gl && this.headTex) {
      uploadTexture(this.gl, this.headTex, atlas, false);
      if (this.headTexNoHair) uploadTexture(this.gl, this.headTexNoHair, atlasNoHair, false);
      this.bustBuffers = buildStandardHeadBust(this.gl, this.cadMorph, 48, false);
      this.leftEarBuffers = buildSculptedEarMesh(this.gl, this.cadMorph, -1);
      this.rightEarBuffers = buildSculptedEarMesh(this.gl, this.cadMorph, 1);
      this.headDims = measureHeadBustDimensions(this.cadMorph);
      this.hairMeshKey = '';
      this.hairInnerBuffers = buildStandardHairShell(this.gl, this.cadMorph, 1.032);
      this.hairBuffers = buildStandardHairShell(this.gl, this.cadMorph, 1.068);

      // Extract & strictly verify ears (respects user-approved per-part overrides!)
      const activeOverrides = opts?.partOverrides || this.partOverrides || null;
      const earTextures = buildVerifiedEarTextures(classified, skinHex, activeOverrides);
      leftEarVerified = earTextures.negEar.verified;
      rightEarVerified = earTextures.posEar.verified;
      if (this.leftEarTex) uploadTexture(this.gl, this.leftEarTex, earTextures.negEar.canvas, false);
      if (this.rightEarTex) uploadTexture(this.gl, this.rightEarTex, earTextures.posEar.canvas, false);

      const canon = getCanonicalFaceOBJ();
      if (validMP.length && canon && this.faceTex) {
        const baked = bakePartByPartCanonicalFace(classified, canon.uvs, skinHex, activeOverrides);
        if (baked?.canvas) {
          uploadTexture(this.gl, this.faceTex, baked.canvas, false);
          this.faceBuffers = buildMorphedCanonicalFace(
            this.gl,
            this.cadMorph,
            primaryEntry?.frame?.analysis?.landmarks || null,
            EXTRA_CAPS,
            true // ALWAYS use fixed canonical OBJ UV layout so parts never swap!
          );
          this.hasCanonicalFace = Boolean(this.faceBuffers);
          this.partReport = {
            ...baked.picks.report,
            leftEarVerified,
            rightEarVerified,
            leftEarConf: earTextures.negEar.confidence,
            rightEarConf: earTextures.posEar.confidence,
            hairSource: backFrame || topFrame ? 'photo+auto' : hairProfile.source,
          };
          this.partPreviews = extractPartPreviews(
            baked.picks,
            earTextures,
            baked.canvas,
            skinHex,
            hairProfile,
            partMetrics
          );

          if (this.faceTexNoHair) {
            try {
              const suppressed = createHairSuppressedCanvas(baked.canvas, skinHex);
              uploadTexture(this.gl, this.faceTexNoHair, suppressed, false);
              this.hasHairSuppressedTex = true;
            } catch {}
          }
        }
      }
    }

    const hasSide90 = leftEarVerified || rightEarVerified || Boolean(sideNegEntry || sidePosEntry);
    const hasBack = Boolean(backFrame);
    const hasTop = Boolean(topFrame);
    const coveragePct = Math.min(100, Math.round(
      (hasCenter ? 40 : 28)
      + (hasLeft ? 12 : 0) + (hasRight ? 12 : 0)
      + (leftEarVerified ? 9 : 0) + (rightEarVerified ? 9 : 0)
      + (hasBack ? 10 : 0)
      + (hasTop ? 5 : 0)
      + ((hasUp || hasDown) ? 3 : 0)
    ));
    const isFull360 = hasBack || hasTop || (leftEarVerified && rightEarVerified);

    this.atlasCanvas = atlas;
    this.atlasInfo = {
      viewsUsed: valid.length,
      minYaw: Math.round(minYaw),
      maxYaw: Math.round(maxYaw),
      hasLeft, hasCenter, hasRight, hasUp, hasDown,
      hasSide90, hasBack, hasTop,
      leftEarVerified, rightEarVerified,
      hairAutoEstimated: !topFrame && !backFrame,
      hairSource: backFrame || topFrame ? 'photo+auto' : hairProfile.source,
      coveragePct,
      builtAt: Date.now(),
      engine: this.hasCanonicalFace
        ? (isFull360 ? 'Part-Locked 360° + MP478' : 'Part-Locked CAD + MP478')
        : 'Base 3D Bust (awaiting landmarks)',
      idCode: this.cadMorph.idCode,
      summaryLabel: this.cadMorph.summaryLabel,
    };
    return this.atlasInfo;
  }

  syncHairTexture(hairCanvas, styleId, hairHexFallback, meta = null, colorKey = '', styleObj = null) {
    if (!this.glReady || !this.gl || !hairCanvas) return;
    const headDims = this.headDims || measureHeadBustDimensions(this.cadMorph);
    const profile = getStyleHair3DProfile(styleObj || styleId);
    const key = `${styleId}|${hairCanvas.width}x${hairCanvas.height}|${hairHexFallback}|${colorKey}|${headDims.foreheadRatio.toFixed(2)}|${profile.mode}`;
    if (this.hairTexKey === key) return;

    // Sample dominant rich hair color directly from the chosen hairstyle PNG so the
    // 360° back/sides/top/nape hair ALWAYS matches the front hairstyle color & tint!
    let bg = hairHexFallback || '#221c18';
    try {
      const sc = document.createElement('canvas');
      sc.width = 48; sc.height = 48;
      const sctx = sc.getContext('2d');
      sctx.drawImage(hairCanvas, 0, 0, 48, 48);
      const sd = sctx.getImageData(0, 0, 48, 48).data;
      let r = 0, g = 0, b = 0, cnt = 0;
      for (let i = 0; i < sd.length; i += 4) {
        if (sd[i + 3] < 160) continue;
        const rr = sd[i], gg = sd[i + 1], bb = sd[i + 2];
        const lum = rr * 0.299 + gg * 0.587 + bb * 0.114;
        if (lum < 10 || lum > 205) continue;
        r += rr; g += gg; b += bb; cnt++;
      }
      if (cnt >= 16) {
        const toHex = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
        bg = `#${toHex(r / cnt)}${toHex(g / cnt)}${toHex(b / cnt)}`;
      }
    } catch {}

    const shell = document.createElement('canvas');
    shell.width = 1024;
    shell.height = 512;
    const ctx = shell.getContext('2d');
    ctx.clearRect(0, 0, shell.width, shell.height);

    // 1. Scale the actual styled hair PNG using MEASURED skull/forehead proportions!
    const m = meta || { hairlineY: 0.40, innerWidth: 0.65, innerCenterX: 0.50 };
    const isShortHair = profile.shortTrim;
    const foreheadScale = Math.max(0.94, Math.min(1.07, headDims.foreheadRatio));
    const faceOpeningW = shell.width * 0.405 * foreheadScale;
    const rawDestW = faceOpeningW / Math.max(m.innerWidth, 0.36);
    const destW = Math.round(Math.min(shell.width * 1.02, rawDestW));
    const aspectH = hairCanvas.height / Math.max(1, hairCanvas.width);
    const destH = Math.round(destW * aspectH * (isShortHair ? 0.66 : 1.0));
    const targetHairlineY = shell.height * (isShortHair ? 0.29 : 0.285);
    const dx = Math.round(shell.width * 0.5 - m.innerCenterX * destW);
    const dy = Math.round(targetHairlineY - m.hairlineY * destH);
    ctx.drawImage(hairCanvas, dx, dy, destW, destH);
    // Seamlessly mirror-wrap overhang for very wide cascading hairstyles across u=0 / u=1
    if (dx < 0) ctx.drawImage(hairCanvas, dx + shell.width, dy, destW, destH);
    if (dx + destW > shell.width) ctx.drawImage(hairCanvas, dx - shell.width, dy, destW, destH);

    // Prevent short-hair sideburns from stretching below the chin onto the flared shoulder hem
    if (isShortHair) {
      ctx.save();
      ctx.globalCompositeOperation = 'destination-in';
      const fadeG = ctx.createLinearGradient(0, shell.height * 0.54, 0, shell.height * 0.66);
      fadeG.addColorStop(0.0, 'rgba(0,0,0,1)');
      fadeG.addColorStop(1.0, 'rgba(0,0,0,0)');
      ctx.fillStyle = fadeG;
      ctx.fillRect(0, 0, shell.width, shell.height);
      ctx.restore();
    }

    // 2. Behind the styled front hair ONLY (destination-over), smoothly fill the ENTIRE
    //    360° cranium down to the style's real length (`profile.napeV`: short nape, medium neck, or long shoulders!)
    const napeY = shell.height * profile.napeV;
    const isLongBack = profile.napeV >= 0.78;
    const sideBottomY = shell.height * (isLongBack ? Math.min(0.95, profile.napeV - 0.02) : 0.56);
    ctx.save();
    ctx.globalCompositeOperation = 'destination-over';
    const crownGrad = ctx.createLinearGradient(0, 0, 0, napeY + 8);
    crownGrad.addColorStop(0.00, shadeHex(bg, 6));
    crownGrad.addColorStop(0.32, bg);
    crownGrad.addColorStop(0.76, shadeHex(bg, -8));
    crownGrad.addColorStop(1.00, profile.fadeBand ? 'rgba(28,22,18,0.12)' : shadeHex(bg, -18));
    ctx.fillStyle = crownGrad;
    ctx.filter = 'blur(3px)';
    ctx.beginPath();
    ctx.moveTo(-48, -16);
    ctx.lineTo(shell.width + 48, -16);
    ctx.lineTo(shell.width + 48, napeY);
    ctx.lineTo(shell.width, napeY);
    ctx.quadraticCurveTo(shell.width * 0.85, napeY + 4, shell.width * 0.76, sideBottomY);
    ctx.quadraticCurveTo(shell.width * 0.71, shell.height * 0.30, shell.width * 0.50, shell.height * 0.255);
    ctx.quadraticCurveTo(shell.width * 0.29, shell.height * 0.30, shell.width * 0.24, sideBottomY);
    ctx.quadraticCurveTo(shell.width * 0.15, napeY + 4, 0, napeY);
    ctx.lineTo(-48, napeY);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // 3. Strictly 2π-periodic multi-tone 3D strand texture across top, sides, back & nape
    //    (matching wavy vs straight styles while keeping the face completely open!)
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    const nStrands = 240;
    const waveScale = profile.texture === 'wavy' ? 11 : 4;
    for (let i = 0; i < nStrands; i++) {
      const u = i / nStrands;
      const sx = u * shell.width;
      const isFront = sx > shell.width * 0.30 && sx < shell.width * 0.70;
      const t = u * Math.PI * 2;
      const dx1 = Math.sin(t * (profile.texture === 'wavy' ? 6 : 4)) * waveScale;
      const dx2 = Math.cos(t * 6) * (waveScale * 0.7);
      const yEnd = isFront ? shell.height * 0.24 : napeY;
      const isLight = i % 3 === 0;
      ctx.strokeStyle = isLight ? 'rgba(255,255,255,0.09)' : 'rgba(0,0,0,0.16)';
      ctx.lineWidth = isLight ? 1.5 : 2.1;
      for (const shift of [-shell.width, 0, shell.width]) {
        if (sx + shift < -14 || sx + shift > shell.width + 14) continue;
        ctx.beginPath();
        ctx.moveTo(sx + shift, 4);
        ctx.quadraticCurveTo(sx + shift + dx1, (yEnd + 4) * 0.52, sx + shift + dx2, yEnd);
        ctx.stroke();
      }
    }
    // Soft barber taper-fade band on short faded hairstyles (Pompadour Fade, Quiff, French Crop, Slick Back)
    if (profile.fadeBand) {
      const fadeBand = ctx.createLinearGradient(0, napeY - 46, 0, napeY + 4);
      fadeBand.addColorStop(0.0, 'rgba(0,0,0,0)');
      fadeBand.addColorStop(1.0, 'rgba(20,16,14,0.45)');
      ctx.fillStyle = fadeBand;
      ctx.fillRect(0, napeY - 46, shell.width * 0.27, 50);
      ctx.fillRect(shell.width * 0.73, napeY - 46, shell.width * 0.27, 50);
    }
    ctx.restore();

    uploadTexture(this.gl, this.hairTex, shell, false);
    this.hairTexKey = key;
  }

  render(canvas, state, hairCanvas, opts = {}) {
    const showHair = opts.showHairOn3D !== undefined ? opts.showHairOn3D : (state.hairOn3D && state.layers.showHair);
    const analysis = this.consensus || state.analysis;
    if (!state.baseImage || !analysis) return;

    const cw = 864, ch = 1152;
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw; canvas.height = ch;
    }
    const ctx = canvas.getContext('2d');

    // Clean AutoCAD / Blender-style studio gradient backdrop
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const bg = ctx.createRadialGradient(cw * 0.5, ch * 0.44, 60, cw * 0.5, ch * 0.5, cw * 0.94);
    bg.addColorStop(0, isDark ? '#2d2a26' : '#eee9e1');
    bg.addColorStop(1, isDark ? '#151412' : '#d2cbc2');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, cw, ch);

    if (this.showAtlas && this.atlasCanvas) {
      const aw = cw - 48;
      const ah = Math.round((this.atlasCanvas.height / this.atlasCanvas.width) * aw);
      const ax = 24, ay = Math.round((ch - ah) * 0.5);
      ctx.save();
      ctx.drawImage(this.atlasCanvas, ax, ay, aw, ah);
      ctx.strokeStyle = 'rgba(166,118,66,0.8)';
      ctx.lineWidth = 3;
      ctx.strokeRect(ax, ay, aw, ah);
      ctx.fillStyle = 'rgba(20,17,14,0.84)';
      ctx.beginPath(); ctx.roundRect(ax, ay - 46, 400, 36, 999); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = '600 17px system-ui, sans-serif';
      ctx.fillText(`Standard Bust UV Atlas (${this.atlasInfo?.viewsUsed || 1} views)`, ax + 16, ay - 22);
      ctx.restore();
      return;
    }

    if (!this.atlasCanvas && state.baseImage) {
      this.buildAtlas([{ image: state.baseImage, analysis }], analysis);
    }

    if (this.glReady && this.gl && this.program) {
      this.renderWebGL(ctx, cw, ch, state, hairCanvas, showHair, analysis);
    }

    // Draw AutoCAD-style rotating XYZ Axis Gizmo in bottom-left corner
    drawXYZGizmo(ctx, 74, ch - 96, this.rotX, this.rotY);

    // Crisp top-right badge showing CAD Projection + Mode + Angle
    const yDeg = Math.round((this.rotY * 180) / Math.PI);
    const pDeg = Math.round((this.rotX * 180) / Math.PI);
    const modeLbl = this.viewMode === 'clay' ? 'CLAY' : this.viewMode === 'wire' ? 'CAD WIRE' : 'PHOTO';
    const projLbl = this.projection === 'ortho' ? 'ORTHO' : '22°';
    const stageLbl = showHair ? '+ Hair' : 'Bust';
    const label = `${projLbl} · ${modeLbl} ${stageLbl} · ${yDeg}°/${pDeg}°`;
    ctx.save();
    ctx.font = '600 16px system-ui, sans-serif';
    const lw = ctx.measureText(label).width + 26;
    ctx.fillStyle = 'rgba(18, 16, 14, 0.82)';
    ctx.beginPath(); ctx.roundRect(cw - lw - 18, 18, lw, 34, 999); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillText(label, cw - lw - 5, 41);
    ctx.restore();

    if (this.livePasteLabel) {
      ctx.save();
      ctx.font = '700 17px system-ui, sans-serif';
      const plw = ctx.measureText(this.livePasteLabel).width + 44;
      ctx.fillStyle = 'rgba(20, 90, 56, 0.90)';
      ctx.beginPath(); ctx.roundRect(18, 18, plw, 38, 999); ctx.fill();
      ctx.fillStyle = '#7dffb2';
      ctx.beginPath(); ctx.arc(36, 37, 6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.fillText(this.livePasteLabel, 49, 43);
      ctx.restore();
    }
  }

  renderWebGL(dstCtx, cw, ch, state, hairCanvas, showHair, analysis) {
    const gl = this.gl;
    gl.viewport(0, 0, cw, ch);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    // Keep alpha = 1.0 over opaque bust so feathered face edges never let the pale backdrop bleed through!
    gl.blendFuncSeparate(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA, gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    const aspect = cw / ch;
    const zMul = Math.max(0.65, Math.min(1.85, this.zoom));
    // TRUE AutoCAD Orthographic camera OR telephoto 22° portrait lens (zero fisheye warp!)
    const proj = this.projection === 'ortho'
      ? mat4Ortho((-2.05 * aspect) / zMul, (2.05 * aspect) / zMul, -2.05 / zMul, 2.05 / zMul, 0.1, 30.0)
      : mat4Perspective(0.38, aspect, 0.5, 40.0);
    const camDist = this.projection === 'ortho' ? 8.0 : 9.4 / zMul;
    const view = mat4Translate(0, 0.08, -camDist);
    const rotM = mat4Mul(mat4RotateX(this.rotX), mat4RotateY(this.rotY));
    const mvp = mat4Mul(proj, mat4Mul(view, rotM));
    const normMat = mat3FromMat4(rotM);

    // 0. Draw AutoCAD XZ Floor Reference Grid beneath bust base
    if (this.showGrid && this.gridBuffers && this.lineProgram) {
      gl.useProgram(this.lineProgram);
      gl.uniformMatrix4fv(gl.getUniformLocation(this.lineProgram, 'uMVP'), false, mvp);
      const loc = gl.getAttribLocation(this.lineProgram, 'aPos');
      gl.enableVertexAttribArray(loc);
      const drawLines = (b, col) => {
        gl.uniform4f(gl.getUniformLocation(this.lineProgram, 'uColor'), col[0], col[1], col[2], col[3]);
        gl.bindBuffer(gl.ARRAY_BUFFER, b.buf);
        gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0);
        gl.drawArrays(gl.LINES, 0, b.count);
      };
      drawLines(this.gridBuffers.grid, [0.58, 0.54, 0.49, 0.28]);
      drawLines(this.gridBuffers.axisX, [0.90, 0.34, 0.30, 0.55]);
      drawLines(this.gridBuffers.axisZ, [0.30, 0.56, 0.94, 0.55]);
    }

    const useClay = this.viewMode === 'clay' || this.viewMode === 'wire';
    const rig = LIGHTING_RIGS.find((r) => r.id === this.lightRigId) || LIGHTING_RIGS[0];
    const baseTint = [1.0, 1.0, 1.0];

    // 1. Draw the Standard Anatomical Head Bust (shoulders + neck + chin shelf + occiput + ears!)
    gl.useProgram(this.program);
    gl.uniformMatrix4fv(gl.getUniformLocation(this.program, 'uMVP'), false, mvp);
    gl.uniformMatrix3fv(gl.getUniformLocation(this.program, 'uNormMat'), false, normMat);
    gl.uniform3f(gl.getUniformLocation(this.program, 'uKeyDir'), rig.keyDir[0], rig.keyDir[1], rig.keyDir[2]);
    gl.uniform3f(gl.getUniformLocation(this.program, 'uFillDir'), rig.fillDir[0], rig.fillDir[1], rig.fillDir[2]);
    gl.uniform3f(
      gl.getUniformLocation(this.program, 'uKeyTint'),
      baseTint[0] * rig.tint[0], baseTint[1] * rig.tint[1], baseTint[2] * rig.tint[2]
    );
    gl.uniform3f(gl.getUniformLocation(this.program, 'uClayColor'), 0.85, 0.78, 0.70);
    gl.uniform1f(gl.getUniformLocation(this.program, 'uUseClay'), useClay ? 1.0 : 0.0);
    gl.uniform1f(gl.getUniformLocation(this.program, 'uOpacity'), 1.0);
    gl.uniform1f(gl.getUniformLocation(this.program, 'uIsHair'), 0.0);
    gl.uniform1f(gl.getUniformLocation(this.program, 'uShadeMul'), 1.0);

    gl.activeTexture(gl.TEXTURE0);
    const useHairlessBust = showHair && hairCanvas && this.viewMode !== 'clay' && this.headTexNoHair;
    gl.bindTexture(gl.TEXTURE_2D, useHairlessBust ? this.headTexNoHair : this.headTex);
    gl.uniform1i(gl.getUniformLocation(this.program, 'uTex'), 0);

    bindGeometry(gl, this.program, this.bustBuffers);
    gl.drawElements(gl.TRIANGLES, this.bustBuffers.count, gl.UNSIGNED_SHORT, 0);

    // 1a. Draw isolated UV-locked Left (-X) and Right (+X) Ears
    if (this.leftEarBuffers && this.leftEarTex) {
      gl.bindTexture(gl.TEXTURE_2D, this.leftEarTex);
      bindGeometry(gl, this.program, this.leftEarBuffers);
      gl.drawElements(gl.TRIANGLES, this.leftEarBuffers.count, gl.UNSIGNED_SHORT, 0);
    }
    if (this.rightEarBuffers && this.rightEarTex) {
      gl.bindTexture(gl.TEXTURE_2D, this.rightEarTex);
      bindGeometry(gl, this.program, this.rightEarBuffers);
      gl.drawElements(gl.TRIANGLES, this.rightEarBuffers.count, gl.UNSIGNED_SHORT, 0);
    }

    // 1b. Draw Google's Morphed Canonical 468-Vertex Face seamlessly onto front of bust!
    if (this.hasCanonicalFace && this.faceBuffers) {
      gl.bindTexture(gl.TEXTURE_2D, this.faceTex);
      gl.uniform1f(gl.getUniformLocation(this.program, 'uShadeMul'), 1.00);
      bindGeometry(gl, this.program, this.faceBuffers);
      gl.drawElements(gl.TRIANGLES, this.faceBuffers.count, gl.UNSIGNED_SHORT, 0);
    }

    // 2. Stage 2 ONLY: Dual-layer style-aware 3D hair shell measured to the user's skull!
    if (showHair && hairCanvas && this.viewMode !== 'clay') {
      const styleObj = HAIRSTYLE_CATALOG.find((st) => st.id === state.selectedStyleId) || null;
      const profile = getStyleHair3DProfile(styleObj || state.selectedStyleId);
      const meshKey = `${state.selectedStyleId}|${this.cadMorph?.idCode || 'STD'}|${(this.cadMorph?.widthMul || 1).toFixed(2)}|${(this.cadMorph?.foreheadScale || 1).toFixed(2)}`;
      if (this.hairMeshKey !== meshKey) {
        this.hairInnerBuffers = buildStandardHairShell(gl, this.cadMorph, 1.032, 48, profile);
        this.hairBuffers = buildStandardHairShell(gl, this.cadMorph, 1.068, 48, profile);
        this.hairMeshKey = meshKey;
      }
      const a = state.adjust || {};
      const colorKey = `${a.shadeId || ''}|${a.customHex || ''}|${a.tintStrength || 0}|${a.ombreEnabled ? 1 : 0}|${a.tipHex || ''}|${a.hairBrightness || 100}|${a.hairSaturation || 100}|${a.hueShift || 0}`;
      this.syncHairTexture(
        hairCanvas,
        state.selectedStyleId,
        analysis.naturalHairHex || '#201a16',
        state.overlayMeta[state.selectedStyleId],
        colorKey,
        styleObj
      );
      const userOp = (a.opacity || 97) / 100;
      const s = Math.max(0.82, Math.min(1.30, 1.0 + ((a.scale || 100) - 100) * 0.005));
      const sy = ((a.offsetY || 0) / 1152) * -0.35;
      const hairMVP = mat4Mul(mvp, mat4Mul(mat4Translate(0, sy, 0.01), mat4Scale(s, s, s)));
      gl.uniformMatrix4fv(gl.getUniformLocation(this.program, 'uMVP'), false, hairMVP);
      gl.uniform1f(gl.getUniformLocation(this.program, 'uUseClay'), 0.0);
      gl.uniform1f(gl.getUniformLocation(this.program, 'uIsHair'), 1.0);
      gl.bindTexture(gl.TEXTURE_2D, this.hairTex);

      gl.uniform1f(gl.getUniformLocation(this.program, 'uOpacity'), userOp * 0.90);
      gl.uniform1f(gl.getUniformLocation(this.program, 'uShadeMul'), 0.78);
      bindGeometry(gl, this.program, this.hairInnerBuffers);
      gl.drawElements(gl.TRIANGLES, this.hairInnerBuffers.count, gl.UNSIGNED_SHORT, 0);

      gl.uniform1f(gl.getUniformLocation(this.program, 'uOpacity'), userOp);
      gl.uniform1f(gl.getUniformLocation(this.program, 'uShadeMul'), 1.0);
      bindGeometry(gl, this.program, this.hairBuffers);
      gl.drawElements(gl.TRIANGLES, this.hairBuffers.count, gl.UNSIGNED_SHORT, 0);
    }

    // 3. CAD Wireframe overlay (covers bust + both ears + canonical 468-vertex face!)
    if ((this.showWireframe || this.viewMode === 'wire') && this.lineProgram) {
      gl.useProgram(this.lineProgram);
      // Slight view-space Z bias toward camera keeps wireframe crisp without bleeding through back skull
      const wireMVP = mat4Mul(proj, mat4Mul(mat4Translate(0, 0.08, -camDist + 0.015), rotM));
      gl.uniformMatrix4fv(gl.getUniformLocation(this.lineProgram, 'uMVP'), false, wireMVP);
      const loc = gl.getAttribLocation(this.lineProgram, 'aPos');
      gl.enableVertexAttribArray(loc);

      // Bust wireframe
      gl.uniform4f(gl.getUniformLocation(this.lineProgram, 'uColor'), 0.25, 0.22, 0.20, 0.36);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.bustBuffers.pos);
      gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.bustBuffers.wireIdx);
      gl.drawElements(gl.LINES, this.bustBuffers.wireCount, gl.UNSIGNED_SHORT, 0);

      // Ear wireframes
      for (const eb of [this.leftEarBuffers, this.rightEarBuffers]) {
        if (!eb) continue;
        gl.uniform4f(gl.getUniformLocation(this.lineProgram, 'uColor'), 0.85, 0.56, 0.26, 0.48);
        gl.bindBuffer(gl.ARRAY_BUFFER, eb.pos);
        gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, eb.wireIdx);
        gl.drawElements(gl.LINES, eb.wireCount, gl.UNSIGNED_SHORT, 0);
      }

      // Canonical 468-vertex face wireframe cleanly highlighted on top (depth-tested!)
      if (this.hasCanonicalFace && this.faceBuffers) {
        const faceWireMVP = mat4Mul(proj, mat4Mul(mat4Translate(0, 0.08, -camDist + 0.022), rotM));
        gl.uniformMatrix4fv(gl.getUniformLocation(this.lineProgram, 'uMVP'), false, faceWireMVP);
        gl.uniform4f(gl.getUniformLocation(this.lineProgram, 'uColor'), 0.16, 0.78, 0.50, 0.52);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.faceBuffers.pos);
        gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.faceBuffers.wireIdx);
        gl.drawElements(gl.LINES, this.faceBuffers.wireCount, gl.UNSIGNED_SHORT, 0);
      }
    }

    dstCtx.drawImage(this.glCanvas, 0, 0, cw, ch);
  }
}

/* ---------- Helper: Rotating AutoCAD XYZ Axis Gizmo ---------- */
function drawXYZGizmo(ctx, cx, cy, rotX, rotY) {
  const len = 36;
  const rx = mat4RotateX(rotX);
  const ry = mat4RotateY(rotY);
  const m = mat4Mul(rx, ry);
  const axes = [
    { vec: [1, 0, 0], color: '#ef5350', label: 'X' },
    { vec: [0, 1, 0], color: '#66bb6a', label: 'Y' },
    { vec: [0, 0, 1], color: '#42a5f5', label: 'Z' },
  ];
  const proj = axes.map((a) => {
    const x = m[0] * a.vec[0] + m[4] * a.vec[1] + m[8] * a.vec[2];
    const y = m[1] * a.vec[0] + m[5] * a.vec[1] + m[9] * a.vec[2];
    const z = m[2] * a.vec[0] + m[6] * a.vec[1] + m[10] * a.vec[2];
    return { ...a, x, y, z };
  }).sort((a, b) => a.z - b.z);

  ctx.save();
  ctx.fillStyle = 'rgba(18, 16, 14, 0.56)';
  ctx.beginPath(); ctx.arc(cx, cy, 48, 0, Math.PI * 2); ctx.fill();
  ctx.lineWidth = 3;
  ctx.font = '700 13px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const a of proj) {
    const ex = cx + a.x * len;
    const ey = cy - a.y * len;
    ctx.strokeStyle = a.color;
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(ex, ey); ctx.stroke();
    ctx.fillStyle = a.color;
    ctx.fillText(a.label, cx + a.x * (len + 10), cy - a.y * (len + 10));
  }
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(cx, cy, 3.5, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

/* ---------- WebGL Utilities & Matrices ---------- */
function bindGeometry(gl, program, g) {
  const bind = (name, buf, size) => {
    const loc = gl.getAttribLocation(program, name);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 0, 0);
  };
  bind('aPos', g.pos, 3);
  bind('aNorm', g.norm, 3);
  bind('aUV', g.uv, 2);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.idx);
}
function createProgram(gl, vsSrc, fsSrc) {
  const compile = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { console.error('Shader:', gl.getShaderInfoLog(s)); return null; }
    return s;
  };
  const vs = compile(gl.VERTEX_SHADER, vsSrc), fs = compile(gl.FRAGMENT_SHADER, fsSrc);
  if (!vs || !fs) return null;
  const p = gl.createProgram();
  gl.attachShader(p, vs); gl.attachShader(p, fs); gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { console.error('Link:', gl.getProgramInfoLog(p)); return null; }
  return p;
}
function createTexture(gl, clampX = false) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, clampX ? gl.CLAMP_TO_EDGE : gl.REPEAT);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  return t;
}
function uploadTexture(gl, tex, src, premultiply = false) {
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premultiply ? 1 : 0);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
}
function mat4Ortho(l, r, b, t, n, f) {
  const lr = 1 / (l - r), bt = 1 / (b - t), nf = 1 / (n - f);
  return new Float32Array([-2 * lr, 0, 0, 0, 0, -2 * bt, 0, 0, 0, 0, 2 * nf, 0, (l + r) * lr, (t + b) * bt, (f + n) * nf, 1]);
}
function mat4Perspective(fovY, aspect, near, far) {
  const f = 1.0 / Math.tan(fovY * 0.5), nf = 1.0 / (near - far);
  return new Float32Array([f / aspect, 0, 0, 0, 0, f, 0, 0, 0, 0, (far + near) * nf, -1, 0, 0, 2 * far * near * nf, 0]);
}
function mat4Translate(x, y, z) { return new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1]); }
function mat4Scale(sx, sy, sz) { return new Float32Array([sx, 0, 0, 0, 0, sy, 0, 0, 0, 0, sz, 0, 0, 0, 0, 1]); }
function mat4RotateY(rad) { const c = Math.cos(rad), s = Math.sin(rad); return new Float32Array([c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]); }
function mat4RotateX(rad) { const c = Math.cos(rad), s = Math.sin(rad); return new Float32Array([1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]); }
function mat4Mul(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  }
  return o;
}
function mat3FromMat4(m) { return new Float32Array([m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]]); }
function shadeHex(hex, delta) {
  const s = String(hex || '#be8d6c').trim();
  let r = 190, g = 141, b = 108;
  const rgbMatch = s.match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
  if (rgbMatch) {
    r = Number(rgbMatch[1]);
    g = Number(rgbMatch[2]);
    b = Number(rgbMatch[3]);
  } else {
    const clean = s.replace('#', '');
    if (clean.length >= 6) {
      const pr = parseInt(clean.slice(0, 2), 16);
      const pg = parseInt(clean.slice(2, 4), 16);
      const pb = parseInt(clean.slice(4, 6), 16);
      if (Number.isFinite(pr) && Number.isFinite(pg) && Number.isFinite(pb)) {
        r = pr; g = pg; b = pb;
      }
    }
  }
  return rgbToHex(r + delta, g + delta, b + delta);
}
function rgbToHex(r, g, b) {
  const h = (n) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${h(r)}${h(g)}${h(b)}`;
}
function sampleFaceEdgeColors(img, a) {
  try {
    const iw = img.naturalWidth || img.width || 864, ih = img.naturalHeight || img.height || 1152;
    const fx = (a.hairlineX ?? 0.5) * iw, fyT = (a.hairlineY ?? 0.22) * ih, fyB = (a.chinY ?? (a.hairlineY + a.faceHeight * 0.96)) * ih;
    const fw = Math.max(60, (a.faceWidth ?? 0.34) * iw), fh = Math.max(70, fyB - fyT);
    const cx = Math.max(0, fx - fw * 0.56), cy = Math.max(0, fyT - fh * 0.08);
    const tmp = document.createElement('canvas'); tmp.width = 48; tmp.height = 48;
    tmp.getContext('2d').drawImage(img, cx, cy, Math.min(iw - cx, fw * 1.12), Math.min(ih - cy, fh * 1.16), 0, 0, 48, 48);
    const d = tmp.getContext('2d').getImageData(0, 0, 48, 48).data;
    let mr = 0, mg = 0, mb = 0, mc = 0, er = 0, eg = 0, eb = 0, ec = 0;
    for (let y = 12; y < 38; y++) for (let x = 2; x < 46; x++) {
      const i = (y * 48 + x) * 4, r = d[i], g = d[i + 1], b = d[i + 2];
      const lum = r * 0.299 + g * 0.587 + b * 0.114;
      if (lum < 28 || lum > 240) continue;
      if (y >= 20 && y <= 30 && ((x >= 11 && x <= 18) || (x >= 30 && x <= 37))) { mr += r; mg += g; mb += b; mc++; }
      else if ((x <= 10 || x >= 38) && r > g * 0.96 && r > b * 1.04) { er += r; eg += g; eb += b; ec++; }
    }
    const midHex = mc > 6 ? rgbToHex(mr / mc, mg / mc, mb / mc) : (a.skinHex || '#be8d6c');
    // Keep edgeHex slightly closer to midHex so canonical face melts into bust with minimal tonal seam
    const edgeHex = ec > 8 ? rgbToHex((er / ec) * 0.96, (eg / ec) * 0.96, (eb / ec) * 0.96)
      : rgbToHex(parseInt(midHex.slice(1, 3), 16) * 0.90, parseInt(midHex.slice(3, 5), 16) * 0.88, parseInt(midHex.slice(5, 7), 16) * 0.86);
    return { midHex, edgeHex };
  } catch { return { midHex: a?.skinHex || '#be8d6c', edgeHex: null }; }
}

function sampleAverageHex(img, yStart = 0.25, yEnd = 0.65) {
  try {
    const tmp = document.createElement('canvas');
    tmp.width = 24; tmp.height = 24;
    const tctx = tmp.getContext('2d');
    tctx.drawImage(img, 0, 0, 24, 24);
    const d = tctx.getImageData(0, 0, 24, 24).data;
    const y0 = Math.floor(yStart * 24), y1 = Math.ceil(yEnd * 24);
    let r = 0, g = 0, b = 0, c = 0;
    for (let y = y0; y < y1; y++) for (let x = 6; x < 18; x++) {
      const i = (y * 24 + x) * 4;
      const lum = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
      if (lum < 8 || lum > 245) continue;
      r += d[i]; g += d[i + 1]; b += d[i + 2]; c++;
    }
    return c > 4 ? rgbToHex(r / c, g / c, b / c) : null;
  } catch { return null; }
}

function drawFeatheredAtlasPatch(ctx, img, cx, cy, destW, destH, alpha = 0.92) {
  try {
    const iw = img.naturalWidth || img.width || 640;
    const ih = img.naturalHeight || img.height || 854;
    const cropS = Math.min(iw, ih) * 0.92;
    const sx = (iw - cropS) * 0.5;
    const sy = Math.max(0, (ih - cropS) * 0.35);

    const w = Math.max(32, Math.round(destW));
    const h = Math.max(32, Math.round(destH));
    const patch = document.createElement('canvas');
    patch.width = w; patch.height = h;
    const pctx = patch.getContext('2d');
    pctx.drawImage(img, sx, sy, cropS, cropS, 0, 0, w, h);

    pctx.globalCompositeOperation = 'destination-in';
    pctx.save();
    pctx.translate(w * 0.5, h * 0.5);
    pctx.scale(1, h / w);
    const r = w * 0.49;
    const g = pctx.createRadialGradient(0, 0, r * 0.32, 0, 0, r);
    g.addColorStop(0.0, 'rgba(0,0,0,1)');
    g.addColorStop(0.62, 'rgba(0,0,0,0.88)');
    g.addColorStop(1.0, 'rgba(0,0,0,0)');
    pctx.fillStyle = g;
    pctx.beginPath(); pctx.arc(0, 0, r, 0, Math.PI * 2); pctx.fill();
    pctx.restore();

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.drawImage(patch, cx - w * 0.5, cy - h * 0.5);
    ctx.restore();
  } catch {}
}

function drawFeatheredCrownPatch(ctx, img, aw, bandH, alpha = 0.92) {
  try {
    const iw = img.naturalWidth || img.width || 640;
    const ih = img.naturalHeight || img.height || 640;
    const cropS = Math.min(iw, ih) * 0.86;
    const sx = (iw - cropS) * 0.5;
    const sy = (ih - cropS) * 0.5;

    const h = Math.round(bandH);
    const patch = document.createElement('canvas');
    patch.width = aw; patch.height = h;
    const pctx = patch.getContext('2d');
    pctx.drawImage(img, sx, sy, cropS, cropS, 0, 0, aw, h);

    pctx.globalCompositeOperation = 'destination-in';
    const g = pctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0.0, 'rgba(0,0,0,1)');
    g.addColorStop(0.62, 'rgba(0,0,0,0.86)');
    g.addColorStop(1.0, 'rgba(0,0,0,0)');
    pctx.fillStyle = g;
    pctx.fillRect(0, 0, aw, h);

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.drawImage(patch, 0, 0);
    ctx.restore();
  } catch {}
}
