import * as THREE from '../lib/three.min.js';
import { createCarEnvTexture, mergeBufferGeometries } from './carFactory.js';
import {
  CITY_HALF_SIZE,
  CITY_GATE,
  RIVER_Z_MIN,
  RIVER_Z_MAX,
  RIVER_Z_CENTER,
  NS_ROADS,
  EW_ROADS,
  BRIDGE_X_CENTERS,
  NEIGHBOURHOODS,
  PARK_BLOCKS,
  PLOTS,
  buildRoadGraph,
  getGroundHeightAt,
} from './cityLayout.js';

export function selectGateNewResidents(residents = [], todayStr = '', maxCount = 4) {
  const list = Array.isArray(residents) ? residents.filter((r) => r && r.username) : [];
  if (list.length === 0) {
    return { mode: 'empty', date: null, residents: [], totalMatched: 0 };
  }
  const todayMatches = todayStr ? list.filter((r) => r.date === todayStr) : [];
  if (todayMatches.length > 0) {
    return {
      mode: 'today',
      date: todayStr,
      residents: todayMatches.slice(-maxCount).reverse(),
      totalMatched: todayMatches.length,
    };
  }
  const dated = list.filter((r) => typeof r.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.date));
  if (dated.length > 0) {
    let latestDate = dated[0].date;
    for (let i = 1; i < dated.length; i++) {
      if (dated[i].date > latestDate) latestDate = dated[i].date;
    }
    const latestGroup = dated.filter((r) => r.date === latestDate);
    return {
      mode: 'latest',
      date: latestDate,
      residents: latestGroup.slice(-maxCount).reverse(),
      totalMatched: latestGroup.length,
    };
  }
  const fallback = list.slice(-maxCount).reverse();
  return {
    mode: 'latest',
    date: null,
    residents: fallback,
    totalMatched: fallback.length,
  };
}

export const DAY_CYCLE_DURATION_SEC = 210; // Smooth 3.5-minute day-evening-night-dawn loop
export const DAY_PRESET_PHASE = 0.18;
export const EVENING_PRESET_PHASE = 0.48;
export const NIGHT_PRESET_PHASE = 0.74;

function smoothstep01(edge0, edge1, x) {
  const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

export function evaluateDayNightCycle(rawPhase) {
  const p = ((Number.isFinite(rawPhase) ? rawPhase : DAY_PRESET_PHASE) % 1 + 1) % 1;
  let nightMix = 0;
  let eveningMix = 0;

  if (p < 0.36) {
    nightMix = 0;
    eveningMix = 0;
  } else if (p < 0.48) {
    eveningMix = smoothstep01(0.36, 0.48, p);
  } else if (p < 0.62) {
    const t = smoothstep01(0.48, 0.62, p);
    eveningMix = 1 - t;
    nightMix = t;
  } else if (p < 0.86) {
    nightMix = 1;
    eveningMix = 0;
  } else if (p < 0.94) {
    const t = smoothstep01(0.86, 0.94, p);
    nightMix = 1 - t;
    eveningMix = t * 0.75;
  } else {
    const t = smoothstep01(0.94, 1.0, p);
    nightMix = 0;
    eveningMix = (1 - t) * 0.75;
  }

  const mode = nightMix >= 0.5 ? 'night' : eveningMix >= 0.45 ? 'evening' : 'day';
  return { phase: p, nightMix, eveningMix, mode };
}

// Procedural crisp glass curtain-wall texture (day reflection + night warm window mask)
function createGlassTextures() {
  const w = 128;
  const h = 256;

  const diffCanvas = document.createElement('canvas');
  diffCanvas.width = w;
  diffCanvas.height = h;
  const dctx = diffCanvas.getContext('2d');

  const emitCanvas = document.createElement('canvas');
  emitCanvas.width = w;
  emitCanvas.height = h;
  const ectx = emitCanvas.getContext('2d');

  dctx.fillStyle = '#92b9de';
  dctx.fillRect(0, 0, w, h);
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, w, h);

  const cols = 8;
  const rows = 20;
  const cw = w / cols;
  const rh = h / rows;

  let seed = 42;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const lit = rand();
      const shade = 0.84 + rand() * 0.24;
      dctx.fillStyle = `rgb(${Math.round(156 * shade)}, ${Math.round(200 * shade)}, ${Math.round(238 * shade)})`;
      dctx.fillRect(c * cw + 2, r * rh + 2, cw - 4, rh - 4);

      if (lit > 0.38) {
        const warm = rand() > 0.24;
        ectx.fillStyle = warm
          ? `rgba(255, 214, 125, ${0.58 + rand() * 0.42})`
          : `rgba(175, 224, 255, ${0.42 + rand() * 0.4})`;
        ectx.fillRect(c * cw + 2, r * rh + 2, cw - 4, rh - 4);
      }
    }
  }

  const map = new THREE.CanvasTexture(diffCanvas);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;

  const emissiveMap = new THREE.CanvasTexture(emitCanvas);
  emissiveMap.wrapS = THREE.RepeatWrapping;
  emissiveMap.wrapT = THREE.RepeatWrapping;
  emissiveMap.colorSpace = THREE.SRGBColorSpace;

  return { map, emissiveMap };
}

function createGlowDiscTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255, 224, 120, 0.96)');
  grad.addColorStop(0.42, 'rgba(255, 198, 72, 0.38)');
  grad.addColorStop(1, 'rgba(255, 180, 40, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createKhaaliPlotSignTexture() {
  const w = 128;
  const h = 64;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#fef6dc';
  ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#ffd400';
  ctx.fillRect(4, 4, w - 8, 12);
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, w - 4, h - 4);

  ctx.fillStyle = '#11151f';
  ctx.font = '800 16px "Nunito", system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('KHAALI PLOT', w / 2, 39);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Extruded sculpted 3D '?' logo mark for Bazi Tower crown
function createQuestionMarkMesh(material) {
  const group = new THREE.Group();

  const curveShape = new THREE.Shape();
  curveShape.moveTo(-3.1, 3.4);
  curveShape.bezierCurveTo(-3.1, 6.8, -0.5, 8.2, 2.4, 8.2);
  curveShape.bezierCurveTo(5.6, 8.2, 7.6, 6.1, 7.6, 3.5);
  curveShape.bezierCurveTo(7.6, 1.0, 5.7, -0.3, 3.6, -1.4);
  curveShape.bezierCurveTo(2.3, -2.0, 1.9, -2.7, 1.9, -4.0);
  curveShape.lineTo(-1.2, -4.0);
  curveShape.bezierCurveTo(-1.2, -1.4, -0.1, -0.1, 1.6, 0.9);
  curveShape.bezierCurveTo(3.1, 1.7, 4.0, 2.4, 4.0, 3.5);
  curveShape.bezierCurveTo(4.0, 4.6, 3.1, 5.3, 1.9, 5.3);
  curveShape.bezierCurveTo(0.6, 5.3, -0.1, 4.4, -0.1, 3.2);
  curveShape.lineTo(-3.1, 3.4);

  const hookGeo = new THREE.ExtrudeGeometry(curveShape, {
    depth: 2.5,
    bevelEnabled: true,
    bevelThickness: 0.4,
    bevelSize: 0.34,
    bevelSegments: 2,
    curveSegments: 16,
  });
  hookGeo.center();
  const hookMesh = new THREE.Mesh(hookGeo, material);
  hookMesh.position.set(0, 3.2, 0);
  hookMesh.castShadow = true;
  group.add(hookMesh);

  const dotGeo = new THREE.CylinderGeometry(1.9, 1.9, 2.8, 18);
  dotGeo.rotateX(Math.PI / 2);
  const dotMesh = new THREE.Mesh(dotGeo, material);
  dotMesh.position.set(-0.2, -5.0, 0);
  dotMesh.castShadow = true;
  group.add(dotMesh);

  return group;
}

export function buildCityWorld(scene) {
  const worldGroup = new THREE.Group();
  scene.add(worldGroup);

  const sharedTimeUniform = { value: 0 };

  // 1. Sky Dome Shader (Bright azure day + Sun -> Warm golden/orange sunset evening -> Deep starry moonlit night + rain tint)
  const skyUniforms = {
    uNight: { value: 0 },
    uEvening: { value: 0 },
    uRain: { value: 0 },
    uTime: sharedTimeUniform,
    uSunDir: { value: new THREE.Vector3(-0.46, 0.54, -0.52).normalize() },
    uSpace: { value: 0 },
    uCamPos: { value: new THREE.Vector3() },
  };
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: skyUniforms,
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uNight;
      uniform float uEvening;
      uniform float uRain;
      uniform float uTime;
      uniform vec3 uSunDir;
      uniform float uSpace;
      uniform vec3 uCamPos;
      varying vec3 vWorldPos;
      float hash(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }
      void main() {
        vec3 dir = normalize(vWorldPos - uCamPos);
        float h = clamp(dir.y, 0.0, 1.0);
        float rainAmt = clamp(uRain, 0.0, 1.0);
        vec3 sunDir = normalize(uSunDir);
        float sunDot = max(dot(dir, sunDir), 0.0);

        vec3 dayTop = vec3(0.16, 0.52, 0.92);
        vec3 dayMid = vec3(0.42, 0.75, 0.98);
        vec3 dayHorizon = vec3(0.80, 0.93, 1.00);
        vec3 dayCol = mix(dayHorizon, dayMid, smoothstep(0.0, 0.28, h));
        dayCol = mix(dayCol, dayTop, smoothstep(0.22, 0.82, h));

        vec3 eveTop = vec3(0.17, 0.24, 0.52);
        vec3 eveMid = vec3(0.88, 0.44, 0.34);
        vec3 eveHorizon = vec3(1.00, 0.64, 0.26);
        vec3 eveCol = mix(eveHorizon, eveMid, smoothstep(0.0, 0.26, h));
        eveCol = mix(eveCol, eveTop, smoothstep(0.20, 0.78, h));

        vec3 nightTop = vec3(0.02, 0.04, 0.13);
        vec3 nightHorizon = vec3(0.09, 0.16, 0.34);
        vec3 nightCol = mix(nightHorizon, nightTop, pow(h, 0.58));

        vec3 col = mix(dayCol, eveCol, clamp(uEvening, 0.0, 1.0));
        col = mix(col, nightCol, clamp(uNight, 0.0, 1.0));

        // Visible Cartoon Sun (warm bright gold by day -> rich glowing sunset orange at evening)
        float sunVis = (1.0 - smoothstep(0.15, 0.85, uNight)) * (1.0 - rainAmt * 0.82) * smoothstep(-0.04, 0.06, dir.y);
        if (sunVis > 0.01) {
          float sunHaloWide = pow(sunDot, 7.0);
          float sunHaloTight = pow(sunDot, 48.0);
          float sunDisc = smoothstep(0.9964, 0.9982, sunDot);
          vec3 daySunGlow = vec3(1.0, 0.96, 0.74);
          vec3 eveSunGlow = vec3(1.0, 0.52, 0.14);
          vec3 sunGlowCol = mix(daySunGlow, eveSunGlow, clamp(uEvening, 0.0, 1.0));
          vec3 sunCoreCol = mix(vec3(1.0, 0.99, 0.88), vec3(1.0, 0.45, 0.08), clamp(uEvening, 0.0, 1.0));
          col += sunGlowCol * (sunHaloWide * (0.22 + 0.38 * uEvening) + sunHaloTight * 0.55) * sunVis;
          col = mix(col, sunCoreCol, sunDisc * sunVis * 0.96);
        }

        vec3 rainDayCol = mix(vec3(0.58, 0.67, 0.76), vec3(0.36, 0.46, 0.58), pow(h, 0.6));
        vec3 rainEveCol = mix(vec3(0.46, 0.38, 0.42), vec3(0.22, 0.24, 0.36), pow(h, 0.6));
        vec3 rainNightCol = mix(vec3(0.06, 0.10, 0.20), vec3(0.02, 0.03, 0.09), pow(h, 0.6));
        vec3 rainSky = mix(rainDayCol, rainEveCol, clamp(uEvening, 0.0, 1.0));
        rainSky = mix(rainSky, rainNightCol, clamp(uNight, 0.0, 1.0));
        col = mix(col, rainSky, rainAmt * 0.72);

        // Soft glowing night moon + twinkling stars
        float moonVis = smoothstep(0.32, 0.90, uNight) * (1.0 - rainAmt * 0.75);
        if (moonVis > 0.02 && h > 0.05) {
          vec3 moonDir = normalize(vec3(0.42, 0.54, -0.52));
          float moonDot = max(dot(dir, moonDir), 0.0);
          float moonDisc = smoothstep(0.9978, 0.9989, moonDot);
          float moonHalo = pow(moonDot, 36.0);
          col += vec3(0.66, 0.80, 1.0) * moonHalo * 0.28 * moonVis;
          col = mix(col, vec3(0.94, 0.97, 1.0), moonDisc * moonVis * 0.92);
        }

        float starVis = clamp(max(uNight + uEvening * 0.22, uSpace), 0.0, 1.0) * (1.0 - rainAmt * 0.85 * (1.0 - uSpace));
        if (starVis > 0.08 && h > 0.10) {
          vec3 grid = floor(dir * 260.0);
          float s = hash(grid);
          if (s > 0.9942) {
            float twinkle = 0.65 + 0.35 * sin(uTime * 2.4 + s * 100.0);
            col += vec3(0.88, 0.92, 1.0) * twinkle * smoothstep(0.08, 0.65, starVis) * smoothstep(0.10, 0.40, h);
          }
        }
        // Space: aasmaan gehra kaala, neeche halki neeli atmosphere glow
        vec3 spaceCol = mix(vec3(0.05, 0.10, 0.28), vec3(0.0, 0.0, 0.02), smoothstep(-0.25, 0.45, dir.y));
        col = mix(col, spaceCol, clamp(uSpace, 0.0, 1.0));
        if (uSpace > 0.05) {
          vec3 grid2 = floor(dir * 320.0);
          float s2 = hash(grid2);
          if (s2 > 0.9925) {
            float tw2 = 0.7 + 0.3 * sin(uTime * 2.0 + s2 * 140.0);
            col += vec3(0.9, 0.94, 1.0) * tw2 * uSpace;
          }
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const skyMesh = new THREE.Mesh(new THREE.SphereGeometry(6500, 24, 16), skyMat);
  skyMesh.frustumCulled = false;
  worldGroup.add(skyMesh);

  // Solar System (heli se bohat upar jaane par dikhta hai)
  const solarGroup = new THREE.Group();
  solarGroup.position.set(0, 1920, -780);
  solarGroup.scale.setScalar(1.3);
  solarGroup.visible = false;
  const solarPlanets = [];
  {
    const sunMesh = new THREE.Mesh(
      new THREE.SphereGeometry(175, 28, 20),
      new THREE.MeshBasicMaterial({ color: 0xffc93c, fog: false })
    );
    solarGroup.add(sunMesh);
    const glow = new THREE.Mesh(
      new THREE.SphereGeometry(215, 24, 16),
      new THREE.MeshBasicMaterial({ color: 0xff9d2e, transparent: true, opacity: 0.22, fog: false, depthWrite: false })
    );
    solarGroup.add(glow);
    const planetDefs = [
      [300, 16, 0xb8a89a, 0.55], [430, 26, 0xe8c47a, 0.42], [580, 28, 0x3d7bd9, 0.34],
      [730, 22, 0xd95f33, 0.28], [950, 74, 0xd9b380, 0.18], [1220, 62, 0xe6d3a3, 0.14],
      [1470, 44, 0x7fd4d9, 0.10], [1680, 42, 0x3d5bd9, 0.08],
    ];
    planetDefs.forEach(([orbitR, r, color, speed], i) => {
      const ringPts = [];
      for (let a = 0; a <= 72; a++) {
        const t = (a / 72) * Math.PI * 2;
        ringPts.push(new THREE.Vector3(Math.cos(t) * orbitR, 0, Math.sin(t) * orbitR));
      }
      const ring = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(ringPts),
        new THREE.LineBasicMaterial({ color: 0x8fb8ff, transparent: true, opacity: 0.35, fog: false })
      );
      solarGroup.add(ring);
      const pivot = new THREE.Group();
      pivot.rotation.y = i * 1.7;
      const planet = new THREE.Mesh(
        new THREE.SphereGeometry(r, 22, 16),
        new THREE.MeshLambertMaterial({ color, emissive: color, emissiveIntensity: 0.7, fog: false })
      );
      planet.position.x = orbitR;
      pivot.add(planet);
      if (i === 5) { // Saturn rings
        const satRing = new THREE.Mesh(
          new THREE.RingGeometry(r * 1.45, r * 2.3, 40),
          new THREE.MeshBasicMaterial({ color: 0xf2e2b8, transparent: true, opacity: 0.75, side: THREE.DoubleSide, fog: false })
        );
        satRing.rotation.x = Math.PI / 2.4;
        planet.add(satRing);
      }
      solarGroup.add(pivot);
      solarPlanets.push({ pivot, planet, speed });
    });
    solarGroup.rotation.x = 0.32;
  }
  worldGroup.add(solarGroup);

  // Earth globe (space se neeche poori gol Earth) + baadal layer
  const earthGroup = new THREE.Group();
  earthGroup.visible = false;
  {
    const cnv = document.createElement('canvas');
    cnv.width = 512; cnv.height = 256;
    const g = cnv.getContext('2d');
    g.fillStyle = '#1d5fc4'; g.fillRect(0, 0, 512, 256);
    g.fillStyle = '#2e9e5b';
    const blobs = [[70,80,55],[120,150,40],[210,70,48],[260,140,62],[340,90,44],[400,160,52],[460,80,36],[180,190,34],[320,200,30]];
    for (const [x,y,r] of blobs) {
      g.beginPath(); if (g.ellipse) g.ellipse(x, y, r, r*0.62, 0.4, 0, Math.PI*2); else g.arc(x, y, r, 0, Math.PI*2); g.fill();
      g.beginPath(); if (g.ellipse) g.ellipse(x+r*0.5, y+r*0.3, r*0.55, r*0.4, -0.3, 0, Math.PI*2); else g.arc(x+r*0.5, y+r*0.3, r*0.55, 0, Math.PI*2); g.fill();
    }
    g.fillStyle = 'rgba(255,255,255,0.85)';
    g.fillRect(0, 0, 512, 16); g.fillRect(0, 238, 512, 18);
    g.fillStyle = 'rgba(255,255,255,0.35)';
    for (let i = 0; i < 46; i++) {
      const x = (i * 97) % 512, y = 30 + ((i * 53) % 196);
      g.beginPath(); if (g.ellipse) g.ellipse(x, y, 26, 7, 0.2, 0, Math.PI*2); else g.arc(x, y, 26, 0, Math.PI*2); g.fill();
    }
    const earthTex = new THREE.CanvasTexture(cnv);
    const earth = new THREE.Mesh(
      new THREE.SphereGeometry(1180, 40, 28),
      new THREE.MeshLambertMaterial({ map: earthTex, emissive: 0x1d4e89, emissiveIntensity: 0.7, transparent: true, opacity: 0, fog: false })
    );
    earth.position.set(0, -1190, -180);
    earth.name = 'baziEarth';
    earthGroup.add(earth);
    const atmo = new THREE.Mesh(
      new THREE.SphereGeometry(1225, 40, 28),
      new THREE.MeshBasicMaterial({ color: 0x5db2ff, transparent: true, opacity: 0, fog: false, depthWrite: false, side: THREE.BackSide })
    );
    atmo.position.copy(earth.position);
    atmo.name = 'baziAtmo';
    earthGroup.add(atmo);
    // Baadal layer sheher ke upar
    const cloudMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, fog: false, depthWrite: false });
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      const rad = 190 + (i % 5) * 85;
      const cloud = new THREE.Group();
      const cr = 40 + (i % 4) * 13;
      for (const [ox, oy, oz, s] of [[0,0,0,1],[-cr*0.75,-cr*0.12,cr*0.2,0.72],[cr*0.8,-cr*0.1,-cr*0.15,0.78],[cr*0.1,cr*0.42,0,0.62]]) {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(cr * s, 16, 12), cloudMat);
        puff.scale.y = 0.68; puff.position.set(ox, oy, oz); cloud.add(puff);
      }
      cloud.position.set(Math.cos(a) * rad, 300 + (i % 3) * 26, Math.sin(a) * rad);
      cloud.name = 'baziCloud';
      earthGroup.add(cloud);
    }
    earthGroup.userData.cloudMat = cloudMat;
  }
  worldGroup.add(earthGroup);


  // 2. Lights (with smooth Day / Warm Evening / Night transitions + crisp dynamic soft shadow follow)
  const hemiLight = new THREE.HemisphereLight(0xdff2ff, 0x4b6344, 0.96);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff7e6, 1.85);
  sunLight.position.set(135, 195, 110);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 20;
  sunLight.shadow.camera.far = 560;
  const shadowSpan = 205;
  sunLight.shadow.camera.left = -shadowSpan;
  sunLight.shadow.camera.right = shadowSpan;
  sunLight.shadow.camera.top = shadowSpan;
  sunLight.shadow.camera.bottom = -shadowSpan;
  sunLight.shadow.bias = -0.00055;
  sunLight.shadow.normalBias = 0.03;
  sunLight.shadow.radius = 2.6;
  scene.add(sunLight);
  scene.add(sunLight.target);

  // 3. Animated Flowing River & Shimmering Bay Ocean
  const waterUniforms = {
    uTime: sharedTimeUniform,
    uNight: { value: 0 },
    uEvening: { value: 0 },
    uRain: { value: 0 },
  };
  const waterMat = new THREE.ShaderMaterial({
    uniforms: waterUniforms,
    vertexShader: `
      varying vec3 vWorld;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uNight;
      uniform float uEvening;
      uniform float uRain;
      varying vec3 vWorld;
      void main() {
        float inRiver = step(36.0, vWorld.z) * step(vWorld.z, 60.0);
        float flowX = vWorld.x - uTime * (1.8 + 2.4 * inRiver);
        float w1 = sin(flowX * 0.32) * cos(vWorld.z * 0.42 - uTime * 1.1);
        float w2 = sin(flowX * 0.68 + vWorld.z * 0.55 - uTime * 2.0);
        float streak = sin(vWorld.z * 1.4) * sin(flowX * 0.24) * inRiver;
        float rainPatter = sin(vWorld.x * 2.1 + uTime * 7.5) * cos(vWorld.z * 2.3 - uTime * 6.5) * clamp(uRain, 0.0, 1.0) * 0.45;
        float ripple = (w1 + w2) * 0.5 + streak * 0.35 + rainPatter;

        float bankFoam = (smoothstep(1.2, 0.0, abs(vWorld.z - 38.2)) + smoothstep(1.2, 0.0, abs(vWorld.z - 57.8)))
                         * step(-296.0, vWorld.x) * step(vWorld.x, 296.0)
                         * (0.45 + 0.35 * sin(flowX * 0.9));

        vec3 dayBase = vec3(0.10, 0.50, 0.76);
        vec3 dayHi = vec3(0.30, 0.72, 0.92);
        vec3 dayCol = mix(dayBase, dayHi, smoothstep(0.22, 0.9, ripple));
        dayCol = mix(dayCol, vec3(0.86, 0.96, 1.0), clamp(bankFoam * 0.42, 0.0, 0.42));

        vec3 eveBase = vec3(0.18, 0.34, 0.54);
        vec3 eveHi = vec3(0.95, 0.62, 0.36);
        vec3 eveCol = mix(eveBase, eveHi, smoothstep(0.25, 0.92, ripple) * 0.68);
        eveCol = mix(eveCol, vec3(1.0, 0.85, 0.68), clamp(bankFoam * 0.35, 0.0, 0.35));

        vec3 nightBase = vec3(0.03, 0.09, 0.21);
        vec3 nightHi = vec3(0.09, 0.22, 0.44);
        vec3 nightCol = mix(nightBase, nightHi, smoothstep(0.2, 0.9, ripple));
        nightCol = mix(nightCol, vec3(0.28, 0.48, 0.72), clamp(bankFoam * 0.25, 0.0, 0.25));

        vec3 col = mix(dayCol, eveCol, clamp(uEvening, 0.0, 1.0));
        col = mix(col, nightCol, clamp(uNight, 0.0, 1.0));
        col = mix(col, vec3(0.14, 0.26, 0.38) * (1.0 - 0.55 * uNight), clamp(uRain, 0.0, 1.0) * 0.32);
        // Space: aasmaan gehra kaala, neeche halki neeli atmosphere glow
        vec3 spaceCol = mix(vec3(0.05, 0.10, 0.28), vec3(0.0, 0.0, 0.02), smoothstep(-0.25, 0.45, dir.y));
        col = mix(col, spaceCol, clamp(uSpace, 0.0, 1.0));
        if (uSpace > 0.05) {
          vec3 grid2 = floor(dir * 320.0);
          float s2 = hash(grid2);
          if (s2 > 0.9925) {
            float tw2 = 0.7 + 0.3 * sin(uTime * 2.0 + s2 * 140.0);
            col += vec3(0.9, 0.94, 1.0) * tw2 * uSpace;
          }
        }
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const waterPlane = new THREE.Mesh(new THREE.CircleGeometry(1180, 56), waterMat);
  waterPlane.rotation.x = -Math.PI / 2;
  waterPlane.position.y = -0.75;
  worldGroup.add(waterPlane);

  // 4. Expanded City Island Ground (North: -294..38, South: 58..294)
  const groundMat = new THREE.MeshLambertMaterial({ color: 0x67a852 });
  const seawallMat = new THREE.MeshLambertMaterial({ color: 0xc2c9d4 });
  const promenadeMat = new THREE.MeshLambertMaterial({ color: 0xe3dfd5 });

  const northDepth = RIVER_Z_MIN - -CITY_HALF_SIZE; // 332m
  const northIsland = new THREE.Mesh(new THREE.BoxGeometry(CITY_HALF_SIZE * 2, 2.0, northDepth), groundMat);
  northIsland.position.set(0, -1.0, (-CITY_HALF_SIZE + RIVER_Z_MIN) / 2);
  northIsland.receiveShadow = true;
  worldGroup.add(northIsland);

  const southDepth = CITY_HALF_SIZE - RIVER_Z_MAX; // 236m
  const southIsland = new THREE.Mesh(new THREE.BoxGeometry(CITY_HALF_SIZE * 2, 2.0, southDepth), groundMat);
  southIsland.position.set(0, -1.0, (RIVER_Z_MAX + CITY_HALF_SIZE) / 2);
  southIsland.receiveShadow = true;
  worldGroup.add(southIsland);

  // Stone seawalls + riverside promenades lining North & South banks
  for (const rz of [RIVER_Z_MIN, RIVER_Z_MAX]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(CITY_HALF_SIZE * 2, 1.4, 1.6), seawallMat);
    wall.position.set(0, -0.5, rz);
    worldGroup.add(wall);

    const promZ = rz < RIVER_Z_CENTER ? rz - 2.3 : rz + 2.3;
    const prom = new THREE.Mesh(new THREE.BoxGeometry(CITY_HALF_SIZE * 2 - 6, 0.16, 3.2), promenadeMat);
    prom.position.set(0, 0.08, promZ);
    prom.receiveShadow = true;
    worldGroup.add(prom);
  }

  // Waterfront railing posts along the river (Instanced)
  const railPostPositions = [];
  for (let x = -CITY_HALF_SIZE + 8; x <= CITY_HALF_SIZE - 8; x += 6) {
    if (BRIDGE_X_CENTERS.some((bx) => Math.abs(x - bx) < 6.4)) continue;
    railPostPositions.push({ x, z: RIVER_Z_MIN - 0.9 });
    railPostPositions.push({ x, z: RIVER_Z_MAX + 0.9 });
  }
  const rPostGeo = new THREE.BoxGeometry(0.18, 0.85, 0.18);
  rPostGeo.translate(0, 0.42, 0);
  const rPostMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
  const rPostInst = new THREE.InstancedMesh(rPostGeo, rPostMat, railPostPositions.length);
  const dummy = new THREE.Object3D();
  railPostPositions.forEach((rp, i) => {
    dummy.position.set(rp.x, 0.1, rp.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    rPostInst.setMatrixAt(i, dummy.matrix);
  });
  worldGroup.add(rPostInst);

  const wetRoadEnvMap = createCarEnvTexture();

  // Subtle neighbourhood curb & world-space tiled footpath material
  const sidewalkMat = new THREE.MeshStandardMaterial({
    color: 0xdbe0e8,
    roughness: 0.92,
    metalness: 0.04,
    envMap: wetRoadEnvMap,
    envMapIntensity: 0.14,
  });
  sidewalkMat.customProgramCacheKey = () => 'bazi-sidewalk-pavers';
  sidewalkMat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSwWorld;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vec4 swWp = vec4(transformed, 1.0);
         #ifdef USE_INSTANCING
           swWp = instanceMatrix * swWp;
         #endif
         vSwWorld = (modelMatrix * swWp).xyz;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSwWorld;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         vec2 tileUv = fract(vSwWorld.xz * 0.55);
         float seam = step(tileUv.x, 0.06) + step(tileUv.y, 0.06);
         float checker = mod(floor(vSwWorld.x * 0.55) + floor(vSwWorld.z * 0.55), 2.0);
         diffuseColor.rgb *= 1.0 - clamp(seam, 0.0, 1.0) * 0.08 + (checker - 0.5) * 0.025;`
      );
  };
  const nhCurbMaterials = {
    case: new THREE.MeshLambertMaterial({ color: NEIGHBOURHOODS.case.curbTint }),
    hisaab: new THREE.MeshLambertMaterial({ color: NEIGHBOURHOODS.hisaab.curbTint }),
    kahani: new THREE.MeshLambertMaterial({ color: NEIGHBOURHOODS.kahani.curbTint }),
  };

  // 5. Raised Sidewalks, Asphalt Roads, Lane Dashes & Zebra Crossings (Instanced across full expanded grid)
  const roadMat = new THREE.MeshStandardMaterial({
    color: 0x2b303b,
    roughness: 0.88,
    metalness: 0.06,
    envMap: wetRoadEnvMap,
    envMapIntensity: 0.22,
  });
  const roadGroup = new THREE.Group();
  worldGroup.add(roadGroup);

  const minXRoad = NS_ROADS[0] - 6;
  const maxXRoad = NS_ROADS[NS_ROADS.length - 1] + 6;
  const minZRoad = EW_ROADS[0] - 6;
  const maxZRoad = EW_ROADS[EW_ROADS.length - 1] + 6;

  const northRoadLen = 36 - minZRoad;
  const northRoadMidZ = (minZRoad + 36) * 0.5;
  const southRoadLen = maxZRoad - 60;
  const southRoadMidZ = (60 + maxZRoad) * 0.5;
  const ewFullWidth = maxXRoad - minXRoad;
  const ewCenterX = (minXRoad + maxXRoad) * 0.5;

  const roadRects = [];
  const walkRects = [];

  for (const rx of NS_ROADS) {
    roadRects.push({ x: rx, y: 0.064, z: northRoadMidZ, w: 9.2, d: northRoadLen });
    walkRects.push({ x: rx, y: 0.028, z: northRoadMidZ, w: 12.4, d: northRoadLen + 2 });
    roadRects.push({ x: rx, y: 0.064, z: southRoadMidZ, w: 9.2, d: southRoadLen });
    walkRects.push({ x: rx, y: 0.028, z: southRoadMidZ, w: 12.4, d: southRoadLen + 2 });
  }

  for (const rz of EW_ROADS) {
    if (rz === -82) {
      const leftLen = -38 - minXRoad;
      const leftMid = (minXRoad + -38) * 0.5;
      const rightLen = maxXRoad - 38;
      const rightMid = (38 + maxXRoad) * 0.5;
      roadRects.push({ x: leftMid, y: 0.066, z: rz, w: leftLen, d: 9.2 });
      walkRects.push({ x: leftMid, y: 0.028, z: rz, w: leftLen + 2, d: 12.4 });
      roadRects.push({ x: rightMid, y: 0.066, z: rz, w: rightLen, d: 9.2 });
      walkRects.push({ x: rightMid, y: 0.028, z: rz, w: rightLen + 2, d: 12.4 });
    } else {
      roadRects.push({ x: ewCenterX, y: 0.066, z: rz, w: ewFullWidth, d: 9.2 });
      walkRects.push({ x: ewCenterX, y: 0.028, z: rz, w: ewFullWidth + 4, d: 12.4 });
    }
  }

  const unitBoxGeo = new THREE.BoxGeometry(1, 1, 1);
  const unitPlaneGeo = new THREE.PlaneGeometry(1, 1);
  unitPlaneGeo.rotateX(-Math.PI / 2);

  const walkInst = new THREE.InstancedMesh(unitBoxGeo, sidewalkMat, walkRects.length);
  walkInst.receiveShadow = true;
  walkRects.forEach((r, idx) => {
    dummy.position.set(r.x, r.y, r.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(r.w, 0.056, r.d);
    dummy.updateMatrix();
    walkInst.setMatrixAt(idx, dummy.matrix);
  });
  roadGroup.add(walkInst);

  const roadInst = new THREE.InstancedMesh(unitPlaneGeo, roadMat, roadRects.length);
  roadInst.receiveShadow = true;
  roadRects.forEach((r, idx) => {
    dummy.position.set(r.x, r.y, r.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(r.w, 1, r.d);
    dummy.updateMatrix();
    roadInst.setMatrixAt(idx, dummy.matrix);
  });
  roadGroup.add(roadInst);

  // Central Bazi Roundabout Road Ring
  const roundWalk = new THREE.Mesh(new THREE.RingGeometry(13.8, 25.8, 48), sidewalkMat);
  roundWalk.rotation.x = -Math.PI / 2;
  roundWalk.position.y = 0.058;
  roadGroup.add(roundWalk);

  const roundRoad = new THREE.Mesh(new THREE.RingGeometry(15.2, 24.0, 48), roadMat);
  roundRoad.rotation.x = -Math.PI / 2;
  roundRoad.position.y = 0.069;
  roundRoad.receiveShadow = true;
  roadGroup.add(roundRoad);

  // Dashed center lane stripes (InstancedMesh — yellow lines across streets, bridges & roundabout)
  const dashPositions = [];
  for (const rx of NS_ROADS) {
    for (let z = EW_ROADS[0] + 6; z <= 24; z += 7.5) {
      if (Math.hypot(rx, z) < 25.5) continue;
      if (Math.abs(rx) < 38 && z >= -124 && z <= -38) continue;
      if (EW_ROADS.some((ez) => Math.abs(z - ez) < 6.8)) continue;
      dashPositions.push({ x: rx, y: 0.076, z, rotY: 0, tiltX: 0 });
    }
    for (let z = 72; z <= EW_ROADS[EW_ROADS.length - 1] - 6; z += 7.5) {
      if (EW_ROADS.some((ez) => Math.abs(z - ez) < 6.8)) continue;
      dashPositions.push({ x: rx, y: 0.076, z, rotY: 0, tiltX: 0 });
    }
  }
  for (const rz of EW_ROADS) {
    for (let x = NS_ROADS[0] + 6; x <= NS_ROADS[NS_ROADS.length - 1] - 6; x += 7.5) {
      if (Math.hypot(x, rz) < 25.5) continue;
      if (rz === -82 && Math.abs(x) < 42) continue;
      if (NS_ROADS.some((nx) => Math.abs(x - nx) < 6.8)) continue;
      dashPositions.push({ x, y: 0.076, z: rz, rotY: Math.PI / 2, tiltX: 0 });
    }
  }
  for (const bx of BRIDGE_X_CENTERS) {
    for (let z = RIVER_Z_MIN - 2; z <= RIVER_Z_MAX + 2; z += 4.8) {
      const y0 = getGroundHeightAt(bx, z - 0.5);
      const y1 = getGroundHeightAt(bx, z + 0.5);
      const tiltX = -Math.atan2(y1 - y0, 1.0);
      dashPositions.push({ x: bx, y: (y0 + y1) * 0.5 + 0.21, z, rotY: 0, tiltX });
    }
  }
  const rbDashCount = 16;
  for (let i = 0; i < rbDashCount; i++) {
    const ang = (i / rbDashCount) * Math.PI * 2;
    dashPositions.push({
      x: Math.cos(ang) * 19.6,
      y: 0.078,
      z: Math.sin(ang) * 19.6,
      rotY: -ang,
      tiltX: 0,
    });
  }

  const dashGeo = new THREE.PlaneGeometry(0.28, 2.8);
  dashGeo.rotateX(-Math.PI / 2);
  const dashMat = new THREE.MeshBasicMaterial({ color: 0xfde047 });
  const dashInst = new THREE.InstancedMesh(dashGeo, dashMat, dashPositions.length);
  dashPositions.forEach((d, idx) => {
    dummy.position.set(d.x, d.y, d.z);
    dummy.rotation.set(d.tiltX || 0, d.rotY, 0, 'YXZ');
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    dashInst.setMatrixAt(idx, dummy.matrix);
  });
  roadGroup.add(dashInst);

  // Crisp White Zebra Crossings + Stop Bars at intersections (InstancedMesh)
  const roadGraph = buildRoadGraph();
  const zebraStripes = [];
  for (const node of roadGraph.nodes) {
    if (!node.isIntersection) continue;
    const hasN = node.outEdges.some((e) => e.dirZ < -0.5);
    const hasS = node.outEdges.some((e) => e.dirZ > 0.5);
    const hasW = node.outEdges.some((e) => e.dirX < -0.5);
    const hasE = node.outEdges.some((e) => e.dirX > 0.5);

    const stripeOffsets = [-3.3, -2.0, -0.7, 0.7, 2.0, 3.3];
    if (hasN) {
      for (const ox of stripeOffsets) zebraStripes.push({ x: node.x + ox, z: node.z - 5.5, rotY: 0, sx: 1, sz: 1 });
      zebraStripes.push({ x: node.x + 2.1, z: node.z - 7.3, rotY: Math.PI / 2, sx: 0.55, sz: 1.75 });
    }
    if (hasS) {
      for (const ox of stripeOffsets) zebraStripes.push({ x: node.x + ox, z: node.z + 5.5, rotY: 0, sx: 1, sz: 1 });
      zebraStripes.push({ x: node.x - 2.1, z: node.z + 7.3, rotY: Math.PI / 2, sx: 0.55, sz: 1.75 });
    }
    if (hasW) {
      for (const oz of stripeOffsets) zebraStripes.push({ x: node.x - 5.5, z: node.z + oz, rotY: Math.PI / 2, sx: 1, sz: 1 });
      zebraStripes.push({ x: node.x - 7.3, z: node.z - 2.1, rotY: 0, sx: 0.55, sz: 1.75 });
    }
    if (hasE) {
      for (const oz of stripeOffsets) zebraStripes.push({ x: node.x + 5.5, z: node.z + oz, rotY: Math.PI / 2, sx: 1, sz: 1 });
      zebraStripes.push({ x: node.x + 7.3, z: node.z + 2.1, rotY: 0, sx: 0.55, sz: 1.75 });
    }
  }
  const zebraGeo = new THREE.PlaneGeometry(0.58, 2.2);
  zebraGeo.rotateX(-Math.PI / 2);
  const zebraMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
  const zebraInst = new THREE.InstancedMesh(zebraGeo, zebraMat, zebraStripes.length);
  zebraStripes.forEach((zb, idx) => {
    dummy.position.set(zb.x, 0.079, zb.z);
    dummy.rotation.set(0, zb.rotY, 0);
    dummy.scale.set(zb.sx, 1, zb.sz);
    dummy.updateMatrix();
    zebraInst.setMatrixAt(idx, dummy.matrix);
  });
  roadGroup.add(zebraInst);

  // 6. 5 Bridges Spanning the River (Arched decks + rails + Grand Cable Pylons + bridge lamps)
  const bridgeDeckMat = new THREE.MeshStandardMaterial({
    color: 0x383e4b,
    roughness: 0.86,
    metalness: 0.08,
    envMap: wetRoadEnvMap,
    envMapIntensity: 0.22,
  });
  const bridgeWhiteMat = new THREE.MeshLambertMaterial({ color: 0xf1f5f9 });
  const bridgeYellowMat = new THREE.MeshStandardMaterial({
    color: 0xffd400,
    emissive: 0xffc800,
    emissiveIntensity: 0.12,
    roughness: 0.3,
  });

  const deckTransforms = [];
  const railTransforms = [];
  const bridgeLamps = [];

  for (const bx of BRIDGE_X_CENTERS) {
    const isGrand = bx === 0;
    const spanLen = 30;
    const segments = 14;
    const peak = isGrand ? 2.8 : 1.5;

    for (let i = 0; i < segments; i++) {
      const t0 = i / segments;
      const t1 = (i + 1) / segments;
      const z0 = RIVER_Z_MIN - 5 + t0 * spanLen;
      const z1 = RIVER_Z_MIN - 5 + t1 * spanLen;
      const zm = (z0 + z1) * 0.5;
      const y0 = Math.sin(t0 * Math.PI) * peak;
      const y1 = Math.sin(t1 * Math.PI) * peak;
      const ym = (y0 + y1) * 0.5;
      const segLen = Math.hypot(z1 - z0, y1 - y0) + 0.16;
      const tilt = Math.atan2(y1 - y0, z1 - z0);

      deckTransforms.push({ x: bx, y: ym - 0.08, z: zm, tilt, len: segLen });
      for (const side of [-5.2, 5.2]) {
        railTransforms.push({ x: bx + side, y: ym + 0.42, z: zm, tilt, len: segLen });
      }
      if (i % 4 === 2) {
        bridgeLamps.push({ x: bx - 5.1, y: ym + 0.12, z: zm, rotY: 0 });
        bridgeLamps.push({ x: bx + 5.1, y: ym + 0.12, z: zm, rotY: Math.PI });
      }
    }

    if (isGrand) {
      for (const pz of [RIVER_Z_MIN + 2, RIVER_Z_MAX - 2]) {
        for (const side of [-5.2, 5.2]) {
          const pylon = new THREE.Mesh(new THREE.BoxGeometry(1.0, 20.5, 1.0), bridgeWhiteMat);
          pylon.position.set(bx + side * 0.92, 9.8, pz);
          pylon.rotation.z = side < 0 ? -0.1 : 0.1;
          pylon.castShadow = true;
          worldGroup.add(pylon);
        }
        const crossBeam = new THREE.Mesh(new THREE.BoxGeometry(10.4, 1.2, 1.05), bridgeYellowMat);
        crossBeam.position.set(bx, 17.6, pz);
        worldGroup.add(crossBeam);

        for (let c = 1; c <= 4; c++) {
          const anchorZ = pz + (pz < RIVER_Z_CENTER ? c * 3.1 : -c * 3.1);
          const t = (anchorZ - (RIVER_Z_MIN - 5)) / spanLen;
          const deckY = Math.sin(Math.max(0, Math.min(1, t)) * Math.PI) * peak + 0.35;
          for (const side of [-4.6, 4.6]) {
            const pTop = new THREE.Vector3(bx + side, 17.6, pz);
            const pBot = new THREE.Vector3(bx + side * 1.05, deckY, anchorZ);
            const len = pTop.distanceTo(pBot);
            const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, len, 6), bridgeWhiteMat);
            cable.position.copy(pTop).lerp(pBot, 0.5);
            cable.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), pBot.clone().sub(pTop).normalize());
            worldGroup.add(cable);
          }
        }
      }
    }
  }

  const deckInst = new THREE.InstancedMesh(unitBoxGeo, bridgeDeckMat, deckTransforms.length);
  deckInst.castShadow = true;
  deckInst.receiveShadow = true;
  deckTransforms.forEach((d, idx) => {
    dummy.position.set(d.x, d.y, d.z);
    dummy.rotation.set(-d.tilt, 0, 0);
    dummy.scale.set(11.0, 0.5, d.len);
    dummy.updateMatrix();
    deckInst.setMatrixAt(idx, dummy.matrix);
  });
  worldGroup.add(deckInst);

  const railInst = new THREE.InstancedMesh(unitBoxGeo, bridgeWhiteMat, railTransforms.length);
  railTransforms.forEach((r, idx) => {
    dummy.position.set(r.x, r.y, r.z);
    dummy.rotation.set(-r.tilt, 0, 0);
    dummy.scale.set(0.32, 0.72, r.len);
    dummy.updateMatrix();
    railInst.setMatrixAt(idx, dummy.matrix);
  });
  worldGroup.add(railInst);

  // 7. BAZI TOWER (Central Landmark at 0, 0 with huge glowing pulsing '?' & fluttering flags)
  const baziGroup = new THREE.Group();
  worldGroup.add(baziGroup);

  const baziTowerStoneMat = new THREE.MeshStandardMaterial({ color: 0xebe6db, roughness: 0.36, metalness: 0.08 });
  const baziPlazaMat = new THREE.MeshStandardMaterial({ color: 0x7a889c, roughness: 0.44, metalness: 0.1 });
  const benchSlateMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.45, metalness: 0.12 });
  const towerWhiteMat = new THREE.MeshStandardMaterial({ color: 0xf7f9fc, roughness: 0.3, metalness: 0.1 });
  const baziGlowYellowMat = new THREE.MeshStandardMaterial({
    color: 0xffd400,
    emissive: 0xffc800,
    emissiveIntensity: 0.45,
    roughness: 0.22,
    metalness: 0.18,
  });

  const plazaOuter = new THREE.Mesh(new THREE.CylinderGeometry(14.8, 15.4, 0.48, 48), baziPlazaMat);
  plazaOuter.position.y = 0.24;
  plazaOuter.receiveShadow = true;
  baziGroup.add(plazaOuter);

  const plazaRing = new THREE.Mesh(new THREE.RingGeometry(12.2, 13.6, 48), baziGlowYellowMat);
  plazaRing.rotation.x = -Math.PI / 2;
  plazaRing.position.y = 0.5;
  baziGroup.add(plazaRing);

  const plazaInner = new THREE.Mesh(new THREE.CylinderGeometry(9.6, 10.4, 0.6, 16), towerWhiteMat);
  plazaInner.position.y = 0.75;
  plazaInner.receiveShadow = true;
  baziGroup.add(plazaInner);

  const podium = new THREE.Mesh(new THREE.CylinderGeometry(7.2, 8.8, 6.2, 8), baziTowerStoneMat);
  podium.position.y = 4.0;
  podium.castShadow = true;
  podium.receiveShadow = true;
  baziGroup.add(podium);

  const shaft1 = new THREE.Mesh(new THREE.CylinderGeometry(5.0, 6.4, 27, 8), baziTowerStoneMat);
  shaft1.position.y = 20.5;
  shaft1.castShadow = true;
  baziGroup.add(shaft1);

  for (let i = 0; i < 4; i++) {
    const ang = (i * Math.PI) / 2 + Math.PI / 4;
    const rib = new THREE.Mesh(new THREE.BoxGeometry(1.05, 45, 1.4), towerWhiteMat);
    rib.position.set(Math.cos(ang) * 4.7, 26, Math.sin(ang) * 4.7);
    rib.rotation.y = -ang;
    rib.castShadow = true;
    baziGroup.add(rib);

    const fin = new THREE.Mesh(new THREE.BoxGeometry(0.28, 38, 0.35), baziGlowYellowMat);
    fin.position.set(Math.cos(ang) * 5.45, 25, Math.sin(ang) * 5.45);
    fin.rotation.y = -ang;
    baziGroup.add(fin);
  }

  const shaft2 = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 4.6, 18, 8), baziTowerStoneMat);
  shaft2.position.y = 43.0;
  shaft2.castShadow = true;
  baziGroup.add(shaft2);

  const crownRing1 = new THREE.Mesh(new THREE.TorusGeometry(4.8, 0.35, 10, 32), baziGlowYellowMat);
  crownRing1.rotation.x = Math.PI / 2;
  crownRing1.position.y = 34.0;
  baziGroup.add(crownRing1);

  const crownDeck = new THREE.Mesh(new THREE.CylinderGeometry(4.9, 3.6, 2.4, 16), towerWhiteMat);
  crownDeck.position.y = 53.0;
  crownDeck.castShadow = true;
  baziGroup.add(crownDeck);

  const crownRing2 = new THREE.Mesh(new THREE.TorusGeometry(5.05, 0.32, 10, 32), baziGlowYellowMat);
  crownRing2.rotation.x = Math.PI / 2;
  crownRing2.position.y = 53.6;
  baziGroup.add(crownRing2);

  const questionMark = createQuestionMarkMesh(baziGlowYellowMat);
  questionMark.position.set(0, 63.0, 0);
  questionMark.scale.set(1.22, 1.22, 1.22);
  baziGroup.add(questionMark);

  const glowTex = createGlowDiscTexture();
  const baziHaloMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: 0xffd400,
    transparent: true,
    opacity: 0.22,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const baziHalo = new THREE.Sprite(baziHaloMat);
  baziHalo.position.set(0, 63.0, 0);
  baziHalo.scale.set(34, 34, 1);
  baziGroup.add(baziHalo);

  const baziShaftHaloMat = new THREE.SpriteMaterial({
    map: glowTex,
    color: 0xffc800,
    transparent: true,
    opacity: 0.05,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const baziShaftHalo = new THREE.Sprite(baziShaftHaloMat);
  baziShaftHalo.position.set(0, 35.0, 0);
  baziShaftHalo.scale.set(24, 58, 1);
  baziGroup.add(baziShaftHalo);

  const baziPlazaGlowMat = new THREE.MeshBasicMaterial({
    map: glowTex,
    color: 0xffd400,
    transparent: true,
    opacity: 0.06,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const baziPlazaGlow = new THREE.Mesh(new THREE.PlaneGeometry(36, 36), baziPlazaGlowMat);
  baziPlazaGlow.rotation.x = -Math.PI / 2;
  baziPlazaGlow.position.y = 0.52;
  baziGroup.add(baziPlazaGlow);

  // 8. FLUTTERING FLAGS & STREET BANNERS (GPU cloth-ripple vertex shader)
  const flagMat = new THREE.MeshLambertMaterial({ color: 0xffd400, side: THREE.DoubleSide });
  flagMat.customProgramCacheKey = () => 'bazi-flag-wind';
  flagMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = sharedTimeUniform;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         float wavePin = clamp((transformed.x + 0.0) / 1.8, 0.0, 1.0);
         transformed.z += sin(transformed.x * 4.5 - uTime * 7.2) * 0.22 * wavePin;
         transformed.y += cos(transformed.x * 3.5 - uTime * 6.0) * 0.08 * wavePin;`
      );
  };

  const flagLocations = [
    { x: 10.5, z: 10.5, h: 6.5 },
    { x: -10.5, z: 10.5, h: 6.5 },
    { x: 10.5, z: -10.5, h: 6.5 },
    { x: -10.5, z: -10.5, h: 6.5 },
    { x: -12, z: -70, h: 6.5 },
    { x: 12, z: -70, h: 6.5 },
    { x: -12, z: -94, h: 6.5 },
    { x: 12, z: -94, h: 6.5 },
    { x: -94, z: -90, h: 6.0 },
    { x: 94, z: -90, h: 6.0 },
    { x: -94, z: 116, h: 6.0 },
    { x: 94, z: 116, h: 6.0 },
  ];
  const fPoleGeo = new THREE.CylinderGeometry(0.08, 0.1, 1, 6);
  fPoleGeo.translate(0, 0.5, 0);
  const fPoleInst = new THREE.InstancedMesh(fPoleGeo, bridgeWhiteMat, flagLocations.length);

  const flagClothGeo = new THREE.PlaneGeometry(1.9, 1.05, 8, 2);
  flagClothGeo.translate(0.95, 0, 0);
  const flagClothInst = new THREE.InstancedMesh(flagClothGeo, flagMat, flagLocations.length);

  flagLocations.forEach((fl, i) => {
    dummy.position.set(fl.x, 0.4, fl.z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, fl.h, 1);
    dummy.updateMatrix();
    fPoleInst.setMatrixAt(i, dummy.matrix);

    dummy.position.set(fl.x, fl.h - 0.15, fl.z);
    dummy.rotation.set(0, i * 0.6, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    flagClothInst.setMatrixAt(i, dummy.matrix);
  });
  worldGroup.add(fPoleInst, flagClothInst);

  // 9. DOWNTOWN FOUNTAIN PLAZA (Open plaza + animated fountain, no decorative buildings)
  const downtownGroup = new THREE.Group();
  worldGroup.add(downtownGroup);

  const glassTex = createGlassTextures();

  const plazaFloorMat = new THREE.MeshStandardMaterial({
    color: 0xe3e7ee,
    roughness: 0.9,
    metalness: 0.05,
    envMap: wetRoadEnvMap,
    envMapIntensity: 0.15,
  });
  const dtPlaza = new THREE.Mesh(new THREE.BoxGeometry(74, 0.28, 76), plazaFloorMat);
  dtPlaza.position.set(0, 0.14, -82);
  dtPlaza.receiveShadow = true;
  downtownGroup.add(dtPlaza);

  const dtPlazaRing = new THREE.Mesh(new THREE.RingGeometry(10.5, 11.4, 36), bridgeYellowMat);
  dtPlazaRing.rotation.x = -Math.PI / 2;
  dtPlazaRing.position.set(0, 0.29, -82);
  downtownGroup.add(dtPlazaRing);

  // Animated Fountains (Downtown + 4 Main Neighbourhood Parks)
  const fountainWaterMat = new THREE.MeshStandardMaterial({
    color: 0x38bdf8,
    emissive: 0x0ea5e9,
    emissiveIntensity: 0.18,
    roughness: 0.14,
    metalness: 0.22,
  });
  const animatedFountains = [];
  const sprayDrops = [];

  function buildFountain(fx, fz, scale = 1.0) {
    const fg = new THREE.Group();
    fg.position.set(fx, 0.25, fz);

    const rim = new THREE.Mesh(new THREE.CylinderGeometry(6.8 * scale, 7.2 * scale, 0.7, 28), bridgeWhiteMat);
    rim.position.y = 0.35;
    rim.receiveShadow = true;
    fg.add(rim);

    const pool = new THREE.Mesh(new THREE.CylinderGeometry(6.1 * scale, 6.1 * scale, 0.55, 28), fountainWaterMat);
    pool.position.y = 0.42;
    fg.add(pool);

    const tier1 = new THREE.Mesh(new THREE.CylinderGeometry(2.4 * scale, 2.9 * scale, 1.25, 20), bridgeWhiteMat);
    tier1.position.y = 1.0;
    fg.add(tier1);

    const jetRing = new THREE.Mesh(new THREE.TorusGeometry(2.1 * scale, 0.24 * scale, 8, 24), fountainWaterMat);
    jetRing.rotation.x = Math.PI / 2;
    jetRing.position.y = 1.85;
    fg.add(jetRing);

    const centerSpout = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2 * scale, 0.48 * scale, 3.0 * scale, 10),
      fountainWaterMat
    );
    centerSpout.position.y = 2.5 * scale;
    fg.add(centerSpout);

    worldGroup.add(fg);
    animatedFountains.push({ spout: centerSpout, jetRing, baseScale: scale, x: fx, z: fz });

    for (let k = 0; k < 10; k++) {
      sprayDrops.push({
        fx,
        fz,
        angle: (k / 10) * Math.PI * 2,
        scale,
        phase: k * 0.62,
      });
    }
  }

  buildFountain(0, -82, 1.32);

  // 10. PARKS, BENCHES, GAZEBOS, FOUNTAINS & TREES EVERYWHERE
  const parkGrassMat = new THREE.MeshLambertMaterial({ color: 0x4ea047 });
  const parkPathMat = new THREE.MeshLambertMaterial({ color: 0xe7e0d3 });
  const woodBenchMat = new THREE.MeshLambertMaterial({ color: 0x8b5a2b });
  const treePositions = [];
  const flowerPositions = [];
  const benchList = [];

  const parkTurfInst = new THREE.InstancedMesh(unitBoxGeo, parkGrassMat, PARK_BLOCKS.length);
  parkTurfInst.receiveShadow = true;
  const parkBorderMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const parkBorderInst = new THREE.InstancedMesh(unitBoxGeo, parkBorderMat, PARK_BLOCKS.length);
  const parkPathInst = new THREE.InstancedMesh(unitPlaneGeo, parkPathMat, PARK_BLOCKS.length * 2);

  let parkPathIdx = 0;
  PARK_BLOCKS.forEach((pk, pkIdx) => {
    const w = pk.xMax - pk.xMin;
    const d = pk.zMax - pk.zMin;
    const cx = (pk.xMin + pk.xMax) / 2;
    const cz = (pk.zMin + pk.zMax) / 2;

    dummy.position.set(cx, 0.05, cz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(w + 0.6, 0.14, d + 0.6);
    dummy.updateMatrix();
    parkBorderInst.setMatrixAt(pkIdx, dummy.matrix);
    parkBorderInst.setColorAt(pkIdx, new THREE.Color(NEIGHBOURHOODS[pk.neighbourhood].curbTint));

    dummy.position.set(cx, 0.1, cz);
    dummy.scale.set(w, 0.2, d);
    dummy.updateMatrix();
    parkTurfInst.setMatrixAt(pkIdx, dummy.matrix);

    dummy.position.set(cx, 0.21, cz);
    dummy.scale.set(2.4, 1, d - 1);
    dummy.updateMatrix();
    parkPathInst.setMatrixAt(parkPathIdx++, dummy.matrix);

    dummy.scale.set(w - 1, 1, 2.4);
    dummy.updateMatrix();
    parkPathInst.setMatrixAt(parkPathIdx++, dummy.matrix);

    const ox = w * 0.36;
    const oz = d * 0.36;
    if (pk.placeId) {
      // Keep central plaza clear for owner-approved places; add outer corner trees & edge benches
      benchList.push({ x: cx - ox * 0.85, z: cz + oz * 0.22, rotY: Math.PI / 2 });
      benchList.push({ x: cx + ox * 0.85, z: cz - oz * 0.22, rotY: -Math.PI / 2 });
      treePositions.push(
        { x: cx - ox, z: cz + oz, s: 1.05 },
        { x: cx + ox, z: cz - oz, s: 1.05 }
      );
    } else {
      benchList.push({ x: cx - 4.2, z: cz + 2.2, rotY: 0 });
      benchList.push({ x: cx + 4.2, z: cz - 2.2, rotY: Math.PI });
      treePositions.push(
        { x: cx - ox, z: cz + oz, s: 1.1 },
        { x: cx + ox, z: cz - oz, s: 1.05 },
        { x: cx + ox, z: cz + oz, s: 1.15 },
        { x: cx - ox, z: cz - oz, s: 1.1 }
      );
      flowerPositions.push(
        { x: cx - ox * 0.52, z: cz - oz * 0.45 },
        { x: cx + ox * 0.52, z: cz + oz * 0.45 },
        { x: cx - ox * 0.52, z: cz + oz * 0.45 },
        { x: cx + ox * 0.52, z: cz - oz * 0.45 }
      );
    }
  });
  if (parkBorderInst.instanceColor) parkBorderInst.instanceColor.needsUpdate = true;
  worldGroup.add(parkBorderInst, parkTurfInst, parkPathInst);
  void nhCurbMaterials;

  // Instanced Fountain Water Droplets
  const dropGeo = new THREE.SphereGeometry(0.18, 6, 5);
  const dropInst = new THREE.InstancedMesh(dropGeo, fountainWaterMat, sprayDrops.length);
  worldGroup.add(dropInst);

  // Waterfront & Boulevard Benches across full 588m width
  for (let x = -236; x <= 236; x += 38) {
    if (BRIDGE_X_CENTERS.some((bx) => Math.abs(x - bx) < 9)) continue;
    benchList.push({ x, z: RIVER_Z_MIN - 2.4, rotY: 0 });
    benchList.push({ x, z: RIVER_Z_MAX + 2.4, rotY: Math.PI });
  }
  for (const [bx, bz, rot] of [
    [-11, -82, Math.PI / 2],
    [11, -82, -Math.PI / 2],
    [0, -71, Math.PI],
    [0, -93, 0],
  ]) {
    benchList.push({ x: bx, z: bz, rotY: rot });
  }

  const benchSeatGeo = new THREE.BoxGeometry(2.1, 0.14, 0.65);
  benchSeatGeo.translate(0, 0.48, 0);
  const benchBackGeo = new THREE.BoxGeometry(2.1, 0.48, 0.12);
  benchBackGeo.translate(0, 0.78, -0.26);
  const benchLegGeo = new THREE.BoxGeometry(1.8, 0.45, 0.52);
  benchLegGeo.translate(0, 0.22, 0);
  const benchSeatInst = new THREE.InstancedMesh(benchSeatGeo, woodBenchMat, benchList.length);
  const benchBackInst = new THREE.InstancedMesh(benchBackGeo, woodBenchMat, benchList.length);
  const benchLegInst = new THREE.InstancedMesh(benchLegGeo, benchSlateMat, benchList.length);
  benchList.forEach((b, i) => {
    dummy.position.set(b.x, 0.12, b.z);
    dummy.rotation.set(0, b.rotY, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    benchSeatInst.setMatrixAt(i, dummy.matrix);
    benchBackInst.setMatrixAt(i, dummy.matrix);
    benchLegInst.setMatrixAt(i, dummy.matrix);
  });
  worldGroup.add(benchSeatInst, benchBackInst, benchLegInst);

  // Abundant Trees along Riverfront, Boulevards, Outer Green Perimeter & Downtown
  for (let x = -272; x <= 272; x += 20) {
    if (!BRIDGE_X_CENTERS.some((bx) => Math.abs(x - bx) < 9)) {
      treePositions.push({ x, z: 34.0, s: 1.0 });
      treePositions.push({ x, z: 62.0, s: 1.0 });
    }
    treePositions.push({ x, z: -272, s: 1.2 });
    treePositions.push({ x, z: 284, s: 1.15 });
  }
  for (let z = -260; z <= 272; z += 22) {
    if (z > RIVER_Z_MIN - 5 && z < RIVER_Z_MAX + 5) continue;
    treePositions.push({ x: -276, z, s: 1.2 });
    treePositions.push({ x: 276, z, s: 1.2 });
  }
  for (const tx of [-13, 13]) {
    for (const tz of [-95, -69]) {
      treePositions.push({ x: tx, z: tz, s: 0.95 });
    }
  }
  for (const rx of [-233, -191, -149, -107, -65, 65, 107, 149, 191, 233]) {
    for (const rz of [-233, -191, -149, 87, 128, 209, 251]) {
      treePositions.push({ x: rx, z: rz, s: 0.95 });
    }
  }

  // Instanced Varied Trees (Pine + Broadleaf Round + Flowering Blossom Trees) with GPU gentle wind sway
  function applyTreeWind(mat, swayAmt) {
    mat.customProgramCacheKey = () => `bazi-tree-wind-${swayAmt.toFixed(3)}`;
    mat.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = sharedTimeUniform;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           #ifdef USE_INSTANCING
             float tSeed = instanceMatrix[3][0] * 0.37 + instanceMatrix[3][2] * 0.53;
           #else
             float tSeed = 0.0;
           #endif
           float hWeight = max(0.0, transformed.y - 1.2);
           transformed.x += sin(uTime * 2.1 + tSeed + transformed.y * 0.35) * hWeight * ${swayAmt.toFixed(3)};
           transformed.z += cos(uTime * 1.7 + tSeed * 1.2) * hWeight * ${(swayAmt * 0.72).toFixed(3)};`
        );
    };
  }

  const trunkMat = new THREE.MeshLambertMaterial({ color: 0x6b4b33 });
  const PINE_PALETTE = [
    [0x2f7d40, 0x45a350],
    [0x3b8a45, 0x4fb156],
    [0x276e3b, 0x3f964e],
  ];
  const BROAD_GREEN_PALETTE = [0x389448, 0x47ab54, 0x57ba5c, 0x2e8544, 0x65c466];
  const FLOWER_BLOSSOM_PALETTE = [0xf472b6, 0xfb7185, 0xfacc15, 0xfb923c, 0xc084fc];

  const pineItems = [];
  const roundItems = [];
  const blossomItems = [];
  treePositions.forEach((t, i) => {
    const tSeed = (Math.imul((i + 1) * 2654435761, 1597334677) ^ Math.round(t.x * 13 + t.z * 7)) >>> 0;
    const sizeH = t.s * (0.78 + ((tSeed % 62) * 0.01));
    const sizeW = t.s * (0.82 + (((tSeed >>> 6) % 44) * 0.01));
    const yaw = (tSeed % 628) / 100;
    const kindRoll = tSeed % 10;
    if (kindRoll < 4) {
      const pal = PINE_PALETTE[tSeed % PINE_PALETTE.length];
      pineItems.push({ x: t.x, z: t.z, yaw, sx: sizeW, sy: sizeH, c1: pal[0], c2: pal[1] });
    } else {
      const isFlowering = kindRoll >= 7; // ~30% of trees are flowering trees!
      const leafCol = BROAD_GREEN_PALETTE[(tSeed >>> 3) % BROAD_GREEN_PALETTE.length];
      roundItems.push({ x: t.x, z: t.z, yaw, sx: sizeW, sy: sizeH, c: leafCol });
      if (isFlowering) {
        const flCol = FLOWER_BLOSSOM_PALETTE[(tSeed >>> 9) % FLOWER_BLOSSOM_PALETTE.length];
        blossomItems.push({ x: t.x, z: t.z, yaw, sx: sizeW, sy: sizeH, c: flCol });
      }
    }
  });

  const trunkGeo = new THREE.CylinderGeometry(0.24, 0.36, 1.95, 7);
  trunkGeo.translate(0, 0.98, 0);
  const pineTrunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, pineItems.length);
  pineTrunkInst.castShadow = true;

  const crown1Geo = new THREE.ConeGeometry(1.72, 2.75, 7);
  crown1Geo.translate(0, 2.8, 0);
  const crown1Mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  applyTreeWind(crown1Mat, 0.045);
  const crown1Inst = new THREE.InstancedMesh(crown1Geo, crown1Mat, pineItems.length);
  crown1Inst.castShadow = true;

  const crown2Geo = new THREE.ConeGeometry(1.26, 2.25, 7);
  crown2Geo.translate(0, 3.95, 0);
  const crown2Mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  applyTreeWind(crown2Mat, 0.06);
  const crown2Inst = new THREE.InstancedMesh(crown2Geo, crown2Mat, pineItems.length);
  crown2Inst.castShadow = true;

  pineItems.forEach((t, i) => {
    dummy.position.set(t.x, 0, t.z);
    dummy.rotation.set(0, t.yaw, 0);
    dummy.scale.set(t.sx, t.sy, t.sx);
    dummy.updateMatrix();
    pineTrunkInst.setMatrixAt(i, dummy.matrix);
    crown1Inst.setMatrixAt(i, dummy.matrix);
    crown2Inst.setMatrixAt(i, dummy.matrix);
    crown1Inst.setColorAt(i, new THREE.Color(t.c1));
    crown2Inst.setColorAt(i, new THREE.Color(t.c2));
  });
  if (crown1Inst.instanceColor) crown1Inst.instanceColor.needsUpdate = true;
  if (crown2Inst.instanceColor) crown2Inst.instanceColor.needsUpdate = true;

  // Fluffy Multi-Lobe Broadleaf Trees + Flowering Trees
  const roundTrunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, roundItems.length);
  roundTrunkInst.castShadow = true;

  const puffA = new THREE.SphereGeometry(1.38, 8, 6);
  puffA.translate(0, 3.05, 0);
  const puffB = new THREE.SphereGeometry(1.02, 7, 5);
  puffB.translate(-0.78, 2.75, 0.42);
  const puffC = new THREE.SphereGeometry(0.98, 7, 5);
  puffC.translate(0.75, 2.82, -0.35);
  const roundCanopyGeo = mergeBufferGeometries([puffA, puffB, puffC]);
  puffA.dispose();
  puffB.dispose();
  puffC.dispose();

  const roundCanopyMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  applyTreeWind(roundCanopyMat, 0.052);
  const roundCanopyInst = new THREE.InstancedMesh(roundCanopyGeo, roundCanopyMat, roundItems.length);
  roundCanopyInst.castShadow = true;

  roundItems.forEach((t, i) => {
    dummy.position.set(t.x, 0, t.z);
    dummy.rotation.set(0, t.yaw, 0);
    dummy.scale.set(t.sx, t.sy, t.sx);
    dummy.updateMatrix();
    roundTrunkInst.setMatrixAt(i, dummy.matrix);
    roundCanopyInst.setMatrixAt(i, dummy.matrix);
    roundCanopyInst.setColorAt(i, new THREE.Color(t.c));
  });
  if (roundCanopyInst.instanceColor) roundCanopyInst.instanceColor.needsUpdate = true;

  const bLobes = [
    [0, 4.05, 0, 0.62],
    [-0.86, 3.28, 0.56, 0.52],
    [0.82, 3.35, -0.45, 0.5],
    [0.18, 3.45, 0.92, 0.46],
  ].map(([bx, by, bz, br]) => {
    const sg = new THREE.SphereGeometry(br, 6, 5);
    sg.translate(bx, by, bz);
    return sg;
  });
  const blossomGeo = mergeBufferGeometries(bLobes);
  for (const g of bLobes) g.dispose();
  const blossomMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  applyTreeWind(blossomMat, 0.06);
  const blossomInst = new THREE.InstancedMesh(blossomGeo, blossomMat, blossomItems.length);
  blossomItems.forEach((t, i) => {
    dummy.position.set(t.x, 0, t.z);
    dummy.rotation.set(0, t.yaw, 0);
    dummy.scale.set(t.sx, t.sy, t.sx);
    dummy.updateMatrix();
    blossomInst.setMatrixAt(i, dummy.matrix);
    blossomInst.setColorAt(i, new THREE.Color(t.c));
  });
  if (blossomInst.instanceColor) blossomInst.instanceColor.needsUpdate = true;

  worldGroup.add(pineTrunkInst, crown1Inst, crown2Inst, roundTrunkInst, roundCanopyInst, blossomInst);

  // =========================================================================
  // 10b. GRAND CITY GATE ("BAZI NAGAR" + Glowing "Aaj ke naye niwasi" Board)
  // =========================================================================
  function makeGateBox(w, h, d, x, y, z) {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(x, y, z);
    return g;
  }
  function makeGateCyl(rt, rb, h, segs, x, y, z) {
    const g = new THREE.CylinderGeometry(rt, rb, h, segs);
    g.translate(x, y, z);
    return g;
  }

  const gateStoneParts = [
    makeGateBox(2.2, 0.9, 2.2, CITY_GATE.pillarLeftX, 0.45, CITY_GATE.z),
    makeGateBox(2.2, 0.9, 2.2, CITY_GATE.pillarRightX, 0.45, CITY_GATE.z),
    makeGateCyl(0.82, 0.94, 7.6, 10, CITY_GATE.pillarLeftX, 4.4, CITY_GATE.z),
    makeGateCyl(0.82, 0.94, 7.6, 10, CITY_GATE.pillarRightX, 4.4, CITY_GATE.z),
    makeGateBox(16.2, 1.45, 1.75, 0, 7.7, CITY_GATE.z),
    makeGateBox(10.2, 0.85, 1.45, 0, 8.75, CITY_GATE.z),
  ];
  const gateStoneMat = new THREE.MeshLambertMaterial({ color: 0xf8fafc });
  const gateStoneMesh = new THREE.Mesh(mergeBufferGeometries(gateStoneParts), gateStoneMat);
  for (const g of gateStoneParts) g.dispose();
  gateStoneMesh.castShadow = true;
  gateStoneMesh.receiveShadow = true;

  const gateGoldParts = [
    makeGateBox(2.0, 0.35, 2.0, CITY_GATE.pillarLeftX, 8.2, CITY_GATE.z),
    makeGateBox(2.0, 0.35, 2.0, CITY_GATE.pillarRightX, 8.2, CITY_GATE.z),
    makeGateCyl(0.55, 0.78, 0.85, 10, CITY_GATE.pillarLeftX, 8.8, CITY_GATE.z),
    makeGateCyl(0.55, 0.78, 0.85, 10, CITY_GATE.pillarRightX, 8.8, CITY_GATE.z),
    makeGateBox(16.4, 0.24, 1.85, 0, 7.05, CITY_GATE.z),
    makeGateBox(9.2, 3.0, 0.48, 0, 10.65, CITY_GATE.z),
  ];
  const gateGoldMesh = new THREE.Mesh(mergeBufferGeometries(gateGoldParts), baziGlowYellowMat);
  for (const g of gateGoldParts) g.dispose();
  gateGoldMesh.castShadow = true;

  function createGateBannerTexture() {
    const w = 512;
    const h = 112;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#ffd400';
    ctx.lineWidth = 8;
    ctx.strokeRect(4, 4, w - 8, h - 8);
    ctx.fillStyle = '#ffd400';
    ctx.font = '900 42px "Baloo 2", "Nunito", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('बाज़ी नगर · BAZI NAGAR', w / 2, h / 2 + 2);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }
  const gateBannerTex = createGateBannerTexture();
  const gateBannerMat = new THREE.MeshStandardMaterial({
    map: gateBannerTex,
    emissive: 0xffd400,
    emissiveMap: gateBannerTex,
    emissiveIntensity: 0.35,
    roughness: 0.28,
  });
  const gateTitleMesh = new THREE.Mesh(new THREE.BoxGeometry(7.8, 1.25, 1.86), gateBannerMat);
  gateTitleMesh.position.set(0, 7.72, CITY_GATE.z);

  const gateBoardCanvas = document.createElement('canvas');
  gateBoardCanvas.width = 512;
  gateBoardCanvas.height = 256;
  const gateBoardTex = new THREE.CanvasTexture(gateBoardCanvas);
  gateBoardTex.colorSpace = THREE.SRGBColorSpace;
  const gateBoardMat = new THREE.MeshStandardMaterial({
    map: gateBoardTex,
    emissive: 0xffffff,
    emissiveMap: gateBoardTex,
    emissiveIntensity: 0.65,
    roughness: 0.24,
  });
  const gateBoardMesh = new THREE.Mesh(new THREE.BoxGeometry(8.6, 2.55, 0.56), gateBoardMat);
  gateBoardMesh.position.set(0, 10.65, CITY_GATE.z);
  gateBoardMesh.userData.isCityGateBoard = true;

  let gateBoardSummary = { mode: 'empty', date: null, residents: [], totalMatched: 0 };
  function updateNewResidentsBoard(residentsList = [], todayStr = '') {
    gateBoardSummary = selectGateNewResidents(residentsList, todayStr, 4);
    const ctx = gateBoardCanvas.getContext('2d');
    const w = gateBoardCanvas.width;
    const h = gateBoardCanvas.height;

    ctx.fillStyle = '#0b1224';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#ffd400';
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, w - 10, h - 10);

    ctx.fillStyle = '#ffd400';
    ctx.fillRect(10, 10, w - 20, 54);
    ctx.fillStyle = '#0a0b10';
    ctx.font = '900 25px "Baloo 2", "Nunito", system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const headerTitle =
      gateBoardSummary.mode === 'today'
        ? '✨ आज के नए निवासी · AAJ KE NAYE NIWASI ✨'
        : '✨ नए निवासी बोर्ड · NAYE NIWASI ✨';
    ctx.fillText(headerTitle, w / 2, 37);

    const names = gateBoardSummary.residents;
    if (names.length === 0) {
      ctx.fillStyle = '#fde68a';
      ctx.font = '800 26px "Nunito", system-ui, sans-serif';
      ctx.fillText('Swagat hai Bazi Nagar me!', w / 2, 152);
    } else {
      const cols = names.length > 2 ? 2 : 1;
      const rows = Math.ceil(names.length / cols);
      const cellW = cols === 2 ? (w - 48) / 2 : w - 56;
      const cellH = rows > 1 ? 74 : 112;
      names.forEach((r, idx) => {
        const col = idx % cols;
        const row = Math.floor(idx / cols);
        const cx = cols === 2 ? 24 + col * (cellW + 8) : 28;
        const cy = 78 + row * (cellH + 10);
        ctx.fillStyle = 'rgba(255, 212, 0, 0.16)';
        ctx.fillRect(cx, cy, cellW, cellH);
        ctx.strokeStyle = 'rgba(255, 224, 102, 0.72)';
        ctx.lineWidth = 3;
        ctx.strokeRect(cx, cy, cellW, cellH);

        const badge = r.tier === 'burj' ? '🏙️' : r.tier === 'bangla' ? '🏡' : '🏠';
        ctx.fillStyle = '#fef08a';
        ctx.font = '900 24px "Nunito", system-ui, sans-serif';
        ctx.fillText(`${badge} @${String(r.username).slice(0, 14)}`, cx + cellW / 2, cy + cellH / 2 + 2);
      });
    }
    gateBoardTex.needsUpdate = true;
    return gateBoardSummary;
  }
  updateNewResidentsBoard([], '');

  worldGroup.add(gateStoneMesh, gateGoldMesh, gateTitleMesh, gateBoardMesh);
  const gateInteractiveMeshes = [gateBoardMesh, gateTitleMesh];

  if (flowerPositions.length > 0) {
    const flGeo = new THREE.CylinderGeometry(0.95, 1.1, 0.36, 8);
    flGeo.translate(0, 0.3, 0);
    const flMat = new THREE.MeshLambertMaterial({ color: 0xf472b6 });
    const flInst = new THREE.InstancedMesh(flGeo, flMat, flowerPositions.length);
    flowerPositions.forEach((f, i) => {
      dummy.position.set(f.x, 0, f.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      flInst.setMatrixAt(i, dummy.matrix);
    });
    worldGroup.add(flInst);
  }

  // 11. MARKED EMPTY RESIDENTIAL PLOTS (456 Instanced Landscaped Plots with Dynamic Decoration)
  const plotPadGeo = new THREE.BoxGeometry(12.8, 0.14, 12.8);
  plotPadGeo.translate(0, 0.07, 0);
  const plotPadMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const plotPadInst = new THREE.InstancedMesh(plotPadGeo, plotPadMat, PLOTS.length);
  plotPadInst.receiveShadow = true;

  const plotFrameGeo = new THREE.BoxGeometry(13.4, 0.08, 13.4);
  plotFrameGeo.translate(0, 0.04, 0);
  const plotFrameMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const plotFrameInst = new THREE.InstancedMesh(plotFrameGeo, plotFrameMat, PLOTS.length);

  const cornerGeo = new THREE.BoxGeometry(0.45, 0.42, 0.45);
  cornerGeo.translate(0, 0.21, 0);
  const cornerMat = new THREE.MeshLambertMaterial({ color: 0xe2e8f0 });
  const cornerInst = new THREE.InstancedMesh(cornerGeo, cornerMat, PLOTS.length * 4);

  const PLOT_GRASS_PALETTE = [
    0x6ec058,
    0x7ac761,
    0x63b552,
    0x83ce67,
    0x5eaf4f,
    0x76c266,
    0x87cb5b,
    0x69ba5b,
  ];
  const HEDGE_PALETTE = [0x3d9043, 0x479c4c, 0x36843d, 0x52a756];
  const PLOT_FOLIAGE_PALETTE = [
    [0x3f9749, 0x58ba5e],
    [0x4ba553, 0x67c768],
    [0x398c44, 0x52b058],
    [0x56ab53, 0x73ce69],
    [0xec7ca6, 0xf8a6c4],
    [0xe7b63c, 0xf7d466],
  ];
  const PLOT_BUSH_PALETTE = [0x4ab052, 0xf472b6, 0xfacc15, 0xfb7185, 0x60a5fa, 0xa78bfa];

  const plotGrassColorList = [];
  const plotHedgeItems = [];
  const plotFenceItems = [];
  const plotPathItems = [];
  const plotTreeItems = [];
  const plotBushItems = [];
  const plotSignItems = [];
  const plotMetaByNumber = new Map();

  const plotLocalObj = new THREE.Object3D();
  const plotParentObj = new THREE.Object3D();
  const tmpMat4 = new THREE.Matrix4();

  function composePlotMatrix(plotObj, lx, ly, lz, rotY, sx, sy, sz) {
    plotLocalObj.position.set(lx, ly, lz);
    plotLocalObj.rotation.set(0, rotY, 0);
    plotLocalObj.scale.set(sx, sy, sz);
    plotLocalObj.updateMatrix();
    tmpMat4.multiplyMatrices(plotObj.matrix, plotLocalObj.matrix);
    return tmpMat4.clone();
  }

  const candidateTreeSpots = [
    [-3.65, -3.2],
    [3.55, -2.95],
    [-3.45, 2.35],
    [3.65, 1.35],
    [0.15, -3.45],
  ];
  const candidateBushSpots = [
    [-2.55, 4.65],
    [-4.35, -0.35],
    [4.45, -0.55],
    [1.85, -4.45],
  ];

  let cornerIdx = 0;
  PLOTS.forEach((p, idx) => {
    const seed = (p.plot * 2654435761) >>> 0;
    const grassHex = PLOT_GRASS_PALETTE[seed % PLOT_GRASS_PALETTE.length];
    plotGrassColorList.push(grassHex);

    plotParentObj.position.set(p.x, 0, p.z);
    plotParentObj.rotation.set(0, p.rotY, 0);
    plotParentObj.scale.set(1, 1, 1);
    plotParentObj.updateMatrix();

    plotPadInst.setMatrixAt(idx, plotParentObj.matrix);
    plotPadInst.setColorAt(idx, new THREE.Color(grassHex));
    plotFrameInst.setMatrixAt(idx, plotParentObj.matrix);
    plotFrameInst.setColorAt(idx, new THREE.Color(NEIGHBOURHOODS[p.neighbourhood].curbTint));

    const offsets = [
      [-6.35, -6.35],
      [6.35, -6.35],
      [-6.35, 6.35],
      [6.35, 6.35],
    ];
    for (const [ox, oz] of offsets) {
      dummy.position.set(p.x + ox, 0, p.z + oz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      cornerInst.setMatrixAt(cornerIdx++, dummy.matrix);
    }

    // Boundary hedge (back, left, right)
    const hedgeHex = HEDGE_PALETTE[(seed >>> 3) % HEDGE_PALETTE.length];
    for (const [hx, hy, hz, sx, sy, sz] of [
      [0, 0.36, -5.82, 11.6, 0.54, 0.62],
      [-5.82, 0.36, -0.35, 0.62, 0.54, 10.6],
      [5.82, 0.36, -0.35, 0.62, 0.54, 10.6],
    ]) {
      plotHedgeItems.push({
        plotNum: p.plot,
        matrix: composePlotMatrix(plotParentObj, hx, hy, hz, 0, sx, sy, sz),
        colorHex: hedgeHex,
      });
    }

    // Front low white fence rails + gate posts (street-facing +Z)
    for (const [fx, fy, fz, sx, sy, sz] of [
      [-3.65, 0.52, 5.76, 4.0, 0.1, 0.12],
      [3.65, 0.52, 5.76, 4.0, 0.1, 0.12],
      [-3.65, 0.28, 5.76, 4.0, 0.08, 0.1],
      [3.65, 0.28, 5.76, 4.0, 0.08, 0.1],
      [-1.6, 0.44, 5.76, 0.26, 0.72, 0.26],
      [1.6, 0.44, 5.76, 0.26, 0.72, 0.26],
    ]) {
      plotFenceItems.push({
        plotNum: p.plot,
        matrix: composePlotMatrix(plotParentObj, fx, fy, fz, 0, sx, sy, sz),
      });
    }

    // Small stepping-stone garden path from front entrance inward
    const pathZig = ((seed >>> 5) % 2 === 0 ? 1 : -1) * 0.16;
    for (const [px, pz, pw, pd] of [
      [0, 5.15, 1.48, 0.92],
      [pathZig, 3.75, 1.38, 0.88],
      [-pathZig * 0.5, 2.35, 1.32, 0.88],
    ]) {
      plotPathItems.push({
        plotNum: p.plot,
        matrix: composePlotMatrix(plotParentObj, px, 0.16, pz, 0, pw, 0.08, pd),
      });
    }

    // 1 to 3 trees per empty plot
    const treeCount = 1 + ((p.plot * 5 + idx * 3) % 3);
    const startSpot = (seed >>> 8) % candidateTreeSpots.length;
    for (let t = 0; t < treeCount; t++) {
      const spot = candidateTreeSpots[(startSpot + t * 2) % candidateTreeSpots.length];
      const tSeed = (seed ^ ((t + 1) * 73856093)) >>> 0;
      const jitterX = (((tSeed % 100) / 100) - 0.5) * 0.7;
      const jitterZ = ((((tSeed >>> 7) % 100) / 100) - 0.5) * 0.7;
      const treeScale = 0.72 + ((tSeed >>> 14) % 52) * 0.01;
      const yaw = ((tSeed >>> 20) % 628) / 100;
      const isBlossom = (tSeed % 5) === 0;
      const pal = isBlossom
        ? PLOT_FOLIAGE_PALETTE[4 + (tSeed % 2)]
        : PLOT_FOLIAGE_PALETTE[tSeed % 4];
      plotTreeItems.push({
        plotNum: p.plot,
        matrix: composePlotMatrix(plotParentObj, spot[0] + jitterX, 0.12, spot[1] + jitterZ, yaw, treeScale, treeScale, treeScale),
        c1Hex: pal[0],
        c2Hex: pal[1],
      });
    }

    // 2 colourful garden flower/shrub tufts per empty plot
    const bStart = (seed >>> 12) % candidateBushSpots.length;
    for (let b = 0; b < 2; b++) {
      const bs = candidateBushSpots[(bStart + b * 2) % candidateBushSpots.length];
      const bScale = 0.78 + (((seed >>> (16 + b * 4)) % 30) * 0.01);
      const bColor = PLOT_BUSH_PALETTE[(seed + b * 3) % PLOT_BUSH_PALETTE.length];
      plotBushItems.push({
        plotNum: p.plot,
        matrix: composePlotMatrix(plotParentObj, bs[0], 0.34, bs[1], 0, bScale * 1.15, bScale * 0.8, bScale * 1.15),
        colorHex: bColor,
      });
    }

    // Subtle "KHAALI PLOT" sign marker near front right entrance
    plotSignItems.push({
      plotNum: p.plot,
      postMatrix: composePlotMatrix(plotParentObj, 2.35, 0.56, 4.95, -0.18, 1, 1, 1),
      boardMatrix: composePlotMatrix(plotParentObj, 2.35, 1.04, 4.95, -0.18, 1, 1, 1),
    });

    plotMetaByNumber.set(p.plot, {
      plot: p.plot,
      grassHex,
      treeCount,
      hedgeCount: 3,
      fenceCount: 6,
      pathCount: 3,
      bushCount: 2,
      signCount: 1,
    });
  });

  if (plotPadInst.instanceColor) plotPadInst.instanceColor.needsUpdate = true;
  if (plotFrameInst.instanceColor) plotFrameInst.instanceColor.needsUpdate = true;
  worldGroup.add(plotFrameInst, plotPadInst, cornerInst);

  // Empty-plot instanced decoration batches (hidden per plot when a resident house occupies that plot)
  const plotHedgeMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const plotHedgeInst = new THREE.InstancedMesh(unitBoxGeo, plotHedgeMat, plotHedgeItems.length);
  plotHedgeInst.receiveShadow = true;
  plotHedgeItems.forEach((item, i) => {
    plotHedgeInst.setMatrixAt(i, item.matrix);
    plotHedgeInst.setColorAt(i, new THREE.Color(item.colorHex));
  });
  if (plotHedgeInst.instanceColor) plotHedgeInst.instanceColor.needsUpdate = true;

  const plotFenceMat = new THREE.MeshLambertMaterial({ color: 0xf8fafc });
  const plotFenceInst = new THREE.InstancedMesh(unitBoxGeo, plotFenceMat, plotFenceItems.length);
  plotFenceItems.forEach((item, i) => {
    plotFenceInst.setMatrixAt(i, item.matrix);
  });

  const plotPathMat = new THREE.MeshLambertMaterial({ color: 0xe6decb });
  const plotPathInst = new THREE.InstancedMesh(unitBoxGeo, plotPathMat, plotPathItems.length);
  plotPathItems.forEach((item, i) => {
    plotPathInst.setMatrixAt(i, item.matrix);
  });

  const pTrunkGeo = new THREE.CylinderGeometry(0.16, 0.25, 1.55, 6);
  pTrunkGeo.translate(0, 0.78, 0);
  const plotTreeTrunkInst = new THREE.InstancedMesh(pTrunkGeo, trunkMat, plotTreeItems.length);
  plotTreeTrunkInst.castShadow = true;

  const pCrown1Geo = new THREE.ConeGeometry(1.32, 2.25, 7);
  pCrown1Geo.translate(0, 2.28, 0);
  const pCrown1Mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  applyTreeWind(pCrown1Mat, 0.042);
  const plotTreeCrown1Inst = new THREE.InstancedMesh(pCrown1Geo, pCrown1Mat, plotTreeItems.length);
  plotTreeCrown1Inst.castShadow = true;

  const pCrown2Geo = new THREE.ConeGeometry(0.95, 1.75, 7);
  pCrown2Geo.translate(0, 3.22, 0);
  const pCrown2Mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  applyTreeWind(pCrown2Mat, 0.055);
  const plotTreeCrown2Inst = new THREE.InstancedMesh(pCrown2Geo, pCrown2Mat, plotTreeItems.length);
  plotTreeCrown2Inst.castShadow = true;

  plotTreeItems.forEach((item, i) => {
    plotTreeTrunkInst.setMatrixAt(i, item.matrix);
    plotTreeCrown1Inst.setMatrixAt(i, item.matrix);
    plotTreeCrown2Inst.setMatrixAt(i, item.matrix);
    plotTreeCrown1Inst.setColorAt(i, new THREE.Color(item.c1Hex));
    plotTreeCrown2Inst.setColorAt(i, new THREE.Color(item.c2Hex));
  });
  if (plotTreeCrown1Inst.instanceColor) plotTreeCrown1Inst.instanceColor.needsUpdate = true;
  if (plotTreeCrown2Inst.instanceColor) plotTreeCrown2Inst.instanceColor.needsUpdate = true;

  const pBushGeo = new THREE.SphereGeometry(0.42, 6, 5);
  const pBushMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  const plotBushInst = new THREE.InstancedMesh(pBushGeo, pBushMat, plotBushItems.length);
  plotBushItems.forEach((item, i) => {
    plotBushInst.setMatrixAt(i, item.matrix);
    plotBushInst.setColorAt(i, new THREE.Color(item.colorHex));
  });
  if (plotBushInst.instanceColor) plotBushInst.instanceColor.needsUpdate = true;

  const pSignPostGeo = new THREE.BoxGeometry(0.12, 0.92, 0.12);
  const plotSignPostInst = new THREE.InstancedMesh(pSignPostGeo, woodBenchMat, plotSignItems.length);
  const pSignBoardGeo = new THREE.BoxGeometry(1.36, 0.62, 0.09);
  const pSignBoardMat = new THREE.MeshLambertMaterial({ map: createKhaaliPlotSignTexture() });
  const plotSignBoardInst = new THREE.InstancedMesh(pSignBoardGeo, pSignBoardMat, plotSignItems.length);
  plotSignItems.forEach((item, i) => {
    plotSignPostInst.setMatrixAt(i, item.postMatrix);
    plotSignBoardInst.setMatrixAt(i, item.boardMatrix);
  });

  worldGroup.add(
    plotHedgeInst,
    plotFenceInst,
    plotPathInst,
    plotTreeTrunkInst,
    plotTreeCrown1Inst,
    plotTreeCrown2Inst,
    plotBushInst,
    plotSignPostInst,
    plotSignBoardInst
  );

  const occupiedPlotSet = new Set();
  const hiddenPlotMatrix = new THREE.Matrix4().compose(
    new THREE.Vector3(0, -100, 0),
    new THREE.Quaternion(),
    new THREE.Vector3(0, 0, 0)
  );

  function setOccupiedPlots(plotNumbers = []) {
    occupiedPlotSet.clear();
    for (const num of plotNumbers) {
      const n = Number(num);
      if (Number.isInteger(n) && n >= 1 && n <= PLOTS.length) {
        occupiedPlotSet.add(n);
      }
    }

    plotHedgeItems.forEach((item, i) => {
      plotHedgeInst.setMatrixAt(i, occupiedPlotSet.has(item.plotNum) ? hiddenPlotMatrix : item.matrix);
    });
    plotFenceItems.forEach((item, i) => {
      plotFenceInst.setMatrixAt(i, occupiedPlotSet.has(item.plotNum) ? hiddenPlotMatrix : item.matrix);
    });
    plotPathItems.forEach((item, i) => {
      plotPathInst.setMatrixAt(i, occupiedPlotSet.has(item.plotNum) ? hiddenPlotMatrix : item.matrix);
    });
    plotTreeItems.forEach((item, i) => {
      const mat = occupiedPlotSet.has(item.plotNum) ? hiddenPlotMatrix : item.matrix;
      plotTreeTrunkInst.setMatrixAt(i, mat);
      plotTreeCrown1Inst.setMatrixAt(i, mat);
      plotTreeCrown2Inst.setMatrixAt(i, mat);
    });
    plotBushItems.forEach((item, i) => {
      plotBushInst.setMatrixAt(i, occupiedPlotSet.has(item.plotNum) ? hiddenPlotMatrix : item.matrix);
    });
    plotSignItems.forEach((item, i) => {
      const hide = occupiedPlotSet.has(item.plotNum);
      plotSignPostInst.setMatrixAt(i, hide ? hiddenPlotMatrix : item.postMatrix);
      plotSignBoardInst.setMatrixAt(i, hide ? hiddenPlotMatrix : item.boardMatrix);
    });

    plotHedgeInst.instanceMatrix.needsUpdate = true;
    plotFenceInst.instanceMatrix.needsUpdate = true;
    plotPathInst.instanceMatrix.needsUpdate = true;
    plotTreeTrunkInst.instanceMatrix.needsUpdate = true;
    plotTreeCrown1Inst.instanceMatrix.needsUpdate = true;
    plotTreeCrown2Inst.instanceMatrix.needsUpdate = true;
    plotBushInst.instanceMatrix.needsUpdate = true;
    plotSignPostInst.instanceMatrix.needsUpdate = true;
    plotSignBoardInst.instanceMatrix.needsUpdate = true;
  }

  function getEmptyPlotStats() {
    let emptyPlotCount = 0;
    let activeTreeCount = 0;
    let activeHedgeCount = 0;
    let activeFenceCount = 0;
    let activePathCount = 0;
    let activeBushCount = 0;
    let activeSignCount = 0;
    const uniqueGrassColors = new Set(plotGrassColorList).size;

    for (const p of PLOTS) {
      if (occupiedPlotSet.has(p.plot)) continue;
      const meta = plotMetaByNumber.get(p.plot);
      emptyPlotCount++;
      activeTreeCount += meta.treeCount;
      activeHedgeCount += meta.hedgeCount;
      activeFenceCount += meta.fenceCount;
      activePathCount += meta.pathCount;
      activeBushCount += meta.bushCount;
      activeSignCount += meta.signCount;
    }

    return {
      totalPlots: PLOTS.length,
      occupiedPlotCount: occupiedPlotSet.size,
      emptyPlotCount,
      decoratedPlotCount: emptyPlotCount,
      uniqueGrassColors,
      activeTreeCount,
      activeHedgeCount,
      activeFenceCount,
      activePathCount,
      activeBushCount,
      activeSignCount,
      isPlotDecorated: (plotNum) => !occupiedPlotSet.has(plotNum) && plotMetaByNumber.has(plotNum),
      getPlotMeta: (plotNum) => plotMetaByNumber.get(plotNum) || null,
    };
  }

  // 12. STREET LIGHTS across the expanded road grid (Curved arms + glowing bulbs + night additive pools)
  const lampList = [...bridgeLamps];
  for (const rx of [-212, -170, -128, -86, -44, 0, 44, 86, 128, 170, 212]) {
    for (let z = -238; z <= 258; z += 32) {
      if (Math.hypot(rx, z) < 28) continue;
      if (z > RIVER_Z_MIN - 3 && z < RIVER_Z_MAX + 3) continue;
      if (Math.abs(rx) < 38 && z > -106 && z < -58) continue;
      const side = Math.floor((z + 300) / 32) % 2 === 0 ? 1 : -1;
      lampList.push({ x: rx + side * 5.2, z, y: 0, rotY: side > 0 ? Math.PI : 0 });
    }
  }
  for (const rz of [-212, -170, -128, -82, -34, 0, 30, 66, 108, 148, 188, 230]) {
    for (let x = -236; x <= 236; x += 34) {
      if (Math.hypot(x, rz) < 28) continue;
      if (rz === -82 && Math.abs(x) < 42) continue;
      const side = Math.floor((x + 300) / 34) % 2 === 0 ? 1 : -1;
      lampList.push({ x, z: rz + side * 5.2, y: 0, rotY: side > 0 ? -Math.PI / 2 : Math.PI / 2 });
    }
  }

  const poleGeo = new THREE.CylinderGeometry(0.1, 0.15, 5.2, 6);
  poleGeo.translate(0, 2.6, 0);
  const poleMat = new THREE.MeshLambertMaterial({ color: 0x222731 });
  const poleInst = new THREE.InstancedMesh(poleGeo, poleMat, lampList.length);

  const armGeo = new THREE.BoxGeometry(1.1, 0.12, 0.14);
  armGeo.translate(0.5, 5.15, 0);
  const armInst = new THREE.InstancedMesh(armGeo, poleMat, lampList.length);

  const bulbGeo = new THREE.SphereGeometry(0.32, 8, 6);
  bulbGeo.translate(1.0, 5.05, 0);
  const bulbMat = new THREE.MeshStandardMaterial({
    color: 0xfff5cc,
    emissive: 0xffcc4d,
    emissiveIntensity: 0.08,
    roughness: 0.28,
  });
  const bulbInst = new THREE.InstancedMesh(bulbGeo, bulbMat, lampList.length);

  const poolGeo = new THREE.PlaneGeometry(11.5, 11.5);
  poolGeo.rotateX(-Math.PI / 2);
  poolGeo.translate(1.0, 0.12, 0);
  const poolMat = new THREE.MeshBasicMaterial({
    map: glowTex,
    transparent: true,
    opacity: 0.0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const poolInst = new THREE.InstancedMesh(poolGeo, poolMat, lampList.length);

  lampList.forEach((l, i) => {
    dummy.position.set(l.x, l.y, l.z);
    dummy.rotation.set(0, l.rotY || 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    poleInst.setMatrixAt(i, dummy.matrix);
    armInst.setMatrixAt(i, dummy.matrix);
    bulbInst.setMatrixAt(i, dummy.matrix);
    poolInst.setMatrixAt(i, dummy.matrix);
  });
  worldGroup.add(poleInst, armInst, bulbInst, poolInst);

  // 13. OUTER GREEN BAY HILLS (No decorative/background side buildings — Bazi Tower is the sole standalone landmark)
  let hSeed = 99;
  const hRand = () => {
    hSeed = (hSeed * 1664525 + 1013904223) >>> 0;
    return hSeed / 4294967296;
  };

  const hillCount = 24;
  const hillGeo = new THREE.ConeGeometry(1, 1, 7);
  hillGeo.translate(0, 0.5, 0);
  const hillMat = new THREE.MeshLambertMaterial({ color: 0x4c8854 });
  const hillInst = new THREE.InstancedMesh(hillGeo, hillMat, hillCount);
  for (let i = 0; i < hillCount; i++) {
    const ang = (i / hillCount) * Math.PI * 2 + 0.14;
    const r = 560 + hRand() * 110;
    dummy.position.set(Math.cos(ang) * r, -1.5, Math.sin(ang) * r);
    dummy.rotation.set(0, ang, 0);
    dummy.scale.set(70 + hRand() * 48, 22 + hRand() * 30, 62 + hRand() * 42);
    dummy.updateMatrix();
    hillInst.setMatrixAt(i, dummy.matrix);
  }
  worldGroup.add(hillInst);

  // Day / Warm Evening / Night transition colors
  const dayHemiSky = new THREE.Color(0xdff2ff);
  const eveHemiSky = new THREE.Color(0xffc99e);
  const nightHemiSky = new THREE.Color(0x28407a);

  const dayHemiGround = new THREE.Color(0x4b6344);
  const eveHemiGround = new THREE.Color(0x5b4a3e);
  const nightHemiGround = new THREE.Color(0x101626);

  const daySunCol = new THREE.Color(0xfff7e6);
  const eveSunCol = new THREE.Color(0xffa64d);
  const nightMoonCol = new THREE.Color(0x8bb5ff);

  const dayFogCol = new THREE.Color(0xbce0fb);
  const eveFogCol = new THREE.Color(0xebba90);
  const nightFogCol = new THREE.Color(0x0b1530);

  const dryRoadCol = new THREE.Color(0x2b303b);
  const wetRoadCol = new THREE.Color(0x161c26);
  const dryBridgeCol = new THREE.Color(0x383e4b);
  const wetBridgeCol = new THREE.Color(0x1c2330);
  const rainDayFogCol = new THREE.Color(0x98afc4);
  const rainEveFogCol = new THREE.Color(0x9c7c76);
  const rainNightFogCol = new THREE.Color(0x081022);

  const tmpColorA = new THREE.Color();
  const tmpColorB = new THREE.Color();
  const tmpRainFog = new THREE.Color();

  let shadowFocusX = 0;
  let shadowFocusZ = 0;

  function blendDayEveNight(outCol, dayCol, eveCol, nightCol, eveningMix, nightMix) {
    tmpColorA.copy(dayCol).lerp(eveCol, eveningMix);
    tmpColorB.copy(tmpColorA).lerp(nightCol, nightMix);
    outCol.copy(tmpColorB);
  }

  return {
    glassTextures: glassTex,
    setOccupiedPlots,
    getEmptyPlotStats,
    updateNewResidentsBoard,
    getGateBoardSummary: () => gateBoardSummary,
    getGateInteractiveMeshes: () => gateInteractiveMeshes,
    plotSignBoardInst,
    plotTreeTrunkInst,
    pineTrunkInst,
    roundCanopyInst,
    blossomInst,
    roadMat,
    bridgeDeckMat,
    bulbMat,
    poolMat,
    baziGlowYellowMat,
    baziHaloMat,
    gateBoardMat,
    skyUniforms,
    sunLight,
    setSpaceFactor(f, camPos) {
      skyUniforms.uSpace.value = f;
      if (camPos) {
        skyUniforms.uCamPos.value.copy(camPos);
        skyMesh.position.copy(camPos);
      }
      solarGroup.visible = f > 0.3;
      earthGroup.visible = f > 0.04;
      const earthMesh = earthGroup.getObjectByName('baziEarth');
      const atmoMesh = earthGroup.getObjectByName('baziAtmo');
      if (earthMesh) earthMesh.material.opacity = Math.min(1, Math.max(0, (f - 0.1) / 0.4));
      if (atmoMesh) atmoMesh.material.opacity = 0.42 * Math.min(1, Math.max(0, (f - 0.15) / 0.4));
      earthGroup.userData.cloudMat.opacity = 0.72 * Math.min(1, f * 2.2) * (1 - Math.max(0, f - 0.75) * 2);
    },
    setShadowFocus(tx, tz) {
      shadowFocusX = Math.max(-180, Math.min(180, Math.round(tx / 4) * 4));
      shadowFocusZ = Math.max(-180, Math.min(180, Math.round(tz / 4) * 4));
    },
    update(elapsed, nightMix, eveningMix = 0, rainMix = 0) {
      const rain = THREE.MathUtils.clamp(rainMix, 0, 1);
      sharedTimeUniform.value = elapsed;
      if (earthGroup.visible) {
        const em = earthGroup.getObjectByName('baziEarth');
        if (em) em.rotation.y += 0.0006;
      }
      if (solarGroup.visible) {
        for (const p of solarPlanets) {
          p.pivot.rotation.y += p.speed * 0.016;
          p.planet.rotation.y += 0.01;
        }
      }
      skyUniforms.uNight.value = nightMix;
      skyUniforms.uEvening.value = eveningMix;
      skyUniforms.uRain.value = rain;
      waterUniforms.uNight.value = nightMix;
      waterUniforms.uEvening.value = eveningMix;
      waterUniforms.uRain.value = rain;

      const warmLit = Math.min(1, eveningMix * 0.72 + nightMix);

      blendDayEveNight(hemiLight.color, dayHemiSky, eveHemiSky, nightHemiSky, eveningMix, nightMix);
      blendDayEveNight(hemiLight.groundColor, dayHemiGround, eveHemiGround, nightHemiGround, eveningMix, nightMix);
      const eveHemiInt = THREE.MathUtils.lerp(0.96, 0.78, eveningMix);
      hemiLight.intensity = THREE.MathUtils.lerp(eveHemiInt, 0.45, nightMix) * (1 - rain * 0.14);

      blendDayEveNight(sunLight.color, daySunCol, eveSunCol, nightMoonCol, eveningMix, nightMix);
      const eveSunInt = THREE.MathUtils.lerp(1.85, 1.55, eveningMix);
      sunLight.intensity = THREE.MathUtils.lerp(eveSunInt, 0.65, nightMix) * (1 - rain * 0.34);

      // Visible sky sun glides from high day sun to low golden-orange evening sunset
      const skySunX = THREE.MathUtils.lerp(-0.46, -0.72, eveningMix);
      const skySunY = THREE.MathUtils.lerp(0.54, 0.14, eveningMix) * (1 - nightMix) - 0.15 * nightMix;
      const skySunZ = THREE.MathUtils.lerp(-0.52, -0.68, eveningMix);
      skyUniforms.uSunDir.value.set(skySunX, skySunY, skySunZ).normalize();

      // Lower golden-hour sun angle for warm dramatic shadows in evening
      const sunOffsetX = THREE.MathUtils.lerp(135, -165, eveningMix) * (1 - nightMix) + 120 * nightMix;
      const sunOffsetY = THREE.MathUtils.lerp(195, 76, eveningMix) * (1 - nightMix) + 175 * nightMix;
      const sunOffsetZ = THREE.MathUtils.lerp(110, -145, eveningMix) * (1 - nightMix) + 96 * nightMix;
      sunLight.target.position.set(shadowFocusX, 0, shadowFocusZ);
      sunLight.position.set(shadowFocusX + sunOffsetX, sunOffsetY, shadowFocusZ + sunOffsetZ);

      if (scene.fog) {
        blendDayEveNight(scene.fog.color, dayFogCol, eveFogCol, nightFogCol, eveningMix, nightMix);
        if (rain > 0.005) {
          blendDayEveNight(tmpRainFog, rainDayFogCol, rainEveFogCol, rainNightFogCol, eveningMix, nightMix);
          scene.fog.color.lerp(tmpRainFog, rain * 0.62);
        }
        if (typeof scene.fog.density === 'number') {
          scene.fog.density =
            THREE.MathUtils.lerp(0.00128, 0.00195, rain) + eveningMix * 0.00018 * (1 - nightMix);
        }
      }

      gateBoardMat.emissiveIntensity = THREE.MathUtils.lerp(0.62, 1.45, warmLit) + Math.sin(elapsed * 2.5) * 0.14;
      gateBannerMat.emissiveIntensity = THREE.MathUtils.lerp(0.32, 1.15, warmLit);

      // Wet road shine (matte asphalt in clear sun -> glossy reflective dark asphalt in rain)
      roadMat.color.copy(dryRoadCol).lerp(wetRoadCol, rain);
      roadMat.roughness = THREE.MathUtils.lerp(0.88, 0.14, rain);
      roadMat.metalness = THREE.MathUtils.lerp(0.06, 0.46, rain);
      roadMat.envMapIntensity = THREE.MathUtils.lerp(0.22, 1.55 + warmLit * 0.45, rain);

      bridgeDeckMat.color.copy(dryBridgeCol).lerp(wetBridgeCol, rain);
      bridgeDeckMat.roughness = THREE.MathUtils.lerp(0.86, 0.16, rain);
      bridgeDeckMat.metalness = THREE.MathUtils.lerp(0.08, 0.42, rain);
      bridgeDeckMat.envMapIntensity = THREE.MathUtils.lerp(0.22, 1.4 + warmLit * 0.4, rain);

      sidewalkMat.roughness = THREE.MathUtils.lerp(0.92, 0.34, rain);
      sidewalkMat.envMapIntensity = THREE.MathUtils.lerp(0.14, 0.85, rain);
      plazaFloorMat.roughness = THREE.MathUtils.lerp(0.9, 0.3, rain);
      plazaFloorMat.envMapIntensity = THREE.MathUtils.lerp(0.15, 0.95, rain);

      // Bazi Tower '?' gently turns, breathes scale & glows noticeably stronger at evening/night
      questionMark.rotation.y = elapsed * 0.45;
      const qPulse = 1.22 + Math.sin(elapsed * 2.4) * 0.045;
      questionMark.scale.setScalar(qPulse);
      baziGlowYellowMat.emissiveIntensity =
        THREE.MathUtils.lerp(0.6, 3.8, warmLit) + Math.sin(elapsed * 2.6) * (0.14 + 0.24 * warmLit);
      const haloScale = THREE.MathUtils.lerp(34, 42, warmLit) + Math.sin(elapsed * 2.6) * 1.6;
      baziHalo.scale.set(haloScale, haloScale, 1);
      baziHaloMat.opacity =
        THREE.MathUtils.lerp(0.22, 0.96, warmLit) + Math.sin(elapsed * 2.6) * 0.05;
      baziShaftHaloMat.opacity =
        THREE.MathUtils.lerp(0.04, 0.42, warmLit) + Math.sin(elapsed * 2.1) * 0.04;
      baziPlazaGlowMat.opacity =
        THREE.MathUtils.lerp(0.05, 0.44, warmLit) + Math.sin(elapsed * 2.1) * 0.03;

      // Street lamps & fountain glow (reflections stronger on wet roads)
      bulbMat.emissiveIntensity = THREE.MathUtils.lerp(0.08, 3.3, warmLit);
      poolMat.opacity = THREE.MathUtils.lerp(0.0, 0.56 + rain * 0.16, warmLit);
      fountainWaterMat.emissiveIntensity = THREE.MathUtils.lerp(0.16, 1.15, warmLit);

      for (let i = 0; i < animatedFountains.length; i++) {
        const f = animatedFountains[i];
        const pulse = 1 + Math.sin(elapsed * 3.6 + i) * 0.16;
        f.spout.scale.set(1, pulse, 1);
        f.jetRing.scale.setScalar(0.95 + Math.sin(elapsed * 2.8 + i) * 0.09);
      }
      for (let i = 0; i < sprayDrops.length; i++) {
        const sd = sprayDrops[i];
        const t = (elapsed * 1.15 + sd.phase) % 1;
        const r = (0.3 + t * 3.4) * sd.scale;
        const arcY = 1.6 * sd.scale + (4.2 * t * (1 - t)) * 2.2 * sd.scale;
        dummy.position.set(sd.fx + Math.cos(sd.angle) * r, arcY, sd.fz + Math.sin(sd.angle) * r);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.setScalar(sd.scale * (1.1 - t * 0.5));
        dummy.updateMatrix();
        dropInst.setMatrixAt(i, dummy.matrix);
      }
      dropInst.instanceMatrix.needsUpdate = true;
    },
  };
}
