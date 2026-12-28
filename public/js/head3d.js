/**
 * Dressing Sense — 100% Offline Pure-JS 3D Rotatable Head & Locked-Hair Engine.
 * Projects the user's face texture onto a sculpted 3D cranium/jaw/nose mesh AND
 * attaches the active hairstyle directly to 3D skull coordinates so rotating the head
 * moves face + hair together with zero floating sticker effect.
 */

import { COLOR_SHADES } from './catalog.js';

export class OfflineHead3D {
  constructor() {
    this.rotY = 0; // yaw in radians
    this.rotX = 0; // pitch in radians
    this.zoom = 1.0;
    this.showWireframe = false;
    this.autoSpin = false;
    this.spinDir = 1;
    this.faceMesh = null;
  }

  setPose(yawDeg, pitchDeg) {
    this.rotY = Math.max(-0.98, Math.min(0.98, (yawDeg * Math.PI) / 180));
    this.rotX = Math.max(-0.48, Math.min(0.48, (pitchDeg * Math.PI) / 180));
  }

  nudge(dYawRad, dPitchRad) {
    this.rotY = Math.max(-1.05, Math.min(1.05, this.rotY + dYawRad));
    this.rotX = Math.max(-0.50, Math.min(0.50, this.rotX + dPitchRad));
  }

  reset() {
    this.rotY = 0;
    this.rotX = 0;
    this.zoom = 1.0;
  }

  /**
   * Sculpted parametric 3D vertex for a human head (front hemisphere + sides)
   * u in [-1..1] left->right, v in [-1..1] crown->chin
   */
  sculptPoint(u, v, analysis) {
    const jawRatio = analysis?.jawRatio || 0.80;
    const fhRatio = analysis?.foreheadRatio || 0.84;
    const aspectY = Math.max(1.18, Math.min(1.48, (analysis?.ratio || 1.35) * 0.94));

    // Taper width organically for forehead & jawline
    let taperX = 1.0;
    if (v < -0.25) taperX = 1.0 - (1.0 - fhRatio) * Math.min(1, (-0.25 - v) / 0.75) * 0.6;
    if (v > 0.25) taperX = 1.0 - (1.0 - jawRatio) * Math.min(1, (v - 0.25) / 0.75) * 0.9;

    const theta = u * (Math.PI * 0.56); // Wrap angle horizontally (-100°..+100°)
    const phi = v * (Math.PI * 0.48);   // Vertical curve (-86°..+86°)

    const cosPhi = Math.cos(phi);
    let x = Math.sin(theta) * cosPhi * taperX * 1.0;
    let y = Math.sin(phi) * aspectY;
    let z = Math.cos(theta) * cosPhi * 0.92;

    // Subtle nose ridge protrusion near center
    const noseDist = Math.hypot(u / 0.14, (v - 0.12) / 0.22);
    if (noseDist < 1.0) {
      z += (1.0 - noseDist * noseDist) * 0.22;
    }
    // Subtle brow & cheek fullness
    const cheekDist = Math.hypot((Math.abs(u) - 0.44) / 0.28, (v - 0.16) / 0.22);
    if (cheekDist < 1.0) z += (1.0 - cheekDist * cheekDist) * 0.06;

    // Subtle chin protrusion
    const chinDist = Math.hypot(u / 0.28, (v - 0.78) / 0.22);
    if (chinDist < 1.0) z += (1.0 - chinDist * chinDist) * 0.08;

    return { x, y, z };
  }

  project(p, cx, cy, scale) {
    // Rotate around Y (yaw)
    const cosY = Math.cos(this.rotY);
    const sinY = Math.sin(this.rotY);
    const x1 = p.x * cosY + p.z * sinY;
    const z1 = -p.x * sinY + p.z * cosY;

    // Rotate around X (pitch)
    const cosX = Math.cos(this.rotX);
    const sinX = Math.sin(this.rotX);
    const y2 = p.y * cosX - z1 * sinX;
    const z2 = p.y * sinX + z1 * cosX;

    const fov = 3.8;
    const persp = fov / Math.max(1.2, fov - z2);
    return {
      x: cx + x1 * scale * persp,
      y: cy + y2 * scale * persp,
      z: z2,
      persp,
    };
  }

  /**
   * Renders the interactive 3D head mesh with UV-mapped portrait & skull-locked hair!
   * Also supports picking the nearest captured 3D scan frame for real multi-angle depth.
   */
  render(canvas, state, hairCanvas) {
    const analysis = state.analysis;
    if (!state.baseImage || !analysis) return;

    const cw = 864;
    const ch = 1152;
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
    const ctx = canvas.getContext('2d');

    // Clean studio gradient backdrop
    const bg = ctx.createRadialGradient(cw * 0.5, ch * 0.42, 80, cw * 0.5, ch * 0.5, cw * 0.9);
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    bg.addColorStop(0, isDark ? '#2a2520' : '#ece6dc');
    bg.addColorStop(1, isDark ? '#12100e' : '#d5ccc0');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, cw, ch);

    // Choose best matching real captured frame if 10s 3D scan frames exist!
    let texImage = state.baseImage;
    let texAnalysis = analysis;
    if (state.scanFrames && state.scanFrames.length >= 3) {
      const targetYawDeg = (this.rotY * 180) / Math.PI;
      let best = state.scanFrames[0];
      let bestDiff = Infinity;
      for (const fr of state.scanFrames) {
        const diff = Math.abs((fr.analysis.yaw || 0) - targetYawDeg * 0.65);
        if (diff < bestDiff) {
          bestDiff = diff;
          best = fr;
        }
      }
      texImage = best.image;
      texAnalysis = best.analysis;
    }

    const cx = cw * 0.5;
    const cy = ch * 0.50;
    const scale = Math.min(cw, ch) * 0.285 * this.zoom;

    // Soft studio shadow under 3D head
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.filter = 'blur(26px)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + scale * 1.62, scale * 0.85, scale * 0.14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Subtle neck pedestal silhouette behind head
    ctx.save();
    const neckCol = texAnalysis.skinHex || '#c69577';
    const neckG = ctx.createLinearGradient(cx - scale * 0.4, cy + scale, cx + scale * 0.4, cy + scale);
    neckG.addColorStop(0, shadeHex(neckCol, -36));
    neckG.addColorStop(0.5, shadeHex(neckCol, -8));
    neckG.addColorStop(1, shadeHex(neckCol, -40));
    ctx.fillStyle = neckG;
    ctx.beginPath();
    const nShift = Math.sin(this.rotY) * -scale * 0.08;
    ctx.moveTo(cx - scale * 0.34 + nShift, cy + scale * 1.02);
    ctx.lineTo(cx + scale * 0.34 + nShift, cy + scale * 1.02);
    ctx.quadraticCurveTo(cx + scale * 0.40 + nShift, cy + scale * 1.48, cx + scale * 0.52 + nShift, cy + scale * 1.60);
    ctx.lineTo(cx - scale * 0.52 + nShift, cy + scale * 1.60);
    ctx.quadraticCurveTo(cx - scale * 0.40 + nShift, cy + scale * 1.48, cx - scale * 0.34 + nShift, cy + scale * 1.02);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // 3D back-volume hair cap BEHIND the head mesh (eliminates forehead band gap!)
    if (state.layers.showHair) {
      const shadeObj = COLOR_SHADES.find((c) => c.id === state.adjust.shadeId);
      const capCol = state.adjust.shadeId === 'custom'
        ? state.adjust.customHex
        : (state.adjust.shadeId !== 'natural' && shadeObj ? shadeObj.hex : (texAnalysis.naturalHairHex || '#1e1916'));
      const crownBack = this.project({ x: 0, y: -0.58, z: -0.18 }, cx, cy, scale);
      ctx.save();
      ctx.fillStyle = capCol;
      ctx.beginPath();
      ctx.ellipse(crownBack.x, crownBack.y, scale * 1.02, scale * 0.88, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Textured 3D Head Quad Mesh (Painter's depth sort)
    const iw = texImage.naturalWidth || texImage.width || 864;
    const ih = texImage.naturalHeight || texImage.height || 1152;
    const fx = (texAnalysis.hairlineX ?? 0.5) * iw;
    const fyTop = (texAnalysis.hairlineY ?? 0.22) * ih;
    const fyBot = (texAnalysis.chinY ?? (texAnalysis.hairlineY + texAnalysis.faceHeight * 0.96)) * ih;
    const fw = (texAnalysis.faceWidth ?? 0.34) * iw;
    const fMidY = (fyTop + fyBot) * 0.5;
    const fh = fyBot - fyTop;

    const cols = 16;
    const rows = 16;
    const grid = [];
    for (let r = 0; r <= rows; r++) {
      const v = -1 + (r / rows) * 2;
      const rowPts = [];
      for (let c = 0; c <= cols; c++) {
        const u = -1 + (c / cols) * 2;
        const p3 = this.sculptPoint(u, v, texAnalysis);
        const p2 = this.project(p3, cx, cy, scale);
        // Slightly tighter UV mapping keeps edges on real skin/hair instead of studio background!
        const sx = Math.max(0, Math.min(iw - 1, fx + u * fw * 0.56));
        const sy = Math.max(0, Math.min(ih - 1, fMidY + v * fh * 0.58));
        rowPts.push({ p2, p3, sx, sy });
      }
      grid.push(rowPts);
    }

    const quads = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const a = grid[r][c];
        const b = grid[r][c + 1];
        const d = grid[r + 1][c];
        const e = grid[r + 1][c + 1];
        const zAvg = (a.p2.z + b.p2.z + d.p2.z + e.p2.z) * 0.25;
        if (zAvg < -0.22) continue;
        quads.push({ a, b, d, e, zAvg });
      }
    }
    quads.sort((q1, q2) => q1.zAvg - q2.zAvg);

    for (const q of quads) {
      drawTexturedTri(ctx, texImage, q.a, q.b, q.e);
      drawTexturedTri(ctx, texImage, q.a, q.e, q.d);
      if (this.showWireframe) {
        ctx.strokeStyle = 'rgba(227, 178, 109, 0.35)';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(q.a.p2.x, q.a.p2.y);
        ctx.lineTo(q.b.p2.x, q.b.p2.y);
        ctx.lineTo(q.e.p2.x, q.e.p2.y);
        ctx.lineTo(q.d.p2.x, q.d.p2.y);
        ctx.closePath();
        ctx.stroke();
      }
    }

    // Subtle 3D rim shading on left/right edges so head feels genuinely sculpted
    ctx.save();
    const headCenter = this.project({ x: 0, y: 0, z: 0.2 }, cx, cy, scale);
    const rim = ctx.createRadialGradient(headCenter.x, headCenter.y - scale * 0.1, scale * 0.45, headCenter.x, headCenter.y, scale * 1.18);
    rim.addColorStop(0, 'rgba(0,0,0,0)');
    rim.addColorStop(1, 'rgba(18,14,10,0.22)');
    ctx.fillStyle = rim;
    ctx.beginPath();
    ctx.ellipse(headCenter.x, headCenter.y, scale * 1.02, scale * 1.24, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // 3D Skull-Locked Hair Overlay anchored directly to forehead/crown 3D coordinates!
    if (state.layers.showHair && hairCanvas) {
      const meta = state.overlayMeta[state.selectedStyleId] || { hairlineY: 0.40, innerWidth: 0.65, innerCenterX: 0.50 };
      const crown3D = this.project({ x: 0, y: -0.90, z: 0.34 }, cx, cy, scale);
      const templeL = this.project({ x: -0.96, y: -0.45, z: 0.12 }, cx, cy, scale);
      const templeR = this.project({ x: 0.96, y: -0.45, z: 0.12 }, cx, cy, scale);

      const skullSpan = Math.hypot(templeR.x - templeL.x, templeR.y - templeL.y);
      const innerW = Math.max(meta.innerWidth, 0.36);
      const baseW = (skullSpan / innerW) * 0.94 * (state.adjust.scale / 100);
      const drawW = baseW * ((state.adjust.stretchX || 100) / 100);
      const drawH = baseW * (hairCanvas.height / hairCanvas.width) * ((state.adjust.stretchY || 100) / 100);
      const headRoll = Math.atan2(templeR.y - templeL.y, templeR.x - templeL.x);

      ctx.save();
      ctx.translate(crown3D.x + (state.adjust.offsetX || 0) * 0.65, crown3D.y + scale * 0.16 + (state.adjust.offsetY || 0) * 0.55);
      ctx.rotate(headRoll + (state.adjust.tilt * Math.PI) / 180);
      const compressX = Math.max(0.76, Math.cos(this.rotY * 0.80));
      ctx.transform(compressX * (state.adjust.flipH ? -1 : 1), Math.sin(this.rotY) * -0.05, 0, 1, 0, 0);
      ctx.globalAlpha = state.adjust.opacity / 100;
      const pivX = (meta.innerCenterX - 0.5) * drawW;
      const pivY = (meta.hairlineY - 0.5) * drawH;
      ctx.drawImage(hairCanvas, -drawW * 0.5 - pivX, -drawH * 0.5 - pivY, drawW, drawH);
      ctx.restore();
    }

    // Compact angle readout pill near top-right so it never collides with bottom HTML hint
    const yDeg = Math.round((this.rotY * 180) / Math.PI);
    const pDeg = Math.round((this.rotX * 180) / Math.PI);
    ctx.save();
    ctx.fillStyle = 'rgba(20, 17, 14, 0.72)';
    ctx.beginPath();
    ctx.roundRect(cw - 246, 20, 226, 38, 999);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = '600 18px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`Yaw ${yDeg}° · Pitch ${pDeg}°`, cw - 133, 45);
    ctx.restore();
  }
}

function drawTexturedTri(ctx, img, p0, p1, p2) {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(p0.p2.x, p0.p2.y);
  ctx.lineTo(p1.p2.x, p1.p2.y);
  ctx.lineTo(p2.p2.x, p2.p2.y);
  ctx.closePath();
  ctx.clip();

  const x0 = p0.p2.x, y0 = p0.p2.y;
  const x1 = p1.p2.x, y1 = p1.p2.y;
  const x2 = p2.p2.x, y2 = p2.p2.y;
  const u0 = p0.sx, v0 = p0.sy;
  const u1 = p1.sx, v1 = p1.sy;
  const u2 = p2.sx, v2 = p2.sy;

  const denom = (u0 * (v1 - v2) - v0 * (u1 - u2) + (u1 * v2 - u2 * v1));
  if (Math.abs(denom) < 1e-4) { ctx.restore(); return; }

  const a = (x0 * (v1 - v2) - v0 * (x1 - x2) + (x1 * v2 - x2 * v1)) / denom;
  const b = (y0 * (v1 - v2) - v0 * (y1 - y2) + (y1 * v2 - y2 * v1)) / denom;
  const c = (u0 * (x1 - x2) - x0 * (u1 - u2) + (u1 * x2 - u2 * x1)) / denom;
  const d = (u0 * (y1 - y2) - y0 * (u1 - u2) + (u1 * y2 - u2 * y1)) / denom;
  const e = (u0 * (v1 * x2 - v2 * x1) - v0 * (u1 * x2 - u2 * x1) + x0 * (u1 * v2 - u2 * v1)) / denom;
  const f = (u0 * (v1 * y2 - v2 * y1) - v0 * (u1 * y2 - u2 * y1) + y0 * (u1 * v2 - u2 * v1)) / denom;

  ctx.transform(a, b, c, d, e, f);
  ctx.drawImage(img, 0, 0);
  ctx.restore();
}

function shadeHex(hex, delta) {
  const clean = (hex || '#c69577').replace('#', '');
  const r = Math.max(0, Math.min(255, parseInt(clean.slice(0, 2), 16) + delta));
  const g = Math.max(0, Math.min(255, parseInt(clean.slice(2, 4), 16) + delta));
  const b = Math.max(0, Math.min(255, parseInt(clean.slice(4, 6), 16) + delta));
  return `rgb(${r},${g},${b})`;
}
