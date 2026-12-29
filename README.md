# Dressing Sense — 100% Offline Mobile-First Hair & Grooming Studio

**Dressing Sense** is a privacy-first, **100% offline** mobile-first virtual hairstyle, beard, eyewear, color, and face-analysis studio built with zero third-party APIs, zero external CDNs, and zero server uploads.

> **Strict Offline Guarantee:** Every HTTP `POST` upload is rejected with `405`, and a strict Content-Security-Policy (`default-src 'self'; connect-src 'self'; img-src 'self' data: blob:`) prevents your photos or video scans from ever leaving your device.

## Highlights (v8.0 — True 360° Photo-Copy 3D Head Bust + Full-Screen Scan Studio + Pro Suite + 105 Auto Rules)

### 1. Mobile-First Native UX (Designed for 95% Mobile Use)
- Sticky edge-to-edge **3:4 portrait stage** with safe-area insets (`viewport-fit=cover`, `100dvh`)
- **1-Tap `Auto Magic`** + **`105 Auto` Engine Panel** (`auto-studio.js`): 8 toggleable categories + 6 Occasion Modes
- **`Pro Suite` Hub (`Auto` & `Manual` Modes)** (`pro-ui.js`, `pro-features.js`, `idb-store.js`):
  - **FX Lab:** Studio Background Swapper (`Blur / Beige / Charcoal / Cream / Slate`), **Fade Height** (`Zero/Low/Mid/High`), **Crown Volume**, **Hair Length**, **Salt & Pepper Grey Blend**, **Dye Fade Week 1→8**, **Eyebrow & Lip Tint** (MP478 landmarks), **Layer Blend Mode** (`Normal / Multiply / Soft Light / Overlay`), & **Custom Hair PNG Importer**
  - **3D Tools:** Interactive **5-Preset 3D Lighting Rig**, **Wavefront `.OBJ` 3D Head Exporter**, **3s 360° Turntable WebM**, & **3s Before/After Wipe WebM**
  - **Salon Planner:** Hair Type (`1A`–`4A`) & Climate tips, **Growth Timeline (0–12 mo)** + yearly cost (₹/\$) + morning routine, **5-Tap Hairstyle Quiz**, tickable **Barber Checklist**, & **Barber Blueprint PNG**
  - **Export & Share:** **`9:16` Story Card PNG**, portable **`.dsbundle`**, **Auto-Bounce Split**, & device **Voice Commands**
  - **Multi-Profile & Privacy:** **IndexedDB** unlimited offline Lookbook, Family/Client profiles, **SHA-256 local PIN lock**, **6 regional UI packs** (`EN / हिंग्लिश / मराठी / ગુજરાતી / தமிழ் / বাংলা`), & **Large Text / High Contrast** accessibility
- **Horizontal swipeable quick hairstyle carousel** directly beneath your face
- Fixed **5-tab thumb-zone bottom navigation bar** (`Styles`, `Studio`, `Color`, `Scan`, `Saved`)
- Multi-touch gestures: **1-finger drag**, **2-finger pinch-to-zoom & twist-to-rotate**, **double-tap reset**, **press-and-hold original peek**, and haptic feedback
- Responsive desktop upgrade (`>= 1024px`) with sticky side-by-side studio layout
- **Installable Offline-First PWA** (`manifest.json` + `sw.js` v15)
- **Light & Dark studio themes**, **Normal & Compact gallery density**, **Focus mode**, **Command Palette (`Ctrl+K`)**, **14 Keyboard Shortcuts (`?`)**, and full **EN / हिंग्लिश** bilingual UI

### 2. Self-Hosted 100% Offline MediaPipe 478-Landmark & WebGL 3D Engine
- **`mediapipe-engine.js`** (100% self-hosted Apache 2.0 in `/vendor/mediapipe/` — **\$0, zero CDN, zero uploads**):
  - **`face_landmarker.task` (3.6 MB)**: **478 exact 3D facial landmarks**, **52 expression blendshapes** (auto-rejects blinking/open-mouth frames), and **exact 4×4 transformation matrix** (real metric `yaw`/`pitch`/`roll`)
  - **`hair_segmenter.tflite` (764 KB)**: local pixel-accurate old-hair segmentation mask to cleanly suppress original hair behind Stage 2 3D styles
  - Uses strict `'wasm-unsafe-eval'` CSP (no JS `eval()`) with automatic fallback to `offline-cv.js`
- **`offline-cv.js`** (Pure-JS pixel fallback & color/lighting analyzer):
  - Skin tone, undertone (`Warm`/`Cool`/`Neutral`), depth, natural hair color hex, and photo quality audit
- **`face-topology.js` & `face3d-engine.js`**:
  - Official **468-vertex / 854-triangle MediaPipe canonical face mesh** + parametric 3D skull morph vector (`DS-...` fingerprint ID)
- **`head3d.js`** (Native **WebGL 1.0** Real 468-Vertex Face + Closed 360° Skull + Dual-Layer Volumetric 3D Hair Shell):
  - Exact 1:1 `1024×1024` POT texture UV projection onto real 3D nose bridge, eyes, lips, cheeks & jawline (`MP478 3D` mode) with **closed eye/mouth caps** and **feathered `FACE_OVAL` alpha blending** melting seamlessly into the 360° skull bust
  - **Normal-weighted multi-view UV baking** blending Left/Right angled cheek/temple triangles from your 5 clips
  - **Strict 2-Stage 3D Workflow**:
    - **Stage 1 (`Bare 3D Head`)**: Inspect the bare 3D head first with `Show Atlas`, crisp green 468-vertex `Wireframe` overlay, `Auto Spin`, and live `Face UV Size` / `UV Shift Y` calibration sliders
    - **Stage 2 (`Apply Hair on 3D →`)**: Renders **dual-layer volumetric Z-buffered hair shells** (`1.048` inner density root shell + `1.082` outer strand shell) draping naturally over the tucked forehead with optional old-hair suppression
- **Calm 5-Angle Guided Capture Studio + Instant Auto-Save (`v4.1`)**:
  - **Instant `Auto-Save ON` (default!)**: Opening the scan camera automatically watches live MediaPipe `yaw`/`pitch` + open-eye blendshapes; the moment your face matches each angle (`Front → Left → Right → Up → Down`), the oval turns **emerald green**, flashes, **auto-saves the photo**, speaks the next angle, and **auto-builds your 3D Head Model at 5/5!**
  - **Live Camera `Auto-Snap ON`**: Normal selfie camera also auto-snaps straight open-eye portraits cleanly without tapping the shutter!
  - **5 Separate Short Clips (`3s` / `4s`)**, **100% Offline Voice Coach (`window.speechSynthesis` Hindi/EN)**, **`10s Calm (2s/angle)` / `15s Slow (3s/angle)` Auto Video**, and **Gallery upload** (`Upload Full Video` blur-filtered 24 → sharpest 14, or `Multi Photos 2–15`)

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
  manifest.json & sw.js           # Offline-first PWA support (v15 cache)
  vendor/mediapipe/               # Self-hosted Apache-2.0 WASM + face_landmarker.task + hair_segmenter.tflite + canonical_face_model.obj
  js/
    app.js                        # Orchestrator, gestures, camera/5-angle scan, Auto Magic, 2-stage 3D flow
    auto-studio.js                # 105 real offline automatic styling, lighting, grooming & UX rules
    cad-head-engine.js            # AutoCAD standard anatomical bust, morphing, canonical OBJ loader & XZ grid
    catalog.js                    # 11 hairstyles, shades, ombre, beards, eyewear, filters, presets
    mediapipe-engine.js           # Offline 478-landmark FaceLandmarker + 764KB Hair Segmenter
    face-topology.js              # Official 468-vertex / 854-triangle MediaPipe canonical topology
    offline-cv.js                 # Built-in pure-JS pixel fallback & color/lighting analyzer
    face3d-engine.js              # Parametric 3D skull morph vector engine
    head3d.js                     # Native WebGL 1.0 AutoCAD viewport (Ortho/22°, Photo/Clay/Wire, XYZ gizmo, dual hair shell)
    recommendation-engine.js      # Multi-factor salon scoring engine & consensus aggregator
    renderer.js                   # Canvas compositor, bokeh, brush mask, compare & exporters
    overlays-svg.js               # Vector beard, eyewear, and hair accessory renderers
    storage.js                    # localStorage persistence & 40-step undo/redo stack
    i18n.js                       # Bilingual EN / Hinglish dictionary
  assets/                         # Transparent hair overlays, gallery thumbs & sample portraits
```
