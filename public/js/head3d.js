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
import { FACE_TRIS, FACE_OVAL } from './face-topology.js';
import { createHairSuppressedCanvas } from './mediapipe-engine.js';
import { LIGHTING_RIGS } from './pro-features.js';
import {
  loadCanonicalFaceOBJ,
  getCanonicalFaceOBJ,
  computeCADMorph,
  buildMorphedCanonicalFace,
  buildStandardHeadBust,
  buildStandardHairShell,
  buildCADFloorGrid,
} from './cad-head-engine.js';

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
    this.faceBuffers = null;
    this.hairInnerBuffers = null;
    this.hairBuffers = null;
    this.gridBuffers = null;
    this.hasCanonicalFace = false;
    this.headTex = null;
    this.faceTex = null;
    this.faceTexNoHair = null;
    this.hasHairSuppressedTex = false;
    this.hairTex = null;
    this.hairTexKey = '';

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
          if (uIsHair > 0.5 && tex.a < 0.06) discard;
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
      this.faceTex = createTexture(gl, true);
      this.faceTexNoHair = createTexture(gl, true);
      this.hairTex = createTexture(gl, false);

      const defaultMorph = computeCADMorph(null);
      this.cadMorph = defaultMorph;
      this.bustBuffers = buildStandardHeadBust(gl, defaultMorph);
      this.hairInnerBuffers = buildStandardHairShell(gl, defaultMorph, 1.045);
      this.hairBuffers = buildStandardHairShell(gl, defaultMorph, 1.072);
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

  buildAtlas(frames, consensusAnalysis) {
    const valid = (frames || []).filter((f) => f && f.image && f.analysis);
    if (!valid.length) return null;

    this.rawFrames = valid;
    const analysis = consensusAnalysis || valid[0].analysis;
    this.consensus = analysis;
    this.faceProps = extractFace3DProps(analysis, valid.length);
    this.cadMorph = computeCADMorph(analysis, valid);

    // Identify explicit 360° angle slots (or infer from pose yaw/pitch when uploaded via Gallery)
    const faceCandidates = valid.filter((f) => f.angleId !== 'back' && f.angleId !== 'top');
    const primary = [...(faceCandidates.length ? faceCandidates : valid)]
      .sort((a, b) => Math.abs(a.analysis.yaw || 0) - Math.abs(b.analysis.yaw || 0))[0];
    const left90Frame = valid.find((f) => f.angleId === 'left90')
      || valid.find((f) => f.angleId !== 'back' && (f.analysis.yaw || 0) <= -58);
    const right90Frame = valid.find((f) => f.angleId === 'right90')
      || valid.find((f) => f.angleId !== 'back' && (f.analysis.yaw || 0) >= 58);
    const backFrame = valid.find((f) => f.angleId === 'back')
      || valid.find((f) => Math.abs(f.analysis.yaw || 0) >= 135);
    const topFrame = valid.find((f) => f.angleId === 'top')
      || valid.find((f) => (f.analysis.pitch || 0) >= 55);

    const edgeColors = sampleFaceEdgeColors(primary.image, primary.analysis);
    const skinHex = edgeColors.midHex || analysis.skinHex || '#be8d6c';
    // Match side-jaw bust tone closer to cheek midtone so MP478 blends seamlessly into the bust!
    const sideSkinHex = edgeColors.edgeHex || shadeHex(skinHex, -8);
    const hairHex = (backFrame && sampleAverageHex(backFrame.image, 0.25, 0.65))
      || (topFrame && sampleAverageHex(topFrame.image, 0.25, 0.75))
      || analysis.naturalHairHex || '#1e1916';

    // 1. Build clean 1024×512 equirectangular texture for the standard anatomical bust
    const aw = 1024, ah = 512;
    const atlas = document.createElement('canvas');
    atlas.width = aw; atlas.height = ah;
    const ctx = atlas.getContext('2d');

    const baseG = ctx.createLinearGradient(0, 0, 0, ah);
    baseG.addColorStop(0.00, shadeHex(hairHex, 2));
    baseG.addColorStop(0.24, shadeHex(hairHex, 4));
    baseG.addColorStop(0.32, shadeHex(sideSkinHex, -6));
    baseG.addColorStop(0.56, sideSkinHex);
    baseG.addColorStop(0.75, shadeHex(sideSkinHex, -12));
    baseG.addColorStop(0.84, shadeHex(sideSkinHex, -22));
    // Matte studio mannequin pedestal collar on shoulders
    baseG.addColorStop(0.89, '#312c29');
    baseG.addColorStop(1.00, '#221e1c');
    ctx.fillStyle = baseG;
    ctx.fillRect(0, 0, aw, ah);

    // Smooth dark natural hair wrap covering back skull & nape down to neck
    ctx.save();
    ctx.fillStyle = shadeHex(hairHex, 6);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(aw, 0);
    ctx.lineTo(aw, ah * 0.72);
    ctx.quadraticCurveTo(aw * 0.76, ah * 0.74, aw * 0.67, ah * 0.56);
    ctx.quadraticCurveTo(aw * 0.63, ah * 0.34, aw * 0.50, ah * 0.30);
    ctx.quadraticCurveTo(aw * 0.37, ah * 0.34, aw * 0.33, ah * 0.56);
    ctx.quadraticCurveTo(aw * 0.24, ah * 0.74, 0, ah * 0.72);
    ctx.closePath();
    ctx.filter = 'blur(12px)';
    ctx.fill();
    ctx.restore();

    // Subtle procedural rear hair streaks fallback (blends smoothly beneath real Back/Top photos!)
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 160; i++) {
      const sx = (i / 160) * aw;
      const inFront = sx > aw * 0.37 && sx < aw * 0.63;
      ctx.beginPath();
      ctx.moveTo(sx, inFront ? 0 : ah * 0.04);
      ctx.quadraticCurveTo(sx + Math.sin(i * 0.7) * 5, ah * 0.36, sx + Math.cos(i * 0.5) * 3, inFront ? ah * 0.27 : ah * 0.68);
      ctx.stroke();
    }
    ctx.restore();

    // --- v8.0 REAL 360° PHOTO-TO-BUST STITCHING ---
    // Stamp real feathered side profiles (±90°), seamless wrapped Back (180°), and Top Crown!
    if (left90Frame?.image) {
      drawFeatheredAtlasPatch(ctx, left90Frame.image, aw * 0.25, ah * 0.44, aw * 0.32, ah * 0.66, 0.90);
    }
    if (right90Frame?.image) {
      drawFeatheredAtlasPatch(ctx, right90Frame.image, aw * 0.75, ah * 0.44, aw * 0.32, ah * 0.66, 0.90);
    }
    if (backFrame?.image) {
      // Stamp seamlessly across BOTH u=0.0 and u=1.0 edges so 180° back view has zero seam!
      drawFeatheredAtlasPatch(ctx, backFrame.image, 0, ah * 0.40, aw * 0.42, ah * 0.74, 0.94);
      drawFeatheredAtlasPatch(ctx, backFrame.image, aw, ah * 0.40, aw * 0.42, ah * 0.74, 0.94);
    }
    if (topFrame?.image) {
      // Stamp real top crown hair / parting across the upper crown UV band (v = 0.0..0.30)
      drawFeatheredCrownPatch(ctx, topFrame.image, aw, ah * 0.31, 0.92);
    }

    let minYaw = 0, maxYaw = 0, hasLeft = false, hasRight = false, hasCenter = false, hasUp = false, hasDown = false;
    const uvScaleMul = (this.uvScale || 100) / 100;
    const uvShiftX = (this.uvOffsetX / 100) * aw * 0.14;
    const uvShiftY = (this.uvOffsetY / 100) * ah * 0.14;

    const willUseCanonical = Boolean(
      this.glReady && this.gl && this.headTex && this.faceTex
      && getCanonicalFaceOBJ()
      && faceCandidates.some((f) => f.analysis?.landmarks?.length >= 468)
    );

    const ordered = [...faceCandidates].sort((a, b) => Math.abs(b.analysis.yaw || 0) - Math.abs(a.analysis.yaw || 0));
    for (const fr of ordered) {
      const a = fr.analysis;
      const yaw = Math.max(-65, Math.min(65, a.yaw || 0));
      const pitch = Math.max(-28, Math.min(28, a.pitch || 0));
      if (yaw < minYaw) minYaw = yaw;
      if (yaw > maxYaw) maxYaw = yaw;
      if (yaw <= -10) hasLeft = true;
      else if (yaw >= 10) hasRight = true;
      else hasCenter = true;
      if (pitch <= -6) hasDown = true;
      if (pitch >= 6) hasUp = true;

      if (willUseCanonical) continue;

      const iw = fr.image.naturalWidth || fr.image.width || 864;
      const ih = fr.image.naturalHeight || fr.image.height || 1152;
      const fx = (a.hairlineX ?? 0.5) * iw;
      const fyTop = (a.hairlineY ?? 0.22) * ih;
      const fyBot = (a.chinY ?? (a.hairlineY + a.faceHeight * 0.96)) * ih;
      const fw = Math.max(80, (a.faceWidth ?? 0.34) * iw);
      const fh = Math.max(90, fyBot - fyTop);
      const cropX = Math.max(0, fx - fw * 0.56);
      const cropY = Math.max(0, fyTop - fh * 0.14);
      const cropW = Math.min(iw - cropX, fw * 1.12);
      const cropH = Math.min(ih - cropY, fh * 1.28);

      const destW = Math.round(aw * 0.245 * uvScaleMul);
      const destH = Math.round(ah * 0.44 * uvScaleMul);
      const patch = document.createElement('canvas');
      patch.width = destW; patch.height = destH;
      const pctx = patch.getContext('2d');
      pctx.drawImage(fr.image, cropX, cropY, cropW, cropH, 0, 0, destW, destH);
      pctx.globalCompositeOperation = 'destination-in';
      pctx.save();
      pctx.translate(destW * 0.5, destH * 0.5);
      pctx.scale(1, destH / destW);
      const r = destW * 0.49;
      const mg = pctx.createRadialGradient(0, 0, r * 0.36, 0, 0, r);
      mg.addColorStop(0.0, 'rgba(0,0,0,1)');
      mg.addColorStop(0.65, 'rgba(0,0,0,0.92)');
      mg.addColorStop(1.0, 'rgba(0,0,0,0)');
      pctx.fillStyle = mg;
      pctx.beginPath(); pctx.arc(0, 0, r, 0, Math.PI * 2); pctx.fill();
      pctx.restore();

      const dx = aw * 0.5 + (yaw / 360) * aw + uvShiftX;
      const dy = ah * 0.52 - (pitch / 180) * ah * 0.2 + uvShiftY;
      ctx.save();
      ctx.globalAlpha = Math.abs(yaw) <= 10 ? 0.92 : 0.72;
      ctx.drawImage(patch, dx - destW * 0.5, dy - destH * 0.5);
      ctx.restore();
    }

    // Soft under-chin shadow on throat ring (makes jawline pop cleanly in 3D!)
    const chinAO = ctx.createLinearGradient(0, ah * 0.71, 0, ah * 0.85);
    chinAO.addColorStop(0.0, 'rgba(18,12,9,0)');
    chinAO.addColorStop(0.45, 'rgba(18,12,9,0.34)');
    chinAO.addColorStop(1.0, 'rgba(18,12,9,0.06)');
    ctx.fillStyle = chinAO;
    ctx.fillRect(0, ah * 0.71, aw, ah * 0.14);

    // 2. Rebuild morphed standard anatomical bust + canonical 468-vertex sculpted face!
    this.hasCanonicalFace = false;
    this.hasHairSuppressedTex = false;

    const mpPrimary = [...faceCandidates]
      .filter((f) => f.analysis?.landmarks?.length >= 468)
      .sort((a, b) => Math.abs(a.analysis.yaw || 0) - Math.abs(b.analysis.yaw || 0))[0];

    if (this.glReady && this.gl && this.headTex) {
      uploadTexture(this.gl, this.headTex, atlas, false);
      this.bustBuffers = buildStandardHeadBust(this.gl, this.cadMorph);
      this.hairInnerBuffers = buildStandardHairShell(this.gl, this.cadMorph, 1.045);
      this.hairBuffers = buildStandardHairShell(this.gl, this.cadMorph, 1.072);

      if (mpPrimary && getCanonicalFaceOBJ() && this.faceTex) {
        const bakedFace = bakeCanonicalFaceTexture(mpPrimary, faceCandidates);
        uploadTexture(this.gl, this.faceTex, bakedFace, false);
        this.faceBuffers = buildMorphedCanonicalFace(
          this.gl,
          this.cadMorph,
          mpPrimary.analysis.landmarks,
          EXTRA_CAPS
        );
        this.hasCanonicalFace = !!this.faceBuffers;

        if (this.faceTexNoHair) {
          try {
            const suppressed = createHairSuppressedCanvas(bakedFace, skinHex);
            uploadTexture(this.gl, this.faceTexNoHair, suppressed, false);
            this.hasHairSuppressedTex = true;
          } catch {}
        }
      }
    }

    const hasSide90 = Boolean(left90Frame || right90Frame);
    const hasBack = Boolean(backFrame);
    const hasTop = Boolean(topFrame);
    const coveragePct = Math.min(100, Math.round(
      (hasCenter ? 32 : 24)
      + (hasLeft ? 10 : 0) + (hasRight ? 10 : 0)
      + (left90Frame ? 11 : 0) + (right90Frame ? 11 : 0)
      + (hasBack ? 14 : 0)
      + (hasTop ? 9 : 0)
      + ((hasUp || hasDown) ? 3 : 0)
    ));
    const isFull360 = hasBack || hasTop || (Boolean(left90Frame) && Boolean(right90Frame));

    this.atlasCanvas = atlas;
    this.atlasInfo = {
      viewsUsed: valid.length,
      minYaw: Math.round(minYaw),
      maxYaw: Math.round(maxYaw),
      hasLeft, hasCenter, hasRight, hasUp, hasDown,
      hasSide90, hasBack, hasTop,
      coveragePct,
      builtAt: Date.now(),
      engine: this.hasCanonicalFace
        ? (isFull360 ? 'CAD 360° + MP478' : 'CAD Bust + MP478')
        : (isFull360 ? 'CAD 360° Copy' : 'CAD Bust 3D'),
      idCode: this.cadMorph.idCode,
      summaryLabel: this.cadMorph.summaryLabel,
    };
    return this.atlasInfo;
  }

  syncHairTexture(hairCanvas, styleId, hairHexFallback, meta = null) {
    if (!this.glReady || !this.gl || !hairCanvas) return;
    const key = `${styleId}|${hairCanvas.width}x${hairCanvas.height}|${hairHexFallback}`;
    const shell = document.createElement('canvas');
    shell.width = 1024;
    shell.height = 512;
    const ctx = shell.getContext('2d');
    ctx.clearRect(0, 0, shell.width, shell.height);

    // Smooth dark rear/crown hair cap tailored to standard cranium back/sides
    const bg = hairHexFallback || '#221c18';
    ctx.save();
    ctx.fillStyle = bg;
    ctx.filter = 'blur(6px)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(shell.width, 0);
    ctx.lineTo(shell.width, shell.height * 0.72);
    ctx.quadraticCurveTo(shell.width * 0.78, shell.height * 0.72, shell.width * 0.67, shell.height * 0.56);
    ctx.quadraticCurveTo(shell.width * 0.62, shell.height * 0.28, shell.width * 0.50, shell.height * 0.24);
    ctx.quadraticCurveTo(shell.width * 0.38, shell.height * 0.28, shell.width * 0.33, shell.height * 0.56);
    ctx.quadraticCurveTo(shell.width * 0.22, shell.height * 0.72, 0, shell.height * 0.72);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Subtle curved strand highlights so rear/side cranium reads as real hair, not a flat helmet
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 1.8;
    for (let i = 0; i < 180; i++) {
      const sx = (i / 180) * shell.width;
      const inFront = sx > shell.width * 0.37 && sx < shell.width * 0.63;
      if (inFront) continue;
      ctx.beginPath();
      ctx.moveTo(sx, shell.height * 0.02);
      ctx.quadraticCurveTo(sx + Math.sin(i * 0.8) * 6, shell.height * 0.35, sx + Math.cos(i * 0.6) * 4, shell.height * 0.68);
      ctx.stroke();
    }
    ctx.restore();

    const m = meta || { hairlineY: 0.40, innerWidth: 0.65, innerCenterX: 0.50 };
    const faceOpeningW = shell.width * 0.236;
    const destW = Math.round(faceOpeningW / Math.max(m.innerWidth, 0.36));
    const destH = Math.round(destW * (hairCanvas.height / Math.max(1, hairCanvas.width)));
    const targetHairlineY = shell.height * 0.282;
    const dx = Math.round(shell.width * 0.5 - m.innerCenterX * destW);
    const dy = Math.round(targetHairlineY - m.hairlineY * destH);
    ctx.drawImage(hairCanvas, dx, dy, destW, destH);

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
  }

  renderWebGL(dstCtx, cw, ch, state, hairCanvas, showHair, analysis) {
    const gl = this.gl;
    gl.viewport(0, 0, cw, ch);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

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
    const baseTint = useClay ? [1.0, 1.0, 1.0] : (this.faceProps?.keyTint || [1.0, 1.0, 1.0]);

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
    gl.bindTexture(gl.TEXTURE_2D, this.headTex);
    gl.uniform1i(gl.getUniformLocation(this.program, 'uTex'), 0);

    bindGeometry(gl, this.program, this.bustBuffers);
    gl.drawElements(gl.TRIANGLES, this.bustBuffers.count, gl.UNSIGNED_SHORT, 0);

    // 1b. Draw Google's Morphed Canonical 468-Vertex Face seamlessly onto front of bust!
    if (this.hasCanonicalFace && this.faceBuffers) {
      const useNoHair = showHair && this.hasHairSuppressedTex && this.faceTexNoHair && !useClay;
      gl.bindTexture(gl.TEXTURE_2D, useNoHair ? this.faceTexNoHair : this.faceTex);
      gl.uniform1f(gl.getUniformLocation(this.program, 'uShadeMul'), 1.02);
      bindGeometry(gl, this.program, this.faceBuffers);
      gl.drawElements(gl.TRIANGLES, this.faceBuffers.count, gl.UNSIGNED_SHORT, 0);
    }

    // 2. Stage 2 ONLY: Dual-layer 3D hair shell tailored snugly to the standard cranium!
    if (showHair && hairCanvas && this.viewMode !== 'clay') {
      this.syncHairTexture(
        hairCanvas,
        state.selectedStyleId,
        analysis.naturalHairHex || '#201a16',
        state.overlayMeta[state.selectedStyleId]
      );
      const userOp = (state.adjust.opacity || 97) / 100;
      const s = 1.0 + ((state.adjust.scale || 100) - 100) * 0.002;
      const sy = ((state.adjust.offsetY || 0) / 1152) * -0.35;
      const hairMVP = mat4Mul(mvp, mat4Mul(mat4Translate(0, sy, 0.01), mat4Scale(s, s, s)));
      gl.uniformMatrix4fv(gl.getUniformLocation(this.program, 'uMVP'), false, hairMVP);
      gl.uniform1f(gl.getUniformLocation(this.program, 'uUseClay'), 0.0);
      gl.uniform1f(gl.getUniformLocation(this.program, 'uIsHair'), 1.0);
      gl.bindTexture(gl.TEXTURE_2D, this.hairTex);

      gl.uniform1f(gl.getUniformLocation(this.program, 'uOpacity'), userOp * 0.85);
      gl.uniform1f(gl.getUniformLocation(this.program, 'uShadeMul'), 0.72);
      bindGeometry(gl, this.program, this.hairInnerBuffers);
      gl.drawElements(gl.TRIANGLES, this.hairInnerBuffers.count, gl.UNSIGNED_SHORT, 0);

      gl.uniform1f(gl.getUniformLocation(this.program, 'uOpacity'), userOp);
      gl.uniform1f(gl.getUniformLocation(this.program, 'uShadeMul'), 1.0);
      bindGeometry(gl, this.program, this.hairBuffers);
      gl.drawElements(gl.TRIANGLES, this.hairBuffers.count, gl.UNSIGNED_SHORT, 0);
    }

    // 3. CAD Wireframe overlay (covers BOTH bust + canonical 468-vertex face!)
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

/* ---------- Canonical Face Texture Baker (1024×1024 POT + Feathered Oval) ---------- */
function bakeCanonicalFaceTexture(primary, allFrames) {
  const cw = 1024, ch = 1024;
  const out = document.createElement('canvas');
  out.width = cw; out.height = ch;
  const ctx = out.getContext('2d');
  ctx.drawImage(primary.image, 0, 0, cw, ch);

  const pLm = primary.analysis.landmarks;
  if (!pLm || pLm.length < 468) return out;

  const bestLeft = allFrames
    .filter((f) => f !== primary && f.analysis?.landmarks?.length >= 468 && (f.analysis.yaw || 0) <= -14)
    .sort((a, b) => Math.abs((a.analysis.yaw || 0) + 28) - Math.abs((b.analysis.yaw || 0) + 28))[0];
  const bestRight = allFrames
    .filter((f) => f !== primary && f.analysis?.landmarks?.length >= 468 && (f.analysis.yaw || 0) >= 14)
    .sort((a, b) => Math.abs((a.analysis.yaw || 0) - 28) - Math.abs((b.analysis.yaw || 0) - 28))[0];

  const midX = pLm[168].x;
  const blendSide = (srcFrame, side) => {
    if (!srcFrame) return;
    const sLm = srcFrame.analysis.landmarks;
    const sw = srcFrame.image.naturalWidth || srcFrame.image.width || 864;
    const sh = srcFrame.image.naturalHeight || srcFrame.image.height || 1152;
    ctx.save();
    for (let t = 0; t < FACE_TRIS.length / 3; t++) {
      const a = FACE_TRIS[t * 3], b = FACE_TRIS[t * 3 + 1], c = FACE_TRIS[t * 3 + 2];
      const cx = (pLm[a].x + pLm[b].x + pLm[c].x) / 3;
      const dx = side === 'left' ? (midX - cx) : (cx - midX);
      if (dx < 0.095) continue;
      ctx.globalAlpha = Math.min(0.68, (dx - 0.095) * 4.5);
      drawTexturedTri(
        ctx, srcFrame.image,
        sLm[a].x * sw, sLm[a].y * sh, sLm[b].x * sw, sLm[b].y * sh, sLm[c].x * sw, sLm[c].y * sh,
        pLm[a].x * cw, pLm[a].y * ch, pLm[b].x * cw, pLm[b].y * ch, pLm[c].x * cw, pLm[c].y * ch
      );
    }
    ctx.restore();
  };
  blendSide(bestLeft, 'left');
  blendSide(bestRight, 'right');

  // Softly feather outer FACE_OVAL so real face melts seamlessly onto the sculpted bust!
  if (FACE_OVAL?.length >= 12) {
    let ox = 0, oy = 0;
    for (const idx of FACE_OVAL) { ox += pLm[idx].x; oy += pLm[idx].y; }
    ox = (ox / FACE_OVAL.length) * cw;
    oy = (oy / FACE_OVAL.length) * ch;
    const mask = document.createElement('canvas');
    mask.width = cw; mask.height = ch;
    const mctx = mask.getContext('2d');
    mctx.filter = 'blur(28px)';
    mctx.fillStyle = '#000';
    mctx.beginPath();
    FACE_OVAL.forEach((idx, k) => {
      const vx = ox + (pLm[idx].x * cw - ox) * 0.92;
      const vy = oy + (pLm[idx].y * ch - oy) * 0.92;
      if (k === 0) mctx.moveTo(vx, vy); else mctx.lineTo(vx, vy);
    });
    mctx.closePath(); mctx.fill();
    ctx.save();
    ctx.globalCompositeOperation = 'destination-in';
    ctx.drawImage(mask, 0, 0);
    ctx.restore();
  }
  return out;
}

function drawTexturedTri(ctx, img, sx0, sy0, sx1, sy1, sx2, sy2, dx0, dy0, dx1, dy1, dx2, dy2) {
  const denom = (sx1 - sx0) * (sy2 - sy0) - (sx2 - sx0) * (sy1 - sy0);
  if (Math.abs(denom) < 1e-4) return;
  ctx.save();
  ctx.beginPath(); ctx.moveTo(dx0, dy0); ctx.lineTo(dx1, dy1); ctx.lineTo(dx2, dy2); ctx.closePath(); ctx.clip();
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
  const clean = (hex || '#be8d6c').replace('#', '');
  const r = Math.max(0, Math.min(255, parseInt(clean.slice(0, 2), 16) + delta));
  const g = Math.max(0, Math.min(255, parseInt(clean.slice(2, 4), 16) + delta));
  const b = Math.max(0, Math.min(255, parseInt(clean.slice(4, 6), 16) + delta));
  return `rgb(${r},${g},${b})`;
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
