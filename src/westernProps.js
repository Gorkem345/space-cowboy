import * as THREE from 'three/webgpu';
import { sphereAABBIntersect } from './collision.js';

// Procedural weathered wooden plank + painted Western sign texture (sRGB)
function makeWesternSignTexture(title, subtitle) {
  const w = 1024, h = 256;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');

  // Weathered saloon wood planks
  g.fillStyle = '#5a361d';
  g.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 64) {
    g.fillStyle = y % 128 === 0 ? '#683f22' : '#523019';
    g.fillRect(0, y, w, 60);
    g.fillStyle = '#2b160a';
    g.fillRect(0, y + 60, w, 4);
  }

  // Aged brass border
  g.strokeStyle = '#d9a44a';
  g.lineWidth = 10;
  g.strokeRect(18, 18, w - 36, h - 36);

  // Western typography
  g.fillStyle = '#ffdf9e';
  g.font = 'bold 62px Georgia, "Times New Roman", serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(title, w / 2, 106);

  g.fillStyle = '#e8a855';
  g.font = 'bold 28px Georgia, "Times New Roman", serif';
  g.fillText(subtitle, w / 2, 182);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return tex;
}

export function createWesternGates() {
  const group = new THREE.Group();
  group.name = 'FrontierTrailBarriers';

  const woodMat = new THREE.MeshStandardNodeMaterial({
    color: 0x5c361c,
    roughness: 0.9,
    metalness: 0.05,
  });

  const darkWoodMat = new THREE.MeshStandardNodeMaterial({
    color: 0x3b2110,
    roughness: 0.92,
    metalness: 0.05,
  });

  // HDR lantern material -> blooms softly via BloomNode
  const lanternMat = new THREE.MeshBasicNodeMaterial({
    color: new THREE.Color(2.4, 1.45, 0.4),
  });

  // 5 moving frontier barriers along the flight path; each omits a different leg to form a wide passage
  const specs = [
    { z: -650,  gapSlot: 3, amp: 42, speed: 0.9,  phase: 0.0, title: 'OUTLAW TERRITORY',      sub: '— DODGE THE MOVING BARRICADE —' },
    { z: -1450, gapSlot: 2, amp: 48, speed: 1.1,  phase: 1.4, title: 'HIGH NOON PASS',        sub: '— THREAD THE TIMBER LEGS —' },
    { z: -2300, gapSlot: 4, amp: 52, speed: 1.25, phase: 2.8, title: 'WANTED: ASTEROID GANG', sub: '— 1 BOUNTY PER ROCK —' },
    { z: -3150, gapSlot: 1, amp: 46, speed: 1.35, phase: 4.1, title: 'LAST CHANCE SALOON',    sub: '— NEXT STOP: RED CANYON —' },
    { z: -3900, gapSlot: 5, amp: 50, speed: 1.45, phase: 5.2, title: 'RED CANYON FRONTIER',   sub: '— FINAL APPROACH —' },
  ];

  // 7 candidate leg slots across [-84, +84]; omitting gapSlot leaves 6 solid legs + 1 wide opening
  const legSlots = [-84, -56, -28, 0, 28, 56, 84];
  const legRadius = 3.2;
  const legBottomY = -95;
  const legTopY = 26;
  const legHeight = legTopY - legBottomY;
  const legCenterY = (legBottomY + legTopY) * 0.5;

  const signWidth = 186;
  const signHeight = 24;
  const signDepth = 4.5;
  const signCenterY = legTopY + signHeight * 0.5;

  const postGeo = new THREE.CylinderGeometry(legRadius * 0.9, legRadius, legHeight, 10);
  const footGeo = new THREE.BoxGeometry(legRadius * 2.5, 4, legRadius * 2.5);
  const lanternGeo = new THREE.OctahedronGeometry(3.6, 0);

  const barriers = [];

  for (const s of specs) {
    const barrier = new THREE.Group();
    barrier.position.set(0, 0, s.z);

    // Local-space AABBs for exact collision checks (all shift by barrier.position.x)
    const localBoxes = [];

    // 1. Overhead wooden sign beam
    const signTex = makeWesternSignTexture(s.title, s.sub);
    const signMat = new THREE.MeshStandardNodeMaterial({
      map: signTex,
      emissive: new THREE.Color(0x3a1f08),
      emissiveMap: signTex,
      emissiveIntensity: 0.55,
      roughness: 0.85,
    });
    const signBoard = new THREE.Mesh(new THREE.BoxGeometry(signWidth, signHeight, signDepth), signMat);
    signBoard.position.set(0, signCenterY, 0);
    barrier.add(signBoard);

    localBoxes.push({
      minX: -signWidth * 0.5, maxX: signWidth * 0.5,
      minY: signCenterY - signHeight * 0.5, maxY: signCenterY + signHeight * 0.5,
      minZ: -signDepth * 0.5, maxZ: signDepth * 0.5,
    });

    // 2. Six vertical timber legs (skipping s.gapSlot to leave a navigable archway)
    for (let idx = 0; idx < legSlots.length; idx++) {
      const lx = legSlots[idx];
      if (idx === s.gapSlot) {
        // Hanging saloon lantern marking the wide safe opening
        const marker = new THREE.Mesh(lanternGeo, lanternMat);
        marker.position.set(lx, legTopY - 3.5, 0);
        barrier.add(marker);
        continue;
      }

      const post = new THREE.Mesh(postGeo, woodMat);
      post.position.set(lx, legCenterY, 0);
      barrier.add(post);

      // Timber cap / collar under the sign
      const collar = new THREE.Mesh(footGeo, darkWoodMat);
      collar.position.set(lx, legTopY - 2, 0);
      barrier.add(collar);

      localBoxes.push({
        minX: lx - legRadius, maxX: lx + legRadius,
        minY: legBottomY, maxY: legTopY,
        minZ: -legRadius, maxZ: legRadius,
      });
    }

    // End lanterns atop the sign corners
    for (const side of [-1, 1]) {
      const topLantern = new THREE.Mesh(lanternGeo, lanternMat);
      topLantern.position.set(side * (signWidth * 0.48), signCenterY + signHeight * 0.5 + 3.5, 0);
      barrier.add(topLantern);
    }

    group.add(barrier);
    barriers.push({
      group: barrier,
      z: s.z,
      amp: s.amp,
      speed: s.speed,
      phase: s.phase,
      localBoxes,
    });
  }

  let time = 0;

  function update(dt) {
    if (dt === 0) return;
    time += dt;
    for (const b of barriers) {
      b.group.position.x = Math.sin(time * b.speed + b.phase) * b.amp;
    }
  }

  function reset() {
    time = 0;
    for (const b of barriers) {
      b.group.position.x = Math.sin(b.phase) * b.amp;
    }
  }

  /**
   * Tests a sphere (the ship) against every leg and overhead sign beam of nearby barriers.
   * Returns true on collision.
   */
  function checkCollision(pos, radius) {
    for (const b of barriers) {
      // Quick Z rejection before testing individual legs
      if (Math.abs(pos.z - b.z) > radius + signDepth + legRadius) continue;

      const ox = b.group.position.x;
      for (const box of b.localBoxes) {
        if (sphereAABBIntersect(
          pos, radius,
          box.minX + ox, box.maxX + ox,
          box.minY, box.maxY,
          box.minZ + b.z, box.maxZ + b.z
        )) {
          return true;
        }
      }
    }
    return false;
  }

  reset();

  return { group, update, reset, checkCollision };
}