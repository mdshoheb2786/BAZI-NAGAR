import * as THREE from '../lib/three.min.js';
import { OrbitControls } from '../lib/three.min.js';
import {
  ORBIT_CAMERA_CONFIG,
  applyOrbitControlsConfig,
  clampCameraOrbit,
  createCityOrbitController,
} from './cameraControls.js';
import { DESTINATIONS } from './cityLayout.js';
import { buildCityWorld } from './cityWorld.js';
import { createCityLife } from './cityLife.js';
import { createHouseSystem, loadResidentsData } from './houseBuilder.js';
import { createExplorerModes } from './modes.js';
import { createUIController } from './ui.js';
import { createAudioManager } from './audioManager.js';

const canvas = document.getElementById('city-canvas');
const loadingScreen = document.getElementById('loading-screen');
const loadingProgressFill = document.getElementById('loading-progress-fill');
const loadingPct = document.getElementById('loading-pct');

const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xbce0fb, 0.00088);

const camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.6, 1900);
camera.position.set(
  ORBIT_CAMERA_CONFIG.defaultPosition.x,
  ORBIT_CAMERA_CONFIG.defaultPosition.y,
  ORBIT_CAMERA_CONFIG.defaultPosition.z
);

const controls = new OrbitControls(camera, canvas);
applyOrbitControlsConfig(controls, THREE, 'orbit');
controls.target.set(
  ORBIT_CAMERA_CONFIG.defaultTarget.x,
  ORBIT_CAMERA_CONFIG.defaultTarget.y,
  ORBIT_CAMERA_CONFIG.defaultTarget.z
);
controls.update();
clampCameraOrbit(camera, controls, { clampBounds: true });

let flyTween = null;
const orbitGestures = createCityOrbitController(camera, controls, canvas, {
  onStart() {
    flyTween = null;
  },
});
orbitGestures.setActive(true);

// Build City World, Living City Traffic/People/Sky, House System, Interactive Modes & WebAudio
const cityWorld = buildCityWorld(scene);
const cityLife = createCityLife(scene);
const houseSystem = createHouseSystem(scene, cityWorld.glassTextures, {
  onOccupancyChange(occupiedPlots) {
    cityWorld.setOccupiedPlots(occupiedPlots);
  },
});
const explorerModes = createExplorerModes(scene);
const audio = createAudioManager();

let lightingMode = 'day'; // 'day' | 'evening' | 'night'
let nightMix = 0;
let eveningMix = 0;
let mySavedUsername = null;
try {
  mySavedUsername = localStorage.getItem('bazinagar_my_house') || null;
} catch {
  mySavedUsername = null;
}

function startCameraFly(destPos, destTarget, duration = 0.95) {
  orbitGestures.resetMotion();
  const prevDamping = controls.enableDamping;
  controls.enableDamping = false;
  controls.update();
  controls.enableDamping = prevDamping;

  flyTween = {
    startPos: camera.position.clone(),
    startTarget: controls.target.clone(),
    endPos: new THREE.Vector3(destPos.x, destPos.y, destPos.z),
    endTarget: new THREE.Vector3(destTarget.x, destTarget.y, destTarget.z),
    elapsed: 0,
    duration,
  };
}

controls.addEventListener('start', () => {
  flyTween = null;
});

function exitExplorerModeIfNeeded() {
  if (explorerModes.getActiveMode() !== 'orbit') {
    explorerModes.setMode('orbit', camera, controls);
    orbitGestures.setActive(true);
    orbitGestures.syncFromCamera();
    ui.setActiveModeUI('orbit', lightingMode);
  }
}

function focusOnHouse(house) {
  if (!house) {
    houseSystem.setHighlightedHouse(null);
    return;
  }

  exitExplorerModeIfNeeded();
  houseSystem.setHighlightedHouse(house);
  mySavedUsername = house.username;
  try {
    localStorage.setItem('bazinagar_my_house', house.username);
  } catch {
    // Ignore storage quota / private mode
  }

  const frontAngle = house.rotY + 0.48;
  const dist = house.camDist;
  const targetY = house.tier === 'burj' ? 30 : house.tier === 'bangla' ? 4.4 : 2.6;
  const camPos = {
    x: house.x + Math.sin(frontAngle) * dist,
    y: house.camHeight,
    z: house.z + Math.cos(frontAngle) * dist,
  };
  const camTarget = { x: house.x, y: targetY, z: house.z };

  startCameraFly(camPos, camTarget, 1.0);
  ui.showHouseCard(house);
}

const ui = createUIController({
  onSearch(query) {
    const match = houseSystem.findByUsername(query);
    if (match) {
      audio.playFoundChime();
      focusOnHouse(match);
    } else {
      houseSystem.setHighlightedHouse(null);
      ui.showNotFound();
    }
  },
  onSelectHouse(house) {
    if (house) audio.playClick();
    focusOnHouse(house);
  },
  onOverview() {
    exitExplorerModeIfNeeded();
    houseSystem.setHighlightedHouse(null);
    const ov = DESTINATIONS.overview;
    startCameraFly(ov.position, ov.target, 1.05);
  },
  onToggleDayNight() {
    lightingMode = lightingMode === 'day' ? 'evening' : lightingMode === 'evening' ? 'night' : 'day';
    ui.setActiveModeUI(explorerModes.getActiveMode(), lightingMode);
  },
  onNavigateDest(destKey) {
    if (destKey === 'mera-ghar') {
      const targetHouse = mySavedUsername ? houseSystem.findByUsername(mySavedUsername) : null;
      if (targetHouse) {
        audio.playFoundChime();
        focusOnHouse(targetHouse);
      } else {
        ui.focusSearchPrompt();
      }
      return;
    }
    const preset = DESTINATIONS[destKey];
    if (!preset) return;
    exitExplorerModeIfNeeded();
    houseSystem.setHighlightedHouse(null);
    ui.hideCards();
    startCameraFly(preset.position, preset.target, 1.0);
  },
  onToggleMode(mode) {
    flyTween = null;
    houseSystem.setHighlightedHouse(null);
    const current = explorerModes.getActiveMode();
    const next = current === mode ? 'orbit' : mode;
    if (next !== 'orbit' && document.activeElement?.tagName === 'BUTTON') {
      document.activeElement.blur();
    }
    if (next !== 'orbit') {
      orbitGestures.setActive(false);
    }
    explorerModes.setMode(next, camera, controls);
    if (next === 'orbit') {
      orbitGestures.setActive(true);
    }
    ui.setActiveModeUI(next, lightingMode);
    if (next === 'orbit') {
      if (current !== 'orbit') {
        startCameraFly(ORBIT_CAMERA_CONFIG.defaultPosition, ORBIT_CAMERA_CONFIG.defaultTarget, 0.85);
      } else {
        orbitGestures.syncFromCamera();
      }
    }
  },
  onShirtColor(hex) {
    explorerModes.setShirtColor(hex);
  },
  onJoystick(x, y) {
    explorerModes.setJoystick(x, y);
  },
  onDriveInput(steer, gas) {
    explorerModes.setDriveInputs(steer, gas);
  },
  onHeliInput(forward, turn, climb) {
    explorerModes.setHeliInputs(forward, turn, climb);
  },
  onToggleSound() {
    const nextMuted = audio.toggleMute();
    ui.setSoundMuted(nextMuted);
    if (!nextMuted) audio.playClick();
  },
  onUiClick() {
    audio.playClick();
  },
  capture3DSnapshot() {
    if (flyTween) {
      camera.position.copy(flyTween.endPos);
      controls.target.copy(flyTween.endTarget);
      controls.update();
      orbitGestures.syncFromCamera();
      flyTween = null;
    }
    renderer.render(scene, camera);
    return canvas;
  },
});

ui.setSoundMuted(audio.isMuted());

// Browser audio unlock on first tap after the loading screen fades away
let loadingDismissed = false;
function handleFirstGesture(e) {
  if (!loadingDismissed) return;
  const target = e.target;
  const isSoundBtn = Boolean(target && typeof target.closest === 'function' && target.closest('#btn-sound'));
  const nextMuted = audio.unlockOnFirstTap(isSoundBtn);
  ui.setSoundMuted(nextMuted);
}
window.addEventListener('pointerdown', handleFirstGesture, { passive: true });
window.addEventListener('touchend', handleFirstGesture, { passive: true });
window.addEventListener('keydown', () => {
  if (!loadingDismissed) return;
  const nextMuted = audio.unlockOnFirstTap(false);
  ui.setSoundMuted(nextMuted);
});

// Tap-to-inspect a house directly in 3D (single-finger / primary click tap only)
const raycaster = new THREE.Raycaster();
const pointerNDC = new THREE.Vector2();
const activeCanvasPointers = new Set();
let downPt = null;
let downPointerId = null;
let multiTouchTapBlocked = false;

canvas.addEventListener('pointerdown', (e) => {
  activeCanvasPointers.add(e.pointerId);
  if (activeCanvasPointers.size > 1) {
    multiTouchTapBlocked = true;
    downPt = null;
    downPointerId = null;
    return;
  }
  if (e.pointerType === 'mouse' && e.button !== 0) {
    downPt = null;
    downPointerId = null;
    return;
  }
  multiTouchTapBlocked = false;
  downPointerId = e.pointerId;
  downPt = { x: e.clientX, y: e.clientY };
});

canvas.addEventListener('pointerup', (e) => {
  activeCanvasPointers.delete(e.pointerId);
  if (multiTouchTapBlocked || e.pointerId !== downPointerId || !downPt) {
    if (activeCanvasPointers.size === 0) multiTouchTapBlocked = false;
    downPt = null;
    downPointerId = null;
    return;
  }
  const moveDist = Math.hypot(e.clientX - downPt.x, e.clientY - downPt.y);
  downPt = null;
  downPointerId = null;
  if (moveDist > 7) return;

  ui.closePopovers();
  const hitsMeshes = houseSystem.getHitMeshes();
  if (hitsMeshes.length === 0) return;

  const rect = canvas.getBoundingClientRect();
  pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointerNDC, camera);
  const hits = raycaster.intersectObjects(hitsMeshes, false);
  if (hits.length > 0 && hits[0].object.userData.houseRecord) {
    audio.playClick();
    focusOnHouse(hits[0].object.userData.houseRecord);
  }
});

canvas.addEventListener('pointercancel', (e) => {
  activeCanvasPointers.delete(e.pointerId);
  if (activeCanvasPointers.size === 0) multiTouchTapBlocked = false;
  downPt = null;
  downPointerId = null;
});

// Desktop Keyboard support for Ghoomo, Gaadi & Helicopter
window.addEventListener('keydown', (e) => {
  if (document.activeElement && document.activeElement.tagName === 'INPUT') return;
  if (
    explorerModes.getActiveMode() !== 'orbit' &&
    (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'ArrowDown' || e.code === 'ArrowLeft' || e.code === 'ArrowRight')
  ) {
    e.preventDefault();
  }
  explorerModes.setKey(e.code, true);
});
window.addEventListener('keyup', (e) => {
  explorerModes.setKey(e.code, false);
});
window.addEventListener('blur', () => {
  explorerModes.clearKeys();
  activeCanvasPointers.clear();
  orbitGestures.cancelActivePointers();
});

function handleResize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(w, h, false);
}
window.addEventListener('resize', handleResize);

// 4-5 second Loading Screen state & Live Residents Fetch (remote raw URL -> local fallback)
const MIN_LOADING_MS = 4200;
let residentsReady = false;
let warmupFrames = 0;
let loadingCompleteTriggered = false;

async function initResidents() {
  try {
    const residents = await loadResidentsData();
    const houses = houseSystem.populate(residents);
    const newTodayCount = houses.filter((h) => h.isNewToday).length;
    ui.setHouseCount(houses.length, newTodayCount);
    ui.buildHouseLabels(houses);
  } finally {
    residentsReady = true;
  }
}
initResidents();

function updateLoadingOverlay(nowMs) {
  if (loadingDismissed || !loadingScreen) return;

  // Measure from page navigation start (performance.now() = 0 at navigation start)
  const elapsedMs = nowMs;
  const timeFrac = Math.min(1, elapsedMs / MIN_LOADING_MS);
  const easedTime = 1 - Math.pow(1 - timeFrac, 2.2);

  let pct = Math.min(88, Math.round(easedTime * 88));
  if (residentsReady) {
    pct = Math.max(pct, Math.min(96, Math.round(easedTime * 96)));
  }

  const cityReady = residentsReady && warmupFrames >= 3;
  if (elapsedMs >= MIN_LOADING_MS && cityReady) {
    pct = 100;
    if (!loadingCompleteTriggered) {
      loadingCompleteTriggered = true;
      setTimeout(() => {
        loadingDismissed = true;
        loadingScreen.classList.add('is-fading');
        setTimeout(() => {
          loadingScreen.classList.add('hidden');
        }, 680);
      }, 150);
    }
  }

  if (loadingProgressFill) loadingProgressFill.style.width = `${pct}%`;
  if (loadingPct) loadingPct.textContent = `${pct}%`;
}

// Smooth 60fps Main Render Loop
const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);

  const dt = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.elapsedTime;

  const targetNight = lightingMode === 'night' ? 1 : 0;
  const targetEvening = lightingMode === 'evening' ? 1 : 0;

  if (Math.abs(nightMix - targetNight) > 0.001) {
    nightMix += (targetNight - nightMix) * Math.min(1, dt * 4.5);
  } else {
    nightMix = targetNight;
  }

  if (Math.abs(eveningMix - targetEvening) > 0.001) {
    eveningMix += (targetEvening - eveningMix) * Math.min(1, dt * 4.5);
  } else {
    eveningMix = targetEvening;
  }

  if (flyTween) {
    flyTween.elapsed += dt;
    const rawT = Math.min(1, flyTween.elapsed / flyTween.duration);
    const t = rawT < 0.5 ? 4 * rawT * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 3) / 2;
    camera.position.lerpVectors(flyTween.startPos, flyTween.endPos, t);
    controls.target.lerpVectors(flyTween.startTarget, flyTween.endTarget, t);
    camera.up.set(0, 1, 0);
    if (camera.position.y < ORBIT_CAMERA_CONFIG.minCameraY) {
      camera.position.y = ORBIT_CAMERA_CONFIG.minCameraY;
    }
    camera.lookAt(controls.target);
    if (rawT >= 1) {
      flyTween = null;
      clampCameraOrbit(camera, controls, { clampBounds: true });
      const prevDamping = controls.enableDamping;
      controls.enableDamping = false;
      controls.update();
      controls.enableDamping = prevDamping;
      orbitGestures.syncFromCamera();
    }
  }

  explorerModes.update(dt, elapsed, nightMix, camera, controls, houseSystem.getHouses(), eveningMix);

  const activeMode = explorerModes.getActiveMode();
  if (!flyTween) {
    if (activeMode === 'orbit') {
      orbitGestures.update(dt);
    } else if (activeMode !== 'helicopter') {
      controls.update();
      clampCameraOrbit(camera, controls, {
        minCameraY: 2.2,
      });
    }
  }

  cityWorld.setShadowFocus(controls.target.x, controls.target.z);
  cityWorld.update(elapsed, nightMix, eveningMix);
  cityLife.update(dt, elapsed, nightMix, eveningMix);
  houseSystem.update(elapsed, nightMix, eveningMix);

  renderer.render(scene, camera);
  warmupFrames++;
  updateLoadingOverlay(performance.now());

  if (loadingDismissed) {
    ui.updateHouseLabels(camera, window.innerWidth, window.innerHeight);
  }

  const audioState = explorerModes.getAudioState();
  const listenerX =
    activeMode === 'gaadi'
      ? audioState.carX
      : activeMode === 'ghoomo'
        ? audioState.walkerX
        : activeMode === 'helicopter'
          ? audioState.heliX
          : controls.target.x * 0.72 + camera.position.x * 0.28;
  const listenerZ =
    activeMode === 'gaadi'
      ? audioState.carZ
      : activeMode === 'ghoomo'
        ? audioState.walkerZ
        : activeMode === 'helicopter'
          ? audioState.heliZ
          : controls.target.z * 0.72 + camera.position.z * 0.28;

  audio.update({
    mode: activeMode,
    carSpeed: audioState.carSpeed,
    carGas: audioState.carGas,
    carSteer: audioState.carSteer,
    heliLoad: audioState.heliLoad,
    walkPhase: audioState.walkPhase,
    walkSpeed: audioState.walkSpeed,
    cameraY: camera.position.y,
    listenerX,
    listenerZ,
    nightMix,
    eveningMix,
    dt,
    isLoading: !loadingDismissed,
  });
}

animate();
