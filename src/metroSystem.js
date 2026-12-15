import * as THREE from '../lib/three.min.js';
import { mergeBufferGeometries } from './carFactory.js';
import {
  EW_ROADS,
  METRO_LOOP_LENGTH,
  METRO_STATIONS,
  METRO_TRACK_Y,
  NS_ROADS,
  RIVER_Z_MAX,
  RIVER_Z_MIN,
  evalMetroLoopAt,
} from './cityLayout.js';

function makeBoxGeo(w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

function makeCylGeo(rt, rb, h, segs, x, y, z, rx = 0, ry = 0, rz = 0) {
  const g = new THREE.CylinderGeometry(rt, rb, h, segs);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

function createStationBoardTexture(station) {
  const w = 512;
  const h = 160;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#ffd400';
  ctx.fillRect(0, 0, w, 46);
  ctx.strokeStyle = '#ffd400';
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, w - 6, h - 6);

  ctx.fillStyle = '#0b0d14';
  ctx.font = '900 22px "Nunito", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('बाज़ी नगर मेट्रो  ·  BAZI NAGAR METRO', w / 2, 24);

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 38px "Baloo 2", "Nunito", system-ui, sans-serif';
  ctx.fillText(station.nameHi, w / 2, 86);

  ctx.fillStyle = '#ffd400';
  ctx.font = '800 24px "Nunito", system-ui, sans-serif';
  ctx.fillText(station.nameEn.toUpperCase(), w / 2, 130);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createTicketKioskTexture() {
  const w = 256;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#0b1528';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#ffd400';
  ctx.fillRect(10, 10, w - 20, 48);

  ctx.fillStyle = '#0b0d14';
  ctx.font = '900 24px "Nunito", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('METRO TICKET', w / 2, 35);

  ctx.fillStyle = '#38bdf8';
  ctx.font = '800 26px "Baloo 2", "Nunito", system-ui, sans-serif';
  ctx.fillText('मेट्रो टिकट काउंटर', w / 2, 102);

  ctx.fillStyle = '#22c55e';
  ctx.fillRect(36, 138, w - 72, 56);
  ctx.fillStyle = '#07140d';
  ctx.font = '900 28px "Nunito", system-ui, sans-serif';
  ctx.fillText('20 SIKKE 🪙', w / 2, 166);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = '700 18px "Nunito", system-ui, sans-serif';
  ctx.fillText('Tap to Buy Ticket', w / 2, 224);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRouteMapTexture() {
  const w = 1024;
  const h = 112;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, w, 28);

  ctx.fillStyle = '#ffd400';
  ctx.font = '900 17px "Nunito", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('BAZI NAGAR METRO  ·  बाज़ी नगर मेट्रो येलो लाइन (YELLOW LOOP)', w / 2, 14);

  const lineY = 58;
  ctx.strokeStyle = '#eab308';
  ctx.lineWidth = 8;
  ctx.beginPath();
  ctx.moveTo(96, lineY);
  ctx.lineTo(w - 96, lineY);
  ctx.stroke();

  const xs = [130, 376, 648, 894];
  METRO_STATIONS.forEach((st, idx) => {
    const sx = xs[idx];
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(sx, lineY, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffd400';
    ctx.beginPath();
    ctx.arc(sx, lineY, 7, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#0f172a';
    ctx.font = '800 18px "Baloo 2", "Nunito", system-ui, sans-serif';
    ctx.fillText(`${st.nameHi} · ${st.nameEn}`, sx, 92);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCoachAdsTexture(variant = 0) {
  const w = 512;
  const h = 192;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  if (variant === 0) {
    ctx.fillStyle = '#111827';
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffd400';
    ctx.fillRect(8, 8, w - 16, h - 16);
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(16, 16, w - 32, h - 32);

    ctx.fillStyle = '#ffd400';
    ctx.font = '900 34px "Nunito", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('DimagBazi @dimagbazi_', w / 2, 58);

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 26px "Baloo 2", "Nunito", system-ui, sans-serif';
    ctx.fillText('पहेली सुलझाओ, बाज़ी नगर में घर पाओ!', w / 2, 110);

    ctx.fillStyle = '#38bdf8';
    ctx.font = '800 20px "Nunito", system-ui, sans-serif';
    ctx.fillText('Comment = Ghar  |  Follow = Bangla  |  Share = Burj', w / 2, 150);
  } else {
    ctx.fillStyle = '#064e3b';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#34d399';
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, w - 16, h - 16);

    ctx.fillStyle = '#fde047';
    ctx.font = '900 30px "Nunito", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('हिसाब बैंक  &  चाय नुक्कड़', w / 2, 54);

    ctx.fillStyle = '#ffffff';
    ctx.font = '800 24px "Baloo 2", "Nunito", system-ui, sans-serif';
    ctx.fillText('ATM से सिक्के निकालो · बाज़ी पार्क घूमो!', w / 2, 106);

    ctx.fillStyle = '#a7f3d0';
    ctx.font = '800 20px "Nunito", system-ui, sans-serif';
    ctx.fillText('Bazi Tower · Paheli Chowk · Case Thana', w / 2, 148);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createTrainFrontBannerTexture() {
  const w = 256;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#0b0d14';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#ffd400';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, w - 4, h - 4);
  ctx.fillStyle = '#ffd400';
  ctx.font = '900 22px "Nunito", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('BAZI NAGAR METRO', w / 2, 24);
  ctx.fillStyle = '#ffffff';
  ctx.font = '800 17px "Baloo 2", "Nunito", system-ui, sans-serif';
  ctx.fillText('बाज़ी नगर मेट्रो', w / 2, 47);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createMetroSystem(scene, options = {}) {
  let arrivalHandler = typeof options.onArrival === 'function' ? options.onArrival : null;
  let doorsOpenHandler = typeof options.onDoorsOpen === 'function' ? options.onDoorsOpen : null;
  let doorsCloseHandler = typeof options.onDoorsClose === 'function' ? options.onDoorsClose : null;

  const metroRoot = new THREE.Group();
  scene.add(metroRoot);

  const dummy = new THREE.Object3D();

  // =========================================================================
  // 1. ELEVATED METRO VIADUCT, RAILS, SLEEPERS & PIERS (Instanced + Merged)
  // =========================================================================
  const concreteMat = new THREE.MeshStandardMaterial({ color: 0xd5dce6, roughness: 0.72, metalness: 0.08 });
  const viaductStripeMat = new THREE.MeshStandardMaterial({
    color: 0xffd400,
    emissive: 0xd99b00,
    emissiveIntensity: 0.12,
    roughness: 0.35,
  });
  const railMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.32, metalness: 0.85 });
  const sleeperMat = new THREE.MeshLambertMaterial({ color: 0x64748b });

  const deckParts = [];
  const stripeParts = [];
  const railParts = [];

  const DECK_SAMPLES = 152;
  const segStep = METRO_LOOP_LENGTH / DECK_SAMPLES;

  for (let i = 0; i < DECK_SAMPLES; i++) {
    const s0 = i * segStep;
    const s1 = (i + 1) * segStep;
    const p0 = evalMetroLoopAt(s0);
    const p1 = evalMetroLoopAt(s1);
    const mx = (p0.x + p1.x) * 0.5;
    const mz = (p0.z + p1.z) * 0.5;
    const dx = p1.x - p0.x;
    const dz = p1.z - p0.z;
    const len = Math.hypot(dx, dz) + 0.14;
    const yaw = Math.atan2(dx, dz);

    // U-girder concrete deck
    deckParts.push(makeBoxGeo(3.9, 0.74, len, mx, METRO_TRACK_Y - 0.42, mz, 0, yaw, 0));
    // Left & right low safety parapet walls
    const rx = Math.cos(yaw);
    const rz = -Math.sin(yaw);
    for (const side of [-1, 1]) {
      deckParts.push(
        makeBoxGeo(0.28, 0.52, len, mx + rx * side * 1.82, METRO_TRACK_Y + 0.16, mz + rz * side * 1.82, 0, yaw, 0)
      );
      stripeParts.push(
        makeBoxGeo(0.10, 0.16, len, mx + rx * side * 1.98, METRO_TRACK_Y - 0.22, mz + rz * side * 1.98, 0, yaw, 0)
      );
      // Running steel rails
      railParts.push(
        makeBoxGeo(0.11, 0.16, len, mx + rx * side * 0.74, METRO_TRACK_Y + 0.04, mz + rz * side * 0.74, 0, yaw, 0)
      );
    }
  }

  const viaductDeckMesh = new THREE.Mesh(mergeBufferGeometries(deckParts), concreteMat);
  viaductDeckMesh.castShadow = true;
  viaductDeckMesh.receiveShadow = true;
  for (const g of deckParts) g.dispose();

  const viaductStripeMesh = new THREE.Mesh(mergeBufferGeometries(stripeParts), viaductStripeMat);
  for (const g of stripeParts) g.dispose();

  const viaductRailMesh = new THREE.Mesh(mergeBufferGeometries(railParts), railMat);
  for (const g of railParts) g.dispose();

  metroRoot.add(viaductDeckMesh, viaductStripeMesh, viaductRailMesh);

  // Instanced Sleepers along the entire loop
  const SLEEPER_COUNT = 260;
  const sleeperGeo = new THREE.BoxGeometry(2.35, 0.12, 0.36);
  const sleeperInst = new THREE.InstancedMesh(sleeperGeo, sleeperMat, SLEEPER_COUNT);
  for (let i = 0; i < SLEEPER_COUNT; i++) {
    const pt = evalMetroLoopAt((i / SLEEPER_COUNT) * METRO_LOOP_LENGTH);
    dummy.position.set(pt.x, METRO_TRACK_Y - 0.03, pt.z);
    dummy.rotation.set(0, pt.yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    sleeperInst.setMatrixAt(i, dummy.matrix);
  }
  metroRoot.add(sleeperInst);

  // Instanced Support Pillars & Pier Caps (placed clear of road intersections and river channel)
  const pillarSpots = [];
  const PILLAR_CANDIDATES = 44;
  for (let i = 0; i < PILLAR_CANDIDATES; i++) {
    const s = (i / PILLAR_CANDIDATES) * METRO_LOOP_LENGTH;
    const pt = evalMetroLoopAt(s);
    const inRiver = pt.z > RIVER_Z_MIN - 2.5 && pt.z < RIVER_Z_MAX + 2.5;
    if (inRiver) continue;
    const nearEW = EW_ROADS.some((rz) => Math.abs(pt.z - rz) < 6.8);
    const nearNS = NS_ROADS.some((rx) => Math.abs(pt.x - rx) < 6.8);
    if (nearEW && nearNS) continue;
    if (pillarSpots.some((ps) => Math.hypot(ps.x - pt.x, ps.z - pt.z) < 14)) continue;
    pillarSpots.push(pt);
  }

  const pillarGeo = new THREE.CylinderGeometry(0.68, 0.84, METRO_TRACK_Y - 0.9, 10);
  pillarGeo.translate(0, (METRO_TRACK_Y - 0.9) * 0.5, 0);
  const pillarInst = new THREE.InstancedMesh(pillarGeo, concreteMat, pillarSpots.length);
  pillarInst.castShadow = true;
  pillarInst.receiveShadow = true;

  const pierCapGeo = new THREE.BoxGeometry(3.6, 0.56, 1.8);
  const pierCapInst = new THREE.InstancedMesh(pierCapGeo, concreteMat, pillarSpots.length);

  pillarSpots.forEach((p, idx) => {
    dummy.position.set(p.x, 0, p.z);
    dummy.rotation.set(0, p.yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    pillarInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(p.x, METRO_TRACK_Y - 0.96, p.z);
    dummy.updateMatrix();
    pierCapInst.setMatrixAt(idx, dummy.matrix);
  });
  metroRoot.add(pillarInst, pierCapInst);

  // =========================================================================
  // 2. FOUR ELEVATED STATIONS ("Bazi Nagar Metro" Hindi+English + Ticket Kiosk)
  // =========================================================================
  const stationCount = METRO_STATIONS.length;
  const stationPlatGeo = new THREE.BoxGeometry(4.8, 0.65, 22.0);
  const stationEdgeGeo = new THREE.BoxGeometry(0.45, 0.12, 22.0);
  const stationRoofGeo = new THREE.BoxGeometry(5.6, 0.32, 23.0);
  const stationBeamGeo = new THREE.BoxGeometry(5.6, 0.14, 23.0);
  const stationColGeo = new THREE.CylinderGeometry(0.14, 0.16, 3.6, 8);
  const stationLightGeo = new THREE.BoxGeometry(0.65, 0.12, 18.0);
  const stationStairGeo = new THREE.BoxGeometry(2.6, 0.55, 11.4);
  const kioskBodyGeo = new THREE.BoxGeometry(1.35, 2.2, 1.05);
  const kioskScreenGeo = new THREE.BoxGeometry(1.06, 1.06, 0.08);

  const stationSteelMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.4, metalness: 0.6 });
  const stationRoofMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.42, metalness: 0.35 });
  const stationLightMat = new THREE.MeshStandardMaterial({
    color: 0xfff8dc,
    emissive: 0xffd466,
    emissiveIntensity: 0.25,
    roughness: 0.2,
  });
  const kioskBodyMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.4 });
  const kioskScreenMat = new THREE.MeshStandardMaterial({
    map: createTicketKioskTexture(),
    emissive: 0x38bdf8,
    emissiveIntensity: 0.45,
    roughness: 0.18,
  });

  const platInst = new THREE.InstancedMesh(stationPlatGeo, concreteMat, stationCount);
  platInst.castShadow = true;
  platInst.receiveShadow = true;
  const edgeInst = new THREE.InstancedMesh(stationEdgeGeo, viaductStripeMat, stationCount);
  const roofInst = new THREE.InstancedMesh(stationRoofGeo, stationRoofMat, stationCount);
  roofInst.castShadow = true;
  const roofTrimInst = new THREE.InstancedMesh(stationBeamGeo, viaductStripeMat, stationCount);
  const stLightInst = new THREE.InstancedMesh(stationLightGeo, stationLightMat, stationCount);
  const stColInst = new THREE.InstancedMesh(stationColGeo, stationSteelMat, stationCount * 4);
  const stairInst = new THREE.InstancedMesh(stationStairGeo, concreteMat, stationCount);
  const kioskBodyInst = new THREE.InstancedMesh(kioskBodyGeo, kioskBodyMat, stationCount);
  kioskBodyInst.castShadow = true;
  const kioskScreenInst = new THREE.InstancedMesh(kioskScreenGeo, kioskScreenMat, stationCount);

  const interactiveMeshes = [];
  const stationBoardMats = [];
  const stationBoardGeo = new THREE.BoxGeometry(5.6, 1.65, 0.22);

  let stColIdx = 0;
  METRO_STATIONS.forEach((st, idx) => {
    const platX = st.x + st.sideSign * 4.35;
    const platY = METRO_TRACK_Y - 0.15;

    dummy.position.set(platX, platY, st.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    platInst.setMatrixAt(idx, dummy.matrix);

    // Yellow tactile edge along the track-facing edge of platform
    dummy.position.set(st.x + st.sideSign * 2.18, platY + 0.34, st.z);
    dummy.updateMatrix();
    edgeInst.setMatrixAt(idx, dummy.matrix);

    // Canopy roof + yellow trim + ceiling LED strip
    dummy.position.set(platX, platY + 3.9, st.z);
    dummy.updateMatrix();
    roofInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(platX, platY + 3.72, st.z);
    dummy.updateMatrix();
    roofTrimInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(platX, platY + 3.64, st.z);
    dummy.updateMatrix();
    stLightInst.setMatrixAt(idx, dummy.matrix);

    for (const dz of [-8.8, -3.0, 3.0, 8.8]) {
      dummy.position.set(platX + st.sideSign * 1.9, platY + 1.95, st.z + dz);
      dummy.updateMatrix();
      stColInst.setMatrixAt(stColIdx++, dummy.matrix);
    }

    // Sloped stair ramp from ground plaza up to platform
    const stairX = st.x + st.sideSign * 7.8;
    const stairSlope = Math.atan2(platY, 9.5);
    dummy.position.set(stairX, platY * 0.5, st.z + 3.2);
    dummy.rotation.set(0, 0, -st.sideSign * stairSlope);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    stairInst.setMatrixAt(idx, dummy.matrix);

    // Ground-level Ticket Counter / Machine right by station entrance
    const kioskRotY = st.sideSign < 0 ? -Math.PI / 2 : Math.PI / 2;
    dummy.position.set(st.kioskX, 1.1, st.kioskZ);
    dummy.rotation.set(0, kioskRotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    kioskBodyInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(st.kioskX + st.sideSign * 0.54, 1.38, st.kioskZ);
    dummy.rotation.set(0, kioskRotY, 0);
    dummy.updateMatrix();
    kioskScreenInst.setMatrixAt(idx, dummy.matrix);

    // Station "Bazi Nagar Metro" Hindi + English illuminated signboard
    const boardMat = new THREE.MeshStandardMaterial({
      map: createStationBoardTexture(st),
      emissive: 0xffe484,
      emissiveMap: createStationBoardTexture(st),
      emissiveIntensity: 0.3,
      roughness: 0.3,
    });
    stationBoardMats.push(boardMat);
    const boardMesh = new THREE.Mesh(stationBoardGeo, boardMat);
    boardMesh.position.set(platX + st.sideSign * 2.25, platY + 4.9, st.z);
    boardMesh.rotation.y = st.sideSign < 0 ? -Math.PI / 2 : Math.PI / 2;
    boardMesh.userData.metroStationId = st.id;
    metroRoot.add(boardMesh);
    interactiveMeshes.push(boardMesh);
  });

  platInst.userData.isMetroStationInst = true;
  roofInst.userData.isMetroStationInst = true;
  kioskBodyInst.userData.isTicketKioskInst = true;
  kioskScreenInst.userData.isTicketKioskInst = true;
  interactiveMeshes.push(platInst, roofInst, kioskBodyInst, kioskScreenInst);

  metroRoot.add(
    platInst,
    edgeInst,
    roofInst,
    roofTrimInst,
    stLightInst,
    stColInst,
    stairInst,
    kioskBodyInst,
    kioskScreenInst
  );

  // =========================================================================
  // 3. 3-COACH METRO TRAIN WITH REAL WALK-IN COACH 1 INTERIOR
  // =========================================================================
  const trainShellMat = new THREE.MeshStandardMaterial({
    color: 0xf1f5f9,
    roughness: 0.25,
    metalness: 0.25,
  });
  const trainYellowMat = new THREE.MeshStandardMaterial({
    color: 0xffd400,
    emissive: 0xd99b00,
    emissiveIntensity: 0.14,
    roughness: 0.26,
    metalness: 0.18,
  });
  const trainDarkMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.55, metalness: 0.35 });
  const interiorSeatMat = new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.55, metalness: 0.08 });
  const interiorFloorMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
  const interiorPoleMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.18, metalness: 0.88 });
  const interiorLightMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xfff8dc,
    emissiveIntensity: 0.85,
    roughness: 0.15,
  });
  const windowGlassMat = new THREE.MeshPhysicalMaterial({
    color: 0xbfe6ff,
    transparent: true,
    opacity: 0.16,
    roughness: 0.08,
    metalness: 0.12,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const trainHeadlightMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xfff4c2,
    emissiveIntensity: 0.9,
    roughness: 0.15,
  });
  const trainTaillightMat = new THREE.MeshStandardMaterial({
    color: 0xff2222,
    emissive: 0xff1e2d,
    emissiveIntensity: 0.9,
    roughness: 0.2,
  });

  const routeMapTex = createRouteMapTexture();
  const routeMapMat = new THREE.MeshStandardMaterial({
    map: routeMapTex,
    emissive: 0xffffff,
    emissiveMap: routeMapTex,
    emissiveIntensity: 0.38,
    roughness: 0.35,
  });
  const adTexA = createCoachAdsTexture(0);
  const adMatA = new THREE.MeshStandardMaterial({
    map: adTexA,
    emissive: 0xffffff,
    emissiveMap: adTexA,
    emissiveIntensity: 0.32,
    roughness: 0.35,
  });
  const adTexB = createCoachAdsTexture(1);
  const adMatB = new THREE.MeshStandardMaterial({
    map: adTexB,
    emissive: 0xffffff,
    emissiveMap: adTexB,
    emissiveIntensity: 0.32,
    roughness: 0.35,
  });
  const frontBannerTex = createTrainFrontBannerTexture();
  const frontBannerMat = new THREE.MeshStandardMaterial({
    map: frontBannerTex,
    emissive: 0xffd400,
    emissiveMap: frontBannerTex,
    emissiveIntensity: 0.55,
    roughness: 0.25,
  });

  function buildCoachGeometryParts(isLeadCoach) {
    const shell = [];
    const yellow = [];
    const dark = [];
    const seats = [];
    const poles = [];

    // Undercarriage & 2 bogies
    dark.push(makeBoxGeo(2.38, 0.26, 7.2, 0, 0.2, 0));
    for (const bz of [-2.15, 2.15]) {
      dark.push(makeBoxGeo(2.06, 0.34, 1.35, 0, 0.16, bz));
      for (const wx of [-0.82, 0.82]) {
        for (const wz of [-0.45, 0.45]) {
          dark.push(makeCylGeo(0.28, 0.28, 0.18, 10, wx, 0.14, bz + wz, 0, 0, Math.PI / 2));
        }
      }
    }

    // Ceiling & roof AC unit
    shell.push(makeBoxGeo(2.58, 0.24, 7.45, 0, 2.98, 0));
    shell.push(makeBoxGeo(1.72, 0.28, 2.1, 0, 3.22, -0.5));
    if (isLeadCoach) {
      // Sleek yellow roof accent & front cowl
      yellow.push(makeBoxGeo(2.6, 0.18, 7.46, 0, 2.86, 0));
    }

    // Left & Right wall segments (leaving central doorway z = -0.82..0.82 and 4 panoramic windows open!)
    for (const side of [-1, 1]) {
      const wx = side * 1.24;
      // Lower body side panels (front & rear of doorway)
      shell.push(makeBoxGeo(0.12, 0.88, 2.82, wx, 0.72, 2.26));
      shell.push(makeBoxGeo(0.12, 0.88, 2.82, wx, 0.72, -2.26));
      // DimagBazi yellow exterior waist stripe
      yellow.push(makeBoxGeo(0.14, 0.28, 2.84, side * 1.255, 0.88, 2.26));
      yellow.push(makeBoxGeo(0.14, 0.28, 2.84, side * 1.255, 0.88, -2.26));
      // Upper header above windows & doorway
      shell.push(makeBoxGeo(0.12, 0.56, 7.42, wx, 2.68, 0));
      // Window mullions/pillars
      for (const pz of [-3.58, -2.22, -0.92, 0.92, 2.22, 3.58]) {
        shell.push(makeBoxGeo(0.13, 1.32, 0.22, wx, 1.80, pz));
      }
    }

    // Front & Rear end bulkheads (with wide window opening so you can see straight ahead/behind)
    for (const endSign of [-1, 1]) {
      const ez = endSign * 3.66;
      shell.push(makeBoxGeo(2.56, 1.05, 0.16, 0, 0.8, ez));
      shell.push(makeBoxGeo(2.56, 0.56, 0.16, 0, 2.68, ez));
      for (const px of [-1.14, 1.14]) {
        shell.push(makeBoxGeo(0.28, 1.3, 0.16, px, 1.82, ez));
      }
      yellow.push(makeBoxGeo(2.6, 0.34, 0.18, 0, 0.62, ez + endSign * 0.02));
      dark.push(makeBoxGeo(2.56, 0.16, 0.16, 0, 0.38, ez + endSign * 0.02));
    }

    // Interior Rows of Seats (Left & Right longitudinal metro benches with backrests & armrests)
    for (const side of [-1, 1]) {
      for (const secZ of [2.25, -2.25]) {
        // Bench seat base + cushioned backrest
        seats.push(makeBoxGeo(0.56, 0.16, 2.35, side * 0.88, 0.72, secZ));
        seats.push(makeBoxGeo(0.14, 0.52, 2.35, side * 1.09, 1.04, secZ));
        // Seat support pedestals
        dark.push(makeBoxGeo(0.42, 0.36, 2.15, side * 0.88, 0.46, secZ));
        // Yellow armrest endcaps
        for (const az of [-1.14, 1.14]) {
          yellow.push(makeBoxGeo(0.58, 0.24, 0.08, side * 0.88, 0.86, secZ + az));
        }
      }
    }

    // Interior Vertical Poles, Overhead Handrails & Hanging Yellow Strap Handles
    for (const pz of [-1.05, 1.05]) {
      poles.push(makeCylGeo(0.032, 0.032, 2.52, 6, 0, 1.58, pz));
      for (const sx of [-0.62, 0.62]) {
        poles.push(makeCylGeo(0.026, 0.026, 2.52, 6, sx, 1.58, pz));
      }
    }
    for (const sx of [-0.58, 0.58]) {
      // Overhead grab rails
      poles.push(makeCylGeo(0.024, 0.024, 6.7, 6, sx, 2.52, 0, Math.PI / 2, 0, 0));
      // 6 hanging yellow strap handles per side = 12 handles
      for (const hz of [-2.85, -1.95, -1.35, 1.35, 1.95, 2.85]) {
        dark.push(makeBoxGeo(0.04, 0.18, 0.05, sx, 2.42, hz));
        yellow.push(makeBoxGeo(0.045, 0.15, 0.16, sx, 2.26, hz));
      }
    }

    return {
      shellGeo: mergeBufferGeometries(shell),
      yellowGeo: mergeBufferGeometries(yellow),
      darkGeo: mergeBufferGeometries(dark),
      seatsGeo: mergeBufferGeometries(seats),
      polesGeo: mergeBufferGeometries(poles),
    };
  }

  // Reusable coach geometries (Coach 1 uses full detail + banners/ads/route strip; Coaches 2 & 3 share merged geos)
  const sharedCoachGeos = buildCoachGeometryParts(true);
  const windowPaneGeo = new THREE.BoxGeometry(2.44, 1.22, 5.2);
  const floorGeo = new THREE.BoxGeometry(2.38, 0.06, 7.2);
  const frontDoorPairGeo = mergeBufferGeometries([
    makeBoxGeo(0.07, 2.02, 0.82, -1.24, 1.38, 0.41),
    makeBoxGeo(0.07, 2.02, 0.82, 1.24, 1.38, 0.41),
  ]);
  const rearDoorPairGeo = mergeBufferGeometries([
    makeBoxGeo(0.07, 2.02, 0.82, -1.24, 1.38, -0.41),
    makeBoxGeo(0.07, 2.02, 0.82, 1.24, 1.38, -0.41),
  ]);
  const headlightPairGeo = mergeBufferGeometries([
    makeBoxGeo(0.36, 0.16, 0.08, -0.78, 0.66, 3.76),
    makeBoxGeo(0.36, 0.16, 0.08, 0.78, 0.66, 3.76),
  ]);
  const taillightPairGeo = mergeBufferGeometries([
    makeBoxGeo(0.38, 0.16, 0.08, -0.78, 0.66, -3.76),
    makeBoxGeo(0.38, 0.16, 0.08, 0.78, 0.66, -3.76),
  ]);

  const coaches = [];
  for (let ci = 0; ci < 3; ci++) {
    const cg = new THREE.Group();
    metroRoot.add(cg);

    const shellMesh = new THREE.Mesh(sharedCoachGeos.shellGeo, trainShellMat);
    shellMesh.castShadow = true;
    const yellowMesh = new THREE.Mesh(sharedCoachGeos.yellowGeo, trainYellowMat);
    const darkMesh = new THREE.Mesh(sharedCoachGeos.darkGeo, trainDarkMat);
    const seatsMesh = new THREE.Mesh(sharedCoachGeos.seatsGeo, interiorSeatMat);
    const polesMesh = new THREE.Mesh(sharedCoachGeos.polesGeo, interiorPoleMat);

    const floorMesh = new THREE.Mesh(floorGeo, interiorFloorMat);
    floorMesh.position.set(0, 0.34, 0);

    const glassMesh = new THREE.Mesh(windowPaneGeo, windowGlassMat);
    glassMesh.position.set(0, 1.8, 0);

    // Animated sliding door pairs on both sides
    const fDoorPair = new THREE.Mesh(frontDoorPairGeo, trainYellowMat);
    const rDoorPair = new THREE.Mesh(rearDoorPairGeo, trainYellowMat);
    cg.add(fDoorPair, rDoorPair);
    const doorLeaves = [{ fLeaf: fDoorPair, rLeaf: rDoorPair }];

    cg.add(shellMesh, yellowMesh, darkMesh, seatsMesh, polesMesh, floorMesh, glassMesh);

    if (ci === 0) {
      // Hero Coach 1 extra interior details: bright ceiling LED bar, route map strips, interior ads, front destination sign
      const ceilLight = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.06, 6.7), interiorLightMat);
      ceilLight.position.set(0, 2.84, 0);
      cg.add(ceilLight);

      // Route map strips above windows on both inner walls
      const routeGeo = new THREE.PlaneGeometry(5.6, 0.32);
      for (const side of [-1, 1]) {
        const routeStrip = new THREE.Mesh(routeGeo, routeMapMat);
        routeStrip.position.set(side * 1.15, 2.58, 0);
        routeStrip.rotation.y = side < 0 ? Math.PI / 2 : -Math.PI / 2;
        cg.add(routeStrip);
      }

      // Interior ads on front & rear bulkheads (immediately visible when looking inside coach!)
      const adGeo = new THREE.PlaneGeometry(1.75, 0.64);
      const frontAd = new THREE.Mesh(adGeo, adMatA);
      frontAd.position.set(0, 2.52, 3.55);
      frontAd.rotation.y = Math.PI;
      const rearAd = new THREE.Mesh(adGeo, adMatB);
      rearAd.position.set(0, 2.52, -3.55);
      cg.add(frontAd, rearAd);

      // Front windshield destination LED board + headlights
      const bannerMesh = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.38), frontBannerMat);
      bannerMesh.position.set(0, 2.66, 3.76);
      const hlPair = new THREE.Mesh(headlightPairGeo, trainHeadlightMat);
      cg.add(bannerMesh, hlPair);
    }

    if (ci === 2) {
      // Rear tail lights + rear destination banner
      const rearBanner = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 0.38), frontBannerMat);
      rearBanner.position.set(0, 2.66, -3.76);
      rearBanner.rotation.y = Math.PI;
      const tlPair = new THREE.Mesh(taillightPairGeo, trainTaillightMat);
      cg.add(rearBanner, tlPair);
    }

    coaches.push({
      group: cg,
      doorLeaves,
      offsetFromLead: ci * 8.15,
      x: 0,
      y: METRO_TRACK_Y,
      z: 0,
      yaw: 0,
    });
  }

  // =========================================================================
  // 4. METRO TRAIN STATE MACHINE (Continuous loop, stops, doors, announcements)
  // =========================================================================
  const CRUISE_SPEED = 24.0; // m/s
  const STATION_DWELL_SEC = 5.4;
  const DOOR_TRANSITION_SEC = 1.05;

  // Start train approaching Paheli Chowk station so players see it quickly on load!
  let trainS = (METRO_STATIONS[0].s - 34 + METRO_LOOP_LENGTH) % METRO_LOOP_LENGTH;
  let trainSpeed = CRUISE_SPEED;
  let phase = 'cruising'; // 'cruising' | 'stopped' | 'closing'
  let phaseTimer = 0;
  let doorOpen = 0; // 0..1
  let targetStationIdx = 0;
  let currentStationIdx = -1;

  function computeForwardDist(fromS, toS) {
    return ((toS - fromS) % METRO_LOOP_LENGTH + METRO_LOOP_LENGTH) % METRO_LOOP_LENGTH;
  }

  function positionCoaches() {
    for (let i = 0; i < coaches.length; i++) {
      const c = coaches[i];
      const pose = evalMetroLoopAt(trainS - c.offsetFromLead);
      c.x = pose.x;
      c.y = METRO_TRACK_Y;
      c.z = pose.z;
      c.yaw = pose.yaw;
      c.group.position.set(pose.x, METRO_TRACK_Y, pose.z);
      c.group.rotation.y = pose.yaw;

      const slide = doorOpen * 0.72;
      for (let d = 0; d < c.doorLeaves.length; d++) {
        c.doorLeaves[d].fLeaf.position.z = slide;
        c.doorLeaves[d].rLeaf.position.z = -slide;
      }
    }
  }

  positionCoaches();

  function update(dt, elapsed, nightMix = 0, eveningMix = 0) {
    const safeDt = Math.max(0.001, Math.min(0.08, Number.isFinite(dt) ? dt : 0.016));
    const warmLit = Math.min(1, eveningMix * 0.72 + nightMix);

    stationLightMat.emissiveIntensity = THREE.MathUtils.lerp(0.22, 2.2, warmLit);
    kioskScreenMat.emissiveIntensity = THREE.MathUtils.lerp(0.35, 1.35, warmLit);
    viaductStripeMat.emissiveIntensity = THREE.MathUtils.lerp(0.1, 0.75, warmLit);
    interiorLightMat.emissiveIntensity = THREE.MathUtils.lerp(0.5, 2.1, warmLit);
    routeMapMat.emissiveIntensity = THREE.MathUtils.lerp(0.25, 0.95, warmLit);
    adMatA.emissiveIntensity = THREE.MathUtils.lerp(0.22, 0.85, warmLit);
    adMatB.emissiveIntensity = THREE.MathUtils.lerp(0.22, 0.85, warmLit);
    trainHeadlightMat.emissiveIntensity = THREE.MathUtils.lerp(0.75, 2.8, warmLit);
    trainTaillightMat.emissiveIntensity = THREE.MathUtils.lerp(0.75, 2.6, warmLit);
    for (let i = 0; i < stationBoardMats.length; i++) {
      stationBoardMats[i].emissiveIntensity = THREE.MathUtils.lerp(0.24, 1.15, warmLit);
    }

    const targetStation = METRO_STATIONS[targetStationIdx];
    const nextIdx = (targetStationIdx + 1) % METRO_STATIONS.length;
    const nextStation = METRO_STATIONS[nextIdx];

    if (phase === 'cruising') {
      doorOpen = Math.max(0, doorOpen - safeDt / DOOR_TRANSITION_SEC);
      const distToStation = computeForwardDist(trainS, targetStation.s);
      const desiredSpeed = distToStation < 34 ? Math.max(3.6, (distToStation / 34) * CRUISE_SPEED) : CRUISE_SPEED;
      trainSpeed += (desiredSpeed - trainSpeed) * Math.min(1, safeDt * 5.2);
      const step = trainSpeed * safeDt;

      if (distToStation <= step + 0.35 || distToStation > METRO_LOOP_LENGTH - 1.5) {
        trainS = targetStation.s;
        trainSpeed = 0;
        phase = 'stopped';
        phaseTimer = STATION_DWELL_SEC;
        currentStationIdx = targetStationIdx;
        arrivalHandler?.({
          station: targetStation,
          nextStation,
          stationIndex: targetStationIdx,
        });
        doorsOpenHandler?.({
          station: targetStation,
          nextStation,
          stationIndex: targetStationIdx,
        });
      } else {
        trainS = (trainS + step) % METRO_LOOP_LENGTH;
      }
    } else if (phase === 'stopped') {
      trainSpeed = 0;
      doorOpen = Math.min(1, doorOpen + safeDt / DOOR_TRANSITION_SEC);
      phaseTimer -= safeDt;
      if (phaseTimer <= 0) {
        phase = 'closing';
        phaseTimer = DOOR_TRANSITION_SEC;
        doorsCloseHandler?.({
          station: targetStation,
          nextStation,
          stationIndex: targetStationIdx,
        });
      }
    } else if (phase === 'closing') {
      trainSpeed = 0;
      doorOpen = Math.max(0, doorOpen - safeDt / DOOR_TRANSITION_SEC);
      phaseTimer -= safeDt;
      if (phaseTimer <= 0) {
        doorOpen = 0;
        phase = 'cruising';
        currentStationIdx = -1;
        targetStationIdx = nextIdx;
        trainSpeed = 3.2;
      }
    }

    void elapsed;
    positionCoaches();
  }

  function getNearestStation(x, z) {
    let best = METRO_STATIONS[0];
    let bestDist = Infinity;
    for (let i = 0; i < METRO_STATIONS.length; i++) {
      const st = METRO_STATIONS[i];
      const d = Math.min(Math.hypot(x - st.x, z - st.z), Math.hypot(x - st.kioskX, z - st.kioskZ));
      if (d < bestDist) {
        bestDist = d;
        best = st;
      }
    }
    return { station: best, dist: bestDist };
  }

  function getStationEtaSec(stationId) {
    const idx = METRO_STATIONS.findIndex((s) => s.id === stationId);
    if (idx === -1) return 10;
    if ((phase === 'stopped' || phase === 'closing') && currentStationIdx === idx) {
      return 0;
    }
    const dist = computeForwardDist(trainS, METRO_STATIONS[idx].s);
    const legsBetween = ((idx - targetStationIdx + METRO_STATIONS.length) % METRO_STATIONS.length);
    return Math.max(1, Math.round(dist / CRUISE_SPEED + legsBetween * (STATION_DWELL_SEC + 1)));
  }

  function getCoachCameraPose(lookYawOffset = 0.95, lookPitch = 0.0, outPos = new THREE.Vector3(), outTarget = new THREE.Vector3()) {
    const lead = coaches[0];
    const cosY = Math.cos(lead.yaw);
    const sinY = Math.sin(lead.yaw);

    // Standing/seated inside Coach 1 aisle slightly left of center so seats, poles, handles, route map, ads & windows frame cleanly
    const lx = -0.18;
    const ly = 1.72;
    const lz = -0.35;

    const wx = lead.x + lx * cosY + lz * sinY;
    const wy = lead.y + ly;
    const wz = lead.z - lx * sinY + lz * cosY;
    outPos.set(wx, wy, wz);

    const viewYaw = lead.yaw + lookYawOffset;
    const horiz = Math.cos(lookPitch);
    const dx = Math.sin(viewYaw) * horiz;
    const dy = Math.sin(lookPitch);
    const dz = Math.cos(viewYaw) * horiz;
    outTarget.set(wx + dx * 12, wy + dy * 12, wz + dz * 12);

    return { position: outPos, target: outTarget, coach: lead };
  }

  function getTrainState() {
    const lead = coaches[0];
    const targetSt = METRO_STATIONS[targetStationIdx];
    const nextIdx = (targetStationIdx + 1) % METRO_STATIONS.length;
    const nextSt = METRO_STATIONS[nextIdx];
    const activeStop = currentStationIdx >= 0 ? METRO_STATIONS[currentStationIdx] : null;
    return {
      s: trainS,
      speed: trainSpeed,
      phase,
      doorOpen,
      isStoppedAtStation: phase === 'stopped' && doorOpen > 0.35,
      currentStationIndex: currentStationIdx,
      currentStation: activeStop,
      targetStation: targetSt,
      nextStation: activeStop ? nextSt : targetSt,
      coach1: { x: lead.x, y: lead.y, z: lead.z, yaw: lead.yaw },
    };
  }

  return {
    update,
    getStations: () => METRO_STATIONS,
    getNearestStation,
    getStationEtaSec,
    getCoachCameraPose,
    getTrainState,
    getInteractiveMeshes: () => interactiveMeshes,
    setEventHandlers({ onArrival, onDoorsOpen, onDoorsClose } = {}) {
      if (typeof onArrival === 'function') arrivalHandler = onArrival;
      if (typeof onDoorsOpen === 'function') doorsOpenHandler = onDoorsOpen;
      if (typeof onDoorsClose === 'function') doorsCloseHandler = onDoorsClose;
    },
    coaches,
    viaductDeckMesh,
    sleeperInst,
    pillarInst,
    platInst,
    kioskBodyInst,
  };
}
