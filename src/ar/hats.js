import * as THREE from 'three';

export const HAT_STYLES = [
  { id: 'party-cone', label: 'Party Cone', icon: '🎉' },
  { id: 'top-hat', label: 'Top Hat', icon: '🎩' },
  { id: 'crown-2027', label: '2027 Crown', icon: '👑' },
  { id: 'none', label: 'Hats Off', icon: '🚫' },
];

function createPartyConeTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  // Midnight royal navy base
  const grad = ctx.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, '#16285a');
  grad.addColorStop(1, '#09122e');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 512);

  // Diagonal champagne gold festive stripes
  ctx.fillStyle = '#f5c84c';
  for (let i = -512; i < 1024; i += 64) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 24, 0);
    ctx.lineTo(i + 24 + 260, 512);
    ctx.lineTo(i + 260, 512);
    ctx.closePath();
    ctx.fill();
  }

  // Subtle glitter dots
  for (let i = 0; i < 320; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const r = 1 + Math.random() * 2.5;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.9)' : 'rgba(255,224,130,0.85)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function create2027BadgeTexture(bgColor = '#0c1633', textColor = '#ffe07d') {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  ctx.clearRect(0, 0, 512, 256);

  // Pill plaque
  ctx.fillStyle = bgColor;
  ctx.strokeStyle = '#ffd55a';
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.roundRect(18, 22, 476, 212, 46);
  ctx.fill();
  ctx.stroke();

  // Inner shimmer line
  ctx.strokeStyle = 'rgba(255, 245, 200, 0.55)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(34, 38, 444, 180, 34);
  ctx.stroke();

  // Bold 2027 text
  ctx.font = '900 132px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.shadowColor = 'rgba(255, 210, 80, 0.85)';
  ctx.shadowBlur = 18;
  ctx.fillStyle = textColor;
  ctx.fillText('2027', 256, 134);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

let sharedResources = null;

function getSharedResources() {
  if (sharedResources) return sharedResources;

  const goldMat = new THREE.MeshStandardMaterial({
    color: 0xffd257,
    metalness: 0.78,
    roughness: 0.22,
    emissive: 0x3b2600,
    emissiveIntensity: 0.35,
  });

  const brightGoldMat = new THREE.MeshStandardMaterial({
    color: 0xffe896,
    metalness: 0.85,
    roughness: 0.15,
    emissive: 0x6b4700,
    emissiveIntensity: 0.55,
  });

  const velvetBlackMat = new THREE.MeshStandardMaterial({
    color: 0x151828,
    metalness: 0.12,
    roughness: 0.82,
  });

  const coneMat = new THREE.MeshStandardMaterial({
    map: createPartyConeTexture(),
    metalness: 0.35,
    roughness: 0.38,
  });

  const badgeMat = new THREE.MeshStandardMaterial({
    map: create2027BadgeTexture('#0c1633', '#ffe48a'),
    transparent: true,
    metalness: 0.25,
    roughness: 0.25,
    emissive: 0x4a3300,
    emissiveIntensity: 0.45,
  });

  const crownBadgeMat = new THREE.MeshStandardMaterial({
    map: create2027BadgeTexture('#2a1654', '#fff0a8'),
    transparent: true,
    metalness: 0.35,
    roughness: 0.2,
    emissive: 0x5c3e00,
    emissiveIntensity: 0.55,
  });

  sharedResources = {
    goldMat,
    brightGoldMat,
    velvetBlackMat,
    coneMat,
    badgeMat,
    crownBadgeMat,
  };
  return sharedResources;
}

function buildStarMesh(radius, material) {
  const shape = new THREE.Shape();
  const points = 5;
  for (let i = 0; i < points * 2; i++) {
    const r = i % 2 === 0 ? radius : radius * 0.44;
    const a = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: radius * 0.28,
    bevelEnabled: true,
    bevelThickness: radius * 0.08,
    bevelSize: radius * 0.06,
    bevelSegments: 2,
  });
  geo.center();
  return new THREE.Mesh(geo, material);
}

function createPartyConeMesh() {
  const res = getSharedResources();
  const group = new THREE.Group();

  // Main cone (base at y = 0, height = 1.45, radius = 0.62)
  const coneGeo = new THREE.ConeGeometry(0.62, 1.45, 36, 1, false);
  const cone = new THREE.Mesh(coneGeo, res.coneMat);
  cone.position.y = 0.725;
  group.add(cone);

  // Scalloped gold trim torus around base
  const brimGeo = new THREE.TorusGeometry(0.61, 0.085, 16, 40);
  const brim = new THREE.Mesh(brimGeo, res.goldMat);
  brim.rotation.x = Math.PI / 2;
  brim.position.y = 0.05;
  group.add(brim);

  // Tiny gold pearls around rim
  const pearlGeo = new THREE.SphereGeometry(0.055, 10, 10);
  const pearlCount = 12;
  for (let i = 0; i < pearlCount; i++) {
    const angle = (i / pearlCount) * Math.PI * 2;
    const pearl = new THREE.Mesh(pearlGeo, res.brightGoldMat);
    pearl.position.set(Math.cos(angle) * 0.65, 0.06, Math.sin(angle) * 0.65);
    group.add(pearl);
  }

  // Fluffy golden pompom cluster at the tip
  const pompom = new THREE.Group();
  pompom.position.y = 1.48;
  const pomCore = new THREE.Mesh(new THREE.IcosahedronGeometry(0.19, 1), res.brightGoldMat);
  pompom.add(pomCore);
  const tuftGeo = new THREE.SphereGeometry(0.09, 8, 8);
  for (let i = 0; i < 8; i++) {
    const phi = Math.acos(1 - (2 * (i + 0.5)) / 8);
    const theta = Math.PI * (1 + Math.sqrt(5)) * i;
    const tuft = new THREE.Mesh(tuftGeo, i % 2 === 0 ? res.goldMat : res.brightGoldMat);
    tuft.position.set(
      Math.sin(phi) * Math.cos(theta) * 0.14,
      Math.cos(phi) * 0.14,
      Math.sin(phi) * Math.sin(theta) * 0.14
    );
    pompom.add(tuft);
  }
  group.add(pompom);

  // Front "2027" badge plaque
  const badgeGeo = new THREE.PlaneGeometry(0.66, 0.33);
  const badge = new THREE.Mesh(badgeGeo, res.badgeMat);
  badge.position.set(0, 0.45, 0.48);
  badge.rotation.x = -0.38;
  group.add(badge);

  return group;
}

function createTopHatMesh() {
  const res = getSharedResources();
  const group = new THREE.Group();

  // Slightly curved wide brim using LatheGeometry
  const brimPoints = [
    new THREE.Vector2(0.45, 0.02),
    new THREE.Vector2(0.68, 0.01),
    new THREE.Vector2(0.88, 0.05),
    new THREE.Vector2(0.95, 0.09),
    new THREE.Vector2(0.92, 0.12),
    new THREE.Vector2(0.65, 0.06),
    new THREE.Vector2(0.45, 0.06),
  ];
  const brimGeo = new THREE.LatheGeometry(brimPoints, 40);
  const brim = new THREE.Mesh(brimGeo, res.velvetBlackMat);
  group.add(brim);

  // Slightly flared tall crown
  const crownGeo = new THREE.CylinderGeometry(0.63, 0.54, 1.08, 36);
  const crown = new THREE.Mesh(crownGeo, res.velvetBlackMat);
  crown.position.y = 0.58;
  group.add(crown);

  // Gold top rim piping
  const topRim = new THREE.Mesh(new THREE.TorusGeometry(0.625, 0.025, 10, 36), res.goldMat);
  topRim.rotation.x = Math.PI / 2;
  topRim.position.y = 1.11;
  group.add(topRim);

  // Gold satin band
  const bandGeo = new THREE.CylinderGeometry(0.57, 0.552, 0.22, 36);
  const band = new THREE.Mesh(bandGeo, res.goldMat);
  band.position.y = 0.2;
  group.add(band);

  // Front "2027" buckle badge
  const badgeGeo = new THREE.PlaneGeometry(0.56, 0.28);
  const badge = new THREE.Mesh(badgeGeo, res.badgeMat);
  badge.position.set(0, 0.23, 0.58);
  group.add(badge);

  // Festive golden star tucked on the right side
  const star = buildStarMesh(0.16, res.brightGoldMat);
  star.position.set(0.46, 0.44, 0.36);
  star.rotation.y = 0.55;
  star.rotation.z = -0.25;
  group.add(star);

  return group;
}

function create2027CrownMesh() {
  const res = getSharedResources();
  const group = new THREE.Group();

  // Base metallic gold circlet
  const bandGeo = new THREE.CylinderGeometry(0.66, 0.62, 0.24, 36, 1, true);
  const bandMat = res.goldMat.clone();
  bandMat.side = THREE.DoubleSide;
  const band = new THREE.Mesh(bandGeo, bandMat);
  band.position.y = 0.14;
  group.add(band);

  // Bottom and top gold rings
  const lowerRing = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.045, 12, 36), res.brightGoldMat);
  lowerRing.rotation.x = Math.PI / 2;
  lowerRing.position.y = 0.03;
  group.add(lowerRing);

  const upperRing = new THREE.Mesh(new THREE.TorusGeometry(0.66, 0.04, 12, 36), res.brightGoldMat);
  upperRing.rotation.x = Math.PI / 2;
  upperRing.position.y = 0.26;
  group.add(upperRing);

  // 7 royal spires around the crown with glowing star tips
  const spireCount = 7;
  for (let i = 0; i < spireCount; i++) {
    const angle = (i / spireCount) * Math.PI * 2 - Math.PI / 2;
    // Tallest spire in front
    const frontFactor = Math.max(0, Math.sin(angle));
    const spireHeight = 0.42 + frontFactor * 0.28;
    const spireGeo = new THREE.ConeGeometry(0.11, spireHeight, 8);
    const spire = new THREE.Mesh(spireGeo, res.goldMat);
    const rx = Math.cos(angle) * 0.64;
    const rz = Math.sin(angle) * 0.64;
    spire.position.set(rx, 0.25 + spireHeight / 2, rz);
    spire.rotation.z = -Math.cos(angle) * 0.14;
    spire.rotation.x = Math.sin(angle) * 0.14;
    group.add(spire);

    const tip = buildStarMesh(0.08 + frontFactor * 0.05, res.brightGoldMat);
    tip.position.set(rx * 1.06, 0.28 + spireHeight, rz * 1.06);
    tip.lookAt(rx * 2, 0.28 + spireHeight, rz * 2);
    group.add(tip);
  }

  // Prominent curved-look front "2027" centerpiece
  const badgeGeo = new THREE.PlaneGeometry(0.86, 0.43);
  const badge = new THREE.Mesh(badgeGeo, res.crownBadgeMat);
  badge.position.set(0, 0.56, 0.72);
  badge.rotation.x = -0.12;
  group.add(badge);

  return group;
}

function createHeadOccluder() {
  // Depth-only invisible head sphere that occludes the back rim of the hat
  // so it wraps around the user's/dog's head instead of floating in front of the face.
  const geo = new THREE.SphereGeometry(0.56, 20, 16);
  geo.scale(0.95, 1.05, 0.98);
  const mat = new THREE.MeshBasicMaterial({
    colorWrite: false,
    depthWrite: true,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(0, -0.34, -0.04);
  mesh.renderOrder = -1;
  return mesh;
}

function createBrimShadowRing() {
  // Soft dark contact shadow right under the hat brim to visually ground it on hair/fur
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(64, 64, 24, 64, 64, 62);
  grad.addColorStop(0.0, 'rgba(0, 0, 0, 0.42)');
  grad.addColorStop(0.65, 'rgba(0, 0, 0, 0.28)');
  grad.addColorStop(1.0, 'rgba(0, 0, 0, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);

  const tex = new THREE.CanvasTexture(canvas);
  const mat = new THREE.MeshBasicMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1.42, 1.42), mat);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = -0.01;
  return mesh;
}

function createHatVariant(styleId) {
  let hat = null;
  switch (styleId) {
    case 'party-cone':
      hat = createPartyConeMesh();
      break;
    case 'top-hat':
      hat = createTopHatMesh();
      break;
    case 'crown-2027':
      hat = create2027CrownMesh();
      break;
    default:
      return null;
  }

  // Slight natural backward tilt so hats perch on top of the head rather than dipping over eyes
  hat.rotation.x = -0.14;
  hat.add(createBrimShadowRing());

  const wrapper = new THREE.Group();
  wrapper.add(createHeadOccluder());
  wrapper.add(hat);
  return wrapper;
}

/**
 * Manages 3D hat instances across any number of tracked humans, dogs, and manual pins.
 */
export class HatManager {
  constructor(scene) {
    this.scene = scene;
    this.root = new THREE.Group();
    this.scene.add(this.root);

    this.styleIndex = 0;
    this.instances = new Map(); // id -> { holder, mesh, styleId, bounce, lastSeen, targetPos, targetQuat, targetScale }
  }

  get currentStyle() {
    return HAT_STYLES[this.styleIndex];
  }

  cycleStyle() {
    this.styleIndex = (this.styleIndex + 1) % HAT_STYLES.length;
    const styleId = this.currentStyle.id;
    // Rebuild existing meshes for the new style
    for (const entry of this.instances.values()) {
      this._setEntryStyle(entry, styleId);
    }
    return this.currentStyle;
  }

  _setEntryStyle(entry, styleId) {
    if (entry.styleId === styleId) return;
    if (entry.mesh) {
      entry.holder.remove(entry.mesh);
      entry.mesh = null;
    }
    entry.styleId = styleId;
    if (styleId !== 'none') {
      entry.mesh = createHatVariant(styleId);
      entry.holder.add(entry.mesh);
    }
  }

  triggerHeadBounce(targetId) {
    const entry = this.instances.get(targetId);
    if (entry) {
      entry.bounce = 1.0;
    }
  }

  /**
   * Syncs hat transforms with the latest tracked heads (humans, dogs, manual pins).
   * @param {Array<{id: string, kind: 'human'|'dog'|'pin', position: THREE.Vector3, quaternion: THREE.Quaternion, scale: number}>} targets
   * @param {number} dt
   * @param {number} elapsed
   */
  update(targets, dt, elapsed) {
    const activeIds = new Set();
    const styleId = this.currentStyle.id;

    for (const t of targets) {
      activeIds.add(t.id);
      let entry = this.instances.get(t.id);
      if (!entry) {
        const holder = new THREE.Group();
        holder.position.copy(t.position);
        holder.quaternion.copy(t.quaternion);
        holder.scale.setScalar(t.scale);
        this.root.add(holder);
        entry = {
          holder,
          mesh: null,
          styleId: null,
          bounce: 0.45,
          lastSeen: elapsed,
        };
        this._setEntryStyle(entry, styleId);
        this.instances.set(t.id, entry);
      } else {
        this._setEntryStyle(entry, styleId);
      }

      entry.lastSeen = elapsed;
      entry.holder.visible = styleId !== 'none';

      // Smoothly interpolate position/rotation/scale to remove any ML jitter
      const posAlpha = 1 - Math.exp(-18 * dt);
      const rotAlpha = 1 - Math.exp(-15 * dt);
      entry.holder.position.lerp(t.position, posAlpha);
      entry.holder.quaternion.slerp(t.quaternion, rotAlpha);

      const desiredScale = (t.kind === 'dog' ? t.scale * 0.72 : t.scale * 0.68);
      const curScale = entry.holder.scale.x;
      const nextScale = THREE.MathUtils.lerp(curScale, desiredScale, posAlpha);
      entry.holder.scale.setScalar(nextScale);

      // Festive gentle sparkle bob + launch pop bounce
      if (entry.mesh) {
        entry.bounce = Math.max(0, entry.bounce - dt * 2.8);
        const popY = Math.sin(entry.bounce * Math.PI) * 0.28;
        const idleBob = Math.sin(elapsed * 2.6 + t.id.length) * 0.025;
        entry.mesh.position.y = popY + idleBob;
        entry.mesh.rotation.y = Math.sin(elapsed * 1.4 + t.id.length) * 0.05;
      }
    }

    // Gracefully remove hats for heads that left the frame for > 0.35s
    for (const [id, entry] of this.instances.entries()) {
      if (!activeIds.has(id)) {
        if (elapsed - entry.lastSeen > 0.35) {
          this.root.remove(entry.holder);
          this.instances.delete(id);
        } else {
          // Fade scale down slightly during grace period
          entry.holder.scale.multiplyScalar(Math.max(0.85, 1 - dt * 3));
        }
      }
    }
  }
}
