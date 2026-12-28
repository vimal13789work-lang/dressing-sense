/**
 * Dressing Sense — 100% Offline Pure-JS Multi-View 3D Head Reconstruction Engine.
 *
 * Stage 1: Stitches multiple video frames or uploaded photos (Front, Left, Right, Up, Down)
 * into a single continuous cylindrical/spherical 3D Head Texture Atlas (1024x768) with
 * cosine-feathered overlap blending and bare 3D head inspection.
 *
 * Stage 2: Locks the selected hairstyle onto the 3D skull coordinates so rotating the
 * head moves face, sides, and hair together smoothly in 3D space.
 */

export class OfflineHead3D {
  constructor() {
    this.rotY = 0; // yaw radians
    this.rotX = 0; // pitch radians
    this.zoom = 1.0;
    this.showWireframe = false;
    this.showAtlas = false;
    this.atlasCanvas = null;
    this.atlasInfo = null;
    this.consensus = null;
  }

  setPose(yawDeg, pitchDeg) {
    const maxY = (this.atlasInfo?.viewsUsed || 1) >= 3 ? 0.96 : 0.62;
    this.rotY = Math.max(-maxY, Math.min(maxY, (yawDeg * Math.PI) / 180));
    this.rotX = Math.max(-0.38, Math.min(0.38, (pitchDeg * Math.PI) / 180));
  }

  nudge(dYawRad, dPitchRad) {
    const maxY = (this.atlasInfo?.viewsUsed || 1) >= 3 ? 0.96 : 0.62;
    this.rotY = Math.max(-maxY, Math.min(maxY, this.rotY + dYawRad));
    this.rotX = Math.max(-0.38, Math.min(0.38, this.rotX + dPitchRad));
  }

  reset() {
    this.rotY = 0;
    this.rotX = 0;
    this.zoom = 1.0;
  }

  clearAtlas() {
    this.atlasCanvas = null;
    this.atlasInfo = null;
    this.consensus = null;
    this.showAtlas = false;
  }

  /**
   * Builds a seamless 1024x768 multi-view 3D head texture atlas from multiple frames/photos.
   * Each view is cosine-feathered onto its true yaw column band so Left -> Front -> Right fuse smoothly!
   */
  buildAtlas(frames, consensusAnalysis) {
    const valid = (frames || []).filter((f) => f && f.image && f.analysis);
    if (!valid.length) return null;

    const aw = 1024;
    const ah = 768;
    const atlas = document.createElement('canvas');
    atlas.width = aw;
    atlas.height = ah;
    const ctx = atlas.getContext('2d');

    const skinHex = consensusAnalysis?.skinHex || valid[0].analysis.skinHex || '#c59272';
    const hairHex = consensusAnalysis?.naturalHairHex || valid[0].analysis.naturalHairHex || '#1e1916';

    // 1. Base gradient fills crown/hair top and neck/skin sides seamlessly so zero white gaps exist!
    const bgGrad = ctx.createLinearGradient(0, 0, 0, ah);
    bgGrad.addColorStop(0.0, shadeHex(hairHex, -6));
    bgGrad.addColorStop(0.18, shadeHex(hairHex, 2));
    bgGrad.addColorStop(0.28, shadeHex(skinHex, -18));
    bgGrad.addColorStop(0.68, shadeHex(skinHex, -10));
    bgGrad.addColorStop(1.0, shadeHex(skinHex, -30));
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, aw, ah);

    // Subtle side shading gradient (darker toward rear temples/ears)
    const sideGrad = ctx.createLinearGradient(0, 0, aw, 0);
    sideGrad.addColorStop(0.0, 'rgba(18,12,8,0.34)');
    sideGrad.addColorStop(0.22, 'rgba(18,12,8,0.10)');
    sideGrad.addColorStop(0.5, 'rgba(0,0,0,0)');
    sideGrad.addColorStop(0.78, 'rgba(18,12,8,0.10)');
    sideGrad.addColorStop(1.0, 'rgba(18,12,8,0.34)');
    ctx.fillStyle = sideGrad;
    ctx.fillRect(0, 0, aw, ah);

    // Sort frames so outer side views lay down first and crispest center views sit cleanly on top
    const ordered = [...valid].sort((a, b) => Math.abs(b.analysis.yaw || 0) - Math.abs(a.analysis.yaw || 0));

    let minYaw = 0;
    let maxYaw = 0;
    let hasLeft = false;
    let hasRight = false;
    let hasCenter = false;
    let hasUp = false;
    let hasDown = false;

    for (const fr of ordered) {
      const a = fr.analysis;
      const yaw = Math.max(-48, Math.min(48, a.yaw || 0));
      const pitch = Math.max(-25, Math.min(25, a.pitch || 0));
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

      // Crop tight inside real face+crown region so bright background wall never leaks into UV atlas!
      const cropX = Math.max(0, fx - fw * 0.50);
      const cropY = Math.max(0, fyTop - fh * 0.20);
      const cropW = Math.min(iw - cropX, fw * 1.00);
      const cropH = Math.min(ih - cropY, fh * 1.32);

      // Build feathered patch for smooth multi-view blending
      const patchW = ordered.length === 1 ? Math.round(aw * 0.88) : Math.round(aw * 0.58);
      const patchH = Math.round(ah * 0.94);
      const patch = document.createElement('canvas');
      patch.width = patchW;
      patch.height = patchH;
      const pctx = patch.getContext('2d');
      pctx.drawImage(fr.image, cropX, cropY, cropW, cropH, 0, 0, patchW, patchH);

      if (ordered.length > 1) {
        pctx.globalCompositeOperation = 'destination-in';
        const mg = pctx.createRadialGradient(
          patchW * 0.5,
          patchH * 0.52,
          Math.min(patchW, patchH) * 0.22,
          patchW * 0.5,
          patchH * 0.52,
          Math.min(patchW, patchH) * 0.48
        );
        mg.addColorStop(0.0, 'rgba(0,0,0,1)');
        mg.addColorStop(0.62, 'rgba(0,0,0,0.92)');
        mg.addColorStop(0.86, 'rgba(0,0,0,0.34)');
        mg.addColorStop(1.0, 'rgba(0,0,0,0)');
        pctx.fillStyle = mg;
        pctx.fillRect(0, 0, patchW, patchH);
      }

      const destCenterX = aw * 0.5 + (yaw / 92) * aw * 0.54;
      const destCenterY = ah * 0.50 - (pitch / 55) * ah * 0.08;
      const alpha = ordered.length === 1 ? 1.0 : (Math.abs(yaw) <= 8 ? 0.95 : 0.78);

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.drawImage(patch, destCenterX - patchW * 0.5, destCenterY - patchH * 0.5, patchW, patchH);
      ctx.restore();
    }

    this.atlasCanvas = atlas;
    this.consensus = consensusAnalysis || valid[0].analysis;
    this.atlasInfo = {
      viewsUsed: valid.length,
      minYaw: Math.round(minYaw),
      maxYaw: Math.round(maxYaw),
      hasLeft,
      hasCenter,
      hasRight,
      hasUp,
      hasDown,
      coveragePct: Math.min(100, Math.round(40 + (hasLeft ? 20 : 0) + (hasRight ? 20 : 0) + (hasCenter ? 10 : 0) + ((hasUp || hasDown) ? 10 : 0))),
      builtAt: Date.now(),
    };
    return this.atlasInfo;
  }

  /**
   * Sculpted natural-proportion 3D vertex (gentle depth prevents distorted warping when turning!).
   */
  sculptPoint(u, v, analysis) {
    const jawRatio = analysis?.jawRatio || 0.80;
    const fhRatio = analysis?.foreheadRatio || 0.84;
    const aspectY = Math.max(1.18, Math.min(1.42, (analysis?.ratio || 1.35) * 0.92));

    let taperX = 1.0;
    if (v < -0.25) taperX = 1.0 - (1.0 - fhRatio) * Math.min(1, (-0.25 - v) / 0.75) * 0.45;
    if (v > 0.25) taperX = 1.0 - (1.0 - jawRatio) * Math.min(1, (v - 0.25) / 0.75) * 0.72;

    const theta = u * (Math.PI * 0.44);
    const phi = v * (Math.PI * 0.42);

    const cosPhi = Math.cos(phi);
    const x = Math.sin(theta) * cosPhi * taperX * 1.05;
    const y = Math.sin(phi) * aspectY;
    let z = Math.cos(theta) * cosPhi * 0.48;

    // Gentle natural nose bridge relief (avoids pinched cheek/nose bulge!)
    const noseDist = Math.hypot(u / 0.16, (v - 0.08) / 0.24);
    if (noseDist < 1.0) z += (1.0 - noseDist * noseDist) * 0.08;

    const chinDist = Math.hypot(u / 0.30, (v - 0.72) / 0.22);
    if (chinDist < 1.0) z += (1.0 - chinDist * chinDist) * 0.03;

    return { x, y, z };
  }

  project(p, cx, cy, scale) {
    const cosY = Math.cos(this.rotY);
    const sinY = Math.sin(this.rotY);
    const x1 = p.x * cosY + p.z * sinY;
    const z1 = -p.x * sinY + p.z * cosY;

    const cosX = Math.cos(this.rotX);
    const sinX = Math.sin(this.rotX);
    const y2 = p.y * cosX - z1 * sinX;
    const z2 = p.y * sinX + z1 * cosX;

    const fov = 4.6;
    const persp = fov / Math.max(1.5, fov - z2);
    return {
      x: cx + x1 * scale * persp,
      y: cy + y2 * scale * persp,
      z: z2,
      persp,
    };
  }

  /**
   * Renders the reconstructed 3D head mesh (either Bare Stage 1 OR With Hair Stage 2!).
   */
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

    // Studio gradient backdrop
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const bg = ctx.createRadialGradient(cw * 0.5, ch * 0.42, 80, cw * 0.5, ch * 0.5, cw * 0.9);
    bg.addColorStop(0, isDark ? '#2c2722' : '#efe9df');
    bg.addColorStop(1, isDark ? '#12100e' : '#d6cdc0');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, cw, ch);

    // Optional debug view showing the stitched multi-view cylindrical UV texture atlas!
    if (this.showAtlas && this.atlasCanvas) {
      const aw = cw - 64;
      const ah = Math.round((this.atlasCanvas.height / this.atlasCanvas.width) * aw);
      const ax = 32;
      const ay = Math.round((ch - ah) * 0.5);
      ctx.save();
      ctx.strokeStyle = 'rgba(166,118,66,0.6)';
      ctx.lineWidth = 3;
      ctx.drawImage(this.atlasCanvas, ax, ay, aw, ah);
      ctx.strokeRect(ax, ay, aw, ah);
      ctx.fillStyle = 'rgba(20,17,14,0.82)';
      ctx.beginPath();
      ctx.roundRect(ax, ay - 46, 360, 36, 999);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = '600 17px system-ui, sans-serif';
      ctx.fillText(`Stitched 3D Texture Atlas (${this.atlasInfo?.viewsUsed || 1} views)`, ax + 16, ay - 22);
      ctx.restore();
      return;
    }

    if (!this.atlasCanvas && state.baseImage) {
      this.buildAtlas([{ image: state.baseImage, analysis }], analysis);
    }
    const texImage = this.atlasCanvas;
    const tw = texImage.width;
    const th = texImage.height;

    const cx = cw * 0.5;
    const cy = ch * 0.49;
    const scale = Math.min(cw, ch) * 0.305 * this.zoom;

    // Grounded soft shadow
    ctx.save();
    ctx.fillStyle = 'rgba(0,0,0,0.20)';
    ctx.filter = 'blur(26px)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + scale * 1.56, scale * 0.78, scale * 0.13, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Sculpted neck pedestal
    const skinHex = analysis.skinHex || '#c59272';
    ctx.save();
    const neckG = ctx.createLinearGradient(cx - scale * 0.42, cy + scale, cx + scale * 0.42, cy + scale);
    neckG.addColorStop(0, shadeHex(skinHex, -36));
    neckG.addColorStop(0.5, shadeHex(skinHex, -8));
    neckG.addColorStop(1, shadeHex(skinHex, -38));
    ctx.fillStyle = neckG;
    const nShift = Math.sin(this.rotY) * -scale * 0.05;
    ctx.beginPath();
    ctx.moveTo(cx - scale * 0.30 + nShift, cy + scale * 0.96);
    ctx.lineTo(cx + scale * 0.30 + nShift, cy + scale * 0.96);
    ctx.quadraticCurveTo(cx + scale * 0.36 + nShift, cy + scale * 1.44, cx + scale * 0.48 + nShift, cy + scale * 1.54);
    ctx.lineTo(cx - scale * 0.48 + nShift, cy + scale * 1.54);
    ctx.quadraticCurveTo(cx - scale * 0.36 + nShift, cy + scale * 1.44, cx - scale * 0.30 + nShift, cy + scale * 0.96);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // High-density 20x20 textured quad mesh from the continuous multi-view atlas!
    const cols = 20;
    const rows = 20;
    const grid = [];
    for (let r = 0; r <= rows; r++) {
      const v = -1 + (r / rows) * 2;
      const rowPts = [];
      for (let c = 0; c <= cols; c++) {
        const u = -1 + (c / cols) * 2;
        const p3 = this.sculptPoint(u, v, analysis);
        const p2 = this.project(p3, cx, cy, scale);
        // Clean linear UV mapping onto stitched 1024x768 cylindrical atlas
        const sx = Math.max(0, Math.min(tw - 1, tw * (0.06 + ((u + 1) * 0.5) * 0.88)));
        const sy = Math.max(0, Math.min(th - 1, th * (0.04 + ((v + 1) * 0.5) * 0.92)));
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
        if (zAvg < -0.25) continue;
        quads.push({ a, b, d, e, zAvg });
      }
    }
    quads.sort((q1, q2) => q1.zAvg - q2.zAvg);

    for (const q of quads) {
      drawTexturedTri(ctx, texImage, q.a, q.b, q.e, this.showWireframe);
      drawTexturedTri(ctx, texImage, q.a, q.e, q.d, this.showWireframe);
      if (this.showWireframe) {
        ctx.strokeStyle = 'rgba(227, 178, 109, 0.36)';
        ctx.lineWidth = 0.85;
        ctx.beginPath();
        ctx.moveTo(q.a.p2.x, q.a.p2.y);
        ctx.lineTo(q.b.p2.x, q.b.p2.y);
        ctx.lineTo(q.e.p2.x, q.e.p2.y);
        ctx.lineTo(q.d.p2.x, q.d.p2.y);
        ctx.closePath();
        ctx.stroke();
      }
    }

    // Smooth 3D rim shading for realistic volume
    const headCenter = this.project({ x: 0, y: 0, z: 0.2 }, cx, cy, scale);
    ctx.save();
    const rim = ctx.createRadialGradient(headCenter.x, headCenter.y - scale * 0.12, scale * 0.50, headCenter.x, headCenter.y, scale * 1.18);
    rim.addColorStop(0, 'rgba(0,0,0,0)');
    rim.addColorStop(1, 'rgba(18,14,10,0.22)');
    ctx.fillStyle = rim;
    ctx.beginPath();
    ctx.ellipse(headCenter.x, headCenter.y, scale * 1.03, scale * 1.24, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // STAGE 2 ONLY: Skull-Locked Hairstyle Overlay anchored directly to REAL sculpted forehead/temple vertices!
    if (showHair && hairCanvas) {
      const meta = state.overlayMeta[state.selectedStyleId] || { hairlineY: 0.40, innerWidth: 0.65, innerCenterX: 0.50 };
      const crown3D = this.project(this.sculptPoint(0, -0.66, analysis), cx, cy, scale);
      const templeL = this.project(this.sculptPoint(-0.88, -0.22, analysis), cx, cy, scale);
      const templeR = this.project(this.sculptPoint(0.88, -0.22, analysis), cx, cy, scale);

      const skullSpan = Math.hypot(templeR.x - templeL.x, templeR.y - templeL.y);
      const innerW = Math.max(meta.innerWidth, 0.36);
      const baseW = (skullSpan / innerW) * 0.96 * (state.adjust.scale / 100);
      const drawW = baseW * ((state.adjust.stretchX || 100) / 100);
      const drawH = baseW * (hairCanvas.height / hairCanvas.width) * ((state.adjust.stretchY || 100) / 100);
      const headRoll = Math.atan2(templeR.y - templeL.y, templeR.x - templeL.x);

      ctx.save();
      ctx.translate(crown3D.x + (state.adjust.offsetX || 0) * 0.65, crown3D.y + (state.adjust.offsetY || 0) * 0.55);
      ctx.rotate(headRoll + (state.adjust.tilt * Math.PI) / 180);
      const compressX = Math.max(0.80, Math.cos(this.rotY * 0.60));
      ctx.transform(compressX * (state.adjust.flipH ? -1 : 1), Math.sin(this.rotY) * -0.02, 0, 1, 0, 0);
      ctx.globalAlpha = state.adjust.opacity / 100;
      const pivX = (meta.innerCenterX - 0.5) * drawW;
      const pivY = (meta.hairlineY - 0.5) * drawH;
      ctx.drawImage(hairCanvas, -drawW * 0.5 - pivX, -drawH * 0.5 - pivY, drawW, drawH);
      ctx.restore();
    }

    // Compact angle + stage pill in top-right (never collides with HTML bottom hint!)
    const yDeg = Math.round((this.rotY * 180) / Math.PI);
    const pDeg = Math.round((this.rotX * 180) / Math.PI);
    const stageTxt = showHair ? '3D + Hair' : 'Bare 3D Head';
    const label = `${stageTxt} · ${yDeg}°/${pDeg}°`;
    ctx.save();
    ctx.font = '600 17px system-ui, sans-serif';
    const lw = ctx.measureText(label).width + 28;
    ctx.fillStyle = 'rgba(20, 17, 14, 0.78)';
    ctx.beginPath();
    ctx.roundRect(cw - lw - 18, 18, lw, 36, 999);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.fillText(label, cw - lw - 4, 42);
    ctx.restore();
  }
}

function drawTexturedTri(ctx, img, p0, p1, p2, wireframe = false) {
  ctx.save();
  // Expand triangle slightly outward from centroid to seal sub-pixel canvas seam gaps!
  const cx = (p0.p2.x + p1.p2.x + p2.p2.x) / 3;
  const cy = (p0.p2.y + p1.p2.y + p2.p2.y) / 3;
  const pad = wireframe ? 0 : 0.75;
  const exp = (p) => {
    const dx = p.p2.x - cx;
    const dy = p.p2.y - cy;
    const d = Math.hypot(dx, dy) || 1;
    return { x: p.p2.x + (dx / d) * pad, y: p.p2.y + (dy / d) * pad };
  };
  const e0 = exp(p0), e1 = exp(p1), e2 = exp(p2);

  ctx.beginPath();
  ctx.moveTo(e0.x, e0.y);
  ctx.lineTo(e1.x, e1.y);
  ctx.lineTo(e2.x, e2.y);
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
