import * as THREE from 'three/webgpu';
import {
  positionLocal, normalize, atan, asin, clamp, fract,
  dFdx, dFdy, select, vec2, float, texture
} from 'three/tsl';
import { makePlanetTexture } from './textures.js';

export function createPlanet(position, radius) {
  const planetTex = makePlanetTexture(1024, 512);

  // T2: Spherical UV mapping computed from object-space position in TSL
  const p = normalize(positionLocal);
  const twoPi = float(Math.PI * 2);
  const pi = float(Math.PI);

  // Primary u wraps at -X (atan jumps from +pi to -pi)
  const u1 = atan(p.z, p.x).div(twoPi).add(0.5);
  // Shifted u wraps at +X, so it is continuous across the -X seam
  const u2 = fract(u1.add(0.5));
  const v  = asin(clamp(p.y, -1.0, 1.0)).div(pi).add(0.5);

  // Seam fix: pick the smaller screen-space derivative so mip level selection never spikes at the seam
  const dux1 = dFdx(u1), dux2 = dFdx(u2);
  const duy1 = dFdy(u1), duy2 = dFdy(u2);
  const dux = select(dux1.abs().lessThan(dux2.abs()), dux1, dux2);
  const duy = select(duy1.abs().lessThan(duy2.abs()), duy1, duy2);

  const ddx = vec2(dux, dFdx(v));
  const ddy = vec2(duy, dFdy(v));

  const mat = new THREE.MeshStandardNodeMaterial({
    roughness: 0.88,
    metalness: 0.05,
  });
  // Sample with explicit gradients -> mipmaps work cleanly everywhere with zero seam artifact
  mat.colorNode = texture(planetTex, vec2(u1, v)).grad(ddx, ddy);

  const mesh = new THREE.Mesh(new THREE.SphereGeometry(radius, 96, 48), mat);
  mesh.position.copy(position);
  mesh.name = 'TargetPlanet';

  return {
    mesh,
    position: mesh.position,
    radius,
    update(dt) {
      // Object-space spherical UVs keep the surface locked to the sphere as it spins
      mesh.rotation.y += 0.06 * dt;
    },
  };
}