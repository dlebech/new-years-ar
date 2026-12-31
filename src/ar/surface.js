import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);
const ZEE = new THREE.Vector3(0, 0, 1);
const Q1 = new THREE.Quaternion(-Math.sqrt(0.5), 0, 0, Math.sqrt(0.5)); // -PI/2 around X

/**
 * Gyroscope-assisted 3D AR Surface Manager (for non-WebXR Camera-Overlay mode).
 * Rotates the 3D camera with the phone's gyroscope so placed party poppers and pinned hats
 * stay anchored in 3D space when panning/tilting, and provides perpendicular surface normals
 * for tables/floors and vertical walls.
 */
export class ARSurfaceManager {
  constructor(scene, camera) {
    this.scene = scene;
    this.camera = camera;

    this.raycaster = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();

    // Virtual table/floor plane at y = -0.85m below eye level
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.85);

    this.hasGyro = false;
    this._targetQuat = new THREE.Quaternion();
    this._baseYawOffset = null;
    this._euler = new THREE.Euler();
    this._q0 = new THREE.Quaternion();
    this._yawQuat = new THREE.Quaternion();

    // Visual AR surface grid (toggled via Debug menu)
    this.gridGroup = new THREE.Group();
    this.gridHelper = new THREE.GridHelper(16, 28, 0xffd257, 0x4cc9f0);
    this.gridHelper.material.transparent = true;
    this.gridHelper.material.opacity = 0.28;
    this.gridHelper.position.set(0, -0.85, 0);
    this.gridGroup.add(this.gridHelper);
    this.gridGroup.visible = false;
    this.scene.add(this.gridGroup);

    // Expanding golden/cyan launch rings oriented flat against the tapped surface normal
    this.ripples = [];
    this.rippleGeo = new THREE.RingGeometry(0.085, 0.108, 36);
    this.rippleGeo.rotateX(-Math.PI / 2);

    this._onDeviceOrientation = this._handleOrientation.bind(this);
  }

  async enableGyroscope() {
    if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) return false;

    try {
      if (typeof DeviceOrientationEvent.requestPermission === 'function') {
        const res = await DeviceOrientationEvent.requestPermission();
        if (res !== 'granted') return false;
      }
      window.addEventListener('deviceorientation', this._onDeviceOrientation, { passive: true });
      return true;
    } catch {
      return false;
    }
  }

  _handleOrientation(e) {
    if (e.alpha == null || e.beta == null || e.gamma == null) return;
    this.hasGyro = true;

    const alpha = THREE.MathUtils.degToRad(e.alpha);
    const beta = THREE.MathUtils.degToRad(e.beta);
    const gamma = THREE.MathUtils.degToRad(e.gamma);
    const screenOrient = THREE.MathUtils.degToRad(
      window.screen?.orientation?.angle || window.orientation || 0
    );

    // Record initial heading so forward (-Z) starts aligned with where the phone was pointed
    if (this._baseYawOffset === null) {
      this._baseYawOffset = -alpha;
    }

    // Standard Three.js DeviceOrientation quaternion
    this._euler.set(beta, alpha, -gamma, 'YXZ');
    this._targetQuat.setFromEuler(this._euler);
    this._targetQuat.multiply(Q1);
    this._q0.setFromAxisAngle(ZEE, -screenOrient);
    this._targetQuat.multiply(this._q0);

    // Apply initial yaw offset around world Y
    this._yawQuat.setFromAxisAngle(UP, this._baseYawOffset);
    this._targetQuat.premultiply(this._yawQuat);
  }

  setGridVisible(visible) {
    this.gridGroup.visible = visible;
  }

  toggleGrid() {
    this.gridGroup.visible = !this.gridGroup.visible;
    return this.gridGroup.visible;
  }

  /**
   * Projects a normalized screen tap [0..1] onto a 3D surface in world space.
   * Returns { point, normal, surfaceType }.
   */
  screenToSurfacePoint(nx, ny, options = {}) {
    this.ndc.set(nx * 2 - 1, -(ny * 2 - 1));
    this.raycaster.setFromCamera(this.ndc, this.camera);

    const floorHit = new THREE.Vector3();
    const hitGround = this.raycaster.ray.intersectPlane(this.groundPlane, floorHit);
    const floorDist = hitGround ? this.camera.position.distanceTo(floorHit) : Infinity;

    // Horizontal table/floor placement (e.g. party popper) or lower/mid-screen taps pointing at a table
    if (options.preferHorizontal) {
      if (hitGround && floorDist > 0.7 && floorDist < 8.5) {
        return { point: floorHit, normal: UP.clone(), surfaceType: 'floor' };
      }
      const p = new THREE.Vector3();
      this.raycaster.ray.at(2.4, p);
      return { point: p, normal: UP.clone(), surfaceType: 'floor' };
    }

    // Side vertical walls (far left/right edges above lower floor) -> perpendicular sideways fireworks
    const camRight = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion).normalize();
    const camForward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();

    if (ny < 0.72 && nx < 0.22) {
      const p = new THREE.Vector3();
      this.raycaster.ray.at(2.6, p);
      return { point: p, normal: camRight.clone(), surfaceType: 'left-wall' };
    }

    if (ny < 0.72 && nx > 0.78) {
      const p = new THREE.Vector3();
      this.raycaster.ray.at(2.6, p);
      return { point: p, normal: camRight.clone().negate(), surfaceType: 'right-wall' };
    }

    // Table / floor surface (covers lower & middle screen taps comfortably!)
    if (hitGround && floorDist > 0.8 && floorDist < 8.5) {
      return { point: floorHit, normal: UP.clone(), surfaceType: 'floor' };
    }
    if (ny >= 0.42) {
      const p = new THREE.Vector3();
      this.raycaster.ray.at(2.6, p);
      return { point: p, normal: UP.clone(), surfaceType: 'floor' };
    }

    // Upper center vertical wall: perpendicular outward toward the room
    const p = new THREE.Vector3();
    this.raycaster.ray.at(3.4, p);
    return { point: p, normal: camForward.clone().negate(), surfaceType: 'back-wall' };
  }

  spawnSurfaceRipple(position, surfaceType = 'floor', normal = UP) {
    const isWall = surfaceType !== 'floor';
    const mat = new THREE.MeshBasicMaterial({
      color: isWall ? 0x6ce5ff : 0xffdf7a,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.rippleGeo, mat);
    mesh.position.copy(position).addScaledVector(normal, 0.02);
    mesh.quaternion.setFromUnitVectors(UP, normal.clone().normalize());
    this.scene.add(mesh);
    this.ripples.push({ mesh, age: 0, maxAge: 0.65 });
  }

  update(dt, isWebXRActive = false) {
    // Rotate 3D camera with phone gyroscope in non-WebXR mode so placed poppers & pinned hats stay anchored!
    if (!isWebXRActive && this.hasGyro) {
      const alpha = 1 - Math.exp(-16 * dt);
      this.camera.quaternion.slerp(this._targetQuat, alpha);
    }

    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i];
      r.age += dt;
      if (r.age >= r.maxAge) {
        this.scene.remove(r.mesh);
        r.mesh.material.dispose();
        this.ripples.splice(i, 1);
        continue;
      }
      const t = r.age / r.maxAge;
      const scale = 1 + t * 4.8;
      r.mesh.scale.setScalar(scale);
      r.mesh.material.opacity = (1 - t) * 0.85;
    }
  }
}
