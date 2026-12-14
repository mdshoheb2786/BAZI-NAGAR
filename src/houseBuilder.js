import * as THREE from '../lib/three.min.js';
import { getPlotByNumber, NEIGHBOURHOODS } from './cityLayout.js';
import {
  REMOTE_RESIDENTS_URL,
  LOCAL_RESIDENTS_URL,
  RESIDENTS_FETCH_TIMEOUT_MS,
} from './residentsConfig.js';

export { REMOTE_RESIDENTS_URL, LOCAL_RESIDENTS_URL, RESIDENTS_FETCH_TIMEOUT_MS };

export const TIER_LABELS = {
  ghar: 'Ghar',
  bangla: 'Bangla',
  burj: 'Burj Khalifa',
};

export function getTodayDateString(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function normalizeResidentsPayload(json) {
  const isValidShape = Array.isArray(json) || (json && typeof json === 'object' && Array.isArray(json.residents));
  if (!isValidShape) {
    throw new Error('Invalid residents JSON format');
  }
  const list = Array.isArray(json) ? json : json.residents;
  const cleaned = [];
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (!item || typeof item.username !== 'string') continue;
    const username = item.username.trim().replace(/^@+/, '');
    if (!username) continue;
    const rawTier = String(item.tier || 'ghar').trim().toLowerCase();
    const tier = rawTier === 'burj' || rawTier === 'bangla' || rawTier === 'ghar' ? rawTier : 'ghar';
    const plotNum = Number.isFinite(Number(item.plot)) && Number(item.plot) >= 1 ? Math.floor(Number(item.plot)) : i + 1;
    const rawDate = typeof item.date === 'string' ? item.date.trim() : '';
    const date = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : null;
    cleaned.push(date ? { username, tier, plot: plotNum, date } : { username, tier, plot: plotNum });
  }
  return cleaned;
}

function withCacheBuster(url) {
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}t=${Date.now()}`;
}

async function fetchResidentsFromUrl(url, timeoutMs = RESIDENTS_FETCH_TIMEOUT_MS) {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    const res = await fetch(withCacheBuster(url), {
      cache: 'no-store',
      ...(controller ? { signal: controller.signal } : {}),
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const json = await res.json();
    return normalizeResidentsPayload(json);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export async function loadResidentsData(
  primaryUrlOrOptions = REMOTE_RESIDENTS_URL,
  fallbackUrlArg = LOCAL_RESIDENTS_URL
) {
  let remoteUrl = REMOTE_RESIDENTS_URL;
  let localUrl = fallbackUrlArg;
  let timeoutMs = RESIDENTS_FETCH_TIMEOUT_MS;

  if (primaryUrlOrOptions && typeof primaryUrlOrOptions === 'object') {
    remoteUrl = primaryUrlOrOptions.remoteUrl ?? REMOTE_RESIDENTS_URL;
    localUrl = primaryUrlOrOptions.localUrl ?? LOCAL_RESIDENTS_URL;
    timeoutMs = primaryUrlOrOptions.timeoutMs ?? RESIDENTS_FETCH_TIMEOUT_MS;
  } else if (typeof primaryUrlOrOptions === 'string') {
    remoteUrl = primaryUrlOrOptions;
  }

  const trimmedRemote = String(remoteUrl || '').trim();
  const trimmedLocal = String(localUrl || LOCAL_RESIDENTS_URL).trim();

  if (trimmedRemote) {
    try {
      return await fetchResidentsFromUrl(trimmedRemote, timeoutMs);
    } catch (err) {
      console.warn(`Remote residents fetch failed (${trimmedRemote}), falling back to ${trimmedLocal}:`, err?.message || err);
    }
  }

  if (trimmedLocal && trimmedLocal !== trimmedRemote) {
    try {
      return await fetchResidentsFromUrl(trimmedLocal, timeoutMs);
    } catch (err) {
      console.warn(`Local residents fallback failed (${trimmedLocal}):`, err?.message || err);
    }
  }

  return [];
}

export function createHouseSystem(scene, glassTextures, options = {}) {
  const onOccupancyChange = typeof options.onOccupancyChange === 'function' ? options.onOccupancyChange : null;
  const housesRoot = new THREE.Group();
  scene.add(housesRoot);

  const mats = {
    creamWall: new THREE.MeshLambertMaterial({ color: 0xfbf6ec }),
    warmWall: new THREE.MeshLambertMaterial({ color: 0xf5ebd6 }),
    whiteWall: new THREE.MeshLambertMaterial({ color: 0xffffff }),
    darkTrim: new THREE.MeshLambertMaterial({ color: 0x242834 }),
    stonePlinth: new THREE.MeshLambertMaterial({ color: 0xcbd5e1 }),
    driveway: new THREE.MeshLambertMaterial({ color: 0x475569 }),
    terracottaRoof: new THREE.MeshLambertMaterial({ color: 0xc8553d }),
    shutterTeal: new THREE.MeshLambertMaterial({ color: 0x2b6cb0 }),
    slateRoof: new THREE.MeshLambertMaterial({ color: 0x334155 }),
    woodDoor: new THREE.MeshLambertMaterial({ color: 0x7c4a2d }),
    fenceWhite: new THREE.MeshLambertMaterial({ color: 0xf8fafc }),
    trunk: new THREE.MeshLambertMaterial({ color: 0x6b4b33 }),
    gold: new THREE.MeshStandardMaterial({
      color: 0xffd400,
      emissive: 0xd99b00,
      emissiveIntensity: 0.14,
      roughness: 0.24,
      metalness: 0.72,
    }),
    bushGreen: new THREE.MeshLambertMaterial({ color: 0x3b8f43 }),
    bushLight: new THREE.MeshLambertMaterial({ color: 0x52ad56 }),
    flowerYellow: new THREE.MeshLambertMaterial({ color: 0xfacc15 }),
    flowerPink: new THREE.MeshLambertMaterial({ color: 0xf472b6 }),
    flowerCoral: new THREE.MeshLambertMaterial({ color: 0xfb7185 }),
    flowerWhite: new THREE.MeshLambertMaterial({ color: 0xfef9c3 }),
    windowGlow: new THREE.MeshStandardMaterial({
      color: 0x7ec0ee,
      emissive: 0xffcc5c,
      emissiveIntensity: 0.08,
      roughness: 0.18,
      metalness: 0.35,
    }),
    porchLight: new THREE.MeshStandardMaterial({
      color: 0xfff5cc,
      emissive: 0xffcc4d,
      emissiveIntensity: 0.16,
      roughness: 0.24,
    }),
    burjGlass: new THREE.MeshStandardMaterial({
      color: 0xb6e0fe,
      map: glassTextures?.map || null,
      emissive: 0xffd584,
      emissiveMap: glassTextures?.emissiveMap || null,
      emissiveIntensity: 0.06,
      roughness: 0.22,
      metalness: 0.2,
    }),
    burjSpire: new THREE.MeshStandardMaterial({
      color: 0xe6ecf3,
      emissive: 0xffffff,
      emissiveIntensity: 0.08,
      roughness: 0.18,
      metalness: 0.82,
    }),
    fountainWater: new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.2,
      roughness: 0.14,
    }),
  };

  const geos = {
    unitBox: new THREE.BoxGeometry(1, 1, 1),
    cylinder8: new THREE.CylinderGeometry(1, 1, 1, 10),
    cone6: new THREE.ConeGeometry(1, 1, 6),
    sphere6: new THREE.SphereGeometry(1, 7, 6),
  };

  // Burj animated climbing light wave (10 tiers)
  const burjBandCount = 10;
  const burjBandMats = [];
  for (let i = 0; i < burjBandCount; i++) {
    burjBandMats.push(
      new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0xffe066 : 0xffffff,
        transparent: true,
        opacity: 0.0,
      })
    );
  }

  function addBox(parent, w, h, d, x, y, z, mat, shadow = true) {
    const m = new THREE.Mesh(geos.unitBox, mat);
    m.scale.set(w, h, d);
    m.position.set(x, y, z);
    if (shadow) {
      m.castShadow = true;
      m.receiveShadow = true;
    }
    parent.add(m);
    return m;
  }

  // Tier 1: GHAR (Charming cottage: sloped roof, eaves, chimney, veranda, shutters, white picket fence, garden & flowers)
  function buildGharModel() {
    const g = new THREE.Group();

    // Stepping stones from gate to front steps
    for (const sz of [5.0, 4.1, 3.2]) {
      addBox(g, 1.35, 0.07, 0.68, 0, 0.17, sz, mats.stonePlinth, false);
    }

    // Foundation plinth + veranda step
    addBox(g, 5.9, 0.36, 5.1, 0, 0.32, -0.55, mats.stonePlinth);
    addBox(g, 2.5, 0.2, 1.3, 0, 0.24, 2.3, mats.stonePlinth);

    // Cottage walls + corner trim posts
    addBox(g, 5.5, 2.75, 4.65, 0, 1.85, -0.55, mats.creamWall);
    addBox(g, 5.64, 0.16, 4.8, 0, 3.24, -0.55, mats.whiteWall, false);

    // Covered front porch roof & posts
    addBox(g, 2.6, 0.18, 1.45, 0, 2.68, 2.35, mats.terracottaRoof);
    addBox(g, 2.72, 0.1, 1.55, 0, 2.58, 2.35, mats.whiteWall, false);
    for (const px of [-1.1, 1.1]) {
      addBox(g, 0.14, 2.25, 0.14, px, 1.45, 2.9, mats.fenceWhite);
    }

    // Panelled wood door + warm porch lantern
    addBox(g, 1.0, 1.9, 0.14, 0, 1.42, 1.8, mats.woodDoor);
    addBox(g, 0.22, 0.28, 0.22, 0.72, 2.15, 1.92, mats.porchLight, false);

    // Pitched sloped roof + brick chimney
    const roofGeo = new THREE.ConeGeometry(4.35, 2.25, 4);
    roofGeo.rotateY(Math.PI / 4);
    const roof = new THREE.Mesh(roofGeo, mats.terracottaRoof);
    roof.position.set(0, 4.35, -0.55);
    roof.scale.set(1.12, 1, 0.98);
    roof.castShadow = true;
    roof.receiveShadow = true;
    g.add(roof);

    // Chimney + cap
    addBox(g, 0.56, 1.55, 0.56, -1.5, 4.65, -1.25, mats.terracottaRoof);
    addBox(g, 0.7, 0.16, 0.7, -1.5, 5.45, -1.25, mats.darkTrim);

    // Framed glowing windows + shutters + flower boxes
    for (const wx of [-1.72, 1.72]) {
      addBox(g, 1.14, 1.05, 0.14, wx, 1.88, 1.8, mats.whiteWall, false);
      addBox(g, 0.94, 0.85, 0.16, wx, 1.88, 1.81, mats.windowGlow, false);
      addBox(g, 0.24, 0.9, 0.12, wx - 0.64, 1.88, 1.82, mats.shutterTeal, false);
      addBox(g, 0.24, 0.9, 0.12, wx + 0.64, 1.88, 1.82, mats.shutterTeal, false);
      // Window flower box
      addBox(g, 1.05, 0.22, 0.26, wx, 1.28, 1.92, mats.woodDoor, false);
      addBox(g, 0.95, 0.18, 0.2, wx, 1.44, 1.94, mats.flowerPink, false);
    }
    // Side windows
    addBox(g, 0.14, 1.0, 1.25, -2.76, 1.88, -0.55, mats.windowGlow, false);
    addBox(g, 0.14, 1.0, 1.25, 2.76, 1.88, -0.55, mats.windowGlow, false);

    // Crisp white picket fence wrapping the plot + corner gate posts
    addBox(g, 4.5, 0.08, 0.08, -3.45, 0.6, 5.75, mats.fenceWhite, false);
    addBox(g, 4.5, 0.08, 0.08, 3.45, 0.6, 5.75, mats.fenceWhite, false);
    addBox(g, 4.5, 0.08, 0.08, -3.45, 0.3, 5.75, mats.fenceWhite, false);
    addBox(g, 4.5, 0.08, 0.08, 3.45, 0.3, 5.75, mats.fenceWhite, false);
    for (let px = -5.5; px <= 5.5; px += 0.72) {
      if (Math.abs(px) < 1.05) continue;
      addBox(g, 0.13, 0.84, 0.08, px, 0.54, 5.75, mats.fenceWhite, false);
    }
    for (const gx of [-1.05, 1.05]) {
      addBox(g, 0.22, 1.0, 0.22, gx, 0.62, 5.75, mats.fenceWhite, false);
    }
    for (const sx of [-5.65, 5.65]) {
      addBox(g, 0.08, 0.08, 9.8, sx, 0.6, 0.85, mats.fenceWhite, false);
      addBox(g, 0.08, 0.08, 9.8, sx, 0.3, 0.85, mats.fenceWhite, false);
      for (let pz = -3.8; pz <= 5.6; pz += 0.9) {
        addBox(g, 0.08, 0.84, 0.13, sx, 0.54, pz, mats.fenceWhite, false);
      }
    }

    // Small ornamental garden tree + blooming flower bushes
    const treeTrunk = new THREE.Mesh(geos.cylinder8, mats.trunk);
    treeTrunk.scale.set(0.14, 1.2, 0.14);
    treeTrunk.position.set(-4.35, 0.7, 3.2);
    g.add(treeTrunk);
    const treeCrown = new THREE.Mesh(geos.sphere6, mats.bushLight);
    treeCrown.scale.set(0.85, 0.95, 0.85);
    treeCrown.position.set(-4.35, 1.85, 3.2);
    treeCrown.castShadow = true;
    g.add(treeCrown);

    const flowerBeds = [
      [-2.8, 3.8, mats.flowerYellow],
      [-3.9, 4.6, mats.flowerPink],
      [2.8, 3.8, mats.flowerCoral],
      [3.9, 4.6, mats.flowerYellow],
      [4.2, 2.3, mats.flowerPink],
      [-1.7, 2.7, mats.flowerWhite],
      [1.7, 2.7, mats.flowerYellow],
    ];
    for (const [fx, fz, fMat] of flowerBeds) {
      const bush = new THREE.Mesh(geos.sphere6, mats.bushGreen);
      bush.scale.set(0.56, 0.4, 0.56);
      bush.position.set(fx, 0.36, fz);
      g.add(bush);

      const bloom = new THREE.Mesh(geos.sphere6, fMat);
      bloom.scale.set(0.25, 0.22, 0.25);
      bloom.position.set(fx, 0.66, fz);
      g.add(bloom);
    }

    return { group: g, labelY: 7.0, camDist: 20, camHeight: 10 };
  }

  // Tier 2: BANGLA (Grand 2-story bungalow: pillared portico, golden accents, driveway, gate lamps, lush garden)
  function buildBanglaModel() {
    const g = new THREE.Group();

    // Wide paved driveway + main marble walkway
    addBox(g, 3.2, 0.08, 9.8, 3.75, 0.17, 1.2, mats.driveway, false);
    addBox(g, 2.5, 0.09, 3.4, -0.7, 0.18, 4.5, mats.stonePlinth, false);

    // Main grand plinth
    addBox(g, 9.6, 0.48, 7.8, 0, 0.38, -1.1, mats.stonePlinth);

    // Ground floor mansion body + luxury garage pavilion
    addBox(g, 6.4, 3.3, 6.3, -1.2, 2.2, -1.1, mats.whiteWall);
    addBox(g, 3.3, 2.85, 5.5, 3.45, 1.98, -1.3, mats.warmWall);
    addBox(g, 2.6, 2.15, 0.14, 3.45, 1.62, 1.48, mats.darkTrim, false);
    addBox(g, 2.68, 0.1, 0.18, 3.45, 2.7, 1.48, mats.gold, false);

    // Golden architectural fascia trims
    addBox(g, 6.75, 0.28, 6.65, -1.2, 3.95, -1.1, mats.slateRoof);
    addBox(g, 6.92, 0.14, 6.82, -1.2, 4.08, -1.1, mats.gold, false);
    addBox(g, 3.6, 0.26, 5.8, 3.45, 3.5, -1.3, mats.slateRoof);
    addBox(g, 3.74, 0.12, 5.94, 3.45, 3.62, -1.3, mats.gold, false);

    // Upper luxury floor + hip roof + gold crown finial
    addBox(g, 5.2, 2.75, 4.9, -1.2, 5.42, -1.3, mats.whiteWall);
    const upperRoofGeo = new THREE.ConeGeometry(4.2, 1.85, 4);
    upperRoofGeo.rotateY(Math.PI / 4);
    const upperRoof = new THREE.Mesh(upperRoofGeo, mats.slateRoof);
    upperRoof.position.set(-1.2, 7.68, -1.3);
    upperRoof.castShadow = true;
    g.add(upperRoof);
    addBox(g, 0.34, 0.42, 0.34, -1.2, 8.7, -1.3, mats.gold, false);

    // Upper terrace balcony with glass & gold top rail
    addBox(g, 5.0, 0.68, 0.12, -1.2, 4.45, 1.92, mats.windowGlow, false);
    addBox(g, 5.1, 0.12, 0.18, -1.2, 4.82, 1.92, mats.gold, false);

    // Grand Front Portico with 4 Fluted Pillars & Gold Capitals
    addBox(g, 4.8, 0.34, 2.3, -0.7, 0.36, 2.95, mats.stonePlinth);
    addBox(g, 5.0, 0.26, 2.5, -0.7, 3.72, 2.95, mats.whiteWall);
    addBox(g, 5.16, 0.14, 2.66, -0.7, 3.86, 2.95, mats.gold, false);

    for (const px of [-2.7, -1.45, 0.05, 1.3]) {
      const col = new THREE.Mesh(geos.cylinder8, mats.whiteWall);
      col.scale.set(0.22, 3.25, 0.22);
      col.position.set(px, 2.05, 3.78);
      col.castShadow = true;
      g.add(col);
      addBox(g, 0.54, 0.15, 0.54, px, 3.54, 3.78, mats.gold, false);
      addBox(g, 0.54, 0.15, 0.54, px, 0.58, 3.78, mats.gold, false);
    }

    // Grand double teak-and-gold entrance doors
    addBox(g, 1.5, 2.4, 0.14, -0.7, 1.78, 2.06, mats.woodDoor);
    addBox(g, 0.14, 1.9, 0.18, -0.7, 1.78, 2.08, mats.gold, false);

    // Large glowing panoramic windows
    addBox(g, 1.4, 1.55, 0.14, -3.2, 2.05, 2.06, mats.windowGlow, false);
    addBox(g, 1.4, 1.55, 0.14, 1.0, 2.05, 2.06, mats.windowGlow, false);
    addBox(g, 3.8, 1.45, 0.14, -1.2, 5.45, 1.16, mats.windowGlow, false);
    addBox(g, 0.14, 1.45, 2.9, -4.42, 2.05, -1.1, mats.windowGlow, false);
    addBox(g, 0.14, 1.45, 2.3, 5.12, 1.95, -1.3, mats.windowGlow, false);

    // Golden gate pillars with warm lamps
    for (const gx of [-2.2, 0.8]) {
      addBox(g, 0.58, 1.55, 0.58, gx, 0.9, 5.88, mats.whiteWall);
      addBox(g, 0.68, 0.18, 0.68, gx, 1.72, 5.88, mats.gold, false);
      addBox(g, 0.28, 0.28, 0.28, gx, 1.95, 5.88, mats.porchLight, false);
    }

    // Manicured garden hedges, ornamental cypresses & colorful flowers
    addBox(g, 3.3, 0.58, 0.68, -4.15, 0.44, 5.75, mats.bushGreen, false);
    addBox(g, 0.68, 0.58, 9.4, -5.65, 0.44, 1.1, mats.bushGreen, false);
    for (const [cx, cz] of [[-4.85, 4.4], [-4.85, 1.2], [5.15, 4.6], [5.15, 2.0]]) {
      const cy = new THREE.Mesh(geos.cone6, mats.bushGreen);
      cy.scale.set(0.58, 2.25, 0.58);
      cy.position.set(cx, 1.26, cz);
      cy.castShadow = true;
      g.add(cy);
    }
    for (const [fx, fz, fm] of [
      [-3.4, 4.1, mats.flowerYellow],
      [-2.9, 3.1, mats.flowerPink],
      [1.4, 4.6, mats.flowerYellow],
      [1.7, 3.4, mats.flowerCoral],
    ]) {
      const fl = new THREE.Mesh(geos.sphere6, fm);
      fl.scale.set(0.34, 0.26, 0.34);
      fl.position.set(fx, 0.38, fz);
      g.add(fl);
    }

    return { group: g, labelY: 10.4, camDist: 25, camHeight: 13 };
  }

  // Tier 3: BURJ KHALIFA (Iconic ultra-tall slim stepped Y-wing glass skyscraper + base fountain + climbing night lights)
  const burjFountains = [];
  function buildBurjModel() {
    const g = new THREE.Group();

    // Circular marble arrival plaza
    const base = new THREE.Mesh(geos.cylinder8, mats.stonePlinth);
    base.scale.set(6.0, 0.48, 6.0);
    base.position.y = 0.24;
    base.receiveShadow = true;
    g.add(base);

    // Base Burj Fountain in front (+Z)
    const fGroup = new THREE.Group();
    fGroup.position.set(0, 0.48, 4.45);
    const fRim = new THREE.Mesh(geos.cylinder8, mats.whiteWall);
    fRim.scale.set(1.85, 0.28, 1.85);
    fGroup.add(fRim);
    const fPool = new THREE.Mesh(geos.cylinder8, mats.fountainWater);
    fPool.scale.set(1.58, 0.32, 1.58);
    fGroup.add(fPool);
    const fSpout = new THREE.Mesh(geos.cylinder8, mats.fountainWater);
    fSpout.scale.set(0.18, 2.0, 0.18);
    fSpout.position.y = 1.1;
    fGroup.add(fSpout);
    g.add(fGroup);
    burjFountains.push(fSpout);

    // Central hexagonal structural core rising 92m
    const core = new THREE.Mesh(geos.cylinder8, mats.burjGlass);
    core.scale.set(1.3, 92, 1.3);
    core.position.y = 46.3;
    core.castShadow = true;
    core.receiveShadow = true;
    g.add(core);

    // 3 Y-shaped spiral-stepped wings (6 staggered setback tiers per wing)
    const wingSetbacks = [
      [14, 28, 44, 60, 76, 88],
      [19, 34, 50, 66, 82, 93],
      [24, 39, 55, 71, 86, 98],
    ];

    for (let wIdx = 0; wIdx < 3; wIdx++) {
      const angle = (wIdx * Math.PI * 2) / 3;
      const wingGroup = new THREE.Group();
      wingGroup.rotation.y = angle;
      g.add(wingGroup);

      const tiers = wingSetbacks[wIdx];
      tiers.forEach((topH, tIdx) => {
        const prevH = tIdx === 0 ? 0.45 : tiers[tIdx - 1];
        const segH = topH - prevH;
        const wingLen = 3.85 - tIdx * 0.56;
        const wingW = 1.62 - tIdx * 0.21;
        const zCenter = wingLen * 0.5 + 0.45;

        const wingSeg = new THREE.Mesh(geos.cylinder8, mats.burjGlass);
        wingSeg.scale.set(wingW * 0.62, segH, wingLen * 0.58);
        wingSeg.position.set(0, prevH + segH / 2, zCenter);
        wingSeg.castShadow = true;
        wingSeg.receiveShadow = true;
        wingGroup.add(wingSeg);

        // Silver architectural setback terrace cap
        const cap = new THREE.Mesh(geos.cylinder8, mats.burjSpire);
        cap.scale.set(wingW * 0.65, 0.28, wingLen * 0.61);
        cap.position.set(0, topH, zCenter);
        wingGroup.add(cap);
      });

      // Climbing LED light strips running upward along the outer spine of each wing
      for (let b = 0; b < burjBandCount; b++) {
        const yMid = 3.5 + b * 9.3 + 3.6;
        let tIdx = tiers.findIndex((th) => yMid <= th);
        if (tIdx === -1) tIdx = tiers.length - 1;
        const wLen = 3.85 - tIdx * 0.56;
        const zC = wLen * 0.5 + 0.45;
        const outerZ = zC + wLen * 0.58 + 0.14;
        const strip = new THREE.Mesh(geos.unitBox, burjBandMats[b]);
        strip.scale.set(0.3, 7.2, 0.26);
        strip.position.set(0, yMid, outerZ);
        wingGroup.add(strip);
      }
    }

    // Razor-slim telescopic spire (98m -> 116m)
    const spire1 = new THREE.Mesh(geos.cylinder8, mats.burjSpire);
    spire1.scale.set(0.48, 10.5, 0.48);
    spire1.position.y = 102.5;
    spire1.castShadow = true;
    g.add(spire1);

    const spire2 = new THREE.Mesh(geos.cylinder8, mats.burjSpire);
    spire2.scale.set(0.18, 9.5, 0.18);
    spire2.position.y = 112.0;
    g.add(spire2);

    const beacon = new THREE.Mesh(geos.sphere6, mats.porchLight);
    beacon.scale.setScalar(0.42);
    beacon.position.y = 117.0;
    g.add(beacon);

    return { group: g, labelY: 121, camDist: 58, camHeight: 48 };
  }

  // Highlight Beacon
  const beaconGroup = new THREE.Group();
  beaconGroup.visible = false;
  scene.add(beaconGroup);

  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xffd400,
    transparent: true,
    opacity: 0.92,
    side: THREE.DoubleSide,
  });
  const beaconRing = new THREE.Mesh(new THREE.RingGeometry(6.4, 7.4, 36), ringMat);
  beaconRing.rotation.x = -Math.PI / 2;
  beaconRing.position.y = 0.28;
  beaconGroup.add(beaconRing);

  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xffd400,
    transparent: true,
    opacity: 0.18,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const beaconBeam = new THREE.Mesh(new THREE.CylinderGeometry(6.6, 6.6, 26, 24, 1, true), beamMat);
  beaconBeam.position.y = 13;
  beaconGroup.add(beaconBeam);

  let builtHouses = [];
  let hitMeshes = [];
  const nayaMarkers = [];
  let nayaTexture = null;

  function getNayaTexture() {
    if (nayaTexture) return nayaTexture;
    const w = 192;
    const h = 84;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');

    const grad = ctx.createRadialGradient(w / 2, h / 2, 10, w / 2, h / 2, w / 2);
    grad.addColorStop(0, 'rgba(255, 220, 40, 0.72)');
    grad.addColorStop(1, 'rgba(255, 212, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    const px = 26;
    const py = 16;
    const pw = 140;
    const ph = 52;
    const pr = 26;
    ctx.beginPath();
    ctx.moveTo(px + pr, py);
    ctx.arcTo(px + pw, py, px + pw, py + ph, pr);
    ctx.arcTo(px + pw, py + ph, px, py + ph, pr);
    ctx.arcTo(px, py + ph, px, py, pr);
    ctx.arcTo(px, py, px + pw, py, pr);
    ctx.closePath();
    ctx.fillStyle = '#FFD400';
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.fillStyle = '#0A0B10';
    ctx.font = '900 28px "Nunito", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('NAYA', w / 2, h / 2 + 1);

    nayaTexture = new THREE.CanvasTexture(c);
    nayaTexture.colorSpace = THREE.SRGBColorSpace;
    return nayaTexture;
  }

  const nayaRingGeo = new THREE.RingGeometry(5.3, 5.85, 28);

  function clearHouses() {
    while (housesRoot.children.length > 0) {
      housesRoot.remove(housesRoot.children[0]);
    }
    burjFountains.length = 0;
    nayaMarkers.length = 0;
    builtHouses = [];
    hitMeshes = [];
    beaconGroup.visible = false;
  }

  function populate(residents, todayStr = getTodayDateString()) {
    clearHouses();

    for (const entry of residents) {
      const plotInfo = getPlotByNumber(entry.plot);
      const nh = NEIGHBOURHOODS[plotInfo.neighbourhood];
      let model;
      if (entry.tier === 'burj') {
        model = buildBurjModel();
      } else if (entry.tier === 'bangla') {
        model = buildBanglaModel();
      } else {
        model = buildGharModel();
      }

      const isNewToday = Boolean(entry.date && entry.date === todayStr);

      if (isNewToday) {
        const ringMatNaya = new THREE.MeshBasicMaterial({
          color: 0xffd400,
          transparent: true,
          opacity: 0.72,
          side: THREE.DoubleSide,
          depthWrite: false,
        });
        const nayaRing = new THREE.Mesh(nayaRingGeo, ringMatNaya);
        nayaRing.rotation.x = -Math.PI / 2;
        nayaRing.position.y = 0.22;
        model.group.add(nayaRing);

        const spriteMat = new THREE.SpriteMaterial({
          map: getNayaTexture(),
          transparent: true,
          opacity: 0.96,
          depthWrite: false,
        });
        const sprite = new THREE.Sprite(spriteMat);
        const baseY = entry.tier === 'burj' ? 118.4 : entry.tier === 'bangla' ? 9.3 : 6.0;
        const baseScaleX = entry.tier === 'burj' ? 6.2 : 3.0;
        const baseScaleY = entry.tier === 'burj' ? 2.7 : 1.32;
        sprite.position.set(0, baseY, 0);
        sprite.scale.set(baseScaleX, baseScaleY, 1);
        model.group.add(sprite);

        nayaMarkers.push({
          sprite,
          spriteMat,
          ring: nayaRing,
          ringMat: ringMatNaya,
          baseY,
          baseScaleX,
          baseScaleY,
          phase: builtHouses.length * 0.85,
        });
      }

      model.group.position.set(plotInfo.x, 0, plotInfo.z);
      model.group.rotation.y = plotInfo.rotY;
      housesRoot.add(model.group);

      const houseRecord = {
        username: entry.username,
        usernameLower: entry.username.toLowerCase(),
        tier: entry.tier,
        tierLabel: TIER_LABELS[entry.tier],
        date: entry.date || null,
        isNewToday,
        plot: plotInfo.plot,
        neighbourhoodId: plotInfo.neighbourhood,
        neighbourhoodName: nh.name,
        x: plotInfo.x,
        z: plotInfo.z,
        rotY: plotInfo.rotY,
        labelY: model.labelY,
        camDist: model.camDist,
        camHeight: model.camHeight,
        group: model.group,
      };

      model.group.traverse((obj) => {
        if (obj.isMesh) {
          obj.userData.houseRecord = houseRecord;
          hitMeshes.push(obj);
        }
      });

      builtHouses.push(houseRecord);
    }

    return builtHouses;
  }

  function populateAndNotify(residents, todayStr = getTodayDateString()) {
    const result = populate(residents, todayStr);
    if (onOccupancyChange) {
      onOccupancyChange(result.map((h) => h.plot));
    }
    return result;
  }

  function findByUsername(query) {
    const clean = String(query || '').trim().replace(/^@+/, '').toLowerCase();
    if (!clean) return null;
    return builtHouses.find((h) => h.usernameLower === clean) || null;
  }

  function setHighlightedHouse(house) {
    if (!house) {
      beaconGroup.visible = false;
      return;
    }
    beaconGroup.position.set(house.x, 0, house.z);
    beaconBeam.scale.y = house.tier === 'burj' ? 4.4 : 1.0;
    beaconBeam.position.y = 13 * beaconBeam.scale.y;
    beaconGroup.visible = true;
  }

  function update(elapsed, nightMix, eveningMix = 0) {
    const warmLit = Math.min(1, eveningMix * 0.68 + nightMix);
    mats.windowGlow.emissiveIntensity = THREE.MathUtils.lerp(0.08, 1.9, warmLit);
    mats.porchLight.emissiveIntensity = THREE.MathUtils.lerp(0.14, 2.5, warmLit);
    mats.burjGlass.emissiveIntensity = THREE.MathUtils.lerp(0.06, 1.4, warmLit);
    mats.burjSpire.emissiveIntensity = THREE.MathUtils.lerp(0.06, 0.95, warmLit);
    mats.fountainWater.emissiveIntensity = THREE.MathUtils.lerp(0.18, 1.1, warmLit);
    mats.gold.emissiveIntensity = THREE.MathUtils.lerp(0.12, 0.38, warmLit);

    // Burj climbing lights running upward at night & warm evening
    for (let i = 0; i < burjBandCount; i++) {
      const wave = Math.sin(elapsed * 4.4 - i * 0.72) * 0.5 + 0.5;
      burjBandMats[i].opacity = warmLit * (0.18 + 0.82 * Math.pow(wave, 2.2));
    }

    // Burj base fountain animation
    for (let i = 0; i < burjFountains.length; i++) {
      burjFountains[i].scale.y = 1.7 + Math.sin(elapsed * 4.4 + i) * 0.42;
    }

    // Highlight beacon pulse
    if (beaconGroup.visible) {
      const s = 1 + Math.sin(elapsed * 4.5) * 0.06;
      beaconRing.scale.set(s, s, 1);
      ringMat.opacity = 0.65 + Math.sin(elapsed * 4.5) * 0.25;
      beamMat.opacity = 0.14 + Math.sin(elapsed * 3.0) * 0.06;
    }

    // Glowing NAYA markers for today's new houses
    for (let i = 0; i < nayaMarkers.length; i++) {
      const m = nayaMarkers[i];
      const pulse = Math.sin(elapsed * 3.6 + m.phase);
      const scaleMul = 1 + pulse * 0.08;
      m.sprite.position.y = m.baseY + pulse * 0.22;
      m.sprite.scale.set(m.baseScaleX * scaleMul, m.baseScaleY * scaleMul, 1);
      m.spriteMat.opacity = 0.86 + pulse * 0.14;
      m.ringMat.opacity = 0.48 + pulse * 0.26;
    }
  }

  return {
    populate: populateAndNotify,
    findByUsername,
    setHighlightedHouse,
    update,
    getHouses: () => builtHouses,
    getHitMeshes: () => hitMeshes,
  };
}
