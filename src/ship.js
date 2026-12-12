import * as THREE from 'three/webgpu';
import { makeShipHullTextures, makeFlameTexture } from './textures.js';

export function createShip() {
  const hullTex = makeShipHullTextures(512);
  const flameTex = makeFlameTexture(128, 256);

  // T1 + T4 + T6: PBR material with sRGB color, linear normal & roughness, sRGB emissive
  const hullMat = new THREE.MeshStandardNodeMaterial({
    map: hullTex.map,
    normalMap: hullTex.normalMap,
    normalScale: new THREE.Vector2(1.2, 1.2),
    roughnessMap: hullTex.roughnessMap,
    metalness: 0.55,
    emissive: new THREE.Color(0xff9b30),
    emissiveMap: hullTex.emissiveMap,
    emissiveIntensity: 1.4,
  });

  const brassMat = new THREE.MeshStandardNodeMaterial({
    color: 0xd49442,
    normalMap: hullTex.normalMap,
    roughness: 0.3,
    metalness: 0.85,
  });

  const cockpitMat = new THREE.MeshStandardNodeMaterial({
    color: 0x1b2c3d,
    roughness: 0.12,
    metalness: 0.85,
  });

  const darkSteelMat = new THREE.MeshStandardNodeMaterial({
    color: 0x262220,
    roughness: 0.5,
    metalness: 0.75,
  });

  // T6: Alpha + Emissive flame material
  const flameMat = new THREE.MeshBasicNodeMaterial({
    map: flameTex,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  // Level 0: Ship root (flies toward -Z)
  const root = new THREE.Group();
  root.name = 'ShipRoot';

  // Level 1: Fuselage & Cockpit
  const fuselage = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.9, 5.2), hullMat);
  root.add(fuselage);

  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.95, 2.8, 6), brassMat);
  nose.rotation.x = -Math.PI / 2;
  nose.position.set(0, 0, -4.0);
  root.add(nose);

  const cockpit = new THREE.Mesh(new THREE.SphereGeometry(0.68, 24, 16), cockpitMat);
  cockpit.scale.set(0.95, 0.65, 1.9);
  cockpit.position.set(0, 0.55, -0.6);
  root.add(cockpit);

  // Vertical western tail fin
  const tailFin = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.5, 1.8), hullMat);
  tailFin.position.set(0, 0.95, 1.9);
  root.add(tailFin);

  // Twin nose laser barrels (revolver-style)
  const gunOffsets = [new THREE.Vector3(-0.75, -0.2, -3.4), new THREE.Vector3(0.75, -0.2, -3.4)];
  for (const off of gunOffsets) {
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 2.2, 12), darkSteelMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.copy(off);
    root.add(barrel);
  }

  // Level 1 -> Level 2 -> Level 3: Wings -> Engine Pods -> Animated Revolver Drums & Flames
  const drums = [];
  const flames = [];
  const wings = [];

  for (const side of [-1, 1]) {
    // Level 1: Wing
    const wing = new THREE.Group();
    wing.name = side < 0 ? 'WingL' : 'WingR';
    wing.position.set(side * 1.4, -0.05, 0.6);
    root.add(wing);
    wings.push(wing);

    const wingBlade = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.16, 2.1), hullMat);
    wingBlade.position.set(side * 0.9, 0, 0);
    wing.add(wingBlade);

    // Brass spur wingtip
    const spur = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1.2, 6), brassMat);
    spur.rotation.z = -side * Math.PI / 2;
    spur.position.set(side * 2.5, 0, 0.3);
    wing.add(spur);

    // Level 2: Engine Pod (child of Wing)
    const enginePod = new THREE.Group();
    enginePod.name = side < 0 ? 'EnginePodL' : 'EnginePodR';
    enginePod.position.set(side * 1.35, -0.15, 0.95);
    wing.add(enginePod);

    const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 1.7, 16), darkSteelMat);
    housing.rotation.x = Math.PI / 2;
    enginePod.add(housing);

    // Level 3a: Animated spinning revolver cylinder drum (child of Engine Pod)
    const drum = new THREE.Group();
    drum.name = side < 0 ? 'RevolverDrumL' : 'RevolverDrumR';
    drum.position.set(0, 0, 0.2);
    enginePod.add(drum);
    for (let c = 0; c < 6; c++) {
      const a = (c / 6) * Math.PI * 2;
      const chamber = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 1.15, 10), brassMat);
      chamber.rotation.x = Math.PI / 2;
      chamber.position.set(Math.cos(a) * 0.34, Math.sin(a) * 0.34, 0);
      drum.add(chamber);
    }
    drums.push({ group: drum, dir: side });

    // Level 3b: Animated plasma flame cone (child of Engine Pod)
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.38, 2.4, 16, 1, true), flameMat);
    flame.rotation.x = Math.PI / 2; // tip pointing back (+Z)
    flame.position.set(0, 0, 1.95);
    enginePod.add(flame);
    flames.push(flame);
  }
  // ---- Wild West Ship Details: Longhorns, Cowboy Hat & Wing Sheriff Stars ----
  const leatherMat = new THREE.MeshStandardNodeMaterial({
    color: 0x5c3317,
    roughness: 0.78,
    metalness: 0.05,
  });
  const hornMat = new THREE.MeshStandardNodeMaterial({
    color: 0xf0e4cc,
    roughness: 0.45,
    metalness: 0.1,
  });
  const goldStarMat = new THREE.MeshStandardNodeMaterial({
    color: 0xffc43d,
    emissive: new THREE.Color(0x664000),
    roughness: 0.25,
    metalness: 0.9,
  });

  // 1. 3D Cowboy Hat perched atop the cockpit canopy
  const hat = new THREE.Group();
  hat.position.set(0, 1.02, -0.55);
  // Wide brim (slightly curved oval)
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.0, 0.07, 24), leatherMat);
  brim.scale.set(1.15, 1, 0.92);
  hat.add(brim);
  // Crown + red-gold hatband
  const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.54, 0.55, 20), leatherMat);
  crown.position.y = 0.28;
  hat.add(crown);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.51, 0.53, 0.12, 20), brassMat);
  band.position.y = 0.08;
  hat.add(band);
  root.add(hat);

  // 2. Texas Longhorns mounted on the brass nose cone
  for (const side of [-1, 1]) {
    const hornCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(side * 0.25, 0.25, -3.55),
      new THREE.Vector3(side * 1.15, 0.55, -3.75),
      new THREE.Vector3(side * 1.85, 1.05, -4.15),
    ]);
    const hornGeo = new THREE.TubeGeometry(hornCurve, 12, 0.11, 8, false);
    const horn = new THREE.Mesh(hornGeo, hornMat);
    root.add(horn);
  }

  // 3. 5-pointed Golden Sheriff Stars mounted on both wings
  const starShape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 0.42 : 0.18;
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const sx = Math.cos(a) * r, sy = Math.sin(a) * r;
    if (i === 0) starShape.moveTo(sx, sy); else starShape.lineTo(sx, sy);
  }
  starShape.closePath();
  const starGeo = new THREE.ExtrudeGeometry(starShape, { depth: 0.06, bevelEnabled: false });
  starGeo.rotateX(-Math.PI / 2);
  for (const side of [-1, 1]) {
    const badge = new THREE.Mesh(starGeo, goldStarMat);
    badge.position.set(side * 2.25, 0.06, 0.6);
    root.add(badge);
  }

  // Flight state (G1)
  const state = {
    speed: 48,
    minSpeed: 28,
    maxSpeed: 88,
    vx: 0,
    vy: 0,
    radius: 2.3, // bounding sphere radius for collisions
    invulnTimer: 0,
    time: 0,
  };

  function reset() {
    root.position.set(0, 0, 0);
    root.rotation.set(0, 0, 0);
    root.visible = true;
    state.speed = 48;
    state.vx = 0;
    state.vy = 0;
    state.invulnTimer = 0;
  }

  function update(dt, keys) {
    state.time += dt;

    // Speed control (W/S or Shift/Ctrl; cannot stop)
    const accel = (keys.KeyW || keys.ShiftLeft || keys.ShiftRight ? 1 : 0)
                - (keys.KeyS || keys.ControlLeft ? 1 : 0);
    state.speed = THREE.MathUtils.clamp(state.speed + accel * 36 * dt, state.minSpeed, state.maxSpeed);

    // Steering left/right & up/down (Arrow keys or A/D + Q/E / I/K)
    const steerX = (keys.ArrowRight || keys.KeyD ? 1 : 0) - (keys.ArrowLeft || keys.KeyA ? 1 : 0);
    const steerY = (keys.ArrowUp ? 1 : 0) - (keys.ArrowDown ? 1 : 0);

    const lateralSpeed = 38;
    state.vx += (steerX * lateralSpeed - state.vx) * Math.min(1, dt * 8);
    state.vy += (steerY * lateralSpeed - state.vy) * Math.min(1, dt * 8);

    root.position.x = THREE.MathUtils.clamp(root.position.x + state.vx * dt, -140, 140);
    root.position.y = THREE.MathUtils.clamp(root.position.y + state.vy * dt, -90, 90);
    root.position.z -= state.speed * dt; // continuous forward flight toward -Z planet

    // Visual banking & pitching
    root.rotation.z = THREE.MathUtils.lerp(root.rotation.z, -steerX * 0.45, Math.min(1, dt * 8));
    root.rotation.x = THREE.MathUtils.lerp(root.rotation.x, steerY * 0.25, Math.min(1, dt * 8));

    // Animate Level 3 parts: spin revolver thruster drums & flicker flames
    const speedRatio = (state.speed - state.minSpeed) / (state.maxSpeed - state.minSpeed);
    for (const d of drums) {
      d.group.rotation.z += d.dir * (3.0 + speedRatio * 8.0) * dt;
    }
    for (const f of flames) {
      const flicker = 0.85 + Math.sin(state.time * 42) * 0.15;
      const len = (0.75 + speedRatio * 0.9) * flicker;
      f.scale.set(1, len, 1);
      f.position.z = 0.85 + 1.1 * len;
    }

    // Invulnerability blink (G5)
    if (state.invulnTimer > 0) {
      state.invulnTimer = Math.max(0, state.invulnTimer - dt);
      root.visible = Math.floor(state.invulnTimer * 12) % 2 === 0;
      if (state.invulnTimer === 0) root.visible = true;
    }
  }

  return { root, state, gunOffsets, reset, update };
}