import * as THREE from 'three';

const MAX_PARTICLES = 2400;

const NYE_PALETTES = [
  [0xffd86b, 0xfff4c2, 0xffa826], // Champagne Gold
  [0xff4fd8, 0xff9be8, 0xffe484], // Rose Magenta & Gold
  [0x3be8ff, 0x99f6ff, 0xffffff], // Electric Ice Cyan
  [0x5cff8d, 0xd4ff6b, 0xffe97d], // Emerald Lime Sparkle
  [0xff595e, 0xffca3a, 0x8ac926, 0x1982c4, 0xc77dff], // Festive Rainbow 2027
  [0xb388ff, 0x80d8ff, 0xffe57f], // Midnight Violet & Gold
];

const BURST_TYPES = ['chrysanthemum', 'willow', 'double-ring', 'starburst', 'confetti'];

function createParticleTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
  grad.addColorStop(0.22, 'rgba(255, 250, 230, 0.95)');
  grad.addColorStop(0.55, 'rgba(255, 220, 140, 0.35)');
  grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 100% Silent GPU-friendly 3D Fireworks Engine (zero audio APIs — dog-safe!).
 */
export class SilentFireworksEngine {
  constructor(scene) {
    this.scene = scene;

    // Pre-allocated particle SoA buffers for 60fps mobile performance
    this.positions = new Float32Array(MAX_PARTICLES * 3);
    this.colors = new Float32Array(MAX_PARTICLES * 3);
    this.sizes = new Float32Array(MAX_PARTICLES);
    this.alphas = new Float32Array(MAX_PARTICLES);

    this.vx = new Float32Array(MAX_PARTICLES);
    this.vy = new Float32Array(MAX_PARTICLES);
    this.vz = new Float32Array(MAX_PARTICLES);
    this.age = new Float32Array(MAX_PARTICLES);
    this.maxAge = new Float32Array(MAX_PARTICLES);
    this.drag = new Float32Array(MAX_PARTICLES);
    this.gravity = new Float32Array(MAX_PARTICLES);
    this.twinkle = new Float32Array(MAX_PARTICLES);
    this.baseSize = new Float32Array(MAX_PARTICLES);
    this.active = new Uint8Array(MAX_PARTICLES);

    this.cursor = 0;
    this.rockets = [];
    this.finaleTimers = [];

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphas, 1));

    const tex = createParticleTexture();

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: tex },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 1.5) },
      },
      vertexShader: `
        attribute float aSize;
        attribute float aAlpha;
        varying vec3 vColor;
        varying float vAlpha;
        uniform float uPixelRatio;

        void main() {
          vColor = color;
          vAlpha = aAlpha;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          float dist = max(0.6, -mvPosition.z);
          gl_PointSize = clamp(aSize * uPixelRatio * (260.0 / dist), 1.5, 96.0);
          gl_Position = projectionMatrix * mvPosition;
        }
      `,
      fragmentShader: `
        uniform sampler2D uMap;
        varying vec3 vColor;
        varying float vAlpha;

        void main() {
          if (vAlpha <= 0.01) discard;
          vec4 texColor = texture2D(uMap, gl_PointCoord);
          float alpha = texColor.a * vAlpha;
          if (alpha <= 0.01) discard;
          gl_FragColor = vec4(vColor * texColor.rgb * 1.35, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexColors: true,
    });

    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.scene.add(this.points);

    // Dynamic burst lights so fireworks illuminate the metallic 2027 hats!
    this.burstLights = [];
    for (let i = 0; i < 4; i++) {
      const light = new THREE.PointLight(0xffd86b, 0, 9, 1.6);
      this.scene.add(light);
      this.burstLights.push({ light, life: 0, maxLife: 0.9 });
    }
    this.lightIndex = 0;

    this._tmpColor = new THREE.Color();
  }

  _spawnParticle({
    x,
    y,
    z,
    vx,
    vy,
    vz,
    colorHex,
    size = 0.24,
    maxAge = 1.2,
    drag = 0.97,
    gravity = 1.8,
    twinkle = 0,
  }) {
    const idx = this.cursor;
    this.cursor = (this.cursor + 1) % MAX_PARTICLES;

    this.active[idx] = 1;
    const i3 = idx * 3;
    this.positions[i3] = x;
    this.positions[i3 + 1] = y;
    this.positions[i3 + 2] = z;

    this._tmpColor.setHex(colorHex);
    this.colors[i3] = this._tmpColor.r;
    this.colors[i3 + 1] = this._tmpColor.g;
    this.colors[i3 + 2] = this._tmpColor.b;

    this.vx[idx] = vx;
    this.vy[idx] = vy;
    this.vz[idx] = vz;
    this.age[idx] = 0;
    this.maxAge[idx] = maxAge;
    this.drag[idx] = drag;
    this.gravity[idx] = gravity;
    this.twinkle[idx] = twinkle;
    this.baseSize[idx] = size;
    this.sizes[idx] = size;
    this.alphas[idx] = 1.0;
  }

  /**
   * Launches a glowing rocket from originPos along an optional 3D direction (defaults to upward;
   * pass a vertical wall's surface normal to shoot sideways fireworks out of walls!).
   */
  launchRocket(originPos, options = {}) {
    const palette = options.palette || NYE_PALETTES[Math.floor(Math.random() * NYE_PALETTES.length)];
    const burstType = options.burstType || BURST_TYPES[Math.floor(Math.random() * BURST_TYPES.length)];
    const scale = options.scale || 1.0;
    const travelDist = options.riseHeight ?? (1.15 + Math.random() * 0.85) * scale;
    const flightTime = options.flightTime ?? 0.42 + Math.random() * 0.24;
    const lateralSpread = options.lateralSpread ?? 0.32;

    const dir = (options.direction ? options.direction.clone().normalize() : new THREE.Vector3(0, 1, 0));
    const speed = travelDist / flightTime;

    const vel = dir.multiplyScalar(speed);
    // Compensate slightly for gravity along flight arc
    vel.y += 0.45 * flightTime * 1.4;
    vel.x += (Math.random() - 0.5) * lateralSpread;
    vel.z += (Math.random() - 0.5) * lateralSpread * 0.5;

    const rocket = {
      pos: originPos.clone(),
      vel,
      age: 0,
      flightTime,
      palette,
      burstType,
      scale,
      trailAccum: 0,
    };

    // Small initial muzzle sparkle puff at launch point
    for (let i = 0; i < 12; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (0.3 + Math.random() * 0.75) * scale;
      this._spawnParticle({
        x: originPos.x,
        y: originPos.y,
        z: originPos.z,
        vx: Math.cos(a) * spd + vel.x * 0.2,
        vy: Math.sin(a) * spd * 0.5 + vel.y * 0.25,
        vz: Math.sin(a) * spd + vel.z * 0.2,
        colorHex: 0xffe89e,
        size: 0.16 * scale,
        maxAge: 0.26 + Math.random() * 0.2,
        drag: 0.92,
        gravity: 2.0,
        twinkle: 1,
      });
    }

    this.rockets.push(rocket);
  }

  /**
   * Emits sizzling orange-gold fuse sparks at a 3D world position (used by table party poppers).
   */
  emitFuseSpark(pos) {
    for (let i = 0; i < 3; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 0.25 + Math.random() * 0.65;
      this._spawnParticle({
        x: pos.x,
        y: pos.y,
        z: pos.z,
        vx: Math.cos(a) * spd,
        vy: 0.35 + Math.random() * 0.65,
        vz: Math.sin(a) * spd,
        colorHex: i === 0 ? 0xffffff : i === 1 ? 0xffe066 : 0xff8c2b,
        size: 0.11 + Math.random() * 0.08,
        maxAge: 0.18 + Math.random() * 0.16,
        drag: 0.92,
        gravity: 2.8,
        twinkle: 1,
      });
    }
  }

  /**
   * Silent festive confetti & sparkle cone eruption out of a table party popper!
   */
  burstPartyPopper(pos, scale = 1.0) {
    const palette = NYE_PALETTES[4]; // Festive Rainbow 2027
    this._triggerBurstLight(pos, 0xffd86b);

    // Bright golden pop flash at mouth of popper
    for (let i = 0; i < 16; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (0.35 + Math.random() * 0.7) * scale;
      this._spawnParticle({
        x: pos.x,
        y: pos.y,
        z: pos.z,
        vx: Math.cos(a) * spd,
        vy: (0.8 + Math.random() * 1.2) * scale,
        vz: Math.sin(a) * spd,
        colorHex: 0xfff6c2,
        size: 0.26 * scale,
        maxAge: 0.26 + Math.random() * 0.14,
        drag: 0.9,
        gravity: 1.4,
      });
    }

    // High-energy upward cone of multicolored confetti & golden glitter!
    const count = 135;
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const spread = (0.25 + Math.random() * 1.05) * scale;
      const upSpeed = (2.1 + Math.random() * 2.1) * scale;
      const colorHex = i % 5 === 0 ? 0xffd86b : palette[i % palette.length];
      this._spawnParticle({
        x: pos.x + (Math.random() - 0.5) * 0.04,
        y: pos.y,
        z: pos.z + (Math.random() - 0.5) * 0.04,
        vx: Math.cos(angle) * spread,
        vy: upSpeed,
        vz: Math.sin(angle) * spread,
        colorHex,
        size: (0.18 + Math.random() * 0.15) * scale,
        maxAge: 1.4 + Math.random() * 0.85,
        drag: 0.942,
        gravity: 1.75,
        twinkle: 1,
      });
    }
  }

  /**
   * Launches hilarious twin fireworks straight out of both eyes of a tracked person!
   * Bursts right in front of them in full view (never clipped off the top of the frame).
   */
  launchFromEyes(eyes, gazeDir, headScale = 0.5) {
    const s = THREE.MathUtils.clamp(headScale * 1.35, 0.48, 1.05);
    const palette = NYE_PALETTES[Math.floor(Math.random() * NYE_PALETTES.length)];
    const forward = gazeDir ? gazeDir.clone().normalize() : new THREE.Vector3(0, 0.15, 1).normalize();

    eyes.forEach((eyePos, idx) => {
      // Fan left eye slightly left, right eye slightly right, shooting outward along gaze!
      const sideSign = idx === 0 ? -1 : 1;
      const dir = forward
        .clone()
        .add(new THREE.Vector3(sideSign * 0.42, 0.24, 0.15))
        .normalize();

      // Bright laser-eye sparkle flash right at the pupil!
      for (let i = 0; i < 10; i++) {
        const a = Math.random() * Math.PI * 2;
        const spd = (0.15 + Math.random() * 0.45) * s;
        this._spawnParticle({
          x: eyePos.x,
          y: eyePos.y,
          z: eyePos.z,
          vx: Math.cos(a) * spd,
          vy: Math.sin(a) * spd,
          vz: 0.25,
          colorHex: i % 2 === 0 ? 0xffffff : palette[0],
          size: 0.2 * s,
          maxAge: 0.22 + Math.random() * 0.12,
          drag: 0.9,
          gravity: 0.3,
          twinkle: 1,
        });
      }

      this.launchRocket(eyePos, {
        palette,
        scale: s * 0.85,
        direction: dir,
        riseHeight: 0.52 * s + Math.random() * 0.16,
        flightTime: 0.24 + Math.random() * 0.08,
        lateralSpread: 0.12,
      });
    });
  }

  /**
   * Launches celebratory fireworks out of a tracked human (from their eyes!) or dog head.
   */
  launchFromTarget(target) {
    if (target.eyes && target.eyes.length === 2) {
      this.launchFromEyes(target.eyes, target.gazeDir, target.scale);
      return;
    }
    this.launchFromHead(target.position, target.scale, target.sy);
  }

  /**
   * Launches celebratory fireworks out of a tracked head or manual pin.
   * Adapts automatically when the head is near the top of the frame (sy < 0.45)
   * so bursts fan outward left/right in full view instead of flying off the top edge!
   */
  launchFromHead(headPos, headScale = 0.6, sy = 0.5) {
    const s = THREE.MathUtils.clamp(headScale * 1.45, 0.5, 1.15);

    if (sy < 0.45) {
      // Head is near top of frame: launch twin angled halo bursts left & right in full view!
      const sideDirs = [
        new THREE.Vector3(-0.78, 0.42, 0.35).normalize(),
        new THREE.Vector3(0.78, 0.42, 0.35).normalize(),
      ];
      for (const dir of sideDirs) {
        this.launchRocket(headPos, {
          scale: s * 0.9,
          direction: dir,
          riseHeight: 0.42 * s + Math.random() * 0.18,
          flightTime: 0.22 + Math.random() * 0.1,
          lateralSpread: 0.15,
        });
      }
      return;
    }

    // Head is lower in frame: short upward fountain that always bursts inside the frame
    this.launchRocket(headPos, {
      scale: s,
      direction: new THREE.Vector3((Math.random() - 0.5) * 0.35, 1, 0.15).normalize(),
      riseHeight: 0.55 * s + Math.random() * 0.25,
      flightTime: 0.28 + Math.random() * 0.12,
      lateralSpread: 0.22,
    });
  }

  /**
   * Choreographed 9-second silent Grand Finale across all tracked heads and the 3D scene.
   */
  startGrandFinale(getHeadTargetsFn, getSurfacePointFn) {
    this.cancelFinale();

    const schedule = (delayMs, fn) => {
      const id = window.setTimeout(fn, delayMs);
      this.finaleTimers.push(id);
    };

    // Wave 1: Rapid surface rockets left-to-right (0s - 2.4s)
    for (let i = 0; i < 7; i++) {
      schedule(i * 320, () => {
        const nx = 0.14 + (i / 6) * 0.72;
        const ny = 0.68 + (Math.random() - 0.5) * 0.14;
        const p = getSurfacePointFn(nx, ny);
        this.launchRocket(p, {
          scale: 0.95 + Math.random() * 0.3,
          burstType: i % 2 === 0 ? 'chrysanthemum' : 'double-ring',
        });
      });
    }

    // Wave 2: All tracked heads erupt together (2.6s & 4.4s)
    for (const waveDelay of [2600, 4400]) {
      schedule(waveDelay, () => {
        const heads = getHeadTargetsFn();
        if (heads.length > 0) {
      const heads = getHeadTargetsFn();
      heads.forEach((h, idx) => {
        schedule(idx * 110, () => this.launchFromTarget(h));
      });
        } else {
          for (let j = 0; j < 3; j++) {
            const p = getSurfacePointFn(0.25 + j * 0.25, 0.62);
            this.launchRocket(p, { scale: 1.1, burstType: 'starburst' });
          }
        }
      });
    }

    // Wave 3: Golden Willow rain canopy (5.6s - 7.8s)
    for (let i = 0; i < 8; i++) {
      schedule(5600 + i * 260, () => {
        const p = getSurfacePointFn(0.12 + Math.random() * 0.76, 0.58 + Math.random() * 0.22);
        this.launchRocket(p, {
          scale: 1.15 + Math.random() * 0.3,
          palette: i % 2 === 0 ? NYE_PALETTES[0] : NYE_PALETTES[4],
          burstType: i % 3 === 0 ? 'willow' : 'confetti',
        });
      });
    }

    // Grand Climax Salvo at 8.2s
    schedule(8200, () => {
      const heads = getHeadTargetsFn();
      heads.forEach((h) => this.launchFromTarget(h));
      for (let i = 0; i < 5; i++) {
        const p = getSurfacePointFn(0.15 + i * 0.175, 0.65);
        this.launchRocket(p, {
          scale: 1.35,
          palette: NYE_PALETTES[0],
          burstType: i === 2 ? 'starburst' : 'willow',
        });
      }
    });
  }

  cancelFinale() {
    for (const id of this.finaleTimers) {
      window.clearTimeout(id);
    }
    this.finaleTimers.length = 0;
  }

  _triggerBurstLight(pos, colorHex) {
    const slot = this.burstLights[this.lightIndex];
    this.lightIndex = (this.lightIndex + 1) % this.burstLights.length;
    slot.light.position.copy(pos);
    slot.light.color.setHex(colorHex);
    slot.light.intensity = 6.5;
    slot.life = slot.maxLife;
  }

  _explodeRocket(rocket) {
    const { pos, palette, burstType, scale } = rocket;
    const primaryColor = palette[0];
    this._triggerBurstLight(pos, primaryColor);

    // Bright central flash core
    for (let i = 0; i < 16; i++) {
      const dir = new THREE.Vector3(
        Math.random() - 0.5,
        Math.random() - 0.5,
        Math.random() - 0.5
      ).normalize();
      const spd = (0.2 + Math.random() * 0.6) * scale;
      this._spawnParticle({
        x: pos.x,
        y: pos.y,
        z: pos.z,
        vx: dir.x * spd,
        vy: dir.y * spd,
        vz: dir.z * spd,
        colorHex: 0xffffff,
        size: 0.36 * scale,
        maxAge: 0.25 + Math.random() * 0.15,
        drag: 0.9,
        gravity: 0.3,
      });
    }

    if (burstType === 'willow') {
      const count = 105;
      for (let i = 0; i < count; i++) {
        const theta = Math.random() * Math.PI * 2;
        const phi = Math.acos(2 * Math.random() - 1);
        const spd = (1.3 + Math.random() * 1.45) * scale;
        this._spawnParticle({
          x: pos.x,
          y: pos.y,
          z: pos.z,
          vx: Math.sin(phi) * Math.cos(theta) * spd,
          vy: Math.cos(phi) * spd + 0.35 * scale,
          vz: Math.sin(phi) * Math.sin(theta) * spd,
          colorHex: i % 4 === 0 ? 0xfff3b0 : 0xffcb47,
          size: (0.18 + Math.random() * 0.14) * scale,
          maxAge: 1.55 + Math.random() * 0.75,
          drag: 0.965,
          gravity: 2.35,
          twinkle: 1,
        });
      }
      return;
    }

    if (burstType === 'double-ring') {
      const tiltX = (Math.random() - 0.5) * 1.1;
      const tiltZ = (Math.random() - 0.5) * 1.1;
      const euler = new THREE.Euler(tiltX, 0, tiltZ);
      const rings = [
        { count: 60, speed: 2.1 * scale, color: palette[0] },
        { count: 42, speed: 1.25 * scale, color: palette[1 % palette.length] },
      ];
      for (const ring of rings) {
        for (let i = 0; i < ring.count; i++) {
          const a = (i / ring.count) * Math.PI * 2;
          const v = new THREE.Vector3(Math.cos(a), 0, Math.sin(a))
            .applyEuler(euler)
            .multiplyScalar(ring.speed * (0.94 + Math.random() * 0.12));
          this._spawnParticle({
            x: pos.x,
            y: pos.y,
            z: pos.z,
            vx: v.x,
            vy: v.y,
            vz: v.z,
            colorHex: ring.color,
            size: 0.24 * scale,
            maxAge: 1.15 + Math.random() * 0.35,
            drag: 0.96,
            gravity: 1.15,
            twinkle: 0.7,
          });
        }
      }
      return;
    }

    if (burstType === 'starburst') {
      const points = 5;
      const perEdge = 15;
      const rotZ = Math.random() * Math.PI;
      for (let p = 0; p < points * 2; p++) {
        const a1 = (p / (points * 2)) * Math.PI * 2 + rotZ;
        const a2 = ((p + 1) / (points * 2)) * Math.PI * 2 + rotZ;
        const r1 = p % 2 === 0 ? 2.25 : 0.95;
        const r2 = (p + 1) % 2 === 0 ? 2.25 : 0.95;
        for (let k = 0; k < perEdge; k++) {
          const t = k / perEdge;
          const vx = (Math.cos(a1) * r1 * (1 - t) + Math.cos(a2) * r2 * t) * scale;
          const vy = (Math.sin(a1) * r1 * (1 - t) + Math.sin(a2) * r2 * t) * scale;
          const vz = (Math.random() - 0.5) * 0.35 * scale;
          this._spawnParticle({
            x: pos.x,
            y: pos.y,
            z: pos.z,
            vx,
            vy,
            vz,
            colorHex: palette[p % palette.length],
            size: 0.22 * scale,
            maxAge: 1.15 + Math.random() * 0.4,
            drag: 0.962,
            gravity: 1.0,
            twinkle: 1,
          });
        }
      }
      return;
    }

    // Chrysanthemum or Confetti Glitter
    const isConfetti = burstType === 'confetti';
    const count = isConfetti ? 115 : 105;
    for (let i = 0; i < count; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const spd = (isConfetti ? 0.8 + Math.random() * 2.1 : 1.7 + Math.random() * 0.95) * scale;
      const colorHex = palette[i % palette.length];
      this._spawnParticle({
        x: pos.x,
        y: pos.y,
        z: pos.z,
        vx: Math.sin(phi) * Math.cos(theta) * spd,
        vy: Math.cos(phi) * spd,
        vz: Math.sin(phi) * Math.sin(theta) * spd,
        colorHex,
        size: (isConfetti ? 0.22 + Math.random() * 0.16 : 0.2 + Math.random() * 0.1) * scale,
        maxAge: (isConfetti ? 1.3 : 1.05) + Math.random() * 0.55,
        drag: isConfetti ? 0.945 : 0.964,
        gravity: isConfetti ? 1.5 : 1.65,
        twinkle: isConfetti ? 1 : 0.5,
      });
    }
  }

  update(dt, elapsed) {
    const safeDt = Math.min(dt, 0.05);

    // Update ascending rockets
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      r.age += safeDt;
      r.vel.y -= 1.4 * safeDt;
      r.pos.addScaledVector(r.vel, safeDt);

      // Spawn glowing comet tail particles
      r.trailAccum += safeDt;
      while (r.trailAccum > 0.012) {
        r.trailAccum -= 0.012;
        this._spawnParticle({
          x: r.pos.x + (Math.random() - 0.5) * 0.03,
          y: r.pos.y + (Math.random() - 0.5) * 0.03,
          z: r.pos.z + (Math.random() - 0.5) * 0.03,
          vx: (Math.random() - 0.5) * 0.22,
          vy: -0.35 + (Math.random() - 0.5) * 0.2,
          vz: (Math.random() - 0.5) * 0.22,
          colorHex: r.palette[0],
          size: 0.18 * r.scale,
          maxAge: 0.26 + Math.random() * 0.16,
          drag: 0.92,
          gravity: 0.9,
          twinkle: 0.6,
        });
      }

      if (r.age >= r.flightTime) {
        this._explodeRocket(r);
        this.rockets.splice(i, 1);
      }
    }

    // Update burst lights
    for (const slot of this.burstLights) {
      if (slot.life > 0) {
        slot.life = Math.max(0, slot.life - safeDt);
        const t = slot.life / slot.maxLife;
        slot.light.intensity = t * t * 6.5;
      }
    }

    // Update particle simulation
    for (let i = 0; i < MAX_PARTICLES; i++) {
      if (!this.active[i]) continue;

      this.age[i] += safeDt;
      if (this.age[i] >= this.maxAge[i]) {
        this.active[i] = 0;
        this.alphas[i] = 0;
        this.sizes[i] = 0;
        continue;
      }

      const d = Math.max(0.84, 1 - (1 - this.drag[i]) * safeDt * 60);
      this.vx[i] *= d;
      this.vy[i] = this.vy[i] * d - this.gravity[i] * safeDt;
      this.vz[i] *= d;

      const i3 = i * 3;
      this.positions[i3] += this.vx[i] * safeDt;
      this.positions[i3 + 1] += this.vy[i] * safeDt;
      this.positions[i3 + 2] += this.vz[i] * safeDt;

      const lifeT = this.age[i] / this.maxAge[i];
      let alpha = 1 - lifeT * lifeT;
      if (this.twinkle[i] > 0 && lifeT > 0.35) {
        const flicker = 0.55 + 0.45 * Math.sin(elapsed * 32 + i * 7.13);
        alpha *= THREE.MathUtils.lerp(1, flicker, this.twinkle[i]);
      }

      this.alphas[i] = Math.max(0, alpha);
      this.sizes[i] = this.baseSize[i] * (1 - lifeT * 0.45);
    }

    const geo = this.points.geometry;
    geo.attributes.position.needsUpdate = true;
    geo.attributes.color.needsUpdate = true;
    geo.attributes.aSize.needsUpdate = true;
    geo.attributes.aAlpha.needsUpdate = true;
  }
}
