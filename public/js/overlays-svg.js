/**
 * Procedural Offline Vector Grooming Layers:
 * Crisp gradient Beards/Mustaches, Eyewear/Sunglasses, and Hair Accessories
 * drawn directly on the canvas aligned to offline CV face anchors.
 */

export function drawBeardLayer(ctx, cw, ch, analysis, beardId, opts = {}) {
  if (!beardId || beardId === 'none' || !analysis) return;
  const cx = analysis.hairlineX * cw;
  const faceW = analysis.faceWidth * cw;
  const mouthY = (analysis.mouthLineY ?? (analysis.hairlineY + analysis.faceHeight * 0.70)) * ch;
  const chinY = (analysis.chinY ?? (analysis.hairlineY + analysis.faceHeight * 0.96)) * ch;
  const scale = (opts.scale ?? 100) / 100;
  const offY = (opts.offsetY ?? 0) * (ch / 1152);
  const alpha = (opts.opacity ?? 78) / 100;
  const color = opts.color || '#211c18';

  const w = faceW * 0.94 * scale;
  const h = Math.max(24, (chinY - mouthY) * 1.48 * scale);
  const yawRad = ((opts.yaw ?? analysis.yaw ?? 0) * Math.PI) / 180;
  const rollRad = ((analysis.roll ?? 0) * Math.PI) / 180;

  ctx.save();
  ctx.translate(cx, mouthY + offY);
  ctx.rotate(rollRad);
  ctx.transform(Math.max(0.78, Math.cos(yawRad * 0.85)), Math.sin(yawRad) * -0.04, 0, 1, 0, 0);
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;

  const isStubble = beardId === 'short-stubble' || beardId === 'heavy-stubble';
  if (isStubble) {
    ctx.globalAlpha = alpha * (beardId === 'short-stubble' ? 0.34 : 0.56);
    ctx.filter = `blur(${Math.max(1.5, w * 0.012)}px)`;
    drawFullBeardPath(ctx, w, h, 0.92);
    ctx.fill('evenodd');
    ctx.filter = 'none';
    ctx.save();
    drawFullBeardPath(ctx, w, h, 0.92);
    ctx.clip('evenodd');
    drawStubbleTexture(ctx, w, h, color, beardId === 'short-stubble' ? 280 : 520, alpha * 0.45);
    ctx.restore();
  } else if (beardId === 'boxed-beard' || beardId === 'corporate-trim') {
    const k = beardId === 'boxed-beard' ? 1.0 : 0.88;
    const bh = h * (beardId === 'boxed-beard' ? 1.04 : 0.86);
    const grad = ctx.createLinearGradient(0, -h * 0.16, 0, bh * 0.92);
    grad.addColorStop(0, hexAlpha(color, 0.58));
    grad.addColorStop(0.32, hexAlpha(color, 0.88));
    grad.addColorStop(1, hexAlpha(color, 0.84));
    ctx.fillStyle = grad;
    ctx.filter = `blur(${Math.max(1.2, w * 0.008)}px)`;
    drawFullBeardPath(ctx, w * k, bh, k);
    ctx.fill('evenodd');
    ctx.filter = 'none';
    ctx.save();
    drawFullBeardPath(ctx, w * k, bh, k);
    ctx.clip('evenodd');
    drawStubbleTexture(ctx, w * k, bh, color, 480, alpha * 0.34);
    ctx.restore();
  } else if (beardId === 'goatee') {
    ctx.filter = `blur(${Math.max(0.7, w * 0.004)}px)`;
    ctx.beginPath();
    ctx.moveTo(-w * 0.24, -h * 0.18);
    ctx.quadraticCurveTo(0, -h * 0.30, w * 0.24, -h * 0.18);
    ctx.quadraticCurveTo(w * 0.20, h * 0.76, 0, h * 0.86);
    ctx.quadraticCurveTo(-w * 0.20, h * 0.76, -w * 0.24, -h * 0.18);
    ctx.closePath();
    // Mouth cutout using evenodd
    ctx.moveTo(w * 0.17, 0);
    ctx.ellipse(0, 0, w * 0.17, h * 0.14, 0, 0, Math.PI * 2, true);
    ctx.fill('evenodd');
  } else if (beardId === 'van-dyke') {
    ctx.filter = `blur(${Math.max(0.7, w * 0.004)}px)`;
    drawMustache(ctx, w * 0.56, h * 0.24, -h * 0.15, false);
    ctx.beginPath();
    ctx.moveTo(-w * 0.14, h * 0.24);
    ctx.quadraticCurveTo(0, h * 0.16, w * 0.14, h * 0.24);
    ctx.lineTo(w * 0.11, h * 0.76);
    ctx.quadraticCurveTo(0, h * 0.90, -w * 0.11, h * 0.76);
    ctx.closePath();
    ctx.fill();
  } else if (beardId === 'clean-mustache' || beardId === 'handlebar') {
    ctx.filter = `blur(${Math.max(0.6, w * 0.004)}px)`;
    drawMustache(ctx, w * (beardId === 'handlebar' ? 0.68 : 0.54), h * 0.26, -h * 0.14, beardId === 'handlebar');
  }

  ctx.restore();
}

function drawFullBeardPath(ctx, w, h, k = 1) {
  ctx.beginPath();
  // Outer jawline contour
  ctx.moveTo(-w * 0.49, -h * 0.44);
  ctx.quadraticCurveTo(-w * 0.50, h * 0.28, -w * 0.34, h * 0.62);
  ctx.quadraticCurveTo(0, h * 0.94, w * 0.34, h * 0.62);
  ctx.quadraticCurveTo(w * 0.50, h * 0.28, w * 0.49, -h * 0.44);
  ctx.lineTo(w * 0.41, -h * 0.40);
  // Inner cheek shave line
  ctx.quadraticCurveTo(w * 0.34, h * 0.10, w * 0.19, h * 0.04);
  ctx.quadraticCurveTo(0, -h * 0.10 * k, -w * 0.19, h * 0.04);
  ctx.quadraticCurveTo(-w * 0.34, h * 0.10, -w * 0.41, -h * 0.40);
  ctx.closePath();
  // Mouth inner cutout aligned cleanly to ellipse start
  ctx.moveTo(w * 0.18, h * 0.02);
  ctx.ellipse(0, h * 0.02, w * 0.18, h * 0.16, 0, 0, Math.PI * 2, true);
}

function drawMustache(ctx, mw, mh, yOff, curled) {
  ctx.beginPath();
  ctx.moveTo(0, yOff - mh * 0.20);
  ctx.quadraticCurveTo(mw * 0.28, yOff - mh * 0.45, mw * 0.50, curled ? yOff - mh * 0.35 : yOff + mh * 0.40);
  if (curled) {
    ctx.quadraticCurveTo(mw * 0.60, yOff - mh * 0.72, mw * 0.44, yOff - mh * 0.70);
    ctx.quadraticCurveTo(mw * 0.48, yOff - mh * 0.32, mw * 0.28, yOff + mh * 0.16);
  }
  ctx.quadraticCurveTo(mw * 0.12, yOff + mh * 0.26, 0, yOff + mh * 0.06);
  ctx.quadraticCurveTo(-mw * 0.12, yOff + mh * 0.26, -mw * 0.28, yOff + mh * 0.16);
  if (curled) {
    ctx.quadraticCurveTo(-mw * 0.48, yOff - mh * 0.32, -mw * 0.44, yOff - mh * 0.70);
    ctx.quadraticCurveTo(-mw * 0.60, yOff - mh * 0.72, -mw * 0.50, yOff - mh * 0.35);
  }
  ctx.quadraticCurveTo(-mw * 0.28, yOff - mh * 0.45, 0, yOff - mh * 0.20);
  ctx.closePath();
  ctx.fill();
}

function drawStubbleTexture(ctx, w, h, color, dots, alpha) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.globalAlpha = alpha;
  let seed = 42;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  for (let i = 0; i < dots; i++) {
    const u = (rand() - 0.5) * 2;
    const v = rand();
    const x = u * w * 0.44 * (1 - v * 0.28);
    const y = -h * 0.18 + v * h * 0.94;
    if (Math.abs(x) < w * 0.17 && Math.abs(y) < h * 0.13) continue;
    ctx.fillRect(x, y, 1.5, 2.2);
  }
  ctx.restore();
}

function hexAlpha(hex, a) {
  const c = hex.replace('#', '');
  const r = parseInt(c.slice(0, 2), 16) || 32;
  const g = parseInt(c.slice(2, 4), 16) || 26;
  const b = parseInt(c.slice(4, 6), 16) || 22;
  return `rgba(${r},${g},${b},${a})`;
}

export function drawEyewearLayer(ctx, cw, ch, analysis, eyewearId, opts = {}) {
  if (!eyewearId || eyewearId === 'none' || !analysis) return;
  const cx = analysis.hairlineX * cw;
  const eyeY = (analysis.eyeLineY ?? (analysis.hairlineY + analysis.faceHeight * 0.34)) * ch;
  const faceW = analysis.faceWidth * cw;
  const scale = (opts.scale ?? 100) / 100;
  const offY = (opts.offsetY ?? 0) * (ch / 1152);
  const tilt = ((opts.tilt ?? 0) + (analysis.roll ?? 0)) * (Math.PI / 180);
  const yawRad = ((opts.yaw ?? analysis.yaw ?? 0) * Math.PI) / 180;
  const opacity = (opts.opacity ?? 96) / 100;
  const lensFill = opts.lensFill || 'rgba(210, 232, 245, 0.14)';

  const frameW = faceW * 0.92 * scale;
  const lensW = frameW * 0.40;
  const lensH = lensW * 0.66;
  const bridge = frameW * 0.12;
  const lx = -(bridge * 0.5 + lensW * 0.5);
  const rx = bridge * 0.5 + lensW * 0.5;

  ctx.save();
  ctx.translate(cx, eyeY + offY);
  ctx.rotate(tilt);
  ctx.transform(Math.max(0.78, Math.cos(yawRad * 0.85)), Math.sin(yawRad) * -0.04, 0, 1, 0, 0);
  ctx.globalAlpha = opacity;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  const frameColorMap = {
    wayfarer: '#181615',
    aviator: '#b8944f',
    'round-tortoise': '#5a361e',
    clubmaster: '#1c1816',
    'cat-eye': '#151214',
    'geometric-bronze': '#8b643b',
    'matte-square': '#2a2827',
    rimless: '#9e9c9a',
  };
  const strokeCol = frameColorMap[eyewearId] || '#1a1715';
  const strokeW = Math.max(2.5, eyewearId === 'rimless' ? frameW * 0.01 : eyewearId === 'aviator' || eyewearId === 'geometric-bronze' ? frameW * 0.016 : frameW * 0.032);

  // Subtle temples extending toward ears
  ctx.strokeStyle = strokeCol;
  ctx.lineWidth = Math.max(2, strokeW * 0.7);
  ctx.beginPath();
  ctx.moveTo(lx - lensW * 0.48, -lensH * 0.22);
  ctx.lineTo(-frameW * 0.54, -lensH * 0.28);
  ctx.moveTo(rx + lensW * 0.48, -lensH * 0.22);
  ctx.lineTo(frameW * 0.54, -lensH * 0.28);
  ctx.stroke();

  const traceLensPath = (x) => {
    ctx.beginPath();
    if (eyewearId === 'round-tortoise') {
      ctx.ellipse(x, 0, lensW * 0.46, lensW * 0.44, 0, 0, Math.PI * 2);
    } else if (eyewearId === 'aviator') {
      const s = x < 0 ? -1 : 1;
      ctx.moveTo(x - lensW * 0.48 * s, -lensH * 0.42);
      ctx.lineTo(x + lensW * 0.48 * s, -lensH * 0.42);
      ctx.quadraticCurveTo(x + lensW * 0.52 * s, lensH * 0.50, x, lensH * 0.54);
      ctx.quadraticCurveTo(x - lensW * 0.48 * s, lensH * 0.42, x - lensW * 0.48 * s, -lensH * 0.42);
      ctx.closePath();
    } else if (eyewearId === 'cat-eye') {
      const s = x < 0 ? -1 : 1;
      ctx.moveTo(x - lensW * 0.46 * s, -lensH * 0.30);
      ctx.quadraticCurveTo(x, -lensH * 0.46, x + lensW * 0.56 * s, -lensH * 0.54);
      ctx.quadraticCurveTo(x + lensW * 0.46 * s, lensH * 0.44, x, lensH * 0.46);
      ctx.quadraticCurveTo(x - lensW * 0.46 * s, lensH * 0.40, x - lensW * 0.46 * s, -lensH * 0.30);
      ctx.closePath();
    } else if (eyewearId === 'geometric-bronze') {
      const hw = lensW * 0.47;
      const hh = lensH * 0.45;
      ctx.moveTo(x - hw * 0.58, -hh);
      ctx.lineTo(x + hw * 0.58, -hh);
      ctx.lineTo(x + hw, -hh * 0.12);
      ctx.lineTo(x + hw * 0.65, hh);
      ctx.lineTo(x - hw * 0.65, hh);
      ctx.lineTo(x - hw, -hh * 0.12);
      ctx.closePath();
    } else {
      const r = eyewearId === 'matte-square' ? 6 : 12;
      ctx.roundRect(x - lensW * 0.48, -lensH * 0.42, lensW * 0.96, lensH * 0.86, [r, r, r * 1.4, r * 1.4]);
    }
  };

  const drawLens = (x) => {
    // 1. Fill lens tint
    traceLensPath(x);
    ctx.fillStyle = lensFill;
    ctx.fill();

    // 2. Specular reflection clipped to lens shape
    ctx.save();
    traceLensPath(x);
    ctx.clip();
    ctx.fillStyle = 'rgba(255,255,255,0.20)';
    ctx.beginPath();
    ctx.moveTo(x - lensW * 0.28, -lensH * 0.55);
    ctx.lineTo(x - lensW * 0.06, -lensH * 0.55);
    ctx.lineTo(x - lensW * 0.36, lensH * 0.55);
    ctx.lineTo(x - lensW * 0.54, lensH * 0.55);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // 3. Re-trace lens path before stroking frame (fixes diagonal parallelogram bug!)
    traceLensPath(x);
    if (eyewearId === 'clubmaster') {
      ctx.strokeStyle = '#b99352';
      ctx.lineWidth = Math.max(1.5, strokeW * 0.42);
      ctx.stroke();
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = strokeW * 1.35;
      ctx.beginPath();
      ctx.moveTo(x - lensW * 0.50, -lensH * 0.38);
      ctx.quadraticCurveTo(x, -lensH * 0.48, x + lensW * 0.50, -lensH * 0.38);
      ctx.stroke();
    } else {
      ctx.strokeStyle = strokeCol;
      ctx.lineWidth = strokeW;
      ctx.stroke();
    }
  };

  drawLens(lx);
  drawLens(rx);

  // Nose bridge
  ctx.strokeStyle = eyewearId === 'clubmaster' ? '#b99352' : strokeCol;
  ctx.lineWidth = Math.max(2, strokeW * 0.78);
  ctx.beginPath();
  ctx.moveTo(-bridge * 0.54, -lensH * 0.14);
  ctx.quadraticCurveTo(0, -lensH * 0.30, bridge * 0.54, -lensH * 0.14);
  ctx.stroke();
  if (eyewearId === 'aviator') {
    ctx.beginPath();
    ctx.moveTo(-bridge * 0.65, -lensH * 0.42);
    ctx.lineTo(bridge * 0.65, -lensH * 0.42);
    ctx.stroke();
  }

  ctx.restore();
}

export function drawAccessoryLayer(ctx, cw, ch, analysis, accessoryId, opts = {}) {
  if (!accessoryId || accessoryId === 'none' || !analysis) return;
  const cx = analysis.hairlineX * cw;
  const topY = analysis.hairlineY * ch;
  const faceW = analysis.faceWidth * cw;
  const rollRad = ((analysis.roll ?? 0) * Math.PI) / 180;
  const yawRad = ((opts.yaw ?? analysis.yaw ?? 0) * Math.PI) / 180;

  ctx.save();
  ctx.translate(cx, topY - faceW * 0.12);
  ctx.rotate(rollRad);
  ctx.transform(Math.max(0.78, Math.cos(yawRad * 0.85)), Math.sin(yawRad) * -0.04, 0, 1, 0, 0);

  if (accessoryId === 'headband-bronze' || accessoryId === 'headband-noir') {
    ctx.strokeStyle = accessoryId === 'headband-bronze' ? '#b2824b' : '#1b1918';
    ctx.lineWidth = Math.max(8, faceW * 0.068);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, faceW * 0.44, faceW * 0.56, Math.PI * 1.15, Math.PI * 1.85);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = Math.max(2, faceW * 0.015);
    ctx.beginPath();
    ctx.arc(0, faceW * 0.44, faceW * 0.585, Math.PI * 1.24, Math.PI * 1.72);
    ctx.stroke();
  } else if (accessoryId === 'pearl-band') {
    const count = 13;
    for (let i = 0; i < count; i++) {
      const t = Math.PI * (1.16 + (i / (count - 1)) * 0.68);
      const px = Math.cos(t) * faceW * 0.56;
      const py = faceW * 0.44 + Math.sin(t) * faceW * 0.56;
      const r = Math.max(4, faceW * 0.025);
      const grad = ctx.createRadialGradient(px - r * 0.3, py - r * 0.3, r * 0.1, px, py, r);
      grad.addColorStop(0, '#ffffff');
      grad.addColorStop(0.6, '#f1eae0');
      grad.addColorStop(1, '#c8beb2');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(px, py, r, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (accessoryId === 'gold-pin') {
    ctx.fillStyle = '#d3a85c';
    ctx.shadowColor = 'rgba(0,0,0,0.25)';
    ctx.shadowBlur = 4;
    const bx = faceW * 0.34;
    const by = faceW * 0.16;
    ctx.save();
    ctx.translate(bx, by);
    ctx.rotate(0.45);
    ctx.beginPath();
    ctx.roundRect(-faceW * 0.11, -faceW * 0.014, faceW * 0.22, faceW * 0.028, 6);
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.translate(bx - faceW * 0.03, by + faceW * 0.055);
    ctx.rotate(0.32);
    ctx.beginPath();
    ctx.roundRect(-faceW * 0.10, -faceW * 0.012, faceW * 0.20, faceW * 0.024, 6);
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}
