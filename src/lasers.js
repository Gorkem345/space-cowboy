import * as THREE from 'three/webgpu';
import { segmentSphereIntersect } from './collision.js';

export function createWeaponAndParticles(scene) {
  // ---- Laser bolts (G4) ----
  const boltGeo = new THREE.CylinderGeometry(0.14, 0.14, 5.5, 8);
  boltGeo.rotateX(Math.PI / 2); // align along Z
  const boltMat = new THREE.MeshBasicNodeMaterial({
    color: new THREE.Color(2.4, 1.55, 0.35), // HDR brightness > 1.0 triggers bloom
  });

  const bolts = [];
  const boltSpeed = 360; // fast bolt -> requires segment-sphere collision test!
  const fireCooldown = 0.18; // seconds between shots
  let cooldownTimer = 0;
  let barrelToggle = 0;

  // ---- Explosion debris particles (Section 3.3: Particle Effects) ----
  const MAX_PARTICLES = 320;
  const partGeo = new THREE.OctahedronGeometry(0.55, 0);
  const partMat = new THREE.MeshBasicNodeMaterial({ color: 0xffffff });
  const partMesh = new THREE.InstancedMesh(partGeo, partMat, MAX_PARTICLES);
  partMesh.name = 'ExplosionParticles';
  partMesh.frustumCulled = false;
  scene.add(partMesh);

  const particles = [];
  for (let i = 0; i < MAX_PARTICLES; i++) {
    particles.push({
      alive: false,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      rot: new THREE.Vector3(),
      scale: 1,
      age: 0,
      life: 1,
    });
  }

  // ---- Expanding flash spheres on hit ----
  const flashGeo = new THREE.SphereGeometry(1, 14, 10);
  const flashes = [];

  const dummyMat = new THREE.Matrix4();
  const dummyQuat = new THREE.Quaternion();
  const dummyEuler = new THREE.Euler();
  const dummyScale = new THREE.Vector3();
  const zeroScale = new THREE.Vector3(0, 0, 0);
  const pColor = new THREE.Color();

  // Initialize particle matrices to hidden
  for (let i = 0; i < MAX_PARTICLES; i++) {
    dummyMat.compose(particles[i].pos, dummyQuat, zeroScale);
    partMesh.setMatrixAt(i, dummyMat);
    partMesh.setColorAt(i, pColor.setHex(0xffaa33));
  }
  partMesh.instanceMatrix.needsUpdate = true;
  if (partMesh.instanceColor) partMesh.instanceColor.needsUpdate = true;

  function spawnExplosion(position, radius = 5) {
    // 1. Expanding flash sphere
    const fMat = new THREE.MeshBasicNodeMaterial({
      color: 0xffd27a,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const fMesh = new THREE.Mesh(flashGeo, fMat);
    fMesh.position.copy(position);
    fMesh.scale.setScalar(radius * 0.5);
    scene.add(fMesh);
    flashes.push({ mesh: fMesh, mat: fMat, age: 0, life: 0.32, maxScale: radius * 2.2 });

    // 2. Burst of 24 debris & spark particles
    let spawned = 0;
    for (let i = 0; i < MAX_PARTICLES && spawned < 24; i++) {
      const p = particles[i];
      if (p.alive) continue;
      p.alive = true;
      p.age = 0;
      p.life = 0.45 + Math.random() * 0.55;
      p.pos.copy(position);

      // Random spherical velocity
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      const spd = (18 + Math.random() * 48) * (0.6 + radius * 0.08);
      p.vel.set(
        Math.sin(phi) * Math.cos(theta) * spd,
        Math.sin(phi) * Math.sin(theta) * spd,
        Math.cos(phi) * spd
      );
      p.rot.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      p.scale = (0.5 + Math.random() * 1.1) * Math.min(2.2, radius * 0.2);

      // Mix of fiery sparks and hot rock fragments
      pColor.setHex(spawned % 3 === 0 ? 0xffef99 : (spawned % 3 === 1 ? 0xff7b29 : 0xb86239));
      partMesh.setColorAt(i, pColor);
      spawned++;
    }
    if (partMesh.instanceColor) partMesh.instanceColor.needsUpdate = true;
  }

  function tryFire(ship) {
    if (cooldownTimer > 0) return;
    cooldownTimer = fireCooldown;

    // Alternate left & right revolver barrels in world space
    const localOff = ship.gunOffsets[barrelToggle % ship.gunOffsets.length];
    barrelToggle++;

    const worldPos = localOff.clone().applyMatrix4(ship.root.matrixWorld);
    const mesh = new THREE.Mesh(boltGeo, boltMat);
    mesh.position.copy(worldPos);
    scene.add(mesh);

    bolts.push({
      mesh,
      prevPos: worldPos.clone(),
      pos: worldPos.clone(),
      age: 0,
      maxAge: 2.2,
    });
  }

  function update(dt, keys, ship, asteroids, onAsteroidHit) {
    if (dt === 0) return;

    cooldownTimer = Math.max(0, cooldownTimer - dt);
    if (keys.Space) tryFire(ship);

    // Move bolts and run segment-sphere collision against all living asteroids
    for (let i = bolts.length - 1; i >= 0; i--) {
      const b = bolts[i];
      b.prevPos.copy(b.pos);
      b.pos.z -= boltSpeed * dt;
      b.mesh.position.copy(b.pos);
      b.age += dt;

      let hit = false;
      for (let j = 0; j < asteroids.items.length; j++) {
        const a = asteroids.items[j];
        if (!a.alive) continue;
        // Quick Z-range rejection before exact segment-sphere test
        if (Math.abs(a.pos.z - b.pos.z) > a.radius + boltSpeed * dt + 5) continue;

        if (segmentSphereIntersect(b.prevPos, b.pos, a.pos, a.radius)) {
          asteroids.destroy(j);
          spawnExplosion(a.pos, a.radius);
          if (onAsteroidHit) onAsteroidHit(a);
          hit = true;
          break;
        }
      }

      if (hit || b.age >= b.maxAge) {
        scene.remove(b.mesh);
        bolts.splice(i, 1);
      }
    }

    // Update explosion flash spheres
    for (let i = flashes.length - 1; i >= 0; i--) {
      const f = flashes[i];
      f.age += dt;
      const t = f.age / f.life;
      if (t >= 1) {
        scene.remove(f.mesh);
        f.mat.dispose();
        flashes.splice(i, 1);
      } else {
        f.mesh.scale.setScalar(THREE.MathUtils.lerp(0.6, f.maxScale, t));
        f.mat.opacity = (1 - t) * 0.9;
      }
    }

    // Update explosion debris particles
    let dirty = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = particles[i];
      if (!p.alive) continue;
      dirty = true;
      p.age += dt;
      if (p.age >= p.life) {
        p.alive = false;
        dummyMat.compose(p.pos, dummyQuat, zeroScale);
        partMesh.setMatrixAt(i, dummyMat);
        continue;
      }
      p.pos.addScaledVector(p.vel, dt);
      p.rot.x += 5 * dt;
      p.rot.y += 4 * dt;
      const s = p.scale * (1 - p.age / p.life);
      dummyEuler.set(p.rot.x, p.rot.y, p.rot.z);
      dummyQuat.setFromEuler(dummyEuler);
      dummyMat.compose(p.pos, dummyQuat, dummyScale.set(s, s, s));
      partMesh.setMatrixAt(i, dummyMat);
    }
    if (dirty) partMesh.instanceMatrix.needsUpdate = true;
  }

  function reset() {
    for (const b of bolts) scene.remove(b.mesh);
    bolts.length = 0;
    for (const f of flashes) { scene.remove(f.mesh); f.mat.dispose(); }
    flashes.length = 0;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      particles[i].alive = false;
      dummyMat.compose(particles[i].pos, dummyQuat, zeroScale);
      partMesh.setMatrixAt(i, dummyMat);
    }
    partMesh.instanceMatrix.needsUpdate = true;
    cooldownTimer = 0;
  }

  return { update, spawnExplosion, reset };
}