import * as THREE from 'three';

/**
 * Gyroscope-assisted 3D AR Surface Manager.
 * Maps phone screen taps onto an angled 3D ground/table surface plane (and wall fallback for upper taps),
 * renders subtle AR surface ripples on launch, and offers an optional toggleable AR surface grid.
 */
export class ARSurfaceManager {
  constructor(scene, camera) {
    this.scene = scene;
    this.camera = camera;

    this.raycaster = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();

    // Virtual AR ground plane (y = -1.25m below camera eye level, tilted gently by phone pitch)
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 1.25);
    // Vertical backdrop plane for upper-screen / wall taps
    this.wallPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 4.2);

    this.phonePitchRad = 0; // smoothed pitch from DeviceOrientationEvent
    this.phoneRollRad = 0;
    this.hasGyro = false;

    // Optional visual AR surface grid so user can see the detected 3D floor/table perspective
    this.gridGroup = new THREE.Group();
    this.gridHelper = new THREE.GridHelper(14, 24, 0xffd257, 0x4cc9f0);
    this.gridHelper.material.transparent = true;
    this.gridHelper.material.opacity = 0.28;
    this.gridHelper.position.set(0, -1.25, -4.5);
    this.gridGroup.add(this.gridHelper);
    this.gridGroup.visible = false;
    this.scene.add(this.gridGroup);

    // Expanding golden launch rings when user taps a surface
    this.ripples = [];
    this.rippleGeo = new THREE.RingGeometry(0.085, 0.108, 36);
    this.rippleGeo.rotateX(-Math.PI / 2);

    this._onDeviceOrientation = this._handleOrientation.bind(this);
  }

  async enableGyroscope() {
    if (typeof window === 'undefined' || !('DeviceOrientationEvent' in window)) return false;

    try {
      // iOS 13+ requires explicit permission request inside user gesture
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
    if (e.beta == null || e.gamma == null) return;
    this.hasGyro = true;
    // Phone held upright in portrait has beta ~ 75-90 deg.
    // Convert beta relative to vertical (85 deg) into pitch tilt (-45 to +45 deg)
    const pitchDeg = THREE.MathUtils.clamp((e.beta - 82) * 0.75, -40, 40);
    const rollDeg = THREE.MathUtils.clamp(e.gamma * 0.35, -25, 25);
    this.phonePitchRad = THREE.MathUtils.lerp(
      this.phonePitchRad,
      THREE.MathUtils.degToRad(pitchDeg),
      0.12
    );
    this.phoneRollRad = THREE.MathUtils.lerp(
      this.phoneRollRad,
      THREE.MathUtils.degToRad(rollDeg),
      0.12
    );
  }

  setGridVisible(visible) {
    this.gridGroup.visible = visible;
  }

  toggleGrid() {
    this.gridGroup.visible = !this.gridGroup.visible;
    return this.gridGroup.visible;
  }

  /**
   * Projects a normalized screen coordinate (nx in [0..1], ny in [0..1]) onto a 3D surface point.
   */
  screenToSurfacePoint(nx, ny) {
    this.ndc.set(nx * 2 - 1, -(ny * 2 - 1));
    this.raycaster.setFromCamera(this.ndc, this.camera);

    const hit = new THREE.Vector3();
    const hitGround = this.raycaster.ray.intersectPlane(this.groundPlane, hit);

    // If ray hits the ground/table plane in front of the camera at a reasonable distance (1.2m - 9m)
    if (hitGround && hit.z < -1.0 && hit.z > -9.5) {
      return { point: hit, surfaceType: 'floor' };
    }

    // Otherwise intersect the mid-room wall/surface plane
    const wallHit = new THREE.Vector3();
    this.raycaster.ray.intersectPlane(this.wallPlane, wallHit);
    return { point: wallHit, surfaceType: 'wall' };
  }

  spawnSurfaceRipple(position, surfaceType = 'floor') {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xffdf7a,
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(this.rippleGeo, mat);
    mesh.position.copy(position);
    if (surfaceType === 'wall') {
      mesh.rotation.x = Math.PI / 2;
    } else {
      mesh.position.y += 0.015;
    }
    this.scene.add(mesh);
    this.ripples.push({ mesh, age: 0, maxAge: 0.65 });
  }

  update(dt) {
    // Tilt virtual ground plane subtly based on phone orientation
    const normal = new THREE.Vector3(0, 1, 0);
    if (this.hasGyro) {
      normal.applyAxisAngle(new THREE.Vector3(1, 0, 0), this.phonePitchRad * 0.45);
      normal.applyAxisAngle(new THREE.Vector3(0, 0, 1), -this.phoneRollRad * 0.35);
      normal.normalize();
    }
    this.groundPlane.setFromNormalAndCoplanarPoint(normal, new THREE.Vector3(0, -1.25, -3.2));

    if (this.gridGroup.visible) {
      this.gridGroup.rotation.x = this.hasGyro ? this.phonePitchRad * 0.45 : 0;
      this.gridGroup.rotation.z = this.hasGyro ? -this.phoneRollRad * 0.35 : 0;
    }

    // Animate surface launch ripples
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
      const scale = 1 + t * 5.2;
      r.mesh.scale.setScalar(scale);
      r.mesh.material.opacity = (1 - t) * 0.85;
    }
  }
}
