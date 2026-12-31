import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);

/**
 * Gyroscope-assisted 3D AR Surface Manager.
 * Detects virtual floor/table planes AND vertical walls (back wall + left/right side walls)
 * with outward 3D surface normals so fireworks can shoot upward from floors/tables
 * OR sideways/outward from vertical surfaces!
 */
export class ARSurfaceManager {
  constructor(scene, camera) {
    this.scene = scene;
    this.camera = camera;

    this.raycaster = new THREE.Raycaster();
    this.ndc = new THREE.Vector2();

    // Virtual AR ground/table plane (y = -1.25m below camera eye level, tilted gently by phone pitch)
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 1.25);
    // Vertical back wall plane
    this.wallPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 4.0);
    // Side vertical walls for dramatic sideways wall launches
    this.leftWallPlane = new THREE.Plane(new THREE.Vector3(1, 0, 0), 2.1);
    this.rightWallPlane = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 2.1);

    this.phonePitchRad = 0;
    this.phoneRollRad = 0;
    this.hasGyro = false;

    // Visual AR surface grid showing the virtual floor/table plane
    this.gridGroup = new THREE.Group();
    this.gridHelper = new THREE.GridHelper(14, 24, 0xffd257, 0x4cc9f0);
    this.gridHelper.material.transparent = true;
    this.gridHelper.material.opacity = 0.28;
    this.gridHelper.position.set(0, -1.25, -4.5);
    this.gridGroup.add(this.gridHelper);
    this.gridGroup.visible = false;
    this.scene.add(this.gridGroup);

    // Expanding golden launch rings oriented flat against the tapped surface normal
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
    if (e.beta == null || e.gamma == null) return;
    this.hasGyro = true;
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
   * Projects a normalized screen coordinate (nx in [0..1], ny in [0..1]) onto a 3D surface
   * and returns { point, normal, surfaceType } where surfaceType is 'floor' | 'left-wall' | 'right-wall' | 'back-wall'.
   */
  screenToSurfacePoint(nx, ny, options = {}) {
    this.ndc.set(nx * 2 - 1, -(ny * 2 - 1));
    this.raycaster.setFromCamera(this.ndc, this.camera);

    const floorHit = new THREE.Vector3();
    const hitGround = this.raycaster.ray.intersectPlane(this.groundPlane, floorHit);

    // If caller wants a horizontal table/floor surface (e.g. placing a party popper)
    if (options.preferHorizontal) {
      if (hitGround && floorHit.z < -0.9 && floorHit.z > -8.5) {
        return {
          point: floorHit,
          normal: this.groundPlane.normal.clone(),
          surfaceType: 'floor',
        };
      }
      // Fallback: place on an imaginary waist-height table at z = -2.8
      const tablePlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0.75);
      const tableHit = new THREE.Vector3();
      if (this.raycaster.ray.intersectPlane(tablePlane, tableHit) && tableHit.z < -0.8 && tableHit.z > -8.5) {
        return {
          point: tableHit,
          normal: UP.clone(),
          surfaceType: 'floor',
        };
      }
      const fallback = new THREE.Vector3();
      this.raycaster.ray.at(2.8, fallback);
      return { point: fallback, normal: UP.clone(), surfaceType: 'floor' };
    }

    // Side vertical walls (left & right screen edges above lower floor) -> perpendicular sideways fireworks!
    if (ny < 0.76 && nx < 0.24) {
      const hit = new THREE.Vector3();
      if (this.raycaster.ray.intersectPlane(this.leftWallPlane, hit) && hit.z < -0.8 && hit.z > -7.0) {
        return {
          point: hit,
          normal: this.leftWallPlane.normal.clone(), // (1, 0, 0) perpendicular to left wall
          surfaceType: 'left-wall',
        };
      }
    }

    if (ny < 0.76 && nx > 0.76) {
      const hit = new THREE.Vector3();
      if (this.raycaster.ray.intersectPlane(this.rightWallPlane, hit) && hit.z < -0.8 && hit.z > -7.0) {
        return {
          point: hit,
          normal: this.rightWallPlane.normal.clone(), // (-1, 0, 0) perpendicular to right wall
          surfaceType: 'right-wall',
        };
      }
    }

    // Floor / table surface
    if (hitGround && floorHit.z < -1.0 && floorHit.z > -8.5) {
      return {
        point: floorHit,
        normal: this.groundPlane.normal.clone(), // perpendicular to floor/table
        surfaceType: 'floor',
      };
    }

    // Center vertical wall: perpendicular outward into the room!
    const wallHit = new THREE.Vector3();
    this.raycaster.ray.intersectPlane(this.wallPlane, wallHit);
    return {
      point: wallHit,
      normal: this.wallPlane.normal.clone(), // (0, 0, 1) perpendicular to back wall
      surfaceType: 'back-wall',
    };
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

  update(dt) {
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
