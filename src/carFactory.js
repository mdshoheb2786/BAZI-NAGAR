import * as THREE from '../lib/three.min.js';

/**
 * Generates a lightweight procedural studio+sky equirectangular reflection texture
 * so clearcoat car paint, tinted glass canopies, and brushed alloys gleam at 60fps.
 */
export function createCarEnvTexture() {
  const w = 128;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // Upper sky dome + crisp studio specular reflection bands
  const skyGrad = ctx.createLinearGradient(0, 0, 0, h * 0.54);
  skyGrad.addColorStop(0.0, '#1e4fa3');
  skyGrad.addColorStop(0.35, '#68b5ff');
  skyGrad.addColorStop(0.72, '#cfe9ff');
  skyGrad.addColorStop(1.0, '#fff7e2');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, Math.ceil(h * 0.54));

  // Crisp studio softbox highlight strips for automotive clearcoat sheen
  ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
  ctx.fillRect(10, 9, 44, 4);
  ctx.fillRect(72, 12, 46, 3);
  ctx.fillStyle = 'rgba(255, 248, 220, 0.65)';
  ctx.fillRect(24, 21, 80, 3);

  // Lower asphalt/ground bounce
  const gndGrad = ctx.createLinearGradient(0, h * 0.54, 0, h);
  gndGrad.addColorStop(0.0, '#4a5568');
  gndGrad.addColorStop(0.3, '#252d3d');
  gndGrad.addColorStop(1.0, '#0c101a');
  ctx.fillStyle = gndGrad;
  ctx.fillRect(0, Math.floor(h * 0.54), w, Math.ceil(h * 0.46));

  const tex = new THREE.CanvasTexture(canvas);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Merges an array of BufferGeometries into a single non-indexed BufferGeometry
 * preserving position and normal attributes for low draw-call instancing.
 */
export function mergeBufferGeometries(geometries) {
  const normalized = [];
  let totalVerts = 0;

  for (let i = 0; i < geometries.length; i++) {
    const src = geometries[i];
    const g = src.index ? src.toNonIndexed() : src.clone();
    if (!g.attributes.normal) {
      g.computeVertexNormals();
    }
    totalVerts += g.attributes.position.count;
    normalized.push(g);
  }

  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);

  let offset = 0;
  for (let i = 0; i < normalized.length; i++) {
    const g = normalized[i];
    const pos = g.attributes.position.array;
    const norm = g.attributes.normal.array;
    positions.set(pos, offset);
    normals.set(norm, offset);
    offset += pos.length;
    g.dispose();
  }

  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  merged.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  merged.computeBoundingSphere();
  return merged;
}

function makeBox(w, h, d, x, y, z, rx = 0, ry = 0, rz = 0) {
  const g = new THREE.BoxGeometry(w, h, d);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

function buildSculptedBodyGeometry() {
  // Side silhouette in (u = Z forward, v = Y up) with sculpted front & rear wheel arch cutouts
  const shape = new THREE.Shape();
  shape.moveTo(-2.14, 0.34);
  shape.lineTo(-1.82, 0.20);
  shape.lineTo(-1.78, 0.36);
  shape.absarc(-1.36, 0.36, 0.42, Math.PI, 0, true);
  shape.lineTo(-0.94, 0.19);
  shape.lineTo(0.96, 0.19);
  shape.lineTo(0.96, 0.34);
  shape.absarc(1.36, 0.34, 0.40, Math.PI, 0, true);
  shape.lineTo(1.76, 0.20);
  shape.lineTo(2.24, 0.23);
  // Aggressive low front nose -> curved fender arch -> cowl -> rear haunch -> Kammback tail
  shape.bezierCurveTo(2.28, 0.36, 2.20, 0.48, 2.00, 0.56);
  shape.bezierCurveTo(1.82, 0.74, 1.58, 0.84, 1.34, 0.84);
  shape.bezierCurveTo(1.14, 0.84, 0.98, 0.79, 0.80, 0.78);
  shape.bezierCurveTo(0.25, 0.76, -0.35, 0.80, -0.88, 0.90);
  shape.bezierCurveTo(-1.24, 0.94, -1.68, 0.91, -2.14, 0.84);
  shape.bezierCurveTo(-2.22, 0.70, -2.20, 0.48, -2.14, 0.34);

  const depth = 1.72;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.14,
    bevelSize: 0.055,
    bevelSegments: 2,
    curveSegments: 8,
  });
  geo.translate(0, 0, -depth / 2);
  geo.rotateY(-Math.PI / 2); // Maps shape (u -> +Z, v -> +Y, depth -> -X)

  // Sculpt compound automotive curves: nose/tail plan taper, waist pinch, rear haunches, tumblehome & hood crown
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    const z = pos.getZ(i);

    if (z > 1.45) {
      const t = Math.min(1, (z - 1.45) / 0.88);
      x *= 1 - 0.18 * t * t;
    } else if (z < -1.55) {
      const t = Math.min(1, (-1.55 - z) / 0.72);
      x *= 1 - 0.1 * t * t;
    }

    if (Math.abs(z) < 0.75) {
      const w = Math.cos((z / 0.75) * (Math.PI / 2));
      x *= 1 - 0.045 * w;
    }

    const haunch = Math.exp(-Math.pow(z + 1.25, 2) / 0.32);
    x *= 1 + 0.055 * haunch;

    if (y > 0.56) {
      const tUp = Math.min(1, (y - 0.56) / 0.45);
      x *= 1 - 0.09 * tUp;
    }

    if (y > 0.55) {
      const normX = Math.min(1, Math.abs(x) / 0.88);
      y += 0.045 * (1 - normX * normX);
    }

    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

function buildCanopyGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(0.96, 0.73);
  shape.bezierCurveTo(0.64, 0.97, 0.34, 1.18, 0.06, 1.23);
  shape.bezierCurveTo(-0.22, 1.26, -0.58, 1.22, -0.88, 1.12);
  shape.bezierCurveTo(-1.16, 1.02, -1.42, 0.91, -1.62, 0.84);
  shape.lineTo(-1.58, 0.68);
  shape.lineTo(0.96, 0.68);
  shape.lineTo(0.96, 0.73);

  const depth = 1.44;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.08,
    bevelSize: 0.04,
    bevelSegments: 2,
    curveSegments: 8,
  });
  geo.translate(0, 0, -depth / 2);
  geo.rotateY(-Math.PI / 2);

  // Tumblehome + tapered windshield & fastback glass
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    const z = pos.getZ(i);

    if (y > 0.74) {
      const tUp = Math.min(1, (y - 0.74) / 0.52);
      x *= 1 - 0.24 * tUp;
    }
    if (z > 0.2) {
      const tF = Math.min(1, (z - 0.2) / 0.85);
      x *= 1 - 0.14 * tF * tF;
    } else if (z < -0.6) {
      const tR = Math.min(1, (-0.6 - z) / 1.05);
      x *= 1 - 0.18 * tR * tR;
    }
    if (y > 1.0) {
      const normX = Math.min(1, Math.abs(x) / 0.7);
      y += 0.032 * (1 - normX * normX);
    }
    pos.setXYZ(i, x, y, z);
  }
  geo.computeVertexNormals();
  return geo;
}

function buildRoofCapGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(0.10, 1.26);
  shape.bezierCurveTo(-0.20, 1.315, -0.56, 1.285, -0.84, 1.175);
  shape.lineTo(-0.84, 1.135);
  shape.lineTo(0.10, 1.22);
  shape.lineTo(0.10, 1.26);

  const depth = 0.96;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.02,
    bevelSegments: 1,
    curveSegments: 6,
  });
  geo.translate(0, 0, -depth / 2);
  geo.rotateY(-Math.PI / 2);

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    let y = pos.getY(i);
    const x = pos.getX(i);
    const normX = Math.min(1, Math.abs(x) / 0.55);
    y += 0.036 * (1 - normX * normX);
    pos.setY(i, y);
  }
  geo.computeVertexNormals();
  return geo;
}

function buildAeroTrimGeometry() {
  const parts = [];

  // Inner dark chassis & wheel-well tub so no daylight shows behind spokes
  parts.push(makeBox(1.24, 0.44, 3.84, 0, 0.41, 0.02));

  // Front carbon splitter lip + recessed front grille intake
  parts.push(makeBox(1.94, 0.055, 0.42, 0, 0.17, 2.12, 0.04, 0, 0));
  parts.push(makeBox(1.66, 0.05, 0.18, 0, 0.165, 2.30, 0.05, 0, 0));
  parts.push(makeBox(1.24, 0.14, 0.12, 0, 0.30, 2.23));

  // Side rocker aero skirts & mid-engine intake scoops
  for (const sx of [-1, 1]) {
    parts.push(makeBox(0.11, 0.065, 1.88, sx * 0.96, 0.18, 0.01));
    parts.push(makeBox(0.10, 0.25, 0.46, sx * 0.96, 0.56, -0.68, 0, sx * 0.12, 0));
    // Aerodynamic wing mirrors
    parts.push(makeBox(0.16, 0.08, 0.14, sx * 0.92, 0.87, 0.58, 0, sx * -0.18, sx * 0.14));
  }

  // Rear carbon taillight grille bezel + rear diffuser + 4 vertical aero fins
  parts.push(makeBox(1.66, 0.16, 0.08, 0, 0.71, -2.21));
  parts.push(makeBox(1.70, 0.13, 0.34, 0, 0.22, -2.08, -0.18, 0, 0));
  for (const fx of [-0.58, -0.24, 0.24, 0.58]) {
    parts.push(makeBox(0.045, 0.17, 0.32, fx, 0.23, -2.12, -0.16, 0, 0));
  }

  // Mid-engine rear deck louvers
  for (let i = 0; i < 3; i++) {
    parts.push(makeBox(0.92, 0.035, 0.12, 0, 0.93 - i * 0.015, -1.16 - i * 0.22, -0.18, 0, 0));
  }

  // Pedestal GT rear wing spoiler (twin swept pylons + cambered blade + endplates)
  for (const sx of [-0.46, 0.46]) {
    parts.push(makeBox(0.06, 0.25, 0.18, sx, 0.96, -1.94, 0.24, 0, 0));
  }
  parts.push(makeBox(1.94, 0.055, 0.34, 0, 1.09, -2.04, 0.10, 0, 0));
  for (const sx of [-0.97, 0.97]) {
    parts.push(makeBox(0.045, 0.16, 0.38, sx, 1.09, -2.04, 0.08, 0, 0));
  }

  return mergeBufferGeometries(parts);
}

function buildHeadlightGeometry() {
  const parts = [];
  for (const sx of [-1, 1]) {
    // Sleek swept LED projector cluster + lower front bumper DRL blade
    parts.push(makeBox(0.36, 0.085, 0.22, sx * 0.64, 0.58, 2.04, 0.34, sx * 0.28, sx * -0.12));
    parts.push(makeBox(0.34, 0.045, 0.12, sx * 0.66, 0.43, 2.21, 0.12, sx * 0.24, sx * -0.06));
  }
  return mergeBufferGeometries(parts);
}

function buildTaillightGeometry() {
  const parts = [];
  // Signature wrap-around LED rear lightbar + sculpted outer blades
  parts.push(makeBox(1.08, 0.048, 0.08, 0, 0.71, -2.24));
  for (const sx of [-1, 1]) {
    parts.push(makeBox(0.42, 0.095, 0.10, sx * 0.65, 0.71, -2.23, 0, sx * -0.18, 0));
  }
  return mergeBufferGeometries(parts);
}

function buildSingleWheelGeometries(radius, width, sideSign, radialSegs = 16) {
  // Tire (outer rubber) + inner dark wheel barrel
  const tire = new THREE.CylinderGeometry(radius, radius, width, radialSegs);
  tire.rotateZ(Math.PI / 2);

  const barrel = new THREE.CylinderGeometry(radius * 0.70, radius * 0.70, width * 0.82, Math.max(10, radialSegs - 2));
  barrel.rotateZ(Math.PI / 2);

  const tireGeo = mergeBufferGeometries([tire, barrel]);
  tire.dispose();
  barrel.dispose();

  // Brushed alloy outer rim lip + 5 split-blade spokes + center hub cap
  const alloyParts = [];
  const outerFaceX = sideSign * (width * 0.43);

  const lip = new THREE.TorusGeometry(radius * 0.67, 0.028, 5, radialSegs);
  lip.rotateY(Math.PI / 2);
  lip.translate(outerFaceX, 0, 0);
  alloyParts.push(lip);

  const hub = new THREE.CylinderGeometry(0.078, 0.088, 0.048, 8);
  hub.rotateZ(Math.PI / 2);
  hub.translate(outerFaceX + sideSign * 0.01, 0, 0);
  alloyParts.push(hub);

  const spokeLen = radius * 0.64;
  for (let s = 0; s < 5; s++) {
    const ang = (s / 5) * Math.PI * 2;
    const spoke = new THREE.BoxGeometry(0.032, spokeLen, 0.044);
    spoke.translate(outerFaceX, spokeLen * 0.5, 0);
    spoke.rotateX(ang);
    alloyParts.push(spoke);
  }

  const alloyGeo = mergeBufferGeometries(alloyParts);
  for (const g of alloyParts) g.dispose();

  return { tireGeo, alloyGeo };
}

function buildExhaustTipsGeometry() {
  const parts = [];
  for (const ex of [-0.56, -0.42, 0.42, 0.56]) {
    const tip = new THREE.CylinderGeometry(0.052, 0.052, 0.14, 8);
    tip.rotateX(Math.PI / 2);
    tip.translate(ex, 0.28, -2.23);
    parts.push(tip);
  }
  const merged = mergeBufferGeometries(parts);
  for (const g of parts) g.dispose();
  return merged;
}

function createSoftShadowTexture() {
  const w = 64;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(w / 2, h / 2, 6, w / 2, h / 2, w * 0.58);
  grad.addColorStop(0, 'rgba(5, 8, 16, 0.55)');
  grad.addColorStop(0.65, 'rgba(5, 8, 16, 0.24)');
  grad.addColorStop(1, 'rgba(5, 8, 16, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const WHEEL_LAYOUT = [
  { x: -0.88, y: 0.34, z: 1.36, r: 0.34, w: 0.25, side: -1, isFront: true },
  { x: 0.88, y: 0.34, z: 1.36, r: 0.34, w: 0.25, side: 1, isFront: true },
  { x: -0.90, y: 0.36, z: -1.36, r: 0.36, w: 0.29, side: -1, isFront: false },
  { x: 0.90, y: 0.36, z: -1.36, r: 0.36, w: 0.29, side: 1, isFront: false },
];

/**
 * Builds the drivable DimagBazi luxury hero supercar with spinning 5-spoke alloy wheels,
 * front steering, brake calipers, clearcoat glossy paint, tinted glass canopy, and LED lighting.
 */
export function createLuxuryDrivableCar(envMap = createCarEnvTexture()) {
  const carGroup = new THREE.Group();
  const carChassisGroup = new THREE.Group();
  carGroup.add(carChassisGroup);

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: 0xffd400,
    roughness: 0.16,
    metalness: 0.38,
    clearcoat: 1.0,
    clearcoatRoughness: 0.05,
    reflectivity: 1.0,
    envMap,
    envMapIntensity: 1.35,
  });

  const carbonMat = new THREE.MeshPhysicalMaterial({
    color: 0x131722,
    roughness: 0.34,
    metalness: 0.35,
    clearcoat: 0.55,
    clearcoatRoughness: 0.22,
    envMap,
    envMapIntensity: 0.85,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b1424,
    roughness: 0.05,
    metalness: 0.18,
    clearcoat: 1.0,
    clearcoatRoughness: 0.03,
    reflectivity: 1.0,
    envMap,
    envMapIntensity: 1.75,
  });

  const tireMat = new THREE.MeshLambertMaterial({ color: 0x14171f });

  const alloyMat = new THREE.MeshStandardMaterial({
    color: 0xe5eaf2,
    roughness: 0.16,
    metalness: 0.92,
    envMap,
    envMapIntensity: 1.5,
  });

  const caliperMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    roughness: 0.28,
    metalness: 0.35,
  });

  const headlightMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    emissive: 0xfff5c8,
    emissiveIntensity: 0.7,
    roughness: 0.1,
  });

  const taillightMat = new THREE.MeshStandardMaterial({
    color: 0xff2a2a,
    emissive: 0xff1e2d,
    emissiveIntensity: 0.8,
    roughness: 0.15,
  });

  const bodyMesh = new THREE.Mesh(buildSculptedBodyGeometry(), bodyMat);
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;
  carChassisGroup.add(bodyMesh);

  const canopyMesh = new THREE.Mesh(buildCanopyGeometry(), glassMat);
  canopyMesh.castShadow = true;
  carChassisGroup.add(canopyMesh);

  const roofMesh = new THREE.Mesh(buildRoofCapGeometry(), bodyMat);
  roofMesh.castShadow = true;
  carChassisGroup.add(roofMesh);

  const aeroMesh = new THREE.Mesh(buildAeroTrimGeometry(), carbonMat);
  aeroMesh.castShadow = true;
  aeroMesh.receiveShadow = true;
  carChassisGroup.add(aeroMesh);

  const exhaustMesh = new THREE.Mesh(buildExhaustTipsGeometry(), alloyMat);
  carChassisGroup.add(exhaustMesh);

  const headlightMesh = new THREE.Mesh(buildHeadlightGeometry(), headlightMat);
  carChassisGroup.add(headlightMesh);

  const taillightMesh = new THREE.Mesh(buildTaillightGeometry(), taillightMat);
  carChassisGroup.add(taillightMesh);

  // Subtle grounded contact shadow beneath the car
  const contactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.45, 4.95),
    new THREE.MeshBasicMaterial({
      map: createSoftShadowTexture(),
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    })
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.set(0, 0.03, 0.02);
  carGroup.add(contactShadow);

  // 4 independent 5-spoke alloy wheels (front 2 steer, all 4 spin)
  const wheels = [];
  const caliperGeo = new THREE.BoxGeometry(0.06, 0.14, 0.11);
  for (const wCfg of WHEEL_LAYOUT) {
    const wg = new THREE.Group();
    wg.position.set(wCfg.x, wCfg.y, wCfg.z);

    const spinGroup = new THREE.Group();
    const { tireGeo, alloyGeo } = buildSingleWheelGeometries(wCfg.r, wCfg.w, wCfg.side);
    const tireMesh = new THREE.Mesh(tireGeo, tireMat);
    tireMesh.castShadow = true;
    const alloyMesh = new THREE.Mesh(alloyGeo, alloyMat);
    spinGroup.add(tireMesh, alloyMesh);
    wg.add(spinGroup);

    const caliper = new THREE.Mesh(caliperGeo, caliperMat);
    caliper.position.set(wCfg.side * 0.04, 0.05, -0.14);
    wg.add(caliper);

    carGroup.add(wg);
    wheels.push({ steerGroup: wg, spinGroup, isFront: wCfg.isFront });
  }

  return {
    carGroup,
    carChassisGroup,
    wheels,
    materials: {
      bodyMat,
      carbonMat,
      glassMat,
      alloyMat,
      headlightMat,
      taillightMat,
    },
  };
}

/**
 * Builds pre-scaled, merged geometries + luxury materials for instanced 60fps city traffic cars.
 * Uses only 7 geometry batches per car (+ headlight beam plane in cityLife) across 54 cars.
 */
export function createTrafficCarAssets(envMap = createCarEnvTexture()) {
  const sx = 0.88;
  const sy = 0.90;
  const sz = 0.85;

  const bodyGeo = buildSculptedBodyGeometry();
  bodyGeo.scale(sx, sy, sz);

  const glassGeo = buildCanopyGeometry();
  glassGeo.scale(sx, sy, sz);

  const roofGeo = buildRoofCapGeometry();

  const aeroParts = [buildAeroTrimGeometry(), roofGeo];
  const aeroGeo = mergeBufferGeometries(aeroParts);
  for (const g of aeroParts) g.dispose();
  aeroGeo.scale(sx, sy, sz);

  const tireParts = [];
  const alloyParts = [buildExhaustTipsGeometry()];
  for (const wCfg of WHEEL_LAYOUT) {
    const { tireGeo, alloyGeo } = buildSingleWheelGeometries(wCfg.r, wCfg.w, wCfg.side, 12);
    tireGeo.translate(wCfg.x, wCfg.y, wCfg.z);
    alloyGeo.translate(wCfg.x, wCfg.y, wCfg.z);
    tireParts.push(tireGeo);
    alloyParts.push(alloyGeo);
  }
  const tireGeo = mergeBufferGeometries(tireParts);
  const alloyGeo = mergeBufferGeometries(alloyParts);
  for (const g of tireParts) g.dispose();
  for (const g of alloyParts) g.dispose();
  tireGeo.scale(sx, sy, sz);
  alloyGeo.scale(sx, sy, sz);

  const headLampGeo = buildHeadlightGeometry();
  headLampGeo.scale(sx, sy, sz);

  const tailLampGeo = buildTaillightGeometry();
  tailLampGeo.scale(sx, sy, sz);

  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    roughness: 0.16,
    metalness: 0.42,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    reflectivity: 1.0,
    envMap,
    envMapIntensity: 1.3,
  });

  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0b1424,
    roughness: 0.06,
    metalness: 0.2,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    reflectivity: 1.0,
    envMap,
    envMapIntensity: 1.65,
  });

  const aeroMat = new THREE.MeshPhysicalMaterial({
    color: 0x131722,
    roughness: 0.36,
    metalness: 0.34,
    clearcoat: 0.5,
    clearcoatRoughness: 0.24,
    envMap,
    envMapIntensity: 0.8,
  });

  const tireMat = new THREE.MeshLambertMaterial({ color: 0x13161d });

  const alloyMat = new THREE.MeshStandardMaterial({
    color: 0xe5eaf2,
    roughness: 0.18,
    metalness: 0.90,
    envMap,
    envMapIntensity: 1.45,
  });

  const headLampMat = new THREE.MeshStandardMaterial({
    color: 0xfff8dc,
    emissive: 0xfff2b2,
    emissiveIntensity: 0.55,
    roughness: 0.1,
  });

  const tailLampMat = new THREE.MeshStandardMaterial({
    color: 0xff2a2a,
    emissive: 0xff1f2d,
    emissiveIntensity: 0.65,
    roughness: 0.15,
  });

  return {
    geometries: {
      bodyGeo,
      glassGeo,
      aeroGeo,
      tireGeo,
      alloyGeo,
      headLampGeo,
      tailLampGeo,
    },
    materials: {
      bodyMat,
      glassMat,
      aeroMat,
      tireMat,
      alloyMat,
      headLampMat,
      tailLampMat,
    },
  };
}
