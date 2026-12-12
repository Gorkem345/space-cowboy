import * as THREE from 'three/webgpu';
import { makeSkyTexture } from './textures.js';
import { createPlanet } from './planet.js';
import { createShip } from './ship.js';
import { createAsteroidField } from './asteroids.js';
import { createWeaponAndParticles } from './lasers.js';
import { sphereSphereIntersect } from './collision.js';
import { CameraController } from './cameraController.js';
import { createPostProcessing } from './postfx.js';
import { createUI } from './ui.js';
import { createWesternGates } from './westernProps.js';

export const WORLD = {
  PLANET_POS: new THREE.Vector3(0, 0, -4500),
  PLANET_RADIUS: 220,
  SUN_DIR: new THREE.Vector3(0.78, 0.36, 0.51).normalize(),
};

async function init() {
  const renderer = new THREE.WebGPURenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  await renderer.init();
  document.body.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.5, 20000);

  // T3: Sky sphere + Section 3.3 Environment Mapping
  const skyTex = makeSkyTexture(2048, 1024);
  scene.environment = skyTex;
  scene.environmentIntensity = 0.85;

  const skyMat = new THREE.MeshBasicNodeMaterial({
    map: skyTex,
    side: THREE.BackSide,
    depthWrite: false,
  });
  const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(9000, 48, 24), skyMat);
  skyMesh.frustumCulled = false;
  scene.add(skyMesh);

  // S3: Star directional light + HDR glowing star disc
  const sunLight = new THREE.DirectionalLight(0xffe0b2, 3.2);
  sunLight.position.copy(WORLD.SUN_DIR).multiplyScalar(6000);
  scene.add(sunLight);

  const ambient = new THREE.AmbientLight(0x281c38, 0.2);
  scene.add(ambient);

  const starDisc = new THREE.Mesh(
    new THREE.SphereGeometry(280, 24, 16),
    new THREE.MeshBasicNodeMaterial({
      color: new THREE.Color(2.4, 1.9, 1.0),
      depthWrite: false,
    })
  );
  scene.add(starDisc);

  // Entities
  const planet = createPlanet(WORLD.PLANET_POS, WORLD.PLANET_RADIUS);
  scene.add(planet.mesh);

  const ship = createShip();
  scene.add(ship.root);

  const asteroids = createAsteroidField(120, WORLD.PLANET_POS.z);
  scene.add(asteroids.mesh);

  // Asteroid speed slider (0.0x - 3.0x)
  const astSlider = document.getElementById('asteroid-speed');
  const astSliderVal = document.getElementById('asteroid-speed-val');
  astSlider.addEventListener('input', () => {
    const v = parseFloat(astSlider.value);
    asteroids.setSpeedScale(v);
    astSliderVal.textContent = `${v.toFixed(1)}x`;
  });
  // Release focus after dragging so Arrow keys and Space stay bound to the ship
  astSlider.addEventListener('change', () => astSlider.blur());
  astSlider.addEventListener('keydown', e => e.stopPropagation());

  const westernGates = createWesternGates();
  scene.add(westernGates.group);

  const weapons = createWeaponAndParticles(scene);
  const camCtrl = new CameraController(camera, ship, renderer.domElement);
  const postFX = createPostProcessing(renderer, scene, camera);

  // G8: Complete game state machine ('start' | 'playing' | 'paused' | 'gameover' | 'win')
  const game = {
    state: 'start',
    lives: 3,
    score: 0,
    elapsed: 0,
  };

  function startRun() {
    ship.reset();
    asteroids.reset();
    weapons.reset();
    westernGates.reset();
    game.state = 'playing';
    game.lives = 3;
    game.score = 0;
    game.elapsed = 0;
    camCtrl.startIntro();
    ui.showPlaying(false);
  }

  function setPaused(paused) {
    if (paused && game.state === 'playing' && !camCtrl.isGameFrozen()) {
      game.state = 'paused';
      ui.showPaused();
    } else if (!paused && game.state === 'paused') {
      game.state = 'playing';
      ui.showPlaying(camCtrl.mode !== 'intro');
    }
  }

  const ui = createUI({
    onStart: startRun,
    onResume: () => setPaused(false),
    onRestart: startRun,
  });

  // Start on the Start Screen with the ship framed in the live 3D background
  ui.showStart();

  // Keyboard state
  const keys = {};
  addEventListener('keydown', e => {
    keys[e.code] = true;

    if (game.state === 'start' && (e.code === 'Enter' || e.code === 'Space') && !e.repeat) {
      e.preventDefault();
      startRun();
      return;
    }

    if (e.code === 'KeyR' && !e.repeat && game.state !== 'start') {
      startRun();
    }
    if (e.code === 'KeyC' && !e.repeat && game.state === 'playing') {
      camCtrl.toggleView();
    }
    if (e.code === 'KeyG' && !e.repeat && game.state === 'playing') {
      camCtrl.toggleGodMode();
    }
    if (e.code === 'KeyP' && !e.repeat && (game.state === 'playing' || game.state === 'paused')) {
      if (!camCtrl.isGameFrozen()) setPaused(game.state === 'playing');
    }

    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
  });
  addEventListener('keyup', e => { keys[e.code] = false; });
  addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

  addEventListener('resize', () => {
    renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    renderer.setSize(innerWidth, innerHeight);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  });

  const aimPoint = new THREE.Vector3();

  // Main loop
  let last = performance.now();
  renderer.setAnimationLoop(() => {
    const now = performance.now();
    const realDt = Math.min(0.05, (now - last) / 1000);
    last = now;

    // Gentle planet rotation on the start screen so the backdrop feels alive
    if (game.state === 'start') {
      planet.update(realDt);
      skyMesh.position.copy(camera.position);
      starDisc.position.copy(camera.position).addScaledVector(WORLD.SUN_DIR, 7500);
      postFX.render();
      return;
    }

    const frozen = game.state !== 'playing' || camCtrl.isGameFrozen();
    const dt = frozen ? 0 : realDt;
    const activeKeys = camCtrl.mode === 'intro' ? {} : keys;

    if (dt > 0) {
      game.elapsed += dt;
      ship.update(dt, activeKeys);
      ship.root.updateMatrixWorld();
      planet.update(dt);
      asteroids.update(dt);
      westernGates.update(dt);
      weapons.update(dt, activeKeys, ship, asteroids, () => {
        game.score += 1;
      });

      // G5: Ship vs. Asteroid and Moving Barrier collisions
      if (ship.state.invulnTimer <= 0) {
        for (let i = 0; i < asteroids.items.length; i++) {
          const a = asteroids.items[i];
          if (!a.alive) continue;
          if (sphereSphereIntersect(ship.root.position, ship.state.radius, a.pos, a.radius)) {
            asteroids.destroy(i);
            weapons.spawnExplosion(a.pos, a.radius);
            postFX.triggerHitFlash();
            game.lives -= 1;
            ship.state.invulnTimer = 2.0;
            if (game.lives <= 0) {
              game.state = 'gameover';
              ship.root.visible = false;
              const distRem = Math.max(0, Math.round(ship.root.position.distanceTo(planet.position) - planet.radius * 1.5));
              ui.showGameOver(game.score, distRem);
            }
            break;
          }
        }

        // Ship vs. Moving Western Frontier Barriers (6 timber legs + overhead sign beam)
        if (ship.state.invulnTimer <= 0 && westernGates.checkCollision(ship.root.position, ship.state.radius)) {
          weapons.spawnExplosion(ship.root.position, 4.5);
          postFX.triggerHitFlash();
          game.lives -= 1;
          ship.state.invulnTimer = 2.0;
          if (game.lives <= 0) {
            game.state = 'gameover';
            ship.root.visible = false;
            const distRem = Math.max(0, Math.round(ship.root.position.distanceTo(planet.position) - planet.radius * 1.5));
            ui.showGameOver(game.score, distRem);
          }
        }
      }

      // G2: Win sphere check (1.5 * planet radius)
      const distToPlanetCenter = ship.root.position.distanceTo(planet.position);
      if (game.state === 'playing' && distToPlanetCenter < planet.radius * 1.5) {
        game.state = 'win';
        ui.showWin(game.score, game.lives, game.elapsed);
      }
    }

    camCtrl.update(dt, realDt, keys);
    postFX.update(realDt);

    skyMesh.position.copy(camera.position);
    starDisc.position.copy(camera.position).addScaledVector(WORLD.SUN_DIR, 7500);

    // Update HUD
    const distSurface = Math.max(0, Math.round(ship.root.position.distanceTo(planet.position) - planet.radius * 1.5));
    const showReticle = game.state === 'playing' && (camCtrl.mode === 'chase' || camCtrl.mode === 'cockpit');
    const statusText = game.state === 'paused'
      ? 'PAUSED (Press P to resume)'
      : (game.state === 'win' ? 'VICTORY (Press R to restart)'
        : (game.state === 'gameover' ? 'GAME OVER (Press R to restart)' : camCtrl.getLabel()));

    // Project a point 160 m ahead along the ship's firing axis onto the screen
    camera.updateMatrixWorld();
    aimPoint.set(ship.root.position.x, ship.root.position.y - 0.2, ship.root.position.z - 160);
    aimPoint.project(camera);
    const reticleX = (aimPoint.x * 0.5 + 0.5) * innerWidth;
    const reticleY = (-aimPoint.y * 0.5 + 0.5) * innerHeight;
    const inFront = aimPoint.z < 1;

    ui.updateHUD({
      lives: game.lives,
      score: game.score,
      distSurface,
      speed: ship.state.speed,
      statusText,
      showReticle: showReticle && inFront,
      reticleX,
      reticleY,
    });

    postFX.render();
  });
}

init();