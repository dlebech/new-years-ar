# AGENTS.md

Concise technical guide for AI coding agents working in this repository.

## Core Invariant
- **100% Silent**: Never add `AudioContext`, `<audio>`, or sound effects. The entire purpose of this app is dog-friendly silent New Year's Eve AR.

## Stack & Commands
- **Stack**: Vanilla ES Modules + Vite (`vite`), Three.js (`three`), MediaPipe Tasks Vision (`@mediapipe/tasks-vision`).
- **Dev server**: `npm run dev` (runs `prepare-wasm` then Vite on `0.0.0.0:8443`, using `certs/cert.pem` + `certs/key.pem` if present).
- **Production build**: `npm run build` (copies `vision_wasm_*` from `node_modules/@mediapipe/tasks-vision/wasm/` into `public/wasm/`, then runs `vite build` → `dist/`).
- **Deploy**: Netlify auto-deploys `main` using `netlify.toml`.
- **Git note**: This repo uses SHA-256 git object format to match `git@github.com:dlebech/new-years-ar.git`. Never commit `certs/`, `public/wasm/`, `dist/`, or `.env*`.

## Architecture
- `index.html` & `src/style.css`: Fullscreen mobile-first HUD (`100dvh`, safe-area insets, landscape right-side camera rail under `@media (orientation: landscape) and (max-height: 560px)`). Debug pill and virtual surface grid are hidden behind `#btn-debug` (`🐞`).
- `src/main.js`: App lifecycle, Three.js scene (`setAnimationLoop` for WebXR compatibility), camera setup (`960x540@30fps`, `preserveDrawingBuffer: false`, DPR capped at `1.5`), Demo Room fallback, and tap routing.
- `src/ar/tracker.js`: MediaPipe `FaceLandmarker` (humans, 3D head pose + left/right eye positions) and `ObjectDetector` (dogs, whole-body boxes with nearest-neighbor ID tracking). Inference is **staggered and time-throttled** (~18 Hz faces, ~5 Hz dogs, never on the same frame) to keep mobile WebGL at 60fps.
- `src/ar/hats.js`: Procedural Three.js PBR 2027 hats (`party-cone`, `top-hat`, `crown-2027`, `none`) with a depth-only invisible head occluder sphere (`colorWrite: false, depthWrite: true, renderOrder: -1`) and contact shadow ring.
- `src/ar/fireworks.js`: Pre-allocated 2,400-particle `ShaderMaterial` fireworks engine (5 burst styles, dynamic `PointLight` illumination, directional rockets, twin eye-laser launches, fuse sparks, and party popper bursts).
- `src/ar/popper.js`: Placeable 3D 2027 table party poppers (fixed physical 3D scale `0.24`) with burning coiled fuse animation, anticipation wobble, flying cap, and silent confetti eruption.
- `src/ar/surface.js`: Camera-Overlay mode 3DoF gyroscope camera rotation (`DeviceOrientationEvent`) + virtual floor/wall raycast heuristics.
- `src/ar/webxr.js`: Real WebXR `immersive-ar` + `hit-test` + `dom-overlay` mode for Android Chrome (ARCore 6DoF surface discovery). Automatically hidden on unsupported browsers (iOS Safari).
- `src/utils/photo.js`: Composites live `<video>` (matching `object-fit: cover` + mirror) or Demo Room canvas with the WebGL canvas via synchronous render-before-readback, then shares via Web Share API or downloads PNG.
- `public/models/`: Local MediaPipe models (`face_landmarker.task`, `efficientdet_lite0.tflite`) committed for fast, CORS-free loading.
