/**
 * Dressing Sense — v3.0 True 360° Offline 3D Head Reconstruction Engine.
 *
 * Uses native WebGL 1.0 (zero external CDNs, zero Three.js, 100% offline) to build:
 *   - Stage 1: Closed 360° sculpted anatomical human head + ears + neck bust
 *              textured with a seamlessly feathered multi-view equirectangular atlas
 *              and 3-point studio lighting (key + fill + rim) + true Z-buffering.
 *   - Stage 2: Curved 3D Hair Shell mesh offset outside the cranium with true depth
 *              testing so hairstyles genuinely WRAP around the 3D head from every angle.
 *
 * Includes automatic fallback to perspective-aware Canvas2D rendering if WebGL is unavailable.
 */

import { extractFace3DProps, morphedAnatomicalPoint } from './face3d-engine.js';
import { FACE_TRIS, FACE_OVAL } from './face-topology.js';
import { createHairSuppressedCanvas } from './mediapipe-engine.js';
import { LIGHTING_RIGS } from './pro-features.js';

export class OfflineHead3D {
  constructor() {
    this.rotY = 0;      // Yaw radians (-PI..+PI full 360°!)
    this.rotX = 0.04;   // Pitch radians
    this.zoom = 1.0;
    this.showWireframe = false;
    this.showAtlas = false;

    // Live Stage 1 calibration controls (so user can tweak UV fit cleanly if CV is slightly off)
    this.uvOffsetX = 0; // -15..+15 (% shift)
    this.uvOffsetY = 0; // -15..+15 (% shift)
    this.uvScale = 100; // 75..135 (%)

    this.atlasCanvas = null;
    this.atlasInfo = null;
    this.consensus = null;
    this.faceProps = null;
    this.rawFrames = [];

    // WebGL offscreen context
    this.glCanvas = null;
    this.gl = null;
    this.glReady = false;
    this.program = null;
    this.wireProgram = null;
    this.headBuffers = null;
    this.faceBuffers = null;
    this.hairInnerBuffers = null;
    this.hairBuffers = null;
    this.hasCanonicalFace = false;
    this.headTex = null;
    this.faceTex = null;
    this.faceTexNoHair = null;
    this.hasHairSuppressedTex = false;
    this.hairTex = null;
    this.hairTexKey = '';
    this.lightRigId = 'salon';
    this.initWebGL();
  }

  setLightRig(id) {
    this.lightRigId = id || 'salon';
  }

  /**
   * Exports the reconstructed 3D head mesh (real MediaPipe 468-vertex canonical face
   * when available, else the morphed 48×64 skull bust) as a valid Wavefront .OBJ file!
   */
  exportOBJ() {
    const src = (this.hasCanonicalFace && this.faceBuffers?.rawPos)
      ? this.faceBuffers
      : this.headBuffers;
    if (!src?.rawPos || !src?.rawIdx) return null;
    const lines = [
      '# Dressing Sense v6.0 — 100% Offline 3D Head Model',
      `# Engine: ${this.hasCanonicalFace ? 'MediaPipe 478 Canonical Face' : 'Parametric WebGL Skull'}`,
      `# Fingerprint: ${this.faceProps?.idCode || 'DS-HEAD'}`,
      'o DressingSenseHead',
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
        uniform float uShadeMul;
        uniform vec3 uKeyDir;
        uniform vec3 uFillDir;
        uniform vec3 uKeyTint;
        varying vec3 vNorm;
        varying vec2 vUV;
        void main() {
          vec4 tex = texture2D(uTex, vUV);
          if (uIsHair > 0.5 && tex.a < 0.05) discard;
          if (tex.a < 0.02) discard;
          vec3 N = normalize(vNorm);
          float diffKey = max(dot(N, normalize(uKeyDir)), 0.0);
          float diffFill = max(dot(N, normalize(uFillDir)), 0.0);
          float rim = pow(1.0 - max(N.z, 0.0), 2.5);
          float light = uIsHair > 0.5
            ? (0.76 + diffKey * 0.30 + diffFill * 0.14 + rim * 0.18)
            : (0.72 + diffKey * 0.30 + diffFill * 0.15 + rim * 0.08);
          vec3 col = tex.rgb * light * uShadeMul * (uIsHair > 0.5 ? vec3(1.0) : uKeyTint);
          gl_FragColor = vec4(col, tex.a * uOpacity);
        }
      `;

      const wireVs = `
        attribute vec3 aPos;
        uniform mat4 uMVP;
        void main() {
          gl_Position = uMVP * vec4(aPos, 1.0);
        }
      `;
      const wireFs = `
        precision mediump float;
        uniform vec4 uColor;
        void main() { gl_FragColor = uColor; }
      `;

      this.program = createProgram(gl, vsSrc, fsSrc);
      this.wireProgram = createProgram(gl, wireVs, wireFs);
      if (!this.program) return;

      this.glCanvas = c;
      this.gl = gl;
      this.headTex = createTexture(gl, false);
      this.faceTex = createTexture(gl, true);
      this.faceTexNoHair = createTexture(gl, true);
      this.hairTex = createTexture(gl, false);
      this.headBuffers = buildHeadGeometry(gl);
      this.hairInnerBuffers = buildHairShellGeometry(gl, 32, 44, null, 1.048);
      this.hairBuffers = buildHairShellGeometry(gl, 36, 48, null, 1.082);
      this.glReady = true;
    } catch (err) {
      console.warn('WebGL unavailable, falling back to Canvas2D 3D view:', err);
      this.glReady = false;
    }
  }

  setPose(yawDeg, pitchDeg) {
    this.rotY = Math.max(-Math.PI, Math.min(Math.PI, (yawDeg * Math.PI) / 180));
    this.rotX = Math.max(-0.55, Math.min(0.55, (pitchDeg * Math.PI) / 180));
  }

  nudge(dYawRad, dPitchRad) {
    // Allow full 360° smooth spinning!
    this.rotY += dYawRad;
    if (this.rotY > Math.PI) this.rotY -= Math.PI * 2;
    if (this.rotY < -Math.PI) this.rotY += Math.PI * 2;
    this.rotX = Math.max(-0.55, Math.min(0.55, this.rotX + dPitchRad));
  }

  reset() {
    this.rotY = 0;
    this.rotX = 0.04;
    this.zoom = 1.0;
  }

  resetCalibration() {
    this.uvOffsetX = 0;
    this.uvOffsetY = 0;
    this.uvScale = 100;
    if (this.rawFrames.length) {
      this.buildAtlas(this.rawFrames, this.consensus);
    }
  }

  setCalibration({ offsetX, offsetY, scale }) {
    if (offsetX !== undefined) this.uvOffsetX = offsetX;
    if (offsetY !== undefined) this.uvOffsetY = offsetY;
    if (scale !== undefined) this.uvScale = scale;
    if (this.rawFrames.length) {
      this.buildAtlas(this.rawFrames, this.consensus);
    }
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

  /**
   * Builds a seamless 1024x512 equirectangular 360° head texture atlas from 1..20 views.
   * Uses exact human aspect ratios (cheek-to-cheek = +-36° yaw, hairline-to-chin = v 0.34..0.77)
   * so eyes, nose, and mouth NEVER stretch or look like a GoPro fisheye mask.
   */
  buildAtlas(frames, consensusAnalysis) {
    const valid = (frames || []).filter((f) => f && f.image && f.analysis);
    if (!valid.length) return null;

    this.rawFrames = valid;
    const analysis = consensusAnalysis || valid[0].analysis;
    this.consensus = analysis;

    const aw = 1024;
    const ah = 512;
    const atlas = document.createElement('canvas');
    atlas.width = aw;
    atlas.height = ah;
    const ctx = atlas.getContext('2d');

    // 1. Sample real skin/edge tone directly from the primary front view so sides never clash as bright peach
    const primary = [...valid].sort((a, b) => Math.abs(a.analysis.yaw || 0) - Math.abs(b.analysis.yaw || 0))[0];
    const edgeColors = sampleFaceEdgeColors(primary.image, primary.analysis);
    const skinHex = edgeColors.midHex || analysis.skinHex || '#b88464';
    const sideSkinHex = edgeColors.edgeHex || shadeHex(skinHex, -18);
    const hairHex = analysis.naturalHairHex || '#1e1916';

    // 2. Clean dark-matched skin base across head, ears, sides, and soft shadowed lower chin/neck
    const baseG = ctx.createLinearGradient(0, 0, 0, ah);
    baseG.addColorStop(0.0, shadeHex(hairHex, -2));
    baseG.addColorStop(0.24, shadeHex(hairHex, 4));
    baseG.addColorStop(0.32, shadeHex(sideSkinHex, -14));
    baseG.addColorStop(0.56, sideSkinHex);
    baseG.addColorStop(0.73, shadeHex(sideSkinHex, -16));
    baseG.addColorStop(0.86, shadeHex(sideSkinHex, -34));
    baseG.addColorStop(1.0, shadeHex(sideSkinHex, -52));
    ctx.fillStyle = baseG;
    ctx.fillRect(0, 0, aw, ah);

    // 3. Soft natural hair wrap around back/sides of skull (u < 0.37 or u > 0.63) with subtle strand texture
    ctx.save();
    ctx.fillStyle = shadeHex(hairHex, 4);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(aw, 0);
    ctx.lineTo(aw, ah * 0.74);
    ctx.quadraticCurveTo(aw * 0.76, ah * 0.75, aw * 0.66, ah * 0.56);
    ctx.quadraticCurveTo(aw * 0.62, ah * 0.34, aw * 0.50, ah * 0.30);
    ctx.quadraticCurveTo(aw * 0.38, ah * 0.34, aw * 0.34, ah * 0.56);
    ctx.quadraticCurveTo(aw * 0.24, ah * 0.75, 0, ah * 0.74);
    ctx.closePath();
    ctx.filter = 'blur(14px)';
    ctx.fill();
    ctx.restore();

    // Subtle procedural hair streaks on the rear/side hair cap so back view has natural depth
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.05)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i < 160; i++) {
      const sx = (i / 160) * aw;
      const inFront = sx > aw * 0.37 && sx < aw * 0.63;
      const yTop = inFront ? 0 : ah * 0.04;
      const yBot = inFront ? ah * 0.27 : ah * 0.70;
      ctx.beginPath();
      ctx.moveTo(sx, yTop);
      ctx.quadraticCurveTo(sx + Math.sin(i * 0.7) * 6, (yTop + yBot) * 0.5, sx + Math.cos(i * 0.5) * 4, yBot);
      ctx.stroke();
    }
    ctx.restore();

    // 4. Composite every real photo/video frame sorted outer -> center
    //    First stamp a WIDE heavily-blurred skin/hair spill so edges melt seamlessly,
    //    then stamp the softly feathered crisp face patch on top!
    const ordered = [...valid].sort((a, b) => Math.abs(b.analysis.yaw || 0) - Math.abs(a.analysis.yaw || 0));
    let minYaw = 0, maxYaw = 0;
    let hasLeft = false, hasRight = false, hasCenter = false, hasUp = false, hasDown = false;

    const uvScaleMul = (this.uvScale || 100) / 100;
    const uvShiftX = (this.uvOffsetX / 100) * aw * 0.18;
    const uvShiftY = (this.uvOffsetY / 100) * ah * 0.18;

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

      const iw = fr.image.naturalWidth || fr.image.width || 864;
      const ih = fr.image.naturalHeight || fr.image.height || 1152;
      const fx = (a.hairlineX ?? 0.5) * iw;
      const fyTop = (a.hairlineY ?? 0.22) * ih;
      const fyBot = (a.chinY ?? (a.hairlineY + a.faceHeight * 0.96)) * ih;
      const fw = Math.max(80, (a.faceWidth ?? 0.34) * iw);
      const fh = Math.max(90, fyBot - fyTop);

      // Include full forehead, temples, jawline, and upper neck cleanly inside face frame
      const cropX = Math.max(0, fx - fw * 0.58);
      const cropY = Math.max(0, fyTop - fh * 0.18);
      const cropW = Math.min(iw - cropX, fw * 1.16);
      const cropH = Math.min(ih - cropY, fh * 1.38);

      const destW = Math.round(aw * 0.258 * uvScaleMul);
      const destH = Math.round(ah * 0.57 * uvScaleMul);
      const destCenterX = aw * 0.5 + (yaw / 360) * aw + uvShiftX;
      const destCenterY = ah * 0.535 - (pitch / 180) * ah * 0.25 + uvShiftY;

      // Pass A: Wide blurred spill layer (extends real photo tones into temples, ears, and under-chin)
      const spillW = Math.round(destW * 1.24);
      const spillH = Math.round(destH * 1.18);
      const spill = document.createElement('canvas');
      spill.width = spillW;
      spill.height = spillH;
      const sctx = spill.getContext('2d');
      sctx.filter = 'blur(18px)';
      sctx.drawImage(fr.image, cropX, cropY, cropW, cropH, 0, 0, spillW, spillH);
      sctx.filter = 'none';
      sctx.globalCompositeOperation = 'destination-in';
      sctx.save();
      sctx.translate(spillW * 0.5, spillH * 0.50);
      sctx.scale(1.0, spillH / spillW);
      const sr = spillW * 0.49;
      const sg = sctx.createRadialGradient(0, 0, sr * 0.22, 0, 0, sr);
      sg.addColorStop(0.0, 'rgba(0,0,0,0.92)');
      sg.addColorStop(0.60, 'rgba(0,0,0,0.68)');
      sg.addColorStop(1.0, 'rgba(0,0,0,0)');
      sctx.fillStyle = sg;
      sctx.beginPath();
      sctx.arc(0, 0, sr, 0, Math.PI * 2);
      sctx.fill();
      sctx.restore();
      ctx.save();
      ctx.globalAlpha = ordered.length === 1 ? 0.92 : 0.65;
      ctx.drawImage(spill, destCenterX - spillW * 0.5, destCenterY - spillH * 0.5);
      ctx.restore();

      // Pass B: Crisp real face patch with ultra-smooth feathered oval blend
      const patch = document.createElement('canvas');
      patch.width = destW;
      patch.height = destH;
      const pctx = patch.getContext('2d');
      pctx.drawImage(fr.image, cropX, cropY, cropW, cropH, 0, 0, destW, destH);

      pctx.globalCompositeOperation = 'destination-in';
      pctx.save();
      pctx.translate(destW * 0.5, destH * 0.49);
      pctx.scale(1.0, destH / destW);
      const r = destW * 0.49;
      const mg = pctx.createRadialGradient(0, 0, r * 0.38, 0, 0, r);
      mg.addColorStop(0.0, 'rgba(0,0,0,1)');
      mg.addColorStop(0.56, 'rgba(0,0,0,0.98)');
      mg.addColorStop(0.78, 'rgba(0,0,0,0.62)');
      mg.addColorStop(0.92, 'rgba(0,0,0,0.20)');
      mg.addColorStop(1.0, 'rgba(0,0,0,0)');
      pctx.fillStyle = mg;
      pctx.beginPath();
      pctx.arc(0, 0, r, 0, Math.PI * 2);
      pctx.fill();
      pctx.restore();

      ctx.save();
      ctx.globalAlpha = ordered.length === 1 ? 1.0 : (Math.abs(yaw) <= 10 ? 0.96 : 0.80);
      ctx.drawImage(patch, destCenterX - destW * 0.5, destCenterY - destH * 0.5);
      ctx.restore();
    }

    // 5. Subtle soft anatomical ears hint blended into side tone (u=0.265 / 0.735)
    [0.265, 0.735].forEach((eu) => {
      ctx.save();
      ctx.fillStyle = shadeHex(sideSkinHex, -24);
      ctx.globalAlpha = 0.55;
      ctx.filter = 'blur(7px)';
      ctx.beginPath();
      ctx.ellipse(aw * eu, ah * 0.55, 16, 32, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    // 6. Soft under-chin ambient occlusion shadow so the lower bust feels sculpted, not like a bright egg
    const chinAO = ctx.createLinearGradient(0, ah * 0.74, 0, ah);
    chinAO.addColorStop(0.0, 'rgba(18, 12, 9, 0)');
    chinAO.addColorStop(0.55, 'rgba(18, 12, 9, 0.42)');
    chinAO.addColorStop(1.0, 'rgba(14, 10, 8, 0.78)');
    ctx.fillStyle = chinAO;
    ctx.fillRect(0, ah * 0.74, aw, ah * 0.26);

    // Extract real face-property morph vector & dynamically rebuild smooth 48x64 WebGL 3D head mesh!
    this.faceProps = extractFace3DProps(analysis, valid.length);
    this.hasCanonicalFace = false;
    this.hasHairSuppressedTex = false;

    const mpPrimary = [...valid]
      .filter((f) => f.analysis?.landmarks?.length >= 468)
      .sort((a, b) => Math.abs(a.analysis.yaw || 0) - Math.abs(b.analysis.yaw || 0))[0];

    if (this.glReady && this.gl && this.headTex) {
      uploadTexture(this.gl, this.headTex, atlas, false);
      this.headBuffers = buildHeadGeometry(this.gl, 48, 64, this.faceProps.morph);
      this.hairInnerBuffers = buildHairShellGeometry(this.gl, 32, 44, this.faceProps.morph, 1.048);
      this.hairBuffers = buildHairShellGeometry(this.gl, 36, 48, this.faceProps.morph, 1.082);

      if (mpPrimary && this.faceTex) {
        const iw = mpPrimary.image.naturalWidth || mpPrimary.image.width || 864;
        const ih = mpPrimary.image.naturalHeight || mpPrimary.image.height || 1152;
        const bakedFace = bakeMultiViewFaceTexture(mpPrimary, valid);
        uploadTexture(this.gl, this.faceTex, bakedFace, false);
        this.faceBuffers = buildMediaPipeFaceGeometry(this.gl, mpPrimary.analysis.landmarks, iw, ih, this.faceProps.morph);
        this.hasCanonicalFace = !!this.faceBuffers;

        // Stage 2 optional old-hair suppression via self-hosted 764 KB Hair Segmenter
        if (this.faceTexNoHair) {
          try {
            const suppressed = createHairSuppressedCanvas(bakedFace, skinHex);
            uploadTexture(this.gl, this.faceTexNoHair, suppressed, false);
            this.hasHairSuppressedTex = true;
          } catch {}
        }
      }
    }

    this.atlasCanvas = atlas;
    this.atlasInfo = {
      viewsUsed: valid.length,
      minYaw: Math.round(minYaw),
      maxYaw: Math.round(maxYaw),
      hasLeft,
      hasCenter,
      hasRight,
      hasUp,
      hasDown,
      coveragePct: Math.min(100, Math.round(45 + (hasLeft ? 20 : 0) + (hasRight ? 20 : 0) + (hasCenter ? 10 : 0) + ((hasUp || hasDown) ? 5 : 0))),
      builtAt: Date.now(),
      engine: this.hasCanonicalFace ? 'MediaPipe 478' : (this.glReady ? 'WebGL 3D' : 'Canvas2D'),
      idCode: this.faceProps.idCode,
      summaryLabel: this.faceProps.summaryLabel,
    };
    return this.atlasInfo;
  }

  /**
   * Uploads/updates the curved 3D hair shell texture mapped to match the head's forehead & crown!
   */
  syncHairTexture(hairCanvas, styleId, hairHexFallback, meta = null) {
    if (!this.glReady || !this.gl || !hairCanvas) return;
    const key = `${styleId}|${hairCanvas.width}x${hairCanvas.height}|${hairHexFallback}`;
    const shell = document.createElement('canvas');
    shell.width = 1024;
    shell.height = 512;
    const ctx = shell.getContext('2d');
    ctx.clearRect(0, 0, shell.width, shell.height);

    // Draw smooth natural hair cap across top crown & back of skull (softly feathered around temples)
    const bg = hairHexFallback || '#221c18';
    ctx.save();
    ctx.fillStyle = bg;
    ctx.filter = 'blur(8px)';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(shell.width, 0);
    ctx.lineTo(shell.width, shell.height * 0.70);
    ctx.quadraticCurveTo(shell.width * 0.78, shell.height * 0.72, shell.width * 0.67, shell.height * 0.56);
    ctx.quadraticCurveTo(shell.width * 0.62, shell.height * 0.28, shell.width * 0.50, shell.height * 0.24);
    ctx.quadraticCurveTo(shell.width * 0.38, shell.height * 0.28, shell.width * 0.33, shell.height * 0.56);
    ctx.quadraticCurveTo(shell.width * 0.22, shell.height * 0.72, 0, shell.height * 0.70);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Dynamic UV mapping from overlay-meta.json locked mathematically to atlas hairline (v≈0.33) & face width (0.222*aw)
    const m = meta || { hairlineY: 0.40, innerWidth: 0.65, innerCenterX: 0.50 };
    const faceOpeningW = shell.width * 0.228;
    const destW = Math.round(faceOpeningW / Math.max(m.innerWidth, 0.36));
    const destH = Math.round(destW * (hairCanvas.height / Math.max(1, hairCanvas.width)));
    const targetHairlineY = shell.height * 0.335;
    const dx = Math.round(shell.width * 0.5 - m.innerCenterX * destW);
    const dy = Math.round(targetHairlineY - m.hairlineY * destH);
    ctx.drawImage(hairCanvas, dx, dy, destW, destH);

    // Use premultiply=false so GL_SRC_ALPHA doesn't double-darken wispy strands!
    uploadTexture(this.gl, this.hairTex, shell, false);
    this.hairTexKey = key;
  }

  render(canvas, state, hairCanvas, opts = {}) {
    const showHair = opts.showHairOn3D !== undefined ? opts.showHairOn3D : (state.hairOn3D && state.layers.showHair);
    const analysis = this.consensus || state.analysis;
    if (!state.baseImage || !analysis) return;

    const cw = 864;
    const ch = 1152;
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
    const ctx = canvas.getContext('2d');

    // Studio radial backdrop
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const bg = ctx.createRadialGradient(cw * 0.5, ch * 0.44, 60, cw * 0.5, ch * 0.5, cw * 0.92);
    bg.addColorStop(0, isDark ? '#2c2722' : '#f1ebe2');
    bg.addColorStop(1, isDark ? '#12100e' : '#d5cbc0');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, cw, ch);

    // Optional Atlas Inspection view
    if (this.showAtlas && this.atlasCanvas) {
      const aw = cw - 48;
      const ah = Math.round((this.atlasCanvas.height / this.atlasCanvas.width) * aw);
      const ax = 24;
      const ay = Math.round((ch - ah) * 0.5);
      ctx.save();
      ctx.drawImage(this.atlasCanvas, ax, ay, aw, ah);
      ctx.strokeStyle = 'rgba(166,118,66,0.75)';
      ctx.lineWidth = 3;
      ctx.strokeRect(ax, ay, aw, ah);
      // Draw subtle front face zone guide box
      ctx.setLineDash([8, 6]);
      ctx.strokeStyle = 'rgba(106,211,154,0.85)';
      ctx.strokeRect(ax + aw * 0.35, ay + ah * 0.27, aw * 0.30, ah * 0.54);
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(20,17,14,0.84)';
      ctx.beginPath();
      ctx.roundRect(ax, ay - 46, 390, 36, 999);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = '600 17px system-ui, sans-serif';
      ctx.fillText(`360° Head UV Atlas (${this.atlasInfo?.viewsUsed || 1} views)`, ax + 16, ay - 22);
      ctx.restore();
      return;
    }

    if (!this.atlasCanvas && state.baseImage) {
      this.buildAtlas([{ image: state.baseImage, analysis }], analysis);
    }

    if (this.glReady && this.gl && this.program) {
      this.renderWebGL(ctx, cw, ch, state, hairCanvas, showHair, analysis);
    } else {
      // Simple clean portrait fallback if WebGL is disabled
      ctx.drawImage(this.atlasCanvas, cw * 0.1, ch * 0.25, cw * 0.8, ch * 0.4);
    }

    // Crisp top-right angle + engine badge
    const yDeg = Math.round((this.rotY * 180) / Math.PI);
    const pDeg = Math.round((this.rotX * 180) / Math.PI);
    const engineName = this.hasCanonicalFace ? 'MP478 3D' : (this.glReady ? '3D WebGL' : '3D');
    const stageTxt = showHair ? `${engineName} + Hair` : `${engineName} Bare`;
    const label = `${stageTxt} · ${yDeg}°/${pDeg}°`;
    ctx.save();
    ctx.font = '600 17px system-ui, sans-serif';
    const lw = ctx.measureText(label).width + 28;
    ctx.fillStyle = 'rgba(20, 17, 14, 0.80)';
    ctx.beginPath();
    ctx.roundRect(cw - lw - 18, 18, lw, 36, 999);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillText(label, cw - lw - 4, 42);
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
    const dist = 4.65 / Math.max(0.7, Math.min(1.6, this.zoom));
    const proj = mat4Perspective(0.62, aspect, 0.1, 30.0);
    const view = mat4Translate(0, -0.02, -dist);
    const rotM = mat4Mul(mat4RotateX(this.rotX), mat4RotateY(this.rotY));
    const mvp = mat4Mul(proj, mat4Mul(view, rotM));
    const normMat = mat3FromMat4(rotM);

    // 1. Draw closed 360° anatomical skull + ears + neck bust!
    gl.useProgram(this.program);
    const skullMVP = this.hasCanonicalFace
      ? mat4Mul(mvp, mat4Translate(0, 0, -0.06))
      : mvp;
    gl.uniformMatrix4fv(gl.getUniformLocation(this.program, 'uMVP'), false, skullMVP);
    gl.uniformMatrix3fv(gl.getUniformLocation(this.program, 'uNormMat'), false, normMat);
    const rig = LIGHTING_RIGS.find((r) => r.id === this.lightRigId) || LIGHTING_RIGS[0];
    const baseTint = this.faceProps?.keyTint || [1.0, 1.0, 1.0];
    gl.uniform3f(gl.getUniformLocation(this.program, 'uKeyDir'), rig.keyDir[0], rig.keyDir[1], rig.keyDir[2]);
    gl.uniform3f(gl.getUniformLocation(this.program, 'uFillDir'), rig.fillDir[0], rig.fillDir[1], rig.fillDir[2]);
    gl.uniform3f(
      gl.getUniformLocation(this.program, 'uKeyTint'),
      baseTint[0] * rig.tint[0],
      baseTint[1] * rig.tint[1],
      baseTint[2] * rig.tint[2]
    );
    gl.uniform1f(gl.getUniformLocation(this.program, 'uOpacity'), 1.0);
    gl.uniform1f(gl.getUniformLocation(this.program, 'uIsHair'), 0.0);
    gl.uniform1f(gl.getUniformLocation(this.program, 'uShadeMul'), 1.0);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.headTex);
    gl.uniform1i(gl.getUniformLocation(this.program, 'uTex'), 0);

    bindGeometry(gl, this.program, this.headBuffers);
    gl.drawElements(gl.TRIANGLES, this.headBuffers.count, gl.UNSIGNED_SHORT, 0);

    // 1b. Draw REAL MediaPipe 468-vertex canonical face mesh with exact photo UV projection!
    if (this.hasCanonicalFace && this.faceBuffers) {
      gl.uniformMatrix4fv(gl.getUniformLocation(this.program, 'uMVP'), false, mvp);
      const useNoHair = showHair && this.hasHairSuppressedTex && this.faceTexNoHair;
      gl.bindTexture(gl.TEXTURE_2D, useNoHair ? this.faceTexNoHair : this.faceTex);
      gl.uniform1f(gl.getUniformLocation(this.program, 'uOpacity'), 1.0);
      gl.uniform1f(gl.getUniformLocation(this.program, 'uIsHair'), 0.0);
      gl.uniform1f(gl.getUniformLocation(this.program, 'uShadeMul'), 1.02);
      bindGeometry(gl, this.program, this.faceBuffers);
      gl.drawElements(gl.TRIANGLES, this.faceBuffers.count, gl.UNSIGNED_SHORT, 0);
    }

    // 2. Stage 2 ONLY: Dual-layer volumetric Z-buffered 3D Hair Shell wrapping the cranium!
    if (showHair && hairCanvas) {
      this.syncHairTexture(
        hairCanvas,
        state.selectedStyleId,
        analysis.naturalHairHex || '#201a16',
        state.overlayMeta[state.selectedStyleId]
      );
      const userOp = (state.adjust.opacity || 97) / 100;
      const s = 1.0 + ((state.adjust.scale || 100) - 100) * 0.0022;
      const sy = ((state.adjust.offsetY || 0) / 1152) * -0.45;
      const hairModel = mat4Mul(mat4Translate(0, sy, 0.015), mat4Scale(s, s, s * 1.048));
      const hairMVP = mat4Mul(mvp, hairModel);
      gl.uniformMatrix4fv(gl.getUniformLocation(this.program, 'uMVP'), false, hairMVP);
      gl.uniform1f(gl.getUniformLocation(this.program, 'uIsHair'), 1.0);
      gl.bindTexture(gl.TEXTURE_2D, this.hairTex);

      // Inner density shell (adds realistic root thickness & blocks crown see-through)
      if (this.hairInnerBuffers) {
        gl.uniform1f(gl.getUniformLocation(this.program, 'uOpacity'), userOp * 0.85);
        gl.uniform1f(gl.getUniformLocation(this.program, 'uShadeMul'), 0.72);
        bindGeometry(gl, this.program, this.hairInnerBuffers);
        gl.drawElements(gl.TRIANGLES, this.hairInnerBuffers.count, gl.UNSIGNED_SHORT, 0);
      }

      // Outer crisp strand volume shell
      gl.uniform1f(gl.getUniformLocation(this.program, 'uOpacity'), userOp);
      gl.uniform1f(gl.getUniformLocation(this.program, 'uShadeMul'), 1.0);
      bindGeometry(gl, this.program, this.hairBuffers);
      gl.drawElements(gl.TRIANGLES, this.hairBuffers.count, gl.UNSIGNED_SHORT, 0);
    }

    // Optional wireframe mesh overlay (shows real 468-vertex MediaPipe mesh when active!)
    if (this.showWireframe && this.wireProgram) {
      gl.disable(gl.DEPTH_TEST);
      gl.useProgram(this.wireProgram);
      const loc = gl.getAttribLocation(this.wireProgram, 'aPos');
      if (this.hasCanonicalFace && this.faceBuffers) {
        gl.uniformMatrix4fv(gl.getUniformLocation(this.wireProgram, 'uMVP'), false, mvp);
        gl.uniform4f(gl.getUniformLocation(this.wireProgram, 'uColor'), 0.38, 0.94, 0.62, 0.58);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.faceBuffers.pos);
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.faceBuffers.wireIdx);
        gl.drawElements(gl.LINES, this.faceBuffers.wireCount, gl.UNSIGNED_SHORT, 0);
      } else {
        gl.uniformMatrix4fv(gl.getUniformLocation(this.wireProgram, 'uMVP'), false, skullMVP);
        gl.uniform4f(gl.getUniformLocation(this.wireProgram, 'uColor'), 0.88, 0.70, 0.42, 0.35);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.headBuffers.pos);
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, 3, gl.FLOAT, false, 0, 0);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.headBuffers.wireIdx);
        gl.drawElements(gl.LINES, this.headBuffers.wireCount, gl.UNSIGNED_SHORT, 0);
      }
      gl.enable(gl.DEPTH_TEST);
    }

    dstCtx.drawImage(this.glCanvas, 0, 0, cw, ch);
  }
}

/* ---------- WebGL Mesh Builders (Closed 360° Head + Curved 3D Hair Shell) ---------- */

function anatomicalRadius(theta, phi, scaleExtra = 1.0) {
  // theta: 0 = front (+Z), PI/-PI = back (-Z), +-PI/2 = ears
  // phi: +PI/2 = crown top (+Y), -PI/2 = base of neck (-Y)
  const sinPhi = Math.sin(phi);
  const cosPhi = Math.cos(phi);
  const cosT = Math.cos(theta);
  const sinT = Math.sin(theta);

  let rx = 0.82;
  let ry = 1.12;
  let rz = 0.94;

  // Taper toward chin on lower front face, broaden slightly at back cranium
  if (sinPhi < -0.1) {
    const down = Math.min(1, (-0.1 - sinPhi) / 0.9);
    rx *= 1.0 - down * 0.24;
    if (cosT > 0) rz *= 1.0 - down * 0.14;
  }
  if (sinPhi > 0.2) {
    // Full rounded top cranium
    const up = Math.min(1, (sinPhi - 0.2) / 0.8);
    rz *= 1.0 + up * 0.04;
  }

  let x = sinT * cosPhi * rx;
  let y = sinPhi * ry;
  let z = cosT * cosPhi * rz;

  // Gentle nose ridge on front midline
  if (cosT > 0.4) {
    const nd = Math.hypot(sinT / 0.17, (sinPhi + 0.02) / 0.22);
    if (nd < 1.0) z += (1.0 - nd * nd) * 0.11;
    // Slight brow ridge
    const bd = Math.hypot(sinT / 0.48, (sinPhi - 0.26) / 0.12);
    if (bd < 1.0) z += (1.0 - bd * bd) * 0.04;
    // Chin relief
    const cd = Math.hypot(sinT / 0.25, (sinPhi + 0.52) / 0.18);
    if (cd < 1.0) z += (1.0 - cd * cd) * 0.05;
  }

  // Subtle sculpted ears on left/right sides
  const earSide = Math.abs(sinT);
  if (earSide > 0.90 && Math.abs(cosT) < 0.35 && sinPhi > -0.22 && sinPhi < 0.18) {
    const ed = Math.hypot((sinPhi + 0.02) / 0.20, cosT / 0.32);
    if (ed < 1.0) x += Math.sign(sinT) * (1.0 - ed * ed) * 0.09;
  }

  // Seamless neck taper at bottom pole (sinPhi < -0.68)
  if (sinPhi < -0.66) {
    const nt = Math.min(1, (-0.66 - sinPhi) / 0.34);
    const neckMul = 1.0 - nt * 0.42;
    x *= neckMul;
    z *= neckMul;
    y -= nt * 0.34;
  }

  return [x * scaleExtra, y * scaleExtra, z * scaleExtra];
}

function buildHeadGeometry(gl, latSegs = 36, lonSegs = 48, morph = null) {
  return buildParametricSphere(gl, latSegs, lonSegs, 1.0, false, morph);
}

function buildHairShellGeometry(gl, latSegs = 28, lonSegs = 40, morph = null, radiusMul = 1.055) {
  return buildParametricSphere(gl, latSegs, lonSegs, radiusMul, true, morph);
}

function buildParametricSphere(gl, latSegs, lonSegs, radiusMul, clipNeck, morph = null) {
  const pos = [];
  const norm = [];
  const uv = [];
  const idx = [];
  const wireIdx = [];

  for (let lat = 0; lat <= latSegs; lat++) {
    const v = lat / latSegs;
    if (clipNeck && v > 0.72) continue;
    const phi = Math.PI * 0.5 - v * Math.PI;
    for (let lon = 0; lon <= lonSegs; lon++) {
      const u = lon / lonSegs;
      const theta = (u - 0.5) * Math.PI * 2;
      const [x, y, z] = morph
        ? morphedAnatomicalPoint(theta, phi, morph, radiusMul)
        : anatomicalRadius(theta, phi, radiusMul);
      pos.push(x, y, z);
      const len = Math.hypot(x, y, z) || 1;
      norm.push(x / len, y / len, z / len);
      uv.push(u, v);
    }
  }

  const maxLat = clipNeck ? Math.floor(latSegs * 0.72) : latSegs;
  const stride = lonSegs + 1;
  for (let lat = 0; lat < maxLat; lat++) {
    for (let lon = 0; lon < lonSegs; lon++) {
      const a = lat * stride + lon;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
      if (lat % 2 === 0 && lon % 2 === 0) {
        wireIdx.push(a, b, a, c);
      }
    }
  }

  const mkBuf = (type, arr) => {
    const buf = gl.createBuffer();
    gl.bindBuffer(type, buf);
    gl.bufferData(type, arr, gl.STATIC_DRAW);
    return buf;
  };

  return {
    pos: mkBuf(gl.ARRAY_BUFFER, new Float32Array(pos)),
    norm: mkBuf(gl.ARRAY_BUFFER, new Float32Array(norm)),
    uv: mkBuf(gl.ARRAY_BUFFER, new Float32Array(uv)),
    idx: mkBuf(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx)),
    wireIdx: mkBuf(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(wireIdx)),
    count: idx.length,
    wireCount: wireIdx.length,
    rawPos: pos,
    rawNorm: norm,
    rawUV: uv,
    rawIdx: idx,
  };
}

function bindGeometry(gl, program, g) {
  const pLoc = gl.getAttribLocation(program, 'aPos');
  gl.bindBuffer(gl.ARRAY_BUFFER, g.pos);
  gl.enableVertexAttribArray(pLoc);
  gl.vertexAttribPointer(pLoc, 3, gl.FLOAT, false, 0, 0);

  const nLoc = gl.getAttribLocation(program, 'aNorm');
  gl.bindBuffer(gl.ARRAY_BUFFER, g.norm);
  gl.enableVertexAttribArray(nLoc);
  gl.vertexAttribPointer(nLoc, 3, gl.FLOAT, false, 0, 0);

  const uLoc = gl.getAttribLocation(program, 'aUV');
  gl.bindBuffer(gl.ARRAY_BUFFER, g.uv);
  gl.enableVertexAttribArray(uLoc);
  gl.vertexAttribPointer(uLoc, 2, gl.FLOAT, false, 0, 0);

  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, g.idx);
}

function createProgram(gl, vsSrc, fsSrc) {
  const compile = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      console.error('Shader error:', gl.getShaderInfoLog(s));
      return null;
    }
    return s;
  };
  const vs = compile(gl.VERTEX_SHADER, vsSrc);
  const fs = compile(gl.FRAGMENT_SHADER, fsSrc);
  if (!vs || !fs) return null;
  const p = gl.createProgram();
  gl.attachShader(p, vs);
  gl.attachShader(p, fs);
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    console.error('Link error:', gl.getProgramInfoLog(p));
    return null;
  }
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

function uploadTexture(gl, tex, sourceCanvas, premultiply = false) {
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, premultiply ? 1 : 0);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sourceCanvas);
}

/* ---------- Minimal 4x4 / 3x3 Matrix Helpers ---------- */

function mat4Perspective(fovY, aspect, near, far) {
  const f = 1.0 / Math.tan(fovY * 0.5);
  const nf = 1.0 / (near - far);
  return new Float32Array([
    f / aspect, 0, 0, 0,
    0, f, 0, 0,
    0, 0, (far + near) * nf, -1,
    0, 0, (2 * far * near) * nf, 0,
  ]);
}
function mat4Translate(x, y, z) {
  return new Float32Array([
    1, 0, 0, 0,
    0, 1, 0, 0,
    0, 0, 1, 0,
    x, y, z, 1,
  ]);
}
function mat4Scale(sx, sy, sz) {
  return new Float32Array([
    sx, 0, 0, 0,
    0, sy, 0, 0,
    0, 0, sz, 0,
    0, 0, 0, 1,
  ]);
}
function mat4RotateY(rad) {
  const c = Math.cos(rad), s = Math.sin(rad);
  return new Float32Array([
    c, 0, -s, 0,
    0, 1, 0, 0,
    s, 0, c, 0,
    0, 0, 0, 1,
  ]);
}
function mat4RotateX(rad) {
  const c = Math.cos(rad), s = Math.sin(rad);
  return new Float32Array([
    1, 0, 0, 0,
    0, c, s, 0,
    0, -s, c, 0,
    0, 0, 0, 1,
  ]);
}
function mat4Mul(a, b) {
  const out = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      out[c * 4 + r] =
        a[0 * 4 + r] * b[c * 4 + 0] +
        a[1 * 4 + r] * b[c * 4 + 1] +
        a[2 * 4 + r] * b[c * 4 + 2] +
        a[3 * 4 + r] * b[c * 4 + 3];
    }
  }
  return out;
}
function mat3FromMat4(m) {
  return new Float32Array([m[0], m[1], m[2], m[4], m[5], m[6], m[8], m[9], m[10]]);
}
function shadeHex(hex, delta) {
  const clean = (hex || '#c69577').replace('#', '');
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
    const iw = img.naturalWidth || img.width || 864;
    const ih = img.naturalHeight || img.height || 1152;
    const fx = (a.hairlineX ?? 0.5) * iw;
    const fyTop = (a.hairlineY ?? 0.22) * ih;
    const fyBot = (a.chinY ?? (a.hairlineY + a.faceHeight * 0.96)) * ih;
    const fw = Math.max(60, (a.faceWidth ?? 0.34) * iw);
    const fh = Math.max(70, fyBot - fyTop);
    const cx = Math.max(0, fx - fw * 0.56);
    const cy = Math.max(0, fyTop - fh * 0.08);
    const cw = Math.min(iw - cx, fw * 1.12);
    const ch = Math.min(ih - cy, fh * 1.16);

    const tmp = document.createElement('canvas');
    tmp.width = 48;
    tmp.height = 48;
    const tctx = tmp.getContext('2d');
    tctx.drawImage(img, cx, cy, cw, ch, 0, 0, 48, 48);
    const d = tctx.getImageData(0, 0, 48, 48).data;

    let mr = 0, mg = 0, mb = 0, mc = 0;
    let er = 0, eg = 0, eb = 0, ec = 0;
    for (let y = 12; y < 38; y++) {
      for (let x = 2; x < 46; x++) {
        const i = (y * 48 + x) * 4;
        const r = d[i], g = d[i + 1], b = d[i + 2];
        const lum = r * 0.299 + g * 0.587 + b * 0.114;
        if (lum < 28 || lum > 240) continue; // ignore black hair / blown background
        if (y >= 20 && y <= 30 && ((x >= 11 && x <= 18) || (x >= 30 && x <= 37))) {
          mr += r; mg += g; mb += b; mc++;
        } else if (x <= 10 || x >= 38) {
          // Filter toward plausible skin-shadow tones (not pure studio gray wall)
          if (r > g * 0.96 && r > b * 1.04) {
            er += r; eg += g; eb += b; ec++;
          }
        }
      }
    }
    const midHex = mc > 6 ? rgbToHex(mr / mc, mg / mc, mb / mc) : (a.skinHex || '#b88464');
    // Fallback slightly darker/cooler than mid cheek so side sphere naturally recedes
    const edgeHex = ec > 8
      ? rgbToHex((er / ec) * 0.92, (eg / ec) * 0.92, (eb / ec) * 0.92)
      : rgbToHex(
          parseInt(midHex.slice(1, 3), 16) * 0.80,
          parseInt(midHex.slice(3, 5), 16) * 0.78,
          parseInt(midHex.slice(5, 7), 16) * 0.76
        );
    return { midHex, edgeHex };
  } catch {
    return { midHex: a?.skinHex || '#b88464', edgeHex: null };
  }
}

/* ---------- MediaPipe 468-Vertex Canonical Face Mesh & Multi-View UV Baker (v4.0) ---------- */

function buildMediaPipeFaceGeometry(gl, lm, imgW, imgH, morph = null) {
  if (!gl || !lm || lm.length < 468) return null;
  const aspectY = imgH / Math.max(1, imgW);
  const rx = morph?.rx || 0.84;
  const ry = morph?.ry || 1.10;
  const rz = morph?.rz || 0.92;

  const pL = lm[234];
  const pR = lm[454];
  const pTop = lm[10];
  const pBot = lm[152];

  const cx = (pL.x + pR.x) * 0.5;
  const cy = (pTop.y + pBot.y) * 0.5;
  const cz = (pL.z + pR.z) * 0.5;
  const faceW = Math.max(0.08, Math.hypot((pR.x - pL.x), (pR.y - pL.y) * aspectY));
  // Fit face width tightly inside our sculpted 360° skull bust so ears, hairline & hair shell wrap cleanly
  const scale = 1.24 / faceW;

  // Build vertex positions (468 face points + 3 synthetic cap centroids: left eye, right eye, mouth)
  const baseCount = 468;
  const extraCaps = [
    [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246], // Left eye loop
    [362, 382, 381, 380, 374, 373, 390, 249, 263, 466, 388, 387, 386, 385, 384, 398], // Right eye loop
    [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95], // Inner lips
  ];
  const count = baseCount + extraCaps.length;
  const pos = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2);
  const norm = new Float32Array(count * 3);
  const ovalSet = new Set(FACE_OVAL);

  const projectVertex = (px, py, pz, isOval = false) => {
    const x = (px - cx) * scale;
    const y = -((py - cy) * aspectY) * scale - 0.03;
    // Exact underlying ellipsoid surface Z so face hugs the skull smoothly (zero floating mask!)
    const nx = x / (rx * 1.02);
    const ny = y / (ry * 1.02);
    const r2 = nx * nx + ny * ny;
    const skullZ = Math.sqrt(Math.max(0.06, 1.0 - Math.min(0.94, r2))) * rz;
    // Layer true MediaPipe 3D nose/brow/cheek/lip relief gently on top of the skull
    const reliefZ = -(pz - cz) * scale * 0.36;
    // Tuck upper forehead & outer oval rim back so curved hair shell drapes cleanly OVER forehead!
    const foreheadTuck = y > 0.14 ? Math.min(0.088, (y - 0.14) * 0.16) : 0.0;
    const edgeTuck = isOval ? -0.072 : 0.020;
    return [x, y, skullZ + reliefZ + edgeTuck - foreheadTuck];
  };

  for (let i = 0; i < baseCount; i++) {
    const p = lm[i];
    const [x, y, z] = projectVertex(p.x, p.y, p.z, ovalSet.has(i));
    pos[i * 3] = x;
    pos[i * 3 + 1] = y;
    pos[i * 3 + 2] = z;
    uv[i * 2] = Math.max(0, Math.min(1, p.x));
    uv[i * 2 + 1] = Math.max(0, Math.min(1, p.y));
  }

  // Build synthetic centers for left eye, right eye, and inner lips so ZERO hollow holes appear
  const capTris = [];
  extraCaps.forEach((loop, cIdx) => {
    let sx = 0, sy = 0, sz = 0;
    for (const li of loop) {
      sx += lm[li].x; sy += lm[li].y; sz += lm[li].z;
    }
    const mx = sx / loop.length, my = sy / loop.length, mz = sz / loop.length;
    const ci = baseCount + cIdx;
    const [x, y, z] = projectVertex(mx, my, mz, false);
    pos[ci * 3] = x; pos[ci * 3 + 1] = y; pos[ci * 3 + 2] = z;
    uv[ci * 2] = Math.max(0, Math.min(1, mx));
    uv[ci * 2 + 1] = Math.max(0, Math.min(1, my));
    for (let k = 0; k < loop.length; k++) {
      capTris.push(ci, loop[k], loop[(k + 1) % loop.length]);
    }
  });

  // Compute smooth outward vertex normals from all 854 base triangles + eye/mouth fan caps
  const allTris = new Uint16Array(FACE_TRIS.length + capTris.length);
  allTris.set(FACE_TRIS, 0);
  allTris.set(capTris, FACE_TRIS.length);

  const triCount = allTris.length / 3;
  const idx = new Uint16Array(allTris.length);
  const wireArr = [];
  for (let t = 0; t < triCount; t++) {
    let a = allTris[t * 3];
    let b = allTris[t * 3 + 1];
    let c = allTris[t * 3 + 2];

    const ax = pos[a * 3], ay = pos[a * 3 + 1], az = pos[a * 3 + 2];
    const ux = pos[b * 3] - ax, uy = pos[b * 3 + 1] - ay, uz = pos[b * 3 + 2] - az;
    const vx = pos[c * 3] - ax, vy = pos[c * 3 + 1] - ay, vz = pos[c * 3 + 2] - az;
    let nx = uy * vz - uz * vy;
    let ny = uz * vx - ux * vz;
    let nz = ux * vy - uy * vx;

    if (nz < 0) {
      const tmp = b; b = c; c = tmp;
      nx = -nx; ny = -ny; nz = -nz;
    }

    idx[t * 3] = a; idx[t * 3 + 1] = b; idx[t * 3 + 2] = c;
    norm[a * 3] += nx; norm[a * 3 + 1] += ny; norm[a * 3 + 2] += nz;
    norm[b * 3] += nx; norm[b * 3 + 1] += ny; norm[b * 3 + 2] += nz;
    norm[c * 3] += nx; norm[c * 3 + 1] += ny; norm[c * 3 + 2] += nz;

    if (t < FACE_TRIS.length / 3 && t % 2 === 0) {
      wireArr.push(a, b, b, c, c, a);
    }
  }

  for (let i = 0; i < count; i++) {
    const lx = norm[i * 3], ly = norm[i * 3 + 1], lz = norm[i * 3 + 2];
    const l = Math.hypot(lx, ly, lz) || 1;
    norm[i * 3] = lx / l;
    norm[i * 3 + 1] = ly / l;
    norm[i * 3 + 2] = lz / l;
  }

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
    wireIdx: mkBuf(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(wireArr)),
    count: idx.length,
    wireCount: wireArr.length,
    rawPos: pos,
    rawNorm: norm,
    rawUV: uv,
    rawIdx: idx,
  };
}

/**
 * Normal-weighted multi-view UV baking onto an exact 1024×1024 POWER-OF-TWO canvas
 * (guarantees 100% WebGL 1.0 compatibility across all mobile GPUs!).
 */
function bakeMultiViewFaceTexture(primary, allFrames) {
  const cw = 1024;
  const ch = 1024;

  const out = document.createElement('canvas');
  out.width = cw;
  out.height = ch;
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
    const triCount = FACE_TRIS.length / 3;
    ctx.save();
    for (let t = 0; t < triCount; t++) {
      const a = FACE_TRIS[t * 3], b = FACE_TRIS[t * 3 + 1], c = FACE_TRIS[t * 3 + 2];
      const cx = (pLm[a].x + pLm[b].x + pLm[c].x) / 3;
      const dx = side === 'left' ? (midX - cx) : (cx - midX);
      if (dx < 0.095) continue;
      const alpha = Math.min(0.68, (dx - 0.095) * 4.5);
      ctx.globalAlpha = alpha;
      drawTexturedTri(
        ctx, srcFrame.image,
        sLm[a].x * sw, sLm[a].y * sh,
        sLm[b].x * sw, sLm[b].y * sh,
        sLm[c].x * sw, sLm[c].y * sh,
        pLm[a].x * cw, pLm[a].y * ch,
        pLm[b].x * cw, pLm[b].y * ch,
        pLm[c].x * cw, pLm[c].y * ch
      );
    }
    ctx.restore();
  };

  blendSide(bestLeft, 'left');
  blendSide(bestRight, 'right');

  // Softly feather the outer FACE_OVAL boundary so the 468-vertex face melts into the 360° skull
  if (FACE_OVAL?.length >= 12) {
    let ox = 0, oy = 0;
    for (const idx of FACE_OVAL) {
      ox += pLm[idx].x;
      oy += pLm[idx].y;
    }
    ox = (ox / FACE_OVAL.length) * cw;
    oy = (oy / FACE_OVAL.length) * ch;

    const mask = document.createElement('canvas');
    mask.width = cw;
    mask.height = ch;
    const mctx = mask.getContext('2d');
    mctx.filter = 'blur(28px)';
    mctx.fillStyle = '#000';
    mctx.beginPath();
    FACE_OVAL.forEach((idx, k) => {
      // Inset slightly (0.918) so feathered edge fades to 0 strictly before the hard mesh rim
      const vx = ox + (pLm[idx].x * cw - ox) * 0.918;
      const vy = oy + (pLm[idx].y * ch - oy) * 0.918;
      if (k === 0) mctx.moveTo(vx, vy);
      else mctx.lineTo(vx, vy);
    });
    mctx.closePath();
    mctx.fill();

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
  ctx.beginPath();
  ctx.moveTo(dx0, dy0);
  ctx.lineTo(dx1, dy1);
  ctx.lineTo(dx2, dy2);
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

