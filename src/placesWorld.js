import * as THREE from '../lib/three.min.js';
import { mergeBufferGeometries } from './carFactory.js';
import { ATM_BOOTHS, PLACES, getDailyKhazanaSpot } from './cityLayout.js';

function createKhazanaGlowTexture() {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255, 232, 90, 0.96)');
  grad.addColorStop(0.45, 'rgba(255, 195, 35, 0.42)');
  grad.addColorStop(1, 'rgba(255, 180, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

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

function createSignTexture(titleHi, titleEn, bgHex, accentHex, textHex = '#ffffff') {
  const w = 512;
  const h = 160;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, w - 10, h - 10);

  ctx.fillStyle = accentHex;
  ctx.fillRect(14, 14, w - 28, 18);

  ctx.fillStyle = textHex;
  ctx.font = '800 46px "Baloo 2", "Nunito", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(titleHi, w / 2, 74);

  ctx.fillStyle = accentHex;
  ctx.font = '900 24px "Nunito", system-ui, sans-serif';
  ctx.fillText(titleEn.toUpperCase(), w / 2, 126);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createBoardTexture(headerText, lines, bgHex, borderHex, headerBgHex, headerInkHex = '#0b0d14') {
  const w = 512;
  const h = 320;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = borderHex;
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, w - 10, h - 10);

  ctx.fillStyle = headerBgHex;
  ctx.fillRect(12, 12, w - 24, 60);
  ctx.fillStyle = headerInkHex;
  ctx.font = '900 28px "Baloo 2", "Nunito", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(headerText, w / 2, 42);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '800 23px "Baloo 2", "Nunito", system-ui, sans-serif';
  const startY = 114;
  const stepY = 48;
  lines.forEach((line, idx) => {
    ctx.fillStyle = idx === lines.length - 1 ? borderHex : '#f8fafc';
    ctx.fillText(line, w / 2, startY + idx * stepY);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createAtmScreenTexture() {
  const w = 256;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#042f2e';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#ffd400';
  ctx.fillRect(0, 0, w, 52);

  ctx.fillStyle = '#0b0d14';
  ctx.font = '900 30px "Nunito", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('ATM · एटीएम', w / 2, 27);

  ctx.fillStyle = '#2dd4bf';
  ctx.font = '800 24px "Baloo 2", "Nunito", system-ui, sans-serif';
  ctx.fillText('BAZI BANK 24x7', w / 2, 92);

  ctx.fillStyle = '#22c55e';
  ctx.fillRect(28, 128, w - 56, 56);
  ctx.fillStyle = '#052e16';
  ctx.font = '900 26px "Nunito", system-ui, sans-serif';
  ctx.fillText('100 / 500 🪙', w / 2, 156);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = '700 18px "Nunito", system-ui, sans-serif';
  ctx.fillText('Tap to Withdraw', w / 2, 218);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createCalculatorDisplayTexture() {
  const w = 512;
  const h = 192;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#064e3b';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#34d399';
  ctx.lineWidth = 10;
  ctx.strokeRect(5, 5, w - 10, h - 10);

  ctx.fillStyle = '#a7f3d0';
  ctx.font = '800 24px "Nunito", system-ui, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('HISAAB BANK  ·  हिसाब बैंक', 26, 42);

  ctx.fillStyle = '#ecfdf5';
  ctx.font = '900 58px monospace';
  ctx.textAlign = 'right';
  ctx.fillText('20 + 50 = 🪙', w - 28, 124);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createSelfieBoardTexture() {
  const w = 512;
  const h = 256;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#ffd400';
  ctx.lineWidth = 14;
  ctx.strokeRect(10, 10, w - 20, h - 20);

  ctx.fillStyle = '#ffd400';
  ctx.font = '900 58px "Nunito", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('BAZI NAGAR', w / 2, 102);

  ctx.fillStyle = '#ffffff';
  ctx.font = '800 30px "Baloo 2", "Nunito", system-ui, sans-serif';
  ctx.fillText('📸 सेल्फ़ी पॉइंट · SELFIE SPOT ❤️', w / 2, 182);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createQuestionSculpture(mat) {
  const shape = new THREE.Shape();
  shape.moveTo(-1.1, 1.2);
  shape.bezierCurveTo(-1.1, 2.4, -0.2, 2.9, 0.85, 2.9);
  shape.bezierCurveTo(2.0, 2.9, 2.7, 2.15, 2.7, 1.25);
  shape.bezierCurveTo(2.7, 0.35, 2.0, -0.1, 1.3, -0.5);
  shape.bezierCurveTo(0.8, -0.75, 0.65, -1.0, 0.65, -1.45);
  shape.lineTo(-0.45, -1.45);
  shape.bezierCurveTo(-0.45, -0.5, -0.05, -0.05, 0.55, 0.3);
  shape.bezierCurveTo(1.1, 0.6, 1.4, 0.85, 1.4, 1.25);
  shape.bezierCurveTo(1.4, 1.65, 1.1, 1.9, 0.68, 1.9);
  shape.bezierCurveTo(0.22, 1.9, -0.05, 1.55, -0.05, 1.15);
  shape.lineTo(-1.1, 1.2);

  const hookGeo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.72,
    bevelEnabled: true,
    bevelThickness: 0.14,
    bevelSize: 0.12,
    bevelSegments: 1,
    curveSegments: 12,
  });
  hookGeo.center();
  hookGeo.translate(0, 1.15, 0);

  const dotGeo = new THREE.CylinderGeometry(0.62, 0.62, 0.82, 12);
  dotGeo.rotateX(Math.PI / 2);
  dotGeo.translate(-0.08, -1.75, 0);

  const merged = mergeBufferGeometries([hookGeo, dotGeo]);
  hookGeo.dispose();
  dotGeo.dispose();

  const mesh = new THREE.Mesh(merged, mat);
  mesh.castShadow = true;
  return mesh;
}

export function createPlacesWorld(scene) {
  const placesRoot = new THREE.Group();
  scene.add(placesRoot);

  const dummy = new THREE.Object3D();
  const interactiveMeshes = [];

  // Shared materials
  const stoneMat = new THREE.MeshLambertMaterial({ color: 0xe2e8f0 });
  const creamMat = new THREE.MeshLambertMaterial({ color: 0xfef8ec });
  const woodMat = new THREE.MeshLambertMaterial({ color: 0x8b5a2b });
  const postMetalMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
  const yellowAccentMat = new THREE.MeshStandardMaterial({
    color: 0xffd400,
    emissive: 0xd99b00,
    emissiveIntensity: 0.25,
    roughness: 0.25,
    metalness: 0.2,
  });
  const waterMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.24,
    roughness: 0.14,
    metalness: 0.22,
  });
  const warmWinMat = new THREE.MeshStandardMaterial({
    color: 0x7ec0ee,
    emissive: 0xffd166,
    emissiveIntensity: 0.15,
    roughness: 0.2,
  });

  // =========================================================================
  // 1. INSTANCED ATM BOOTHS (near all 4 metro stations + Paheli Chowk + Chai)
  // =========================================================================
  const atmBodyGeo = new THREE.BoxGeometry(1.45, 2.35, 1.25);
  const atmCanopyGeo = new THREE.BoxGeometry(1.66, 0.42, 1.48);
  const atmScreenGeo = new THREE.BoxGeometry(0.92, 0.92, 0.08);
  const atmSlotGeo = new THREE.BoxGeometry(0.95, 0.42, 0.12);
  const atmSignGeo = new THREE.BoxGeometry(1.45, 0.34, 0.12);

  const atmBodyMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.35, metalness: 0.3 });
  const atmScreenMat = new THREE.MeshStandardMaterial({
    map: createAtmScreenTexture(),
    emissive: 0x2dd4bf,
    emissiveIntensity: 0.55,
    roughness: 0.18,
  });
  const atmSignMat = new THREE.MeshStandardMaterial({
    color: 0xffd400,
    emissive: 0xffc800,
    emissiveIntensity: 0.4,
    roughness: 0.22,
  });

  const atmChassisInst = new THREE.InstancedMesh(atmBodyGeo, atmBodyMat, ATM_BOOTHS.length);
  atmChassisInst.castShadow = true;
  const atmCanopyInst = new THREE.InstancedMesh(atmCanopyGeo, atmSignMat, ATM_BOOTHS.length);
  const atmScreenInst = new THREE.InstancedMesh(atmScreenGeo, atmScreenMat, ATM_BOOTHS.length);
  const atmSlotInst = new THREE.InstancedMesh(atmSlotGeo, stoneMat, ATM_BOOTHS.length);
  const atmSignInst = new THREE.InstancedMesh(atmSignGeo, atmSignMat, ATM_BOOTHS.length);

  ATM_BOOTHS.forEach((atm, idx) => {
    const sinY = Math.sin(atm.rotY);
    const cosY = Math.cos(atm.rotY);

    dummy.position.set(atm.x, 1.18, atm.z);
    dummy.rotation.set(0, atm.rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    atmChassisInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(atm.x, 2.52, atm.z);
    dummy.updateMatrix();
    atmCanopyInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(atm.x + sinY * 0.64, 1.54, atm.z + cosY * 0.64);
    dummy.updateMatrix();
    atmScreenInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(atm.x + sinY * 0.65, 0.88, atm.z + cosY * 0.65);
    dummy.updateMatrix();
    atmSlotInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(atm.x + sinY * 0.72, 2.54, atm.z + cosY * 0.72);
    dummy.updateMatrix();
    atmSignInst.setMatrixAt(idx, dummy.matrix);
  });

  atmChassisInst.userData.isAtmInst = true;
  atmCanopyInst.userData.isAtmInst = true;
  atmScreenInst.userData.isAtmInst = true;
  interactiveMeshes.push(atmChassisInst, atmCanopyInst, atmScreenInst);

  placesRoot.add(atmChassisInst, atmCanopyInst, atmScreenInst, atmSlotInst, atmSignInst);

  // =========================================================================
  // 2. INSTANCED SIGNBOARD POSTS & PLAZA NIGHT LAMPS ACROSS ALL 5 PLACES
  // =========================================================================
  const postPositions = [
    { x: -107, z: -91, h: 3.2 },  // Paheli Chowk sign
    { x: -115, z: -113, h: 2.8 }, // Paheli Board 1
    { x: -99, z: -113, h: 2.8 },  // Paheli Board 2
    { x: 100, z: -93, h: 3.2 },   // Case Thana sign
    { x: 101, z: -102, h: 2.9 },  // Top Jasoos Board
    { x: -100, z: 117, h: 3.2 },  // Hisaab Bank sign
    { x: -101, z: 122, h: 2.9 },  // Weekly Hisaab Board
    { x: 100, z: 117, h: 3.2 },   // Bazi Park sign
    { x: -51, z: -42, h: 2.9 },   // Chai Dukaan sign
  ];
  const signPostGeo = new THREE.CylinderGeometry(0.11, 0.14, 1, 6);
  signPostGeo.translate(0, 0.5, 0);
  const signPostInst = new THREE.InstancedMesh(signPostGeo, postMetalMat, postPositions.length);
  postPositions.forEach((p, idx) => {
    dummy.position.set(p.x, 0.2, p.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, p.h, 1);
    dummy.updateMatrix();
    signPostInst.setMatrixAt(idx, dummy.matrix);
  });
  placesRoot.add(signPostInst);

  // Instanced Warm Plaza Lanterns at all 5 places for bright night atmosphere
  const placeLanterns = [
    [-117, -116], [-97, -116], [-117, -94],
    [97, -116], [117, -116], [117, -94],
    [-117, 138], [-97, 138], [-117, 118],
    [97, 138], [117, 138], [117, 118],
    [-61, -43], [-50, -53],
  ];
  const lanternPoleGeo = new THREE.CylinderGeometry(0.08, 0.11, 3.6, 6);
  lanternPoleGeo.translate(0, 1.8, 0);
  const lanternGlobeGeo = new THREE.SphereGeometry(0.3, 8, 6);
  lanternGlobeGeo.translate(0, 3.75, 0);
  const lanternGlobeMat = new THREE.MeshStandardMaterial({
    color: 0xfff5cc,
    emissive: 0xffc84d,
    emissiveIntensity: 0.2,
    roughness: 0.2,
  });
  const lanternPoleInst = new THREE.InstancedMesh(lanternPoleGeo, postMetalMat, placeLanterns.length);
  const lanternGlobeInst = new THREE.InstancedMesh(lanternGlobeGeo, lanternGlobeMat, placeLanterns.length);
  placeLanterns.forEach(([lx, lz], idx) => {
    dummy.position.set(lx, 0.18, lz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    lanternPoleInst.setMatrixAt(idx, dummy.matrix);
    lanternGlobeInst.setMatrixAt(idx, dummy.matrix);
  });
  placesRoot.add(lanternPoleInst, lanternGlobeInst);

  const glowingBoardMats = [];
  function makeInteractiveBoard(tex, w, h, x, y, z, rotY, placeId, emissiveCol = 0xffffff) {
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      emissive: emissiveCol,
      emissiveMap: tex,
      emissiveIntensity: 0.25,
      roughness: 0.35,
    });
    glowingBoardMats.push(mat);
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.18), mat);
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotY;
    mesh.castShadow = true;
    mesh.userData.placeId = placeId;
    placesRoot.add(mesh);
    interactiveMeshes.push(mesh);
    return mesh;
  }

  // =========================================================================
  // 3. PLACE 1: PAHELI CHOWK ("?" Fountain + Paheli Boards + Hindi Signboard)
  // =========================================================================
  const pcBaseParts = [
    makeCylGeo(5.1, 5.4, 0.65, 24, -107, 0.5, -105),
    makeCylGeo(1.7, 2.0, 1.35, 16, -107, 1.05, -105),
  ];
  const pcBaseMesh = new THREE.Mesh(mergeBufferGeometries(pcBaseParts), stoneMat);
  pcBaseMesh.receiveShadow = true;
  for (const g of pcBaseParts) g.dispose();

  const pcPoolMesh = new THREE.Mesh(new THREE.CylinderGeometry(4.4, 4.4, 0.5, 24), waterMat);
  pcPoolMesh.position.set(-107, 0.62, -105);

  const pcQuestionMark = createQuestionSculpture(yellowAccentMat);
  pcQuestionMark.position.set(-107, 3.6, -105);
  pcQuestionMark.userData.placeId = 'paheli-chowk';
  interactiveMeshes.push(pcQuestionMark);
  placesRoot.add(pcBaseMesh, pcPoolMesh, pcQuestionMark);

  // Paheli Boards & Signboard
  const paheliTex1 = createBoardTexture(
    '❓ पहेली #1 · PAHELI BOARD',
    [
      'ऐसी कौन सी चीज़ है जो',
      'जितनी बढ़ती है उतनी कम होती है?',
      'सोचो सोचो! (Tap to check)',
      'उत्तर: उम्र (Age)!',
    ],
    '#1e1b4b',
    '#ffd400',
    '#ffd400'
  );
  const paheliTex2 = createBoardTexture(
    '❓ पहेली #2 · DIMAGBAZI',
    [
      'बिना पैर के चलता हूँ,',
      'बिना मुंह के समय बताता हूँ!',
      'बताओ मैं कौन हूँ?',
      'उत्तर: घड़ी (Clock)!',
    ],
    '#31102f',
    '#fb7185',
    '#fb7185'
  );
  makeInteractiveBoard(paheliTex1, 4.4, 2.6, -115, 2.55, -113, 0.25, 'paheli-chowk');
  makeInteractiveBoard(paheliTex2, 4.4, 2.6, -99, 2.55, -113, -0.25, 'paheli-chowk');
  makeInteractiveBoard(
    createSignTexture('पहेली चौक', 'Paheli Chowk', '#1e1b4b', '#fb7185'),
    4.8,
    1.5,
    -107,
    3.2,
    -91,
    0,
    'paheli-chowk'
  );

  // =========================================================================
  // 4. PLACE 2: CASE THANA (Police Station + Red/Blue Beacon + Top Jasoos Board)
  // =========================================================================
  const policeNavyMat = new THREE.MeshLambertMaterial({ color: 0x1e3a8a });
  const redBeaconMat = new THREE.MeshStandardMaterial({
    color: 0xef4444,
    emissive: 0xff2020,
    emissiveIntensity: 1.4,
    roughness: 0.2,
  });
  const blueBeaconMat = new THREE.MeshStandardMaterial({
    color: 0x3b82f6,
    emissive: 0x2563eb,
    emissiveIntensity: 1.4,
    roughness: 0.2,
  });

  const thanaWallsGeo = mergeBufferGeometries([
    makeBoxGeo(11.4, 0.5, 8.6, 109.5, 0.4, -108.5),  // plinth
    makeBoxGeo(10.4, 4.4, 7.6, 109.5, 2.8, -108.5),  // main station block
    makeBoxGeo(4.8, 0.35, 2.4, 109.5, 3.85, -103.6), // entrance porch roof
    makeCylGeo(0.22, 0.24, 3.4, 8, 107.5, 2.0, -102.8),
    makeCylGeo(0.22, 0.24, 3.4, 8, 111.5, 2.0, -102.8),
  ]);
  const thanaWallsMesh = new THREE.Mesh(thanaWallsGeo, creamMat);
  thanaWallsMesh.castShadow = true;
  thanaWallsMesh.receiveShadow = true;
  thanaWallsMesh.userData.placeId = 'case-thana';

  const thanaTrimGeo = mergeBufferGeometries([
    makeBoxGeo(10.8, 0.65, 8.0, 109.5, 5.2, -108.5),  // navy roof fascia
    makeBoxGeo(10.5, 0.85, 7.7, 109.5, 1.05, -108.5), // navy base dado
    makeBoxGeo(2.0, 2.7, 0.16, 109.5, 1.95, -104.65), // station door
    makeBoxGeo(1.8, 0.45, 1.0, 109.5, 5.7, -105.6),   // rooftop siren bar
    // Parked patrol jeep silhouette outside
    makeBoxGeo(2.0, 1.05, 3.6, 117.0, 0.85, -99.5, 0, -0.35, 0),
    makeBoxGeo(1.75, 0.72, 1.8, 117.0, 1.68, -99.8, 0, -0.35, 0),
  ]);
  const thanaTrimMesh = new THREE.Mesh(thanaTrimGeo, policeNavyMat);
  thanaTrimMesh.castShadow = true;
  thanaTrimMesh.userData.placeId = 'case-thana';

  const thanaWinGeo = mergeBufferGeometries([
    makeBoxGeo(2.1, 1.4, 0.16, 106.5, 2.9, -104.64),
    makeBoxGeo(2.1, 1.4, 0.16, 112.5, 2.9, -104.64),
    makeBoxGeo(0.16, 1.4, 3.2, 104.24, 2.9, -108.5),
  ]);
  const thanaWinMesh = new THREE.Mesh(thanaWinGeo, warmWinMat);

  const policeRedLight = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 6), redBeaconMat);
  policeRedLight.position.set(108.9, 6.08, -105.6);
  const policeBlueLight = new THREE.Mesh(new THREE.SphereGeometry(0.28, 8, 6), blueBeaconMat);
  policeBlueLight.position.set(110.1, 6.08, -105.6);

  placesRoot.add(thanaWallsMesh, thanaTrimMesh, thanaWinMesh, policeRedLight, policeBlueLight);
  interactiveMeshes.push(thanaWallsMesh, thanaTrimMesh);

  // Dynamic Top Jasoos Board (uses resident names dynamically, generic placeholders before load)
  const jasoosCanvas = document.createElement('canvas');
  jasoosCanvas.width = 512;
  jasoosCanvas.height = 320;
  const jasoosTex = new THREE.CanvasTexture(jasoosCanvas);
  jasoosTex.colorSpace = THREE.SRGBColorSpace;

  function renderTopJasoosBoard(residentsList = []) {
    const ctx = jasoosCanvas.getContext('2d');
    const w = jasoosCanvas.width;
    const h = jasoosCanvas.height;
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#2dd4bf';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, w - 10, h - 10);

    ctx.fillStyle = '#2dd4bf';
    ctx.fillRect(12, 12, w - 24, 62);
    ctx.fillStyle = '#062624';
    ctx.font = '900 30px "Baloo 2", "Nunito", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('🔍 टॉप जासूस · TOP JASOOS', w / 2, 44);

    const names = [];
    if (Array.isArray(residentsList) && residentsList.length > 0) {
      const sorted = [...residentsList].sort((a, b) => {
        const rank = { burj: 3, bangla: 2, ghar: 1 };
        return (rank[b.tier] || 1) - (rank[a.tier] || 1);
      });
      for (let i = 0; i < Math.min(3, sorted.length); i++) {
        names.push(`#${i + 1} @${sorted[i].username}`);
      }
    }
    const fallbacks = ['#1 @jasoos_bazi', '#2 @dimag_detective', '#3 @khoj_master'];
    while (names.length < 3) {
      names.push(fallbacks[names.length]);
    }

    const badges = ['🥇', '🥈', '🥉'];
    names.forEach((label, idx) => {
      const y = 122 + idx * 58;
      ctx.fillStyle = idx === 0 ? 'rgba(255, 212, 0, 0.16)' : 'rgba(255, 255, 255, 0.06)';
      ctx.fillRect(36, y - 22, w - 72, 46);
      ctx.fillStyle = idx === 0 ? '#ffd400' : '#f8fafc';
      ctx.font = '800 26px "Nunito", system-ui, sans-serif';
      ctx.fillText(`${badges[idx]}  ${label}`, w / 2, y + 2);
    });

    jasoosTex.needsUpdate = true;
  }
  renderTopJasoosBoard([]);

  makeInteractiveBoard(jasoosTex, 4.8, 2.9, 101, 2.65, -102, 0.25, 'case-thana');
  makeInteractiveBoard(
    createSignTexture('केस थाना', 'Case Thana · Police', '#1e3a8a', '#ffd400'),
    5.0,
    1.5,
    100,
    3.2,
    -93,
    0,
    'case-thana'
  );

  // =========================================================================
  // 5. PLACE 3: HISAAB BANK (Calculator Facade + Weekly Hisaab Board)
  // =========================================================================
  const bankGreenMat = new THREE.MeshLambertMaterial({ color: 0x065f46 });
  const bankGoldMat = new THREE.MeshStandardMaterial({
    color: 0xffd400,
    emissive: 0xd99b00,
    emissiveIntensity: 0.22,
    roughness: 0.25,
    metalness: 0.55,
  });

  const bankBodyGeo = mergeBufferGeometries([
    makeBoxGeo(11.0, 0.5, 8.2, -109.5, 0.4, 131.5), // plinth
    makeBoxGeo(8.8, 9.2, 6.8, -109.5, 5.1, 131.5),  // giant calculator-tower facade
    makeBoxGeo(9.2, 0.45, 7.2, -109.5, 9.8, 131.5), // roof cap
  ]);
  const bankBodyMesh = new THREE.Mesh(bankBodyGeo, bankGreenMat);
  bankBodyMesh.castShadow = true;
  bankBodyMesh.receiveShadow = true;
  bankBodyMesh.userData.placeId = 'hisaab-bank';

  // Raised 3D Calculator Buttons on the front (-Z) wall facing the plaza!
  const btnWhiteParts = [];
  const btnYellowParts = [];
  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 4; col++) {
      const bx = -109.5 - 2.4 + col * 1.6;
      const by = 6.2 - row * 1.15;
      const bz = 128.02;
      if (col === 3 || (row === 3 && col === 2)) {
        btnYellowParts.push(makeBoxGeo(1.15, 0.78, 0.28, bx, by, bz));
      } else {
        btnWhiteParts.push(makeBoxGeo(1.15, 0.78, 0.28, bx, by, bz));
      }
    }
  }
  btnWhiteParts.push(makeBoxGeo(2.2, 2.0, 0.18, -109.5, 1.5, 128.05)); // bank entrance glass doors

  const bankButtonsWhiteMesh = new THREE.Mesh(mergeBufferGeometries(btnWhiteParts), stoneMat);
  for (const g of btnWhiteParts) g.dispose();
  const bankButtonsGoldMesh = new THREE.Mesh(mergeBufferGeometries(btnYellowParts), bankGoldMat);
  for (const g of btnYellowParts) g.dispose();

  const calcDisplayTex = createCalculatorDisplayTexture();
  const calcDisplayMat = new THREE.MeshStandardMaterial({
    map: calcDisplayTex,
    emissive: 0x34d399,
    emissiveMap: calcDisplayTex,
    emissiveIntensity: 0.45,
    roughness: 0.2,
  });
  glowingBoardMats.push(calcDisplayMat);
  const calcDisplayMesh = new THREE.Mesh(new THREE.BoxGeometry(7.2, 2.2, 0.24), calcDisplayMat);
  calcDisplayMesh.position.set(-109.5, 8.2, 128.04);
  calcDisplayMesh.userData.placeId = 'hisaab-bank';

  placesRoot.add(bankBodyMesh, bankButtonsWhiteMesh, bankButtonsGoldMesh, calcDisplayMesh);
  interactiveMeshes.push(bankBodyMesh, calcDisplayMesh);

  const hisaabTex = createBoardTexture(
    '🧮 साप्ताहिक हिसाब · WEEKLY HISAAB',
    [
      '1 मेट्रो टिकट = 20 सिक्के',
      '3 टिकट + 2 चाय (15 सिक्के) =',
      'कुल कितने सिक्के खर्च हुए?',
      'जवाब: 90 सिक्के (🪙 90)!',
    ],
    '#052e16',
    '#34d399',
    '#34d399'
  );
  makeInteractiveBoard(hisaabTex, 4.8, 2.8, -101, 2.65, 122, -0.35, 'hisaab-bank');
  makeInteractiveBoard(
    createSignTexture('हिसाब बैंक', 'Hisaab Bank', '#064e3b', '#ffd400'),
    4.8,
    1.5,
    -100,
    3.2,
    117,
    0,
    'hisaab-bank'
  );

  // =========================================================================
  // 6. PLACE 4: BAZI PARK (Animated Swings + Pond + Selfie Board "BAZI NAGAR")
  // =========================================================================
  const swingFrameColorMat = new THREE.MeshLambertMaterial({ color: 0xf97316 });
  const swingSeatMat = new THREE.MeshLambertMaterial({ color: 0xffd400 });

  // Pond + stone border + duck
  const pondRimGeo = mergeBufferGeometries([
    makeCylGeo(4.3, 4.6, 0.42, 20, 109.5, 0.34, 131.5),
  ]);
  const pondRimMesh = new THREE.Mesh(pondRimGeo, stoneMat);
  pondRimMesh.receiveShadow = true;

  const pondWaterMesh = new THREE.Mesh(new THREE.CylinderGeometry(3.85, 3.85, 0.36, 20), waterMat);
  pondWaterMesh.position.set(109.5, 0.38, 131.5);

  const duckMesh = new THREE.Mesh(
    mergeBufferGeometries([
      makeCylGeo(0.32, 0.38, 0.28, 8, 109.8, 0.68, 131.2),
      makeCylGeo(0.2, 0.2, 0.25, 8, 110.0, 0.92, 131.2),
    ]),
    yellowAccentMat
  );
  placesRoot.add(pondRimMesh, pondWaterMesh, duckMesh);

  // Swing set A-frame (2 swings at (100, 135))
  const swingFrameParts = [
    makeBoxGeo(5.8, 0.18, 0.18, 100.5, 3.3, 135.5), // top bar
    makeBoxGeo(0.18, 3.4, 0.18, 97.8, 1.75, 134.8, -0.22, 0, 0),
    makeBoxGeo(0.18, 3.4, 0.18, 97.8, 1.75, 136.2, 0.22, 0, 0),
    makeBoxGeo(0.18, 3.4, 0.18, 103.2, 1.75, 134.8, -0.22, 0, 0),
    makeBoxGeo(0.18, 3.4, 0.18, 103.2, 1.75, 136.2, 0.22, 0, 0),
  ];
  const swingFrameMesh = new THREE.Mesh(mergeBufferGeometries(swingFrameParts), swingFrameColorMat);
  for (const g of swingFrameParts) g.dispose();
  swingFrameMesh.castShadow = true;
  placesRoot.add(swingFrameMesh);

  const swingPivotGeo = mergeBufferGeometries([
    makeBoxGeo(0.06, 2.2, 0.06, -0.45, -1.1, 0),
    makeBoxGeo(0.06, 2.2, 0.06, 0.45, -1.1, 0),
    makeBoxGeo(1.05, 0.12, 0.52, 0, -2.2, 0),
  ]);
  const swingPivots = [];
  [99.3, 101.7].forEach((sx, idx) => {
    const sp = new THREE.Mesh(swingPivotGeo, swingSeatMat);
    sp.position.set(sx, 3.3, 135.5);
    sp.userData.phaseOffset = idx * 1.4;
    placesRoot.add(sp);
    swingPivots.push(sp);
  });

  // Selfie Board "BAZI NAGAR"
  const selfieStandGeo = mergeBufferGeometries([
    makeBoxGeo(6.0, 0.35, 1.4, 101.5, 0.32, 121.0),
    makeBoxGeo(0.32, 2.8, 0.32, 99.0, 1.8, 121.0),
    makeBoxGeo(0.32, 2.8, 0.32, 104.0, 1.8, 121.0),
  ]);
  const selfieStandMesh = new THREE.Mesh(selfieStandGeo, yellowAccentMat);
  selfieStandMesh.castShadow = true;
  placesRoot.add(selfieStandMesh);

  makeInteractiveBoard(createSelfieBoardTexture(), 5.4, 2.6, 101.5, 2.5, 121.0, -0.3, 'bazi-park', 0xffd400);
  makeInteractiveBoard(
    createSignTexture('बाज़ी पार्क', 'Bazi Park · Swings & Selfie', '#0f766e', '#ffd400'),
    4.8,
    1.5,
    100,
    3.2,
    117,
    0,
    'bazi-park'
  );

  // =========================================================================
  // 7. PLACE 5: CHAI DUKAAN NUKKAD (Corner Tea Stall + Fairy Bulbs + Menu)
  // =========================================================================
  const chaiRoofMat = new THREE.MeshLambertMaterial({ color: 0xc8553d });
  const chaiWoodGeo = mergeBufferGeometries([
    makeBoxGeo(5.8, 0.32, 4.0, -55.2, 0.25, -46.8), // plinth
    makeBoxGeo(4.8, 1.15, 1.1, -55.2, 0.98, -45.5), // front tea counter
    makeBoxGeo(4.8, 2.8, 0.35, -55.2, 1.7, -48.3), // rear stall wall
    makeBoxGeo(0.22, 3.0, 0.22, -57.6, 1.8, -45.2),
    makeBoxGeo(0.22, 3.0, 0.22, -52.8, 1.8, -45.2),
    // Two customer seating benches around nukkad
    makeBoxGeo(2.6, 0.45, 0.65, -59.5, 0.45, -45.2, 0, 0.35, 0),
    makeBoxGeo(2.6, 0.45, 0.65, -51.0, 0.45, -44.2, 0, -0.35, 0),
  ]);
  const chaiWoodMesh = new THREE.Mesh(chaiWoodGeo, woodMat);
  chaiWoodMesh.castShadow = true;
  chaiWoodMesh.receiveShadow = true;
  chaiWoodMesh.userData.placeId = 'chai-nukkad';

  const chaiAwningGeo = mergeBufferGeometries([
    makeBoxGeo(6.0, 0.24, 4.4, -55.2, 3.35, -46.6, 0.14, 0, 0),
    // Steel kettle & kulhad tea glasses on counter
    makeCylGeo(0.26, 0.32, 0.42, 8, -55.6, 1.76, -45.5),
    makeCylGeo(0.11, 0.09, 0.22, 7, -54.5, 1.66, -45.5),
    makeCylGeo(0.11, 0.09, 0.22, 7, -54.1, 1.66, -45.5),
  ]);
  const chaiAwningMesh = new THREE.Mesh(chaiAwningGeo, chaiRoofMat);
  chaiAwningMesh.castShadow = true;
  chaiAwningMesh.userData.placeId = 'chai-nukkad';

  const chaiFairyBulbs = new THREE.Mesh(
    mergeBufferGeometries([
      makeBoxGeo(0.22, 0.22, 0.22, -57.4, 3.02, -44.5),
      makeBoxGeo(0.22, 0.22, 0.22, -56.3, 3.02, -44.5),
      makeBoxGeo(0.22, 0.22, 0.22, -55.2, 3.02, -44.5),
      makeBoxGeo(0.22, 0.22, 0.22, -54.1, 3.02, -44.5),
      makeBoxGeo(0.22, 0.22, 0.22, -53.0, 3.02, -44.5),
    ]),
    lanternGlobeMat
  );

  placesRoot.add(chaiWoodMesh, chaiAwningMesh, chaiFairyBulbs);
  interactiveMeshes.push(chaiWoodMesh, chaiAwningMesh);

  makeInteractiveBoard(
    createSignTexture('चाय दुकान नुक्कड़', 'Chai Dukaan · Garma Garam Chai ☕', '#7c2d12', '#ffd400'),
    4.6,
    1.45,
    -51.0,
    2.9,
    -42.0,
    -0.45,
    'chai-nukkad'
  );

  // =========================================================================
  // 8. DAILY KHAZANA HUNT (1 hidden glowing '?' placed at date-seeded spot)
  // =========================================================================
  const khazanaMat = new THREE.MeshStandardMaterial({
    color: 0xffdf2b,
    emissive: 0xffb800,
    emissiveIntensity: 1.4,
    roughness: 0.16,
    metalness: 0.35,
  });
  const khazanaGroup = new THREE.Group();
  const khazanaMesh = createQuestionSculpture(khazanaMat);
  khazanaMesh.scale.setScalar(0.56);
  khazanaMesh.userData.isKhazana = true;
  khazanaGroup.add(khazanaMesh);

  const khazanaHaloMat = new THREE.SpriteMaterial({
    map: createKhazanaGlowTexture(),
    color: 0xffd400,
    transparent: true,
    opacity: 0.85,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const khazanaHalo = new THREE.Sprite(khazanaHaloMat);
  khazanaHalo.scale.set(4.6, 4.6, 1);
  khazanaGroup.add(khazanaHalo);

  let activeKhazanaSpot = getDailyKhazanaSpot('2026-12-14');
  khazanaGroup.position.set(activeKhazanaSpot.x, 1.65, activeKhazanaSpot.z);
  placesRoot.add(khazanaGroup);
  interactiveMeshes.push(khazanaMesh);

  function setKhazanaState({ todayStr, claimed = false } = {}) {
    if (todayStr) {
      activeKhazanaSpot = getDailyKhazanaSpot(todayStr);
      khazanaGroup.position.set(activeKhazanaSpot.x, 1.65, activeKhazanaSpot.z);
    }
    khazanaGroup.visible = !claimed;
  }

  function getNearestAtm(x, z) {
    let best = ATM_BOOTHS[0];
    let bestDist = Infinity;
    for (let i = 0; i < ATM_BOOTHS.length; i++) {
      const a = ATM_BOOTHS[i];
      const d = Math.hypot(x - a.x, z - a.z);
      if (d < bestDist) {
        bestDist = d;
        best = a;
      }
    }
    return { atm: best, dist: bestDist };
  }

  function update(elapsed, nightMix = 0, eveningMix = 0) {
    const warmLit = Math.min(1, eveningMix * 0.72 + nightMix);

    yellowAccentMat.emissiveIntensity = THREE.MathUtils.lerp(0.22, 1.35, warmLit);
    waterMat.emissiveIntensity = THREE.MathUtils.lerp(0.2, 1.2, warmLit);
    warmWinMat.emissiveIntensity = THREE.MathUtils.lerp(0.12, 2.7, warmLit);
    lanternGlobeMat.emissiveIntensity = THREE.MathUtils.lerp(0.18, 3.1, warmLit);
    atmScreenMat.emissiveIntensity = THREE.MathUtils.lerp(0.45, 1.45, warmLit);
    atmSignMat.emissiveIntensity = THREE.MathUtils.lerp(0.32, 1.3, warmLit);
    for (let i = 0; i < glowingBoardMats.length; i++) {
      glowingBoardMats[i].emissiveIntensity = THREE.MathUtils.lerp(0.22, 1.05, warmLit);
    }

    // Rotate Paheli Chowk "?" fountain sculpture smoothly
    pcQuestionMark.rotation.y = elapsed * 0.65;
    pcQuestionMark.position.y = 3.6 + Math.sin(elapsed * 2.2) * 0.14;

    // Alternating police beacons on Case Thana roof
    const redPulse = Math.sin(elapsed * 7.5) > 0 ? 1 : 0.15;
    const bluePulse = Math.sin(elapsed * 7.5) <= 0 ? 1 : 0.15;
    redBeaconMat.emissiveIntensity = (0.7 + warmLit * 2.2) * redPulse;
    blueBeaconMat.emissiveIntensity = (0.7 + warmLit * 2.2) * bluePulse;

    // Gentle swing motion in Bazi Park
    for (let i = 0; i < swingPivots.length; i++) {
      const sp = swingPivots[i];
      sp.rotation.x = Math.sin(elapsed * 2.1 + sp.userData.phaseOffset) * 0.42;
    }

    // Hidden daily Khazana glowing '?' float & shimmer
    if (khazanaGroup.visible) {
      khazanaGroup.position.y = 1.65 + Math.sin(elapsed * 2.8) * 0.28;
      khazanaMesh.rotation.y = elapsed * 1.45;
      khazanaMat.emissiveIntensity = 1.2 + warmLit * 1.6 + Math.sin(elapsed * 4.2) * 0.45;
      khazanaHaloMat.opacity = 0.7 + Math.sin(elapsed * 3.6) * 0.22;
      const hs = 4.4 + Math.sin(elapsed * 3.1) * 0.55;
      khazanaHalo.scale.set(hs, hs, 1);
    }
  }

  return {
    update,
    updateTopJasoos: renderTopJasoosBoard,
    setKhazanaState,
    getKhazanaSpot: () => ({ ...activeKhazanaSpot, visible: khazanaGroup.visible }),
    getInteractiveMeshes: () => interactiveMeshes,
    getNearestAtm,
    getPlaces: () => PLACES,
    getAtms: () => ATM_BOOTHS,
    atmChassisInst,
    lanternGlobeInst,
  };
}
