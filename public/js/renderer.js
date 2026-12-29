/**
 * Dressing Sense — High-DPI Offline Studio Canvas Renderer & Exporter.
 * Handles: Photo Studio filters, Portrait Bokeh, Hair + Dual-Tone Ombre + Gloss,
 * Freehand Eraser/Restore Brush Mask, Beard/Eyewear/Accessory Layers,
 * Guides/Mesh/Golden Ratio, Multi-Mode Comparison, and Collage/Brief PNG Exports.
 */
import { COLOR_SHADES, FACE_SHAPES, HAIRSTYLE_CATALOG, LENS_TINTS } from './catalog.js';
import { drawBeardLayer, drawEyewearLayer, drawAccessoryLayer } from './overlays-svg.js';
import { STUDIO_BACKGROUNDS } from './pro-features.js';

export class StudioRenderer {
  constructor() {
    this.tintedCache = new Map();
    this.maskCanvas = document.createElement('canvas');
    this.maskCanvas.width = 864;
    this.maskCanvas.height = 1152;
    this.maskCtx = this.maskCanvas.getContext('2d');
    this.hasMaskEdits = false;
  }

  resetMask(w = 864, h = 1152) {
    this.maskCanvas.width = w;
    this.maskCanvas.height = h;
    this.maskCtx.clearRect(0, 0, w, h);
    this.hasMaskEdits = false;
  }

  paintMask(normX, normY, sizePx, softness, mode = 'erase') {
    const mw = this.maskCanvas.width;
    const mh = this.maskCanvas.height;
    const x = normX * mw;
    const y = normY * mh;
    const r = Math.max(4, sizePx);

    this.maskCtx.save();
    if (mode === 'erase') {
      // Mask holds white alpha regions that get subtracted from the hair layer
      this.maskCtx.globalCompositeOperation = 'source-over';
      const g = this.maskCtx.createRadialGradient(x, y, r * Math.max(0.05, 1 - softness), x, y, r);
      g.addColorStop(0, 'rgba(255,255,255,1)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      this.maskCtx.fillStyle = g;
      this.maskCtx.beginPath();
      this.maskCtx.arc(x, y, r, 0, Math.PI * 2);
      this.maskCtx.fill();
      this.hasMaskEdits = true;
    } else {
      // Restore removes from erase mask
      this.maskCtx.globalCompositeOperation = 'destination-out';
      const g = this.maskCtx.createRadialGradient(x, y, r * Math.max(0.05, 1 - softness), x, y, r);
      g.addColorStop(0, 'rgba(0,0,0,1)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      this.maskCtx.fillStyle = g;
      this.maskCtx.beginPath();
      this.maskCtx.arc(x, y, r, 0, Math.PI * 2);
      this.maskCtx.fill();
    }
    this.maskCtx.restore();
  }

  getProcessedHairCanvas(styleId, img, overlayMeta, adjust) {
    if (!img) return null;
    const key = [
      styleId,
      adjust.shadeId,
      adjust.customHex,
      adjust.tintStrength,
      adjust.ombreEnabled ? 1 : 0,
      adjust.tipHex,
      adjust.ombreSplit,
      adjust.ombreStrength,
      adjust.hairBrightness,
      adjust.hairContrast,
      adjust.hairSaturation,
      adjust.hueShift,
      adjust.hairSoftness,
      adjust.glossSheen,
    ].join('|');

    if (this.tintedCache.has(key)) return this.tintedCache.get(key);

    const off = document.createElement('canvas');
    off.width = img.naturalWidth || img.width;
    off.height = img.naturalHeight || img.height;
    const octx = off.getContext('2d');

    octx.filter = `brightness(${adjust.hairBrightness}%) contrast(${adjust.hairContrast}%) saturate(${adjust.hairSaturation}%) hue-rotate(${adjust.hueShift}deg)`;
    octx.drawImage(img, 0, 0, off.width, off.height);
    octx.filter = 'none';

    // Shade recoloring (natural / curated / custom hex)
    const targetHex = adjust.shadeId === 'custom'
      ? adjust.customHex
      : (COLOR_SHADES.find((s) => s.id === adjust.shadeId)?.hex || null);

    if (targetHex && adjust.shadeId !== 'natural' && adjust.tintStrength > 0) {
      const alpha = adjust.tintStrength / 100;
      const tintLayer = document.createElement('canvas');
      tintLayer.width = off.width;
      tintLayer.height = off.height;
      const tctx = tintLayer.getContext('2d');
      tctx.drawImage(off, 0, 0);
      tctx.globalCompositeOperation = 'source-atop';
      tctx.fillStyle = targetHex;
      tctx.fillRect(0, 0, tintLayer.width, tintLayer.height);

      octx.save();
      octx.globalCompositeOperation = 'color';
      octx.globalAlpha = alpha * 0.92;
      octx.drawImage(tintLayer, 0, 0);
      octx.globalCompositeOperation = 'soft-light';
      octx.globalAlpha = alpha * 0.36;
      octx.drawImage(tintLayer, 0, 0);
      if (adjust.shadeId === 'jet-black') {
        octx.globalCompositeOperation = 'multiply';
        octx.globalAlpha = alpha * 0.45;
        octx.drawImage(tintLayer, 0, 0);
      }
      octx.restore();
    }

    // Dual-tone Ombre / Balayage highlights
    if (adjust.ombreEnabled && adjust.ombreStrength > 0 && adjust.tipHex) {
      const splitY = off.height * (adjust.ombreSplit / 100);
      const omb = document.createElement('canvas');
      omb.width = off.width;
      omb.height = off.height;
      const omx = omb.getContext('2d');
      omx.drawImage(off, 0, 0);
      omx.globalCompositeOperation = 'source-atop';
      const grad = omx.createLinearGradient(0, Math.max(0, splitY - off.height * 0.16), 0, off.height);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, adjust.tipHex);
      omx.fillStyle = grad;
      omx.fillRect(0, 0, omb.width, omb.height);

      octx.save();
      octx.globalCompositeOperation = 'color';
      octx.globalAlpha = (adjust.ombreStrength / 100) * 0.85;
      octx.drawImage(omb, 0, 0);
      octx.globalCompositeOperation = 'screen';
      octx.globalAlpha = (adjust.ombreStrength / 100) * 0.22;
      octx.drawImage(omb, 0, 0);
      octx.restore();
    }

    // Gloss sheen crown band
    if (adjust.glossSheen > 0) {
      const meta = overlayMeta || { hairlineY: 0.38 };
      const sheenY = off.height * Math.max(0.10, meta.hairlineY * 0.56);
      octx.save();
      octx.globalCompositeOperation = 'source-atop';
      const sg = octx.createRadialGradient(
        off.width * 0.5,
        sheenY,
        off.width * 0.04,
        off.width * 0.5,
        sheenY,
        off.width * 0.38
      );
      sg.addColorStop(0, `rgba(255,250,242,${(adjust.glossSheen / 100) * 0.28})`);
      sg.addColorStop(1, 'rgba(255,250,242,0)');
      octx.fillStyle = sg;
      octx.fillRect(0, 0, off.width, off.height);
      octx.restore();
    }

    // Overall edge softness (optional)
    if (adjust.hairSoftness > 40) {
      const blurPx = ((adjust.hairSoftness - 40) / 60) * 1.1;
      const tmp = document.createElement('canvas');
      tmp.width = off.width;
      tmp.height = off.height;
      const tx = tmp.getContext('2d');
      tx.filter = `blur(${blurPx.toFixed(2)}px)`;
      tx.drawImage(off, 0, 0);
      octx.clearRect(0, 0, off.width, off.height);
      octx.drawImage(tmp, 0, 0);
    }

    if (this.tintedCache.size > 24) {
      this.tintedCache.delete(this.tintedCache.keys().next().value);
    }
    this.tintedCache.set(key, off);
    return off;
  }

  drawBasePhoto(ctx, cw, ch, baseImage, analysis, photo) {
    if (!baseImage) return;
    ctx.save();

    // Base transforms (rotate 90deg steps, mirror)
    ctx.translate(cw * 0.5, ch * 0.5);
    if (photo.mirror) ctx.scale(-1, 1);
    ctx.rotate(((photo.rotateDeg || 0) * Math.PI) / 180);
    if (photo.zoom && photo.zoom !== 100) {
      const z = photo.zoom / 100;
      ctx.scale(z, z);
    }

    const bri = Math.max(40, photo.brightness + (photo.exposure || 0) * 1.5);
    const filterStr = `brightness(${bri}%) contrast(${photo.contrast}%) saturate(${photo.saturation}%)`;
    ctx.filter = filterStr;
    ctx.drawImage(baseImage, -cw * 0.5, -ch * 0.5, cw, ch);
    ctx.filter = 'none';
    ctx.restore();

    // Warmth tint overlay
    if (photo.warmth && photo.warmth !== 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'soft-light';
      ctx.fillStyle = photo.warmth > 0
        ? `rgba(255, 168, 88, ${Math.min(0.45, Math.abs(photo.warmth) / 100)})`
        : `rgba(110, 175, 255, ${Math.min(0.45, Math.abs(photo.warmth) / 100)})`;
      ctx.fillRect(0, 0, cw, ch);
      ctx.restore();
    }

    // Portrait Bokeh (smooth blurred background outside radial face zone, matching mirror/rotate/zoom!)
    if (photo.bokeh > 0 && analysis) {
      const blurCanvas = document.createElement('canvas');
      blurCanvas.width = cw;
      blurCanvas.height = ch;
      const bctx = blurCanvas.getContext('2d');
      bctx.save();
      bctx.translate(cw * 0.5, ch * 0.5);
      if (photo.mirror) bctx.scale(-1, 1);
      bctx.rotate(((photo.rotateDeg || 0) * Math.PI) / 180);
      if (photo.zoom && photo.zoom !== 100) {
        const z = photo.zoom / 100;
        bctx.scale(z, z);
      }
      bctx.filter = `blur(${(photo.bokeh / 100) * 10}px) ${filterStr}`;
      bctx.drawImage(baseImage, -cw * 0.5, -ch * 0.5, cw, ch);
      bctx.filter = 'none';
      bctx.restore();

      // Punch smooth sharp oval around face & shoulders
      const cx = analysis.hairlineX * cw;
      const cy = (analysis.eyeLineY || 0.36) * ch + analysis.faceHeight * ch * 0.25;
      const rx = analysis.faceWidth * cw * 1.15;
      const ry = analysis.faceHeight * ch * 1.45;
      bctx.globalCompositeOperation = 'destination-out';
      const bg = bctx.createRadialGradient(cx, cy, Math.min(rx, ry) * 0.55, cx, cy, Math.max(rx, ry) * 1.25);
      bg.addColorStop(0, 'rgba(0,0,0,1)');
      bg.addColorStop(1, 'rgba(0,0,0,0)');
      bctx.fillStyle = bg;
      bctx.fillRect(0, 0, cw, ch);
      ctx.drawImage(blurCanvas, 0, 0);
    }

    // Vignette
    if (photo.vignette > 0) {
      const vg = ctx.createRadialGradient(cw * 0.5, ch * 0.45, cw * 0.25, cw * 0.5, ch * 0.5, cw * 0.85);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, `rgba(12,10,8,${(photo.vignette / 100) * 0.65})`);
      ctx.fillStyle = vg;
      ctx.fillRect(0, 0, cw, ch);
    }
  }

  drawSingleStyledScene(ctx, cw, ch, state, hairImg, overrideStyleId = null, overrideShadeId = null, skipOverlayGuides = false) {
    const styleId = overrideStyleId || state.selectedStyleId;
    const style = HAIRSTYLE_CATALOG.find((s) => s.id === styleId) || HAIRSTYLE_CATALOG[0];
    const analysis = state.analysis;
    if (!state.baseImage || !analysis) return;

    this.drawBasePhoto(ctx, cw, ch, state.baseImage, analysis, state.photo);
    const pro = state.pro || {};

    // Studio Background Swapper (soft subject-centered backdrop tint)
    if (pro.bgId && pro.bgId !== 'original' && pro.bgId !== 'blur') {
      const bgDef = STUDIO_BACKGROUNDS.find((b) => b.id === pro.bgId);
      if (bgDef?.color) {
        const bgLayer = document.createElement('canvas');
        bgLayer.width = cw; bgLayer.height = ch;
        const bctx = bgLayer.getContext('2d');
        bctx.fillStyle = bgDef.color;
        bctx.fillRect(0, 0, cw, ch);
        bctx.globalCompositeOperation = 'destination-out';
        const sx = (analysis.hairlineX ?? 0.5) * cw;
        const sy = ((analysis.hairlineY ?? 0.25) + (analysis.faceHeight ?? 0.45) * 0.55) * ch;
        const sr = Math.max(cw, ch) * 0.36;
        const g = bctx.createRadialGradient(sx, sy, sr * 0.52, sx, sy, sr * 1.18);
        g.addColorStop(0, 'rgba(0,0,0,1)');
        g.addColorStop(0.7, 'rgba(0,0,0,0.85)');
        g.addColorStop(1, 'rgba(0,0,0,0)');
        bctx.fillStyle = g;
        bctx.fillRect(0, 0, cw, ch);
        ctx.save();
        ctx.globalAlpha = 0.88;
        ctx.drawImage(bgLayer, 0, 0);
        ctx.restore();
      }
    }

    const adjBase = overrideShadeId
      ? { ...state.adjust, shadeId: overrideShadeId, tintStrength: overrideShadeId === 'natural' ? 0 : 60 }
      : state.adjust;
    // Dye fade week (1..8) gently reduces tint strength & adds slight softness over washes
    const fadeWeek = Number(pro.fadeWeek || 1);
    const fadeMul = Math.max(0.45, 1.0 - (fadeWeek - 1) * 0.075);
    const adj = fadeWeek > 1
      ? { ...adjBase, tintStrength: Math.round((adjBase.tintStrength || 0) * fadeMul) }
      : adjBase;

    // Subtle Eyebrow Tint & Natural Lip Touch-Up mapped to real MediaPipe 478 landmarks
    if (analysis.landmarks?.length >= 468) {
      const lm = analysis.landmarks;
      if ((pro.browTint || 0) > 0) {
        const browHex = adj.shadeId === 'custom'
          ? adj.customHex
          : (COLOR_SHADES.find((c) => c.id === adj.shadeId)?.hex || analysis.naturalHairHex || '#241c17');
        const drawBrow = (idxs) => {
          ctx.save();
          ctx.beginPath();
          idxs.forEach((li, k) => {
            const x = lm[li].x * cw, y = lm[li].y * ch;
            if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
          });
          ctx.closePath();
          ctx.fillStyle = browHex;
          ctx.globalAlpha = (pro.browTint / 100) * 0.42;
          ctx.filter = 'blur(2.5px)';
          ctx.fill();
          ctx.restore();
        };
        drawBrow([70, 63, 105, 66, 107, 55, 65, 52, 53, 46]);
        drawBrow([300, 293, 334, 296, 336, 285, 295, 282, 283, 276]);
      }
      if ((pro.lipTint || 0) > 0) {
        const lipLoop = [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185];
        ctx.save();
        ctx.beginPath();
        lipLoop.forEach((li, k) => {
          const x = lm[li].x * cw, y = lm[li].y * ch;
          if (k === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        });
        ctx.closePath();
        ctx.globalCompositeOperation = 'soft-light';
        ctx.fillStyle = pro.lipHex || '#b65b61';
        ctx.globalAlpha = (pro.lipTint / 100) * 0.65;
        ctx.filter = 'blur(2px)';
        ctx.fill();
        ctx.restore();
      }
    }

    // Beard layer (sits naturally under hair sideburns)
    if (state.layers.showBeard && state.layers.beardId !== 'none') {
      const beardCol = state.layers.beardSyncHair
        ? (adj.shadeId === 'custom' ? adj.customHex : (COLOR_SHADES.find((c) => c.id === adj.shadeId)?.hex || analysis.naturalHairHex || '#211c18'))
        : state.layers.beardColor;
      drawBeardLayer(ctx, cw, ch, analysis, state.layers.beardId, {
        scale: state.layers.beardScale,
        offsetY: state.layers.beardY,
        opacity: state.layers.beardOpacity,
        color: beardCol,
        yaw: adj.yaw,
      });
    }

    // Hair layer (with volume/length/fade/grey/blendMode + optional freehand eraser mask)
    if (state.layers.showHair && hairImg) {
      const hairCanvas = this.getProcessedHairCanvas(styleId, hairImg, state.overlayMeta[styleId], adj);
      if (hairCanvas) {
        const meta = state.overlayMeta[styleId] || { hairlineY: 0.4, innerWidth: 0.62, innerCenterX: 0.5 };
        const faceW = analysis.faceWidth * cw;
        const userScale = adj.scale / 100;
        const volMul = 1.0 + ((Number(pro.volume || 100) - 100) * 0.0045);
        const lenMul = 1.0 + ((Number(pro.length || 100) - 100) * 0.005);
        const fadeW = pro.fadeHeight === 'zero' ? 0.94 : pro.fadeHeight === 'high' ? 0.96 : pro.fadeHeight === 'low' ? 1.02 : 1.0;
        const innerW = Math.max(meta.innerWidth, 0.34);
        const normalizedW = (faceW / innerW) * (style.scaleBoost || 1.0) * userScale * fadeW;
        const maxOuterW = (faceW / innerW) * 1.18 * Math.max(1, userScale);
        const baseW = Math.min(maxOuterW, normalizedW);
        const drawW = baseW * ((adj.stretchX || 100) / 100);
        const drawH = baseW * (hairCanvas.height / hairCanvas.width) * ((adj.stretchY || 100) / 100) * volMul * lenMul;

        const yawRad = ((adj.yaw || 0) * Math.PI) / 180;
        const pitchRad = ((adj.pitch || analysis.pitch || 0) * Math.PI) / 180;
        const rollRad = (((analysis.roll || 0) + (adj.tilt || 0)) * Math.PI) / 180;

        const yawCompressX = Math.max(0.75, Math.cos(yawRad * 0.85));
        const yawShiftX = Math.sin(yawRad) * faceW * 0.085;
        const yawSkewY = Math.sin(yawRad) * -0.055;
        const pitchShiftY = Math.sin(pitchRad) * faceW * 0.06;

        const anchorX = analysis.hairlineX * cw + adj.offsetX * (cw / 864) + yawShiftX;
        const anchorY = analysis.hairlineY * ch + (style.offsetYRatio || 0) * analysis.faceHeight * ch + adj.offsetY * (ch / 1152) + pitchShiftY;
        const pivotLocalX = (meta.innerCenterX - 0.5) * drawW;
        const pivotLocalY = (meta.hairlineY - 0.5) * drawH;
        const greyPct = Number(pro.greyPct || 0);
        const blendMode = pro.blendMode || 'source-over';

        const drawHairTo = (target) => {
          target.save();
          target.globalAlpha = adj.opacity / 100;
          target.globalCompositeOperation = blendMode;
          if (greyPct > 0) {
            target.filter = `saturate(${Math.max(0, 100 - greyPct)}%) brightness(${100 + greyPct * 0.25}%)`;
          }
          target.translate(anchorX, anchorY);
          target.rotate(rollRad);
          const flipSign = adj.flipH ? -1 : 1;
          target.transform(yawCompressX * flipSign, yawSkewY, 0, 1, 0, 0);
          target.shadowColor = `rgba(18, 14, 10, ${(adj.rootShadow ?? 22) / 100})`;
          target.shadowBlur = Math.max(6, faceW * 0.036);
          target.shadowOffsetY = Math.max(2, faceW * 0.014);
          target.drawImage(
            hairCanvas,
            -drawW * 0.5 - pivotLocalX,
            -drawH * 0.5 - pivotLocalY,
            drawW,
            drawH
          );
          target.restore();
        };

        if (this.hasMaskEdits && !overrideStyleId) {
          const hLayer = document.createElement('canvas');
          hLayer.width = cw;
          hLayer.height = ch;
          const hctx = hLayer.getContext('2d');
          drawHairTo(hctx);
          hctx.globalCompositeOperation = 'destination-out';
          hctx.drawImage(this.maskCanvas, 0, 0, cw, ch);
          ctx.drawImage(hLayer, 0, 0);
        } else {
          drawHairTo(ctx);
        }
      }
    }

    // Hair Accessory layer
    if (state.layers.showAccessory && state.layers.accessoryId !== 'none') {
      drawAccessoryLayer(ctx, cw, ch, analysis, state.layers.accessoryId, { yaw: adj.yaw });
    }

    // Eyewear layer (on top of hair bangs)
    if (state.layers.showEyewear && state.layers.eyewearId !== 'none') {
      const tint = LENS_TINTS.find((l) => l.id === state.layers.lensTint)?.fill || LENS_TINTS[0].fill;
      drawEyewearLayer(ctx, cw, ch, analysis, state.layers.eyewearId, {
        scale: state.layers.eyewearScale,
        offsetY: state.layers.eyewearY,
        tilt: state.layers.eyewearTilt,
        opacity: state.layers.eyewearOpacity,
        lensFill: tint,
        yaw: adj.yaw,
      });
    }

    if (!skipOverlayGuides) {
      this.drawGuides(ctx, cw, ch, analysis, state.guides);
    }
  }

  drawGuides(ctx, cw, ch, analysis, guides) {
    if (!guides || !analysis) return;

    // Rule of Thirds grid
    if (guides.thirds) {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.45)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 6]);
      [1 / 3, 2 / 3].forEach((f) => {
        ctx.beginPath();
        ctx.moveTo(cw * f, 0);
        ctx.lineTo(cw * f, ch);
        ctx.moveTo(0, ch * f);
        ctx.lineTo(cw, ch * f);
        ctx.stroke();
      });
      ctx.restore();
    }

    // Golden Ratio lines (0.382 / 0.618)
    if (guides.golden) {
      ctx.save();
      ctx.strokeStyle = 'rgba(218, 174, 96, 0.72)';
      ctx.lineWidth = 1.5;
      [0.382, 0.618].forEach((f) => {
        ctx.beginPath();
        ctx.moveTo(cw * f, 0);
        ctx.lineTo(cw * f, ch);
        ctx.moveTo(0, ch * f);
        ctx.lineTo(cw, ch * f);
        ctx.stroke();
      });
      ctx.restore();
    }

    // Symmetry center axis
    if (guides.symmetry) {
      const sx = analysis.hairlineX * cw;
      ctx.save();
      ctx.strokeStyle = 'rgba(106, 211, 154, 0.8)';
      ctx.lineWidth = 1.8;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(sx, 0);
      ctx.lineTo(sx, ch);
      ctx.stroke();
      ctx.restore();
    }

    // Hairline anchor crosshair
    if (guides.anchor) {
      const ax = analysis.hairlineX * cw;
      const ay = analysis.hairlineY * ch;
      ctx.save();
      ctx.strokeStyle = '#6ad39a';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(ax, ay, 10, 0, Math.PI * 2);
      ctx.moveTo(ax - 18, ay);
      ctx.lineTo(ax + 18, ay);
      ctx.moveTo(ax, ay - 18);
      ctx.lineTo(ax, ay + 18);
      ctx.stroke();
      ctx.restore();
    }

    // Offline CV 3D Mesh Contour
    if (guides.mesh && analysis.landmarks?.oval) {
      const lm = analysis.landmarks;
      ctx.save();
      ctx.strokeStyle = 'rgba(227, 178, 109, 0.85)';
      ctx.lineWidth = Math.max(1.5, cw / 460);
      ctx.beginPath();
      lm.oval.forEach((p, i) => {
        if (i === 0) ctx.moveTo(p.x * cw, p.y * ch);
        else ctx.lineTo(p.x * cw, p.y * ch);
      });
      ctx.closePath();
      ctx.stroke();

      // Eye line, Cheek line, Jaw line
      ctx.strokeStyle = 'rgba(106, 211, 154, 0.72)';
      ctx.setLineDash([5, 5]);
      [
        [lm.leftEye, lm.rightEye],
        [lm.leftCheek, lm.rightCheek],
        [lm.leftJaw, lm.rightJaw],
        [lm.mouthLeft, lm.mouthRight],
      ].forEach(([a, b]) => {
        if (!a || !b) return;
        ctx.beginPath();
        ctx.moveTo(a.x * cw, a.y * ch);
        ctx.lineTo(b.x * cw, b.y * ch);
        ctx.stroke();
      });

      // Key points
      ctx.setLineDash([]);
      ctx.fillStyle = '#6ad39a';
      [lm.forehead, lm.chin, lm.leftEye, lm.rightEye, lm.noseTip].forEach((p) => {
        if (!p) return;
        ctx.beginPath();
        ctx.arc(p.x * cw, p.y * ch, 4.5, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.restore();
    }
  }

  render(canvas, state) {
    if (!state.baseImage || !state.analysis) return;
    const iw = state.baseImage.naturalWidth || state.baseImage.width || 864;
    const ih = state.baseImage.naturalHeight || state.baseImage.height || 1152;
    const cw = 864;
    const ch = Math.max(640, Math.min(1320, Math.round((ih / iw) * cw)));
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, cw, ch);

    const activeImg = state.hairImages.get(state.selectedStyleId);
    const mode = state.peekOriginal ? 'original' : state.compareMode;

    if (mode === 'original') {
      this.drawBasePhoto(ctx, cw, ch, state.baseImage, state.analysis, state.photo);
      return;
    }

    if (mode === 'split-h') {
      const splitX = cw * state.splitRatio;
      this.drawBasePhoto(ctx, cw, ch, state.baseImage, state.analysis, state.photo);
      ctx.save();
      ctx.beginPath();
      ctx.rect(splitX, 0, cw - splitX, ch);
      ctx.clip();
      this.drawSingleStyledScene(ctx, cw, ch, state, activeImg);
      ctx.restore();
      return;
    }

    if (mode === 'split-v') {
      const splitY = ch * state.splitRatio;
      this.drawBasePhoto(ctx, cw, ch, state.baseImage, state.analysis, state.photo);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, splitY, cw, ch - splitY);
      ctx.clip();
      this.drawSingleStyledScene(ctx, cw, ch, state, activeImg);
      ctx.restore();
      return;
    }

    if (mode === 'side-by-side') {
      const hw = cw * 0.5;
      // Left: original
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, hw - 2, ch);
      ctx.clip();
      this.drawBasePhoto(ctx, cw, ch, state.baseImage, state.analysis, state.photo);
      ctx.restore();
      // Right: styled
      ctx.save();
      ctx.beginPath();
      ctx.rect(hw + 2, 0, hw - 2, ch);
      ctx.clip();
      this.drawSingleStyledScene(ctx, cw, ch, state, activeImg);
      ctx.restore();
      // Labels
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(hw - 2, 0, 4, ch);
      drawTag(ctx, 20, 20, 'BEFORE');
      drawTag(ctx, hw + 20, 20, 'AFTER');
      return;
    }

    if (mode === 'quad') {
      const qw = cw * 0.5;
      const qh = ch * 0.5;
      const slots = state.quadSlots.map((id, i) => id || HAIRSTYLE_CATALOG[i]?.id || state.selectedStyleId);
      slots.forEach((sId, idx) => {
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const cell = document.createElement('canvas');
        cell.width = cw;
        cell.height = ch;
        const cctx = cell.getContext('2d');
        this.drawSingleStyledScene(cctx, cw, ch, state, state.hairImages.get(sId), sId, null, true);
        ctx.drawImage(cell, col * qw, row * qh, qw, qh);
        const st = HAIRSTYLE_CATALOG.find((s) => s.id === sId);
        drawTag(ctx, col * qw + 14, row * qh + 18, `${String.fromCharCode(65 + idx)}: ${st?.nameEn || sId}`, 1.05);
      });
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(qw - 2, 0, 4, ch);
      ctx.fillRect(0, qh - 2, cw, 4);
      return;
    }

    // Default: single full styled scene
    this.drawSingleStyledScene(ctx, cw, ch, state, activeImg);
  }

  exportImage(state, opts = {}) {
    const scale = opts.scale || 1;
    const format = opts.format || 'png';
    const quality = (opts.quality || 92) / 100;
    const iw = state.baseImage.naturalWidth || 864;
    const ih = state.baseImage.naturalHeight || 1152;
    const cw = 864 * scale;
    const ch = Math.round((ih / iw) * cw);

    const out = document.createElement('canvas');
    out.width = cw;
    out.height = ch;
    const octx = out.getContext('2d');
    this.drawSingleStyledScene(octx, cw, ch, state, state.hairImages.get(state.selectedStyleId), null, null, true);

    if (opts.watermark) {
      drawTag(octx, cw - 200 * scale, ch - 46 * scale, 'Dressing Sense', scale);
    }

    const mime = format === 'jpeg' ? 'image/jpeg' : format === 'webp' ? 'image/webp' : 'image/png';
    return { dataUrl: out.toDataURL(mime, quality), canvas: out, mime };
  }

  exportCollage(state) {
    const cw = 864;
    const ch = 1152;
    const out = document.createElement('canvas');
    out.width = cw * 2 + 24;
    out.height = ch + 110;
    const octx = out.getContext('2d');
    octx.fillStyle = '#f7f4ef';
    octx.fillRect(0, 0, out.width, out.height);

    // Before
    const left = document.createElement('canvas');
    left.width = cw;
    left.height = ch;
    this.drawBasePhoto(left.getContext('2d'), cw, ch, state.baseImage, state.analysis, state.photo);
    octx.drawImage(left, 0, 0);

    // After
    const right = document.createElement('canvas');
    right.width = cw;
    right.height = ch;
    this.drawSingleStyledScene(right.getContext('2d'), cw, ch, state, state.hairImages.get(state.selectedStyleId), null, null, true);
    octx.drawImage(right, cw + 24, 0);

    drawTag(octx, 28, 28, 'BEFORE', 1.35);
    drawTag(octx, cw + 52, 28, 'AFTER', 1.35);

    const style = HAIRSTYLE_CATALOG.find((s) => s.id === state.selectedStyleId);
    octx.fillStyle = '#1b1815';
    octx.font = '600 36px Georgia, serif';
    octx.fillText(`Dressing Sense  ·  ${style?.nameEn || ''}`, 36, ch + 68);

    return out.toDataURL('image/png');
  }

  exportBarberCard(state, briefText) {
    const out = document.createElement('canvas');
    out.width = 1080;
    out.height = 1350;
    const octx = out.getContext('2d');
    octx.fillStyle = '#f7f4ef';
    octx.fillRect(0, 0, out.width, out.height);

    // Header
    octx.fillStyle = '#1b1815';
    octx.fillRect(0, 0, out.width, 130);
    octx.fillStyle = '#f6efe4';
    octx.font = '600 44px Georgia, serif';
    octx.fillText('Dressing Sense · Stylist Brief', 48, 82);

    // Styled photo preview
    const preview = document.createElement('canvas');
    preview.width = 660;
    preview.height = 880;
    this.drawSingleStyledScene(preview.getContext('2d'), 660, 880, state, state.hairImages.get(state.selectedStyleId), null, null, true);
    octx.drawImage(preview, 210, 165);

    // Spec card box
    octx.fillStyle = '#ffffff';
    octx.fillRect(48, 1080, 984, 224);
    octx.strokeStyle = '#dfd6c8';
    octx.lineWidth = 2;
    octx.strokeRect(48, 1080, 984, 224);

    const style = HAIRSTYLE_CATALOG.find((s) => s.id === state.selectedStyleId);
    const shapeInfo = FACE_SHAPES[state.analysis?.shape || 'oval'];
    octx.fillStyle = '#a67642';
    octx.font = '700 22px system-ui, sans-serif';
    octx.fillText(`${shapeInfo.en.toUpperCase()}  ·  ${(style?.nameEn || '').toUpperCase()}`, 80, 1130);

    octx.fillStyle = '#1b1815';
    octx.font = '500 23px system-ui, sans-serif';
    wrapCanvasText(octx, briefText, 80, 1175, 920, 32);

    return out.toDataURL('image/png');
  }
}

function drawTag(ctx, x, y, text, scale = 1) {
  ctx.save();
  ctx.font = `700 ${Math.round(18 * scale)}px system-ui, sans-serif`;
  const padX = 12 * scale;
  const tw = ctx.measureText(text).width;
  ctx.fillStyle = 'rgba(27, 24, 21, 0.78)';
  ctx.beginPath();
  ctx.roundRect(x, y, tw + padX * 2, 32 * scale, 999);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.fillText(text, x + padX, y + 22 * scale);
  ctx.restore();
}

function wrapCanvasText(ctx, text, x, y, maxW, lineH) {
  const words = (text || '').split(/\s+/);
  let line = '';
  let cy = y;
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, x, cy);
      line = w;
      cy += lineH;
      if (cy > y + lineH * 3) break;
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, x, cy);
}
