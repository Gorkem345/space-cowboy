import * as THREE from 'three/webgpu';

// Deterministic PRNG (mulberry32, adapted from Week 9 lib.js)
export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Seamless 3D value noise (adapted from Week 9 lib.js)
export function noise3(seed) {
  const R = rng(seed), H = new Float32Array(4096);
  for (let i = 0; i < 4096; i++) H[i] = R();
  const hash = (x, y, z) => H[((x * 73856093) ^ (y * 19349663) ^ (z * 83492791)) & 4095];
  const smooth = t => t * t * (3 - 2 * t);
  const lerp = (a, b, t) => a + (b - a) * t;
  return (x, y, z) => {
    const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
    const fx = smooth(x - X), fy = smooth(y - Y), fz = smooth(z - Z);
    const z0 = lerp(lerp(hash(X, Y, Z), hash(X + 1, Y, Z), fx), lerp(hash(X, Y + 1, Z), hash(X + 1, Y + 1, Z), fx), fy);
    const z1 = lerp(lerp(hash(X, Y, Z + 1), hash(X + 1, Y, Z + 1), fx), lerp(hash(X, Y + 1, Z + 1), hash(X + 1, Y + 1, Z + 1), fx), fy);
    return lerp(z0, z1, fz);
  };
}

// Helper: build a tangent-space normal map (LINEAR color space!) from a height buffer
export function heightToNormalTexture(heights, w, h, strength = 2.5) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  const img = g.createImageData(w, h);
  const D = img.data;
  const at = (x, y) => heights[((y + h) % h) * w + ((x + w) % w)];

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
      const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
      let nx = -dx, ny = -dy, nz = 1.0;
      const inv = 1 / Math.hypot(nx, ny, nz);
      nx *= inv; ny *= inv; nz *= inv;
      const k = (y * w + x) * 4;
      D[k]     = Math.round((nx * 0.5 + 0.5) * 255);
      D[k + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      D[k + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      D[k + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace; // T1: Data maps MUST be linear
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return tex;
}

// T3: Space-Western frontier night sky (equirectangular, sRGB)
export function makeSkyTexture(w = 2048, h = 1024) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  const img = g.createImageData(w, h);
  const D = img.data;
  const neb = noise3(1885);

  for (let j = 0; j < h; j++) {
    const lat = (0.5 - (j + 0.5) / h) * Math.PI;
    const y = Math.sin(lat), cl = Math.cos(lat);
    for (let i = 0; i < w; i++) {
      const lon = ((i + 0.5) / w - 0.5) * 2 * Math.PI;
      const x = cl * Math.cos(lon), z = cl * Math.sin(lon);

      let f = 0, amp = 0.5, freq = 2.0;
      for (let o = 0; o < 4; o++) {
        f += amp * neb(x * freq + 4, y * freq + 2, z * freq + 7);
        amp *= 0.5; freq *= 2.05;
      }
      const band = Math.exp(-Math.pow((y * 0.85 + x * 0.35) * 2.6, 2));
      const dust = Math.max(0, f - 0.42) * 1.9 * (0.35 + 0.65 * band);

      const r = 0.02 + dust * 0.34 + band * 0.05;
      const gr = 0.015 + dust * 0.14 + band * 0.02;
      const b = 0.045 + dust * 0.18 + band * 0.08;

      const k = (j * w + i) * 4;
      D[k] = Math.min(255, r * 255);
      D[k + 1] = Math.min(255, gr * 255);
      D[k + 2] = Math.min(255, b * 255);
      D[k + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);

  const R = rng(405);
  const starColors = ['#fff7e6', '#ffd28a', '#cfe4ff', '#ffb07c'];
  for (let i = 0; i < 3200; i++) {
    const sx = R() * w;
    const sy = R() * h;
    const rad = R() < 0.05 ? 1.4 : (R() < 0.25 ? 0.9 : 0.55);
    g.fillStyle = starColors[Math.floor(R() * starColors.length)];
    g.globalAlpha = 0.45 + R() * 0.55;
    g.beginPath();
    g.arc(sx, sy, rad, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return tex;
}

// T2 & T5: Equirectangular Red-Canyon Frontier Planet texture (sRGB + mipmaps)
export function makePlanetTexture(w = 1024, h = 512) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  const img = g.createImageData(w, h);
  const D = img.data;
  const nCont = noise3(77);
  const nCanyon = noise3(303);

  for (let j = 0; j < h; j++) {
    const lat = (0.5 - (j + 0.5) / h) * Math.PI;
    const y = Math.sin(lat), cl = Math.cos(lat);
    for (let i = 0; i < w; i++) {
      const lon = ((i + 0.5) / w - 0.5) * 2 * Math.PI;
      const x = cl * Math.cos(lon), z = cl * Math.sin(lon);

      // 5-octave continent/mesa elevation
      let e = 0, amp = 0.5, freq = 2.2;
      for (let o = 0; o < 5; o++) {
        e += amp * nCont(x * freq + 10, y * freq + 10, z * freq + 10);
        amp *= 0.5; freq *= 2.08;
      }
      // Sharp desert canyon striations
      const canyon = Math.abs(nCanyon(x * 7, y * 14, z * 7) - 0.5);
      const polar = Math.max(0, (Math.abs(y) - 0.78) / 0.22);

      // Palette: deep rust basins -> terracotta canyons -> ochre mesas -> dusty cream poles
      let r, gr, b;
      if (e < 0.44) {
        // Dry red-brown sea / deep valley
        r = 0.38 + e * 0.4; gr = 0.14 + e * 0.2; b = 0.09 + e * 0.12;
      } else if (e < 0.62) {
        // Red sandstone canyon lands
        const t = (e - 0.44) / 0.18;
        r = 0.58 + t * 0.25; gr = 0.25 + t * 0.18; b = 0.13 + t * 0.09;
      } else {
        // High desert mesas & ochre ridges
        const t = Math.min(1, (e - 0.62) / 0.25);
        r = 0.83 + t * 0.10; gr = 0.46 + t * 0.20; b = 0.24 + t * 0.14;
      }

      // Darken canyon cracks
      const crack = canyon < 0.045 ? 0.72 : 1.0;
      r *= crack; gr *= crack; b *= crack;

      // Dusty ice caps at the poles
      r = r * (1 - polar) + 0.88 * polar;
      gr = gr * (1 - polar) + 0.80 * polar;
      b = b * (1 - polar) + 0.72 * polar;

      const k = (j * w + i) * 4;
      D[k] = Math.min(255, r * 255);
      D[k + 1] = Math.min(255, gr * 255);
      D[k + 2] = Math.min(255, b * 255);
      D[k + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

// T1, T4, T6: Ship riveted brass & gunmetal hull (albedo sRGB + normal linear + roughness linear + emissive sRGB)
export function makeShipHullTextures(size = 512) {
  // 1. Albedo (sRGB)
  const cCol = document.createElement('canvas');
  cCol.width = cCol.height = size;
  const g = cCol.getContext('2d');

  // Weathered gunmetal base
  g.fillStyle = '#3c3532';
  g.fillRect(0, 0, size, size);

  // Brass frontier trim bands
  g.fillStyle = '#b97a36';
  g.fillRect(0, 48, size, 44);
  g.fillRect(0, size - 92, size, 44);
  g.fillStyle = '#8b2b1e'; // crimson western stripe
  g.fillRect(0, 96, size, 18);
  g.fillRect(0, size - 114, size, 18);

  // Panel grid seams + subtle metal grain
  const R = rng(1889);
  for (let i = 0; i < 6000; i++) {
    const v = 40 + R() * 55;
    g.fillStyle = `rgba(${v},${v * 0.9},${v * 0.8},0.16)`;
    g.fillRect(R() * size, R() * size, 2 + R() * 6, 1);
  }

  // Height map for normal map (T4) & roughness map (T6)
  const heights = new Float32Array(size * size).fill(0.5);
  const setH = (x0, y0, w, h, val) => {
    for (let y = Math.max(0, y0); y < Math.min(size, y0 + h); y++) {
      for (let x = Math.max(0, x0); x < Math.min(size, x0 + w); x++) {
        heights[y * size + x] = val;
      }
    }
  };

  // Recessed panel seams
  g.strokeStyle = '#1b1614';
  g.lineWidth = 4;
  for (let p = 0; p < size; p += 128) {
    g.beginPath(); g.moveTo(p, 0); g.lineTo(p, size); g.stroke();
    g.beginPath(); g.moveTo(0, p); g.lineTo(size, p); g.stroke();
    setH(p - 2, 0, 4, size, 0.15);
    setH(0, p - 2, size, 4, 0.15);
  }

  // Raised brass rivets along panel edges
  g.fillStyle = '#d9a45b';
  for (let y = 16; y < size; y += 32) {
    for (let x = 16; x < size; x += 64) {
      g.beginPath(); g.arc(x, y, 3, 0, Math.PI * 2); g.fill();
      setH(x - 3, y - 3, 6, 6, 0.95);
    }
  }

  const map = new THREE.CanvasTexture(cCol);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;

  // 2. Normal map (LINEAR)
  const normalMap = heightToNormalTexture(heights, size, size, 3.0);

  // 3. Roughness map (LINEAR): brass bands shinier (darker), seams rougher (brighter)
  const cRough = document.createElement('canvas');
  cRough.width = cRough.height = size;
  const gr = cRough.getContext('2d');
  gr.fillStyle = '#8a8a8a'; // ~0.54 roughness on steel
  gr.fillRect(0, 0, size, size);
  gr.fillStyle = '#484848'; // ~0.28 roughness on polished brass strips
  gr.fillRect(0, 48, size, 44);
  gr.fillRect(0, size - 92, size, 44);
  const roughnessMap = new THREE.CanvasTexture(cRough);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.generateMipmaps = true;

  // 4. Emissive map (sRGB): glowing amber running lights on hull panels
  const cEm = document.createElement('canvas');
  cEm.width = cEm.height = size;
  const ge = cEm.getContext('2d');
  ge.fillStyle = '#000000';
  ge.fillRect(0, 0, size, size);
  ge.fillStyle = '#ff9d2e';
  for (let x = 32; x < size; x += 128) {
    ge.fillRect(x, 224, 64, 14);
    ge.fillRect(x, 274, 64, 14);
  }
  const emissiveMap = new THREE.CanvasTexture(cEm);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.wrapS = emissiveMap.wrapT = THREE.RepeatWrapping;

  return { map, normalMap, roughnessMap, emissiveMap };
}

// T6: Engine flame gradient texture (used as emissive + alpha map)
export function makeFlameTexture(w = 128, h = 256) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, 'rgba(255, 250, 220, 1.0)');
  grad.addColorStop(0.35, 'rgba(255, 165, 40, 0.85)');
  grad.addColorStop(0.75, 'rgba(220, 60, 15, 0.35)');
  grad.addColorStop(1.0, 'rgba(120, 10, 0, 0.0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
// T1, T4, T5: Asteroid rock albedo (sRGB) + crater normal map (LINEAR) with mipmaps
export function makeAsteroidTextures(size = 512) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const heights = new Float32Array(size * size);

  const R = rng(909);
  const n = noise3(911);

  // Base dusty frontier rock + procedural height field
  const img = g.createImageData(size, size);
  const D = img.data;
  for (let y = 0; y < size; y++) {
    const v = (y / size) * Math.PI * 2;
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2;
      // Torus-embedded 3D noise so the 2D texture tiles seamlessly in both U and V
      const nx = Math.cos(u) * 2.0, ny = Math.sin(u) * 2.0;
      const nz = Math.cos(v) * 2.0 + Math.sin(v) * 1.2;
      const f = 0.55 * n(nx, ny, nz) + 0.30 * n(nx * 2.5 + 5, ny * 2.5, nz * 2.5) + 0.15 * n(nx * 6, ny * 6 + 3, nz * 6);
      heights[y * size + x] = f;

      const shade = 0.42 + f * 0.48;
      const k = (y * size + x) * 4;
      D[k]     = Math.min(255, Math.round(shade * 215));
      D[k + 1] = Math.min(255, Math.round(shade * 175));
      D[k + 2] = Math.min(255, Math.round(shade * 145));
      D[k + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);

  // Stamp impact craters into both albedo and height field (for T4 normal map)
  for (let i = 0; i < 42; i++) {
    const cx = R() * size;
    const cy = R() * size;
    const rad = 10 + R() * 28;
    const rInt = Math.ceil(rad * 1.35);

    for (let dy = -rInt; dy <= rInt; dy++) {
      for (let dx = -rInt; dx <= rInt; dx++) {
        const dist = Math.hypot(dx, dy) / rad;
        if (dist > 1.35) continue;
        const px = (Math.floor(cx) + dx + size) % size;
        const py = (Math.floor(cy) + dy + size) % size;
        const idx = py * size + px;

        // Raised rim around dist ~ 1.0, depressed bowl inside dist < 0.85
        let delta = 0;
        if (dist < 0.85) {
          delta = -0.35 * (1 - (dist / 0.85) ** 2);
        } else {
          const rim = 1 - Math.abs(dist - 1.0) / 0.35;
          delta = 0.18 * Math.max(0, rim);
        }
        heights[idx] = Math.max(0, Math.min(1, heights[idx] + delta));
      }
    }

    // Subtle dark crater interior on albedo
    g.fillStyle = 'rgba(28, 18, 14, 0.28)';
    g.beginPath();
    g.arc(cx, cy, rad * 0.82, 0, Math.PI * 2);
    g.fill();
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;

  const normalMap = heightToNormalTexture(heights, size, size, 4.0);
  return { map, normalMap };
}