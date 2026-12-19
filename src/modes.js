import * as THREE from '../lib/three.min.js';
import {
  ORBIT_CAMERA_CONFIG,
  applyOrbitControlsConfig,
  clampCameraOrbit,
} from './cameraControls.js';
import {
  BAZI_TOWER_RADIUS,
  CITY_HALF_SIZE,
  DOWNTOWN_BUILDINGS,
  LANE_OFFSET,
  NS_ROADS,
  resolveCityCollision,
  getGroundHeightAt,
} from './cityLayout.js';
import { createLuxuryDrivableCar } from './carFactory.js';

function resolveFullCollision(x, z, radius, houses) {
  let pos = resolveCityCollision(x, z, radius);
  if (houses && houses.length > 0) {
    for (let i = 0; i < houses.length; i++) {
      const h = houses[i];
      const half = (h.tier === 'burj' ? 5.4 : h.tier === 'bangla' ? 5.1 : 4.3) + radius;
      const dx = pos.x - h.x;
      const dz = pos.z - h.z;
      if (Math.abs(dx) < half && Math.abs(dz) < half) {
        const penX = half - Math.abs(dx);
        const penZ = half - Math.abs(dz);
        if (penX < penZ) {
          pos.x = h.x + (dx >= 0 ? half : -half);
        } else {
          pos.z = h.z + (dz >= 0 ? half : -half);
        }
      }
    }
  }
  return pos;
}

function createHeadlightBeamTexture() {
  const w = 64;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(w / 2, h * 0.88, 2, w / 2, h * 0.42, w * 0.5);
  grad.addColorStop(0, 'rgba(255, 248, 200, 0.92)');
  grad.addColorStop(0.55, 'rgba(255, 232, 160, 0.34)');
  grad.addColorStop(1, 'rgba(255, 220, 120, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function resolveHeliBounds(x, y, z, houses) {
  const maxXZ = CITY_HALF_SIZE + 16;
  let nx = Math.max(-maxXZ, Math.min(maxXZ, x));
  let nz = Math.max(-maxXZ, Math.min(maxXZ, z));
  const heliRadius = 2.6;

  // Keep helicopter out of Bazi Tower and Downtown skyscrapers only when below their roof height
  if (y < 67) {
    const towerRad = (y < 36 ? BAZI_TOWER_RADIUS * 0.68 : 6.0) + heliRadius;
    const dist = Math.hypot(nx, nz);
    if (dist < towerRad && dist > 0.0001) {
      const s = towerRad / dist;
      nx *= s;
      nz *= s;
    }
  }

  for (let i = 0; i < DOWNTOWN_BUILDINGS.length; i++) {
    const b = DOWNTOWN_BUILDINGS[i];
    const roofY = 4.8 + b.h + (b.tiers >= 3 ? 8.2 : 1.0);
    if (y >= roofY) continue;
    const hw = b.w / 2 + heliRadius;
    const hd = b.d / 2 + heliRadius;
    const dx = nx - b.x;
    const dz = nz - b.z;
    if (Math.abs(dx) < hw && Math.abs(dz) < hd) {
      const penX = hw - Math.abs(dx);
      const penZ = hd - Math.abs(dz);
      if (penX < penZ) nx = b.x + (dx >= 0 ? hw : -hw);
      else nz = b.z + (dz >= 0 ? hd : -hd);
    }
  }

  if (houses && houses.length > 0) {
    for (let i = 0; i < houses.length; i++) {
      const h = houses[i];
      const topY = h.tier === 'burj' ? 26 : h.tier === 'bangla' ? 14.0 : 9.5;
      if (y >= topY) continue;
      const half = (h.tier === 'burj' ? 5.0 : h.tier === 'bangla' ? 4.8 : 4.0) + heliRadius;
      const dx = nx - h.x;
      const dz = nz - h.z;
      if (Math.abs(dx) < half && Math.abs(dz) < half) {
        const penX = half - Math.abs(dx);
        const penZ = half - Math.abs(dz);
        if (penX < penZ) nx = h.x + (dx >= 0 ? half : -half);
        else nz = h.z + (dz >= 0 ? half : -half);
      }
    }
  }

  const minY = getGroundHeightAt(nx, nz) + 5.5;
  const maxY = 2600; // Solar-system tak ja sakte ho!
  const hitFloor = y <= minY;
  const hitCeiling = y >= maxY;
  const ny = Math.max(minY, Math.min(maxY, y));
  return { x: nx, y: ny, z: nz, minY, hitFloor, hitCeiling };
}

export function createExplorerModes(scene, initOptions = {}) {
  let metroSystem = initOptions?.metroSystem || null;
  // =========================================================
  // 1. GHOOMO (Stylized Walk Explorer)
  // =========================================================
  const walkerGroup = new THREE.Group();
  walkerGroup.visible = false;
  scene.add(walkerGroup);

  const walkerShadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.55, 16),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.25, depthWrite: false })
  );
  walkerShadow.rotation.x = -Math.PI / 2;
  walkerShadow.position.y = 0.04;
  walkerGroup.add(walkerShadow);

  const walkerBody = new THREE.Group();
  walkerGroup.add(walkerBody);

  const shirtMat = new THREE.MeshLambertMaterial({ color: 0xffd400 });
  const skinMat = new THREE.MeshLambertMaterial({ color: 0xe6b89c });
  const pantsMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
  const shoeMat = new THREE.MeshLambertMaterial({ color: 0x0f172a });
  const hairMat = new THREE.MeshLambertMaterial({ color: 0x18181b });
  const packMat = new THREE.MeshLambertMaterial({ color: 0x334155 });

  // Head + Cap + Shades
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 10), skinMat);
  head.position.y = 1.7;
  head.castShadow = true;
  walkerBody.add(head);

  const capDome = new THREE.Mesh(new THREE.SphereGeometry(0.275, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), hairMat);
  capDome.position.y = 1.74;
  walkerBody.add(capDome);

  const capVisor = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.05, 0.22), shirtMat);
  capVisor.position.set(0, 1.82, 0.24);
  walkerBody.add(capVisor);

  const shades = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.1, 0.1), shoeMat);
  shades.position.set(0, 1.71, 0.23);
  walkerBody.add(shades);

  // Torso + Backpack
  const torso = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.66, 0.3), shirtMat);
  torso.position.y = 1.12;
  torso.castShadow = true;
  walkerBody.add(torso);

  const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.44, 0.16), packMat);
  backpack.position.set(0, 1.15, -0.22);
  backpack.castShadow = true;
  walkerBody.add(backpack);

  function makeArm(sideX) {
    const pivot = new THREE.Group();
    pivot.position.set(sideX * 0.37, 1.4, 0);
    const sleeve = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.28, 0.2), shirtMat);
    sleeve.position.y = -0.14;
    sleeve.castShadow = true;
    pivot.add(sleeve);
    const forearm = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.3, 0.17), skinMat);
    forearm.position.y = -0.4;
    pivot.add(forearm);
    walkerBody.add(pivot);
    return pivot;
  }
  const leftArm = makeArm(-1);
  const rightArm = makeArm(1);

  function makeLeg(sideX) {
    const pivot = new THREE.Group();
    pivot.position.set(sideX * 0.14, 0.78, 0);
    const pant = new THREE.Mesh(new THREE.BoxGeometry(0.21, 0.64, 0.23), pantsMat);
    pant.position.y = -0.34;
    pant.castShadow = true;
    pivot.add(pant);
    const shoe = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.14, 0.32), shoeMat);
    shoe.position.set(0, -0.71, 0.04);
    pivot.add(shoe);
    walkerBody.add(pivot);
    return pivot;
  }
  const leftLeg = makeLeg(-1);
  const rightLeg = makeLeg(1);

  const walkerState = {
    x: 0,
    z: 27,
    rotY: Math.PI,
    walkPhase: 0,
    joyX: 0,
    joyY: 0,
  };

  // =========================================================
  // 2. GAADI (Luxury DimagBazi Supercar with Clearcoat, 5-Spoke Alloys & Beams)
  // =========================================================
  const {
    carGroup,
    carChassisGroup,
    wheels,
    materials: carMats,
  } = createLuxuryDrivableCar();
  carGroup.visible = false;
  scene.add(carGroup);

  const {
    bodyMat: carBodyMat,
    glassMat: carGlassMat,
    alloyMat: carAlloyMat,
    headlightMat,
    taillightMat,
  } = carMats;

  // Projected road headlight beam cone for night driving
  const carBeamMat = new THREE.MeshBasicMaterial({
    map: createHeadlightBeamTexture(),
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const carBeam = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 14.5), carBeamMat);
  carBeam.rotation.x = -Math.PI / 2;
  carBeam.position.set(0, 0.14, 9.2);
  carGroup.add(carBeam);

  const carState = {
    x: 2.25,
    z: 27,
    rotY: 0,
    speed: 0,
    steerInput: 0,
    gasInput: 0,
  };

  // =========================================================
  // 3. HELICOPTER (Sleek Aerodynamic Tour Chopper)
  // =========================================================
  const heliBodyMat = new THREE.MeshStandardMaterial({ color: 0xffd400, emissive: 0x8a6a00, emissiveIntensity: 0.55, roughness: 0.22, metalness: 0.32 });
  const heliBlackMat = new THREE.MeshStandardMaterial({ color: 0x2b3448, emissive: 0x111a2e, emissiveIntensity: 0.6, roughness: 0.38, metalness: 0.28 });
  const heliGlassMat = new THREE.MeshStandardMaterial({ color: 0x7dd3fc, emissive: 0x1d6fb8, emissiveIntensity: 0.85, roughness: 0.1, metalness: 0.7 });

  const heliGroup = new THREE.Group();
  heliGroup.visible = false;
  scene.add(heliGroup);

  const heliHull = new THREE.Mesh(new THREE.SphereGeometry(1.15, 14, 10), heliBodyMat);
  heliHull.scale.set(0.88, 0.72, 1.85);
  heliHull.castShadow = true;
  heliGroup.add(heliHull);

  const heliStripe = new THREE.Mesh(new THREE.BoxGeometry(1.88, 0.24, 2.5), heliBlackMat);
  heliStripe.position.set(0, -0.08, -0.2);
  heliGroup.add(heliStripe);

  const heliCanopy = new THREE.Mesh(new THREE.SphereGeometry(0.95, 12, 10), heliGlassMat);
  heliCanopy.scale.set(0.86, 0.68, 1.15);
  heliCanopy.position.set(0, 0.14, 1.08);
  heliGroup.add(heliCanopy);

  const heliTailBoom = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.26, 3.8, 8), heliBlackMat);
  heliTailBoom.rotation.x = Math.PI / 2;
  heliTailBoom.position.set(0, 0.16, -3.1);
  heliGroup.add(heliTailBoom);

  const heliTailFin = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.05, 0.75), heliBodyMat);
  heliTailFin.position.set(0, 0.62, -4.85);
  heliTailFin.rotation.x = -0.22;
  heliGroup.add(heliTailFin);

  for (const sx of [-0.75, 0.75]) {
    const skid = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.12, 3.3), heliBodyMat);
    skid.position.set(sx, -1.02, 0.15);
    heliGroup.add(skid);
    for (const sz of [-0.8, 0.9]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.48, 0.09), heliBlackMat);
      strut.position.set(sx, -0.78, sz);
      heliGroup.add(strut);
    }
  }

  // Main Rotor + Translucent Rotor Blur Disc
  const mainRotor = new THREE.Group();
  mainRotor.position.set(0, 0.92, 0);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.42, 8), heliBodyMat);
  mainRotor.add(mast);
  const blade1 = new THREE.Mesh(new THREE.BoxGeometry(7.6, 0.05, 0.28), heliBlackMat);
  blade1.position.y = 0.2;
  const blade2 = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.05, 7.6), heliBlackMat);
  blade2.position.y = 0.2;
  const rotorBlur = new THREE.Mesh(
    new THREE.CircleGeometry(3.8, 24),
    new THREE.MeshBasicMaterial({ color: 0xe2e8f0, transparent: true, opacity: 0.30, side: THREE.DoubleSide, depthWrite: false })
  );
  rotorBlur.rotation.x = -Math.PI / 2;
  rotorBlur.position.y = 0.22;
  mainRotor.add(blade1, blade2, rotorBlur);
  heliGroup.add(mainRotor);

  const tailRotor = new THREE.Group();
  tailRotor.position.set(0.2, 0.72, -4.85);
  const tBlade = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.4, 0.16), heliBodyMat);
  tailRotor.add(tBlade);
  heliGroup.add(tailRotor);

  // Night searchlight cone under helicopter nose
  const heliSpotMat = new THREE.MeshBasicMaterial({
    color: 0xfff5c0,
    transparent: true,
    opacity: 0.0,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const heliSpot = new THREE.Mesh(new THREE.ConeGeometry(8.5, 28, 16, 1, true), heliSpotMat);
  heliSpot.position.set(0, -14.5, 4.5);
  heliSpot.rotation.x = 0.26;
  heliGroup.add(heliSpot);
  heliGroup.scale.setScalar(1.45);
  const heliGlow = new THREE.PointLight(0xffe9a3, 55, 42, 1.6);
  heliGlow.position.set(0, 2.2, 0);
  heliGroup.add(heliGlow);
  const navMats = [];
  for (const [nx, col] of [[-1.05, 0xff3344], [1.05, 0x22ff88], [0, 0xffffff]]) {
    const nm = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 1 });
    const nav = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 8), nm);
    nav.position.set(nx, nx === 0 ? 1.35 : -0.15, nx === 0 ? -4.85 : 0.9);
    heliGroup.add(nav); navMats.push(nm);
  }

  const HELI_SPAWN_X = -42;
  const HELI_SPAWN_Y = 38;
  const HELI_SPAWN_Z = 72;
  const HELI_SPAWN_YAW = Math.atan2(-HELI_SPAWN_X, -HELI_SPAWN_Z);

  const heliState = {
    x: HELI_SPAWN_X,
    y: HELI_SPAWN_Y,
    z: HELI_SPAWN_Z,
    yaw: HELI_SPAWN_YAW,
    forwardVel: 0,
    yawVel: 0,
    vertVel: 0,
    pitch: 0,
    roll: 0,
    forwardInput: 0,
    turnInput: 0,
    altInput: 0,
  };

  let activeMode = 'orbit';
  let walkerSpeed = 0;
  let carEffectiveGas = 0;
  let carEffectiveSteer = 0;
  let audioHeliLoad = 0;
  const metroLook = { yawOffset: 0.92, pitch: -0.02 };

  const pressedKeys = new Set();

  function setKey(code, isDown) {
    if (isDown) pressedKeys.add(code);
    else pressedKeys.delete(code);
  }

  function clearKeys() {
    pressedKeys.clear();
  }

  const isKeyUp = () => pressedKeys.has('KeyW') || pressedKeys.has('ArrowUp');
  const isKeyDown = () => pressedKeys.has('KeyS') || pressedKeys.has('ArrowDown');
  const isKeyLeft = () => pressedKeys.has('KeyA') || pressedKeys.has('ArrowLeft');
  const isKeyRight = () => pressedKeys.has('KeyD') || pressedKeys.has('ArrowRight');
  const isKeyAscend = () => pressedKeys.has('KeyE') || pressedKeys.has('Space');
  const isKeyDescend = () =>
    pressedKeys.has('KeyQ') ||
    pressedKeys.has('ShiftLeft') ||
    pressedKeys.has('ShiftRight') ||
    pressedKeys.has('Shift');

  const _camForward = new THREE.Vector3();
  const _camRight = new THREE.Vector3();
  const _desiredCamPos = new THREE.Vector3();
  const _desiredTarget = new THREE.Vector3();

  // Heli camera framing: portrait phone par horizontal view bahut tang hota hai,
  // isliye aspect ke hisaab se camera peeche/upar aur FOV wide rakho taaki heli
  // chhota dikhe aur aas-paas ka pura scene (sheher / Earth / planets) frame me aaye.
  function heliCameraFraming(camera, altitudeY) {
    const aspect = camera.aspect || 1;
    // aspect 0.45 (portrait phone) -> 1, aspect >= 1.2 (landscape) -> 0
    const portrait = THREE.MathUtils.clamp((1.2 - aspect) / 0.75, 0, 1);
    // Upar space ki taraf jaate hue aur peeche hato taaki Earth/planets dikhen
    const altPull = Math.min(16, Math.max(0, altitudeY - 180) * 0.008);
    return {
      back: 16.5 + portrait * 6.5 + altPull,
      side: 6.5 + portrait * 2.5,
      height: 5.5 + portrait * 2 + altPull * 0.3,
      ahead: 7 - portrait * 1,
      targetDrop: 1.0,
      fov: 58 + portrait * 9,
    };
  }

  function computeNearHouseWalkSpawn(house, houses) {
    const fx = Math.sin(house.rotY || 0);
    const fz = Math.cos(house.rotY || 0);
    const tx = fz;
    const tz = -fx;
    const rawX = house.x + fx * 8.2;
    const rawZ = house.z + fz * 8.2;
    const pos = resolveFullCollision(rawX, rawZ, 0.55, houses);
    const rotY = Math.atan2(-fx, -fz);
    return { x: pos.x, z: pos.z, rotY, fx, fz, tx, tz };
  }

  function computeNearHouseCarSpawn(house, houses) {
    const fx = Math.sin(house.rotY || 0);
    const fz = Math.cos(house.rotY || 0);
    let rawX = house.x + fx * 11.8;
    let rawZ = house.z + fz * 11.8;
    let rotY = Math.atan2(-fz, fx);

    if (!house.isOverflow && Math.abs(fx) > 0.5 && NS_ROADS.length > 0) {
      const targetRoadX = house.x + fx * 13;
      let nearestRoadX = NS_ROADS[0];
      let bestDist = Math.abs(targetRoadX - nearestRoadX);
      for (let i = 1; i < NS_ROADS.length; i++) {
        const d = Math.abs(targetRoadX - NS_ROADS[i]);
        if (d < bestDist) {
          bestDist = d;
          nearestRoadX = NS_ROADS[i];
        }
      }
      const laneSign = nearestRoadX > house.x ? -1 : 1;
      rawX = nearestRoadX + laneSign * LANE_OFFSET;
      rawZ = house.z;
      rotY = laneSign > 0 ? Math.PI : 0;
    }

    const pos = resolveFullCollision(rawX, rawZ, 1.35, houses);
    return { x: pos.x, z: pos.z, rotY };
  }

  function setMode(mode, camera, controls, options = {}) {
    const nearHouse = options?.nearHouse || null;
    const nearPos = options?.nearPos || null;
    const houses = options?.houses || null;

    activeMode = mode;
    walkerGroup.visible = mode === 'ghoomo';
    carGroup.visible = mode === 'gaadi';
    heliGroup.visible = mode === 'helicopter';

    if (mode !== 'gaadi' && mode !== 'metro') {
      carState.steerInput = 0;
      carState.gasInput = 0;
      carEffectiveGas = 0;
      carEffectiveSteer = 0;
      if (Math.abs(camera.fov - 48) > 0.1) {
        camera.fov = 48;
        camera.updateProjectionMatrix();
      }
    }
    if (mode !== 'ghoomo') {
      walkerSpeed = 0;
    }
    if (mode !== 'helicopter') {
      heliState.forwardInput = 0;
      heliState.turnInput = 0;
      heliState.altInput = 0;
      audioHeliLoad = 0;
    }

    if (mode === 'metro') {
      carState.steerInput = 0;
      carState.gasInput = 0;
      carEffectiveGas = 0;
      carEffectiveSteer = 0;
      metroLook.yawOffset = 0.92;
      metroLook.pitch = -0.02;
      if (Math.abs(camera.fov - 62) > 0.1) {
        camera.fov = 62;
        camera.updateProjectionMatrix();
      }
      controls.enabled = false;
      camera.up.set(0, 1, 0);
      if (metroSystem) {
        metroSystem.getCoachCameraPose(metroLook.yawOffset, metroLook.pitch, camera.position, controls.target);
        camera.lookAt(controls.target);
      }
    } else if (mode === 'ghoomo') {
      if (nearPos) {
        const pos = resolveFullCollision(nearPos.x, nearPos.z, 0.55, houses);
        walkerState.x = pos.x;
        walkerState.z = pos.z;
        walkerState.rotY = nearPos.rotY ?? Math.PI;
        walkerState.walkPhase = 0;
        const gy = getGroundHeightAt(walkerState.x, walkerState.z);
        walkerGroup.position.set(walkerState.x, gy, walkerState.z);
        walkerGroup.rotation.y = walkerState.rotY;

        applyOrbitControlsConfig(controls, THREE, 'follow');
        controls.minDistance = 4;
        controls.maxDistance = 32;
        controls.target.set(walkerState.x, gy + 1.5, walkerState.z);
        camera.position.set(walkerState.x + 4.5, gy + 5.2, walkerState.z + 9.5);
        clampCameraOrbit(camera, controls, { minCameraY: 2.2 });
      } else if (nearHouse) {
        const spawn = computeNearHouseWalkSpawn(nearHouse, houses);
        walkerState.x = spawn.x;
        walkerState.z = spawn.z;
        walkerState.rotY = spawn.rotY;
        walkerState.walkPhase = 0;
        const gy = getGroundHeightAt(walkerState.x, walkerState.z);
        walkerGroup.position.set(walkerState.x, gy, walkerState.z);
        walkerGroup.rotation.y = walkerState.rotY;

        applyOrbitControlsConfig(controls, THREE, 'follow');
        controls.minDistance = 4;
        controls.maxDistance = 32;
        controls.target.set(walkerState.x, gy + 1.5, walkerState.z);
        camera.position.set(
          walkerState.x + spawn.fx * 9.0 + spawn.tx * 2.8,
          gy + 5.0,
          walkerState.z + spawn.fz * 9.0 + spawn.tz * 2.8
        );
        clampCameraOrbit(camera, controls, { minCameraY: 2.2 });
      } else {
        walkerState.x = -3.5;
        walkerState.z = 26.5;
        walkerState.rotY = Math.PI;
        walkerState.walkPhase = 0;
        const gy = getGroundHeightAt(walkerState.x, walkerState.z);
        walkerGroup.position.set(walkerState.x, gy, walkerState.z);
        walkerGroup.rotation.y = walkerState.rotY;

        applyOrbitControlsConfig(controls, THREE, 'follow');
        controls.minDistance = 4;
        controls.maxDistance = 32;
        controls.target.set(walkerState.x, gy + 1.5, walkerState.z);
        camera.position.set(walkerState.x + 3.2, gy + 5.2, walkerState.z + 10.5);
        clampCameraOrbit(camera, controls, { minCameraY: 2.2 });
      }
    } else if (mode === 'gaadi') {
      if (nearPos) {
        let nearestRoadX = NS_ROADS[0];
        let bestDist = Math.abs(nearPos.x - nearestRoadX);
        for (let i = 1; i < NS_ROADS.length; i++) {
          const d = Math.abs(nearPos.x - NS_ROADS[i]);
          if (d < bestDist) {
            bestDist = d;
            nearestRoadX = NS_ROADS[i];
          }
        }
        const laneSign = nearestRoadX > nearPos.x ? -1 : 1;
        const pos = resolveFullCollision(nearestRoadX + laneSign * LANE_OFFSET, nearPos.z, 1.35, houses);
        carState.x = pos.x;
        carState.z = pos.z;
        carState.rotY = laneSign > 0 ? Math.PI : 0;
      } else if (nearHouse) {
        const spawn = computeNearHouseCarSpawn(nearHouse, houses);
        carState.x = spawn.x;
        carState.z = spawn.z;
        carState.rotY = spawn.rotY;
      } else {
        carState.x = 2.25;
        carState.z = 27.5;
        carState.rotY = 0;
      }
      carState.speed = 0;
      const gy = getGroundHeightAt(carState.x, carState.z);
      carGroup.position.set(carState.x, gy, carState.z);
      carGroup.rotation.y = carState.rotY;

      applyOrbitControlsConfig(controls, THREE, 'follow');
      controls.minDistance = 7;
      controls.maxDistance = 36;
      const fx = Math.sin(carState.rotY);
      const fz = Math.cos(carState.rotY);
      controls.target.set(carState.x + fx * 4.0, gy + 1.4, carState.z + fz * 4.0);
      camera.position.set(carState.x - fx * 11.2, gy + 5.5, carState.z - fz * 11.2);
      clampCameraOrbit(camera, controls, { minCameraY: 2.2 });
    } else if (mode === 'helicopter') {
      heliState.x = HELI_SPAWN_X;
      heliState.y = HELI_SPAWN_Y;
      heliState.z = HELI_SPAWN_Z;
      heliState.yaw = HELI_SPAWN_YAW;
      heliState.forwardVel = 0;
      heliState.yawVel = 0;
      heliState.vertVel = 0;
      heliState.pitch = 0;
      heliState.roll = 0;
      heliState.forwardInput = 0;
      heliState.turnInput = 0;
      heliState.altInput = 0;

      heliGroup.position.set(heliState.x, heliState.y, heliState.z);
      heliGroup.rotation.set(0, heliState.yaw, 0, 'YXZ');

      controls.enabled = false;
      camera.up.set(0, 1, 0);
      const fx = Math.sin(heliState.yaw);
      const fz = Math.cos(heliState.yaw);
      const frame = heliCameraFraming(camera, heliState.y);
      camera.fov = frame.fov;
      camera.updateProjectionMatrix();
      camera.position.set(heliState.x - fx * frame.back + fz * frame.side, heliState.y + frame.height, heliState.z - fz * frame.back - fx * frame.side);
      controls.target.set(
        heliState.x + fx * frame.ahead,
        Math.max(0.5, heliState.y - frame.targetDrop),
        heliState.z + fz * frame.ahead
      );
      camera.lookAt(controls.target);
    } else {
      applyOrbitControlsConfig(controls, THREE, 'orbit');
      clampCameraOrbit(camera, controls, {
        minPolarAngle: ORBIT_CAMERA_CONFIG.minPolarAngle,
        maxPolarAngle: ORBIT_CAMERA_CONFIG.maxPolarAngle,
        minCameraY: ORBIT_CAMERA_CONFIG.minCameraY,
        clampBounds: true,
      });
    }
  }

  function setShirtColor(hex) {
    shirtMat.color.set(hex);
  }

  function setJoystick(x, y) {
    walkerState.joyX = x;
    walkerState.joyY = y;
  }

  function setDriveInputs(steer, gas) {
    carState.steerInput = steer;
    carState.gasInput = gas;
  }

  function setHeliInputs(forward, turn, climb = 0) {
    heliState.forwardInput = THREE.MathUtils.clamp(forward, -1, 1);
    heliState.turnInput = THREE.MathUtils.clamp(turn, -1, 1);
    heliState.altInput = THREE.MathUtils.clamp(climb, -1, 1);
  }

  function update(dt, elapsed, nightMix, camera, controls, houses, eveningMix = 0) {
    const warmLit = Math.min(1, eveningMix * 0.65 + nightMix);
    headlightMat.emissiveIntensity = THREE.MathUtils.lerp(0.65, 3.2, warmLit);
    taillightMat.emissiveIntensity = THREE.MathUtils.lerp(0.75, 2.8, warmLit);
    carBodyMat.envMapIntensity = THREE.MathUtils.lerp(1.35, 0.68, nightMix);
    carGlassMat.envMapIntensity = THREE.MathUtils.lerp(1.75, 0.85, nightMix);
    carAlloyMat.envMapIntensity = THREE.MathUtils.lerp(1.5, 0.75, nightMix);
    carBeamMat.opacity = THREE.MathUtils.lerp(0.0, 0.42, warmLit);
    heliSpotMat.opacity = THREE.MathUtils.lerp(0.0, 0.16, warmLit);

    if (activeMode === 'ghoomo') {
      let ix = walkerState.joyX;
      let iy = walkerState.joyY;
      if (isKeyLeft()) ix -= 1;
      if (isKeyRight()) ix += 1;
      if (isKeyUp()) iy -= 1;
      if (isKeyDown()) iy += 1;

      const mag = Math.hypot(ix, iy);
      if (mag > 0.08) {
        const clampedMag = Math.min(1, mag);
        const nx = ix / mag;
        const ny = iy / mag;

        camera.getWorldDirection(_camForward);
        _camForward.y = 0;
        if (_camForward.lengthSq() < 0.0001) _camForward.set(0, 0, -1);
        _camForward.normalize();
        _camRight.set(-_camForward.z, 0, _camForward.x);

        const moveX = (_camRight.x * nx - _camForward.x * ny) * clampedMag;
        const moveZ = (_camRight.z * nx - _camForward.z * ny) * clampedMag;

        const speed = 12.2 * dt;
        const prevX = walkerState.x;
        const prevZ = walkerState.z;
        const resolved = resolveFullCollision(walkerState.x + moveX * speed, walkerState.z + moveZ * speed, 0.55, houses);
        walkerState.x = resolved.x;
        walkerState.z = resolved.z;

        const deltaX = walkerState.x - prevX;
        const deltaZ = walkerState.z - prevZ;
        camera.position.x += deltaX;
        camera.position.z += deltaZ;

        const targetYaw = Math.atan2(moveX, moveZ);
        let diff = targetYaw - walkerState.rotY;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        walkerState.rotY += diff * Math.min(1, dt * 12);

        walkerState.walkPhase += dt * 11.5 * clampedMag;
        walkerSpeed = 12.2 * clampedMag;
        const swing = Math.sin(walkerState.walkPhase) * 0.68;
        leftLeg.rotation.x = swing;
        rightLeg.rotation.x = -swing;
        leftArm.rotation.x = -swing * 0.85;
        rightArm.rotation.x = swing * 0.85;
        walkerBody.position.y = Math.abs(Math.sin(walkerState.walkPhase)) * 0.1;
      } else {
        walkerSpeed = 0;
        leftLeg.rotation.x *= 0.82;
        rightLeg.rotation.x *= 0.82;
        leftArm.rotation.x *= 0.82;
        rightArm.rotation.x *= 0.82;
        walkerBody.position.y = Math.sin(elapsed * 2.5) * 0.025;
      }

      const groundY = getGroundHeightAt(walkerState.x, walkerState.z);
      walkerGroup.position.set(walkerState.x, groundY, walkerState.z);
      walkerGroup.rotation.y = walkerState.rotY;
      controls.target.set(walkerState.x, groundY + 1.5, walkerState.z);
    } else if (activeMode === 'gaadi') {
      let gas = carState.gasInput;
      let steer = carState.steerInput;
      if (isKeyUp()) gas += 1;
      if (isKeyDown()) gas -= 1;
      if (isKeyLeft()) steer += 1;
      if (isKeyRight()) steer -= 1;

      gas = Math.max(-1, Math.min(1, gas));
      steer = Math.max(-1, Math.min(1, steer));
      carEffectiveGas = gas;
      carEffectiveSteer = steer;

      const accel = gas >= 0 ? gas * 28 : gas * 24;
      carState.speed += accel * dt;
      if (Math.abs(gas) < 0.05) {
        carState.speed *= Math.pow(0.16, dt);
        if (Math.abs(carState.speed) < 0.05) carState.speed = 0;
      }
      carState.speed = Math.max(-12, Math.min(34, carState.speed));

      // Extra brake glow when pressing brake/reverse or holding stopped
      const isPlayerBraking = (gas < -0.1 && carState.speed > -0.2) || (Math.abs(gas) < 0.05 && Math.abs(carState.speed) < 0.6);
      if (isPlayerBraking) {
        taillightMat.emissiveIntensity = THREE.MathUtils.lerp(2.4, 4.0, warmLit);
      }

      if (Math.abs(carState.speed) > 0.25) {
        const turnFactor = Math.min(1, Math.abs(carState.speed) / 6.5);
        const dirSign = carState.speed >= 0 ? 1 : -1;
        carState.rotY += steer * 2.45 * turnFactor * dirSign * dt;
      }

      const vx = Math.sin(carState.rotY) * carState.speed;
      const vz = Math.cos(carState.rotY) * carState.speed;

      const resolved = resolveFullCollision(carState.x + vx * dt, carState.z + vz * dt, 1.35, houses);
      if (Math.abs(resolved.x - (carState.x + vx * dt)) > 0.05 || Math.abs(resolved.z - (carState.z + vz * dt)) > 0.05) {
        carState.speed *= 0.45;
      }
      carState.x = resolved.x;
      carState.z = resolved.z;

      const groundY = getGroundHeightAt(carState.x, carState.z);
      const aheadY = getGroundHeightAt(carState.x + Math.sin(carState.rotY) * 1.8, carState.z + Math.cos(carState.rotY) * 1.8);
      const slopePitch = Math.atan2(groundY - aheadY, 1.8);

      carGroup.position.set(carState.x, groundY, carState.z);
      carGroup.rotation.set(slopePitch, carState.rotY, 0, 'YXZ');

      // Realistic chassis roll in turns & squat on acceleration
      const targetRoll = -steer * (carState.speed / 34) * 0.09;
      const targetPitch = -gas * 0.04;
      carChassisGroup.rotation.z += (targetRoll - carChassisGroup.rotation.z) * Math.min(1, dt * 8);
      carChassisGroup.rotation.x += (targetPitch - carChassisGroup.rotation.x) * Math.min(1, dt * 8);

      for (let i = 0; i < wheels.length; i++) {
        wheels[i].spinGroup.rotation.x += carState.speed * dt * 2.6;
        if (wheels[i].isFront) wheels[i].steerGroup.rotation.y = steer * 0.38;
      }

      // Dynamic speed FOV feel (48 -> 57 deg at top speed)
      const desiredFov = 48 + (Math.abs(carState.speed) / 34) * 9.0;
      if (Math.abs(camera.fov - desiredFov) > 0.05) {
        camera.fov += (desiredFov - camera.fov) * Math.min(1, dt * 6);
        camera.updateProjectionMatrix();
      }

      const backDist = 11.2 + (Math.abs(carState.speed) / 34) * 2.2;
      const backX = -Math.sin(carState.rotY) * backDist;
      const backZ = -Math.cos(carState.rotY) * backDist;
      _desiredCamPos.set(carState.x + backX, groundY + 5.3, carState.z + backZ);
      _desiredTarget.set(
        carState.x + Math.sin(carState.rotY) * 4.5,
        groundY + 1.4,
        carState.z + Math.cos(carState.rotY) * 4.5
      );
      camera.position.lerp(_desiredCamPos, Math.min(1, dt * 5.2));
      controls.target.lerp(_desiredTarget, Math.min(1, dt * 8.0));
    } else if (activeMode === 'helicopter') {
      let forward = heliState.forwardInput;
      let turn = heliState.turnInput;
      let climb = heliState.altInput;
      if (isKeyUp()) forward += 1;
      if (isKeyDown()) forward -= 1;
      if (isKeyLeft()) turn += 1;
      if (isKeyRight()) turn -= 1;
      if (isKeyAscend()) climb += 1;
      if (isKeyDescend()) climb -= 1;

      forward = Math.max(-1, Math.min(1, forward));
      turn = Math.max(-1, Math.min(1, turn));
      climb = Math.max(-1, Math.min(1, climb));

      const altBoost = 1 + Math.min(2.2, Math.max(0, heliState.y - 140) / 700);
      const targetForwardVel = (forward >= 0 ? forward * 36 : forward * 20) * altBoost;
      const forwardRate = Math.abs(forward) > 0.05 ? 2.6 : 2.1;
      heliState.forwardVel += (targetForwardVel - heliState.forwardVel) * (1 - Math.exp(-forwardRate * dt));
      if (Math.abs(forward) <= 0.05 && Math.abs(heliState.forwardVel) < 0.04) {
        heliState.forwardVel = 0;
      }

      const targetYawVel = turn * 1.65;
      const yawRate = Math.abs(turn) > 0.05 ? 6.0 : 5.2;
      heliState.yawVel += (targetYawVel - heliState.yawVel) * (1 - Math.exp(-yawRate * dt));
      if (Math.abs(turn) <= 0.05 && Math.abs(heliState.yawVel) < 0.005) {
        heliState.yawVel = 0;
      }
      heliState.yaw += heliState.yawVel * dt;

      const climbSpeed = 18 + Math.min(250, Math.max(0, heliState.y - 110) * 0.17);
      const targetVertVel = climb * climbSpeed;
      const vertRate = Math.abs(climb) > 0.05 ? 4.4 : 3.8;
      heliState.vertVel += (targetVertVel - heliState.vertVel) * (1 - Math.exp(-vertRate * dt));
      if (Math.abs(climb) <= 0.05 && Math.abs(heliState.vertVel) < 0.03) {
        heliState.vertVel = 0;
      }

      const fx = Math.sin(heliState.yaw);
      const fz = Math.cos(heliState.yaw);
      const nextX = heliState.x + fx * heliState.forwardVel * dt;
      const nextZ = heliState.z + fz * heliState.forwardVel * dt;
      const nextY = heliState.y + heliState.vertVel * dt;

      const resolved = resolveHeliBounds(nextX, nextY, nextZ, houses);
      if (Math.hypot(resolved.x - nextX, resolved.z - nextZ) > 0.08) {
        heliState.forwardVel *= 0.6;
      }
      if (resolved.hitFloor && heliState.vertVel < 0) heliState.vertVel = 0;
      if (resolved.hitCeiling && heliState.vertVel > 0) heliState.vertVel = 0;

      heliState.x = resolved.x;
      heliState.y = resolved.y;
      heliState.z = resolved.z;

      // Gentle tilt into movement (pitch nose-down on forward flight, bank into turns)
      const targetPitch = THREE.MathUtils.clamp((heliState.forwardVel / 36) * 0.22 + forward * 0.06, -0.22, 0.28);
      const targetRoll = THREE.MathUtils.clamp(-(heliState.yawVel / 1.65) * 0.26, -0.28, 0.28);
      const tiltAlpha = 1 - Math.exp(-6.0 * dt);
      heliState.pitch += (targetPitch - heliState.pitch) * tiltAlpha;
      heliState.roll += (targetRoll - heliState.roll) * tiltAlpha;

      const hoverStrength = 1 - Math.min(0.65, Math.abs(heliState.forwardVel) / 36);
      const bobY = Math.sin(elapsed * 2.2) * 0.26 * hoverStrength;
      const visualY = Math.max(resolved.minY - 0.5, heliState.y + bobY);

      heliGroup.position.set(heliState.x, visualY, heliState.z);
      heliGroup.rotation.set(heliState.pitch, heliState.yaw, heliState.roll, 'YXZ');

      const loadBoost = Math.max(Math.abs(forward), Math.abs(climb) * 0.85, Math.abs(turn) * 0.35);
      audioHeliLoad = Math.min(
        1,
        Math.max(loadBoost, (Math.abs(heliState.forwardVel) / 36) * 0.7, Math.min(1, Math.abs(heliState.vertVel) / 60) * 0.45)
      );
      mainRotor.rotation.y += dt * (28 + loadBoost * 8);
      navMats.forEach((m, i) => { m.opacity = 0.35 + 0.65 * Math.abs(Math.sin(elapsed * 3.2 + i * 2.1)); });
      tailRotor.rotation.x += dt * (34 + loadBoost * 9);

      const frame = heliCameraFraming(camera, heliState.y);
      const camBackDist = frame.back + Math.max(0, heliState.forwardVel) * 0.08;
      _desiredCamPos.set(
        heliState.x - fx * camBackDist + fz * frame.side,
        heliState.y + frame.height,
        heliState.z - fz * camBackDist - fx * frame.side
      );
      _desiredTarget.set(
        heliState.x + fx * frame.ahead,
        Math.max(0.5, heliState.y - frame.targetDrop + climb * 1.4),
        heliState.z + fz * frame.ahead
      );
      if (Math.abs(camera.fov - frame.fov) > 0.05) {
        camera.fov += (frame.fov - camera.fov) * Math.min(1, dt * 5);
        camera.updateProjectionMatrix();
      }

      const camPosAlpha = 1 - Math.exp(-5.5 * dt);
      const camTargetAlpha = 1 - Math.exp(-6.5 * dt);
      camera.position.lerp(_desiredCamPos, camPosAlpha);
      controls.target.lerp(_desiredTarget, camTargetAlpha);
      camera.lookAt(controls.target);
    } else if (activeMode === 'metro') {
      let yawDelta = 0;
      let pitchDelta = 0;
      if (isKeyLeft()) yawDelta += 1;
      if (isKeyRight()) yawDelta -= 1;
      if (isKeyUp()) pitchDelta += 1;
      if (isKeyDown()) pitchDelta -= 1;
      if (yawDelta !== 0 || pitchDelta !== 0) {
        metroLook.yawOffset += yawDelta * dt * 1.45;
        metroLook.pitch = THREE.MathUtils.clamp(metroLook.pitch + pitchDelta * dt * 0.9, -0.58, 0.62);
      }
      camera.up.set(0, 1, 0);
      if (metroSystem) {
        metroSystem.getCoachCameraPose(metroLook.yawOffset, metroLook.pitch, camera.position, controls.target);
        camera.lookAt(controls.target);
      }
    }
  }

  function addMetroLookDelta(dx, dy) {
    metroLook.yawOffset -= dx * 0.0058;
    metroLook.pitch = THREE.MathUtils.clamp(metroLook.pitch - dy * 0.0046, -0.58, 0.62);
  }

  return {
    setMode,
    setMetroSystem(ms) {
      metroSystem = ms || null;
    },
    addMetroLookDelta,
    getMetroLookState: () => ({ ...metroLook }),
    setShirtColor,
    setJoystick,
    setDriveInputs,
    setHeliInputs,
    setKey,
    clearKeys,
    update,
    getActiveMode: () => activeMode,
    getCarSpeed: () => carState.speed,
    getCarState: () => ({ ...carState }),
    getWalkerState: () => ({ ...walkerState }),
    getHeliState: () => ({ ...heliState }),
    getAudioState: () => ({
      mode: activeMode,
      carSpeed: carState.speed,
      carGas: carEffectiveGas,
      carSteer: carEffectiveSteer,
      carX: carState.x,
      carZ: carState.z,
      walkerX: walkerState.x,
      walkerZ: walkerState.z,
      walkPhase: walkerState.walkPhase,
      walkSpeed: walkerSpeed,
      heliX: heliState.x,
      heliY: heliState.y,
      heliZ: heliState.z,
      heliLoad: audioHeliLoad,
      metroSpeed: metroSystem ? metroSystem.getTrainState().speed : 0,
    }),
  };
}
