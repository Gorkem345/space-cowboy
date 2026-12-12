import * as THREE from 'three/webgpu';

// Reusable scratch vectors to avoid per-frame allocations
const _ab = new THREE.Vector3();
const _ac = new THREE.Vector3();
const _closest = new THREE.Vector3();

/**
 * Sphere-sphere intersection test (G5 & G2).
 * Returns true when |c1 - c2| < r1 + r2 (compared squared to skip sqrt).
 */
export function sphereSphereIntersect(c1, r1, c2, r2) {
  const sum = r1 + r2;
  return c1.distanceToSquared(c2) < sum * sum;
}

/**
 * Segment-sphere intersection test for fast laser bolts (G4).
 * Tests the line segment from p0 (previous frame) to p1 (current frame)
 * against a sphere at `center` with `radius`.
 * Projects (center - p0) onto (p1 - p0), clamps t to [0, 1], and checks
 * whether the closest point on the segment lies inside the sphere.
 */
export function segmentSphereIntersect(p0, p1, center, radius) {
  _ab.subVectors(p1, p0);
  _ac.subVectors(center, p0);

  const abLenSq = _ab.lengthSq();
  let t = 0;
  if (abLenSq > 1e-8) {
    t = THREE.MathUtils.clamp(_ac.dot(_ab) / abLenSq, 0, 1);
  }

  _closest.copy(p0).addScaledVector(_ab, t);
  return _closest.distanceToSquared(center) <= radius * radius;
}

/**
 * Sphere vs. Axis-Aligned Bounding Box (AABB) intersection test.
 * Clamps the sphere center to the box extents and checks squared distance < r^2.
 */
export function sphereAABBIntersect(center, radius, minX, maxX, minY, maxY, minZ, maxZ) {
  const cx = THREE.MathUtils.clamp(center.x, minX, maxX);
  const cy = THREE.MathUtils.clamp(center.y, minY, maxY);
  const cz = THREE.MathUtils.clamp(center.z, minZ, maxZ);

  const dx = center.x - cx;
  const dy = center.y - cy;
  const dz = center.z - cz;
  return (dx * dx + dy * dy + dz * dz) < (radius * radius);
}