# Frontier Star — CS405 Project 2 (Space Racer)

A Space-Western 3D space-racer built with **Three.js r187 (0.187.0)**, **WebGPURenderer**, and **TSL**. Pilot a brass-and-iron frontier starfighter—complete with Texas longhorns, a 3D cowboy hat, golden sheriff stars, and spinning revolver thruster drums—through a tumbling outlaw asteroid belt and moving wooden trail barriers to reach the Red Canyon Frontier Planet before losing all three lives.

- **Author:** İsa Görkem Akdoğan (34480)
- **GitHub Repository:** `<YOUR_GITHUB_REPO_URL>` *(replace with your repository link)*

---

## How to Run

Because ES modules cannot be loaded over `file://`, serve the project directory with a static local HTTP server and open it in a current **Chrome** or **Edge** browser:

```bash
python -m http.server 8405
```

Then open: `http://localhost:8405/`

*(Three.js r187 and its WebGPU, TSL, and `BloomNode` add-ons are bundled locally in `./vendor/`, so no `npm install` or internet connection is required.)*

---

## Controls

| Key / Input | Action |
| :--- | :--- |
| `← / →` or `A / D` | Steer left / right |
| `↑ / ↓` | Steer up / down |
| `W / S` (or `Shift / Ctrl`) | Increase / decrease speed (clamped between 28 and 88 m/s; ship cannot stop) |
| `Space` | Fire twin revolver laser bolts (rate-limited) |
| `C` | Switch camera view (Chase ↔ Cockpit) along a ship-local cubic Bézier curve |
| `G` | Toggle God Mode free camera (freezes game clock `dt = 0`; mouse drag to look, `W A S D` move, `Q / E` down / up, `Shift` fast; press `G` again to fly back along a Bézier curve and resume) |
| `P` | Pause / Resume |
| `R` | Restart from any state without reloading the page |
| `Enter` | Start from the title screen |
| **Asteroid Speed Slider** (bottom-right) | Live multiplier (`0.0x` – `3.0x`) for asteroid drift and tumble speed |

---

## Technique Table

| ID | Technique | Location in Code (File & Function) | Where It Shows in the Game |
| :--- | :--- | :--- | :--- |
| **T1** | UV textures & correct colour spaces (`SRGBColorSpace` for colour maps, `NoColorSpace` for data maps) | `src/textures.js` (`makeShipHullTextures`, `makeAsteroidTextures`, `heightToNormalTexture`); `src/ship.js` (`createShip`); `src/asteroids.js` (`createAsteroidField`) | Riveted steel/brass hull on the ship, wooden frontier barrier signs, and rocky surfaces on all 120 asteroids |
| **T2** | Object-space spherical mapping in TSL with seam mipmap fix | `src/planet.js` (`createPlanet`, `positionLocal`, `atan`, `asin`, `dFdx`/`dFdy`, `.grad()`) | Red Canyon Frontier Planet visible ahead from the start; rotates cleanly with no vertical seam artifact |
| **T3** | Sky sphere surrounding the scene | `src/textures.js` (`makeSkyTexture`); `src/main.js` (`init`, `skyMesh`) | Surrounding frontier nebula and starfield anchored to the camera each frame with `depthWrite: false` |
| **T4** | Normal mapping | `src/textures.js` (`heightToNormalTexture`, `makeShipHullTextures`, `makeAsteroidTextures`) | Recessed panel seams and raised brass rivets on the ship hull; impact craters on every asteroid |
| **T5** | Mipmaps enabled on distant textures | `src/textures.js` (`makePlanetTexture`, `makeAsteroidTextures`, `makeShipHullTextures`, `makeSkyTexture`) | Distant planet and approaching asteroids stay alias-free as they grow across the screen |
| **T6** | Non-base-colour textures (emissive, roughness, alpha) | `src/textures.js` (`makeShipHullTextures`, `makeFlameTexture`); `src/ship.js` (`createShip`) | Ship hull roughness map (shiny brass bands vs. matte steel), glowing amber running lights (emissive map), and thruster flames (alpha + emissive) |
| **S1** | 4-level animated ship scene graph | `src/ship.js` (`createShip`: `root → wing → enginePod → revolverDrum & flame`) | Spinning 6-chamber brass revolver drums and speed-reactive flickering plasma flames mounted inside wing engine pods |
| **S2** | Custom cubic Bézier cameras ($C^1$ intro fly-in, chase camera, local-frame view switch) | `src/bezier.js` (`CubicBezier`, `PiecewiseBezier`); `src/cameraController.js` (`CameraController`) | 2-segment $C^1$ fly-in on start, smooth Bézier chase trailing using $P_1 = P_0 + v\cdot T/3$, and ship-local Bézier transition on `C` |
| **S3** | Star light source & PBR lit materials with day/night boundary | `src/main.js` (`sunLight`, `starDisc`); `src/planet.js` (`createPlanet`) | Glowing HDR star in the sky casting directional light; crisp day/night terminator across the target planet |
| **S4** | God mode free camera with Bézier return | `src/cameraController.js` (`toggleGodMode`, `update`); `src/main.js` (game clock freeze `dt = 0`) | Press `G` anytime to freeze gameplay, fly freely to inspect the scene, and return smoothly along a Bézier curve |
| **3.3 (1)** | **Instancing** | `src/asteroids.js` (`createAsteroidField`, `InstancedMesh`) | All 120 varied, tumbling, drifting asteroids rendered in a single draw call with per-instance transforms and colors |
| **3.3 (2)** | **Multi-pass Post-Processing** | `src/postfx.js` (`createPostProcessing`, `THREE.PostProcessing`, `BloomNode`, vignette, `hitFlash` uniform) | HDR bloom on laser bolts, thruster flames, hull lights, barrier lanterns, explosions, and star; subtle vignette; red flash on collision |
| **3.3 (3)** | **Particle Effects** | `src/lasers.js` (`createWeaponAndParticles`, `spawnExplosion`) | Expanding additive flash sphere and 24-fragment pooled `InstancedMesh` debris/spark burst whenever an asteroid or barrier is hit |
| **3.3 (4)** | **Environment Mapping** | `src/main.js` (`scene.environment = skyTex`) | Metallic brass nose cone, sheriff stars, and glossy cockpit canopy reflect the surrounding frontier nebula and starfield |
| **Extra** | Custom collision tests & Wild West moving barriers | `src/collision.js` (`sphereSphereIntersect`, `segmentSphereIntersect`, `sphereAABBIntersect`); `src/westernProps.js` (`createWesternGates`) | Fast laser bolts use segment–sphere tests; ship collides with asteroids (sphere–sphere) and 5 oscillating 6-legged frontier barriers (sphere–AABB per leg and sign beam) |

---

## Assets & Licences

- **Three.js r187** (`./vendor/three.core.js`, `./vendor/three.tsl.js`, `./vendor/three.webgpu.js`, `./vendor/addons/tsl/display/BloomNode.js`, `./vendor/LICENSE-three.txt`): **MIT Licence**, sourced from the CS405 Week 9 course bundle.
- **Textures & 3D Models**: All textures (frontier nebula sky, Red Canyon planet, ship hull albedo/normal/roughness/emissive, thruster flame, asteroid rock albedo and crater normal map, and weathered wooden Western signs) and 3D meshes are procedurally generated in code (`src/textures.js`, `src/ship.js`, `src/asteroids.js`, `src/westernProps.js`). No external third-party image or model files are used.

---

## Reused Code

- `rng` (mulberry32 deterministic PRNG) and `noise3` (seamless 3D value noise) in `src/textures.js` are adapted from the Week 9 course `lib.js`.
- The yaw/pitch free-camera movement logic in `src/cameraController.js` is adapted from `CameraRig.updateFree` in the Week 9 `lib.js`.
- The local Three.js r187 `importmap` setup in `index.html` is adapted from the Week 9 `index.html`.

---

## AI Assistant Use

- **Tool:** Gemini
- **What was asked:** TSL object-space spherical UV seam-fix gradient math, $C^1$ cubic Bézier camera formulation, segment–sphere and sphere–AABB collision math, debugging DOM null-reference errors.
- **What was kept:** The modular `src/` layout, procedural texture generators, TSL planet shader, Bézier/collision math utilities, Wild West ship/barrier geometry, and UI state machine—all tested, adjusted, and verified live in Chrome.