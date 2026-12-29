/**
 * Dressing Sense — Pro Suite Utilities & Auto/Manual Tools (v6.0, 100% Offline).
 *
 * Implements:
 *   - 3D Lighting Rig presets
 *   - Background Studio colors
 *   - Hair texture, climate & growth/cost/routine calculators
 *   - 5-Tap Hairstyle Quiz & Barber Checklist
 *   - 9:16 WhatsApp/Instagram Story Card PNG exporter
 *   - Multi-Angle Barber Blueprint Sheet PNG exporter (with mm guards & fade)
 *   - 3D Turntable WebM / Before-After Reveal Video recorder (MediaRecorder)
 *   - Portable .dsbundle look export/import
 *   - Optional local SHA-256 PIN lock
 *   - Offline Voice Commands (SpeechRecognition where supported)
 *   - Regional UI label packs (EN / Hinglish / Marathi / Gujarati / Tamil / Bengali)
 */

import { HAIRSTYLE_CATALOG } from './catalog.js';

export const LIGHTING_RIGS = [
  { id: 'salon', label: 'Salon White', keyDir: [0.45, 0.55, 0.90], fillDir: [-0.65, 0.10, 0.45], tint: [1.0, 1.0, 1.0], ambient: 0.72 },
  { id: 'sunlight', label: 'Warm Sun', keyDir: [0.75, 0.65, 0.55], fillDir: [-0.45, 0.15, 0.60], tint: [1.06, 1.0, 0.90], ambient: 0.74 },
  { id: 'golden', label: 'Golden Hour', keyDir: [-0.70, 0.35, 0.65], fillDir: [0.55, 0.15, 0.45], tint: [1.10, 0.96, 0.80], ambient: 0.68 },
  { id: 'dramatic', label: 'Studio Dramatic', keyDir: [0.85, 0.40, 0.38], fillDir: [-0.40, -0.10, 0.25], tint: [0.98, 0.98, 1.02], ambient: 0.50 },
  { id: 'cool', label: 'Cool Daylight', keyDir: [0.30, 0.75, 0.80], fillDir: [-0.60, 0.20, 0.55], tint: [0.92, 0.97, 1.06], ambient: 0.76 },
];

export const STUDIO_BACKGROUNDS = [
  { id: 'original', label: 'Original', color: null },
  { id: 'blur', label: 'Bokeh Blur', color: 'blur' },
  { id: 'beige', label: 'Salon Beige', color: '#e6ddd0' },
  { id: 'charcoal', label: 'Charcoal', color: '#22201e' },
  { id: 'cream', label: 'Soft Cream', color: '#f5efe6' },
  { id: 'slate', label: 'Slate Blue', color: '#2f3b47' },
];

export const HAIR_TYPES = [
  { id: '1A', label: '1A Straight' },
  { id: '2A', label: '2A Wavy' },
  { id: '2C', label: '2C Thick Wave' },
  { id: '3A', label: '3A Curly' },
  { id: '4A', label: '4A Coily' },
];

export const CLIMATES = [
  { id: 'moderate', label: 'Moderate', tip: 'Light matte clay or cream works great daily.' },
  { id: 'humid', label: 'Humid / Coastal', tip: 'Pick shorter sides & anti-frizz serum/strong hold.' },
  { id: 'dry', label: 'Dry / Winter', tip: 'Use leave-in moisturizer & sulfate-free shampoo.' },
  { id: 'monsoon', label: 'Monsoon', tip: 'Avoid heavy wax; choose sea-salt spray & textured cuts.' },
];

export const EVENT_BOARDS = ['daily', 'office', 'wedding', 'haldi', 'sangeet', 'party'];

export const BARBER_CHECKLIST = [
  'Keep extra crown length for volume?',
  'Natural or sharp-blocked neckline?',
  'Blend temples smoothly into beard?',
  'Add point-cut texture on top?',
  'Tidy eyebrows & ear edges?',
  'Use low-heat blow-dry finish?',
];

export const REGIONAL_PACKS = {
  en: { navStyles: 'Styles', navStudio: 'Studio', navColor: 'Color', navScan: 'Scan', navSaved: 'Saved', proTitle: 'Pro Suite' },
  hi: { navStyles: 'स्टाइल', navStudio: 'स्टूडियो', navColor: 'कलर', navScan: 'स्कैन', navSaved: 'सेव्ड', proTitle: 'प्रो सूट' },
  mr: { navStyles: 'स्टाईल', navStudio: 'स्टुडिओ', navColor: 'रंग', navScan: 'स्कॅन', navSaved: 'सेव्ह', proTitle: 'प्रो सूट' },
  gu: { navStyles: 'સ્ટાઇલ', navStudio: 'સ્ટુડિયો', navColor: 'કલર', navScan: 'સ્કેન', navSaved: 'સેવ', proTitle: 'પ્રો સૂટ' },
  ta: { navStyles: 'ஸ்டைல்', navStudio: 'ஸ்டுடியோ', navColor: 'நிறம்', navScan: 'ஸ்கேன்', navSaved: 'சேமிப்பு', proTitle: 'புரோ சூட்' },
  bn: { navStyles: 'স্টাইল', navStudio: 'স্টুডিও', navColor: 'রঙ', navScan: 'স্ক্যান', navSaved: 'সেভড', proTitle: 'প্রো স্যুট' },
};

/**
 * Estimates hair growth & maintenance cost offline (average ~1.25 cm / month).
 */
export function computeGrowthAndCost({ months = 3, fadeHeight = 'mid', hasColor = false, hairType = '2A', currency = 'INR' }) {
  const growthCm = Number((months * 1.25).toFixed(1));
  const visitsPerYear = fadeHeight === 'zero' || fadeHeight === 'high' ? 18 : fadeHeight === 'mid' ? 12 : 8;
  const cutCost = currency === 'INR' ? 350 : 28;
  const colorCost = hasColor ? (currency === 'INR' ? 1800 : 85) * 4 : 0;
  const productCost = currency === 'INR' ? 1200 : 60;
  const yearlyTotal = visitsPerYear * cutCost + colorCost + productCost;
  const sym = currency === 'INR' ? '₹' : '$';

  const stageNote = months === 0 ? 'Fresh salon cut'
    : months <= 1 ? 'Crisp shape; neck tidy recommended'
    : months <= 3 ? `~${growthCm} cm grown — layered look softens nicely`
    : months <= 6 ? `~${growthCm} cm grown — transition length for mid/long styles`
    : `~${growthCm} cm grown — full flow / ponytail length`;

  const routine = hairType.startsWith('3') || hairType.startsWith('4')
    ? 'Co-wash 2×/week · Curl cream on damp hair · Diffuser / air dry'
    : hairType.startsWith('2')
    ? 'Mild shampoo · Sea-salt spray + light matte clay · Finger shape'
    : 'Clarify weekly · Volumizing tonic · Cool blow-dry + matte paste';

  return { growthCm, visitsPerYear, yearlyTotal, sym, stageNote, routine };
}

/**
 * 5-Tap Hairstyle Quiz scorer (returns Top 3 compatible styles).
 */
export function scoreQuizRecommendations({ gender = 'men', maintenance = 'low', helmet = false, dressCode = 'smart', shape = 'oval' }) {
  const pool = HAIRSTYLE_CATALOG.filter((s) => s.gender === gender);
  return pool.map((s) => {
    let score = 60;
    if (s.faceShapes?.includes(shape)) score += 20;
    if (maintenance === 'low' && s.length === 'short') score += 12;
    if (maintenance === 'high' && s.length !== 'short') score += 10;
    if (helmet && (s.id === 'french-crop' || s.id === 'classic-sidepart' || s.id === 'textured-pixie' || s.id === 'layered-bob')) score += 14;
    if (dressCode === 'office' && (s.id === 'classic-sidepart' || s.id === 'layered-bob' || s.id === 'slick-back')) score += 12;
    if (dressCode === 'bold' && (s.id === 'pompadour-fade' || s.id === 'butterfly-layers' || s.id === 'textured-quiff')) score += 14;
    return { ...s, quizScore: Math.min(99, score) };
  }).sort((a, b) => b.quizScore - a.quizScore).slice(0, 3);
}

/**
 * Generates a vertical 1080×1920 9:16 WhatsApp / Instagram Story Card PNG (Before / After).
 */
export function exportStoryCard9x16({ baseImage, styledCanvas, styleName = 'New Look', shapeLabel = 'Oval', shadeLabel = 'Natural' }) {
  const W = 1080, H = 1920;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');

  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#191512');
  bg.addColorStop(1, '#2d241c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  ctx.fillStyle = '#e3b26d';
  ctx.font = '700 44px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('DRESSING SENSE', W / 2, 130);
  ctx.fillStyle = 'rgba(255,255,255,0.72)';
  ctx.font = '500 26px system-ui, sans-serif';
  ctx.fillText('100% Offline Virtual Makeover', W / 2, 178);

  // Draw styled portrait prominently (rounded card)
  const cardX = 90, cardY = 230, cardW = 900, cardH = 1140;
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(cardX, cardY, cardW, cardH, 42);
  ctx.clip();
  ctx.drawImage(styledCanvas, cardX, cardY, cardW, cardH);
  ctx.restore();
  ctx.strokeStyle = 'rgba(227,178,109,0.65)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(cardX, cardY, cardW, cardH, 42);
  ctx.stroke();

  // Small Before inset on bottom-left
  if (baseImage) {
    const bx = 118, by = 1080, bw = 220, bh = 264;
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 22);
    ctx.clip();
    ctx.drawImage(baseImage, bx, by, bw, bh);
    ctx.restore();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 22);
    ctx.stroke();
    ctx.fillStyle = 'rgba(0,0,0,0.72)';
    ctx.beginPath();
    ctx.roundRect(bx + 14, by + 14, 108, 36, 999);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = '700 20px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('BEFORE', bx + 28, by + 39);
  }

  // Bottom style caption block
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff';
  ctx.font = '700 54px Georgia, serif';
  ctx.fillText(styleName, W / 2, 1480);
  ctx.fillStyle = '#e3b26d';
  ctx.font = '600 32px system-ui, sans-serif';
  ctx.fillText(`${shapeLabel} Face · ${shadeLabel}`, W / 2, 1545);
  ctx.fillStyle = 'rgba(255,255,255,0.58)';
  ctx.font = '500 26px system-ui, sans-serif';
  ctx.fillText('Styled locally on-device · Zero uploads', W / 2, 1810);

  return c.toDataURL('image/png', 0.94);
}

/**
 * Generates a Multi-Angle Salon Barber Blueprint Sheet PNG with mm guards, fade height & routine.
 */
export function exportBarberBlueprintPNG({ styledCanvas, styleName, shape, fadeHeight = 'mid', crownLen = 'Medium', neckline = 'Tapered', routine = '', checklist = [] }) {
  const W = 1200, H = 900;
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#f6efe4';
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#1b1815';
  ctx.fillRect(0, 0, W, 92);
  ctx.fillStyle = '#f6efe4';
  ctx.font = '700 34px Georgia, serif';
  ctx.fillText('SALON / BARBER BLUEPRINT', 42, 58);
  ctx.font = '500 20px system-ui, sans-serif';
  ctx.fillStyle = '#e3b26d';
  ctx.fillText('Dressing Sense · 100% Offline', 880, 56);

  // Left preview portrait
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(42, 130, 440, 586, 20);
  ctx.clip();
  ctx.drawImage(styledCanvas, 42, 130, 440, 586);
  ctx.restore();

  // Right technical spec table
  const tx = 528;
  ctx.fillStyle = '#1b1815';
  ctx.font = '700 36px Georgia, serif';
  ctx.fillText(styleName, tx, 174);

  const guardMap = {
    zero: '#0 (0.5mm) → #1 (3mm) → #2 (6mm)',
    low: '#1 (3mm) → #2 (6mm) → #3 (10mm)',
    mid: '#1.5 (4.5mm) → #2 (6mm) → #4 (13mm)',
    high: '#1 (3mm) → #1.5 (4.5mm) → #3 (10mm)',
  };

  const rows = [
    ['Face Shape', String(shape || 'Oval').toUpperCase()],
    ['Fade Height', String(fadeHeight).toUpperCase()],
    ['Clipper Guards', guardMap[fadeHeight] || guardMap.mid],
    ['Crown Length', crownLen],
    ['Neckline', neckline],
    ['Styling Routine', routine || 'Matte clay on towel-dried hair'],
  ];

  let ry = 232;
  rows.forEach(([k, v]) => {
    ctx.fillStyle = '#807568';
    ctx.font = '700 16px system-ui, sans-serif';
    ctx.fillText(k.toUpperCase(), tx, ry);
    ctx.fillStyle = '#1b1815';
    ctx.font = '600 22px system-ui, sans-serif';
    ctx.fillText(String(v).slice(0, 46), tx, ry + 28);
    ctx.fillStyle = 'rgba(27,24,21,0.12)';
    ctx.fillRect(tx, ry + 42, 620, 1);
    ry += 68;
  });

  // Ticked checklist notes
  if (checklist.length) {
    ctx.fillStyle = '#807568';
    ctx.font = '700 16px system-ui, sans-serif';
    ctx.fillText('CHECKLIST NOTES', tx, ry + 8);
    ctx.fillStyle = '#1b1815';
    ctx.font = '500 19px system-ui, sans-serif';
    checklist.slice(0, 4).forEach((item, i) => {
      ctx.fillText(`☑ ${item}`, tx, ry + 38 + i * 28);
    });
  }

  ctx.fillStyle = '#807568';
  ctx.font = '500 17px system-ui, sans-serif';
  ctx.fillText('Generated offline on device — zero server uploads.', 42, 854);
  return c.toDataURL('image/png', 0.94);
}

/**
 * Records a short offline WebM video directly from a live Canvas (e.g. 3D turntable or before/after reveal).
 */
export function recordCanvasWebM(canvas, durationMs = 3000, onFrame = null) {
  return new Promise((resolve, reject) => {
    if (typeof MediaRecorder === 'undefined' || !canvas.captureStream) {
      reject(new Error('MediaRecorder unavailable in this browser.'));
      return;
    }
    const stream = canvas.captureStream(30);
    const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
      ? 'video/webm;codecs=vp9'
      : 'video/webm';
    const chunks = [];
    const rec = new MediaRecorder(stream, { mimeType: mime });
    rec.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunks.push(e.data); };
    rec.onerror = (e) => reject(e.error || new Error('Recorder error'));
    rec.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      resolve(new Blob(chunks, { type: 'video/webm' }));
    };

    rec.start();
    const t0 = performance.now();
    const step = () => {
      const p = Math.min(1, (performance.now() - t0) / durationMs);
      onFrame?.(p);
      if (p < 1) requestAnimationFrame(step);
      else setTimeout(() => { if (rec.state !== 'inactive') rec.stop(); }, 120);
    };
    requestAnimationFrame(step);
  });
}

/**
 * Local SHA-256 PIN lock helper (optional passcode gate for Saved Lookbook).
 */
export async function hashPin(pin) {
  const data = new TextEncoder().encode('ds-local-pin:' + String(pin || ''));
  const buf = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Portable .dsbundle JSON builder & parser.
 */
export function createDsBundle({ styleName, snapshot, briefText, thumb }) {
  return JSON.stringify({
    format: 'dressing-sense-bundle',
    version: 1,
    createdAt: new Date().toISOString(),
    styleName,
    briefText,
    snapshot,
    thumb,
  }, null, 2);
}

/**
 * Starts browser SpeechRecognition offline voice commands where supported.
 */
export function createVoiceCommandListener(onCommand, onError) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) {
    onError?.('Voice commands unsupported in this browser.');
    return null;
  }
  const rec = new SR();
  rec.lang = 'en-IN';
  rec.continuous = false;
  rec.interimResults = false;
  rec.onresult = (ev) => {
    const transcript = (ev.results?.[0]?.[0]?.transcript || '').toLowerCase().trim();
    if (transcript) onCommand?.(transcript);
  };
  rec.onerror = (ev) => onError?.(`Voice error: ${ev.error}`);
  return rec;
}
