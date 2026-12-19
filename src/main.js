import * as THREE from '../lib/three.min.js';
import { OrbitControls } from '../lib/three.min.js';
import {
  ORBIT_CAMERA_CONFIG,
  applyOrbitControlsConfig,
  clampCameraOrbit,
  createCityOrbitController,
} from './cameraControls.js';
import { DESTINATIONS, METRO_STATIONS, PLACES, ATM_BOOTHS, CITY_GATE } from './cityLayout.js';
import {
  DAY_CYCLE_DURATION_SEC,
  DAY_PRESET_PHASE,
  NIGHT_PRESET_PHASE,
  buildCityWorld,
  evaluateDayNightCycle,
} from './cityWorld.js';
import { createCityLife } from './cityLife.js';
import { createHouseSystem, loadResidentsData, getTodayDateString, computeHouseFocusCamera } from './houseBuilder.js';
import { createMetroSystem } from './metroSystem.js';
import { createPlacesWorld } from './placesWorld.js';
import { createEconomyManager, METRO_TICKET_PRICE } from './economy.js';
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
scene.fog = new THREE.FogExp2(0xbce0fb, 0.00128);

const camera = new THREE.PerspectiveCamera(48, window.innerWidth / window.innerHeight, 0.6, 14000);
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
    houseSystem.flushConstructionDelay();
  },
});
orbitGestures.setActive(true);

// Build City World, Living City Traffic/People/Sky, Metro, Places, Economy, House System, Interactive Modes & WebAudio
const cityWorld = buildCityWorld(scene);
const audio = createAudioManager();
const cityLife = createCityLife(scene, {
  onCarHorn({ x, z, intensity }) {
    audio.triggerTrafficHornAt(x, z, intensity);
  },
});
const metroSystem = createMetroSystem(scene);
const placesWorld = createPlacesWorld(scene);
const economy = createEconomyManager({ getTodayDateString });
const houseSystem = createHouseSystem(scene, cityWorld.glassTextures, {
  onOccupancyChange(occupiedPlots) {
    cityWorld.setOccupiedPlots(occupiedPlots);
  },
  onConstructionStart(house) {
    if (house?.usernameLower) {
      pendingRiseUsernames.delete(house.usernameLower);
    }
    if (loadingDismissed) {
      audio.playBuildRise(house?.tier);
    }
  },
  onConstructionComplete(house) {
    if (house?.usernameLower) {
      pendingRiseUsernames.delete(house.usernameLower);
    }
  },
});
const explorerModes = createExplorerModes(scene, { metroSystem });

let dayNightPhase = DAY_PRESET_PHASE;
let lightingMode = 'day'; // 'day' | 'evening' | 'night'
let lastAppliedUiLighting = 'day';
let nightMix = 0;
let eveningMix = 0;

let weatherMode = 'clear'; // 'clear' | 'rain'
let rainMix = 0;
let weatherAutoTimer = 52;
let weatherTransitionFast = false;
let mySavedUsername = null;
try {
  mySavedUsername = localStorage.getItem('bazinagar_my_house') || null;
} catch {
  mySavedUsername = null;
}

let waitingStationId = null;
let metroAlightArmed = false;
let lastProximityStationId = null;

function getFocusCoords() {
  const activeMode = explorerModes.getActiveMode();
  const st = explorerModes.getAudioState();
  if (activeMode === 'gaadi') return { x: st.carX, z: st.carZ };
  if (activeMode === 'ghoomo') return { x: st.walkerX, z: st.walkerZ };
  if (activeMode === 'helicopter') return { x: st.heliX, z: st.heliZ };
  if (activeMode === 'metro') {
    const c1 = metroSystem.getTrainState().coach1;
    return { x: c1.x, z: c1.z };
  }
  return { x: controls.target.x, z: controls.target.z };
}

function buildPlaceCardPayload(placeId) {
  const base = PLACES.find((p) => p.id === placeId);
  if (!base) return null;
  if (placeId === 'hisaab-bank') {
    return {
      ...base,
      boardText: '🧮 साप्ताहिक हिसाब: 3 मेट्रो टिकट (20🪙) + 2 चाय (15🪙) = कितने सिक्के?',
      answerText: '💡 जवाब: 90 सिक्के (🪙 90)!',
    };
  }
  if (placeId === 'bazi-park') {
    return {
      ...base,
      boardText: '🎡 झूले झूलो, तालाब देखो और 📸 "BAZI NAGAR" सेल्फ़ी बोर्ड पर फोटो लो!',
      answerText: '',
    };
  }
  return {
    ...base,
    boardText: '☕ गरमा-गरम अदरक चाय · बन मस्का · समोसा — नुक्कड़ की रौनक!',
    answerText: '',
  };
}

function openStationDock(station, extra = {}) {
  if (!station) return;
  const ts = metroSystem.getTrainState();
  const isStoppedHere = ts.isStoppedAtStation && ts.currentStation?.id === station.id;
  ui.showMetroStationCard({
    station,
    etaSec: metroSystem.getStationEtaSec(station.id),
    isStopped: isStoppedHere,
    hasTicket: economy.hasMetroTicket(),
    coins: economy.getBalance(),
    waitingForTrain: waitingStationId === station.id,
    showNeedAtm: Boolean(extra.showNeedAtm),
  });
}

function boardMetroNow() {
  waitingStationId = null;
  metroAlightArmed = false;
  economy.consumeMetroTicket();
  ui.hideMetroStationCard();
  ui.hideCards();
  flyTween = null;
  orbitGestures.setActive(false);
  explorerModes.setMode('metro', camera, controls);
  ui.setActiveModeUI('metro', lightingMode);
  const ts = metroSystem.getTrainState();
  const nextSt = ts.nextStation || METRO_STATIONS[0];
  ui.updateMetroRideHUD({
    nextStationLabel: `${nextSt.nameHi} (${nextSt.nameEn})`,
    doorsOpen: ts.isStoppedAtStation,
    alightArmed: false,
  });
  ui.showToast(`🚇 बाज़ी नगर मेट्रो में स्वागत है! Agla station: ${nextSt.nameHi}`, { durationMs: 3600 });
}

function alightFromMetroAt(station) {
  const st = station || metroSystem.getNearestStation(camera.position.x, camera.position.z).station;
  metroAlightArmed = false;
  waitingStationId = null;
  flyTween = null;
  orbitGestures.setActive(false);
  explorerModes.setMode('ghoomo', camera, controls, {
    nearPos: { x: st.exitX, z: st.exitZ, rotY: st.sideSign < 0 ? -Math.PI / 2 : Math.PI / 2 },
    houses: houseSystem.getHouses(),
  });
  ui.setActiveModeUI('ghoomo', lightingMode);
  ui.showToast(`🚪 ${st.nameHi} (${st.nameEn}) par utar gaye!`, { durationMs: 3200 });
}

function guideToNearestAtm(refX, refZ) {
  exitExplorerModeIfNeeded();
  ui.hideCards();
  const { atm } = placesWorld.getNearestAtm(refX, refZ);
  const sinY = Math.sin(atm.rotY);
  const cosY = Math.cos(atm.rotY);
  const camPos = {
    x: atm.x + sinY * 10.5 + 3.0,
    y: 7.5,
    z: atm.z + cosY * 10.5 + 3.0,
  };
  startCameraFly(camPos, { x: atm.x, y: 1.5, z: atm.z }, 0.95);
  ui.showToast(`🏧 ${atm.label} par aao aur sikke nikalo!`, {
    actionLabel: '🏧 ATM kholo',
    onAction() {
      ui.openAtmModal({ label: atm.label, balance: economy.getBalance() });
    },
    durationMs: 6500,
  });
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
  houseSystem.flushConstructionDelay();
});

function exitExplorerModeIfNeeded() {
  if (explorerModes.getActiveMode() !== 'orbit') {
    metroAlightArmed = false;
    waitingStationId = null;
    explorerModes.setMode('orbit', camera, controls);
    orbitGestures.setActive(true);
    orbitGestures.syncFromCamera();
    ui.setActiveModeUI('orbit', lightingMode);
  }
}

let currentSelectedUsername = null;

function focusOnHouse(house, { fromSearch = false } = {}) {
  if (!house) {
    currentSelectedUsername = null;
    houseSystem.completeDelayedConstructions();
    houseSystem.setHighlightedHouse(null);
    return;
  }

  exitExplorerModeIfNeeded();
  currentSelectedUsername = house.usernameLower;
  pendingRiseUsernames.delete(house.usernameLower);
  houseSystem.completeDelayedConstructions(house);
  houseSystem.setHighlightedHouse(house);
  mySavedUsername = house.username;
  try {
    localStorage.setItem('bazinagar_my_house', house.username);
  } catch {
    // Ignore storage quota / private mode
  }

  if (fromSearch) {
    const bonus = economy.awardHouseFoundBonus(house.username);
    if (bonus.awarded) {
      audio.playCoinSound();
      ui.setCoinBalance(bonus.balance, true);
      ui.showToast(`🏠 +${bonus.amount} 🪙 Apna ghar dhoondhne par mile!`, { durationMs: 3600 });
    }
  }

  const { position: camPos, target: camTarget } = computeHouseFocusCamera(house);
  const travelDist = Math.hypot(
    camera.position.x - camPos.x,
    camera.position.y - camPos.y,
    camera.position.z - camPos.z
  );
  const targetDist = Math.hypot(
    controls.target.x - camTarget.x,
    controls.target.y - camTarget.y,
    controls.target.z - camTarget.z
  );
  const needsFly = travelDist > 6 || targetDist > 4;
  const flyDuration = needsFly ? 1.0 : 0.35;
  const riseDelay = needsFly ? 0.62 : 0;

  houseSystem.startConstruction(house, { delaySec: riseDelay });
  startCameraFly(camPos, camTarget, flyDuration);
  ui.showHouseCard(house);
}

function startModeNearHouse(mode, house) {
  if (!house) return;
  flyTween = null;
  houseSystem.completeConstruction(house);
  if (document.activeElement?.tagName === 'BUTTON') {
    document.activeElement.blur();
  }
  orbitGestures.setActive(false);
  currentSelectedUsername = house.usernameLower;
  houseSystem.setHighlightedHouse(house);
  explorerModes.setMode(mode, camera, controls, {
    nearHouse: house,
    houses: houseSystem.getHouses(),
  });
  ui.setActiveModeUI(mode, lightingMode);
}

const ui = createUIController({
  onSearch(query) {
    const match = houseSystem.findByUsername(query) || houseSystem.searchSuggestions(query, 1)[0] || null;
    if (match) {
      audio.playFoundChime();
      focusOnHouse(match, { fromSearch: true });
    } else {
      currentSelectedUsername = null;
      houseSystem.setHighlightedHouse(null);
      ui.showNotFound();
    }
  },
  getSearchSuggestions(query) {
    return houseSystem.searchSuggestions(query, 20);
  },
  onSelectHouse(house) {
    if (house) audio.playFoundChime();
    focusOnHouse(house, { fromSearch: Boolean(house) });
  },
  onHouseColor(house, colorHex) {
    if (!house) return;
    const res = houseSystem.setHouseColor(house.username, colorHex);
    audio.playFoundChime();
    ui.showToast(
      res.color ? `🎨 @${house.username} ka ghar saja diya!` : `🏠 @${house.username} ka asli rang wapas!`,
      { durationMs: 2600 }
    );
  },
  onDriveNearHouse(house) {
    startModeNearHouse('gaadi', house);
  },
  onWalkNearHouse(house) {
    startModeNearHouse('ghoomo', house);
  },
  onOverview() {
    exitExplorerModeIfNeeded();
    currentSelectedUsername = null;
    houseSystem.completeDelayedConstructions();
    houseSystem.setHighlightedHouse(null);
    const ov = DESTINATIONS.overview;
    startCameraFly(ov.position, ov.target, 1.05);
  },
  onToggleDayNight() {
    dayNightPhase = lightingMode === 'night' ? DAY_PRESET_PHASE : NIGHT_PRESET_PHASE;
    const cycle = evaluateDayNightCycle(dayNightPhase);
    lightingMode = cycle.mode;
    nightMix = cycle.nightMix;
    eveningMix = cycle.eveningMix;
    lastAppliedUiLighting = lightingMode;
    ui.setActiveModeUI(explorerModes.getActiveMode(), lightingMode);
  },
  onToggleWeather() {
    weatherMode = weatherMode === 'rain' ? 'clear' : 'rain';
    weatherAutoTimer = weatherMode === 'rain' ? 45 : 65;
    weatherTransitionFast = true;
    ui.setWeatherUI(weatherMode);
  },
  onNavigateDest(destKey) {
    if (destKey === 'metro-station') {
      exitExplorerModeIfNeeded();
      const { x, z } = getFocusCoords();
      const { station } = metroSystem.getNearestStation(x, z);
      const camPos = {
        x: station.x + station.sideSign * 30,
        y: 22,
        z: station.z + 28,
      };
      startCameraFly(camPos, { x: station.x + station.sideSign * 4, y: 3.5, z: station.z }, 1.0);
      openStationDock(station);
      return;
    }
    if (destKey === 'atm') {
      const { x, z } = getFocusCoords();
      guideToNearestAtm(x, z);
      return;
    }
    if (destKey === 'mera-ghar') {
      const targetHouse = mySavedUsername ? houseSystem.findByUsername(mySavedUsername) : null;
      if (targetHouse) {
        audio.playFoundChime();
        focusOnHouse(targetHouse, { fromSearch: true });
      } else {
        ui.focusSearchPrompt();
      }
      return;
    }
    const preset = DESTINATIONS[destKey];
    if (!preset) return;
    exitExplorerModeIfNeeded();
    currentSelectedUsername = null;
    houseSystem.completeDelayedConstructions();
    houseSystem.setHighlightedHouse(null);
    ui.hideCards();
    startCameraFly(preset.position, preset.target, 1.0);
    if (destKey === 'city-gate') {
      showCityGateBoardCard();
    }
  },
  onToggleMode(mode) {
    flyTween = null;
    currentSelectedUsername = null;
    houseSystem.completeDelayedConstructions();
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
  onExitVehicle(fromMode) {
    flyTween = null;
    currentSelectedUsername = null;
    houseSystem.completeDelayedConstructions();
    houseSystem.setHighlightedHouse(null);
    if (document.activeElement?.tagName === 'BUTTON') {
      document.activeElement.blur();
    }
    if (fromMode === 'gaadi' && explorerModes.getActiveMode() === 'gaadi') {
      // Gaadi se utro: wahi jagah paidal mode, gaadi ke side me khade hokar
      const car = explorerModes.getCarState();
      const sideX = Math.cos(car.rotY) * 2.8;
      const sideZ = -Math.sin(car.rotY) * 2.8;
      orbitGestures.setActive(false);
      explorerModes.setMode('ghoomo', camera, controls, {
        nearPos: { x: car.x + sideX, z: car.z + sideZ, rotY: car.rotY },
        houses: houseSystem.getHouses(),
      });
      ui.setActiveModeUI('ghoomo', lightingMode);
      ui.showToast('🚗 Gaadi se utar gaye! Ab paidal ghoomo 🚶', { durationMs: 3000 });
      return;
    }
    // Helicopter se utro: normal sheher (orbit) view par wapas
    explorerModes.setMode('orbit', camera, controls);
    orbitGestures.setActive(true);
    ui.setActiveModeUI('orbit', lightingMode);
    startCameraFly(ORBIT_CAMERA_CONFIG.defaultPosition, ORBIT_CAMERA_CONFIG.defaultTarget, 0.85);
    ui.showToast('🚁 Helicopter se utar gaye! Poora sheher saamne hai 🏙️', { durationMs: 3000 });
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
  onClaimDailyBonus() {
    const res = economy.claimDailyBonus();
    if (res.claimed) {
      audio.playCoinSound();
      ui.setCoinBalance(res.balance, true);
      ui.setDailyBonusVisible(false);
      ui.showToast(`🎁 +${res.amount} 🪙 Rozana Visit Bonus mil gaya!`, { durationMs: 3600 });
    }
  },
  onCoinPillClick() {
    const bal = economy.getBalance();
    const { x, z } = getFocusCoords();
    ui.showToast(`🪙 Tumhare paas ${bal} Sikke hain!`, {
      actionLabel: '🏧 ATM jao',
      onAction() {
        guideToNearestAtm(x, z);
      },
      durationMs: 4200,
    });
  },
  onGotoMetro() {
    exitExplorerModeIfNeeded();
    const { x, z } = getFocusCoords();
    const { station } = metroSystem.getNearestStation(x, z);
    const camPos = {
      x: station.x + station.sideSign * 30,
      y: 22,
      z: station.z + 28,
    };
    startCameraFly(camPos, { x: station.x + station.sideSign * 4, y: 3.5, z: station.z }, 1.0);
    openStationDock(station);
  },
  onBuyMetroTicket(stationId) {
    const station = METRO_STATIONS.find((s) => s.id === stationId) || METRO_STATIONS[0];
    const res = economy.buyMetroTicket(METRO_TICKET_PRICE);
    if (res.ok) {
      audio.playCoinSound();
      ui.setCoinBalance(res.balance, true);
      openStationDock(station);
      ui.showToast('🎟️ Metro Ticket mil gaya! Ab "Metro me baitho" dabao.', { durationMs: 3400 });
    } else {
      openStationDock(station, { showNeedAtm: true });
      ui.showToast('⚠️ Pehle ATM se paise nikalo!', {
        actionLabel: '🏧 Paas wale ATM jao',
        onAction() {
          guideToNearestAtm(station.x, station.z);
        },
        durationMs: 5200,
      });
    }
  },
  onBoardMetro(stationId) {
    const station = METRO_STATIONS.find((s) => s.id === stationId) || METRO_STATIONS[0];
    if (waitingStationId === station.id) {
      waitingStationId = null;
      openStationDock(station);
      return;
    }
    if (!economy.hasMetroTicket()) {
      if (economy.getBalance() < METRO_TICKET_PRICE) {
        openStationDock(station, { showNeedAtm: true });
        ui.showToast('⚠️ Pehle ATM se paise nikalo!', {
          actionLabel: '🏧 Paas wale ATM jao',
          onAction() {
            guideToNearestAtm(station.x, station.z);
          },
          durationMs: 5200,
        });
      } else {
        openStationDock(station);
        ui.showToast('🎟️ Boarding free nahi hai — pehle 20 🪙 ka Ticket lo!', { durationMs: 3600 });
      }
      return;
    }

    const ts = metroSystem.getTrainState();
    if (ts.isStoppedAtStation && ts.currentStation?.id === station.id) {
      boardMetroNow();
    } else {
      waitingStationId = station.id;
      openStationDock(station);
      ui.showToast(`⏳ ${station.nameHi} par train ka intezaar...`, { durationMs: 3200 });
    }
  },
  onGotoNearestAtm(stationId) {
    const st = METRO_STATIONS.find((s) => s.id === stationId);
    const pt = st ? { x: st.x, z: st.z } : getFocusCoords();
    guideToNearestAtm(pt.x, pt.z);
  },
  onAlightMetro() {
    if (explorerModes.getActiveMode() !== 'metro') return;
    const ts = metroSystem.getTrainState();
    if (ts.isStoppedAtStation && ts.currentStation) {
      alightFromMetroAt(ts.currentStation);
      return;
    }
    metroAlightArmed = !metroAlightArmed;
    const nextSt = ts.nextStation || METRO_STATIONS[0];
    ui.updateMetroRideHUD({
      nextStationLabel: `${nextSt.nameHi} (${nextSt.nameEn})`,
      doorsOpen: false,
      alightArmed: metroAlightArmed,
    });
    if (metroAlightArmed) {
      ui.showToast(`🔔 Agle station (${nextSt.nameHi}) par train rukte hi utar jayenge!`, { durationMs: 3200 });
    }
  },
  onAtmWithdraw(amount, pin) {
    const res = economy.withdrawFromAtm(amount, pin);
    if (res.ok) {
      audio.playAtmCashOut();
      ui.setCoinBalance(res.balance, true);
    }
    return res;
  },
  onDriveNearPlace(place) {
    if (!place) return;
    flyTween = null;
    orbitGestures.setActive(false);
    explorerModes.setMode('gaadi', camera, controls, {
      nearPos: { x: place.x, z: place.z },
      houses: houseSystem.getHouses(),
    });
    ui.setActiveModeUI('gaadi', lightingMode);
  },
  onWalkNearPlace(place) {
    if (!place) return;
    flyTween = null;
    orbitGestures.setActive(false);
    const northFront = place.id === 'hisaab-bank' || place.id === 'bazi-park';
    const spawnZ = northFront ? place.z - 8.5 : place.z + 8.5;
    const spawnYaw = northFront ? 0 : Math.PI;
    explorerModes.setMode('ghoomo', camera, controls, {
      nearPos: { x: place.x, z: spawnZ, rotY: spawnYaw },
      houses: houseSystem.getHouses(),
    });
    ui.setActiveModeUI('ghoomo', lightingMode);
  },
  capture3DSnapshot() {
    houseSystem.completeAllConstructions();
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
  onReturnToHouse(house) {
    if (!house) return;
    exitExplorerModeIfNeeded();
    currentSelectedUsername = house.usernameLower;
    houseSystem.setHighlightedHouse(house);
    houseSystem.startConstruction(house, { delaySec: 0 });
  },
});

ui.setSoundMuted(audio.isMuted());
ui.setWeatherUI(weatherMode);
ui.setCoinBalance(economy.getBalance(), false);

metroSystem.setEventHandlers({
  onArrival({ station }) {
    const active = explorerModes.getActiveMode();
    const { x, z } = getFocusCoords();
    const near = active === 'metro' || Math.hypot(x - station.x, z - station.z) < 95;
    if (near) {
      audio.playMetroArrival();
    }
    if (active === 'metro') {
      if (metroAlightArmed) {
        alightFromMetroAt(station);
      } else {
        ui.showToast(`🚉 ${station.nameHi} (${station.nameEn}) — Darwaze khul rahe hain`, { durationMs: 3200 });
      }
    } else if (waitingStationId === station.id && economy.hasMetroTicket()) {
      boardMetroNow();
    }
  },
  onDoorsOpen({ station }) {
    const active = explorerModes.getActiveMode();
    const { x, z } = getFocusCoords();
    if (active === 'metro' || Math.hypot(x - station.x, z - station.z) < 95) {
      audio.playMetroDoorBeep();
    }
  },
  onDoorsClose({ nextStation }) {
    const active = explorerModes.getActiveMode();
    const { x, z } = getFocusCoords();
    if (active === 'metro' || Math.hypot(x - nextStation.x, z - nextStation.z) < 120 || waitingStationId) {
      audio.playMetroDoorBeep();
      audio.playMetroAnnouncementDing();
      ui.showToast(`🔔 Agla station: ${nextStation.nameHi} (${nextStation.nameEn})`, { durationMs: 3800 });
    }
  },
});

function claimKhazanaNow() {
  const todayStr = getTodayDateString();
  const res = economy.claimKhazana(todayStr);
  if (!res.claimed) return false;
  audio.playCoinSound();
  placesWorld.setKhazanaState({ todayStr, claimed: true });
  ui.setCoinBalance(res.balance, true);
  ui.showToast(`✨ Khazana mila! +${res.amount} 🪙 sikke mile!`, { durationMs: 4200 });
  return true;
}

function showCityGateBoardCard() {
  const summary = cityWorld.getGateBoardSummary();
  const namesLine =
    summary.residents.length > 0
      ? summary.residents.map((r) => `@${r.username}`).join(' · ')
      : 'Swagat hai Bazi Nagar me!';
  const heading =
    summary.mode === 'today'
      ? `✨ आज के नए निवासी (${summary.totalMatched}): ${namesLine}`
      : `✨ नए निवासी (Latest): ${namesLine}`;
  ui.showPlaceCard({
    id: 'city-gate',
    nameHi: CITY_GATE.nameHi,
    nameEn: CITY_GATE.nameEn,
    x: CITY_GATE.x,
    z: CITY_GATE.z,
    description: 'Bazi Nagar ka mukhya swagat dwar aur Aaj ke Naye Niwasi board.',
    boardText: heading,
    answerText: '',
  });
}

// Browser audio unlock on first tap after the loading screen fades away
let loadingDismissed = false;
function handleFirstGesture(e) {
  if (!loadingDismissed) return;
  const target = e?.target;
  const isSoundBtn = Boolean(target && typeof target.closest === 'function' && target.closest('#btn-sound'));
  const nextMuted = audio.unlockOnFirstTap(isSoundBtn);
  ui.setSoundMuted(nextMuted);
}
window.addEventListener('pointerdown', handleFirstGesture, { passive: true });
window.addEventListener('touchend', handleFirstGesture, { passive: true });
window.addEventListener('click', handleFirstGesture, { passive: true });
window.addEventListener('keydown', handleFirstGesture);

// Tap-to-inspect a house directly in 3D (single-finger / primary click tap only)
const raycaster = new THREE.Raycaster();
const pointerNDC = new THREE.Vector2();
const activeCanvasPointers = new Set();
let downPt = null;
let lastDragPt = null;
let downPointerId = null;
let multiTouchTapBlocked = false;

canvas.addEventListener('pointerdown', (e) => {
  activeCanvasPointers.add(e.pointerId);
  if (activeCanvasPointers.size > 1) {
    multiTouchTapBlocked = true;
    downPt = null;
    lastDragPt = null;
    downPointerId = null;
    return;
  }
  if (e.pointerType === 'mouse' && e.button !== 0) {
    downPt = null;
    lastDragPt = null;
    downPointerId = null;
    return;
  }
  multiTouchTapBlocked = false;
  downPointerId = e.pointerId;
  downPt = { x: e.clientX, y: e.clientY };
  lastDragPt = { x: e.clientX, y: e.clientY };
});

canvas.addEventListener('pointermove', (e) => {
  if (explorerModes.getActiveMode() !== 'metro' || e.pointerId !== downPointerId || !lastDragPt) return;
  const dx = e.clientX - lastDragPt.x;
  const dy = e.clientY - lastDragPt.y;
  lastDragPt = { x: e.clientX, y: e.clientY };
  explorerModes.addMetroLookDelta(dx, dy);
});

canvas.addEventListener('pointerup', (e) => {
  activeCanvasPointers.delete(e.pointerId);
  if (multiTouchTapBlocked || e.pointerId !== downPointerId || !downPt) {
    if (activeCanvasPointers.size === 0) multiTouchTapBlocked = false;
    downPt = null;
    lastDragPt = null;
    downPointerId = null;
    return;
  }
  const moveDist = Math.hypot(e.clientX - downPt.x, e.clientY - downPt.y);
  downPt = null;
  lastDragPt = null;
  downPointerId = null;
  if (moveDist > 7) return;
  if (explorerModes.getActiveMode() === 'metro') return;

  ui.closePopovers();
  const hitsMeshes = [
    ...houseSystem.getHitMeshes(),
    ...placesWorld.getInteractiveMeshes(),
    ...metroSystem.getInteractiveMeshes(),
    ...cityWorld.getGateInteractiveMeshes(),
  ];
  if (hitsMeshes.length === 0) return;

  const rect = canvas.getBoundingClientRect();
  pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  raycaster.setFromCamera(pointerNDC, camera);
  const hits = raycaster.intersectObjects(hitsMeshes, false);
  if (hits.length === 0) return;

  const topHit = hits[0];
  const ud = topHit.object.userData || {};

  if (ud.isKhazana) {
    claimKhazanaNow();
    return;
  }
  if (ud.isCityGateBoard) {
    audio.playClick();
    showCityGateBoardCard();
    return;
  }

  if (ud.isAtmInst) {
    const atm = ATM_BOOTHS[topHit.instanceId] || ATM_BOOTHS[0];
    audio.playClick();
    ui.openAtmModal({ label: atm.label, balance: economy.getBalance() });
    return;
  }
  if (ud.isTicketKioskInst || ud.isMetroStationInst) {
    const st = METRO_STATIONS[topHit.instanceId] || METRO_STATIONS[0];
    audio.playClick();
    openStationDock(st);
    return;
  }
  if (ud.metroStationId) {
    const st = METRO_STATIONS.find((s) => s.id === ud.metroStationId) || METRO_STATIONS[0];
    audio.playClick();
    openStationDock(st);
    return;
  }
  if (ud.placeId) {
    const payload = buildPlaceCardPayload(ud.placeId);
    if (payload) {
      audio.playClick();
      ui.showPlaceCard(payload);
    }
    return;
  }
  if (ud.houseRecord) {
    audio.playClick();
    focusOnHouse(ud.houseRecord);
  }
});

canvas.addEventListener('pointercancel', (e) => {
  activeCanvasPointers.delete(e.pointerId);
  if (activeCanvasPointers.size === 0) multiTouchTapBlocked = false;
  downPt = null;
  lastDragPt = null;
  downPointerId = null;
});

// Desktop Keyboard support for ATM PIN Pad, Ghoomo, Gaadi, Helicopter & Metro Look
window.addEventListener('keydown', (e) => {
  if (document.activeElement && document.activeElement.tagName === 'INPUT') return;
  const atmModalEl = document.getElementById('atm-modal');
  if (atmModalEl && !atmModalEl.classList.contains('hidden')) {
    if (/^\d$/.test(e.key)) {
      ui.handleAtmPinKey(e.key);
      return;
    }
    if (e.key === 'Backspace') {
      ui.handleAtmPinKey('clear');
      return;
    }
    if (e.key === 'Enter') {
      ui.handleAtmPinKey('ok');
      return;
    }
    if (e.key === 'Escape') {
      ui.closeAtmModal();
      return;
    }
  }
  if (explorerModes.getActiveMode() === 'gaadi' && e.code === 'KeyH' && !e.repeat) {
    audio.playCarHorn();
  }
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
const seenResidentUsernames = new Set();
const pendingRiseUsernames = new Set();
let lastResidentsSig = '';
let lastResidentsRefreshAt = 0;
let residentsRefreshInFlight = false;

function buildResidentsSignature(list) {
  return list.map((r) => `${String(r.username || '').toLowerCase()}:${r.tier}:${r.plot}:${r.date || ''}`).join('|');
}

async function initResidents() {
  try {
    const todayStr = getTodayDateString();
    const residents = await loadResidentsData();
    placesWorld.setKhazanaState({ todayStr, claimed: !economy.canClaimKhazana(todayStr) });
    cityWorld.updateNewResidentsBoard(residents, todayStr);
    const houses = houseSystem.populate(residents, todayStr);
    for (let i = 0; i < houses.length; i++) {
      seenResidentUsernames.add(houses[i].usernameLower);
    }
    lastResidentsSig = buildResidentsSignature(residents);
    lastResidentsRefreshAt = Date.now();
    const newTodayCount = houses.filter((h) => h.isNewToday).length;
    ui.setHouseCount(houses.length, newTodayCount);
    ui.buildHouseLabels(houses);
  } finally {
    residentsReady = true;
  }
}

async function refreshResidents() {
  if (!residentsReady || residentsRefreshInFlight) return;
  residentsRefreshInFlight = true;
  try {
    const todayStr = getTodayDateString();
    const residents = await loadResidentsData();
    lastResidentsRefreshAt = Date.now();
    if (!Array.isArray(residents) || residents.length === 0) return;

    const sig = buildResidentsSignature(residents);
    if (sig === lastResidentsSig) return;
    lastResidentsSig = sig;

    const newlyAdded = new Set();
    for (let i = 0; i < residents.length; i++) {
      const uname = String(residents[i].username || '').trim().replace(/^@+/, '').toLowerCase();
      if (uname && !seenResidentUsernames.has(uname)) {
        seenResidentUsernames.add(uname);
        pendingRiseUsernames.add(uname);
        newlyAdded.add(uname);
      }
    }

    cityWorld.updateNewResidentsBoard(residents, todayStr);
    const houses = houseSystem.populate(residents, todayStr);
    const newTodayCount = houses.filter((h) => h.isNewToday).length;
    ui.setHouseCount(houses.length, newTodayCount);
    ui.buildHouseLabels(houses);

    if (currentSelectedUsername) {
      const restored = houseSystem.findByUsername(currentSelectedUsername);
      if (restored) {
        houseSystem.setHighlightedHouse(restored);
        ui.syncSelectedHouse(restored);
      } else {
        currentSelectedUsername = null;
      }
    }

    for (let i = 0; i < houses.length; i++) {
      if (newlyAdded.has(houses[i].usernameLower) || pendingRiseUsernames.has(houses[i].usernameLower)) {
        houseSystem.queuePendingRise(houses[i]);
      }
    }
    houseSystem.checkPendingRises(camera);
  } catch {
    // Ignore transient refresh failures; keep current city intact
  } finally {
    residentsRefreshInFlight = false;
  }
}

initResidents();

if (typeof setInterval === 'function') {
  setInterval(() => {
    if (loadingDismissed && typeof document !== 'undefined' && document.visibilityState !== 'hidden') {
      refreshResidents();
    }
  }, 45000);
}
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
  document.addEventListener('visibilitychange', () => {
    if (loadingDismissed && document.visibilityState === 'visible' && Date.now() - lastResidentsRefreshAt > 20000) {
      refreshResidents();
    }
  });
}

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
        audio.setLoading(false);
        loadingScreen.classList.add('is-fading');
        ui.setDailyBonusVisible(economy.canClaimDailyBonus());
        ui.scheduleInstallPrompt(60000);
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

  if (loadingDismissed) {
    dayNightPhase = (dayNightPhase + dt / DAY_CYCLE_DURATION_SEC) % 1;
    weatherAutoTimer -= dt;
    if (weatherAutoTimer <= 0) {
      weatherMode = weatherMode === 'clear' ? 'rain' : 'clear';
      weatherAutoTimer = weatherMode === 'rain' ? 38 : 64;
      weatherTransitionFast = false;
      ui.setWeatherUI(weatherMode);
    }
  }

  const cycle = evaluateDayNightCycle(dayNightPhase);
  nightMix = cycle.nightMix;
  eveningMix = cycle.eveningMix;
  lightingMode = cycle.mode;

  const targetRain = weatherMode === 'rain' ? 1 : 0;
  const rainRate = weatherTransitionFast ? 4.2 : 0.48;
  if (Math.abs(rainMix - targetRain) > 0.002) {
    rainMix += (targetRain - rainMix) * Math.min(1, dt * rainRate);
  } else {
    rainMix = targetRain;
    weatherTransitionFast = false;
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

  metroSystem.update(dt, elapsed, nightMix, eveningMix);
  placesWorld.update(elapsed, nightMix, eveningMix);
  explorerModes.update(dt, elapsed, nightMix, camera, controls, houseSystem.getHouses(), eveningMix);

  // Iteration 14: "utro" button sirf jab gaadi ruki ho / heli hover par ho
  {
    const modeNow = explorerModes.getActiveMode();
    const carSt = explorerModes.getCarState();
    const heliSt = explorerModes.getHeliState();
    const gaadiStopped =
      modeNow === 'gaadi' && Math.abs(carSt.speed) < 0.4 && Math.abs(explorerModes.getAudioState().carGas || 0) < 0.05;
    const heliHover =
      modeNow === 'helicopter' &&
      Math.abs(heliSt.forwardVel) < 0.6 &&
      Math.abs(heliSt.vertVel) < 0.6 &&
      Math.abs(heliSt.yawVel) < 0.08 &&
      Math.abs(heliSt.forwardInput || 0) < 0.05 &&
      Math.abs(heliSt.altInput || 0) < 0.05 &&
      Math.abs(heliSt.turnInput || 0) < 0.05 && heliSt.y < 220;
    ui.setExitButtonsVisible({ gaadi: gaadiStopped, helicopter: heliHover });
  }

  const activeMode = explorerModes.getActiveMode();
  if (lightingMode !== lastAppliedUiLighting) {
    lastAppliedUiLighting = lightingMode;
    ui.setActiveModeUI(activeMode, lightingMode);
  }
  if (!flyTween) {
    if (activeMode === 'orbit') {
      orbitGestures.update(dt);
    } else if (activeMode !== 'helicopter' && activeMode !== 'metro') {
      controls.update();
      clampCameraOrbit(camera, controls, {
        minCameraY: 2.2,
      });
    }
  }

  const audioState = explorerModes.getAudioState();
  const focusX =
    activeMode === 'gaadi'
      ? audioState.carX
      : activeMode === 'ghoomo'
        ? audioState.walkerX
        : activeMode === 'helicopter'
          ? audioState.heliX
          : activeMode === 'metro'
            ? metroSystem.getTrainState().coach1.x
            : controls.target.x;
  const focusZ =
    activeMode === 'gaadi'
      ? audioState.carZ
      : activeMode === 'ghoomo'
        ? audioState.walkerZ
        : activeMode === 'helicopter'
          ? audioState.heliZ
          : activeMode === 'metro'
            ? metroSystem.getTrainState().coach1.z
            : controls.target.z;

  if (activeMode === 'metro') {
    const ts = metroSystem.getTrainState();
    const nextSt = ts.nextStation || METRO_STATIONS[0];
    ui.updateMetroRideHUD({
      nextStationLabel: `${nextSt.nameHi} (${nextSt.nameEn})`,
      doorsOpen: ts.isStoppedAtStation,
      alightArmed: metroAlightArmed,
    });
  } else if (activeMode === 'ghoomo' || activeMode === 'gaadi') {
    const { station, dist } = metroSystem.getNearestStation(focusX, focusZ);
    if (dist < 14.5) {
      if (lastProximityStationId !== station.id) {
        lastProximityStationId = station.id;
        openStationDock(station);
      }
    } else if (dist > 19) {
      if (lastProximityStationId && ui.getActiveStationId() === lastProximityStationId) {
        ui.hideMetroStationCard();
      }
      lastProximityStationId = null;
    }
  }

  if (loadingDismissed && (activeMode === 'ghoomo' || activeMode === 'gaadi' || (activeMode === 'helicopter' && audioState.heliY < 9))) {
    const kh = placesWorld.getKhazanaSpot();
    if (kh.visible && Math.hypot(focusX - kh.x, focusZ - kh.z) < 4.6) {
      claimKhazanaNow();
    }
  }

  cityWorld.setShadowFocus(focusX, focusZ);
  cityWorld.update(elapsed, nightMix, eveningMix, rainMix);
  // Solar-system altitude: upar jaate hi aasmaan space ban jata hai
  {
    const camY = camera.position.y;
    const spaceF = THREE.MathUtils.smoothstep(camY, 240, 950);
    cityWorld.setSpaceFactor(spaceF, camera.position);
    if (scene.fog) {
      scene.fog.density *= 1 - spaceF * 0.97;
      scene.fog.color.lerp(new THREE.Color(0x02030a), spaceF * 0.92);
    }
    const heliYNow = explorerModes.getActiveMode() === 'helicopter' ? explorerModes.getHeliState().y : 0;
    const milestones = [
      [420, '☁️ Baadalon ke upar aa gaye! Sheher kitna chhota lag raha hai!'],
      [1050, '🌌 Space me entry! Taare chamak rahe hain ✨'],
      [1850, '🪐 Solar System aa gaya! Grah dikh rahe hain!'],
    ];
    for (const [h, msg] of milestones) {
      if (heliYNow >= h && !window.__baziSpaceShown?.has(h)) {
        (window.__baziSpaceShown ||= new Set()).add(h);
        ui.showToast(msg, { durationMs: 3800 });
      }
      if (heliYNow < h - 260) window.__baziSpaceShown?.delete(h);
    }
  }

  cityLife.update(dt, elapsed, nightMix, eveningMix, rainMix, focusX, focusZ);
  if (loadingDismissed) {
    houseSystem.checkPendingRises(camera);
  }
  houseSystem.update(elapsed, nightMix, eveningMix, dt);

  renderer.render(scene, camera);
  warmupFrames++;
  updateLoadingOverlay(performance.now());

  if (loadingDismissed) {
    ui.updateHouseLabels(camera, window.innerWidth, window.innerHeight);
  }

  const listenerX =
    activeMode === 'gaadi'
      ? audioState.carX
      : activeMode === 'ghoomo'
        ? audioState.walkerX
        : activeMode === 'helicopter'
          ? audioState.heliX
          : activeMode === 'metro'
            ? metroSystem.getTrainState().coach1.x
            : controls.target.x * 0.72 + camera.position.x * 0.28;
  const listenerZ =
    activeMode === 'gaadi'
      ? audioState.carZ
      : activeMode === 'ghoomo'
        ? audioState.walkerZ
        : activeMode === 'helicopter'
          ? audioState.heliZ
          : activeMode === 'metro'
            ? metroSystem.getTrainState().coach1.z
            : controls.target.z * 0.72 + camera.position.z * 0.28;

  audio.update({
    mode: activeMode,
    carSpeed: audioState.carSpeed,
    carGas: audioState.carGas,
    carSteer: audioState.carSteer,
    heliLoad: audioState.heliLoad,
    metroSpeed: audioState.metroSpeed,
    walkPhase: audioState.walkPhase,
    walkSpeed: audioState.walkSpeed,
    cameraY: camera.position.y,
    listenerX,
    listenerZ,
    nightMix,
    eveningMix,
    rainMix,
    dt,
    isLoading: !loadingDismissed,
  });
}

animate();

if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && window.location?.protocol?.startsWith('http')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}
