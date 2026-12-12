export function createUI({ onStart, onResume, onRestart }) {
  const hudEl     = document.getElementById('hud');
  const statusEl  = document.getElementById('status');
  const overlayEl = document.getElementById('overlay');
  const reticleEl = document.getElementById('reticle');

  const hudLives = document.getElementById('hud-lives');
  const hudScore = document.getElementById('hud-score');
  const hudDist  = document.getElementById('hud-dist');
  const hudSpeed = document.getElementById('hud-speed');

  function showStart() {
    hudEl.style.display = 'none';
    statusEl.style.display = 'none';
    reticleEl.style.display = 'none';
    overlayEl.style.display = 'flex';
    overlayEl.innerHTML = `
      <h1>FRONTIER STAR</h1>
      <p>Pilot your brass-and-iron starfighter through the outlaw asteroid belt and reach the Red Canyon Frontier Planet before losing all three sheriff stars.</p>
      <div class="controls">
        <b>← / →</b> or <b>A / D</b> : Steer Left / Right<br>
        <b>↑ / ↓</b> : Steer Up / Down<br>
        <b>W / S</b> (or <b>Shift / Ctrl</b>) : Throttle Up / Down<br>
        <b>Space</b> : Fire Twin Revolver Lasers<br>
        <b>C</b> : Switch Camera (Chase / Cockpit)<br>
        <b>G</b> : God Mode Free Camera (Drag, WASD, Q/E, Shift)<br>
        <b>P</b> : Pause &nbsp;|&nbsp; <b>R</b> : Restart Anytime
      </div>
      <button id="btn-start">RIDE OUT (ENTER)</button>
    `;
    document.getElementById('btn-start').onclick = onStart;
  }

  function showPlaying(showReticle = true) {
    hudEl.style.display = 'flex';
    statusEl.style.display = 'block';
    reticleEl.style.display = showReticle ? 'block' : 'none';
    overlayEl.style.display = 'none';
  }

  function showPaused() {
    hudEl.style.display = 'flex';
    statusEl.style.display = 'block';
    reticleEl.style.display = 'none';
    overlayEl.style.display = 'flex';
    overlayEl.innerHTML = `
      <h1>PAUSED</h1>
      <p>The frontier holds its breath.</p>
      <div style="display:flex; gap:12px;">
        <button id="btn-resume">RESUME (P)</button>
        <button id="btn-restart">RESTART (R)</button>
      </div>
    `;
    document.getElementById('btn-resume').onclick = onResume;
    document.getElementById('btn-restart').onclick = onRestart;
  }

  function showWin(score, lives, elapsedSec) {
    hudEl.style.display = 'flex';
    statusEl.style.display = 'block';
    reticleEl.style.display = 'none';
    overlayEl.style.display = 'flex';
    overlayEl.innerHTML = `
      <h1>FRONTIER REACHED!</h1>
      <p>You made it to Red Canyon Planet in <b>${elapsedSec.toFixed(1)} s</b> with <b>${lives}</b> ${lives === 1 ? 'life' : 'lives'} remaining.</p>
      <p style="font-size:22px; color:#ffbe5c;"><b>Final Score (Bounties): ${score}</b></p>
      <button id="btn-restart">RIDE AGAIN (R)</button>
    `;
    document.getElementById('btn-restart').onclick = onRestart;
  }

  function showGameOver(score, distRemaining) {
    hudEl.style.display = 'flex';
    statusEl.style.display = 'block';
    reticleEl.style.display = 'none';
    overlayEl.style.display = 'flex';
    overlayEl.innerHTML = `
      <h1>SHIP DESTROYED</h1>
      <p>The outlaw asteroid belt claimed your starfighter with <b>${distRemaining} m</b> left to go.</p>
      <p style="font-size:22px; color:#ffbe5c;"><b>Final Score (Bounties): ${score}</b></p>
      <button id="btn-restart">TRY AGAIN (R)</button>
    `;
    document.getElementById('btn-restart').onclick = onRestart;
  }

  function updateHUD({ lives, score, distSurface, speed, statusText, showReticle, reticleX, reticleY }) {
    hudLives.textContent = '★'.repeat(Math.max(0, lives)) + '☆'.repeat(Math.max(0, 3 - lives));
    hudScore.textContent = String(score);
    hudDist.textContent = `${Math.max(0, distSurface)} m`;
    hudSpeed.textContent = `${Math.round(speed)} m/s`;
    statusEl.textContent = statusText;
    reticleEl.style.display = showReticle ? 'block' : 'none';
    if (showReticle) {
      reticleEl.style.left = `${reticleX}px`;
      reticleEl.style.top = `${reticleY}px`;
    }
  }

  return { showStart, showPlaying, showPaused, showWin, showGameOver, updateHUD };
}