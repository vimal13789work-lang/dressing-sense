# Dressing Sense — 100% Offline Mobile-First Hair & Grooming Studio

**Dressing Sense** is a privacy-first, **100% offline** mobile-first virtual hairstyle, beard, eyewear, color, and face-analysis studio built with zero third-party APIs, zero external CDNs, and zero server uploads.

> **Strict Offline Guarantee:** Every HTTP `POST` upload is rejected with `405`, and a strict Content-Security-Policy (`default-src 'self'; connect-src 'self'; img-src 'self' data: blob:`) prevents your photos or video scans from ever leaving your device.

## Highlights (v3.1 — Calm 5-Angle Voice Capture + WebGL 3D Engine)

### 1. Mobile-First Native UX (Designed for 95% Mobile Use)
- Sticky edge-to-edge **3:4 portrait stage** with safe-area insets (`viewport-fit=cover`, `100dvh`)
- **Horizontal swipeable quick hairstyle carousel** directly beneath your face
- Fixed **5-tab thumb-zone bottom navigation bar** (`Styles`, `Studio`, `Color`, `Scan`, `Saved`)
- Multi-touch gestures: **1-finger drag**, **2-finger pinch-to-zoom & twist-to-rotate**, **double-tap reset**, **press-and-hold original peek**, and haptic feedback
- Responsive desktop upgrade (`>= 1024px`) with sticky side-by-side studio layout
- **Installable Offline-First PWA** (`manifest.json` + `sw.js` v8)
- **Light & Dark studio themes**, **Normal & Compact gallery density**, **Focus mode**, **Command Palette (`Ctrl+K`)**, **14 Keyboard Shortcuts (`?`)**, and full **EN / हिंग्लिश** bilingual UI

### 2. Built-in 100% Offline Computer Vision & Parametric WebGL 3D Engine
- **`offline-cv.js`** (Pure-JS pixel engine — no MediaPipe CDN needed):
  - Inclusive YCbCr + RGB skin-tone segmentation & contour profiling
  - Face shape classifier (`Oval`, `Round`, `Square`, `Heart`, `Diamond`, `Oblong`)
  - **Golden Ratio (1.618)** score, **Facial Symmetry %**, **Facial Thirds** breakdown, **Length/Width** & **Jaw Balance**
  - **Skin Undertone** (`Warm`/`Cool`/`Neutral`), **Skin Depth**, & **Natural Hair Color** hex sampling
  - **Photo Quality Audit** (Lighting, Contrast, Framing, Sharpness Laplacian)
- **`face3d-engine.js`** (Parametric 3D Face Property & Morph Engine):
  - Combines face shape, length/width ratio, jaw ratio, forehead ratio, thirds bias, and undertone from 1 photo, **multiple photos (2–15)**, or a **blur-filtered video scan** into a unified 3D morph vector (`rx`, `ry`, `rz`, `jawTaper`, `jawSquareness`, `cheekProminence`, `noseRelief`, `chinRelief`)
  - Generates a unique Face-Structure Fingerprint ID (e.g. `DS-OVA-138-80-84`) and undertone-matched studio fill light tint
- **`head3d.js`** (Native **WebGL 1.0** Closed 360° Head + Z-Buffered Curved 3D Hair Shell — zero Three.js/CDNs):
  - Smooth `48×64` closed anatomical head mesh with sculpted rounded jaw/chin, subtle ears, 3-point GLSL studio lighting, and true Z-buffering (plus automatic Canvas2D fallback)
  - Real photo perimeter color sampling (`sampleFaceEdgeColors`), wide blurred skin/hair spill blending, smooth elliptical feathering, under-chin AO shadow, and procedural rear-hair streaks
  - **Strict 2-Stage 3D Workflow**:
    - **Stage 1 (`Bare 3D Head`)**: Inspect the sculpted 360° bare head first with `Show Atlas`, `Wireframe`, `Auto Spin`, and live `Face UV Size` / `UV Shift Y` calibration sliders
    - **Stage 2 (`Apply Hair on 3D →`)**: Locks a `36×48` Z-buffered curved 3D hair shell aligned mathematically from `overlay-meta.json` onto the forehead hairline
- **Calm 5-Angle Guided Capture Studio + Offline Voice Coach (`v3.1`)**:
  - **5 Separate Short Clips (`3s` or `4s` each — Default Easy Mode)**: Record or upload `Front`, `Left`, `Right`, `Up`, and `Down` independently at your own pace with thumbnail checkmarks, retake support, and Laplacian sharpness filtering keeping the best 3 frames per angle
  - **100% Offline Voice Coach (`window.speechSynthesis`)**: Hindi (`hi-IN`) & English (`en-IN`) spoken prompts with `Voice ON/OFF` toggle, big directional arrow banner (`● / ← / → / ↑ / ↓`), upfront plan summary, and calm `3-2-1` prep countdown
  - **Auto Video Mode**: Equal calm steps — **`10s Calm (2s/angle)`** and **`15s Slow (3s/angle)`** with live 5-step roadmap chips & per-step hold timer
  - **Gallery Mode**: Full video upload (blur-filtered 24 → sharpest 14 frames) or `2–15` multi-photo upload
  - Multi-frame consensus face profile (`aggregateScanProfiles`) with median `faceWidth` smoothing, Auto-Turntable playback & angle frame scrubber

### 3. Multi-Factor Style Recommendation Engine (`recommendation-engine.js`)
- Weighted scoring across **Face Shape (45%)**, **Height/Width Proportion (25%)**, **Forehead/Fringe Balance (15%)**, and **Jaw Softening (15%)**
- Visual **Style Compatibility Chart** right inside the `Scan` tab
- Auto-recommended **hair shades** paired to detected skin undertone
- **Styles to Approach Carefully** guidance & **Barber / Stylist Brief** (Copy, Save Card PNG, Print Sheet)

### 4. Catalog, Layers, Color Lab & Photo Studio
- **11 Photorealistic Hairstyles** (6 Men + 5 Women) with search, multi-filters (Gender, Length, Occasion, Saved), sorting, trending badges, salon time tags, **Recently Tried**, **Favorites**, **Surprise Me**, and **8 Complete Look Presets**
- **Freehand Hairline Eraser & Restore Brush** (adjustable size, softness, clear mask)
- **8 Procedural Beard & Mustache Overlays** (with hair-color sync)
- **8 Eyewear / Sunglasses Frames** with **5 Lens Tints**
- **4 Hair Accessories** (Silk Band, Noir Band, Pearl Band, Gold Clips)
- **Color Lab**: 16 curated shades, custom hex picker, **Match Skin Tone**, **Match Photo Light**, **Dual-Tone Ombre / Balayage** (8 presets + custom tip color + blend height + strength), **Gloss Sheen**, **Root Shadow**, Brightness/Contrast/Saturation/Hue/Softness
- **Photo Studio**: 8 studio filters, **Portrait Bokeh (Background Blur)**, Auto Enhance, Rotate L/R, Mirror, Vignette, Warmth, Exposure

### 5. Comparison, Lookbook & Export
- **5 Comparison Modes**: Single, Horizontal Split, Vertical Split, 2-Up Side-by-Side, and **2×2 Quad** (pin Styles to Slots A–D)
- **40-Step Undo / Redo** history stack
- **Local Lookbook (`localStorage`)** with custom names, barber notes, 1–5 star rating, **JSON Backup Export/Import**, and **Clear All Data** privacy wipe
- **Export Engine**: PNG / JPEG / WebP at 1× / 2× / 3× scale, quality slider, optional watermark, **Before/After Collage PNG**, **Stylist Consultation Card PNG**, Copy to Clipboard, Web Share API, and `@media print`

## Running Locally

```bash
npm start
```

Open `http://localhost:8080` in your browser (or install to your phone home screen for offline use).

## Project Structure

```
server.js                         # Hardened static offline HTTP server (CSP + 405 on POST)
public/
  index.html                      # Mobile-first shell + strict CSP meta
  styles.css                      # Light/Dark responsive mobile-first design system
  manifest.json & sw.js           # Offline-first PWA support (v7 cache)
  js/
    app.js                        # Orchestrator, gestures, camera/scan, 2-stage 3D flow, modals
    catalog.js                    # 11 hairstyles, shades, ombre, beards, eyewear, filters, presets
    offline-cv.js                 # Built-in 100% offline pure-JS face analysis engine
    face3d-engine.js              # Parametric 3D face-property & morph vector engine
    head3d.js                     # Native WebGL 1.0 360° anatomical head & Z-buffered hair shell
    recommendation-engine.js      # Multi-factor salon scoring engine & consensus aggregator
    renderer.js                   # Canvas compositor, bokeh, brush mask, compare & exporters
    overlays-svg.js               # Vector beard, eyewear, and hair accessory renderers
    storage.js                    # localStorage persistence & 40-step undo/redo stack
    i18n.js                       # Bilingual EN / Hinglish dictionary
  assets/                         # Transparent hair overlays, gallery thumbs & sample portraits
```
