import * as THREE from '../lib/three.min.js';
import { createTrafficCarAssets, createSoftShadowTexture } from './carFactory.js';
import {
  LANE_OFFSET,
  SIDEWALK_OFFSET,
  ROUNDABOUT_RADIUS,
  RIVER_Z_CENTER,
  PARK_BLOCKS,
  METRO_STATIONS,
  METRO_TRACK_Y,
  NS_ROADS,
  EW_ROADS,
  BRIDGE_X_CENTERS,
  buildRoadGraph,
  getGroundHeightAt,
} from './cityLayout.js';

function createSoftBeamTexture() {
  const w = 64;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(w / 2, h * 0.85, 2, w / 2, h * 0.45, w * 0.48);
  grad.addColorStop(0, 'rgba(255, 244, 195, 0.9)');
  grad.addColorStop(0.5, 'rgba(255, 232, 160, 0.32)');
  grad.addColorStop(1, 'rgba(255, 220, 120, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSoftBrakeGlowTexture() {
  const w = 32;
  const h = 32;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(w / 2, h * 0.32, 1, w / 2, h * 0.5, w * 0.48);
  grad.addColorStop(0, 'rgba(255, 52, 52, 0.92)');
  grad.addColorStop(0.5, 'rgba(255, 28, 36, 0.36)');
  grad.addColorStop(1, 'rgba(255, 20, 20, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createCityLife(scene, options = {}) {
  const lifeGroup = new THREE.Group();
  scene.add(lifeGroup);
  let hornHandler = typeof options.onCarHorn === 'function' ? options.onCarHorn : null;

  const roadGraph = buildRoadGraph();
  const dummy = new THREE.Object3D();

  // Deterministic PRNG
  let seed = 202612;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // =========================================================================
  // 1. TRAFFIC SIGNALS AT KEY INTERSECTIONS (Instanced poles + dynamic bulbs)
  // =========================================================================
  const signalNodes = roadGraph.nodes.filter((n) => n.hasSignal);
  const signalHeads = [];
  for (const sn of signalNodes) {
    // 2 diagonally placed signal poles per intersection covering NS and EW views
    signalHeads.push({ node: sn, x: sn.x + 5.1, z: sn.z + 5.1, rotY: 0 });
    signalHeads.push({ node: sn, x: sn.x - 5.1, z: sn.z - 5.1, rotY: Math.PI });
  }

  const sigPoleGeo = new THREE.CylinderGeometry(0.09, 0.12, 4.4, 6);
  sigPoleGeo.translate(0, 2.2, 0);
  const sigPoleMat = new THREE.MeshLambertMaterial({ color: 0x1e2430 });
  const sigPoleInst = new THREE.InstancedMesh(sigPoleGeo, sigPoleMat, signalHeads.length);

  const sigBoxGeo = new THREE.BoxGeometry(0.46, 1.15, 0.46);
  sigBoxGeo.translate(0, 4.5, 0);
  const sigBoxMat = new THREE.MeshLambertMaterial({ color: 0x11151d });
  const sigBoxInst = new THREE.InstancedMesh(sigBoxGeo, sigBoxMat, signalHeads.length);

  const sigLightGeo = new THREE.SphereGeometry(0.14, 6, 5);
  const sigGreenMat = new THREE.MeshBasicMaterial({ color: 0x22c55e });
  const sigRedMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
  const sigAmberMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });

  // Per-axis light indicators on each signal head (NS faces +Z/-Z, EW faces +X/-X)
  const nsLensInst = new THREE.InstancedMesh(sigLightGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }), signalHeads.length);
  const ewLensInst = new THREE.InstancedMesh(sigLightGeo, new THREE.MeshBasicMaterial({ color: 0xffffff }), signalHeads.length);

  signalHeads.forEach((sh, i) => {
    dummy.position.set(sh.x, 0, sh.z);
    dummy.rotation.set(0, sh.rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    sigPoleInst.setMatrixAt(i, dummy.matrix);
    sigBoxInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(sh.x, 4.55, sh.z + (sh.rotY === 0 ? -0.24 : 0.24));
    dummy.updateMatrix();
    nsLensInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(sh.x + (sh.rotY === 0 ? -0.24 : 0.24), 4.55, sh.z);
    dummy.updateMatrix();
    ewLensInst.setMatrixAt(i, dummy.matrix);
  });
  lifeGroup.add(sigPoleInst, sigBoxInst, nsLensInst, ewLensInst);
  void sigGreenMat;
  void sigRedMat;
  void sigAmberMat;

  const CYCLE_DURATION = 11.0; // seconds per full NS/EW signal cycle
  function getNodeSignalPhase(node, elapsed) {
    if (!node || !node.hasSignal) return 'ALL_GREEN';
    const offset = ((Math.abs(node.x) + Math.abs(node.z)) * 0.03) % CYCLE_DURATION;
    const t = (elapsed + offset) % CYCLE_DURATION;
    // 0..4.5s: NS Green, EW Red | 4.5..5.5s: NS Amber, EW Red | 5.5..10s: EW Green, NS Red | 10..11s: EW Amber, NS Red
    if (t < 4.5) return 'NS_GREEN';
    if (t < 5.5) return 'NS_AMBER';
    if (t < 10.0) return 'EW_GREEN';
    return 'EW_AMBER';
  }

  // =========================================================================
  // 2. AUTONOMOUS LUXURY SPORTS CARS (54 instanced clearcoat cars + 5-spoke alloys)
  // =========================================================================
  const CAR_COUNT = 54;
  const TURN_TRIM = 4.6;
  const ROUNDABOUT_LANE_R = ROUNDABOUT_RADIUS + 1.8;

  const trafficCarAssets = createTrafficCarAssets();
  const {
    bodyGeo: carBodyGeo,
    glassGeo: carGlassGeo,
    aeroGeo: carAeroGeo,
    tireGeo: carTireGeo,
    alloyGeo: carAlloyGeo,
    headLampGeo,
    tailLampGeo,
  } = trafficCarAssets.geometries;
  const {
    bodyMat: carBodyMat,
    glassMat: carCabinMat,
    aeroMat: carAeroMat,
    tireMat: carTireMat,
    alloyMat: carAlloyMat,
    headLampMat,
    tailLampMat,
  } = trafficCarAssets.materials;

  const carBodyInst = new THREE.InstancedMesh(carBodyGeo, carBodyMat, CAR_COUNT);
  carBodyInst.castShadow = true;

  const carCabinInst = new THREE.InstancedMesh(carGlassGeo, carCabinMat, CAR_COUNT);
  const carAeroInst = new THREE.InstancedMesh(carAeroGeo, carAeroMat, CAR_COUNT);
  const carTireInst = new THREE.InstancedMesh(carTireGeo, carTireMat, CAR_COUNT);
  const carAlloyInst = new THREE.InstancedMesh(carAlloyGeo, carAlloyMat, CAR_COUNT);
  const headLampInst = new THREE.InstancedMesh(headLampGeo, headLampMat, CAR_COUNT);
  const tailLampInst = new THREE.InstancedMesh(tailLampGeo, tailLampMat, CAR_COUNT);

  // Night road headlight projection pools
  const beamGeo = new THREE.PlaneGeometry(3.4, 8.2);
  beamGeo.rotateX(-Math.PI / 2);
  beamGeo.translate(0, 0.12, 5.4);
  const beamMat = new THREE.MeshBasicMaterial({
    map: createSoftBeamTexture(),
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const beamInst = new THREE.InstancedMesh(beamGeo, beamMat, CAR_COUNT);

  const brakeGlowGeo = new THREE.PlaneGeometry(1.75, 1.85);
  brakeGlowGeo.rotateX(-Math.PI / 2);
  brakeGlowGeo.translate(0, 0.14, -2.55);
  const brakeGlowMat = new THREE.MeshBasicMaterial({
    map: createSoftBrakeGlowTexture(),
    transparent: true,
    opacity: 0.72,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const brakeGlowInst = new THREE.InstancedMesh(brakeGlowGeo, brakeGlowMat, CAR_COUNT);

  const carShadowGeo = new THREE.PlaneGeometry(2.25, 4.35);
  carShadowGeo.rotateX(-Math.PI / 2);
  carShadowGeo.translate(0, 0.08, 0.02);
  const carShadowMat = new THREE.MeshBasicMaterial({
    map: createSoftShadowTexture(),
    transparent: true,
    opacity: 0.68,
    depthWrite: false,
  });
  const carShadowInst = new THREE.InstancedMesh(carShadowGeo, carShadowMat, CAR_COUNT);

  const carPalette = [
    0xffd400, // DimagBazi Racing Gold
    0xdc2626, // Rosso Corsa Red
    0x1d4ed8, // Sapphire Metallic Blue
    0xf8fafc, // Pearl White
    0x059669, // Emerald Metallic
    0xf97316, // Papaya Orange
    0x38bdf8, // Ice Azure
    0x111827, // Obsidian Black
    0x94a3b8, // Liquid Silver
  ];

  // Helper to compute start/end world coordinates of a road edge in right-hand lane
  function getEdgeLaneEndpoints(edge) {
    if (edge.kind === 'arc') {
      // Roundabout arc at radius ROUNDABOUT_LANE_R
      const a0 = Math.atan2(edge.from.z, edge.from.x);
      const a1 = Math.atan2(edge.to.z, edge.to.x);
      return { isArc: true, a0, a1 };
    }
    const rightX = -edge.dirZ;
    const rightZ = edge.dirX;
    const trimFrom = edge.from.isRoundabout ? 3.2 : TURN_TRIM;
    const trimTo = edge.to.isRoundabout ? 3.2 : TURN_TRIM;

    const sx = edge.from.x + edge.dirX * trimFrom + rightX * LANE_OFFSET;
    const sz = edge.from.z + edge.dirZ * trimFrom + rightZ * LANE_OFFSET;
    const ex = edge.to.x - edge.dirX * trimTo + rightX * LANE_OFFSET;
    const ez = edge.to.z - edge.dirZ * trimTo + rightZ * LANE_OFFSET;
    const segLen = Math.max(4, Math.hypot(ex - sx, ez - sz));
    return { isArc: false, sx, sz, ex, ez, segLen };
  }

  function pickNextEdge(prevEdge) {
    const candidates = prevEdge.to.outEdges;
    if (!candidates || candidates.length === 0) return prevEdge;
    // Prefer not doing immediate U-turns unless dead-end
    const nonUturn = candidates.filter((e) => e.to !== prevEdge.from);
    const pool = nonUturn.length > 0 ? nonUturn : candidates;
    return pool[Math.floor(rand() * pool.length)];
  }

  function evalEdgePos(edge, u) {
    const info = getEdgeLaneEndpoints(edge);
    if (info.isArc) {
      let da = info.a1 - info.a0;
      // Counterclockwise in XZ (+X east, +Z south): angle decreases (0 -> -PI/2 -> -PI -> PI/2)
      while (da > 0) da -= Math.PI * 2;
      while (da < -Math.PI) da += Math.PI * 2;
      const ang = info.a0 + da * u;
      const x = Math.cos(ang) * ROUNDABOUT_LANE_R;
      const z = Math.sin(ang) * ROUNDABOUT_LANE_R;
      const tx = -Math.sin(ang) * Math.sign(da);
      const tz = Math.cos(ang) * Math.sign(da);
      return { x, z, yaw: Math.atan2(tx, tz), len: (Math.PI * ROUNDABOUT_LANE_R) / 2 };
    }
    const x = info.sx + (info.ex - info.sx) * u;
    const z = info.sz + (info.ez - info.sz) * u;
    return { x, z, yaw: Math.atan2(edge.dirX, edge.dirZ), len: info.segLen };
  }

  const cars = [];
  const initTailColor = new THREE.Color(0.22, 0.012, 0.015);
  const zeroScaleMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
  // Spread initial cars cleanly across distinct edges so none start overlapping
  const shuffledEdges = [...roadGraph.edges].sort(() => rand() - 0.5);
  for (let i = 0; i < CAR_COUNT; i++) {
    const startEdge = shuffledEdges[i % shuffledEdges.length];
    const startU = 0.25 + rand() * 0.5;
    const p = evalEdgePos(startEdge, startU);
    cars.push({
      id: i,
      edge: startEdge,
      u: startU,
      mode: 'edge', // 'edge' | 'turn'
      turnT: 0,
      turnDur: 0.5,
      p0: { x: p.x, z: p.z },
      p1: { x: p.x, z: p.z },
      p2: { x: p.x, z: p.z },
      nextEdge: null,
      x: p.x,
      y: getGroundHeightAt(p.x, p.z),
      z: p.z,
      yaw: p.yaw,
      baseSpeed: 10.5 + rand() * 5.0,
      speed: 11.0,
      brakeLevel: 0,
      isBraking: false,
      stopWaitTime: 0,
      crossingPauseTimer: 0,
      crossingClearedEdgeId: null,
      hornCooldown: 2.0 + rand() * 8.0,
      flashTimer: 0,
    });
    carBodyInst.setColorAt(i, new THREE.Color(carPalette[i % carPalette.length]));
    tailLampInst.setColorAt(i, initTailColor);
    brakeGlowInst.setMatrixAt(i, zeroScaleMatrix);
  }
  if (carBodyInst.instanceColor) carBodyInst.instanceColor.needsUpdate = true;
  if (tailLampInst.instanceColor) tailLampInst.instanceColor.needsUpdate = true;
  lifeGroup.add(carBodyInst, carCabinInst, carAeroInst, carTireInst, carAlloyInst, headLampInst, tailLampInst, beamInst, brakeGlowInst, carShadowInst);

  // =========================================================================
  // 3. WALKING PEDESTRIANS ON FOOTPATHS, PLACES & METRO PLATFORMS (88 people)
  // =========================================================================
  const PED_COUNT = 88;
  const pedPaths = [];
  const platformPaths = [];

  // Sidewalk loops around residential/downtown blocks (strictly on SIDEWALK_OFFSET)
  for (const rx of [-212, -170, -128, -86, -44, 44, 86, 128, 170, 212]) {
    const side = rand() > 0.5 ? SIDEWALK_OFFSET : -SIDEWALK_OFFSET;
    pedPaths.push([
      { x: rx + side, z: -242 },
      { x: rx + side, z: 24 },
    ]);
    pedPaths.push([
      { x: rx - side, z: 72 },
      { x: rx - side, z: 262 },
    ]);
  }
  for (const rz of [-212, -128, -34, 30, 66, 108, 148, 230]) {
    const side = rand() > 0.5 ? SIDEWALK_OFFSET : -SIDEWALK_OFFSET;
    pedPaths.push([
      { x: -242, z: rz + side },
      { x: 242, z: rz + side },
    ]);
  }
  // Park & Place stroll loops (people walking around Paheli Chowk, Case Thana, Hisaab Bank, Bazi Park & Chai Nukkad)
  for (const pk of PARK_BLOCKS) {
    const cx = (pk.xMin + pk.xMax) / 2;
    const cz = (pk.zMin + pk.zMax) / 2;
    const rx = (pk.xMax - pk.xMin) * 0.36;
    const rz = (pk.zMax - pk.zMin) * 0.36;
    pedPaths.push([
      { x: cx - rx, z: cz - rz },
      { x: cx + rx, z: cz - rz },
      { x: cx + rx, z: cz + rz },
      { x: cx - rx, z: cz + rz },
    ]);
  }
  // Dedicated loops right around Chai Dukaan Nukkad & all 4 Metro Station plazas + elevated platforms
  pedPaths.push([
    { x: -61, z: -53 },
    { x: -50, z: -53 },
    { x: -50, z: -41 },
    { x: -61, z: -41 },
  ]);
  for (const st of METRO_STATIONS) {
    // Ground-level station plaza commuters
    pedPaths.push([
      { x: st.kioskX - 2.4, z: st.z - 8.5 },
      { x: st.kioskX + 2.4, z: st.z - 8.5 },
      { x: st.kioskX + 2.4, z: st.z + 8.5 },
      { x: st.kioskX - 2.4, z: st.z + 8.5 },
    ]);
    // Elevated platform commuters
    const px = st.x + st.sideSign * 4.6;
    platformPaths.push([
      { x: px, z: st.z - 8.0, fixedY: METRO_TRACK_Y + 0.18 },
      { x: px, z: st.z + 8.0, fixedY: METRO_TRACK_Y + 0.18 },
    ]);
  }
  // Bridge pedestrian walkways (across Grand Bridge sidewalk x = +4.8 and -4.8)
  for (const bx of BRIDGE_X_CENTERS) {
    pedPaths.push([
      { x: bx + 4.4, z: 24 },
      { x: bx + 4.4, z: 72 },
    ]);
  }
  // Downtown fountain ring loop
  pedPaths.push([
    { x: -11, z: -93 },
    { x: 11, z: -93 },
    { x: 11, z: -71 },
    { x: -11, z: -71 },
  ]);
  // Bazi Tower outer plaza stroll loop (r = 13.8m, right on the circular plaza sidewalk)
  const baziStroll = [];
  for (let a = 0; a < 10; a++) {
    const ang = (a / 10) * Math.PI * 2;
    baziStroll.push({ x: Math.cos(ang) * 14.0, z: Math.sin(ang) * 14.0 });
  }
  pedPaths.push(baziStroll);

  const pedTorsoGeo = new THREE.BoxGeometry(0.42, 0.55, 0.24);
  pedTorsoGeo.translate(0, 0.96, 0);
  const pedTorsoMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const pedTorsoInst = new THREE.InstancedMesh(pedTorsoGeo, pedTorsoMat, PED_COUNT);
  pedTorsoInst.castShadow = true;

  const pedHeadGeo = new THREE.SphereGeometry(0.18, 7, 6);
  pedHeadGeo.translate(0, 1.44, 0);
  const pedHeadMat = new THREE.MeshLambertMaterial({ color: 0xe6b89c });
  const pedHeadInst = new THREE.InstancedMesh(pedHeadGeo, pedHeadMat, PED_COUNT);

  const pedLegGeo = new THREE.BoxGeometry(0.15, 0.66, 0.16);
  pedLegGeo.translate(0, -0.33, 0);
  const pedLegMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
  const pedLeftLegInst = new THREE.InstancedMesh(pedLegGeo, pedLegMat, PED_COUNT);
  const pedRightLegInst = new THREE.InstancedMesh(pedLegGeo, pedLegMat, PED_COUNT);

  const shirtColors = [0xffd400, 0xef4444, 0x3b82f6, 0x10b981, 0xf97316, 0xec4899, 0xf8fafc, 0x8b5cf6];
  const peds = [];
  const allPedPaths = [...pedPaths, ...platformPaths];
  for (let i = 0; i < PED_COUNT; i++) {
    // Ensure last 8 pedestrians walk on the 4 elevated metro platforms (2 per station)
    const path =
      i >= PED_COUNT - 8 && platformPaths.length > 0
        ? platformPaths[(i - (PED_COUNT - 8)) % platformPaths.length]
        : pedPaths[i % pedPaths.length];
    const segIdx = Math.floor(rand() * path.length);
    const t = rand();
    const pt = path[segIdx];
    peds.push({
      path,
      segIdx,
      t,
      x: pt.x,
      z: pt.z,
      fixedY: Number.isFinite(pt.fixedY) ? pt.fixedY : null,
      dir: rand() > 0.5 ? 1 : -1,
      speed: 2.1 + rand() * 1.1,
      phase: rand() * Math.PI * 2,
      isLoop: path.length > 2,
    });
    pedTorsoInst.setColorAt(i, new THREE.Color(shirtColors[i % shirtColors.length]));
  }
  void allPedPaths;
  if (pedTorsoInst.instanceColor) pedTorsoInst.instanceColor.needsUpdate = true;
  lifeGroup.add(pedTorsoInst, pedHeadInst, pedLeftLegInst, pedRightLegInst);

  // =========================================================================
  // 4. RIVER BOATS GLIDING ALONG EXPANDED RIVER CHANNEL
  // =========================================================================
  const boats = [];
  const boatConfigs = [
    { x: -210, z: RIVER_Z_CENTER - 4.2, speed: 5.5, dir: 1, color: 0xf8fafc, trim: 0xffd400 },
    { x: 140, z: RIVER_Z_CENTER + 4.2, speed: 4.8, dir: -1, color: 0xef4444, trim: 0xf8fafc },
    { x: -30, z: RIVER_Z_CENTER + 3.5, speed: 6.2, dir: -1, color: 0xffd400, trim: 0x181c24 },
    { x: 40, z: RIVER_Z_CENTER - 3.6, speed: 5.1, dir: 1, color: 0x38bdf8, trim: 0xf8fafc },
    { x: -120, z: RIVER_Z_CENTER + 4.4, speed: 5.8, dir: 1, color: 0x10b981, trim: 0xffd400 },
  ];
  for (const cfg of boatConfigs) {
    const bg = new THREE.Group();
    const hull = new THREE.Mesh(
      new THREE.BoxGeometry(7.2, 0.9, 2.5),
      new THREE.MeshLambertMaterial({ color: cfg.color })
    );
    hull.position.y = 0.25;
    hull.castShadow = true;
    bg.add(hull);

    const bow = new THREE.Mesh(
      new THREE.ConeGeometry(1.3, 2.2, 4),
      new THREE.MeshLambertMaterial({ color: cfg.color })
    );
    bow.rotation.z = -Math.PI / 2;
    bow.rotation.x = Math.PI / 4;
    bow.position.set(4.5, 0.3, 0);
    bg.add(bow);

    const cabin = new THREE.Mesh(
      new THREE.BoxGeometry(3.4, 1.05, 1.85),
      new THREE.MeshLambertMaterial({ color: cfg.trim })
    );
    cabin.position.set(-0.3, 1.05, 0);
    bg.add(cabin);

    const wake = new THREE.Mesh(
      new THREE.PlaneGeometry(5.5, 2.6),
      new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.38, depthWrite: false })
    );
    wake.rotation.x = -Math.PI / 2;
    wake.position.set(-6.0, -0.25, 0);
    bg.add(wake);

    bg.position.set(cfg.x, -0.4, cfg.z);
    bg.rotation.y = cfg.dir > 0 ? 0 : Math.PI;
    lifeGroup.add(bg);
    boats.push({ mesh: bg, wake, ...cfg });
  }

  // =========================================================================
  // 5. FLYING BIRDS (26 sleek gull-slate birds — zero white floating particle strips)
  // =========================================================================
  const BIRD_COUNT = 26;
  const birdBodyGeo = new THREE.ConeGeometry(0.14, 0.72, 5);
  birdBodyGeo.rotateX(Math.PI / 2);
  const wingGeo = new THREE.BoxGeometry(0.82, 0.05, 0.24);
  wingGeo.translate(0.41, 0, 0);
  const birdMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
  const birdBodyInst = new THREE.InstancedMesh(birdBodyGeo, birdMat, BIRD_COUNT);
  const leftWingInst = new THREE.InstancedMesh(wingGeo, birdMat, BIRD_COUNT);
  const rightWingInst = new THREE.InstancedMesh(wingGeo, birdMat, BIRD_COUNT);

  const birds = [];
  for (let i = 0; i < BIRD_COUNT; i++) {
    const flockCenter =
      i < 7 ? { x: 0, z: 48 }
      : i < 14 ? { x: -107, z: -105 }
      : i < 20 ? { x: 107, z: -105 }
      : { x: 0, z: 145 };
    birds.push({
      cx: flockCenter.x,
      cz: flockCenter.z,
      rx: 28 + rand() * 44,
      rz: 20 + rand() * 32,
      alt: 24 + rand() * 26,
      speed: 0.22 + rand() * 0.15,
      phase: rand() * Math.PI * 2,
      flapSpeed: 8.5 + rand() * 3.5,
    });
  }
  lifeGroup.add(birdBodyInst, leftWingInst, rightWingInst);

  // =========================================================================
  // 6. DRIFTING CLOUDS (24 smaller, higher, soft wispy clouds well above skyline)
  // =========================================================================
  const CLOUD_COUNT = 24;
  const cloudPuffsPerCloud = 4;
  const cloudGeo = new THREE.SphereGeometry(1, 10, 8);
  const cloudMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xe6f2ff,
    emissiveIntensity: 0.35,
    roughness: 0.92,
    metalness: 0.0,
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
  });
  const cloudInst = new THREE.InstancedMesh(cloudGeo, cloudMat, CLOUD_COUNT * cloudPuffsPerCloud);

  const clouds = [];
  for (let i = 0; i < CLOUD_COUNT; i++) {
    clouds.push({
      x: -480 + rand() * 960,
      y: 162 + rand() * 40,
      z: -420 + rand() * 840,
      scale: 4.6 + rand() * 4.2,
      speed: 2.2 + rand() * 2.0,
    });
  }
  lifeGroup.add(cloudInst);

  const dayCloudCol = new THREE.Color(0xffffff);
  const eveCloudCol = new THREE.Color(0xffd8b8);
  const nightCloudCol = new THREE.Color(0x2a3e66);
  const rainDayCloudCol = new THREE.Color(0xb2c2d4);
  const rainNightCloudCol = new THREE.Color(0x1b2844);
  const dayCloudEmissive = new THREE.Color(0xe6f2ff);
  const eveCloudEmissive = new THREE.Color(0xffb685);
  const nightCloudEmissive = new THREE.Color(0x162240);
  const rainCloudEmissive = new THREE.Color(0x64748b);
  const tmpCloudCol = new THREE.Color();
  const tmpCloudEmissive = new THREE.Color();
  const tmpRainCloudCol = new THREE.Color();
  const tmpTailCol = new THREE.Color();
  const greenCol = new THREE.Color(0x22c55e);
  const redCol = new THREE.Color(0xef4444);
  const amberCol = new THREE.Color(0xfacc15);

  // =========================================================================
  // 7. LIGHT RAIN SYSTEM (Instanced translucent blue droplets + puddle ripples)
  //    Zero THREE.Points and zero white particle strips.
  // =========================================================================
  const RAIN_DROP_COUNT = 220;
  const RAIN_AREA_SPAN = 150;
  const RAIN_TOP_Y = 56;
  const rainDropGeo = new THREE.CylinderGeometry(0.024, 0.036, 0.78, 4);
  const rainDropMat = new THREE.MeshBasicMaterial({
    color: 0x7dd3fc,
    transparent: true,
    opacity: 0.44,
    depthWrite: false,
  });
  const rainInst = new THREE.InstancedMesh(rainDropGeo, rainDropMat, RAIN_DROP_COUNT);
  rainInst.frustumCulled = false;
  rainInst.visible = false;

  const rainDrops = [];
  for (let i = 0; i < RAIN_DROP_COUNT; i++) {
    rainDrops.push({
      ox: (rand() - 0.5) * RAIN_AREA_SPAN,
      oz: (rand() - 0.5) * RAIN_AREA_SPAN,
      y: rand() * RAIN_TOP_Y,
      speed: 34 + rand() * 12,
      scaleY: 0.85 + rand() * 0.45,
    });
    dummy.position.set(0, -100, 0);
    dummy.scale.set(0, 0, 0);
    dummy.updateMatrix();
    rainInst.setMatrixAt(i, dummy.matrix);
  }
  lifeGroup.add(rainInst);

  const SPLASH_COUNT = 44;
  const splashGeo = new THREE.RingGeometry(0.15, 0.24, 10);
  splashGeo.rotateX(-Math.PI / 2);
  const splashMat = new THREE.MeshBasicMaterial({
    color: 0xbae6fd,
    transparent: true,
    opacity: 0.32,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  const splashInst = new THREE.InstancedMesh(splashGeo, splashMat, SPLASH_COUNT);
  splashInst.frustumCulled = false;
  splashInst.visible = false;

  const rainSplashes = [];
  for (let i = 0; i < SPLASH_COUNT; i++) {
    rainSplashes.push({
      ox: (rand() - 0.5) * 110,
      oz: (rand() - 0.5) * 110,
      phase: rand(),
    });
    splashInst.setMatrixAt(i, dummy.matrix);
  }
  lifeGroup.add(splashInst);

  const dayRainDropCol = new THREE.Color(0x7dd3fc);
  const nightRainDropCol = new THREE.Color(0x93c5fd);

  let nextGlobalHornAt = 3.5;
  let hornEvents = 0;
  let brakingCarsCount = 0;
  let stoppedCarsCount = 0;

  function updateTrafficLights(elapsed) {
    for (let i = 0; i < signalHeads.length; i++) {
      const phase = getNodeSignalPhase(signalHeads[i].node, elapsed);
      const nsCol = phase === 'NS_GREEN' ? greenCol : phase === 'NS_AMBER' ? amberCol : redCol;
      const ewCol = phase === 'EW_GREEN' ? greenCol : phase === 'EW_AMBER' ? amberCol : redCol;
      nsLensInst.setColorAt(i, nsCol);
      ewLensInst.setColorAt(i, ewCol);
    }
    if (nsLensInst.instanceColor) nsLensInst.instanceColor.needsUpdate = true;
    if (ewLensInst.instanceColor) ewLensInst.instanceColor.needsUpdate = true;
  }

  function updateCars(dt, elapsed, nightMix, eveningMix = 0, rainMix = 0) {
    const warmLit = Math.min(1, eveningMix * 0.72 + nightMix);
    const rain = THREE.MathUtils.clamp(rainMix, 0, 1);
    headLampMat.emissiveIntensity = THREE.MathUtils.lerp(0.55, 3.1, Math.max(warmLit, rain * 0.45));
    carBodyMat.envMapIntensity = THREE.MathUtils.lerp(1.3, 0.68, nightMix) + rain * 0.25;
    carCabinMat.envMapIntensity = THREE.MathUtils.lerp(1.65, 0.85, nightMix);
    carAlloyMat.envMapIntensity = THREE.MathUtils.lerp(1.45, 0.75, nightMix);
    beamMat.opacity = THREE.MathUtils.lerp(0.0, 0.36 + rain * 0.1, Math.max(warmLit, rain * 0.35));
    brakeGlowMat.opacity = 0.52 + warmLit * 0.32 + rain * 0.18;
    carShadowMat.opacity = THREE.MathUtils.lerp(0.68, 0.36, nightMix) * (1 - rain * 0.25);

    brakingCarsCount = 0;
    stoppedCarsCount = 0;

    for (let i = 0; i < cars.length; i++) {
      const car = cars[i];
      car.hornCooldown = Math.max(0, car.hornCooldown - dt);
      car.flashTimer = Math.max(0, car.flashTimer - dt);

      const edgeInfo = car.mode === 'edge' ? evalEdgePos(car.edge, car.u) : null;
      const remainingDist = edgeInfo ? (1 - car.u) * edgeInfo.len : 99;

      // Check car ahead in forward direction (same lane / turn) to avoid any overlap
      let desiredSpeed = car.baseSpeed * (1 - rain * 0.08);
      let blockedByCar = false;
      let stoppedByControl = false;
      const fx = Math.sin(car.yaw);
      const fz = Math.cos(car.yaw);
      for (let j = 0; j < cars.length; j++) {
        if (i === j) continue;
        const other = cars[j];
        const dx = other.x - car.x;
        const dz = other.z - car.z;
        const distSq = dx * dx + dz * dz;
        if (distSq > 110) continue;
        const fwdDist = dx * fx + dz * fz;
        if (fwdDist > 0.05 && fwdDist < 9.8) {
          const latDist = Math.abs(-fz * dx + fx * dz);
          if (latDist < 2.55) {
            const gapFactor = Math.max(0, (fwdDist - 5.2) / 4.6);
            const capSpeed = other.speed * gapFactor;
            if (capSpeed < desiredSpeed) {
              desiredSpeed = capSpeed;
              if (fwdDist < 8.4 && other.speed < 4.5) blockedByCar = true;
            }
          }
        }
        // Extra intersection courtesy: yield before entering intersection if a turning/crossing car is inside
        if (
          car.mode === 'edge' &&
          remainingDist >= 1.4 &&
          remainingDist <= 9.2 &&
          car.stopWaitTime < 4.0 &&
          (other.mode === 'turn' || (other.mode === 'edge' && other.edge.to === car.edge.to && other.edge.axis !== car.edge.axis && other.u > 0.86)) &&
          distSq < 56 &&
          (other.mode === 'turn' || j < i)
        ) {
          desiredSpeed = 0;
          stoppedByControl = true;
        }
      }

      // Traffic signal stop/go cleanly behind zebra crossing
      if (car.mode === 'edge' && car.edge.kind === 'straight' && car.edge.to.hasSignal) {
        if (remainingDist >= 1.6 && remainingDist <= 11.5) {
          const phase = getNodeSignalPhase(car.edge.to, elapsed);
          const isNS = car.edge.axis === 'NS';
          const canGo = isNS ? phase === 'NS_GREEN' : phase === 'EW_GREEN';
          if (!canGo) {
            stoppedByControl = true;
            if (remainingDist <= 3.2) {
              desiredSpeed = 0;
            } else {
              desiredSpeed = Math.min(desiredSpeed, ((remainingDist - 3.2) / 8.3) * car.baseSpeed);
            }
          }
        }
      }

      // Unsignaled crossings & pedestrian zebra crossing yield
      if (car.mode === 'edge' && car.edge.kind === 'straight' && !car.edge.to.hasSignal && remainingDist >= 1.4 && remainingDist <= 10.5) {
        const crossX = car.edge.to.x - car.edge.dirX * 5.5;
        const crossZ = car.edge.to.z - car.edge.dirZ * 5.5;
        let pedNearCross = false;
        for (let pi = 0; pi < peds.length; pi++) {
          const pd = peds[pi];
          const pdx = pd.x - crossX;
          const pdz = pd.z - crossZ;
          if (pdx * pdx + pdz * pdz < 18.5) {
            pedNearCross = true;
            break;
          }
        }
        if (pedNearCross && car.stopWaitTime < 3.6) {
          desiredSpeed = remainingDist <= 3.4 ? 0 : Math.min(desiredSpeed, ((remainingDist - 3.4) / 7.1) * car.baseSpeed);
          stoppedByControl = true;
        } else if (car.edge.to.isIntersection) {
          if (remainingDist <= 4.4 && remainingDist >= 1.8 && car.crossingClearedEdgeId !== car.edge.id) {
            car.crossingClearedEdgeId = car.edge.id;
            if ((i + Math.floor(elapsed * 0.25)) % 4 === 0) {
              car.crossingPauseTimer = 0.75 + rand() * 0.75;
            }
          }
          if (car.crossingPauseTimer > 0) {
            car.crossingPauseTimer = Math.max(0, car.crossingPauseTimer - dt);
            desiredSpeed = 0;
            stoppedByControl = true;
          } else if (remainingDist < 7.8) {
            desiredSpeed = Math.min(desiredSpeed, 7.2);
          }
        }
      }

      const isDecelerating = desiredSpeed < car.speed - 0.85;
      const isStoppedOrHolding = desiredSpeed < 1.0 && car.speed < 2.2;
      car.isBraking = isDecelerating || isStoppedOrHolding;
      if (car.isBraking) brakingCarsCount++;
      if (car.speed < 1.5 && (stoppedByControl || blockedByCar)) {
        stoppedCarsCount++;
        car.stopWaitTime += dt;
      } else {
        car.stopWaitTime = 0;
      }

      // Occasional realistic city horn when reacting to stopped traffic or waiting at signals/crossings
      if (
        elapsed >= nextGlobalHornAt &&
        car.hornCooldown <= 0 &&
        ((blockedByCar && car.speed < 4.5 && (isDecelerating || car.stopWaitTime > 0.45)) ||
          (isDecelerating && car.speed > 5.5 && remainingDist < 10))
      ) {
        nextGlobalHornAt = elapsed + 6.0 + rand() * 7.5;
        car.hornCooldown = 12.0 + rand() * 14.0;
        car.flashTimer = 0.24;
        hornEvents++;
        hornHandler?.({ x: car.x, z: car.z, intensity: 0.78 + rand() * 0.22, carIndex: i });
      }

      const targetBrake = car.isBraking ? 1 : 0;
      car.brakeLevel += (targetBrake - car.brakeLevel) * Math.min(1, dt * (targetBrake > car.brakeLevel ? 14 : 9));

      car.speed += (desiredSpeed - car.speed) * Math.min(1, dt * 6.5);

      if (car.mode === 'edge') {
        const info = edgeInfo;
        const du = (car.speed * dt) / Math.max(2, info.len);
        car.u += du;
        if (car.u >= 1) {
          const next = pickNextEdge(car.edge);
          const endPos = evalEdgePos(car.edge, 1);
          const startNextPos = evalEdgePos(next, 0);
          const cornerDist = Math.hypot(startNextPos.x - endPos.x, startNextPos.z - endPos.z);

          if (cornerDist > 1.2 && cornerDist < 18) {
            car.mode = 'turn';
            car.nextEdge = next;
            car.turnT = 0;
            car.turnLen = Math.max(1.2, cornerDist * 1.15);
            car.p0 = { x: endPos.x, z: endPos.z };
            car.p2 = { x: startNextPos.x, z: startNextPos.z };
            // Bezier control point at intersection corner tangent
            car.p1 = {
              x: car.edge.to.x + (endPos.x - car.edge.to.x) * 0.35 + (startNextPos.x - car.edge.to.x) * 0.35,
              z: car.edge.to.z + (endPos.z - car.edge.to.z) * 0.35 + (startNextPos.z - car.edge.to.z) * 0.35,
            };
          } else {
            car.edge = next;
            car.u = 0;
          }
        }
        const cur = evalEdgePos(car.edge, Math.min(1, car.u));
        car.x = cur.x;
        car.z = cur.z;
        // Smooth yaw interpolation
        let dyaw = cur.yaw - car.yaw;
        while (dyaw > Math.PI) dyaw -= Math.PI * 2;
        while (dyaw < -Math.PI) dyaw += Math.PI * 2;
        car.yaw += dyaw * Math.min(1, dt * 14);
      } else {
        // Quadratic Bezier corner transition proportional to actual speed
        car.turnT += (car.speed * dt) / (car.turnLen || 4.0);
        const t = Math.min(1, car.turnT);
        const omt = 1 - t;
        const nx = omt * omt * car.p0.x + 2 * omt * t * car.p1.x + t * t * car.p2.x;
        const nz = omt * omt * car.p0.z + 2 * omt * t * car.p1.z + t * t * car.p2.z;
        const dx = nx - car.x;
        const dz = nz - car.z;
        if (dx * dx + dz * dz > 0.0001) {
          car.yaw = Math.atan2(dx, dz);
        }
        car.x = nx;
        car.z = nz;
        if (t >= 1) {
          car.edge = car.nextEdge;
          car.u = 0;
          car.mode = 'edge';
        }
      }

      // Bridge elevation + gentle pitch
      const yNow = getGroundHeightAt(car.x, car.z);
      const aheadY = getGroundHeightAt(car.x + Math.sin(car.yaw) * 1.6, car.z + Math.cos(car.yaw) * 1.6);
      const pitch = Math.atan2(yNow - aheadY, 1.6);
      car.y = yNow;

      dummy.position.set(car.x, yNow, car.z);
      dummy.rotation.set(pitch, car.yaw, 0, 'YXZ');
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();

      carBodyInst.setMatrixAt(i, dummy.matrix);
      carCabinInst.setMatrixAt(i, dummy.matrix);
      carAeroInst.setMatrixAt(i, dummy.matrix);
      carTireInst.setMatrixAt(i, dummy.matrix);
      carAlloyInst.setMatrixAt(i, dummy.matrix);
      headLampInst.setMatrixAt(i, dummy.matrix);
      tailLampInst.setMatrixAt(i, dummy.matrix);
      carShadowInst.setMatrixAt(i, dummy.matrix);

      // Per-car brake lights: bright glowing crimson when braking/stopped, muted red when cruising
      const baseRed = THREE.MathUtils.lerp(0.22, 0.75, warmLit);
      const redIntensity = THREE.MathUtils.lerp(baseRed, 2.85, car.brakeLevel);
      tmpTailCol.setRGB(redIntensity, 0.015 + car.brakeLevel * 0.10, 0.015 + car.brakeLevel * 0.06);
      tailLampInst.setColorAt(i, tmpTailCol);

      if (car.flashTimer > 0) {
        dummy.scale.set(1.22, 1, 1.28);
        dummy.updateMatrix();
      }
      beamInst.setMatrixAt(i, dummy.matrix);

      if (car.brakeLevel > 0.12) {
        const bs = 0.72 + car.brakeLevel * 0.45;
        dummy.scale.set(bs, 1, 0.7 + car.brakeLevel * 0.55);
        dummy.updateMatrix();
        brakeGlowInst.setMatrixAt(i, dummy.matrix);
      } else {
        brakeGlowInst.setMatrixAt(i, zeroScaleMatrix);
      }
    }

    carBodyInst.instanceMatrix.needsUpdate = true;
    carCabinInst.instanceMatrix.needsUpdate = true;
    carAeroInst.instanceMatrix.needsUpdate = true;
    carTireInst.instanceMatrix.needsUpdate = true;
    carAlloyInst.instanceMatrix.needsUpdate = true;
    headLampInst.instanceMatrix.needsUpdate = true;
    tailLampInst.instanceMatrix.needsUpdate = true;
    if (tailLampInst.instanceColor) tailLampInst.instanceColor.needsUpdate = true;
    beamInst.instanceMatrix.needsUpdate = true;
    brakeGlowInst.instanceMatrix.needsUpdate = true;
    carShadowInst.instanceMatrix.needsUpdate = true;
  }

  function updatePedestrians(dt) {
    for (let i = 0; i < peds.length; i++) {
      const p = peds[i];
      const path = p.path;
      const a = path[p.segIdx];
      const nextIdx = p.isLoop ? (p.segIdx + 1) % path.length : Math.min(path.length - 1, Math.max(0, p.segIdx + p.dir));
      const b = path[nextIdx];
      const segLen = Math.max(1, Math.hypot(b.x - a.x, b.z - a.z));

      p.t += (p.speed * dt) / segLen;
      if (p.t >= 1) {
        p.t = 0;
        if (p.isLoop) {
          p.segIdx = nextIdx;
        } else {
          if (nextIdx === path.length - 1 && p.dir > 0) p.dir = -1;
          else if (nextIdx === 0 && p.dir < 0) p.dir = 1;
          p.segIdx = nextIdx;
        }
      }

      const pa = path[p.segIdx];
      const pbIdx = p.isLoop ? (p.segIdx + 1) % path.length : Math.min(path.length - 1, Math.max(0, p.segIdx + p.dir));
      const pb = path[pbIdx];
      const x = pa.x + (pb.x - pa.x) * p.t;
      const z = pa.z + (pb.z - pa.z) * p.t;
      p.x = x;
      p.z = z;
      const yaw = Math.atan2(pb.x - pa.x, pb.z - pa.z);
      const y = p.fixedY !== null ? p.fixedY : getGroundHeightAt(x, z);

      p.phase += dt * p.speed * 3.8;
      const bob = Math.abs(Math.sin(p.phase)) * 0.08;
      const swing = Math.sin(p.phase) * 0.55;

      dummy.position.set(x, y + bob, z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      pedTorsoInst.setMatrixAt(i, dummy.matrix);
      pedHeadInst.setMatrixAt(i, dummy.matrix);

      // Left leg
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      dummy.position.set(x - cosY * 0.11, y + 0.68 + bob, z + sinY * 0.11);
      dummy.rotation.set(swing, yaw, 0, 'YXZ');
      dummy.updateMatrix();
      pedLeftLegInst.setMatrixAt(i, dummy.matrix);

      // Right leg
      dummy.position.set(x + cosY * 0.11, y + 0.68 + bob, z - sinY * 0.11);
      dummy.rotation.set(-swing, yaw, 0, 'YXZ');
      dummy.updateMatrix();
      pedRightLegInst.setMatrixAt(i, dummy.matrix);
    }

    pedTorsoInst.instanceMatrix.needsUpdate = true;
    pedHeadInst.instanceMatrix.needsUpdate = true;
    pedLeftLegInst.instanceMatrix.needsUpdate = true;
    pedRightLegInst.instanceMatrix.needsUpdate = true;
  }

  function updateBoats(dt, elapsed) {
    for (let i = 0; i < boats.length; i++) {
      const b = boats[i];
      b.x += b.dir * b.speed * dt;
      if (b.x > 290) b.x = -290;
      if (b.x < -290) b.x = 290;
      b.mesh.position.x = b.x;
      b.mesh.position.y = -0.38 + Math.sin(elapsed * 2.2 + i) * 0.08;
      b.mesh.rotation.z = Math.sin(elapsed * 1.8 + i) * 0.03;
      b.wake.scale.x = 0.9 + Math.sin(elapsed * 5.0 + i) * 0.15;
    }
  }

  function updateBirds(elapsed) {
    for (let i = 0; i < birds.length; i++) {
      const b = birds[i];
      const ang = elapsed * b.speed + b.phase;
      const x = b.cx + Math.cos(ang) * b.rx;
      const z = b.cz + Math.sin(ang) * b.rz;
      const y = b.alt + Math.sin(ang * 2) * 1.8;
      const vx = -Math.sin(ang) * b.rx;
      const vz = Math.cos(ang) * b.rz;
      const yaw = Math.atan2(vx, vz);
      const flap = Math.sin(elapsed * b.flapSpeed + b.phase) * 0.65;

      dummy.position.set(x, y, z);
      dummy.rotation.set(0, yaw, 0, 'YXZ');
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      birdBodyInst.setMatrixAt(i, dummy.matrix);

      dummy.rotation.set(0, yaw, flap, 'YXZ');
      dummy.updateMatrix();
      leftWingInst.setMatrixAt(i, dummy.matrix);

      dummy.rotation.set(0, yaw + Math.PI, -flap, 'YXZ');
      dummy.updateMatrix();
      rightWingInst.setMatrixAt(i, dummy.matrix);
    }
    birdBodyInst.instanceMatrix.needsUpdate = true;
    leftWingInst.instanceMatrix.needsUpdate = true;
    rightWingInst.instanceMatrix.needsUpdate = true;
  }

  function updateClouds(dt, nightMix, eveningMix = 0, rainMix = 0) {
    const rain = THREE.MathUtils.clamp(rainMix, 0, 1);
    tmpCloudCol.copy(dayCloudCol).lerp(eveCloudCol, eveningMix);
    tmpCloudCol.lerp(nightCloudCol, nightMix);
    tmpRainCloudCol.copy(rainDayCloudCol).lerp(rainNightCloudCol, nightMix);
    cloudMat.color.copy(tmpCloudCol).lerp(tmpRainCloudCol, rain * 0.72);

    tmpCloudEmissive.copy(dayCloudEmissive).lerp(eveCloudEmissive, eveningMix);
    tmpCloudEmissive.lerp(nightCloudEmissive, nightMix);
    cloudMat.emissive.copy(tmpCloudEmissive).lerp(rainCloudEmissive, rain * 0.55);
    cloudMat.emissiveIntensity = THREE.MathUtils.lerp(0.35, 0.14, nightMix) * (1 - rain * 0.45);
    const eveOp = THREE.MathUtils.lerp(0.56, 0.5, eveningMix);
    const baseOp = THREE.MathUtils.lerp(eveOp, 0.24, nightMix);
    cloudMat.opacity = THREE.MathUtils.lerp(baseOp, Math.max(baseOp, 0.74 - nightMix * 0.35), rain);

    let idx = 0;
    for (let i = 0; i < clouds.length; i++) {
      const c = clouds[i];
      c.x += c.speed * dt;
      if (c.x > 500) c.x = -500;

      // 4 soft flattened puffs form each airy high-altitude cloud
      const offsets = [
        [0, 0, 0, 1.05, 0.36, 0.72],
        [-0.68 * c.scale, -0.05 * c.scale, 0.1 * c.scale, 0.76, 0.3, 0.58],
        [0.72 * c.scale, -0.04 * c.scale, -0.08 * c.scale, 0.8, 0.32, 0.6],
        [0.1 * c.scale, 0.15 * c.scale, 0.05 * c.scale, 0.6, 0.28, 0.5],
      ];
      for (const [ox, oy, oz, sx, sy, sz] of offsets) {
        dummy.position.set(c.x + ox, c.y + oy, c.z + oz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(c.scale * sx, c.scale * sy, c.scale * sz);
        dummy.updateMatrix();
        cloudInst.setMatrixAt(idx++, dummy.matrix);
      }
    }
    cloudInst.instanceMatrix.needsUpdate = true;
  }

  function updateRain(dt, elapsed, nightMix, rainMix = 0, focusX = 0, focusZ = 0) {
    const rain = THREE.MathUtils.clamp(rainMix, 0, 1);
    if (rain <= 0.01) {
      rainInst.visible = false;
      splashInst.visible = false;
      return;
    }

    rainInst.visible = true;
    splashInst.visible = true;
    rainDropMat.color.copy(dayRainDropCol).lerp(nightRainDropCol, nightMix);
    rainDropMat.opacity = 0.42 * rain;
    splashMat.opacity = 0.34 * rain;

    const fx = Number.isFinite(focusX) ? focusX : 0;
    const fz = Number.isFinite(focusZ) ? focusZ : 0;
    const halfSpan = RAIN_AREA_SPAN * 0.5;
    const splashHalf = 55;

    for (let i = 0; i < rainDrops.length; i++) {
      const d = rainDrops[i];
      d.y -= d.speed * dt;
      d.ox += 2.2 * dt;
      if (d.y < 0.2) {
        d.y += RAIN_TOP_Y;
      }
      const wx = fx + ((((d.ox - fx + halfSpan) % RAIN_AREA_SPAN) + RAIN_AREA_SPAN) % RAIN_AREA_SPAN) - halfSpan;
      const wz = fz + ((((d.oz - fz + halfSpan) % RAIN_AREA_SPAN) + RAIN_AREA_SPAN) % RAIN_AREA_SPAN) - halfSpan;

      dummy.position.set(wx, d.y, wz);
      dummy.rotation.set(0.04, 0, -0.08);
      dummy.scale.set(1, d.scaleY, 1);
      dummy.updateMatrix();
      rainInst.setMatrixAt(i, dummy.matrix);
    }
    rainInst.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < rainSplashes.length; i++) {
      const s = rainSplashes[i];
      const t = (elapsed * 2.4 + s.phase) % 1;
      const wx = fx + ((((s.ox - fx + splashHalf) % 110) + 110) % 110) - splashHalf;
      const wz = fz + ((((s.oz - fz + splashHalf) % 110) + 110) % 110) - splashHalf;
      const scale = 0.35 + t * 1.45;

      dummy.position.set(wx, 0.09, wz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(scale, 1, scale);
      dummy.updateMatrix();
      splashInst.setMatrixAt(i, dummy.matrix);
    }
    splashInst.instanceMatrix.needsUpdate = true;
  }

  // Run 1 initial update so matrices are populated immediately on frame 0
  updateTrafficLights(0);
  updateCars(0.016, 0, 0, 0, 0);
  updatePedestrians(0.016);
  updateBoats(0.016, 0);
  updateBirds(0);
  updateClouds(0.016, 0, 0, 0);
  updateRain(0.016, 0, 0, 0, 0, 0);

  return {
    cars,
    peds,
    birds,
    clouds,
    boats,
    roadGraph,
    tailLampInst,
    brakeGlowInst,
    carShadowInst,
    rainInst,
    splashInst,
    setHornHandler(fn) {
      hornHandler = typeof fn === 'function' ? fn : null;
    },
    getTrafficStats() {
      return {
        carCount: cars.length,
        brakingCars: brakingCarsCount,
        stoppedCars: stoppedCarsCount,
        hornEvents,
        rainVisible: rainInst.visible,
        rainDropCount: rainInst.visible ? RAIN_DROP_COUNT : 0,
      };
    },
    update(dt, elapsed, nightMix, eveningMix = 0, rainMix = 0, focusX = 0, focusZ = 0) {
      updateTrafficLights(elapsed);
      updateCars(dt, elapsed, nightMix, eveningMix, rainMix);
      updatePedestrians(dt);
      updateBoats(dt, elapsed);
      updateBirds(elapsed);
      updateClouds(dt, nightMix, eveningMix, rainMix);
      updateRain(dt, elapsed, nightMix, rainMix, focusX, focusZ);
    },
  };
}
