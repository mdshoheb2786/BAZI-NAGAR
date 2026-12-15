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

export const HOUSE_FOCUS_CAMERA_SPECS = {
  ghar: { dist: 40, height: 18.5, forward: 8.8, targetY: 0.6, angleOffset: 0.36 },
  bangla: { dist: 53, height: 24.0, forward: 11.2, targetY: 0.6, angleOffset: 0.36 },
  burj: { dist: 88, height: 37.0, forward: 16.5, targetY: 0.8, angleOffset: 0.36 },
};

export function computeHouseFocusCamera(house) {
  const spec = HOUSE_FOCUS_CAMERA_SPECS[house?.tier] || HOUSE_FOCUS_CAMERA_SPECS.ghar;
  const frontAngle = (house?.rotY || 0) + spec.angleOffset;
  const sinA = Math.sin(frontAngle);
  const cosA = Math.cos(frontAngle);
  const hx = house?.x || 0;
  const hz = house?.z || 0;
  return {
    position: {
      x: hx + sinA * spec.dist,
      y: spec.height,
      z: hz + cosA * spec.dist,
    },
    target: {
      x: hx + sinA * spec.forward,
      y: spec.targetY,
      z: hz + cosA * spec.forward,
    },
  };
}

export const HOUSE_COLORS = [
  { id: 'default', label: 'Asli', hex: '' },
  { id: 'sunny', label: 'Sunehra', hex: '#FDE047' },
  { id: 'coral', label: 'Gulabi', hex: '#FB7185' },
  { id: 'sky', label: 'Aasmani', hex: '#60A5FA' },
  { id: 'mint', label: 'Hara', hex: '#34D399' },
  { id: 'lavender', label: 'Jamuni', hex: '#A78BFA' },
  { id: 'peach', label: 'Santri', hex: '#FB923C' },
  { id: 'teal', label: 'Firozi', hex: '#2DD4BF' },
];

const HEX_COLOR_RE = /^#[0-9a-f]{6}$/i;

export function normalizeHouseColor(raw) {
  const s = String(raw || '').trim();
  return HEX_COLOR_RE.test(s) ? s.toUpperCase() : null;
}

export function getHouseColorStorageKey(username) {
  const clean = String(username || '').trim().replace(/^@+/, '').toLowerCase();
  return clean ? `bazinagar_house_color_${clean}` : '';
}

function resolveDefaultStorage(explicitStorage = null) {
  if (explicitStorage) return explicitStorage;
  try {
    return typeof localStorage !== 'undefined' ? localStorage : globalThis.localStorage || null;
  } catch {
    return null;
  }
}

export function loadSavedHouseColor(username, storage = null) {
  const key = getHouseColorStorageKey(username);
  const store = resolveDefaultStorage(storage);
  if (!key || !store) return null;
  try {
    return normalizeHouseColor(store.getItem(key));
  } catch {
    return null;
  }
}

export function saveHouseColor(username, colorHex, storage = null) {
  const key = getHouseColorStorageKey(username);
  const store = resolveDefaultStorage(storage);
  const normalized = normalizeHouseColor(colorHex);
  if (key && store) {
    try {
      if (normalized) {
        store.setItem(key, normalized);
      } else {
        store.removeItem(key);
      }
    } catch {
      // Ignore private browsing / quota errors
    }
  }
  return normalized;
}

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
    curtainRed: new THREE.MeshLambertMaterial({ color: 0xd95f59 }),
    curtainGold: new THREE.MeshLambertMaterial({ color: 0xfbbf24 }),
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

  const perHouseDisposableMats = [];
  const perHouseDisposableTextures = [];
  const perHouseBurjGlassMats = [];
  const tmpWhiteCol = new THREE.Color(0xffffff);
  const tmpWallTintCol = new THREE.Color();

  function createNameplateMesh(username) {
    const w = 192;
    const h = 48;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');

    ctx.fillStyle = '#111827';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#FFD400';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, w - 4, h - 4);

    ctx.fillStyle = '#FFFBEB';
    ctx.font = '800 20px "Nunito", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const label = `@${String(username || '').slice(0, 15)}`;
    ctx.fillText(label, w / 2, h / 2 + 1);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({ map: tex });
    perHouseDisposableTextures.push(tex);
    perHouseDisposableMats.push(mat);

    const plate = new THREE.Mesh(geos.unitBox, mat);
    return plate;
  }

  function addCurtainsForFrontWindow(parent, cx, cy, z, winW, winH, mat) {
    const pardaW = Math.max(0.22, winW * 0.21);
    const offset = winW * 0.5 - pardaW * 0.52;
    addBox(parent, pardaW, winH * 0.96, 0.08, cx - offset, cy, z, mat, false);
    addBox(parent, pardaW, winH * 0.96, 0.08, cx + offset, cy, z, mat, false);
    addBox(parent, winW + 0.08, 0.14, 0.1, cx, cy + winH * 0.48, z + 0.01, mat, false);
  }

  // Tier 1: GHAR (Charming cottage filling plot cleanly: sloped roof, eaves, balcony, curtains, nameplate, picket fence & garden)
  function buildGharModel(username) {
    const g = new THREE.Group();
    const wallMat = mats.creamWall.clone();
    perHouseDisposableMats.push(wallMat);

    // Stepping stones from gate to front veranda steps
    for (const sz of [5.05, 4.2]) {
      addBox(g, 1.65, 0.08, 0.78, 0, 0.17, sz, mats.stonePlinth, false);
    }

    // Foundation plinth + front veranda step
    addBox(g, 8.7, 0.48, 6.85, 0, 0.34, -0.9, mats.stonePlinth);
    addBox(g, 3.6, 0.24, 1.75, 0, 0.25, 3.05, mats.stonePlinth);

    // Cottage walls + top fascia trim
    addBox(g, 8.2, 4.15, 6.4, 0, 2.55, -0.9, wallMat);
    addBox(g, 8.44, 0.22, 6.62, 0, 4.68, -0.9, mats.whiteWall, false);

    // Covered front porch roof & columns
    addBox(g, 3.7, 0.22, 1.95, 0, 3.85, 3.15, mats.terracottaRoof);
    addBox(g, 3.88, 0.14, 2.08, 0, 3.72, 3.15, mats.whiteWall, false);
    for (const px of [-1.55, 1.55]) {
      addBox(g, 0.2, 3.45, 0.2, px, 2.0, 3.85, mats.fenceWhite);
    }

    // Cute Upper Porch Balcony + Dormer Window + Balcony Flower Box
    addBox(g, 3.55, 0.12, 1.75, 0, 3.98, 3.1, mats.whiteWall, false);
    addBox(g, 3.55, 0.1, 0.1, 0, 4.72, 3.95, mats.fenceWhite, false);
    addBox(g, 0.1, 0.1, 1.75, -1.72, 4.72, 3.1, mats.fenceWhite, false);
    addBox(g, 0.1, 0.1, 1.75, 1.72, 4.72, 3.1, mats.fenceWhite, false);
    for (let bx = -1.65; bx <= 1.65; bx += 0.47) {
      addBox(g, 0.08, 0.72, 0.08, bx, 4.36, 3.95, mats.fenceWhite, false);
    }
    for (const bz of [2.55, 3.25]) {
      addBox(g, 0.08, 0.72, 0.08, -1.72, 4.36, bz, mats.fenceWhite, false);
      addBox(g, 0.08, 0.72, 0.08, 1.72, 4.36, bz, mats.fenceWhite, false);
    }
    addBox(g, 1.25, 0.22, 0.26, 0, 4.18, 3.82, mats.woodDoor, false);
    addBox(g, 1.12, 0.2, 0.2, 0, 4.36, 3.82, mats.flowerPink, false);
    // Attic dormer leading onto the balcony
    addBox(g, 2.05, 1.55, 1.25, 0, 5.25, 1.7, wallMat);
    addBox(g, 2.25, 0.22, 1.42, 0, 6.08, 1.7, mats.terracottaRoof);
    addBox(g, 1.12, 1.05, 0.14, 0, 5.15, 2.33, mats.windowGlow, false);
    addCurtainsForFrontWindow(g, 0, 5.15, 2.41, 1.12, 1.05, mats.curtainRed);

    // Panelled wood front door + warm porch lantern + house nameplate
    addBox(g, 1.45, 2.65, 0.16, 0, 1.92, 2.32, mats.woodDoor);
    addBox(g, 0.3, 0.36, 0.3, 1.05, 2.85, 2.48, mats.porchLight, false);
    const nameplate = createNameplateMesh(username);
    nameplate.scale.set(1.85, 0.44, 0.08);
    nameplate.position.set(0, 3.74, 4.22);
    g.add(nameplate);

    // Pitched sloped roof + brick chimney
    const roofGeo = new THREE.ConeGeometry(6.35, 3.35, 4);
    roofGeo.rotateY(Math.PI / 4);
    const roof = new THREE.Mesh(roofGeo, mats.terracottaRoof);
    roof.position.set(0, 6.45, -0.9);
    roof.scale.set(1.12, 1, 0.94);
    roof.castShadow = true;
    roof.receiveShadow = true;
    g.add(roof);

    // Chimney + cap
    addBox(g, 0.78, 2.1, 0.78, -2.35, 6.95, -1.85, mats.terracottaRoof);
    addBox(g, 0.96, 0.22, 0.96, -2.35, 8.05, -1.85, mats.darkTrim);

    // Framed glowing windows + shutters + curtains (parda) + flower boxes
    for (const wx of [-2.55, 2.55]) {
      addBox(g, 1.65, 1.48, 0.16, wx, 2.65, 2.32, mats.whiteWall, false);
      addBox(g, 1.38, 1.24, 0.18, wx, 2.65, 2.34, mats.windowGlow, false);
      addCurtainsForFrontWindow(g, wx, 2.65, 2.43, 1.38, 1.24, mats.curtainRed);
      addBox(g, 0.32, 1.3, 0.14, wx - 0.95, 2.65, 2.35, mats.shutterTeal, false);
      addBox(g, 0.32, 1.3, 0.14, wx + 0.95, 2.65, 2.35, mats.shutterTeal, false);
      // Window flower box
      addBox(g, 1.55, 0.28, 0.34, wx, 1.78, 2.46, mats.woodDoor, false);
      addBox(g, 1.4, 0.24, 0.26, wx, 2.0, 2.48, mats.flowerPink, false);
    }
    // Side windows + side curtains
    for (const sx of [-4.12, 4.12]) {
      addBox(g, 0.16, 1.42, 2.15, sx, 2.65, -0.9, mats.windowGlow, false);
      const cx = sx < 0 ? sx - 0.08 : sx + 0.08;
      addBox(g, 0.08, 1.36, 0.38, cx, 2.65, -1.78, mats.curtainRed, false);
      addBox(g, 0.08, 1.36, 0.38, cx, 2.65, -0.02, mats.curtainRed, false);
    }

    // Crisp white picket fence wrapping the plot + corner gate posts
    addBox(g, 4.65, 0.09, 0.09, -3.52, 0.64, 5.85, mats.fenceWhite, false);
    addBox(g, 4.65, 0.09, 0.09, 3.52, 0.64, 5.85, mats.fenceWhite, false);
    addBox(g, 4.65, 0.09, 0.09, -3.52, 0.32, 5.85, mats.fenceWhite, false);
    addBox(g, 4.65, 0.09, 0.09, 3.52, 0.32, 5.85, mats.fenceWhite, false);
    for (let px = -5.7; px <= 5.7; px += 0.72) {
      if (Math.abs(px) < 1.18) continue;
      addBox(g, 0.14, 0.88, 0.09, px, 0.56, 5.85, mats.fenceWhite, false);
    }
    for (const gx of [-1.18, 1.18]) {
      addBox(g, 0.24, 1.04, 0.24, gx, 0.64, 5.85, mats.fenceWhite, false);
    }
    for (const sx of [-5.85, 5.85]) {
      addBox(g, 0.09, 0.09, 10.2, sx, 0.64, 0.75, mats.fenceWhite, false);
      addBox(g, 0.09, 0.09, 10.2, sx, 0.32, 0.75, mats.fenceWhite, false);
      for (let pz = -4.1; pz <= 5.65; pz += 0.92) {
        addBox(g, 0.09, 0.88, 0.14, sx, 0.56, pz, mats.fenceWhite, false);
      }
    }

    // Small ornamental garden tree + blooming flower bushes
    const treeTrunk = new THREE.Mesh(geos.cylinder8, mats.trunk);
    treeTrunk.scale.set(0.16, 1.35, 0.16);
    treeTrunk.position.set(-4.95, 0.76, 3.7);
    g.add(treeTrunk);
    const treeCrown = new THREE.Mesh(geos.sphere6, mats.bushLight);
    treeCrown.scale.set(0.92, 1.05, 0.92);
    treeCrown.position.set(-4.95, 2.0, 3.7);
    treeCrown.castShadow = true;
    g.add(treeCrown);

    const flowerBeds = [
      [-3.1, 4.65, mats.flowerYellow],
      [-4.2, 5.1, mats.flowerPink],
      [3.1, 4.65, mats.flowerCoral],
      [4.2, 5.1, mats.flowerYellow],
      [4.95, 3.45, mats.flowerPink],
      [-2.1, 3.6, mats.flowerWhite],
      [2.1, 3.6, mats.flowerYellow],
    ];
    for (const [fx, fz, fMat] of flowerBeds) {
      const bush = new THREE.Mesh(geos.sphere6, mats.bushGreen);
      bush.scale.set(0.6, 0.44, 0.6);
      bush.position.set(fx, 0.38, fz);
      g.add(bush);

      const bloom = new THREE.Mesh(geos.sphere6, fMat);
      bloom.scale.set(0.28, 0.24, 0.28);
      bloom.position.set(fx, 0.7, fz);
      g.add(bloom);
    }

    return { group: g, wallMat, labelY: 9.4, pinBaseY: 10.2, bubbleBaseY: 3.3, camDist: 40, camHeight: 18.5 };
  }

  // Tier 2: BANGLA (Grand 2-story bungalow: pillared portico, balcony, curtains, nameplate, golden accents, driveway, lush garden)
  function buildBanglaModel(username) {
    const g = new THREE.Group();
    const wallMat = mats.whiteWall.clone();
    const warmWallMat = mats.warmWall.clone();
    perHouseDisposableMats.push(wallMat, warmWallMat);

    // Wide paved driveway + main marble walkway
    addBox(g, 3.4, 0.08, 9.8, 3.85, 0.17, 1.15, mats.driveway, false);
    addBox(g, 2.7, 0.1, 3.6, -0.85, 0.18, 4.55, mats.stonePlinth, false);

    // Main grand plinth
    addBox(g, 10.6, 0.56, 8.4, 0, 0.42, -1.1, mats.stonePlinth);

    // Ground floor mansion body + luxury garage pavilion
    addBox(g, 7.1, 4.45, 6.9, -1.35, 2.75, -1.1, wallMat);
    addBox(g, 3.6, 3.85, 6.0, 3.85, 2.42, -1.3, warmWallMat);
    addBox(g, 2.8, 2.75, 0.16, 3.85, 1.92, 1.72, mats.darkTrim, false);
    addBox(g, 2.9, 0.12, 0.2, 3.85, 3.34, 1.72, mats.gold, false);

    // Golden architectural fascia trims
    addBox(g, 7.45, 0.34, 7.25, -1.35, 5.12, -1.1, mats.slateRoof);
    addBox(g, 7.64, 0.16, 7.44, -1.35, 5.28, -1.1, mats.gold, false);
    addBox(g, 3.9, 0.32, 6.3, 3.85, 4.48, -1.3, mats.slateRoof);
    addBox(g, 4.06, 0.14, 6.46, 3.85, 4.64, -1.3, mats.gold, false);

    // Upper luxury floor + hip roof + gold crown finial
    addBox(g, 5.8, 3.8, 5.4, -1.35, 7.2, -1.3, wallMat);
    const upperRoofGeo = new THREE.ConeGeometry(4.75, 2.75, 4);
    upperRoofGeo.rotateY(Math.PI / 4);
    const upperRoof = new THREE.Mesh(upperRoofGeo, mats.slateRoof);
    upperRoof.position.set(-1.35, 10.48, -1.3);
    upperRoof.castShadow = true;
    g.add(upperRoof);
    addBox(g, 0.42, 0.65, 0.42, -1.35, 12.18, -1.3, mats.gold, false);

    // Projecting Upper Terrace Balcony with glass, balusters, top rail & balcony pots
    addBox(g, 6.1, 0.22, 1.65, -1.35, 5.32, 1.5, mats.stonePlinth, false);
    addBox(g, 5.65, 0.78, 0.14, -1.35, 5.76, 2.22, mats.windowGlow, false);
    addBox(g, 5.95, 0.16, 0.2, -1.35, 6.2, 2.22, mats.gold, false);
    addBox(g, 0.18, 0.16, 1.55, -4.25, 6.2, 1.48, mats.gold, false);
    addBox(g, 0.18, 0.16, 1.55, 1.55, 6.2, 1.48, mats.gold, false);
    for (let bx = -4.2; bx <= 1.55; bx += 0.95) {
      addBox(g, 0.12, 0.84, 0.16, bx, 5.78, 2.24, mats.whiteWall, false);
    }
    for (const px of [-3.85, 1.15]) {
      const bPot = new THREE.Mesh(geos.sphere6, mats.bushLight);
      bPot.scale.set(0.32, 0.36, 0.32);
      bPot.position.set(px, 5.65, 1.85);
      g.add(bPot);
    }

    // Grand Front Portico with 4 Fluted Pillars & Gold Capitals + Nameplate
    addBox(g, 5.2, 0.42, 2.5, -0.85, 0.42, 3.25, mats.stonePlinth);
    addBox(g, 5.4, 0.32, 2.7, -0.85, 4.92, 3.25, wallMat);
    addBox(g, 5.58, 0.16, 2.88, -0.85, 5.1, 3.25, mats.gold, false);

    const nameplate = createNameplateMesh(username);
    nameplate.scale.set(2.45, 0.56, 0.1);
    nameplate.position.set(-0.85, 4.98, 4.72);
    g.add(nameplate);

    for (const px of [-3.05, -1.65, -0.05, 1.35]) {
      const col = new THREE.Mesh(geos.cylinder8, mats.whiteWall);
      col.scale.set(0.25, 4.35, 0.25);
      col.position.set(px, 2.68, 4.1);
      col.castShadow = true;
      g.add(col);
      addBox(g, 0.6, 0.18, 0.6, px, 4.72, 4.1, mats.gold, false);
      addBox(g, 0.6, 0.18, 0.6, px, 0.68, 4.1, mats.gold, false);
    }

    // Grand double teak-and-gold entrance doors
    addBox(g, 1.7, 3.15, 0.16, -0.85, 2.25, 2.38, mats.woodDoor);
    addBox(g, 0.16, 2.6, 0.2, -0.85, 2.25, 2.4, mats.gold, false);

    // Large glowing panoramic windows + curtains (parda)
    addBox(g, 1.65, 2.05, 0.16, -3.55, 2.7, 2.38, mats.windowGlow, false);
    addCurtainsForFrontWindow(g, -3.55, 2.7, 2.47, 1.65, 2.05, mats.curtainRed);
    addBox(g, 1.65, 2.05, 0.16, 0.95, 2.7, 2.38, mats.windowGlow, false);
    addCurtainsForFrontWindow(g, 0.95, 2.7, 2.47, 1.65, 2.05, mats.curtainRed);
    addBox(g, 4.35, 2.0, 0.16, -1.35, 7.25, 1.42, mats.windowGlow, false);
    addCurtainsForFrontWindow(g, -1.35, 7.25, 1.51, 4.35, 2.0, mats.curtainGold);
    addBox(g, 0.16, 2.0, 3.3, -4.92, 2.7, -1.1, mats.windowGlow, false);
    addBox(g, 0.08, 1.92, 0.55, -5.0, 2.7, -2.42, mats.curtainRed, false);
    addBox(g, 0.08, 1.92, 0.55, -5.0, 2.7, 0.22, mats.curtainRed, false);
    addBox(g, 0.16, 1.85, 2.6, 5.67, 2.45, -1.3, mats.windowGlow, false);

    // Golden gate pillars with warm lamps
    for (const gx of [-2.45, 0.75]) {
      addBox(g, 0.62, 1.75, 0.62, gx, 0.98, 5.88, mats.whiteWall);
      addBox(g, 0.72, 0.2, 0.72, gx, 1.9, 5.88, mats.gold, false);
      addBox(g, 0.3, 0.3, 0.3, gx, 2.16, 5.88, mats.porchLight, false);
    }

    // Manicured garden hedges, ornamental cypresses & colorful flowers
    addBox(g, 3.2, 0.64, 0.68, -4.25, 0.46, 5.75, mats.bushGreen, false);
    addBox(g, 0.68, 0.64, 9.4, -5.75, 0.46, 1.1, mats.bushGreen, false);
    for (const [cx, cz] of [[-5.1, 4.5], [-5.1, 1.2], [5.4, 4.6], [5.4, 2.1]]) {
      const cy = new THREE.Mesh(geos.cone6, mats.bushGreen);
      cy.scale.set(0.62, 2.65, 0.62);
      cy.position.set(cx, 1.48, cz);
      cy.castShadow = true;
      g.add(cy);
    }
    for (const [fx, fz, fm] of [
      [-3.55, 4.35, mats.flowerYellow],
      [-3.15, 3.25, mats.flowerPink],
      [1.45, 4.7, mats.flowerYellow],
      [1.8, 3.45, mats.flowerCoral],
    ]) {
      const fl = new THREE.Mesh(geos.sphere6, fm);
      fl.scale.set(0.38, 0.28, 0.38);
      fl.position.set(fx, 0.4, fz);
      g.add(fl);
    }

    return { group: g, wallMat, warmWallMat, labelY: 13.8, pinBaseY: 14.8, bubbleBaseY: 3.6, camDist: 53, camHeight: 24.0 };
  }

  // Tier 3: BURJ KHALIFA (~24m height: roughly half of 47m, still tallest tier above Bangla & well below Bazi Tower)
  const burjFountains = [];
  function buildBurjModel(username) {
    const g = new THREE.Group();
    const wallMat = mats.burjGlass.clone();
    const burjTrimMat = mats.burjSpire.clone();
    perHouseDisposableMats.push(wallMat, burjTrimMat);
    perHouseBurjGlassMats.push(wallMat);

    // Circular marble arrival plaza
    const base = new THREE.Mesh(geos.cylinder8, mats.stonePlinth);
    base.scale.set(5.2, 0.48, 5.2);
    base.position.y = 0.24;
    base.receiveShadow = true;
    g.add(base);

    // Base Burj Fountain in front (+Z)
    const fGroup = new THREE.Group();
    fGroup.position.set(0, 0.48, 3.85);
    const fRim = new THREE.Mesh(geos.cylinder8, mats.whiteWall);
    fRim.scale.set(1.45, 0.24, 1.45);
    fGroup.add(fRim);
    const fPool = new THREE.Mesh(geos.cylinder8, mats.fountainWater);
    fPool.scale.set(1.24, 0.28, 1.24);
    fGroup.add(fPool);
    const fSpout = new THREE.Mesh(geos.cylinder8, mats.fountainWater);
    fSpout.scale.set(0.14, 1.45, 0.14);
    fSpout.position.y = 0.82;
    fGroup.add(fSpout);
    g.add(fGroup);
    burjFountains.push(fSpout);

    // Lobby entrance pavilion with warm glowing window, curtains (parda) & nameplate pedestal
    addBox(g, 2.2, 2.1, 0.2, 0, 1.45, 2.85, mats.windowGlow, false);
    addCurtainsForFrontWindow(g, 0, 1.45, 2.97, 2.2, 2.1, mats.curtainGold);
    const nameplate = createNameplateMesh(username);
    nameplate.scale.set(2.6, 0.58, 0.12);
    nameplate.position.set(0, 1.15, 5.42);
    g.add(nameplate);
    addBox(g, 0.35, 0.9, 0.22, -0.95, 0.65, 5.42, mats.stonePlinth, false);
    addBox(g, 0.35, 0.9, 0.22, 0.95, 0.65, 5.42, mats.stonePlinth, false);

    // Central hexagonal structural core rising 18.2m
    const core = new THREE.Mesh(geos.cylinder8, wallMat);
    core.scale.set(0.84, 18.2, 0.84);
    core.position.y = 9.35;
    core.castShadow = true;
    core.receiveShadow = true;
    g.add(core);

    // 3 Y-shaped spiral-stepped wings (6 staggered setback tiers per wing, ~24m total height)
    const wingSetbacks = [
      [3.2, 6.2, 9.4, 12.6, 15.6, 17.8],
      [4.2, 7.4, 10.7, 13.8, 16.6, 18.8],
      [5.2, 8.6, 12.0, 15.0, 17.6, 19.8],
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
        const wingLen = 2.85 - tIdx * 0.39;
        const wingW = 1.24 - tIdx * 0.15;
        const zCenter = wingLen * 0.5 + 0.32;

        const wingSeg = new THREE.Mesh(geos.cylinder8, wallMat);
        wingSeg.scale.set(wingW * 0.62, segH, wingLen * 0.58);
        wingSeg.position.set(0, prevH + segH / 2, zCenter);
        wingSeg.castShadow = true;
        wingSeg.receiveShadow = true;
        wingGroup.add(wingSeg);

        // Silver/tinted architectural setback terrace cap + sky-balcony glass rails on tiers 1 & 3
        const cap = new THREE.Mesh(geos.cylinder8, burjTrimMat);
        cap.scale.set(wingW * 0.65, 0.16, wingLen * 0.61);
        cap.position.set(0, topH, zCenter);
        wingGroup.add(cap);

        if (tIdx === 1 || tIdx === 3) {
          const rail = new THREE.Mesh(geos.cylinder8, mats.windowGlow);
          rail.scale.set(wingW * 0.62, 0.34, wingLen * 0.58);
          rail.position.set(0, topH + 0.24, zCenter);
          wingGroup.add(rail);
        }
      });

      // Climbing LED light strips running upward along the outer spine of each wing
      for (let b = 0; b < burjBandCount; b++) {
        const yMid = 1.0 + b * 1.75 + 0.65;
        let tIdx = tiers.findIndex((th) => yMid <= th);
        if (tIdx === -1) tIdx = tiers.length - 1;
        const wLen = 2.85 - tIdx * 0.39;
        const zC = wLen * 0.5 + 0.32;
        const outerZ = zC + wLen * 0.58 + 0.1;
        const strip = new THREE.Mesh(geos.unitBox, burjBandMats[b]);
        strip.scale.set(0.18, 1.35, 0.16);
        strip.position.set(0, yMid, outerZ);
        wingGroup.add(strip);
      }
    }

    // Slim telescopic spire (19.8m -> ~24.0m)
    const spire1 = new THREE.Mesh(geos.cylinder8, burjTrimMat);
    spire1.scale.set(0.26, 2.3, 0.26);
    spire1.position.y = 20.95;
    spire1.castShadow = true;
    g.add(spire1);

    const spire2 = new THREE.Mesh(geos.cylinder8, burjTrimMat);
    spire2.scale.set(0.11, 1.7, 0.11);
    spire2.position.y = 22.85;
    g.add(spire2);

    const beacon = new THREE.Mesh(geos.sphere6, mats.porchLight);
    beacon.scale.setScalar(0.22);
    beacon.position.y = 23.82;
    g.add(beacon);

    return { group: g, wallMat, burjTrimMat, labelY: 25.4, pinBaseY: 26.2, bubbleBaseY: 4.35, camDist: 88, camHeight: 37.0 };
  }

  // Highlight Beacon + Big Pink Bouncing Pin + "👋 Main yahan hun" Bubble
  const beaconGroup = new THREE.Group();
  beaconGroup.visible = false;
  scene.add(beaconGroup);

  const ringMat = new THREE.MeshBasicMaterial({
    color: 0xff2e88,
    transparent: true,
    opacity: 0.9,
    side: THREE.DoubleSide,
  });
  const beaconRing = new THREE.Mesh(new THREE.RingGeometry(6.4, 7.4, 36), ringMat);
  beaconRing.rotation.x = -Math.PI / 2;
  beaconRing.position.y = 0.28;
  beaconGroup.add(beaconRing);

  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xffd400,
    transparent: true,
    opacity: 0.16,
    side: THREE.DoubleSide,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const beaconBeam = new THREE.Mesh(new THREE.CylinderGeometry(6.6, 6.6, 26, 24, 1, true), beamMat);
  beaconBeam.position.y = 13;
  beaconGroup.add(beaconBeam);

  // Big glossy Pink 3D Location Pin
  const pinGroup = new THREE.Group();
  pinGroup.userData.isPinkPin = true;
  const pinkPinMat = new THREE.MeshStandardMaterial({
    color: 0xff2e88,
    emissive: 0xd91b6b,
    emissiveIntensity: 0.38,
    roughness: 0.22,
    metalness: 0.12,
  });
  const pinHead = new THREE.Mesh(new THREE.SphereGeometry(1.15, 16, 12), pinkPinMat);
  pinHead.position.y = 1.65;
  pinGroup.add(pinHead);

  const pinCone = new THREE.Mesh(new THREE.ConeGeometry(0.95, 1.9, 16), pinkPinMat);
  pinCone.rotation.x = Math.PI;
  pinCone.position.y = 0.55;
  pinGroup.add(pinCone);

  const pinInnerDot = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 2.38, 16), mats.whiteWall);
  pinInnerDot.rotation.x = Math.PI / 2;
  pinInnerDot.position.y = 1.65;
  pinGroup.add(pinInnerDot);
  beaconGroup.add(pinGroup);

  function createMainYahanHunTexture() {
    const w = 380;
    const h = 112;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');

    const bx = 14;
    const by = 12;
    const bw = w - 28;
    const bh = 74;
    const br = 37;
    ctx.beginPath();
    ctx.moveTo(bx + br, by);
    ctx.arcTo(bx + bw, by, bx + bw, by + bh, br);
    ctx.arcTo(bx + bw, by + bh, bx, by + bh, br);
    ctx.arcTo(bx, by + bh, bx, by, br);
    ctx.arcTo(bx, by, bx + bw, by, br);
    ctx.closePath();
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = '#FF2E88';
    ctx.lineWidth = 6;
    ctx.stroke();

    // Pointer triangle
    ctx.beginPath();
    ctx.moveTo(w / 2 - 14, by + bh - 2);
    ctx.lineTo(w / 2 + 14, by + bh - 2);
    ctx.lineTo(w / 2, by + bh + 18);
    ctx.closePath();
    ctx.fillStyle = '#FFFFFF';
    ctx.fill();
    ctx.strokeStyle = '#FF2E88';
    ctx.lineWidth = 4;
    ctx.stroke();

    ctx.fillStyle = '#11151F';
    ctx.font = '900 32px "Nunito", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('👋 Main yahan hun', w / 2, by + bh / 2 + 1);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  const hereBubbleMat = new THREE.SpriteMaterial({
    map: createMainYahanHunTexture(),
    transparent: true,
    opacity: 0.98,
    depthWrite: false,
  });
  const hereBubbleSprite = new THREE.Sprite(hereBubbleMat);
  hereBubbleSprite.userData.isHereBubble = true;
  hereBubbleSprite.scale.set(6.8, 2.0, 1);
  beaconGroup.add(hereBubbleSprite);

  // Standing resident character waving in front of selected house
  const residentAvatarGroup = new THREE.Group();
  residentAvatarGroup.userData.isStandingResident = true;
  beaconGroup.add(residentAvatarGroup);

  const avatarShadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.58, 14),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false })
  );
  avatarShadow.rotation.x = -Math.PI / 2;
  avatarShadow.position.y = 0.04;
  residentAvatarGroup.add(avatarShadow);

  const avatarStandRing = new THREE.Mesh(
    new THREE.RingGeometry(0.62, 0.86, 18),
    new THREE.MeshBasicMaterial({ color: 0xffd400, transparent: true, opacity: 0.88, side: THREE.DoubleSide, depthWrite: false })
  );
  avatarStandRing.rotation.x = -Math.PI / 2;
  avatarStandRing.position.y = 0.06;
  residentAvatarGroup.add(avatarStandRing);

  const residentBody = new THREE.Group();
  residentAvatarGroup.add(residentBody);

  const avatarShirtMat = new THREE.MeshLambertMaterial({ color: 0xffd400 });
  const avatarSkinMat = new THREE.MeshLambertMaterial({ color: 0xe6b89c });
  const avatarPantsMat = new THREE.MeshLambertMaterial({ color: 0x1e293b });
  const avatarShoeMat = new THREE.MeshLambertMaterial({ color: 0x0f172a });
  const avatarHairMat = new THREE.MeshLambertMaterial({ color: 0x18181b });

  const avHead = new THREE.Mesh(new THREE.SphereGeometry(0.27, 10, 8), avatarSkinMat);
  avHead.position.y = 1.72;
  avHead.castShadow = true;
  residentBody.add(avHead);

  const avCap = new THREE.Mesh(new THREE.SphereGeometry(0.285, 10, 7, 0, Math.PI * 2, 0, Math.PI * 0.55), avatarHairMat);
  avCap.position.y = 1.76;
  residentBody.add(avCap);

  const avVisor = new THREE.Mesh(geos.unitBox, avatarShirtMat);
  avVisor.scale.set(0.32, 0.05, 0.22);
  avVisor.position.set(0, 1.84, 0.24);
  residentBody.add(avVisor);

  const avShades = new THREE.Mesh(geos.unitBox, avatarShoeMat);
  avShades.scale.set(0.38, 0.1, 0.1);
  avShades.position.set(0, 1.73, 0.23);
  residentBody.add(avShades);

  const avTorso = new THREE.Mesh(geos.unitBox, avatarShirtMat);
  avTorso.scale.set(0.54, 0.66, 0.3);
  avTorso.position.y = 1.12;
  avTorso.castShadow = true;
  residentBody.add(avTorso);

  const avLeftArm = new THREE.Mesh(geos.unitBox, avatarShirtMat);
  avLeftArm.scale.set(0.17, 0.52, 0.19);
  avLeftArm.position.set(-0.37, 1.12, 0);
  avLeftArm.rotation.z = -0.14;
  residentBody.add(avLeftArm);

  const waveArmPivot = new THREE.Group();
  waveArmPivot.position.set(0.36, 1.38, 0);
  const avRightSleeve = new THREE.Mesh(geos.unitBox, avatarShirtMat);
  avRightSleeve.scale.set(0.18, 0.28, 0.2);
  avRightSleeve.position.y = -0.14;
  waveArmPivot.add(avRightSleeve);
  const avRightHand = new THREE.Mesh(geos.unitBox, avatarSkinMat);
  avRightHand.scale.set(0.16, 0.32, 0.18);
  avRightHand.position.y = -0.42;
  waveArmPivot.add(avRightHand);
  waveArmPivot.rotation.z = 2.45;
  residentBody.add(waveArmPivot);

  for (const sx of [-0.14, 0.14]) {
    const leg = new THREE.Mesh(geos.unitBox, avatarPantsMat);
    leg.scale.set(0.21, 0.66, 0.23);
    leg.position.set(sx, 0.44, 0);
    leg.castShadow = true;
    residentBody.add(leg);
    const shoe = new THREE.Mesh(geos.unitBox, avatarShoeMat);
    shoe.scale.set(0.22, 0.14, 0.32);
    shoe.position.set(sx, 0.07, 0.04);
    residentBody.add(shoe);
  }

  const activeBeacon = {
    pinBaseY: 10.2,
    bubbleBaseY: 3.3,
    bounceAmp: 0.55,
  };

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

  function applyHouseColorToRecord(record, rawHex) {
    if (!record || !record.wallMat) return null;
    const hex = normalizeHouseColor(rawHex);
    record.customColor = hex;

    if (record.tier === 'burj') {
      if (hex) {
        tmpWallTintCol.set(hex).lerp(tmpWhiteCol, 0.25);
        record.wallMat.color.copy(tmpWallTintCol);
        record.burjTrimMat?.color.set(hex);
      } else {
        record.wallMat.color.setHex(0xb6e0fe);
        record.burjTrimMat?.color.setHex(0xe6ecf3);
      }
      return hex;
    }

    if (record.tier === 'bangla') {
      if (hex) {
        record.wallMat.color.set(hex);
        if (record.warmWallMat) {
          tmpWallTintCol.set(hex).lerp(tmpWhiteCol, 0.28);
          record.warmWallMat.color.copy(tmpWallTintCol);
        }
      } else {
        record.wallMat.color.setHex(0xffffff);
        record.warmWallMat?.color.setHex(0xf5ebd6);
      }
      return hex;
    }

    if (hex) {
      record.wallMat.color.set(hex);
    } else {
      record.wallMat.color.setHex(0xfbf6ec);
    }
    return hex;
  }

  function clearHouses() {
    while (housesRoot.children.length > 0) {
      housesRoot.remove(housesRoot.children[0]);
    }
    for (let i = 0; i < perHouseDisposableMats.length; i++) {
      perHouseDisposableMats[i].dispose?.();
    }
    for (let i = 0; i < perHouseDisposableTextures.length; i++) {
      perHouseDisposableTextures[i].dispose?.();
    }
    perHouseDisposableMats.length = 0;
    perHouseDisposableTextures.length = 0;
    perHouseBurjGlassMats.length = 0;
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
        model = buildBurjModel(entry.username);
      } else if (entry.tier === 'bangla') {
        model = buildBanglaModel(entry.username);
      } else {
        model = buildGharModel(entry.username);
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
        perHouseDisposableMats.push(ringMatNaya);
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
        perHouseDisposableMats.push(spriteMat);
        const sprite = new THREE.Sprite(spriteMat);
        const baseY = entry.tier === 'burj' ? 25.0 : entry.tier === 'bangla' ? 13.3 : 8.9;
        const baseScaleX = entry.tier === 'burj' ? 3.8 : 3.2;
        const baseScaleY = entry.tier === 'burj' ? 1.66 : 1.4;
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
        customColor: null,
        plot: plotInfo.plot,
        neighbourhoodId: plotInfo.neighbourhood,
        neighbourhoodName: nh.name,
        x: plotInfo.x,
        z: plotInfo.z,
        rotY: plotInfo.rotY,
        labelY: model.labelY,
        pinBaseY: model.pinBaseY,
        bubbleBaseY: model.bubbleBaseY,
        camDist: model.camDist,
        camHeight: model.camHeight,
        wallMat: model.wallMat,
        warmWallMat: model.warmWallMat || null,
        burjTrimMat: model.burjTrimMat || null,
        group: model.group,
      };

      const savedHex = loadSavedHouseColor(entry.username);
      if (savedHex) {
        applyHouseColorToRecord(houseRecord, savedHex);
      }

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

  function searchSuggestions(query, limit = 20) {
    const clean = String(query || '').trim().replace(/^@+/, '').toLowerCase();
    if (!clean) return [];
    const matches = [];
    for (let i = 0; i < builtHouses.length; i++) {
      const h = builtHouses[i];
      const idx = h.usernameLower.indexOf(clean);
      if (idx === -1) continue;
      const rank = h.usernameLower === clean ? 0 : idx === 0 ? 1 : 2;
      matches.push({ house: h, rank, idx });
    }
    matches.sort((a, b) => a.rank - b.rank || a.idx - b.idx || a.house.plot - b.house.plot);
    return matches.slice(0, Math.max(1, limit)).map((m) => m.house);
  }

  function setHouseColor(username, colorHex) {
    const saved = saveHouseColor(username, colorHex);
    const target = findByUsername(username);
    if (target) {
      applyHouseColorToRecord(target, saved);
    }
    return { username, color: saved, updated: Boolean(target) };
  }

  function setHighlightedHouse(house) {
    if (!house) {
      beaconGroup.visible = false;
      return;
    }
    beaconGroup.position.set(house.x, 0, house.z);
    beaconGroup.rotation.y = house.rotY || 0;
    beaconBeam.scale.y = house.tier === 'burj' ? 1.35 : 1.0;
    beaconBeam.position.y = 13 * beaconBeam.scale.y;

    const pinScale = house.tier === 'burj' ? 1.25 : house.tier === 'bangla' ? 1.12 : 1.0;
    pinGroup.scale.setScalar(pinScale);
    activeBeacon.pinBaseY = house.pinBaseY ?? (house.tier === 'burj' ? 26.2 : house.tier === 'bangla' ? 14.8 : 10.2);
    activeBeacon.bounceAmp = 0.55;
    pinGroup.position.set(0, activeBeacon.pinBaseY, 0);

    const avatarSpec =
      house.tier === 'burj'
        ? { x: 1.5, z: 6.3, scale: 1.4, bubbleY: 4.35, bubbleW: 9.2, bubbleH: 2.7 }
        : house.tier === 'bangla'
          ? { x: -0.85, z: 6.4, scale: 1.15, bubbleY: 3.6, bubbleW: 7.5, bubbleH: 2.2 }
          : { x: 0, z: 6.35, scale: 1.05, bubbleY: 3.3, bubbleW: 6.8, bubbleH: 2.0 };

    residentAvatarGroup.position.set(avatarSpec.x, 0, avatarSpec.z);
    residentAvatarGroup.scale.setScalar(avatarSpec.scale);
    activeBeacon.bubbleBaseY = house.bubbleBaseY ?? avatarSpec.bubbleY;

    hereBubbleSprite.scale.set(avatarSpec.bubbleW, avatarSpec.bubbleH, 1);
    hereBubbleSprite.position.set(avatarSpec.x, activeBeacon.bubbleBaseY, avatarSpec.z);

    beaconGroup.visible = true;
  }

  const dayWindowCol = new THREE.Color(0x7ec0ee);
  const nightWindowCol = new THREE.Color(0xffe194);

  function update(elapsed, nightMix, eveningMix = 0) {
    const warmLit = Math.min(1, eveningMix * 0.72 + nightMix);
    mats.windowGlow.color.copy(dayWindowCol).lerp(nightWindowCol, warmLit);
    mats.windowGlow.emissiveIntensity = THREE.MathUtils.lerp(0.08, 3.1, warmLit);
    mats.porchLight.emissiveIntensity = THREE.MathUtils.lerp(0.14, 3.25, warmLit);
    const burjEmissive = THREE.MathUtils.lerp(0.06, 2.2, warmLit);
    mats.burjGlass.emissiveIntensity = burjEmissive;
    for (let i = 0; i < perHouseBurjGlassMats.length; i++) {
      perHouseBurjGlassMats[i].emissiveIntensity = burjEmissive;
    }
    mats.burjSpire.emissiveIntensity = THREE.MathUtils.lerp(0.06, 1.35, warmLit);
    mats.fountainWater.emissiveIntensity = THREE.MathUtils.lerp(0.18, 1.25, warmLit);
    mats.gold.emissiveIntensity = THREE.MathUtils.lerp(0.12, 0.52, warmLit);

    // Burj climbing lights running upward at night & warm evening
    for (let i = 0; i < burjBandCount; i++) {
      const wave = Math.sin(elapsed * 4.4 - i * 0.72) * 0.5 + 0.5;
      burjBandMats[i].opacity = warmLit * (0.18 + 0.82 * Math.pow(wave, 2.2));
    }

    // Burj base fountain animation
    for (let i = 0; i < burjFountains.length; i++) {
      burjFountains[i].scale.y = 1.7 + Math.sin(elapsed * 4.4 + i) * 0.42;
    }

    // Highlight beacon pulse + bouncing pink pin + waving resident + "Main yahan hun" bubble
    if (beaconGroup.visible) {
      const s = 1 + Math.sin(elapsed * 4.5) * 0.06;
      beaconRing.scale.set(s, s, 1);
      ringMat.opacity = 0.65 + Math.sin(elapsed * 4.5) * 0.25;
      beamMat.opacity = 0.14 + Math.sin(elapsed * 3.0) * 0.06;

      const bounce = Math.abs(Math.sin(elapsed * 4.2)) * activeBeacon.bounceAmp;
      pinGroup.position.y = activeBeacon.pinBaseY + bounce;
      pinGroup.rotation.y = elapsed * 1.35;

      residentBody.position.y = Math.abs(Math.sin(elapsed * 3.2)) * 0.06;
      waveArmPivot.rotation.z = 2.45 + Math.sin(elapsed * 7.2) * 0.38;
      hereBubbleSprite.position.y = activeBeacon.bubbleBaseY + Math.sin(elapsed * 3.8) * 0.14;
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
    searchSuggestions,
    setHighlightedHouse,
    setHouseColor,
    update,
    materials: mats,
    getHouses: () => builtHouses,
    getHitMeshes: () => hitMeshes,
    getBeaconGroup: () => beaconGroup,
  };
}
