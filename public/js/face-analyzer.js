// Browser-side 3D Face Landmarker (MediaPipe) with geometric face-shape analysis & reliable fallback.

let landmarkerInstance = null;
let loadAttempted = false;
let loadFailed = false;

const MEDIAPIPE_VISION_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/vision_bundle.mjs';
const MEDIAPIPE_WASM_DIR = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm';
const FACE_LANDMARKER_MODEL =
  'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

// Hand-calibrated anchors for the built-in demo studio portraits (normalized 0..1)
// Used only as instant fallback if the remote WASM model is unreachable offline.
export const DEMO_FALLBACK_PROFILES = {
  man: {
    shape: 'oval',
    ratio: 1.38,
    jawRatio: 0.80,
    foreheadRatio: 0.84,
    yaw: 0,
    pitch: 0,
    roll: 0,
    hairlineX: 0.495,
    hairlineY: 0.214,
    faceWidth: 0.340,
    faceHeight: 0.312,
    source: 'Calibrated',
    landmarks: null,
  },
  woman: {
    shape: 'oval',
    ratio: 1.32,
    jawRatio: 0.78,
    foreheadRatio: 0.82,
    yaw: 0,
    pitch: 0,
    roll: 0,
    hairlineX: 0.495,
    hairlineY: 0.320,
    faceWidth: 0.342,
    faceHeight: 0.300,
    source: 'Calibrated',
    landmarks: null,
  },
};

function dist(a, b, w, h) {
  const dx = (a.x - b.x) * w;
  const dy = (a.y - b.y) * h;
  return Math.hypot(dx, dy);
}

function classifyFaceShape(ratio, jawRatio, foreheadRatio) {
  if (ratio >= 1.52) return 'oblong';
  if (jawRatio >= 0.86 && ratio <= 1.34) return 'square';
  if (foreheadRatio >= 0.88 && jawRatio <= 0.74) return 'heart';
  if (ratio <= 1.24 && jawRatio >= 0.76) return 'round';
  if (foreheadRatio <= 0.81 && jawRatio <= 0.74) return 'diamond';
  return 'oval';
}

function extractHeadPoseFromMatrix(matrixData) {
  if (!matrixData || matrixData.length < 16) return null;
  // Column-major 4x4 rotation matrix
  const m00 = matrixData[0];
  const m10 = matrixData[1];
  const m20 = matrixData[2];
  const m21 = matrixData[6];
  const m22 = matrixData[10];

  const sy = Math.hypot(m00, m10);
  let pitch, yaw, roll;
  if (sy > 1e-5) {
    pitch = Math.atan2(m21, m22);
    yaw = Math.atan2(-m20, sy);
    roll = Math.atan2(m10, m00);
  } else {
    pitch = Math.atan2(-matrixData[9], matrixData[5]);
    yaw = Math.atan2(-m20, sy);
    roll = 0;
  }

  const rad2deg = 180 / Math.PI;
  return {
    yaw: Math.max(-45, Math.min(45, Math.round(yaw * rad2deg))),
    pitch: Math.max(-35, Math.min(35, Math.round(pitch * rad2deg))),
    roll: Math.max(-30, Math.min(30, Math.round(roll * rad2deg))),
  };
}

export async function ensureFaceLandmarker() {
  if (landmarkerInstance) return landmarkerInstance;
  if (loadFailed) return null;
  if (loadAttempted) return null;
  loadAttempted = true;

  try {
    const vision = await import(/* @vite-ignore */ MEDIAPIPE_VISION_URL);
    const filesetResolver = await vision.FilesetResolver.forVisionTasks(MEDIAPIPE_WASM_DIR);
    landmarkerInstance = await vision.FaceLandmarker.createFromOptions(filesetResolver, {
      baseOptions: {
        modelAssetPath: FACE_LANDMARKER_MODEL,
        delegate: 'CPU',
      },
      outputFaceBlendshapes: false,
      outputFacialTransformationMatrixes: true,
      runningMode: 'IMAGE',
      numFaces: 1,
    });
    return landmarkerInstance;
  } catch (err) {
    console.warn('MediaPipe Face Landmarker unavailable, using geometric fallback:', err?.message || err);
    loadFailed = true;
    return null;
  }
}

export async function analyzeFaceImage(sourceEl, demoKey = null) {
  const w = sourceEl.naturalWidth || sourceEl.videoWidth || sourceEl.width || 864;
  const h = sourceEl.naturalHeight || sourceEl.videoHeight || sourceEl.height || 1152;

  const landmarker = await ensureFaceLandmarker();
  if (landmarker) {
    try {
      const result = landmarker.detect(sourceEl);
      if (result.faceLandmarks && result.faceLandmarks.length > 0) {
        const lm = result.faceLandmarks[0];
        const foreheadTop = lm[10];
        const chinBottom = lm[152];
        const leftCheek = lm[234];
        const rightCheek = lm[454];
        const leftTemple = lm[103];
        const rightTemple = lm[332];
        const leftJaw = lm[172];
        const rightJaw = lm[397];
        const leftEyeOuter = lm[33];
        const rightEyeOuter = lm[263];
        const noseTip = lm[1];

        const faceHeight = dist(foreheadTop, chinBottom, w, h);
        const cheekWidth = dist(leftCheek, rightCheek, w, h);
        const foreheadWidth = dist(leftTemple, rightTemple, w, h);
        const jawWidth = dist(leftJaw, rightJaw, w, h);

        const ratio = Number((faceHeight / Math.max(cheekWidth, 1)).toFixed(2));
        const jawRatio = Number((jawWidth / Math.max(cheekWidth, 1)).toFixed(2));
        const foreheadRatio = Number((foreheadWidth / Math.max(cheekWidth, 1)).toFixed(2));
        const shape = classifyFaceShape(ratio, jawRatio, foreheadRatio);

        // Pose estimation from 4x4 matrix or landmark fallback
        let pose = null;
        if (result.facialTransformationMatrixes?.length) {
          pose = extractHeadPoseFromMatrix(result.facialTransformationMatrixes[0].data);
        }
        if (!pose) {
          const eyeDx = (rightEyeOuter.x - leftEyeOuter.x) * w;
          const eyeDy = (rightEyeOuter.y - leftEyeOuter.y) * h;
          const rollDeg = Math.round((Math.atan2(eyeDy, eyeDx) * 180) / Math.PI);
          const eyeMidX = (leftEyeOuter.x + rightEyeOuter.x) / 2;
          const yawEst = Math.round(((noseTip.x - eyeMidX) / Math.max(cheekWidth / w, 0.05)) * 65);
          pose = { yaw: Math.max(-40, Math.min(40, yawEst)), pitch: 0, roll: Math.max(-25, Math.min(25, rollDeg)) };
        }

        // Anchor slightly above landmark 10 (which sits at the upper forehead center)
        const hairlineX = (foreheadTop.x + (leftTemple.x + rightTemple.x) * 0.5) * 0.5;
        const hairlineY = foreheadTop.y - (faceHeight / h) * 0.06;

        return {
          shape,
          ratio,
          jawRatio,
          foreheadRatio,
          yaw: pose.yaw,
          pitch: pose.pitch,
          roll: pose.roll,
          hairlineX,
          hairlineY,
          faceWidth: cheekWidth / w,
          faceHeight: faceHeight / h,
          source: '3D Landmarks (478 pts)',
          landmarks: lm,
        };
      }
    } catch (err) {
      console.warn('Face detection frame failed, falling back:', err?.message || err);
    }
  }

  // Fallback for built-in demo portraits
  if (demoKey && DEMO_FALLBACK_PROFILES[demoKey]) {
    return { ...DEMO_FALLBACK_PROFILES[demoKey] };
  }

  // Fallback for uploaded photo when landmarks aren't available
  return {
    shape: 'oval',
    ratio: 1.36,
    jawRatio: 0.80,
    foreheadRatio: 0.83,
    yaw: 0,
    pitch: 0,
    roll: 0,
    hairlineX: 0.50,
    hairlineY: 0.25,
    faceWidth: 0.36,
    faceHeight: 0.34,
    source: 'Smart Center Fit',
    landmarks: null,
  };
}

// Selected clean key contour connections for the optional 3D Mesh visualization
export const MESH_CONTOURS = [
  [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109, 10],
  [33, 160, 158, 133, 153, 144, 33],
  [362, 385, 387, 263, 373, 380, 362],
  [70, 63, 105, 66, 107],
  [336, 296, 334, 293, 300],
  [168, 6, 197, 195, 5, 4, 1],
  [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95, 78, 61],
  [234, 123, 50, 101, 100, 47, 114, 188, 122, 168, 351, 412, 343, 277, 329, 330, 280, 352, 454],
];
