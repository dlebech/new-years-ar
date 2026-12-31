import * as THREE from 'three';
import { FaceLandmarker, FilesetResolver, ObjectDetector } from '@mediapipe/tasks-vision';

/**
 * Converts normalized video coordinates [0..1] into screen-space NDC accounting for
 * CSS `object-fit: cover` cropping and optional front-camera mirroring.
 */
export function videoNormToScreenNorm(vx, vy, videoWidth, videoHeight, viewWidth, viewHeight, mirrored) {
  const vAspect = videoWidth / Math.max(1, videoHeight);
  const sAspect = viewWidth / Math.max(1, viewHeight);

  let sx = vx;
  let sy = vy;

  if (vAspect > sAspect) {
    // Video is wider than screen: cropped horizontally
    const visibleFrac = sAspect / vAspect;
    const crop = (1 - visibleFrac) * 0.5;
    sx = (vx - crop) / visibleFrac;
  } else {
    // Video is taller than screen: cropped vertically
    const visibleFrac = vAspect / sAspect;
    const crop = (1 - visibleFrac) * 0.5;
    sy = (vy - crop) / visibleFrac;
  }

  if (mirrored) {
    sx = 1 - sx;
  }

  return { sx, sy };
}

/**
 * Projects a screen normalized point [0..1] to 3D world space at a given depth in front of the camera.
 */
export function screenNormToWorldAtDepth(sx, sy, depth, camera) {
  const ndcX = sx * 2 - 1;
  const ndcY = -(sy * 2 - 1);
  const vec = new THREE.Vector3(ndcX, ndcY, 0.5);
  vec.unproject(camera);
  const dir = vec.sub(camera.position).normalize();
  return camera.position.clone().addScaledVector(dir, depth);
}

/**
 * Multi-human (MediaPipe FaceLandmarker 3D) + Multi-dog (MediaPipe ObjectDetector)
 * + Manual Tap-to-Pin head tracker.
 */
export class ARHeadTracker {
  constructor(camera) {
    this.camera = camera;
    this.faceLandmarker = null;
    this.objectDetector = null;
    this.ready = false;
    this.loading = false;
    this.error = null;

    this.lastVideoTime = -1;
    this.lastFaceInferMs = 0;
    this.lastDogInferMs = 0;
    // Decoupled ML intervals (ms) so Three.js fireworks stay buttery 60fps on mobile
    this.faceIntervalMs = 55; // ~18 Hz (smoothly lerped at 60fps)
    this.dogIntervalMs = 190; // ~5 Hz (dogs tracked smoothly without choking GPU)

    // Cached detections
    this.humanTargets = [];
    this.dogTargets = [];
    this.manualPins = [];
    this.demoTargets = [];

    // Persistent ID assignment for dogs so hats don't swap between the two dogs
    this._dogTracks = []; // { id, sx, sy, scale, lastSeen }
    this._nextDogId = 1;
    this._nextPinId = 1;

    this._tmpMatrix = new THREE.Matrix4();
    this._tmpQuat = new THREE.Quaternion();
    this._tmpEuler = new THREE.Euler();
  }

  async init(onStatus) {
    if (this.ready || this.loading) return;
    this.loading = true;
    try {
      onStatus?.('Loading AR AI vision...');
      const vision = await FilesetResolver.forVisionTasks('/wasm');

      // Load FaceLandmarker (humans) and ObjectDetector (dogs) in parallel
      const [faceLandmarker, objectDetector] = await Promise.all([
        FaceLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: '/models/face_landmarker.task',
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          numFaces: 6,
          minFaceDetectionConfidence: 0.45,
          minFacePresenceConfidence: 0.45,
          minTrackingConfidence: 0.45,
          outputFacialTransformationMatrixes: true,
        }).catch(() =>
          // CPU fallback if WebGL delegate isn't available (e.g. older phones / headless)
          FaceLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: '/models/face_landmarker.task',
              delegate: 'CPU',
            },
            runningMode: 'VIDEO',
            numFaces: 6,
            outputFacialTransformationMatrixes: true,
          })
        ),
        ObjectDetector.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: '/models/efficientdet_lite0.tflite',
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          scoreThreshold: 0.32,
          maxResults: 6,
          categoryAllowlist: ['dog', 'cat'],
        }).catch(() =>
          ObjectDetector.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: '/models/efficientdet_lite0.tflite',
              delegate: 'CPU',
            },
            runningMode: 'VIDEO',
            scoreThreshold: 0.32,
            maxResults: 6,
            categoryAllowlist: ['dog', 'cat'],
          })
        ),
      ]);

      this.faceLandmarker = faceLandmarker;
      this.objectDetector = objectDetector;
      this.ready = true;
      onStatus?.('Tracking people & dogs');
    } catch (err) {
      console.error('Tracker init failed:', err);
      this.error = err?.message || 'Vision model load failed';
      onStatus?.('Pin mode ready (AI unavailable)');
    } finally {
      this.loading = false;
    }
  }

  addManualPin(sx, sy) {
    const depth = 2.6;
    const position = screenNormToWorldAtDepth(sx, sy, depth, this.camera);
    const id = `pin-${this._nextPinId++}`;
    const pin = {
      id,
      kind: 'pin',
      sx,
      sy,
      hitRadius: 0.085,
      position,
      quaternion: new THREE.Quaternion(),
      scale: 0.34,
    };
    this.manualPins.push(pin);
    return pin;
  }

  clearManualPins() {
    this.manualPins.length = 0;
  }

  /**
   * Sets synthetic targets for Demo Room mode (no physical camera).
   */
  setDemoTargets(targets) {
    this.demoTargets = targets;
  }

  /**
   * Runs staggered, time-throttled inference so the 60fps WebGL fireworks loop never stalls on mobile.
   */
  detect(video, viewWidth, viewHeight, mirrored, nowMs) {
    if (!this.ready || !video || video.readyState < 2 || video.videoWidth === 0) {
      return;
    }

    if (video.currentTime === this.lastVideoTime) return;

    const vw = video.videoWidth;
    const vh = video.videoHeight;

    // Stagger human face & dog detection so both never run on the same animation frame!
    const dueFace = this.faceLandmarker && nowMs - this.lastFaceInferMs >= this.faceIntervalMs;
    const dueDog = this.objectDetector && nowMs - this.lastDogInferMs >= this.dogIntervalMs;

    if (dueFace) {
      this.lastVideoTime = video.currentTime;
      this.lastFaceInferMs = nowMs;
      try {
        const res = this.faceLandmarker.detectForVideo(video, nowMs);
        this._processHumanFaces(res, vw, vh, viewWidth, viewHeight, mirrored);
      } catch {
        // Ignore transient timestamp/frame errors
      }
      return;
    }

    if (dueDog) {
      this.lastVideoTime = video.currentTime;
      this.lastDogInferMs = nowMs;
      try {
        const res = this.objectDetector.detectForVideo(video, nowMs);
        this._processDogs(res, vw, vh, viewWidth, viewHeight, mirrored, nowMs);
      } catch {
        // Ignore transient errors
      }
    }
  }

  _processHumanFaces(res, vw, vh, viewWidth, viewHeight, mirrored) {
    const nextHumans = [];
    const faces = res?.faceLandmarks || [];
    const matrices = res?.facialTransformationMatrixes || [];

    for (let i = 0; i < faces.length; i++) {
      const lm = faces[i];
      if (!lm || lm.length < 455) continue;

      // Key landmarks: 10 = top of forehead, 152 = chin, 234 = left cheek, 454 = right cheek
      const topForehead = lm[10];
      const chin = lm[152];
      const leftCheek = lm[234];
      const rightCheek = lm[454];

      const pTop = videoNormToScreenNorm(topForehead.x, topForehead.y, vw, vh, viewWidth, viewHeight, mirrored);
      const pChin = videoNormToScreenNorm(chin.x, chin.y, vw, vh, viewWidth, viewHeight, mirrored);
      const pLeft = videoNormToScreenNorm(leftCheek.x, leftCheek.y, vw, vh, viewWidth, viewHeight, mirrored);
      const pRight = videoNormToScreenNorm(rightCheek.x, rightCheek.y, vw, vh, viewWidth, viewHeight, mirrored);

      // Face screen-space dimensions
      const faceW = Math.hypot(pRight.sx - pLeft.sx, pRight.sy - pLeft.sy);
      const faceH = Math.hypot(pChin.sx - pTop.sx, pChin.sy - pTop.sy);
      if (faceW < 0.03) continue;

      // Crown position slightly above forehead landmark along face up vector
      // so the hat sits perched on the top of the head rather than over the eyebrows
      const upX = pTop.sx - pChin.sx;
      const upY = pTop.sy - pChin.sy;
      const crownSx = pTop.sx + upX * 0.14;
      const crownSy = pTop.sy + upY * 0.14;

      // Estimate 3D depth inversely proportional to apparent face width
      const depth = THREE.MathUtils.clamp(0.46 / Math.max(0.05, faceW), 1.35, 5.2);
      const position = screenNormToWorldAtDepth(crownSx, crownSy, depth, this.camera);

      // Estimate 3D head orientation from transformation matrix (or 2D roll fallback)
      const quat = new THREE.Quaternion();
      if (matrices[i]?.data) {
        this._tmpMatrix.fromArray(matrices[i].data);
        this._tmpQuat.setFromRotationMatrix(this._tmpMatrix);
        this._tmpEuler.setFromQuaternion(this._tmpQuat, 'YXZ');
        const yaw = mirrored ? -this._tmpEuler.y : this._tmpEuler.y;
        const roll = mirrored ? -this._tmpEuler.z : this._tmpEuler.z;
        const pitch = this._tmpEuler.x;
        quat.setFromEuler(new THREE.Euler(pitch * 0.75, yaw * 0.75, roll, 'YXZ'));
      } else {
        const roll = Math.atan2(pRight.sy - pLeft.sy, pRight.sx - pLeft.sx);
        quat.setFromEuler(new THREE.Euler(0, 0, -roll));
      }

      // Compute world-space width of face at this depth so the hat fits naturally
      const worldLeft = screenNormToWorldAtDepth(pLeft.sx, pLeft.sy, depth, this.camera);
      const worldRight = screenNormToWorldAtDepth(pRight.sx, pRight.sy, depth, this.camera);
      const worldFaceWidth = worldLeft.distanceTo(worldRight);
      const scale = THREE.MathUtils.clamp(worldFaceWidth * 0.66, 0.14, 0.85);

      // Compute exact 3D positions of BOTH eyes for hilarious eye-firework launches!
      const lEyeLm = { x: (lm[33].x + lm[133].x) * 0.5, y: (lm[33].y + lm[133].y) * 0.5 };
      const rEyeLm = { x: (lm[362].x + lm[263].x) * 0.5, y: (lm[362].y + lm[263].y) * 0.5 };
      const pLEye = videoNormToScreenNorm(lEyeLm.x, lEyeLm.y, vw, vh, viewWidth, viewHeight, mirrored);
      const pREye = videoNormToScreenNorm(rEyeLm.x, rEyeLm.y, vw, vh, viewWidth, viewHeight, mirrored);
      const leftEyePos = screenNormToWorldAtDepth(pLEye.sx, pLEye.sy, depth * 0.96, this.camera);
      const rightEyePos = screenNormToWorldAtDepth(pREye.sx, pREye.sy, depth * 0.96, this.camera);
      const eyeCenterSx = (pLEye.sx + pREye.sx) * 0.5;
      const eyeCenterSy = (pLEye.sy + pREye.sy) * 0.5;

      // Gaze forward direction from head pose
      const gazeDir = new THREE.Vector3(0, 0.16, 1).applyQuaternion(quat).normalize();

      nextHumans.push({
        id: `human-${i}`,
        kind: 'human',
        sx: eyeCenterSx,
        sy: eyeCenterSy,
        hitRadius: Math.max(0.085, faceH * 0.72),
        position,
        quaternion: quat,
        scale,
        eyes: [leftEyePos, rightEyePos],
        gazeDir,
      });
    }

    this.humanTargets = nextHumans;
  }

  _processDogs(res, vw, vh, viewWidth, viewHeight, mirrored, nowMs) {
    const detections = res?.detections || [];
    const seenTrackIds = new Set();

    for (const det of detections) {
      const box = det.boundingBox;
      if (!box || box.width < 18 || box.height < 18) continue;

      const leftN = box.originX / vw;
      const topN = box.originY / vh;
      const rightN = (box.originX + box.width) / vw;
      const bottomN = (box.originY + box.height) / vh;

      const pTL = videoNormToScreenNorm(leftN, topN, vw, vh, viewWidth, viewHeight, mirrored);
      const pBR = videoNormToScreenNorm(rightN, bottomN, vw, vh, viewWidth, viewHeight, mirrored);

      const minX = Math.min(pTL.sx, pBR.sx);
      const maxX = Math.max(pTL.sx, pBR.sx);
      const minY = Math.min(pTL.sy, pBR.sy);
      const maxY = Math.max(pTL.sy, pBR.sy);

      const boxW = maxX - minX;
      const boxH = maxY - minY;
      if (boxW < 0.04 || boxH < 0.04) continue;

      // Head crown anchor: top-center of dog bounding box, slightly inset from top edge
      const headSx = (minX + maxX) * 0.5;
      const headSy = minY + boxH * 0.13;

      // Nearest-neighbor match to existing dog track so two dogs keep stable hat IDs
      let matched = null;
      let bestDist = 0.22;
      for (const track of this._dogTracks) {
        if (seenTrackIds.has(track.id)) continue;
        const d = Math.hypot(track.sx - headSx, track.sy - headSy);
        if (d < bestDist) {
          bestDist = d;
          matched = track;
        }
      }

      const apparentSize = Math.min(boxW * 0.65, boxH * 0.65);

      if (matched) {
        matched.sx = THREE.MathUtils.lerp(matched.sx, headSx, 0.45);
        matched.sy = THREE.MathUtils.lerp(matched.sy, headSy, 0.45);
        matched.apparentSize = THREE.MathUtils.lerp(matched.apparentSize, apparentSize, 0.35);
        matched.boxW = boxW;
        matched.boxH = boxH;
        matched.lastSeen = nowMs;
        seenTrackIds.add(matched.id);
      } else {
        const newTrack = {
          id: `dog-${this._nextDogId++}`,
          sx: headSx,
          sy: headSy,
          apparentSize,
          boxW,
          boxH,
          lastSeen: nowMs,
        };
        this._dogTracks.push(newTrack);
        seenTrackIds.add(newTrack.id);
      }
    }

    // Prune dogs not seen for > 450ms (smooth tolerance for brief motion blur)
    this._dogTracks = this._dogTracks.filter((t) => nowMs - t.lastSeen < 450);

    this.dogTargets = this._dogTracks.map((t) => {
      const depth = THREE.MathUtils.clamp(0.55 / Math.max(0.06, t.apparentSize), 1.4, 5.5);
      const position = screenNormToWorldAtDepth(t.sx, t.sy, depth, this.camera);

      // Estimate world head width
      const pL = screenNormToWorldAtDepth(t.sx - t.apparentSize * 0.4, t.sy, depth, this.camera);
      const pR = screenNormToWorldAtDepth(t.sx + t.apparentSize * 0.4, t.sy, depth, this.camera);
      const worldHeadW = pL.distanceTo(pR);
      const scale = THREE.MathUtils.clamp(worldHeadW * 0.62, 0.16, 0.78);

      return {
        id: t.id,
        kind: 'dog',
        sx: t.sx,
        sy: t.sy,
        hitRadius: Math.max(0.09, t.apparentSize * 0.75),
        position,
        quaternion: new THREE.Quaternion(),
        scale,
      };
    });
  }

  /**
   * Returns all currently active head targets (humans + dogs + manual pins + demo targets).
   */
  getAllTargets() {
    return [...this.humanTargets, ...this.dogTargets, ...this.manualPins, ...this.demoTargets];
  }

  /**
   * Finds the closest tracked head to a screen tap [0..1] if within its hit radius.
   */
  findTappedHead(sx, sy) {
    let best = null;
    let bestDist = Infinity;
    for (const t of this.getAllTargets()) {
      const d = Math.hypot(t.sx - sx, t.sy - sy);
      if (d <= t.hitRadius && d < bestDist) {
        best = t;
        bestDist = d;
      }
    }
    return best;
  }

  getSummaryCounts() {
    const all = this.getAllTargets();
    let humans = 0;
    let dogs = 0;
    let pins = 0;
    for (const t of all) {
      if (t.kind === 'human') humans++;
      else if (t.kind === 'dog') dogs++;
      else pins++;
    }
    return { humans, dogs, pins, total: all.length };
  }
}
