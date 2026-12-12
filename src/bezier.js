import * as THREE from 'three/webgpu';

/**
 * Cubic Bézier curve evaluated in Bernstein polynomial form:
 *   B(t)  = (1-t)^3 P0 + 3(1-t)^2 t P1 + 3(1-t) t^2 P2 + t^3 P3
 *   B'(t) = 3(1-t)^2 (P1-P0) + 6(1-t) t (P2-P1) + 3 t^2 (P3-P2)
 */
export class CubicBezier {
  constructor(p0, p1, p2, p3) {
    this.p0 = p0.clone();
    this.p1 = p1.clone();
    this.p2 = p2.clone();
    this.p3 = p3.clone();
  }

  /** Evaluates position B(t) for t in [0, 1]. */
  point(t, out = new THREE.Vector3()) {
    const u = 1 - t;
    const b0 = u * u * u;
    const b1 = 3 * u * u * t;
    const b2 = 3 * u * t * t;
    const b3 = t * t * t;

    return out.set(
      b0 * this.p0.x + b1 * this.p1.x + b2 * this.p2.x + b3 * this.p3.x,
      b0 * this.p0.y + b1 * this.p1.y + b2 * this.p2.y + b3 * this.p3.y,
      b0 * this.p0.z + b1 * this.p1.z + b2 * this.p2.z + b3 * this.p3.z
    );
  }

  /** Evaluates parametric derivative B'(t). World velocity is B'(t) / duration. */
  derivative(t, out = new THREE.Vector3()) {
    const u = 1 - t;
    const d0 = 3 * u * u;
    const d1 = 6 * u * t;
    const d2 = 3 * t * t;

    return out.set(
      d0 * (this.p1.x - this.p0.x) + d1 * (this.p2.x - this.p1.x) + d2 * (this.p3.x - this.p2.x),
      d0 * (this.p1.y - this.p0.y) + d1 * (this.p2.y - this.p1.y) + d2 * (this.p3.y - this.p2.y),
      d0 * (this.p1.z - this.p0.z) + d1 * (this.p2.z - this.p1.z) + d2 * (this.p3.z - this.p2.z)
    );
  }

  /**
   * Builds a C1-continuous cubic Bézier curve from current position/velocity (p0, v0)
   * to target position/velocity (p3, v3) over `duration` seconds:
   *   P1 = P0 + v0 * (T / 3)
   *   P2 = P3 - v3 * (T / 3)
   */
  static fromEndpoints(p0, v0, p3, v3, duration) {
    const p1 = p0.clone().addScaledVector(v0, duration / 3);
    const p2 = p3.clone().addScaledVector(v3, -duration / 3);
    return new CubicBezier(p0, p1, p2, p3);
  }
}

/**
 * Piecewise cubic Bézier path with C1-continuous joints in time:
 * At the joint between segment A (duration Ta) and segment B (duration Tb):
 *   B.p0 = A.p3
 *   B.p1 = A.p3 + (Tb / Ta) * (A.p3 - A.p2)
 */
export class PiecewiseBezier {
  constructor(segments) {
    this.segments = segments; // Array of { curve: CubicBezier, duration: number }
    this.segIndex = 0;
    this.t = 0;
    this.done = false;
  }

  reset() {
    this.segIndex = 0;
    this.t = 0;
    this.done = false;
  }

  advance(dt) {
    if (this.done) return;
    let remaining = dt;
    while (remaining > 0 && !this.done) {
      const seg = this.segments[this.segIndex];
      const dtSeg = remaining / seg.duration;
      if (this.t + dtSeg >= 1) {
        const used = (1 - this.t) * seg.duration;
        remaining -= used;
        this.segIndex++;
        if (this.segIndex >= this.segments.length) {
          this.segIndex = this.segments.length - 1;
          this.t = 1;
          this.done = true;
        } else {
          this.t = 0;
        }
      } else {
        this.t += dtSeg;
        remaining = 0;
      }
    }
  }

  point(out = new THREE.Vector3()) {
    return this.segments[this.segIndex].curve.point(this.t, out);
  }

  velocity(out = new THREE.Vector3()) {
    const seg = this.segments[this.segIndex];
    return seg.curve.derivative(this.t, out).divideScalar(seg.duration);
  }

  /** Helper that enforces C1 time-continuity at every joint between consecutive segments. */
  static makeC1(rawSegments) {
    const out = [];
    for (let i = 0; i < rawSegments.length; i++) {
      const { p0, p1, p2, p3, duration } = rawSegments[i];
      if (i === 0) {
        out.push({ curve: new CubicBezier(p0, p1, p2, p3), duration });
      } else {
        const prev = out[i - 1];
        const prevEnd = prev.curve.p3;
        const prevHandle = prevEnd.clone().sub(prev.curve.p2);
        const c1P0 = prevEnd.clone();
        const c1P1 = c1P0.clone().addScaledVector(prevHandle, duration / prev.duration);
        out.push({ curve: new CubicBezier(c1P0, c1P1, p2, p3), duration });
      }
    }
    return new PiecewiseBezier(out);
  }
}