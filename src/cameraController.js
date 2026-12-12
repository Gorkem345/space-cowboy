import * as THREE from 'three/webgpu';
import { CubicBezier, PiecewiseBezier } from './bezier.js';

// Local-frame camera anchors relative to the ship
const CHASE_POS_LOCAL    = new THREE.Vector3(0, 3.6, 12.0);
const CHASE_LOOK_LOCAL   = new THREE.Vector3(0, 0.5, -30.0);
const COCKPIT_POS_LOCAL  = new THREE.Vector3(0, 0.85, -1.05);
const COCKPIT_LOOK_LOCAL = new THREE.Vector3(0, 0.72, -45.0);

export class CameraController {
  constructor(camera, ship, domElement) {
    this.camera = camera;
    this.ship = ship;
    this.dom = domElement;

    // Active mode: 'intro' | 'chase' | 'cockpit' | 'transition' | 'god' | 'god_return'
    this.mode = 'intro';
    this.viewMode = 'chase'; // Target gameplay view: 'chase' or 'cockpit'

    // Current world-space state (for smooth C1 handoffs)
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.look = new THREE.Vector3();
    this.lookVel = new THREE.Vector3();

    // Chase Bézier curves (rebuilt periodically with C1 velocity continuity)
    this.chasePosCurve = null;
    this.chaseLookCurve = null;
    this.chaseT = 0;
    this.chaseDuration = 0.45;

    // Local-frame view-switch transition curves (S2c)
    this.transPosCurve = null;
    this.transLookCurve = null;
    this.transT = 0;
    this.transDuration = 0.75;
    this.transTargetView = 'cockpit';

    // Intro piecewise C1 Bézier fly-in (S2a, defined in ship-local frame)
    this.introPosPath = this._buildIntroPosPath();
    this.introLookPath = this._buildIntroLookPath();

    // God mode free camera state (S4)
    this.god = { yaw: 0, pitch: 0, dragging: false, lx: 0, ly: 0 };
    this.savedBeforeGod = null;
    this.godReturnPosCurve = null;
    this.godReturnLookCurve = null;
    this.godReturnT = 0;
    this.godReturnDuration = 1.1;

    this._bindMouse();
    this.startIntro();
  }

  /** Two-segment C1 piecewise Bézier intro swooping from front-right to behind the ship. */
  _buildIntroPosPath() {
    return PiecewiseBezier.makeC1([
      {
        p0: new THREE.Vector3(24, 10, -24),
        p1: new THREE.Vector3(22, 6, -8),
        p2: new THREE.Vector3(14, 4, 8),
        p3: new THREE.Vector3(7, 4.2, 14),
        duration: 1.8,
      },
      {
        // p0 and p1 are computed automatically by makeC1 for exact C1 continuity
        p0: new THREE.Vector3(),
        p1: new THREE.Vector3(),
        p2: new THREE.Vector3(2, 3.8, 13.5),
        p3: CHASE_POS_LOCAL.clone(),
        duration: 1.4,
      },
    ]);
  }

  _buildIntroLookPath() {
    return PiecewiseBezier.makeC1([
      {
        p0: new THREE.Vector3(0, 0, -2),
        p1: new THREE.Vector3(0, 0.2, -4),
        p2: new THREE.Vector3(0, 0.3, -10),
        p3: new THREE.Vector3(0, 0.4, -16),
        duration: 1.8,
      },
      {
        p0: new THREE.Vector3(),
        p1: new THREE.Vector3(),
        p2: new THREE.Vector3(0, 0.5, -24),
        p3: CHASE_LOOK_LOCAL.clone(),
        duration: 1.4,
      },
    ]);
  }

  _bindMouse() {
    this.dom.addEventListener('pointerdown', e => {
      if (this.mode !== 'god') return;
      this.god.dragging = true;
      this.god.lx = e.clientX;
      this.god.ly = e.clientY;
      this.dom.setPointerCapture(e.pointerId);
    });
    this.dom.addEventListener('pointermove', e => {
      if (this.mode !== 'god' || !this.god.dragging) return;
      const dx = e.clientX - this.god.lx;
      const dy = e.clientY - this.god.ly;
      this.god.lx = e.clientX;
      this.god.ly = e.clientY;
      this.god.yaw -= dx * 0.004;
      this.god.pitch = THREE.MathUtils.clamp(this.god.pitch - dy * 0.004, -1.5, 1.5);
    });
    this.dom.addEventListener('pointerup', () => {
      this.god.dragging = false;
    });
  }

  /** Converts a ship-local point to world space using the ship's current transform. */
  _localToWorld(localPt, out = new THREE.Vector3()) {
    this.ship.root.updateMatrixWorld();
    return out.copy(localPt).applyMatrix4(this.ship.root.matrixWorld);
  }

  /** Converts a world point into the ship's local frame. */
  _worldToLocal(worldPt, out = new THREE.Vector3()) {
    this.ship.root.updateMatrixWorld();
    const inv = this.ship.root.matrixWorld.clone().invert();
    return out.copy(worldPt).applyMatrix4(inv);
  }

  /** Desired world-space chase position & look target (no roll, follows ship translation). */
  _desiredChaseWorld() {
    const sp = this.ship.root.position;
    const wantPos = new THREE.Vector3(sp.x, sp.y + CHASE_POS_LOCAL.y, sp.z + CHASE_POS_LOCAL.z);
    const wantLook = new THREE.Vector3(sp.x, sp.y + CHASE_LOOK_LOCAL.y, sp.z + CHASE_LOOK_LOCAL.z);
    const shipVel = new THREE.Vector3(this.ship.state.vx, this.ship.state.vy, -this.ship.state.speed);
    return { wantPos, wantLook, shipVel };
  }

  /** Rebuilds chase Bézier curves using P1 = P0 + v * T / 3 for C1 continuity (S2b). */
  _rebuildChaseCurves() {
    const { wantPos, wantLook, shipVel } = this._desiredChaseWorld();
    this.chasePosCurve = CubicBezier.fromEndpoints(this.pos, this.vel, wantPos, shipVel, this.chaseDuration);
    this.chaseLookCurve = CubicBezier.fromEndpoints(this.look, this.lookVel, wantLook, shipVel, this.chaseDuration);
    this.chaseT = 0;
  }

  startIntro() {
    this.mode = 'intro';
    this.viewMode = 'chase';
    this.introPosPath.reset();
    this.introLookPath.reset();
    this._applyIntroSample();
  }

  _applyIntroSample() {
    const lp = this.introPosPath.point();
    const ll = this.introLookPath.point();
    this.pos.copy(this.ship.root.position).add(lp);
    this.look.copy(this.ship.root.position).add(ll);
    this.vel.copy(this.introPosPath.velocity());
    this.lookVel.copy(this.introLookPath.velocity());
    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.look);
  }

  /** Key C: Toggle between Chase and Cockpit views along a ship-local cubic Bézier curve (S2c). */
  toggleView() {
    if (this.mode === 'god' || this.mode === 'god_return' || this.mode === 'intro') return;

    const nextView = this.viewMode === 'chase' ? 'cockpit' : 'chase';
    const startPosLocal = this._worldToLocal(this.pos);
    const startLookLocal = this._worldToLocal(this.look);

    // Current local-frame velocity (for C1 continuity if interrupted mid-transition)
    let startVelLocal = new THREE.Vector3();
    let startLookVelLocal = new THREE.Vector3();
    if (this.mode === 'transition' && this.transPosCurve) {
      this.transPosCurve.derivative(this.transT, startVelLocal).divideScalar(this.transDuration);
      this.transLookCurve.derivative(this.transT, startLookVelLocal).divideScalar(this.transDuration);
    }

    const endPosLocal = nextView === 'cockpit' ? COCKPIT_POS_LOCAL : CHASE_POS_LOCAL;
    const endLookLocal = nextView === 'cockpit' ? COCKPIT_LOOK_LOCAL : CHASE_LOOK_LOCAL;
    const zero = new THREE.Vector3();

    this.transPosCurve = CubicBezier.fromEndpoints(startPosLocal, startVelLocal, endPosLocal, zero, this.transDuration);
    this.transLookCurve = CubicBezier.fromEndpoints(startLookLocal, startLookVelLocal, endLookLocal, zero, this.transDuration);
    this.transT = 0;
    this.transTargetView = nextView;
    this.viewMode = nextView;
    this.mode = 'transition';
  }

  /** Key G: Enter God Mode free camera, or fly back along a Bézier curve and resume (S4). */
  toggleGodMode() {
    if (this.mode === 'god') {
      // Fly back to saved game camera pose along a cubic Bézier curve
      const dir = new THREE.Vector3();
      this.camera.getWorldDirection(dir);
      const curPos = this.camera.position.clone();
      const curLook = curPos.clone().addScaledVector(dir, 20);
      const zero = new THREE.Vector3();

      this.godReturnPosCurve = CubicBezier.fromEndpoints(curPos, zero, this.savedBeforeGod.pos, zero, this.godReturnDuration);
      this.godReturnLookCurve = CubicBezier.fromEndpoints(curLook, zero, this.savedBeforeGod.look, zero, this.godReturnDuration);
      this.godReturnT = 0;
      this.mode = 'god_return';
      return;
    }

    if (this.mode === 'god_return') return; // let the return curve finish

    // Save current game camera pose and mode
    this.savedBeforeGod = {
      mode: this.mode,
      pos: this.pos.clone(),
      look: this.look.clone(),
      vel: this.vel.clone(),
      lookVel: this.lookVel.clone(),
    };

    const dir = new THREE.Vector3();
    this.camera.getWorldDirection(dir);
    this.god.yaw = Math.atan2(dir.x, dir.z);
    this.god.pitch = Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1));
    this.god.dragging = false;
    this.mode = 'god';
  }

  /** True when the game clock must be frozen (dt = 0). */
  isGameFrozen() {
    return this.mode === 'god' || this.mode === 'god_return';
  }

  /** Label for the status HUD. */
  getLabel() {
    if (this.mode === 'intro') return 'INTRO FLY-IN (Bézier C¹)';
    if (this.mode === 'chase') return 'CHASE CAM (Bézier)';
    if (this.mode === 'cockpit') return 'COCKPIT CAM';
    if (this.mode === 'transition') return 'VIEW SWITCH (Local Bézier)';
    if (this.mode === 'god') return 'GOD MODE · Drag: Look · WASD/QE: Fly · Shift: Fast · G: Return';
    if (this.mode === 'god_return') return 'RETURNING FROM GOD MODE (Bézier)';
    return '';
  }

  /**
   * Updates camera each frame.
   * `gameDt` is 0 while paused or in God mode; `realDt` always ticks so God mode stays interactive.
   */
  update(gameDt, realDt, keys) {
    // ---- God Mode free camera (S4) ----
    if (this.mode === 'god') {
      const { yaw, pitch } = this.god;
      const fwd = new THREE.Vector3(
        Math.sin(yaw) * Math.cos(pitch),
        Math.sin(pitch),
        Math.cos(yaw) * Math.cos(pitch)
      );
      const right = new THREE.Vector3(-Math.cos(yaw), 0, Math.sin(yaw));
      const speed = (keys.ShiftLeft || keys.ShiftRight ? 180 : 48) * realDt;

      const move = new THREE.Vector3();
      if (keys.KeyW) move.add(fwd);
      if (keys.KeyS) move.sub(fwd);
      if (keys.KeyD) move.add(right);
      if (keys.KeyA) move.sub(right);
      if (keys.KeyE) move.y += 1;
      if (keys.KeyQ) move.y -= 1;

      if (move.lengthSq() > 0) {
        move.normalize();
        this.camera.position.addScaledVector(move, speed);
      }
      this.camera.lookAt(this.camera.position.clone().add(fwd));
      return;
    }

    // ---- God Mode Bézier return (S4) ----
    if (this.mode === 'god_return') {
      this.godReturnT = Math.min(1, this.godReturnT + realDt / this.godReturnDuration);
      this.godReturnPosCurve.point(this.godReturnT, this.pos);
      this.godReturnLookCurve.point(this.godReturnT, this.look);
      this.camera.position.copy(this.pos);
      this.camera.lookAt(this.look);

      if (this.godReturnT >= 1) {
        this.mode = this.savedBeforeGod.mode;
        this.vel.copy(this.savedBeforeGod.vel);
        this.lookVel.copy(this.savedBeforeGod.lookVel);
        if (this.mode === 'chase') this._rebuildChaseCurves();
        this.savedBeforeGod = null;
      }
      return;
    }

    // If paused (P) or game over, hold camera still
    if (gameDt === 0) return;

    // ---- Intro piecewise C1 Bézier fly-in (S2a) ----
    if (this.mode === 'intro') {
      this.introPosPath.advance(gameDt);
      this.introLookPath.advance(gameDt);
      this._applyIntroSample();

      if (this.introPosPath.done) {
        this.mode = 'chase';
        this._rebuildChaseCurves();
      }
      return;
    }

    // ---- Local-frame Bézier view switch (S2c) ----
    if (this.mode === 'transition') {
      this.transT = Math.min(1, this.transT + gameDt / this.transDuration);
      const localPos = this.transPosCurve.point(this.transT);
      const localLook = this.transLookCurve.point(this.transT);

      this._localToWorld(localPos, this.pos);
      this._localToWorld(localLook, this.look);
      this.camera.position.copy(this.pos);
      this.camera.lookAt(this.look);

      if (this.transT >= 1) {
        this.mode = this.transTargetView;
        this.vel.set(this.ship.state.vx, this.ship.state.vy, -this.ship.state.speed);
        this.lookVel.copy(this.vel);
        if (this.mode === 'chase') this._rebuildChaseCurves();
      }
      return;
    }

    // ---- Rigid cockpit view (S2c) ----
    if (this.mode === 'cockpit') {
      this._localToWorld(COCKPIT_POS_LOCAL, this.pos);
      this._localToWorld(COCKPIT_LOOK_LOCAL, this.look);
      this.camera.position.copy(this.pos);
      this.camera.lookAt(this.look);
      return;
    }

    // ---- Chase camera driven by C1-rebuilt cubic Bézier curves (S2b) ----
    if (!this.chasePosCurve) this._rebuildChaseCurves();

    this.chaseT += gameDt / this.chaseDuration;
    if (this.chaseT > 1) this.chaseT = 1;

    this.chasePosCurve.point(this.chaseT, this.pos);
    this.chasePosCurve.derivative(this.chaseT, this.vel).divideScalar(this.chaseDuration);

    this.chaseLookCurve.point(this.chaseT, this.look);
    this.chaseLookCurve.derivative(this.chaseT, this.lookVel).divideScalar(this.chaseDuration);

    // Rebuild periodically using P1 = P0 + v * T / 3 so the camera trails the ship smoothly with zero jerk
    if (this.chaseT >= 0.2) {
      this._rebuildChaseCurves();
    }

    this.camera.position.copy(this.pos);
    this.camera.lookAt(this.look);
  }
}