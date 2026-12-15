// Deterministic city grid layout, roads, river, bridges, neighbourhoods, traffic graph, and fixed plot slots.

export const CITY_HALF_SIZE = 294;
export const ROAD_WIDTH = 12.4; // 9.2m asphalt + 1.6m raised sidewalk each side
export const ASPHALT_HALF_W = 4.6;
export const LANE_OFFSET = 2.25;
export const SIDEWALK_OFFSET = 5.45;
export const RIVER_Z_MIN = 38;
export const RIVER_Z_MAX = 58;
export const RIVER_Z_CENTER = 48;

export const NS_ROADS = [-254, -212, -170, -128, -86, -44, 0, 44, 86, 128, 170, 212, 254];
export const EW_ROADS = [-254, -212, -170, -128, -82, -34, 0, 30, 66, 108, 148, 188, 230, 272];
export const BRIDGE_X_CENTERS = [-170, -86, 0, 86, 170];

export const BAZI_TOWER_RADIUS = 14.5;
export const ROUNDABOUT_RADIUS = 19.6;

export const NEIGHBOURHOODS = {
  paheli: {
    id: 'paheli',
    name: 'Paheli Mohalla',
    accent: 0xfb7185,
    accentHex: '#FB7185',
    curbTint: 0xe68a98,
    center: { x: -107, y: 0, z: -105 },
  },
  case: {
    id: 'case',
    name: 'Case Colony',
    accent: 0x2dd4bf,
    accentHex: '#2DD4BF',
    curbTint: 0x67b8ae,
    center: { x: 107, y: 0, z: -105 },
  },
  hisaab: {
    id: 'hisaab',
    name: 'Hisaab Heights',
    accent: 0x34d399,
    accentHex: '#34D399',
    curbTint: 0x68bf96,
    center: { x: -107, y: 0, z: 128 },
  },
  kahani: {
    id: 'kahani',
    name: 'Kahani Chowk',
    accent: 0xfbbf24,
    accentHex: '#FBBF24',
    curbTint: 0xd9af5b,
    center: { x: 107, y: 0, z: 128 },
  },
};

export const DESTINATIONS = {
  'bazi-tower': {
    label: 'Bazi Tower',
    target: { x: 0, y: 22, z: 0 },
    position: { x: 48, y: 40, z: 56 },
  },
  downtown: {
    label: 'Downtown',
    target: { x: 0, y: 3, z: -82 },
    position: { x: 32, y: 24, z: -48 },
  },
  paheli: {
    label: 'Paheli Mohalla',
    target: { x: -107, y: 2, z: -105 },
    position: { x: -162, y: 54, z: -48 },
  },
  case: {
    label: 'Case Colony',
    target: { x: 107, y: 2, z: -105 },
    position: { x: 162, y: 54, z: -48 },
  },
  hisaab: {
    label: 'Hisaab Heights',
    target: { x: -107, y: 2, z: 128 },
    position: { x: -162, y: 54, z: 184 },
  },
  kahani: {
    label: 'Kahani Chowk',
    target: { x: 107, y: 2, z: 128 },
    position: { x: 162, y: 54, z: 184 },
  },
  'paheli-chowk': {
    label: 'Paheli Chowk',
    target: { x: -107, y: 3, z: -105 },
    position: { x: -135, y: 20, z: -76 },
  },
  'case-thana': {
    label: 'Case Thana',
    target: { x: 107, y: 4, z: -105 },
    position: { x: 136, y: 22, z: -76 },
  },
  'hisaab-bank': {
    label: 'Hisaab Bank',
    target: { x: -107, y: 5, z: 128 },
    position: { x: -136, y: 22, z: 158 },
  },
  'bazi-park': {
    label: 'Bazi Park',
    target: { x: 107, y: 3, z: 128 },
    position: { x: 136, y: 20, z: 158 },
  },
  'chai-nukkad': {
    label: 'Chai Nukkad',
    target: { x: -56, y: 3, z: -48 },
    position: { x: -33, y: 15, z: -26 },
  },
  'metro-station': {
    label: 'Bazi Nagar Metro',
    target: { x: -91, y: 6, z: -105 },
    position: { x: -64, y: 21, z: -82 },
  },
  'city-gate': {
    label: 'City Gate',
    target: { x: 0, y: 5.5, z: 73 },
    position: { x: 18, y: 15, z: 100 },
  },
  overview: {
    label: 'Poora Sheher',
    target: { x: 0, y: 8, z: 8 },
    position: { x: -245, y: 208, z: 265 },
  },
};

// Owner-approved signature places replacing generic park gazebos/spots
export const PLACES = [
  {
    id: 'paheli-chowk',
    nameHi: 'पहेली चौक',
    nameEn: 'Paheli Chowk',
    x: -107,
    z: -105,
    neighbourhood: 'paheli',
    description: 'Chamakdar "?" fountain aur DimagBazi paheli boards.',
  },
  {
    id: 'case-thana',
    nameHi: 'केस थाना',
    nameEn: 'Case Thana',
    x: 107,
    z: -105,
    neighbourhood: 'case',
    description: 'Bazi Nagar Police Station aur Top Jasoos board.',
  },
  {
    id: 'hisaab-bank',
    nameHi: 'हिसाब बैंक',
    nameEn: 'Hisaab Bank',
    x: -107,
    z: 128,
    neighbourhood: 'hisaab',
    description: 'Calculator facade bank aur Saptahik Hisaab sawal board.',
  },
  {
    id: 'bazi-park',
    nameHi: 'बाज़ी पार्क',
    nameEn: 'Bazi Park',
    x: 107,
    z: 128,
    neighbourhood: 'kahani',
    description: 'Jhoole, talab (pond) aur "BAZI NAGAR" selfie board.',
  },
  {
    id: 'chai-nukkad',
    nameHi: 'चाय दुकान नुक्कड़',
    nameEn: 'Chai Dukaan Nukkad',
    x: -55,
    z: -47,
    neighbourhood: 'paheli',
    description: 'Nukkad ki garma-garam adrak chai, samosa aur baithak.',
  },
];

// Dedicated blocks (5 signature places + outer natural green lawns, zero generic gazebos)
export const PARK_BLOCKS = [
  { xMin: -122, xMax: -92, zMin: -122, zMax: -88, neighbourhood: 'paheli', placeId: 'paheli-chowk' },
  { xMin: 92, xMax: 122, zMin: -122, zMax: -88, neighbourhood: 'case', placeId: 'case-thana' },
  { xMin: -122, xMax: -92, zMin: 114, zMax: 142, neighbourhood: 'hisaab', placeId: 'hisaab-bank' },
  { xMin: 92, xMax: 122, zMin: 114, zMax: 142, neighbourhood: 'kahani', placeId: 'bazi-park' },
  { xMin: -80, xMax: -50, zMin: -76, zMax: -40, neighbourhood: 'paheli', placeId: 'chai-nukkad' },
  { xMin: 50, xMax: 80, zMin: -76, zMax: -40, neighbourhood: 'case' },
  { xMin: -80, xMax: -50, zMin: 72, zMax: 102, neighbourhood: 'hisaab' },
  { xMin: 50, xMax: 80, zMin: 72, zMax: 102, neighbourhood: 'kahani' },
  { xMin: -164, xMax: -134, zMin: 6, zMax: 24, neighbourhood: 'paheli' },
  { xMin: 134, xMax: 164, zMin: 6, zMax: 24, neighbourhood: 'case' },
  { xMin: -206, xMax: -176, zMin: -164, zMax: -134, neighbourhood: 'paheli' },
  { xMin: 176, xMax: 206, zMin: -164, zMax: -134, neighbourhood: 'case' },
  { xMin: -206, xMax: -176, zMin: 194, zMax: 224, neighbourhood: 'hisaab' },
  { xMin: 176, xMax: 206, zMin: 194, zMax: 224, neighbourhood: 'kahani' },
];

// Elevated Metro Loop (strictly aligned over avenue centerlines x = +-86, z = -128..148)
export const METRO_TRACK_Y = 9.0;
export const METRO_LOOP_BOUNDS = {
  xMin: -86,
  xMax: 86,
  zMin: -128,
  zMax: 148,
  cornerR: 6.4,
};

const M_R = METRO_LOOP_BOUNDS.cornerR;
const M_X0 = METRO_LOOP_BOUNDS.xMin;
const M_X1 = METRO_LOOP_BOUNDS.xMax;
const M_Z0 = METRO_LOOP_BOUNDS.zMin;
const M_Z1 = METRO_LOOP_BOUNDS.zMax;
const M_WEST_LEN = (M_Z1 - M_R) - (M_Z0 + M_R); // 263.2m
const M_NORTH_LEN = (M_X1 - M_R) - (M_X0 + M_R); // 159.2m
const M_ARC_LEN = (Math.PI * M_R) / 2;

export const METRO_LOOP_LENGTH = 2 * M_WEST_LEN + 2 * M_NORTH_LEN + 4 * M_ARC_LEN;

export function evalMetroLoopAt(rawS) {
  const s = ((Number.isFinite(rawS) ? rawS : 0) % METRO_LOOP_LENGTH + METRO_LOOP_LENGTH) % METRO_LOOP_LENGTH;
  let d = s;

  // 0. West straight (x = -86, heading North -Z)
  if (d < M_WEST_LEN) {
    return { s, x: M_X0, z: (M_Z1 - M_R) - d, yaw: Math.PI };
  }
  d -= M_WEST_LEN;

  // 1. NW corner arc
  if (d < M_ARC_LEN) {
    const ang = Math.PI + d / M_R;
    const x = (M_X0 + M_R) + Math.cos(ang) * M_R;
    const z = (M_Z0 + M_R) + Math.sin(ang) * M_R;
    return { s, x, z, yaw: Math.atan2(-Math.sin(ang), Math.cos(ang)) };
  }
  d -= M_ARC_LEN;

  // 2. North straight (z = -128, heading East +X)
  if (d < M_NORTH_LEN) {
    return { s, x: (M_X0 + M_R) + d, z: M_Z0, yaw: Math.PI / 2 };
  }
  d -= M_NORTH_LEN;

  // 3. NE corner arc
  if (d < M_ARC_LEN) {
    const ang = -Math.PI / 2 + d / M_R;
    const x = (M_X1 - M_R) + Math.cos(ang) * M_R;
    const z = (M_Z0 + M_R) + Math.sin(ang) * M_R;
    return { s, x, z, yaw: Math.atan2(-Math.sin(ang), Math.cos(ang)) };
  }
  d -= M_ARC_LEN;

  // 4. East straight (x = +86, heading South +Z)
  if (d < M_WEST_LEN) {
    return { s, x: M_X1, z: (M_Z0 + M_R) + d, yaw: 0 };
  }
  d -= M_WEST_LEN;

  // 5. SE corner arc
  if (d < M_ARC_LEN) {
    const ang = d / M_R;
    const x = (M_X1 - M_R) + Math.cos(ang) * M_R;
    const z = (M_Z1 - M_R) + Math.sin(ang) * M_R;
    return { s, x, z, yaw: Math.atan2(-Math.sin(ang), Math.cos(ang)) };
  }
  d -= M_ARC_LEN;

  // 6. South straight (z = +148, heading West -X)
  if (d < M_NORTH_LEN) {
    return { s, x: (M_X1 - M_R) - d, z: M_Z1, yaw: -Math.PI / 2 };
  }
  d -= M_NORTH_LEN;

  // 7. SW corner arc
  const ang = Math.PI / 2 + d / M_R;
  const x = (M_X0 + M_R) + Math.cos(ang) * M_R;
  const z = (M_Z1 - M_R) + Math.sin(ang) * M_R;
  return { s, x, z, yaw: Math.atan2(-Math.sin(ang), Math.cos(ang)) };
}

export const METRO_STATIONS = [
  {
    id: 'paheli-chowk',
    nameHi: 'पहेली चौक',
    nameEn: 'Paheli Chowk',
    x: -86,
    z: -105,
    sideSign: -1,
    yaw: Math.PI,
    s: (M_Z1 - M_R) - (-105),
    kioskX: -94.6,
    kioskZ: -101.2,
    exitX: -96.5,
    exitZ: -105,
  },
  {
    id: 'case-thana',
    nameHi: 'केस थाना',
    nameEn: 'Case Thana',
    x: 86,
    z: -105,
    sideSign: 1,
    yaw: 0,
    s: M_WEST_LEN + M_ARC_LEN + M_NORTH_LEN + M_ARC_LEN + (-105 - (M_Z0 + M_R)),
    kioskX: 94.6,
    kioskZ: -108.8,
    exitX: 96.5,
    exitZ: -105,
  },
  {
    id: 'bazi-park',
    nameHi: 'बाज़ी पार्क',
    nameEn: 'Bazi Park',
    x: 86,
    z: 128,
    sideSign: 1,
    yaw: 0,
    s: M_WEST_LEN + M_ARC_LEN + M_NORTH_LEN + M_ARC_LEN + (128 - (M_Z0 + M_R)),
    kioskX: 94.6,
    kioskZ: 124.2,
    exitX: 96.5,
    exitZ: 128,
  },
  {
    id: 'hisaab-bank',
    nameHi: 'हिसाब बैंक',
    nameEn: 'Hisaab Bank',
    x: -86,
    z: 128,
    sideSign: -1,
    yaw: Math.PI,
    s: (M_Z1 - M_R) - 128,
    kioskX: -94.6,
    kioskZ: 131.8,
    exitX: -96.5,
    exitZ: 128,
  },
];

// ATM Booths near all 4 Metro stations + Paheli Chowk + Chai Nukkad
export const ATM_BOOTHS = [
  { id: 'atm-paheli-station', label: 'Paheli Chowk Metro ATM', x: -94.4, z: -96.2, rotY: Math.PI / 2 },
  { id: 'atm-paheli-chowk', label: 'Paheli Chowk ATM', x: -116.5, z: -94.2, rotY: 0 },
  { id: 'atm-case-station', label: 'Case Thana Metro ATM', x: 94.4, z: -96.2, rotY: -Math.PI / 2 },
  { id: 'atm-bazi-park', label: 'Bazi Park Metro ATM', x: 94.4, z: 118.5, rotY: -Math.PI / 2 },
  { id: 'atm-hisaab-bank', label: 'Hisaab Bank Metro ATM', x: -94.4, z: 118.5, rotY: Math.PI / 2 },
  { id: 'atm-chai-nukkad', label: 'Chai Nukkad ATM', x: -51.8, z: -61.5, rotY: Math.PI / 2 },
];

// Grand City Gate (at central avenue south of Grand Cable Bridge)
export const CITY_GATE = {
  id: 'city-gate',
  nameHi: 'बाज़ी नगर गेट',
  nameEn: 'Bazi Nagar City Gate',
  x: 0,
  z: 73,
  pillarLeftX: -6.9,
  pillarRightX: 6.9,
};

// Daily Khazana Hunt spots (public plazas/parks/promenades — clear of roads, river, plots & colliders)
export const KHAZANA_SPOTS = [
  { id: 'kh-paheli-park', x: 58, z: -50, area: 'Case Colony Park' },
  { id: 'kh-hisaab-lawn', x: -72, z: 80, area: 'Hisaab Heights Park' },
  { id: 'kh-kahani-lawn', x: 72, z: 80, area: 'Kahani Chowk Park' },
  { id: 'kh-west-park', x: -156, z: 15, area: 'Paheli River Park' },
  { id: 'kh-east-park', x: 156, z: 15, area: 'Case River Park' },
  { id: 'kh-nw-park', x: -198, z: -156, area: 'Paheli Outer Park' },
  { id: 'kh-ne-park', x: 198, z: -156, area: 'Case Outer Park' },
  { id: 'kh-sw-park', x: -198, z: 216, area: 'Hisaab Outer Park' },
  { id: 'kh-se-park', x: 198, z: 216, area: 'Kahani Outer Park' },
  { id: 'kh-dt-sw', x: -28, z: -56, area: 'Downtown Plaza' },
  { id: 'kh-dt-ne', x: 28, z: -108, area: 'Downtown Plaza' },
  { id: 'kh-paheli-corner', x: -118, z: -118, area: 'Paheli Chowk' },
  { id: 'kh-case-corner', x: 118, z: -94, area: 'Case Thana' },
  { id: 'kh-hisaab-corner', x: -98, z: 138, area: 'Hisaab Bank' },
  { id: 'kh-bazi-corner', x: 118, z: 120, area: 'Bazi Park' },
  { id: 'kh-chai-corner', x: -74, z: -46, area: 'Chai Nukkad' },
];

export function hashDateString(dateStr) {
  const s = String(dateStr || '');
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function getDailyKhazanaSpot(dateStr) {
  const idx = hashDateString(dateStr) % KHAZANA_SPOTS.length;
  return KHAZANA_SPOTS[idx];
}

// Solid collision footprints inside places (leaves walking paths & boards accessible)
export const PLACE_COLLIDERS = [
  { x: -107, z: -105, hw: 5.4, hd: 5.4 },   // Paheli Chowk "?" Fountain
  { x: 109.5, z: -108.5, hw: 5.8, hd: 4.5 }, // Case Thana Station Building
  { x: -109.5, z: 131.5, hw: 5.6, hd: 4.2 }, // Hisaab Bank Calculator Building
  { x: 109.5, z: 131.5, hw: 4.5, hd: 3.4 },  // Bazi Park Pond
  { x: -55.2, z: -46.8, hw: 3.1, hd: 2.2 },  // Chai Dukaan Stall
  { x: -6.9, z: 73, hw: 0.9, hd: 0.9 },      // City Gate Left Pillar
  { x: 6.9, z: 73, hw: 0.9, hd: 0.9 },       // City Gate Right Pillar
];

// Only standalone building in the city is the central Bazi Tower (no decorative/background buildings)
export const DOWNTOWN_BUILDINGS = [];

export function getNeighbourhoodId(x, z) {
  if (z < RIVER_Z_CENTER) {
    return x < 0 ? 'paheli' : 'case';
  }
  return x < 0 ? 'hisaab' : 'kahani';
}

function generateAllPlots() {
  const rawByQuadrant = {
    paheli: [],
    case: [],
    hisaab: [],
    kahani: [],
  };

  const isReserved = (cx, cz) => {
    if (Math.hypot(cx, cz) < 33) return true;
    if (Math.abs(cx) <= 41 && cz >= -124 && cz <= -38) return true;
    if (cz >= 26 && cz <= 68) return true;
    for (const p of PARK_BLOCKS) {
      if (cx >= p.xMin && cx <= p.xMax && cz >= p.zMin && cz <= p.zMax) return true;
    }
    return false;
  };

  const addPlot = (x, z, rotY) => {
    if (isReserved(x, z)) return;
    const nh = getNeighbourhoodId(x, z);
    const distFromCenter = Math.hypot(x, z);
    rawByQuadrant[nh].push({ x, z, rotY, neighbourhood: nh, distFromCenter });
  };

  const xPairs = [
    { left: -248, right: -218 },
    { left: -206, right: -176 },
    { left: -164, right: -134 },
    { left: -122, right: -92 },
    { left: -80, right: -50 },
    { left: -38, right: -8 },
    { left: 8, right: 38 },
    { left: 50, right: 80 },
    { left: 92, right: 122 },
    { left: 134, right: 164 },
    { left: 176, right: 206 },
    { left: 218, right: 248 },
  ];

  const zRows = [
    { z: -241 },
    { z: -225 },
    { z: -199 },
    { z: -183 },
    { z: -157 },
    { z: -141 },
    { z: -115 },
    { z: -95 },
    { z: -69 },
    { z: -47 },
    { z: -17 },
    { z: 15 },
    { z: 79 },
    { z: 95 },
    { z: 121 },
    { z: 135 },
    { z: 161 },
    { z: 175 },
    { z: 201 },
    { z: 217 },
    { z: 243 },
    { z: 259 },
  ];

  for (const xp of xPairs) {
    const westX = xp.left + 7;
    const eastX = xp.right - 7;
    for (const zr of zRows) {
      addPlot(westX, zr.z, -Math.PI / 2);
      addPlot(eastX, zr.z, Math.PI / 2);
    }
  }

  for (const key of Object.keys(rawByQuadrant)) {
    rawByQuadrant[key].sort((a, b) => a.distFromCenter - b.distFromCenter || a.z - b.z || a.x - b.x);
  }

  const ordered = [];
  const orderKeys = ['paheli', 'case', 'hisaab', 'kahani'];
  const maxLen = Math.max(...orderKeys.map((k) => rawByQuadrant[k].length));
  for (let i = 0; i < maxLen; i++) {
    for (const k of orderKeys) {
      if (rawByQuadrant[k][i]) {
        const p = rawByQuadrant[k][i];
        ordered.push({
          plot: ordered.length + 1,
          x: p.x,
          z: p.z,
          rotY: p.rotY,
          neighbourhood: p.neighbourhood,
        });
      }
    }
  }

  return ordered;
}

export const PLOTS = generateAllPlots();

export function getPlotByNumber(plotNum) {
  const n = Number(plotNum);
  if (Number.isInteger(n) && n >= 1 && n <= PLOTS.length) {
    return PLOTS[n - 1];
  }
  const safeN = Math.max(1, Math.floor(Number.isFinite(n) ? n : 1));
  const idx = safeN - PLOTS.length - 1;
  const angle = idx * 0.24;
  const radius = 274 + Math.floor(idx / 26) * 16;
  const x = Math.cos(angle) * radius;
  const z = Math.sin(angle) * radius;
  return {
    plot: safeN,
    x,
    z,
    rotY: Math.atan2(-x, -z),
    neighbourhood: getNeighbourhoodId(x, z),
    isOverflow: true,
  };
}

export function resolveCityCollision(x, z, radius = 0.8) {
  let nx = Math.max(-CITY_HALF_SIZE + 5, Math.min(CITY_HALF_SIZE - 5, x));
  let nz = Math.max(-CITY_HALF_SIZE + 5, Math.min(CITY_HALF_SIZE - 5, z));

  if (nz > RIVER_Z_MIN - radius && nz < RIVER_Z_MAX + radius) {
    let onBridge = false;
    for (const bx of BRIDGE_X_CENTERS) {
      if (Math.abs(nx - bx) < 5.4 - radius * 0.4) {
        onBridge = true;
        break;
      }
    }
    if (!onBridge) {
      if (nz < RIVER_Z_CENTER) {
        nz = RIVER_Z_MIN - radius;
      } else {
        nz = RIVER_Z_MAX + radius;
      }
    }
  }

  const baziDist = Math.hypot(nx, nz);
  const baziMin = BAZI_TOWER_RADIUS + radius;
  if (baziDist < baziMin && baziDist > 0.0001) {
    const scale = baziMin / baziDist;
    nx *= scale;
    nz *= scale;
  }

  for (const b of DOWNTOWN_BUILDINGS) {
    const hw = b.w / 2 + radius;
    const hd = b.d / 2 + radius;
    const dx = nx - b.x;
    const dz = nz - b.z;
    if (Math.abs(dx) < hw && Math.abs(dz) < hd) {
      const penX = hw - Math.abs(dx);
      const penZ = hd - Math.abs(dz);
      if (penX < penZ) {
        nx = b.x + (dx >= 0 ? hw : -hw);
      } else {
        nz = b.z + (dz >= 0 ? hd : -hd);
      }
    }
  }

  for (const c of PLACE_COLLIDERS) {
    const hw = c.hw + radius;
    const hd = c.hd + radius;
    const dx = nx - c.x;
    const dz = nz - c.z;
    if (Math.abs(dx) < hw && Math.abs(dz) < hd) {
      const penX = hw - Math.abs(dx);
      const penZ = hd - Math.abs(dz);
      if (penX < penZ) {
        nx = c.x + (dx >= 0 ? hw : -hw);
      } else {
        nz = c.z + (dz >= 0 ? hd : -hd);
      }
    }
  }

  return { x: nx, z: nz };
}

export function getGroundHeightAt(x, z) {
  if (z >= RIVER_Z_MIN - 5 && z <= RIVER_Z_MAX + 5) {
    for (const bx of BRIDGE_X_CENTERS) {
      if (Math.abs(x - bx) <= 6.2) {
        const t = (z - (RIVER_Z_MIN - 5)) / (RIVER_Z_MAX - RIVER_Z_MIN + 10);
        return Math.sin(Math.max(0, Math.min(1, t)) * Math.PI) * (bx === 0 ? 2.8 : 1.5);
      }
    }
  }
  return 0;
}

// =====================================================================
// ROAD GRAPH FOR TRAFFIC, ZEBRA CROSSINGS & TRAFFIC SIGNALS
// =====================================================================
export function buildRoadGraph() {
  const nodes = [];
  const nodeMap = new Map();
  const edges = [];

  function addNode(id, x, z, isRoundabout = false, isIntersection = true) {
    const node = { id, x, z, isRoundabout, isIntersection, outEdges: [], hasSignal: false };
    nodes.push(node);
    nodeMap.set(id, node);
    return node;
  }

  function addDirectedEdge(fromId, toId, kind = 'straight') {
    const a = nodeMap.get(fromId);
    const b = nodeMap.get(toId);
    if (!a || !b) return;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const length = kind === 'arc' ? (Math.PI * ROUNDABOUT_RADIUS) / 2 : Math.hypot(dx, dz);
    const edge = {
      id: `${fromId}->${toId}`,
      from: a,
      to: b,
      kind,
      length,
      axis: Math.abs(dx) > Math.abs(dz) ? 'EW' : 'NS',
      dirX: length > 0 ? dx / Math.hypot(dx, dz) : 0,
      dirZ: length > 0 ? dz / Math.hypot(dx, dz) : 0,
    };
    edges.push(edge);
    a.outEdges.push(edge);
  }

  function addTwoWay(idA, idB) {
    addDirectedEdge(idA, idB, 'straight');
    addDirectedEdge(idB, idA, 'straight');
  }

  const gridId = (ix, iz) => `g_${ix}_${iz}`;
  const isBlockedGrid = (rx, rz) => {
    if (rx === 0 && rz === 0) return true;
    if (rx === 0 && rz === -82) return true;
    return false;
  };

  for (let ix = 0; ix < NS_ROADS.length; ix++) {
    for (let iz = 0; iz < EW_ROADS.length; iz++) {
      const rx = NS_ROADS[ix];
      const rz = EW_ROADS[iz];
      if (isBlockedGrid(rx, rz)) continue;
      const n = addNode(gridId(ix, iz), rx, rz, false, true);
      const isInner = ix >= 1 && ix <= NS_ROADS.length - 2 && iz >= 1 && iz <= EW_ROADS.length - 2;
      if (isInner && (ix + iz) % 2 === 0) {
        n.hasSignal = true;
      }
    }
  }

  // Roundabout ring nodes around (0, 0) at radius ROUNDABOUT_RADIUS
  addNode('rb_N', 0, -ROUNDABOUT_RADIUS, true, false);
  addNode('rb_W', -ROUNDABOUT_RADIUS, 0, true, false);
  addNode('rb_S', 0, ROUNDABOUT_RADIUS, true, false);
  addNode('rb_E', ROUNDABOUT_RADIUS, 0, true, false);

  // Counterclockwise 1-way roundabout ring
  addDirectedEdge('rb_N', 'rb_W', 'arc');
  addDirectedEdge('rb_W', 'rb_S', 'arc');
  addDirectedEdge('rb_S', 'rb_E', 'arc');
  addDirectedEdge('rb_E', 'rb_N', 'arc');

  // Connect adjacent EW road segments
  for (let iz = 0; iz < EW_ROADS.length; iz++) {
    const rz = EW_ROADS[iz];
    for (let ix = 0; ix < NS_ROADS.length - 1; ix++) {
      const rxA = NS_ROADS[ix];
      const rxB = NS_ROADS[ix + 1];
      if (rz === -82 && rxA >= -44 && rxB <= 44) continue;
      if (rz === 0 && rxA === -44 && rxB === 0) {
        addTwoWay(gridId(ix, iz), 'rb_W');
        continue;
      }
      if (rz === 0 && rxA === 0 && rxB === 44) {
        addTwoWay('rb_E', gridId(ix + 1, iz));
        continue;
      }
      addTwoWay(gridId(ix, iz), gridId(ix + 1, iz));
    }
  }

  // Connect adjacent NS road segments
  for (let ix = 0; ix < NS_ROADS.length; ix++) {
    const rx = NS_ROADS[ix];
    for (let iz = 0; iz < EW_ROADS.length - 1; iz++) {
      const rzA = EW_ROADS[iz];
      const rzB = EW_ROADS[iz + 1];
      if (rzA === 30 && rzB === 66 && !BRIDGE_X_CENTERS.includes(rx)) {
        continue;
      }
      if (rx === 0 && rzA >= -128 && rzB <= -34) continue;
      if (rx === 0 && rzA === -34 && rzB === 0) {
        addTwoWay(gridId(ix, iz), 'rb_N');
        continue;
      }
      if (rx === 0 && rzA === 0 && rzB === 30) {
        addTwoWay('rb_S', gridId(ix, iz + 1));
        continue;
      }
      addTwoWay(gridId(ix, iz), gridId(ix, iz + 1));
    }
  }

  return { nodes, nodeMap, edges };
}
