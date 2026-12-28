# Dressing Sense — Virtual Hairstyle Studio

Dressing Sense is an interactive hairstyle try-on studio that analyzes your face shape and 3D head pose directly in the browser, automatically recommends and applies the best-fitting hairstyle, and lets you switch effortlessly across curated Men's and Women's looks with real preview photos.

## Features

- **Smart Face Analysis & Auto-Recommendation**: Detects face landmarks (`Oval`, `Round`, `Square`, `Heart`, `Diamond`, `Oblong`), computes forehead-to-jaw proportions and head pose (`yaw`, `pitch`, `roll`), and automatically applies the top-matching hairstyle.
- **Three Ways to Try On**:
  - **Upload Photo**: Drag-and-drop or browse any front-facing portrait.
  - **Live Camera Photo**: Guided oval framing with countdown capture directly from your webcam or mobile camera.
  - **3D Short Video Scan**: Record a quick 4-second head-turn scan (Center → Left → Right) or upload a short `.mp4`/`.webm` video to scrub across angles with 3D-aligned hair tracking.
- **Visual Hairstyle Gallery**: Browse real studio preview photos filtered by *Best Match*, *All*, *Men*, and *Women* with live match scores.
- **Natural Fine-Tuning & Color Shades**: Drag directly on the canvas to reposition, adjust size/tilt/3D yaw/opacity/warmth, flip horizontally, and test 7 natural hair tones.
- **Before / After Comparison Slider**: Smooth split comparison slider and downloadable high-resolution PNG export.
- **Bilingual UI**: Instant English / Hinglish toggle (`EN` / `हिंग्लिश`).
- **Privacy First**: All photo analysis, camera frames, and video scans stay on your device.

## Running Locally

```bash
npm start
```

Open `http://localhost:8080` in your browser.

## Stack

- Vanilla HTML5, CSS3, ES Modules JavaScript
- HTML5 Canvas 2D compositor with offscreen shade recoloring & hairline feathering
- `@mediapipe/tasks-vision` (Face Landmarker, 478 3D landmarks) with resilient offline/fallback calibration
- Lightweight zero-dependency Node.js HTTP server (`server.js`)
