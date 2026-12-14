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
    target: { x: 0, y: 14, z: -82 },
    position: { x: 44, y: 40, z: -20 },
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
  overview: {
    label: 'Poora Sheher',
    target: { x: 0, y: 8, z: 8 },
    position: { x: -245, y: 208, z: 265 },
  },
};

// Dedicated parks across the four neighbourhoods (14 parks)
export const PARK_BLOCKS = [
  // 4 signature central neighbourhood parks with fountains & gazebos
  { xMin: -122, xMax: -92, zMin: -122, zMax: -88, neighbourhood: 'paheli', hasFountain: true, hasGazebo: true },
  { xMin: 92, xMax: 122, zMin: -122, zMax: -88, neighbourhood: 'case', hasFountain: true, hasGazebo: true },
  { xMin: -122, xMax: -92, zMin: 114, zMax: 142, neighbourhood: 'hisaab', hasFountain: true, hasGazebo: true },
  { xMin: 92, xMax: 122, zMin: 114, zMax: 142, neighbourhood: 'kahani', hasFountain: true, hasGazebo: true },
  // Inner boulevard parks with gazebos
  { xMin: -80, xMax: -50, zMin: -76, zMax: -40, neighbourhood: 'paheli', hasFountain: false, hasGazebo: true },
  { xMin: 50, xMax: 80, zMin: -76, zMax: -40, neighbourhood: 'case', hasFountain: false, hasGazebo: true },
  { xMin: -80, xMax: -50, zMin: 72, zMax: 102, neighbourhood: 'hisaab', hasFountain: false, hasGazebo: true },
  { xMin: 50, xMax: 80, zMin: 72, zMax: 102, neighbourhood: 'kahani', hasFountain: false, hasGazebo: true },
  // Waterfront & outer district parks
  { xMin: -164, xMax: -134, zMin: 6, zMax: 24, neighbourhood: 'paheli', hasFountain: false, hasGazebo: false },
  { xMin: 134, xMax: 164, zMin: 6, zMax: 24, neighbourhood: 'case', hasFountain: false, hasGazebo: false },
  { xMin: -206, xMax: -176, zMin: -164, zMax: -134, neighbourhood: 'paheli', hasFountain: false, hasGazebo: false },
  { xMin: 176, xMax: 206, zMin: -164, zMax: -134, neighbourhood: 'case', hasFountain: false, hasGazebo: false },
  { xMin: -206, xMax: -176, zMin: 194, zMax: 224, neighbourhood: 'hisaab', hasFountain: false, hasGazebo: false },
  { xMin: 176, xMax: 206, zMin: 194, zMax: 224, neighbourhood: 'kahani', hasFountain: false, hasGazebo: false },
];

// Downtown commercial glass skyscrapers (inside x: -38..38, z: -122..-42)
export const DOWNTOWN_BUILDINGS = [
  { x: -25, z: -106, w: 15, d: 15, h: 46, style: 'glassBlue', tiers: 3 },
  { x: 25, z: -106, w: 15, d: 15, h: 52, style: 'glassDark', tiers: 3 },
  { x: -26, z: -82, w: 14, d: 16, h: 38, style: 'glassSilver', tiers: 2 },
  { x: 26, z: -82, w: 14, d: 16, h: 41, style: 'glassBlue', tiers: 2 },
  { x: -25, z: -56, w: 15, d: 15, h: 34, style: 'glassDark', tiers: 2 },
  { x: 25, z: -56, w: 15, d: 15, h: 32, style: 'glassSilver', tiers: 2 },
  { x: 0, z: -110, w: 18, d: 14, h: 58, style: 'glassGold', tiers: 3 },
];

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
