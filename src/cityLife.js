import * as THREE from '../lib/three.min.js';
import { createTrafficCarAssets } from './carFactory.js';
import {
  LANE_OFFSET,
  SIDEWALK_OFFSET,
  ROUNDABOUT_RADIUS,
  RIVER_Z_CENTER,
  PARK_BLOCKS,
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

export function createCityLife(scene) {
  const lifeGroup = new THREE.Group();
  scene.add(lifeGroup);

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
  // Spread initial cars cleanly across distinct edges so none start overlapping
  const shuffledEdges = [...roadGraph.edges].sort(() => rand() - 0.5);
  for (let i = 0; i < CAR_COUNT; i++) {
    const startEdge = shuffledEdges[i % shuffledEdges.length];
    const startU = 0.25 + rand() * 0.5;
    const p = evalEdgePos(startEdge, startU);
    cars.push({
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
    });
    carBodyInst.setColorAt(i, new THREE.Color(carPalette[i % carPalette.length]));
  }
  if (carBodyInst.instanceColor) carBodyInst.instanceColor.needsUpdate = true;
  lifeGroup.add(carBodyInst, carCabinInst, carAeroInst, carTireInst, carAlloyInst, headLampInst, tailLampInst, beamInst);

  // =========================================================================
  // 3. WALKING PEDESTRIANS ON FOOTPATHS & PARKS (68 animated people)
  // =========================================================================
  const PED_COUNT = 68;
  const pedPaths = [];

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
  // Park & Downtown plaza stroll loops
  for (const pk of PARK_BLOCKS) {
    const cx = (pk.xMin + pk.xMax) / 2;
    const cz = (pk.zMin + pk.zMax) / 2;
    const rx = (pk.xMax - pk.xMin) * 0.34;
    const rz = (pk.zMax - pk.zMin) * 0.34;
    pedPaths.push([
      { x: cx - rx, z: cz - rz },
      { x: cx + rx, z: cz - rz },
      { x: cx + rx, z: cz + rz },
      { x: cx - rx, z: cz + rz },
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
  for (let i = 0; i < PED_COUNT; i++) {
    const path = pedPaths[i % pedPaths.length];
    const segIdx = Math.floor(rand() * path.length);
    const t = rand();
    peds.push({
      path,
      segIdx,
      t,
      dir: rand() > 0.5 ? 1 : -1,
      speed: 2.1 + rand() * 1.1,
      phase: rand() * Math.PI * 2,
      isLoop: path.length > 2,
    });
    pedTorsoInst.setColorAt(i, new THREE.Color(shirtColors[i % shirtColors.length]));
  }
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
  // 5. FLYING BIRDS (26 instanced soaring birds)
  // =========================================================================
  const BIRD_COUNT = 26;
  const wingGeo = new THREE.BoxGeometry(0.95, 0.06, 0.34);
  wingGeo.translate(0.48, 0, 0);
  const birdMat = new THREE.MeshLambertMaterial({ color: 0xf8fafc });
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
  lifeGroup.add(leftWingInst, rightWingInst);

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
  const dayCloudEmissive = new THREE.Color(0xe6f2ff);
  const eveCloudEmissive = new THREE.Color(0xffb685);
  const nightCloudEmissive = new THREE.Color(0x162240);
  const tmpCloudCol = new THREE.Color();
  const tmpCloudEmissive = new THREE.Color();
  const greenCol = new THREE.Color(0x22c55e);
  const redCol = new THREE.Color(0xef4444);
  const amberCol = new THREE.Color(0xfacc15);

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

  function updateCars(dt, elapsed, nightMix, eveningMix = 0) {
    const warmLit = Math.min(1, eveningMix * 0.65 + nightMix);
    headLampMat.emissiveIntensity = THREE.MathUtils.lerp(0.55, 3.0, warmLit);
    tailLampMat.emissiveIntensity = THREE.MathUtils.lerp(0.65, 2.7, warmLit);
    carBodyMat.envMapIntensity = THREE.MathUtils.lerp(1.3, 0.65, nightMix);
    carCabinMat.envMapIntensity = THREE.MathUtils.lerp(1.65, 0.85, nightMix);
    carAlloyMat.envMapIntensity = THREE.MathUtils.lerp(1.45, 0.75, nightMix);
    beamMat.opacity = THREE.MathUtils.lerp(0.0, 0.34, warmLit);

    for (let i = 0; i < cars.length; i++) {
      const car = cars[i];

      // Check car ahead in forward direction (same lane / turn) to avoid any overlap
      let desiredSpeed = car.baseSpeed;
      const fx = Math.sin(car.yaw);
      const fz = Math.cos(car.yaw);
      for (let j = 0; j < cars.length; j++) {
        if (i === j) continue;
        const other = cars[j];
        const dx = other.x - car.x;
        const dz = other.z - car.z;
        const distSq = dx * dx + dz * dz;
        if (distSq > 95) continue;
        const fwdDist = dx * fx + dz * fz;
        if (fwdDist > 0.05 && fwdDist < 9.2) {
          const latDist = Math.abs(-fz * dx + fx * dz);
          if (latDist < 2.55) {
            const gapFactor = Math.max(0, (fwdDist - 5.0) / 4.2);
            desiredSpeed = Math.min(desiredSpeed, other.speed * gapFactor);
          }
        }
        // Extra intersection courtesy: yield before entering intersection if a turning car is directly crossing
        if (car.mode === 'edge' && car.u > 0.85 && other.mode === 'turn' && distSq < 42 && j < i) {
          desiredSpeed = 0;
        }
      }

      // Check red traffic signal near end of straight edge
      if (car.mode === 'edge' && car.edge.kind === 'straight' && car.edge.to.hasSignal) {
        const remainingDist = (1 - car.u) * evalEdgePos(car.edge, car.u).len;
        if (remainingDist < 5.5 && remainingDist > 0.4) {
          const phase = getNodeSignalPhase(car.edge.to, elapsed);
          const isNS = car.edge.axis === 'NS';
          const canGo = isNS ? phase === 'NS_GREEN' : phase === 'EW_GREEN';
          if (!canGo) desiredSpeed = 0;
        }
      }

      car.speed += (desiredSpeed - car.speed) * Math.min(1, dt * 6.5);

      if (car.mode === 'edge') {
        const info = evalEdgePos(car.edge, car.u);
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
      beamInst.setMatrixAt(i, dummy.matrix);
    }

    carBodyInst.instanceMatrix.needsUpdate = true;
    carCabinInst.instanceMatrix.needsUpdate = true;
    carAeroInst.instanceMatrix.needsUpdate = true;
    carTireInst.instanceMatrix.needsUpdate = true;
    carAlloyInst.instanceMatrix.needsUpdate = true;
    headLampInst.instanceMatrix.needsUpdate = true;
    tailLampInst.instanceMatrix.needsUpdate = true;
    beamInst.instanceMatrix.needsUpdate = true;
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
      const yaw = Math.atan2(pb.x - pa.x, pb.z - pa.z);
      const y = getGroundHeightAt(x, z);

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
      dummy.rotation.set(0, yaw, flap, 'YXZ');
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      leftWingInst.setMatrixAt(i, dummy.matrix);

      dummy.rotation.set(0, yaw + Math.PI, -flap, 'YXZ');
      dummy.updateMatrix();
      rightWingInst.setMatrixAt(i, dummy.matrix);
    }
    leftWingInst.instanceMatrix.needsUpdate = true;
    rightWingInst.instanceMatrix.needsUpdate = true;
  }

  function updateClouds(dt, nightMix, eveningMix = 0) {
    tmpCloudCol.copy(dayCloudCol).lerp(eveCloudCol, eveningMix);
    cloudMat.color.copy(tmpCloudCol).lerp(nightCloudCol, nightMix);
    tmpCloudEmissive.copy(dayCloudEmissive).lerp(eveCloudEmissive, eveningMix);
    cloudMat.emissive.copy(tmpCloudEmissive).lerp(nightCloudEmissive, nightMix);
    cloudMat.emissiveIntensity = THREE.MathUtils.lerp(0.35, 0.14, nightMix);
    const eveOp = THREE.MathUtils.lerp(0.56, 0.5, eveningMix);
    cloudMat.opacity = THREE.MathUtils.lerp(eveOp, 0.24, nightMix);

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

  // Run 1 initial update so matrices are populated immediately on frame 0
  updateTrafficLights(0);
  updateCars(0.016, 0, 0);
  updatePedestrians(0.016);
  updateBoats(0.016, 0);
  updateBirds(0);
  updateClouds(0.016, 0);

  return {
    cars,
    peds,
    birds,
    clouds,
    boats,
    roadGraph,
    update(dt, elapsed, nightMix, eveningMix = 0) {
      updateTrafficLights(elapsed);
      updateCars(dt, elapsed, nightMix, eveningMix);
      updatePedestrians(dt);
      updateBoats(dt, elapsed);
      updateBirds(elapsed);
      updateClouds(dt, nightMix, eveningMix);
    },
  };
}
