import * as THREE from 'three/webgpu';
import { rng, noise3, makeAsteroidTextures } from './textures.js';

/**
 * Builds a craggy rock geometry by displacing an Icosahedron along vertex normals
 * using seamless 3D noise (vertices sharing a position get identical displacement).
 */
function makeRockGeometry() {
  const geo = new THREE.IcosahedronGeometry(1.0, 2);
  const pos = geo.attributes.position;
  const n = noise3(4051);
  const v = new THREE.Vector3();

  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    const dir = v.clone().normalize();
    const disp = 0.78 + 0.38 * n(dir.x * 2.2 + 3, dir.y * 2.2 + 5, dir.z * 2.2 + 7);
    v.copy(dir).multiplyScalar(disp);
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

export function createAsteroidField(count = 120, planetZ = -4500) {
  const { map, normalMap } = makeAsteroidTextures(512);
  const geo = makeRockGeometry();

  // T1 + T4 + T5: sRGB color map, linear normal map, mipmaps enabled
  // Base color is white so per-instance colors tint each asteroid cleanly
  const mat = new THREE.MeshStandardNodeMaterial({
    color: 0xffffff,
    map,
    normalMap,
    normalScale: new THREE.Vector2(1.4, 1.4),
    roughness: 0.9,
    metalness: 0.08,
  });

  // Section 3.3: Instancing — entire asteroid belt in one draw call
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.name = 'AsteroidField';
  mesh.frustumCulled = false;

  const items = [];
  const dummyMat = new THREE.Matrix4();
  const dummyQuat = new THREE.Quaternion();
  const dummyEuler = new THREE.Euler();
  const zeroScale = new THREE.Vector3(0, 0, 0);
  const color = new THREE.Color();

  // Frontier rock palette: sandstone, rust iron, slate, ochre, dark basalt
  const palette = [0xc99674, 0xa86b4c, 0x8f8278, 0xd4a97a, 0x7a6054, 0xb87b56];

  let speedScale = 1.0;

  function setSpeedScale(val) {
    speedScale = val;
  }

  function populate() {
    const R = rng(2026);
    items.length = 0;

    for (let i = 0; i < count; i++) {
      // Spread along the route from z = -140 to planetZ + 420
      const frac = (i + R() * 0.85) / count;
      const z = -140 + frac * (planetZ + 560);

      // Keep ~35% near the central corridor so the player must shoot or dodge
      const corridor = i % 3 === 0 ? 45 : 135;
      const x = (R() - 0.5) * 2 * corridor;
      const y = (R() - 0.5) * 2 * (corridor * 0.68);

      // Non-uniform scale so no two asteroids share the same silhouette
      const baseScale = 3.2 + R() * 8.5;
      const sx = baseScale * (0.78 + R() * 0.44);
      const sy = baseScale * (0.78 + R() * 0.44);
      const sz = baseScale * (0.78 + R() * 0.44);
      // Bounding sphere radius covers the displaced rock (max displacement ~1.16)
      const radius = Math.max(sx, sy, sz) * 1.05;

      // ~45% of asteroids drift across the flight path
      const drifts = R() < 0.45;
      const driftVel = drifts
        ? new THREE.Vector3((R() - 0.5) * 16, (R() - 0.5) * 10, (R() - 0.5) * 4)
        : new THREE.Vector3();

      const item = {
        index: i,
        alive: true,
        pos: new THREE.Vector3(x, y, z),
        scale: new THREE.Vector3(sx, sy, sz),
        radius,
        rot: new THREE.Vector3(R() * Math.PI * 2, R() * Math.PI * 2, R() * Math.PI * 2),
        rotVel: new THREE.Vector3((R() - 0.5) * 1.4, (R() - 0.5) * 1.4, (R() - 0.5) * 1.4),
        driftVel,
      };
      items.push(item);

      // Per-instance color variation
      const baseHex = palette[Math.floor(R() * palette.length)];
      color.setHex(baseHex).offsetHSL((R() - 0.5) * 0.04, (R() - 0.5) * 0.1, (R() - 0.5) * 0.12);
      mesh.setColorAt(i, color);
    }

    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    syncMatrices();
  }

  function syncMatrices() {
    for (let i = 0; i < items.length; i++) {
      const a = items[i];
      if (!a.alive) {
        dummyMat.compose(a.pos, dummyQuat, zeroScale);
      } else {
        dummyEuler.set(a.rot.x, a.rot.y, a.rot.z);
        dummyQuat.setFromEuler(dummyEuler);
        dummyMat.compose(a.pos, dummyQuat, a.scale);
      }
      mesh.setMatrixAt(i, dummyMat);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }

  function update(dt) {
    const scaledDt = dt * speedScale;
    if (scaledDt === 0) return;
    for (let i = 0; i < items.length; i++) {
      const a = items[i];
      if (!a.alive) continue;

      // Tumble
      a.rot.x += a.rotVel.x * scaledDt;
      a.rot.y += a.rotVel.y * scaledDt;
      a.rot.z += a.rotVel.z * scaledDt;

      // Drift and bounce softly inside the canyon corridor
      if (a.driftVel.lengthSq() > 0) {
        a.pos.addScaledVector(a.driftVel, scaledDt);
        if (Math.abs(a.pos.x) > 155) a.driftVel.x *= -1;
        if (Math.abs(a.pos.y) > 105) a.driftVel.y *= -1;
      }
    }
    syncMatrices();
  }

  function destroy(index) {
    const a = items[index];
    if (!a || !a.alive) return;
    a.alive = false;
    dummyMat.compose(a.pos, dummyQuat, zeroScale);
    mesh.setMatrixAt(index, dummyMat);
    mesh.instanceMatrix.needsUpdate = true;
  }

  populate();

  return { mesh, items, update, destroy, reset: populate, setSpeedScale };
}