import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);

/**
 * Real WebXR ARCore Surface AR controller (for Android Chrome / Pixel 8).
 * Uses `immersive-ar` + `hit-test` + `dom-overlay` to discover REAL tables, floors, and walls,
 * orient a live 3D reticle to real surface normals, launch perpendicular fireworks,
 * and anchor 3D party poppers in true 6DoF world space!
 */
export class WebXRARController {
  constructor({ renderer, scene, camera, onStart, onEnd, onTapSurface }) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
    this.onStart = onStart;
    this.onEnd = onEnd;
    this.onTapSurface = onTapSurface;

    this.supported = false;
    this.active = false;
    this.session = null;
    this.hitTestSource = null;
    this.referenceSpace = null;
    this.viewerSpace = null;

    // Live AR surface reticle that snaps to real tables, floors, and vertical walls
    this.reticle = new THREE.Group();
    const ringGeo = new THREE.RingGeometry(0.065, 0.088, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffdf7a,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    const dotGeo = new THREE.CircleGeometry(0.018, 16);
    dotGeo.rotateX(-Math.PI / 2);
    const dot = new THREE.Mesh(dotGeo, ringMat);
    this.reticle.add(ring, dot);
    this.reticle.matrixAutoUpdate = false;
    this.reticle.visible = false;
    this.scene.add(this.reticle);

    this.lastHitPose = null; // { position: Vector3, normal: Vector3, quaternion: Quaternion }
    this._tmpPos = new THREE.Vector3();
    this._tmpQuat = new THREE.Quaternion();
    this._tmpScale = new THREE.Vector3();
    this._tmpMat = new THREE.Matrix4();
  }

  async checkSupport() {
    if (!navigator.xr?.isSessionSupported) {
      this.supported = false;
      return false;
    }
    try {
      this.supported = await navigator.xr.isSessionSupported('immersive-ar');
      return this.supported;
    } catch {
      this.supported = false;
      return false;
    }
  }

  async start(domOverlayRoot) {
    if (!this.supported || this.active) return false;

    const session = await navigator.xr.requestSession('immersive-ar', {
      requiredFeatures: ['hit-test'],
      optionalFeatures: ['dom-overlay'],
      domOverlay: domOverlayRoot ? { root: domOverlayRoot } : undefined,
    });

    this.session = session;
    this.active = true;
    this.lastHitPose = null;

    this.renderer.xr.enabled = true;
    this.renderer.xr.setReferenceSpaceType('local');
    await this.renderer.xr.setSession(session);

    this.referenceSpace = await session.requestReferenceSpace('local');
    this.viewerSpace = await session.requestReferenceSpace('viewer');
    this.hitTestSource = await session.requestHitTestSource({ space: this.viewerSpace });

    session.addEventListener('end', () => {
      this._cleanup();
      this.onEnd?.();
    });

    // WebXR native screen-tap select event
    session.addEventListener('select', () => {
      if (this.lastHitPose) {
        this.onTapSurface?.(this.lastHitPose);
      }
    });

    this.onStart?.();
    return true;
  }

  async stop() {
    if (this.session) {
      await this.session.end();
    }
  }

  _cleanup() {
    if (this.hitTestSource) {
      try {
        this.hitTestSource.cancel();
      } catch {}
      this.hitTestSource = null;
    }
    this.session = null;
    this.active = false;
    this.lastHitPose = null;
    this.reticle.visible = false;
    this.renderer.xr.enabled = false;
  }

  /**
   * Called each WebXR animation frame with the XRFrame to update the live surface reticle.
   */
  updateFrame(frame) {
    if (!this.active || !frame || !this.hitTestSource || !this.referenceSpace) {
      return;
    }

    const hits = frame.getHitTestResults(this.hitTestSource);
    if (hits.length > 0) {
      const pose = hits[0].getPose(this.referenceSpace);
      if (pose) {
        this.reticle.visible = true;
        this.reticle.matrix.fromArray(pose.transform.matrix);

        this._tmpMat.fromArray(pose.transform.matrix);
        this._tmpMat.decompose(this._tmpPos, this._tmpQuat, this._tmpScale);
        const normal = UP.clone().applyQuaternion(this._tmpQuat).normalize();

        this.lastHitPose = {
          position: this._tmpPos.clone(),
          quaternion: this._tmpQuat.clone(),
          normal,
          surfaceType: Math.abs(normal.y) > 0.65 ? 'floor' : 'wall',
        };
        return;
      }
    }

    this.reticle.visible = false;
    this.lastHitPose = null;
  }
}
