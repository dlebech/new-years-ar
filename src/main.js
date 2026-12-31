import * as THREE from 'three';
import { HatManager } from './ar/hats.js';
import { SilentFireworksEngine } from './ar/fireworks.js';
import { ARSurfaceManager } from './ar/surface.js';
import { ARHeadTracker, screenNormToWorldAtDepth } from './ar/tracker.js';
import { PartyPopperManager } from './ar/popper.js';
import { WebXRARController } from './ar/webxr.js';
import { captureARPhoto } from './utils/photo.js';

// DOM Elements
const video = document.getElementById('camera-video');
const demoCanvas = document.getElementById('demo-backdrop');
const arCanvas = document.getElementById('ar-canvas');
const shutterFlash = document.getElementById('shutter-flash');

const startOverlay = document.getElementById('start-overlay');
const btnStartAR = document.getElementById('btn-start-ar');
const btnStartDemo = document.getElementById('btn-start-demo');
const startError = document.getElementById('start-error');

const appRoot = document.getElementById('app');
const topBar = document.getElementById('top-bar');
const bottomDock = document.getElementById('bottom-dock');
const trackingPill = document.getElementById('tracking-pill');
const trackingStatusEl = document.getElementById('tracking-status');
const modeBanner = document.getElementById('mode-banner');
const modeBannerText = document.getElementById('mode-banner-text');
const btnLightPoppers = document.getElementById('btn-light-poppers');
const btnClearPins = document.getElementById('btn-clear-pins');

const btnDebug = document.getElementById('btn-debug');
const btnWebXR = document.getElementById('btn-webxr');
const btnPopperMode = document.getElementById('btn-popper-mode');
const btnSurfaceGrid = document.getElementById('btn-surface-grid');
const btnPinMode = document.getElementById('btn-pin-mode');
const btnFlipCamera = document.getElementById('btn-flip-camera');

const btnHatCycle = document.getElementById('btn-hat-cycle');
const hatIconEl = document.getElementById('hat-icon');
const hatLabelEl = document.getElementById('hat-label');
const btnAllHeads = document.getElementById('btn-all-heads');
const btnFinale = document.getElementById('btn-finale');
const btnPhoto = document.getElementById('btn-photo');
const toastEl = document.getElementById('toast');

// App State
let facingMode = 'environment'; // 'environment' (rear) or 'user' (front selfie)
let currentStream = null;
let isDemoMode = false;
let isPinMode = false;
let isPopperMode = false;
let isDebugMode = false;
let isStarted = false;
let toastTimer = null;

// Three.js Scene Setup (optimized for 60fps mobile WebGL)
const renderer = new THREE.WebGLRenderer({
  canvas: arCanvas,
  alpha: true,
  antialias: true,
  preserveDrawingBuffer: false,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.15;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.05, 50);
camera.position.set(0, 0, 0);

// Festive warm + cool lighting for metallic 3D hats
const hemiLight = new THREE.HemisphereLight(0xfff6dc, 0x2a3b7a, 1.35);
scene.add(hemiLight);

const keyLight = new THREE.DirectionalLight(0xfff2cc, 1.7);
keyLight.position.set(2, 4, 3);
scene.add(keyLight);

const rimLight = new THREE.DirectionalLight(0x74d4ff, 0.85);
rimLight.position.set(-3, 2, -2);
scene.add(rimLight);

// AR Subsystems
const hats = new HatManager(scene);
const fireworks = new SilentFireworksEngine(scene);
const surfaces = new ARSurfaceManager(scene, camera);
const tracker = new ARHeadTracker(camera);
const poppers = new PartyPopperManager(scene, camera, fireworks);

const webxr = new WebXRARController({
  renderer,
  scene,
  camera,
  onStart: () => {
    // Pause <video> because WebXR draws the native ARCore camera feed behind WebGL
    video.classList.add('hidden');
    btnFlipCamera.classList.add('hidden');
    btnPinMode.classList.add('hidden');
    btnWebXR.classList.add('active');
    btnWebXR.querySelector('.btn-label').textContent = 'Exit AR';
    showToast('Real ARCore Surface Detection ON! Move phone to scan tables & walls 🌐', 3000);
  },
  onEnd: () => {
    if (!isDemoMode) {
      video.classList.remove('hidden');
      btnFlipCamera.classList.remove('hidden');
    }
    btnPinMode.classList.remove('hidden');
    btnWebXR.classList.remove('active');
    btnWebXR.querySelector('.btn-label').textContent = 'Surface AR';
    camera.position.set(0, 0, 0);
    camera.quaternion.identity();
    showToast('Back to Face & Dog Camera Mode', 1600);
  },
  onTapSurface: (hitPose) => {
    // In real WebXR Surface AR: either place a true 6DoF world-anchored popper or shoot perpendicular fireworks!
    if (isPopperMode) {
      surfaces.spawnSurfaceRipple(hitPose.position, hitPose.surfaceType, hitPose.normal);
      poppers.placePopper(hitPose.position);
      updateModeBanner();
      showToast('Party popper anchored on surface! Tap Light All 🔥', 1800);
      return;
    }

    // If user tapped near an existing placed popper in 3D space, light its fuse!
    let closestPopper = null;
    let closestDist = 0.28;
    for (const p of poppers.poppers) {
      if (p.state !== 'idle') continue;
      const d = p.root.position.distanceTo(hitPose.position);
      if (d < closestDist) {
        closestDist = d;
        closestPopper = p;
      }
    }
    if (closestPopper) {
      poppers.lightPopper(closestPopper);
      updateModeBanner();
      showToast('Fuse lit! 🔥', 1400);
      return;
    }

    surfaces.spawnSurfaceRipple(hitPose.position, hitPose.surfaceType, hitPose.normal);
    fireworks.launchRocket(hitPose.position, {
      scale: 0.75,
      direction: hitPose.normal,
    });
  },
});

// Reveal "Surface AR" button automatically on WebXR-capable Android phones (e.g. Pixel 8 Chrome)
webxr.checkSupport().then((supported) => {
  if (supported) {
    btnWebXR.classList.remove('hidden');
  }
});

function resize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / Math.max(1, h);
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);

  if (isDemoMode) {
    demoCanvas.width = w * Math.min(window.devicePixelRatio || 1, 2);
    demoCanvas.height = h * Math.min(window.devicePixelRatio || 1, 2);
    drawDemoRoom(0);
  }
}
window.addEventListener('resize', resize);
resize();

function showToast(msg, durationMs = 2000) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastEl.classList.add('hidden');
  }, durationMs);
}

function updateModeBanner() {
  const pinCount = tracker.manualPins.length;
  const idlePoppers = poppers.poppers.filter((p) => p.state === 'idle').length;

  if (isPopperMode) {
    modeBanner.classList.remove('hidden');
    modeBannerText.textContent =
      idlePoppers > 0
        ? 'Tap table to add more, or tap a popper to light its fuse!'
        : 'Tap a table/floor to place a 2027 Party Popper';
    btnLightPoppers.classList.toggle('hidden', idlePoppers === 0);
    btnClearPins.classList.add('hidden');
    return;
  }

  if (isPinMode) {
    modeBanner.classList.remove('hidden');
    modeBannerText.textContent = 'Tap any person or dog head to pin a hat';
    btnLightPoppers.classList.add('hidden');
    btnClearPins.classList.toggle('hidden', pinCount === 0);
    return;
  }

  if (idlePoppers > 0) {
    modeBanner.classList.remove('hidden');
    modeBannerText.textContent = `${idlePoppers} party popper${idlePoppers === 1 ? '' : 's'} ready — tap to light fuse!`;
    btnLightPoppers.classList.remove('hidden');
    btnClearPins.classList.add('hidden');
    return;
  }

  if (pinCount > 0) {
    modeBanner.classList.remove('hidden');
    modeBannerText.textContent = `${pinCount} pinned head${pinCount === 1 ? '' : 's'} active`;
    btnLightPoppers.classList.add('hidden');
    btnClearPins.classList.remove('hidden');
    return;
  }

  modeBanner.classList.add('hidden');
}

function updateStatusPill() {
  const counts = tracker.getSummaryCounts();
  if (counts.total === 0) {
    trackingStatusEl.textContent = isDemoMode ? 'Demo Room' : 'Point at people, dogs, or tap';
    return;
  }
  const parts = [];
  if (counts.humans > 0) parts.push(`${counts.humans} ${counts.humans === 1 ? 'person' : 'people'}`);
  if (counts.dogs > 0) parts.push(`${counts.dogs} ${counts.dogs === 1 ? 'dog' : 'dogs'}`);
  if (counts.pins > 0) parts.push(`${counts.pins} pinned`);
  trackingStatusEl.textContent = parts.join(' · ');
}

async function startCamera(mode) {
  if (currentStream) {
    currentStream.getTracks().forEach((t) => t.stop());
    currentStream = null;
  }

  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error('Camera API unavailable. Make sure you opened the HTTPS link on your phone.');
  }

  const constraints = {
    audio: false, // Strictly no audio!
    video: {
      facingMode: { ideal: mode },
      width: { ideal: 960 },
      height: { ideal: 540 },
      frameRate: { ideal: 30, max: 30 },
    },
  };

  const stream = await navigator.mediaDevices.getUserMedia(constraints);
  currentStream = stream;
  video.srcObject = stream;
  video.classList.toggle('mirrored', mode === 'user');
  await video.play();
}

function revealARUI() {
  startOverlay.classList.add('hidden');
  topBar.classList.remove('hidden');
  bottomDock.classList.remove('hidden');
  isStarted = true;
}

// --- Demo Room Backdrop (1 Human + 2 Cute Dogs on a cozy NYE living room rug) ---
function drawDemoRoom(elapsed) {
  const ctx = demoCanvas.getContext('2d');
  const w = demoCanvas.width;
  const h = demoCanvas.height;

  // Cozy twilight living room wall
  const wallGrad = ctx.createLinearGradient(0, 0, 0, h);
  wallGrad.addColorStop(0, '#101936');
  wallGrad.addColorStop(0.58, '#1a2448');
  wallGrad.addColorStop(0.59, '#2a2230');
  wallGrad.addColorStop(1, '#1c1522');
  ctx.fillStyle = wallGrad;
  ctx.fillRect(0, 0, w, h);

  // Night window with stars
  const winW = w * 0.42;
  const winH = h * 0.28;
  const winX = w * 0.29;
  const winY = h * 0.08;
  ctx.fillStyle = '#070d20';
  ctx.fillRect(winX, winY, winW, winH);
  ctx.strokeStyle = '#39466e';
  ctx.lineWidth = Math.max(4, w * 0.008);
  ctx.strokeRect(winX, winY, winW, winH);

  // Twinkling stars outside window
  for (let i = 0; i < 18; i++) {
    const sx = winX + ((i * 73) % 97) / 100 * winW;
    const sy = winY + ((i * 41) % 89) / 100 * winH;
    const alpha = 0.4 + 0.5 * Math.sin(elapsed * 2 + i);
    ctx.fillStyle = `rgba(255, 240, 190, ${alpha})`;
    ctx.beginPath();
    ctx.arc(sx, sy, Math.max(1.5, w * 0.003), 0, Math.PI * 2);
    ctx.fill();
  }

  // Warm rug surface on the floor
  ctx.fillStyle = '#3b2c4a';
  ctx.beginPath();
  ctx.ellipse(w * 0.5, h * 0.78, w * 0.44, h * 0.14, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 212, 90, 0.35)';
  ctx.lineWidth = Math.max(2, w * 0.004);
  ctx.stroke();

  const sway = Math.sin(elapsed * 1.4) * 0.006;

  // 1. Friendly human silhouette in center-top
  const hx = w * (0.5 + sway);
  const hy = h * 0.44;
  const hr = Math.min(w, h) * 0.082;
  // Shoulders
  ctx.fillStyle = '#2c4a7c';
  ctx.beginPath();
  ctx.ellipse(hx, hy + hr * 1.85, hr * 1.45, hr * 1.15, 0, Math.PI, 0);
  ctx.fill();
  // Head
  ctx.fillStyle = '#f2c59f';
  ctx.beginPath();
  ctx.arc(hx, hy, hr, 0, Math.PI * 2);
  ctx.fill();
  // Smile & eyes
  ctx.fillStyle = '#1b1d2b';
  ctx.beginPath();
  ctx.arc(hx - hr * 0.32, hy - hr * 0.1, hr * 0.09, 0, Math.PI * 2);
  ctx.arc(hx + hr * 0.32, hy - hr * 0.1, hr * 0.09, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#6e3a2b';
  ctx.lineWidth = Math.max(2, hr * 0.07);
  ctx.beginPath();
  ctx.arc(hx, hy + hr * 0.1, hr * 0.38, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();

  // Helper to draw a cute sitting dog
  const drawDog = (cx, cy, r, furColor, earColor, phase) => {
    const bob = Math.sin(elapsed * 2.2 + phase) * r * 0.05;
    const y = cy + bob;
    // Body
    ctx.fillStyle = furColor;
    ctx.beginPath();
    ctx.ellipse(cx, y + r * 1.25, r * 0.95, r * 1.05, 0, 0, Math.PI * 2);
    ctx.fill();
    // Floppy ears
    ctx.fillStyle = earColor;
    ctx.beginPath();
    ctx.ellipse(cx - r * 0.82, y + r * 0.15, r * 0.34, r * 0.65, 0.25, 0, Math.PI * 2);
    ctx.ellipse(cx + r * 0.82, y + r * 0.15, r * 0.34, r * 0.65, -0.25, 0, Math.PI * 2);
    ctx.fill();
    // Head
    ctx.fillStyle = furColor;
    ctx.beginPath();
    ctx.arc(cx, y, r * 0.86, 0, Math.PI * 2);
    ctx.fill();
    // Snout
    ctx.fillStyle = '#fff3e2';
    ctx.beginPath();
    ctx.ellipse(cx, y + r * 0.26, r * 0.42, r * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
    // Nose & happy eyes
    ctx.fillStyle = '#1b1718';
    ctx.beginPath();
    ctx.ellipse(cx, y + r * 0.14, r * 0.15, r * 0.11, 0, 0, Math.PI * 2);
    ctx.arc(cx - r * 0.32, y - r * 0.16, r * 0.09, 0, Math.PI * 2);
    ctx.arc(cx + r * 0.32, y - r * 0.16, r * 0.09, 0, Math.PI * 2);
    ctx.fill();
  };

  const dogR = Math.min(w, h) * 0.072;
  // Dog 1 (Golden Retriever left)
  drawDog(w * (0.25 - sway * 0.7), h * 0.66, dogR, '#d99b4e', '#b37630', 0);
  // Dog 2 (Chocolate/Spotted friend right)
  drawDog(w * (0.75 + sway * 0.7), h * 0.68, dogR * 0.94, '#8c5a3c', '#5e3924', 1.8);

  // Sync synthetic tracked head targets with the illustrated human + 2 dogs!
  const humanSx = 0.5 + sway;
  const humanSy = 0.44 - (hr / h) * 0.85;
  const dog1Sx = 0.25 - sway * 0.7;
  const dog1Sy = 0.66 - (dogR / h) * 0.78;
  const dog2Sx = 0.75 + sway * 0.7;
  const dog2Sy = 0.68 - (dogR * 0.94 / h) * 0.78;

  const demoLEye = screenNormToWorldAtDepth(0.5 + sway - (hr * 0.32) / w, 0.44 - (hr * 0.1) / h, 2.4, camera);
  const demoREye = screenNormToWorldAtDepth(0.5 + sway + (hr * 0.32) / w, 0.44 - (hr * 0.1) / h, 2.4, camera);

  tracker.setDemoTargets([
    {
      id: 'demo-human-1',
      kind: 'human',
      sx: humanSx,
      sy: 0.44,
      hitRadius: 0.11,
      position: screenNormToWorldAtDepth(humanSx, humanSy, 2.5, camera),
      quaternion: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, Math.sin(elapsed * 1.4) * 0.08)),
      scale: 0.34,
      eyes: [demoLEye, demoREye],
      gazeDir: new THREE.Vector3(0, 0.16, 1).normalize(),
    },
    {
      id: 'demo-dog-1',
      kind: 'dog',
      sx: dog1Sx,
      sy: dog1Sy,
      hitRadius: 0.1,
      position: screenNormToWorldAtDepth(dog1Sx, dog1Sy, 2.5, camera),
      quaternion: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, -0.06)),
      scale: 0.28,
    },
    {
      id: 'demo-dog-2',
      kind: 'dog',
      sx: dog2Sx,
      sy: dog2Sy,
      hitRadius: 0.1,
      position: screenNormToWorldAtDepth(dog2Sx, dog2Sy, 2.5, camera),
      quaternion: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0.06)),
      scale: 0.27,
    },
  ]);
}

// --- Button Handlers ---
btnStartAR.addEventListener('click', async () => {
  startError.classList.add('hidden');
  btnStartAR.disabled = true;
  btnStartAR.textContent = 'Starting Camera...';

  try {
    await startCamera(facingMode);
    await surfaces.enableGyroscope();
    isDemoMode = false;
    video.classList.remove('hidden');
    demoCanvas.classList.add('hidden');
    revealARUI();
    tracker.init((msg) => {
      trackingStatusEl.textContent = msg;
    });
    showToast('Tap any surface or head for silent fireworks! 🎆');
  } catch (err) {
    startError.textContent =
      err?.message || 'Camera access denied. Try Demo Room or allow camera permissions.';
    startError.classList.remove('hidden');
    btnStartAR.disabled = false;
    btnStartAR.textContent = 'Start AR Camera';
  }
});

btnStartDemo.addEventListener('click', () => {
  isDemoMode = true;
  video.classList.add('hidden');
  demoCanvas.classList.remove('hidden');
  btnFlipCamera.classList.add('hidden');
  resize();
  revealARUI();
  drawDemoRoom(0);
  showToast('Demo Room active — 1 person & 2 dogs ready! 🐾🎆', 2800);
});

btnFlipCamera.addEventListener('click', async () => {
  if (isDemoMode) return;
  facingMode = facingMode === 'environment' ? 'user' : 'environment';
  try {
    await startCamera(facingMode);
    showToast(facingMode === 'user' ? 'Selfie camera 🤳' : 'Rear camera 📷', 1400);
  } catch {
    showToast('Could not switch camera');
  }
});

btnDebug.addEventListener('click', () => {
  isDebugMode = !isDebugMode;
  btnDebug.classList.toggle('active', isDebugMode);
  trackingPill.classList.toggle('hidden', !isDebugMode);
  btnSurfaceGrid.classList.toggle('hidden', !isDebugMode);
  if (!isDebugMode) {
    surfaces.setGridVisible(false);
    btnSurfaceGrid.classList.remove('active');
  }
});

btnWebXR.addEventListener('click', async () => {
  if (webxr.active) {
    await webxr.stop();
    return;
  }
  try {
    await webxr.start(appRoot);
  } catch (err) {
    console.error('WebXR start failed:', err);
    showToast('Could not start WebXR Surface AR');
  }
});

btnSurfaceGrid.addEventListener('click', () => {
  const on = surfaces.toggleGrid();
  btnSurfaceGrid.classList.toggle('active', on);
  showToast(on ? 'AR Surface Grid ON 📐' : 'AR Surface Grid OFF', 1400);
});

btnPopperMode.addEventListener('click', () => {
  isPopperMode = !isPopperMode;
  if (isPopperMode) {
    isPinMode = false;
    btnPinMode.classList.remove('active');
  }
  btnPopperMode.classList.toggle('active', isPopperMode);
  updateModeBanner();
});

btnLightPoppers.addEventListener('click', () => {
  const lit = poppers.lightAll();
  if (lit > 0) {
    showToast(`🔥 Lighting ${lit} fuse${lit === 1 ? '' : 's'}!`, 1600);
    updateModeBanner();
  }
});

btnPinMode.addEventListener('click', () => {
  isPinMode = !isPinMode;
  if (isPinMode) {
    isPopperMode = false;
    btnPopperMode.classList.remove('active');
  }
  btnPinMode.classList.toggle('active', isPinMode);
  updateModeBanner();
});

btnClearPins.addEventListener('click', () => {
  tracker.clearManualPins();
  updateModeBanner();
  showToast('Cleared pinned heads', 1400);
});

btnHatCycle.addEventListener('click', () => {
  const style = hats.cycleStyle();
  hatIconEl.textContent = style.icon;
  hatLabelEl.textContent = style.label;
  showToast(`Hat: ${style.label} ${style.icon}`, 1400);
});

btnAllHeads.addEventListener('click', () => {
  const targets = tracker.getAllTargets();
  if (targets.length === 0) {
    // Launch a celebratory triple salvo from the surface if no heads are currently in frame
    for (let i = 0; i < 3; i++) {
      const { point, surfaceType } = surfaces.screenToSurfacePoint(0.25 + i * 0.25, 0.65);
      surfaces.spawnSurfaceRipple(point, surfaceType);
      fireworks.launchRocket(point, { scale: 1.05 });
    }
    showToast('No heads in frame — launched from surface! 🎆', 1800);
    return;
  }

  targets.forEach((t, i) => {
    window.setTimeout(() => {
      hats.triggerHeadBounce(t.id);
      fireworks.launchFromTarget(t);
    }, i * 90);
  });
});

btnFinale.addEventListener('click', () => {
  showToast('🎆 2027 Silent Grand Finale! 🐾', 2600);
  fireworks.startGrandFinale(
    () => {
      const targets = tracker.getAllTargets();
      targets.forEach((t) => hats.triggerHeadBounce(t.id));
      return targets;
    },
    (nx, ny) => {
      const { point, surfaceType } = surfaces.screenToSurfacePoint(nx, ny);
      surfaces.spawnSurfaceRipple(point, surfaceType);
      return point;
    }
  );
});

btnPhoto.addEventListener('click', async () => {
  shutterFlash.classList.add('flash');
  window.setTimeout(() => shutterFlash.classList.remove('flash'), 70);

  try {
    const res = await captureARPhoto({
      video,
      demoCanvas,
      isDemoMode,
      arCanvas,
      mirrored: facingMode === 'user',
      renderNow: () => renderer.render(scene, camera),
    });
    if (!res.cancelled) {
      showToast(res.shared ? 'Photo shared! 📸' : 'Photo saved! 📸', 2000);
    }
  } catch (err) {
    console.error('Photo capture error:', err);
    showToast('Could not save photo');
  }
});

// --- AR Tap Interaction (Tap any Head or any Surface) ---
arCanvas.addEventListener('pointerdown', (e) => {
  if (!isStarted || webxr.active) return;
  const rect = arCanvas.getBoundingClientRect();
  const sx = (e.clientX - rect.left) / rect.width;
  const sy = (e.clientY - rect.top) / rect.height;

  if (isPinMode) {
    const pin = tracker.addManualPin(sx, sy);
    fireworks.launchFromHead(pin.position, pin.scale, pin.sy);
    updateModeBanner();
    showToast('Head pinned! Tap Pin again when done 📌', 1600);
    return;
  }

  // Always check if user tapped an existing placed party popper to light its fuse!
  const tappedPopper = poppers.findTappedPopper(sx, sy);
  if (tappedPopper) {
    if (poppers.lightPopper(tappedPopper)) {
      showToast('Fuse lit! Watch it pop... 🔥', 1500);
      updateModeBanner();
    }
    return;
  }

  // In Popper Mode, tap any table/floor surface to place a new 2027 Party Popper
  if (isPopperMode) {
    const { point, normal, surfaceType } = surfaces.screenToSurfacePoint(sx, sy, { preferHorizontal: true });
    surfaces.spawnSurfaceRipple(point, surfaceType, normal);
    poppers.placePopper(point);
    updateModeBanner();
    showToast('Party popper placed! Tap it to light the fuse 🧨', 1800);
    return;
  }

  // Check if user tapped on a tracked human, dog, or pinned head
  const tappedHead = tracker.findTappedHead(sx, sy);
  if (tappedHead) {
    hats.triggerHeadBounce(tappedHead.id);
    fireworks.launchFromTarget(tappedHead);
    return;
  }

  // Otherwise launch from the tapped 3D AR surface point (upward from floors, sideways/outward from vertical walls!)
  const { point, normal, surfaceType } = surfaces.screenToSurfacePoint(sx, sy);
  surfaces.spawnSurfaceRipple(point, surfaceType, normal);
  fireworks.launchRocket(point, {
    scale: 1.0,
    direction: normal,
  });
});

// --- Main Animation Loop (WebXR-compatible via setAnimationLoop) ---
const clock = new THREE.Clock();
let statusAccum = 0;

renderer.setAnimationLoop((nowMs, xrFrame) => {
  const dt = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.elapsedTime;

  if (isStarted) {
    if (webxr.active) {
      webxr.updateFrame(xrFrame);
    } else if (isDemoMode) {
      drawDemoRoom(elapsed);
    } else {
      tracker.detect(video, window.innerWidth, window.innerHeight, facingMode === 'user', nowMs);
    }

    const targets = webxr.active ? [] : tracker.getAllTargets();
    hats.update(targets, dt, elapsed);
    surfaces.update(dt, webxr.active);
    poppers.update(dt, elapsed);
    fireworks.update(dt, elapsed);

    if (isDebugMode) {
      statusAccum += dt;
      if (statusAccum > 0.35) {
        statusAccum = 0;
        updateStatusPill();
      }
    }
  }

  renderer.render(scene, camera);
});
