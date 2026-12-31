import * as THREE from 'three';

function createPopperWrapTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  // Festive crimson & midnight royal striped wrapper
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, '#c81d4e');
  grad.addColorStop(1, '#590d36');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Diagonal champagne-gold celebratory stripes
  ctx.fillStyle = '#ffd45a';
  for (let i = -512; i < 1024; i += 72) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 22, 0);
    ctx.lineTo(i + 22 + 220, 512);
    ctx.lineTo(i + 220, 512);
    ctx.closePath();
    ctx.fill();
  }

  // Central gold band with "2027"
  ctx.fillStyle = '#111a3b';
  ctx.fillRect(0, 195, 512, 122);
  ctx.fillStyle = '#ffd45a';
  ctx.fillRect(0, 187, 512, 10);
  ctx.fillRect(0, 315, 512, 10);

  ctx.font = '900 84px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffe694';
  ctx.fillText('2027', 128, 258);
  ctx.fillText('2027', 384, 258);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

let sharedMats = null;
function getMats() {
  if (sharedMats) return sharedMats;
  sharedMats = {
    body: new THREE.MeshStandardMaterial({
      map: createPopperWrapTexture(),
      metalness: 0.35,
      roughness: 0.32,
    }),
    gold: new THREE.MeshStandardMaterial({
      color: 0xffd257,
      metalness: 0.82,
      roughness: 0.2,
      emissive: 0x3b2600,
      emissiveIntensity: 0.35,
    }),
    fuse: new THREE.MeshStandardMaterial({
      color: 0xe6d2a2,
      roughness: 0.9,
      metalness: 0.05,
    }),
    ember: new THREE.MeshBasicMaterial({
      color: 0xffaa33,
    }),
    cap: new THREE.MeshStandardMaterial({
      color: 0xffe07d,
      metalness: 0.7,
      roughness: 0.25,
    }),
  };
  return sharedMats;
}

/**
 * Manages placeable 3D New Year's 2027 Table Party Poppers with animated burning fuses.
 */
export class PartyPopperManager {
  constructor(scene, camera, fireworks) {
    this.scene = scene;
    this.camera = camera;
    this.fireworks = fireworks;
    this.poppers = [];
    this._nextId = 1;
    this._tmpProj = new THREE.Vector3();
    this._sparkTipWorld = new THREE.Vector3();
  }

  get count() {
    return this.poppers.length;
  }

  placePopper(worldPos) {
    const mats = getMats();
    const root = new THREE.Group();
    root.position.copy(worldPos);

    // Scale naturally based on distance from camera so it looks table-sized (works in WebXR meters too!)
    const dist = this.camera.position.distanceTo(worldPos);
    const scale = THREE.MathUtils.clamp(dist * 0.13, 0.12, 0.52);
    root.scale.setScalar(scale);

    // Flared stable base
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.52, 0.14, 24), mats.gold);
    base.position.y = 0.07;
    root.add(base);

    // Main festive popper cannon barrel (slightly tapered)
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.36, 1.18, 28), mats.body);
    body.position.y = 0.72;
    root.add(body);

    // Gold collar ring at the mouth
    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.05, 12, 28), mats.gold);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 1.3;
    root.add(collar);

    // Top paper lid cap (flies off when popped!)
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.06, 24), mats.cap);
    cap.position.y = 1.33;
    root.add(cap);

    // Little coiled/curved fuse sticking up from the top
    const fuseGroup = new THREE.Group();
    fuseGroup.position.set(0, 1.35, 0);
    const fuseCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(0.06, 0.24, 0.02),
      new THREE.Vector3(-0.04, 0.48, 0.05),
      new THREE.Vector3(0.14, 0.68, 0.02),
    ]);
    const fuseGeo = new THREE.TubeGeometry(fuseCurve, 16, 0.036, 8, false);
    const fuseMesh = new THREE.Mesh(fuseGeo, mats.fuse);
    fuseGroup.add(fuseMesh);

    // Glowing ember sphere at tip of fuse (visible while burning)
    const ember = new THREE.Mesh(new THREE.SphereGeometry(0.075, 10, 10), mats.ember);
    ember.position.copy(fuseCurve.getPoint(1));
    ember.visible = false;
    fuseGroup.add(ember);

    root.add(fuseGroup);

    // Subtle pulsing ground highlight ring so it's obvious you can tap it to light!
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffd45a,
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.56, 0.68, 28), ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.02;
    root.add(ring);

    this.scene.add(root);

    const popper = {
      id: `popper-${this._nextId++}`,
      root,
      body,
      cap,
      fuseGroup,
      fuseCurve,
      ember,
      ring,
      scale,
      state: 'idle', // 'idle' | 'burning' | 'popped'
      fuseProgress: 0, // 0 -> 1 over fuseDuration
      fuseDuration: 1.55,
      popAge: 0,
      capVel: new THREE.Vector3(),
      sparkAccum: 0,
    };

    this.poppers.push(popper);
    return popper;
  }

  /**
   * Returns the closest unpopped party popper if the user tapped near it on screen.
   */
  findTappedPopper(sx, sy) {
    let best = null;
    let bestDist = 0.11; // generous thumb tap radius

    for (const p of this.poppers) {
      if (p.state === 'popped') continue;
      this._tmpProj.copy(p.root.position);
      this._tmpProj.y += p.scale * 0.7;
      this._tmpProj.project(this.camera);
      if (this._tmpProj.z > 1) continue;

      const px = (this._tmpProj.x + 1) * 0.5;
      const py = (1 - this._tmpProj.y) * 0.5;
      const d = Math.hypot(px - sx, py - sy);
      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }
    return best;
  }

  lightPopper(popper) {
    if (!popper || popper.state !== 'idle') return false;
    popper.state = 'burning';
    popper.fuseProgress = 0;
    popper.ember.visible = true;
    popper.ring.material.color.setHex(0xff8c2b);
    return true;
  }

  lightAll() {
    let lit = 0;
    this.poppers.forEach((p, idx) => {
      if (p.state === 'idle') {
        lit++;
        window.setTimeout(() => this.lightPopper(p), idx * 180);
      }
    });
    return lit;
  }

  clearAll() {
    for (const p of this.poppers) {
      this.scene.remove(p.root);
    }
    this.poppers.length = 0;
  }

  update(dt, elapsed) {
    for (let i = this.poppers.length - 1; i >= 0; i--) {
      const p = this.poppers[i];

      if (p.state === 'idle') {
        // Gentle inviting pulse on base ring
        const pulse = 1 + Math.sin(elapsed * 4 + i) * 0.08;
        p.ring.scale.setScalar(pulse);
        continue;
      }

      if (p.state === 'burning') {
        p.fuseProgress += dt / p.fuseDuration;
        const remain = Math.max(0.02, 1 - p.fuseProgress);

        // Shrink fuse down as it burns & position glowing ember at tip
        p.fuseGroup.scale.set(1, remain, 1);
        const localTip = p.fuseCurve.getPoint(1);
        p.ember.position.copy(localTip);
        p.ember.scale.setScalar(0.85 + Math.sin(elapsed * 45) * 0.35);

        // Emit sizzling sparks from burning fuse tip in world space
        p.sparkAccum += dt;
        if (p.sparkAccum > 0.028) {
          p.sparkAccum = 0;
          p.ember.getWorldPosition(this._sparkTipWorld);
          this.fireworks.emitFuseSpark(this._sparkTipWorld);
        }

        // Cute anticipation wobble in the final 0.45s before POP!
        if (p.fuseProgress > 0.7) {
          const intensity = (p.fuseProgress - 0.7) / 0.3;
          p.root.rotation.z = Math.sin(elapsed * 52) * 0.14 * intensity;
          p.body.scale.set(1 + intensity * 0.1, 1 - intensity * 0.08, 1 + intensity * 0.1);
        }

        if (p.fuseProgress >= 1) {
          p.state = 'popped';
          p.popAge = 0;
          p.fuseGroup.visible = false;
          p.ring.visible = false;
          p.root.rotation.z = 0;
          p.body.scale.set(1, 1, 1);

          // Launch the cap spinning into the air!
          p.capVel.set((Math.random() - 0.5) * 2.2, 5.2, (Math.random() - 0.5) * 2.2);

          // Silent celebratory confetti & glitter fountain!
          const mouthPos = new THREE.Vector3(0, 1.35, 0);
          p.root.localToWorld(mouthPos);
          this.fireworks.burstPartyPopper(mouthPos, p.scale * 2.3);
        }
        continue;
      }

      if (p.state === 'popped') {
        p.popAge += dt;
        // Animate flying cap
        p.capVel.y -= 9.5 * dt;
        p.cap.position.addScaledVector(p.capVel, dt);
        p.cap.rotation.x += 9 * dt;
        p.cap.rotation.z += 6 * dt;

        // Pop recoil bounce on body
        if (p.popAge < 0.25) {
          const t = p.popAge / 0.25;
          const s = 1 + Math.sin(t * Math.PI) * 0.22;
          p.body.scale.set(1 / Math.sqrt(s), s, 1 / Math.sqrt(s));
        } else {
          p.body.scale.set(1, 1, 1);
        }

        // Cleanly shrink & remove spent popper after 4.5s
        if (p.popAge > 3.8) {
          const fade = Math.max(0.01, 1 - (p.popAge - 3.8) / 0.7);
          p.root.scale.setScalar(p.scale * fade);
        }
        if (p.popAge >= 4.5) {
          this.scene.remove(p.root);
          this.poppers.splice(i, 1);
        }
      }
    }
  }
}
