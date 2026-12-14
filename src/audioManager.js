// Pure WebAudio procedural sound engine for Bazi Nagar (zero external audio files).
// Starts muted per browser autoplay rules and unlocks cleanly on first tap / toggle.
// Master chain uses gain staging -> glue compressor -> peak limiter to stay loud & clear
// on phone speakers without clipping or harsh distortion.

const FOUNTAIN_SPOTS = [
  { x: 0, z: -82, radius: 118, weight: 1.0 },     // Downtown Grand Central Fountain
  { x: -107, z: -105, radius: 78, weight: 0.8 },  // Paheli Mohalla Park Fountain
  { x: 107, z: -105, radius: 78, weight: 0.8 },   // Case Colony Park Fountain
  { x: -107, z: 128, radius: 78, weight: 0.8 },   // Hisaab Heights Park Fountain
  { x: 107, z: 128, radius: 78, weight: 0.8 },    // Kahani Chowk Park Fountain
];

const PLAZA_SPOTS = [
  { x: 0, z: 0, radius: 105, weight: 1.0 },       // Bazi Tower Plaza
  { x: 0, z: -82, radius: 95, weight: 0.95 },     // Downtown Plaza
];

const RIVER_Z_MIN = 38;
const RIVER_Z_MAX = 58;
const RIVER_AUDIBLE_RANGE = 96;

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function safeFinite(v, fallback = 0) {
  return Number.isFinite(v) ? v : fallback;
}

function computeSoftDriveCurve(drive = 2.2, samples = 1024) {
  const curve = new Float32Array(samples);
  const norm = Math.tanh(drive) || 1;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    // Slight asymmetry produces natural 2nd-order automotive exhaust warmth
    curve[i] = Math.tanh((x + 0.08 * x * x) * drive) / norm;
  }
  return curve;
}

function createSeamlessNoiseBuffer(ctx, seconds, kind) {
  const sampleRate = ctx.sampleRate || 44100;
  const len = Math.max(1024, Math.floor(sampleRate * seconds));
  const fadeLen = Math.min(Math.floor(sampleRate * 0.14), Math.floor(len * 0.15));
  const totalLen = len + fadeLen;
  const raw = new Float32Array(totalLen);

  if (kind === 'brown') {
    let last = 0;
    for (let i = 0; i < totalLen; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.028 * white) / 1.028;
      raw[i] = last * 3.6;
    }
  } else if (kind === 'pink') {
    // Paul Kellet pink noise approximation (-3 dB/oct, warm & natural)
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    let b3 = 0;
    let b4 = 0;
    let b5 = 0;
    let b6 = 0;
    for (let i = 0; i < totalLen; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99886 * b0 + white * 0.0555179;
      b1 = 0.99332 * b1 + white * 0.0750759;
      b2 = 0.96900 * b2 + white * 0.1538520;
      b3 = 0.86650 * b3 + white * 0.3104856;
      b4 = 0.55000 * b4 + white * 0.5329522;
      b5 = -0.7616 * b5 - white * 0.0168980;
      const pink = b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362;
      b6 = white * 0.115926;
      raw[i] = pink * 0.16;
    }
  } else {
    for (let i = 0; i < totalLen; i++) {
      raw[i] = (Math.random() * 2 - 1) * 0.72;
    }
  }

  // Seamless overlap crossfade between buffer tail and start to eliminate loop clicks
  const buffer = ctx.createBuffer(1, len, sampleRate);
  const out = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) {
    out[i] = clamp(raw[i], -0.95, 0.95);
  }
  for (let i = 0; i < fadeLen; i++) {
    const t = i / fadeLen;
    const head = out[i];
    const tail = clamp(raw[len + i], -0.95, 0.95);
    out[i] = head * t + tail * (1 - t);
  }
  return buffer;
}

function computeSpotProximity(x, z, spots) {
  let best = 0;
  for (let i = 0; i < spots.length; i++) {
    const s = spots[i];
    const dist = Math.hypot(x - s.x, z - s.z);
    if (dist < s.radius) {
      const t = 1 - dist / s.radius;
      const val = t * t * (3 - 2 * t) * s.weight;
      if (val > best) best = val;
    }
  }
  return clamp(best, 0, 1);
}

function computeRiverProximity(z) {
  const dist = z < RIVER_Z_MIN ? RIVER_Z_MIN - z : z > RIVER_Z_MAX ? z - RIVER_Z_MAX : 0;
  if (dist >= RIVER_AUDIBLE_RANGE) return 0;
  const t = 1 - dist / RIVER_AUDIBLE_RANGE;
  return t * t * (3 - 2 * t);
}

function computeCarGearRpm(speedAbs, accelEnv) {
  let rpm = 0.08;
  if (speedAbs < 9.5) {
    rpm = 0.08 + (speedAbs / 9.5) * 0.78;
  } else if (speedAbs < 18.5) {
    rpm = 0.38 + ((speedAbs - 9.5) / 9.0) * 0.52;
  } else if (speedAbs < 27.0) {
    rpm = 0.46 + ((speedAbs - 18.5) / 8.5) * 0.48;
  } else {
    rpm = 0.54 + Math.min(1, (speedAbs - 27.0) / 7.0) * 0.46;
  }
  return clamp(rpm + accelEnv * 0.24, 0.08, 1.18);
}

export function createAudioManager() {
  let muted = true;
  let userExplicitlyToggled = false;
  let firstTapHandled = false;
  let loadingActive = true;

  let ctx = null;
  let masterGain = null;
  let glueCompressor = null;
  let peakLimiter = null;

  let whiteBuffer = null;
  let pinkBuffer = null;
  let brownBuffer = null;

  // Buses
  let ambienceGain = null;
  let carGain = null;
  let heliGain = null;
  let uiGain = null;

  // Ambience layers
  let cityHumGain = null;
  let trafficWashGain = null;
  let windGain = null;
  let windFilter = null;
  let fountainBodyGain = null;
  let fountainSparkleGain = null;
  let riverGain = null;
  let murmurGain = null;
  let murmurFilter1 = null;
  let murmurFilter2 = null;

  // Car layers
  let engSubOsc = null;
  let engMainOsc = null;
  let engHarmOsc = null;
  let engSnarlOsc = null;
  let engSnarlGain = null;
  let engChugLfo = null;
  let engChugDepth = null;
  let engPreGain = null;
  let engBodyFilter = null;
  let engFormantFilter = null;
  let engBusGain = null;
  let revWhineOsc = null;
  let revWhineGain = null;
  let intakeFilter = null;
  let intakeNoiseGain = null;
  let roadFilter = null;
  let roadNoiseGain = null;
  let scrubFilter = null;
  let scrubNoiseGain = null;
  let brakeLowGain = null;

  // Helicopter layers
  let rotorLfo = null;
  let rotorLowFilter = null;
  let rotorSlapFilter = null;
  let tailRotorOsc = null;
  let turbineOsc1 = null;
  let turbineOsc2 = null;
  let turbineFilter = null;
  let turbineGain = null;

  // Dynamic state
  let currentMode = 'orbit';
  let prevMode = 'orbit';
  let currentSpeed = 0;
  let prevSpeedAbs = 0;
  let currentNightMix = 0;
  let currentEveningMix = 0;
  let accelEnv = 0;
  let brakeEnv = 0;
  let turnEnv = 0;
  let lastWalkStride = null;

  let nextBirdAt = 0;
  let nextCricketAt = 0;
  let nextHornAt = 0;
  let nextPassingCarAt = 0;
  let nextAmbientStepAt = 0;

  // Diagnostic telemetry for verification & gain assertions
  const telemetry = {
    masterTarget: 0,
    ambienceTarget: 0,
    carTarget: 0,
    heliTarget: 0,
    engBusTarget: 0,
    intakeTarget: 0,
    roadTarget: 0,
    scrubTarget: 0,
    brakeLowTarget: 0,
    revWhineTarget: 0,
    cityHumTarget: 0,
    trafficWashTarget: 0,
    windTarget: 0,
    fountainBodyTarget: 0,
    fountainSparkleTarget: 0,
    riverTarget: 0,
    murmurTarget: 0,
    engineFundamentalHz: 60,
    engineFilterHz: 540,
    rotorLfoHz: 12.6,
    scrubFilterHz: 1400,
    fountainProximity: 0,
    riverProximity: 0,
    events: {
      bird: 0,
      cricket: 0,
      horn: 0,
      passingCar: 0,
      footstep: 0,
      click: 0,
      chime: 0,
      carStart: 0,
    },
  };

  function makeBiquad(type, frequency, Q = 0.7, gainDb = 0) {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = frequency;
    if (f.Q) f.Q.value = Q;
    if (f.gain && gainDb !== 0) f.gain.value = gainDb;
    return f;
  }

  function connectNoiseChain(buffer, filters, initialGain, dest) {
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    src.loopStart = Math.random() * 1.5;
    let node = src;
    for (let i = 0; i < filters.length; i++) {
      node.connect(filters[i]);
      node = filters[i];
    }
    const g = ctx.createGain();
    g.gain.value = initialGain;
    node.connect(g);
    g.connect(dest);
    src.start();
    return g;
  }

  function setParam(param, value, now, tc = 0.1) {
    if (!param) return;
    const v = safeFinite(value, 0);
    if (typeof param.setTargetAtTime === 'function') {
      param.setTargetAtTime(v, now, tc);
    } else {
      param.value = v;
    }
  }

  function ensureContext() {
    if (ctx) return true;
    const AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AudioCtx) return false;

    try {
      ctx = new AudioCtx();
    } catch {
      return false;
    }

    // Master chain: masterGain -> glueCompressor -> peakLimiter -> destination
    masterGain = ctx.createGain();
    masterGain.gain.value = 0;

    glueCompressor = ctx.createDynamicsCompressor();
    glueCompressor.threshold.value = -16;
    glueCompressor.knee.value = 14;
    glueCompressor.ratio.value = 3.5;
    glueCompressor.attack.value = 0.005;
    glueCompressor.release.value = 0.16;

    peakLimiter = ctx.createDynamicsCompressor();
    peakLimiter.threshold.value = -1.5;
    peakLimiter.knee.value = 0;
    peakLimiter.ratio.value = 20;
    peakLimiter.attack.value = 0.001;
    peakLimiter.release.value = 0.06;

    masterGain.connect(glueCompressor);
    glueCompressor.connect(peakLimiter);
    peakLimiter.connect(ctx.destination);

    // Seamless noise beds
    whiteBuffer = createSeamlessNoiseBuffer(ctx, 4.0, 'white');
    pinkBuffer = createSeamlessNoiseBuffer(ctx, 4.0, 'pink');
    brownBuffer = createSeamlessNoiseBuffer(ctx, 4.0, 'brown');

    // Dedicated UI bus (clean, punchy, protected by master limiter)
    uiGain = ctx.createGain();
    uiGain.gain.value = 0.95;
    uiGain.connect(masterGain);

    // =========================================================================
    // 1. LIVING CITY AMBIENCE BUS (Hum, Traffic Wash, Wind, Fountains, River, Murmur)
    // =========================================================================
    ambienceGain = ctx.createGain();
    ambienceGain.gain.value = 0;
    ambienceGain.connect(masterGain);

    cityHumGain = connectNoiseChain(
      brownBuffer,
      [makeBiquad('lowpass', 290, 0.65)],
      0.24,
      ambienceGain
    );

    const trafficBaseGain = ctx.createGain();
    trafficBaseGain.gain.value = 0.85;
    const trafficLfo = ctx.createOscillator();
    trafficLfo.type = 'sine';
    trafficLfo.frequency.value = 0.15;
    const trafficLfoDepth = ctx.createGain();
    trafficLfoDepth.gain.value = 0.22;
    trafficLfo.connect(trafficLfoDepth);
    trafficLfoDepth.connect(trafficBaseGain.gain);
    trafficLfo.start();

    trafficWashGain = connectNoiseChain(
      pinkBuffer,
      [makeBiquad('bandpass', 460, 0.58), makeBiquad('lowpass', 1100, 0.7)],
      0.18,
      trafficBaseGain
    );
    trafficBaseGain.connect(ambienceGain);

    windFilter = makeBiquad('bandpass', 560, 0.55);
    windGain = connectNoiseChain(pinkBuffer, [windFilter], 0.05, ambienceGain);

    // Fountain water body + sparkling droplet shimmer
    fountainBodyGain = connectNoiseChain(
      pinkBuffer,
      [makeBiquad('bandpass', 1100, 0.72), makeBiquad('lowpass', 2600, 0.7)],
      0,
      ambienceGain
    );

    const ftnShimmerMod = ctx.createGain();
    ftnShimmerMod.gain.value = 0.82;
    const ftnLfo = ctx.createOscillator();
    ftnLfo.type = 'sine';
    ftnLfo.frequency.value = 1.75;
    const ftnLfoDepth = ctx.createGain();
    ftnLfoDepth.gain.value = 0.24;
    ftnLfo.connect(ftnLfoDepth);
    ftnLfoDepth.connect(ftnShimmerMod.gain);
    ftnLfo.start();

    fountainSparkleGain = connectNoiseChain(
      whiteBuffer,
      [makeBiquad('bandpass', 3200, 1.05)],
      0,
      ftnShimmerMod
    );
    ftnShimmerMod.connect(ambienceGain);

    // River water wash (waves lapping softly)
    const riverSwell = ctx.createGain();
    riverSwell.gain.value = 0.85;
    const riverLfo = ctx.createOscillator();
    riverLfo.type = 'sine';
    riverLfo.frequency.value = 0.27;
    const riverLfoDepth = ctx.createGain();
    riverLfoDepth.gain.value = 0.22;
    riverLfo.connect(riverLfoDepth);
    riverLfoDepth.connect(riverSwell.gain);
    riverLfo.start();

    riverGain = connectNoiseChain(
      pinkBuffer,
      [makeBiquad('highpass', 160, 0.7), makeBiquad('lowpass', 1050, 0.75)],
      0,
      riverSwell
    );
    riverSwell.connect(ambienceGain);

    // Market / plaza murmur feel (dual modulated vocal-formant bandpass layers)
    murmurGain = ctx.createGain();
    murmurGain.gain.value = 0;
    murmurGain.connect(ambienceGain);

    murmurFilter1 = makeBiquad('bandpass', 560, 2.0);
    murmurFilter2 = makeBiquad('bandpass', 1180, 2.3);
    const murmurLp = makeBiquad('lowpass', 1850, 0.8);
    murmurFilter1.connect(murmurLp);
    murmurFilter2.connect(murmurLp);
    murmurLp.connect(murmurGain);

    const murmurSrc = ctx.createBufferSource();
    murmurSrc.buffer = pinkBuffer;
    murmurSrc.loop = true;
    murmurSrc.loopStart = 0.4;
    const murmurMod1 = ctx.createGain();
    murmurMod1.gain.value = 0.65;
    const murmurMod2 = ctx.createGain();
    murmurMod2.gain.value = 0.5;
    murmurSrc.connect(murmurMod1);
    murmurSrc.connect(murmurMod2);
    murmurMod1.connect(murmurFilter1);
    murmurMod2.connect(murmurFilter2);
    murmurSrc.start();

    // =========================================================================
    // 2. GAADI LUXURY SUPERCAR AUDIO ENGINE (Loud, Rich, Responsive)
    // =========================================================================
    carGain = ctx.createGain();
    carGain.gain.value = 0;
    carGain.connect(masterGain);

    engPreGain = ctx.createGain();
    engPreGain.gain.value = 0.72;

    const engShaper = ctx.createWaveShaper();
    engShaper.curve = computeSoftDriveCurve(2.2);
    engShaper.oversample = '2x';

    engBodyFilter = makeBiquad('lowpass', 540, 1.55);
    engFormantFilter = makeBiquad('peaking', 320, 1.35, 5.0);
    engBusGain = ctx.createGain();
    engBusGain.gain.value = 0.68;

    engSubOsc = ctx.createOscillator();
    engSubOsc.type = 'triangle';
    engSubOsc.frequency.value = 31.5;
    const subGain = ctx.createGain();
    subGain.gain.value = 0.34;

    engMainOsc = ctx.createOscillator();
    engMainOsc.type = 'sawtooth';
    engMainOsc.frequency.value = 63;
    const mainOscGain = ctx.createGain();
    mainOscGain.gain.value = 0.62;

    engHarmOsc = ctx.createOscillator();
    engHarmOsc.type = 'sawtooth';
    engHarmOsc.frequency.value = 126;
    const harmOscGain = ctx.createGain();
    harmOscGain.gain.value = 0.44;

    engSnarlOsc = ctx.createOscillator();
    engSnarlOsc.type = 'sawtooth';
    engSnarlOsc.frequency.value = 94.5;
    engSnarlGain = ctx.createGain();
    engSnarlGain.gain.value = 0.22;

    engSubOsc.connect(subGain);
    engMainOsc.connect(mainOscGain);
    engHarmOsc.connect(harmOscGain);
    engSnarlOsc.connect(engSnarlGain);

    subGain.connect(engPreGain);
    mainOscGain.connect(engPreGain);
    harmOscGain.connect(engPreGain);
    engSnarlGain.connect(engPreGain);

    engPreGain.connect(engShaper);
    engShaper.connect(engBodyFilter);
    engBodyFilter.connect(engFormantFilter);
    engFormantFilter.connect(engBusGain);
    engBusGain.connect(carGain);

    // Rhythmic firing lope LFO at idle/low RPM
    engChugLfo = ctx.createOscillator();
    engChugLfo.type = 'sine';
    engChugLfo.frequency.value = 12.5;
    engChugDepth = ctx.createGain();
    engChugDepth.gain.value = 55;
    engChugLfo.connect(engChugDepth);
    engChugDepth.connect(engBodyFilter.frequency);

    engSubOsc.start();
    engMainOsc.start();
    engHarmOsc.start();
    engSnarlOsc.start();
    engChugLfo.start();

    // Reverse gear subtle whine
    revWhineOsc = ctx.createOscillator();
    revWhineOsc.type = 'triangle';
    revWhineOsc.frequency.value = 280;
    revWhineGain = ctx.createGain();
    revWhineGain.gain.value = 0;
    revWhineOsc.connect(revWhineGain);
    revWhineGain.connect(carGain);
    revWhineOsc.start();

    // Acceleration intake / exhaust roar
    intakeFilter = makeBiquad('bandpass', 560, 1.05);
    intakeNoiseGain = connectNoiseChain(
      pinkBuffer,
      [intakeFilter, makeBiquad('lowpass', 2400, 0.7)],
      0,
      carGain
    );

    // Asphalt tire roll
    roadFilter = makeBiquad('bandpass', 420, 0.65);
    roadNoiseGain = connectNoiseChain(pinkBuffer, [roadFilter], 0, carGain);

    // Cornering & braking tire scrub + brake rumble
    scrubFilter = makeBiquad('bandpass', 1420, 2.8);
    scrubNoiseGain = connectNoiseChain(whiteBuffer, [scrubFilter], 0, carGain);

    brakeLowGain = connectNoiseChain(
      brownBuffer,
      [makeBiquad('lowpass', 240, 0.9)],
      0,
      carGain
    );

    // =========================================================================
    // 3. HELICOPTER ROTOR & TURBINE (Crisp Blade Whop + Air Slap + Turbine)
    // =========================================================================
    heliGain = ctx.createGain();
    heliGain.gain.value = 0;
    heliGain.connect(masterGain);

    rotorLfo = ctx.createOscillator();
    rotorLfo.type = 'sawtooth';
    rotorLfo.frequency.value = 12.6;

    rotorLowFilter = makeBiquad('lowpass', 520, 1.15);
    const rotorThumpGain = ctx.createGain();
    rotorThumpGain.gain.value = 0.5;
    const rotorLfoDepth = ctx.createGain();
    rotorLfoDepth.gain.value = -0.4;
    rotorLfo.connect(rotorLfoDepth);
    rotorLfoDepth.connect(rotorThumpGain.gain);

    const rotorSrc = ctx.createBufferSource();
    rotorSrc.buffer = brownBuffer;
    rotorSrc.loop = true;
    rotorSrc.connect(rotorLowFilter);
    rotorLowFilter.connect(rotorThumpGain);
    rotorThumpGain.connect(heliGain);

    rotorSlapFilter = makeBiquad('bandpass', 1180, 0.95);
    const rotorSlapGain = ctx.createGain();
    rotorSlapGain.gain.value = 0.24;
    const slapLfoDepth = ctx.createGain();
    slapLfoDepth.gain.value = -0.2;
    rotorLfo.connect(slapLfoDepth);
    slapLfoDepth.connect(rotorSlapGain.gain);

    const slapSrc = ctx.createBufferSource();
    slapSrc.buffer = pinkBuffer;
    slapSrc.loop = true;
    slapSrc.connect(rotorSlapFilter);
    rotorSlapFilter.connect(rotorSlapGain);
    rotorSlapGain.connect(heliGain);

    tailRotorOsc = ctx.createOscillator();
    tailRotorOsc.type = 'triangle';
    tailRotorOsc.frequency.value = 175;
    const tailGain = ctx.createGain();
    tailGain.gain.value = 0.085;
    tailRotorOsc.connect(tailGain);
    tailGain.connect(heliGain);

    turbineOsc1 = ctx.createOscillator();
    turbineOsc1.type = 'sawtooth';
    turbineOsc1.frequency.value = 720;
    turbineOsc2 = ctx.createOscillator();
    turbineOsc2.type = 'sine';
    turbineOsc2.frequency.value = 1440;
    turbineFilter = makeBiquad('bandpass', 980, 3.2);
    turbineGain = ctx.createGain();
    turbineGain.gain.value = 0.09;
    turbineOsc1.connect(turbineFilter);
    turbineOsc2.connect(turbineFilter);
    turbineFilter.connect(turbineGain);
    turbineGain.connect(heliGain);

    rotorLfo.start();
    rotorSrc.start();
    slapSrc.start();
    tailRotorOsc.start();
    turbineOsc1.start();
    turbineOsc2.start();

    const now = ctx.currentTime;
    nextBirdAt = now + 0.9;
    nextCricketAt = now + 1.4;
    nextHornAt = now + 4.2;
    nextPassingCarAt = now + 3.5;
    nextAmbientStepAt = now + 1.5;
    return true;
  }

  function resumeIfAllowed() {
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
  }

  function syncMasterGain() {
    if (!ctx || !masterGain) return;
    const now = ctx.currentTime;
    const target = !muted && !loadingActive ? 0.94 : 0;
    telemetry.masterTarget = target;
    setParam(masterGain.gain, target, now, 0.06);
  }

  function isSoundLive() {
    return Boolean(ctx && !muted && !loadingActive);
  }

  // ===========================================================================
  // ONE-SHOT SYNTHESIZED LIVING CITY & UI SOUNDS
  // ===========================================================================
  function triggerBirdChirp(now, intensity = 1) {
    if (!isSoundLive() || !ambienceGain || currentNightMix > 0.72) return;
    const notes = Math.random() > 0.4 ? 3 : 2;
    const baseFreq = 2150 + Math.random() * 1150;
    const dayScale = clamp(1 - currentNightMix * 0.75, 0.2, 1) * clamp(intensity, 0.25, 1.1);

    for (let i = 0; i < notes; i++) {
      const t0 = now + i * (0.095 + Math.random() * 0.045);
      const dur = 0.065 + Math.random() * 0.045;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = i % 2 === 0 ? 'sine' : 'triangle';
      const fStart = baseFreq * (1 + (Math.random() - 0.3) * 0.22);
      const fPeak = fStart * (1.18 + Math.random() * 0.24);
      osc.frequency.setValueAtTime(fStart, t0);
      osc.frequency.exponentialRampToValueAtTime(fPeak, t0 + dur * 0.5);
      osc.frequency.exponentialRampToValueAtTime(Math.max(400, fStart * 0.9), t0 + dur);

      const peakGain = (0.085 + Math.random() * 0.04) * dayScale;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(peakGain, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      osc.connect(g);
      g.connect(ambienceGain);
      osc.start(t0);
      osc.stop(t0 + dur + 0.025);
    }
    telemetry.events.bird++;
  }

  function triggerCricket(now, intensity = 1) {
    if (!isSoundLive() || !ambienceGain) return;
    const nightWeight = Math.max(currentNightMix, currentEveningMix * 0.55);
    if (nightWeight < 0.28) return;
    const peak = 0.042 * clamp(nightWeight, 0, 1) * clamp(intensity, 0.3, 1);
    for (let i = 0; i < 3; i++) {
      const t0 = now + i * 0.052;
      const dur = 0.034;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(4150 + i * 25, t0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(peak, t0 + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g);
      g.connect(ambienceGain);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
    }
    telemetry.events.cricket++;
  }

  function triggerTrafficHorn(now, intensity = 1) {
    if (!isSoundLive() || !ambienceGain || currentNightMix > 0.85) return;
    const pips = Math.random() > 0.42 ? 2 : 1;
    const intervals = Math.random() > 0.5 ? [370, 466] : [392, 494];
    const peak = (0.068 + Math.random() * 0.024) * clamp(intensity, 0.35, 1);

    for (let p = 0; p < pips; p++) {
      const t0 = now + p * 0.175;
      const dur = 0.115 + Math.random() * 0.04;
      const filter = makeBiquad('bandpass', 780, 0.85);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(peak, t0 + 0.014);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      for (const freq of intervals) {
        const osc = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, t0);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.985, t0 + dur);
        osc.connect(filter);
        osc.start(t0);
        osc.stop(t0 + dur + 0.025);
      }
      filter.connect(g);
      g.connect(ambienceGain);
    }
    telemetry.events.horn++;
  }

  function triggerPassingCar(now, intensity = 1) {
    if (!isSoundLive() || !ambienceGain || !pinkBuffer) return;
    const dur = 1.25 + Math.random() * 0.45;
    const src = ctx.createBufferSource();
    src.buffer = pinkBuffer;
    src.loop = true;
    const filter = makeBiquad('bandpass', 240, 0.9);
    filter.frequency.setValueAtTime(240, now);
    filter.frequency.exponentialRampToValueAtTime(620, now + dur * 0.48);
    filter.frequency.exponentialRampToValueAtTime(210, now + dur);

    const peak = 0.11 * clamp(intensity, 0.25, 1);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(peak, now + dur * 0.45);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(filter);
    filter.connect(g);
    g.connect(ambienceGain);
    src.start(now, Math.random() * 2);
    src.stop(now + dur + 0.04);
    telemetry.events.passingCar++;
  }

  function triggerFootstep(now, strength = 1) {
    if (!isSoundLive() || !ambienceGain || !pinkBuffer) return;
    const s = clamp(strength, 0.2, 1.2);
    // Soft sole thud
    const thud = ctx.createOscillator();
    const thudGain = ctx.createGain();
    thud.type = 'triangle';
    const basePitch = 110 + Math.random() * 24;
    thud.frequency.setValueAtTime(basePitch, now);
    thud.frequency.exponentialRampToValueAtTime(58, now + 0.055);
    thudGain.gain.setValueAtTime(0.0001, now);
    thudGain.gain.linearRampToValueAtTime(0.14 * s, now + 0.006);
    thudGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);
    thud.connect(thudGain);
    thudGain.connect(ambienceGain);
    thud.start(now);
    thud.stop(now + 0.08);

    // Light gravel/pavement scuff
    const scuff = ctx.createBufferSource();
    scuff.buffer = pinkBuffer;
    scuff.loop = true;
    const scuffFilter = makeBiquad('bandpass', 960 + Math.random() * 340, 1.35);
    const scuffGain = ctx.createGain();
    scuffGain.gain.setValueAtTime(0.0001, now);
    scuffGain.gain.linearRampToValueAtTime(0.11 * s, now + 0.008);
    scuffGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.07);
    scuff.connect(scuffFilter);
    scuffFilter.connect(scuffGain);
    scuffGain.connect(ambienceGain);
    scuff.start(now, Math.random() * 2);
    scuff.stop(now + 0.085);

    telemetry.events.footstep++;
  }

  function triggerCarStartPurr(now) {
    if (!isSoundLive() || !carGain || !engMainOsc) return;
    // Brief throttle flare to announce Gaadi engine startup cleanly
    accelEnv = Math.max(accelEnv, 0.72);
    if (engBodyFilter) {
      engBodyFilter.frequency.setTargetAtTime(1180, now, 0.05);
    }
    telemetry.events.carStart++;
  }

  function playClick() {
    if (muted || loadingActive || !ensureContext()) return;
    resumeIfAllowed();
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(920, now);
    osc.frequency.exponentialRampToValueAtTime(460, now + 0.032);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.22, now + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.038);
    osc.connect(g);
    g.connect(uiGain);
    osc.start(now);
    osc.stop(now + 0.045);

    if (pinkBuffer) {
      const tick = ctx.createBufferSource();
      tick.buffer = pinkBuffer;
      const tickFilter = makeBiquad('bandpass', 1900, 1.5);
      const tickGain = ctx.createGain();
      tickGain.gain.setValueAtTime(0.0001, now);
      tickGain.gain.linearRampToValueAtTime(0.09, now + 0.002);
      tickGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.016);
      tick.connect(tickFilter);
      tickFilter.connect(tickGain);
      tickGain.connect(uiGain);
      tick.start(now, Math.random() * 1.5);
      tick.stop(now + 0.025);
    }
    telemetry.events.click++;
  }

  function playFoundChime() {
    if (muted || loadingActive || !ensureContext()) return;
    resumeIfAllowed();
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      const t0 = now + idx * 0.075;
      const dur = idx === notes.length - 1 ? 0.48 : 0.26;
      const osc = ctx.createOscillator();
      const overtone = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t0);
      overtone.type = 'sine';
      overtone.frequency.setValueAtTime(freq * 2, t0);

      const overGain = ctx.createGain();
      overGain.gain.value = 0.24;

      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.2, t0 + 0.012);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

      osc.connect(g);
      overtone.connect(overGain);
      overGain.connect(g);
      g.connect(uiGain);

      osc.start(t0);
      overtone.start(t0);
      osc.stop(t0 + dur + 0.03);
      overtone.stop(t0 + dur + 0.03);
    });
    telemetry.events.chime++;
  }

  // ===========================================================================
  // PER-FRAME REALTIME AUDIO UPDATE
  // ===========================================================================
  function update({
    mode = 'orbit',
    carSpeed = 0,
    carGas = null,
    carSteer = 0,
    heliLoad = 0,
    walkPhase = 0,
    walkSpeed = 0,
    cameraY = 48,
    listenerX = 0,
    listenerZ = -24,
    nightMix = 0,
    eveningMix = 0,
    dt = 0.016,
    isLoading = false,
  } = {}) {
    prevMode = currentMode;
    currentMode = mode;
    currentSpeed = safeFinite(carSpeed, 0);
    currentNightMix = clamp(safeFinite(nightMix, 0), 0, 1);
    currentEveningMix = clamp(safeFinite(eveningMix, 0), 0, 1);
    loadingActive = Boolean(isLoading);

    const frameDt = clamp(safeFinite(dt, 0.016), 0.004, 0.1);
    const speedAbs = Math.abs(currentSpeed);
    const speedDeltaPerSec = (speedAbs - prevSpeedAbs) / frameDt;
    prevSpeedAbs = speedAbs;

    const hasExplicitGas = Number.isFinite(carGas);
    const gasVal = hasExplicitGas ? clamp(carGas, -1, 1) : 0;
    const steerVal = clamp(safeFinite(carSteer, 0), -1, 1);

    // Derive acceleration, braking & cornering envelopes smoothly
    const isAccelerating =
      currentMode === 'gaadi' &&
      ((hasExplicitGas && gasVal > 0.08 && currentSpeed >= -0.5) ||
        speedDeltaPerSec > 2.2);
    const accelGoal = isAccelerating
      ? clamp(Math.max(gasVal, speedDeltaPerSec / 22), 0.25, 1)
      : 0;
    accelEnv += (accelGoal - accelEnv) * (1 - Math.exp(-frameDt * (accelGoal > accelEnv ? 12 : 4.5)));

    const isBraking =
      currentMode === 'gaadi' &&
      speedAbs > 1.0 &&
      ((hasExplicitGas && gasVal < -0.1 && currentSpeed > 0.8) ||
        speedDeltaPerSec < -8.0);
    const brakeGoal = isBraking ? clamp(speedAbs / 20, 0.25, 1) : 0;
    brakeEnv += (brakeGoal - brakeEnv) * (1 - Math.exp(-frameDt * (brakeGoal > brakeEnv ? 14 : 7.5)));

    const isTurning = currentMode === 'gaadi' && Math.abs(steerVal) > 0.12 && speedAbs > 4.0;
    const turnGoal = isTurning
      ? clamp(Math.abs(steerVal) * Math.min(1, (speedAbs - 4.0) / 16), 0, 1)
      : 0;
    turnEnv += (turnGoal - turnEnv) * (1 - Math.exp(-frameDt * 10));

    if (!ctx) return;
    syncMasterGain();

    const now = ctx.currentTime;
    const isAudible = !muted && !loadingActive;

    // Spatial & altitude context
    const camY = clamp(safeFinite(cameraY, 48), 1, 300);
    const lx = safeFinite(listenerX, 0);
    const lz = safeFinite(listenerZ, -24);
    const groundFactor = clamp(1 - (camY - 22) / 145, 0.22, 1.0);
    const heightFactor = clamp((camY - 25) / 160, 0, 1);
    const dayTrafficWeight = clamp(1 - currentNightMix * 0.45 - currentEveningMix * 0.12, 0.45, 1);
    const dayBustleWeight = clamp(1 - currentNightMix * 0.7 - currentEveningMix * 0.15, 0.22, 1);

    const fountainProx = computeSpotProximity(lx, lz, FOUNTAIN_SPOTS);
    const plazaProx = computeSpotProximity(lx, lz, PLAZA_SPOTS);
    const riverProx = computeRiverProximity(lz);
    telemetry.fountainProximity = fountainProx;
    telemetry.riverProximity = riverProx;

    // -------------------------------------------------------------------------
    // 1. LIVING CITY AMBIENCE MIX & SPATIAL LAYERS
    // -------------------------------------------------------------------------
    let ambTarget = 0;
    if (isAudible) {
      if (currentMode === 'gaadi') {
        ambTarget = 0.36 - currentNightMix * 0.1;
      } else if (currentMode === 'helicopter') {
        ambTarget = 0.30 - currentNightMix * 0.08;
      } else {
        ambTarget = 0.80 - currentNightMix * 0.18 - currentEveningMix * 0.05;
      }
      ambTarget = Math.max(0, ambTarget);
    }
    telemetry.ambienceTarget = ambTarget;
    setParam(ambienceGain.gain, ambTarget, now, 0.18);

    const humTarget = isAudible ? (0.18 + 0.10 * groundFactor) * dayTrafficWeight : 0;
    const trafficTarget = isAudible ? (0.12 + 0.12 * groundFactor) * dayTrafficWeight : 0;
    const windTarget = isAudible
      ? 0.04 + heightFactor * 0.18 + (currentMode === 'helicopter' ? 0.1 : 0)
      : 0;
    const ftnBodyTarget = isAudible ? fountainProx * groundFactor * 0.28 : 0;
    const ftnSparkleTarget = isAudible ? fountainProx * groundFactor * 0.14 : 0;
    const rivTarget = isAudible ? riverProx * groundFactor * 0.24 : 0;
    const murTarget = isAudible ? (0.08 + plazaProx * 0.16) * groundFactor * dayBustleWeight : 0;

    telemetry.cityHumTarget = humTarget;
    telemetry.trafficWashTarget = trafficTarget;
    telemetry.windTarget = windTarget;
    telemetry.fountainBodyTarget = ftnBodyTarget;
    telemetry.fountainSparkleTarget = ftnSparkleTarget;
    telemetry.riverTarget = rivTarget;
    telemetry.murmurTarget = murTarget;

    setParam(cityHumGain.gain, humTarget, now, 0.25);
    setParam(trafficWashGain.gain, trafficTarget, now, 0.25);
    setParam(windGain.gain, windTarget, now, 0.3);
    setParam(windFilter.frequency, 520 + 180 * Math.sin(now * 0.24) + heightFactor * 240, now, 0.3);
    setParam(fountainBodyGain.gain, ftnBodyTarget, now, 0.25);
    setParam(fountainSparkleGain.gain, ftnSparkleTarget, now, 0.25);
    setParam(riverGain.gain, rivTarget, now, 0.25);
    setParam(murmurGain.gain, murTarget, now, 0.28);
    setParam(murmurFilter1.frequency, 540 + 130 * Math.sin(now * 1.9), now, 0.18);
    setParam(murmurFilter2.frequency, 1160 + 210 * Math.cos(now * 1.4), now, 0.18);

    // -------------------------------------------------------------------------
    // 2. GAADI LUXURY SUPERCAR ENGINE + GROWLS + BRAKING / TURNING FEEL
    // -------------------------------------------------------------------------
    if (isAudible && currentMode === 'gaadi') {
      if (prevMode !== 'gaadi') {
        triggerCarStartPurr(now);
      }
      const speedRatio = clamp(speedAbs / 34, 0, 1);
      const rpm = computeCarGearRpm(speedAbs, accelEnv);
      const brakePitchDrop = 1 - brakeEnv * 0.1;
      const f0 = (56 + rpm * 94) * brakePitchDrop;

      const bodyCutoff = 540 + rpm * 1250 + accelEnv * 650;
      const formantFreq = 300 + rpm * 320 + accelEnv * 110;
      const formantGainDb = 4.5 + accelEnv * 5.5;
      const snarlLevel = 0.20 + accelEnv * 0.24 + speedRatio * 0.1;
      const preLevel = 0.68 + accelEnv * 0.42 + speedRatio * 0.18;
      const engBusLevel = 0.66 + speedRatio * 0.22 + accelEnv * 0.18;

      const intakeLevel = 0.03 + accelEnv * 0.32 + speedRatio * 0.12;
      const intakeFreq = 480 + rpm * 880 + accelEnv * 260;
      const roadLevel = speedRatio * 0.30 + turnEnv * 0.12;
      const roadFreq = 320 + speedRatio * 520;
      const scrubLevel = brakeEnv * 0.18 + turnEnv * 0.18;
      const scrubFreq = brakeEnv > turnEnv ? 1680 - speedRatio * 240 : 1220 + speedRatio * 480;
      const brakeLowLevel = brakeEnv * 0.28;
      const revWhineLevel = currentSpeed < -0.6 ? clamp(Math.abs(currentSpeed) / 10, 0, 1) * 0.08 : 0;

      const carBusLevel = clamp(0.74 + speedRatio * 0.24 + accelEnv * 0.12, 0, 1.05);

      telemetry.engineFundamentalHz = f0;
      telemetry.engineFilterHz = bodyCutoff;
      telemetry.scrubFilterHz = scrubFreq;
      telemetry.engBusTarget = engBusLevel;
      telemetry.intakeTarget = intakeLevel;
      telemetry.roadTarget = roadLevel;
      telemetry.scrubTarget = scrubLevel;
      telemetry.brakeLowTarget = brakeLowLevel;
      telemetry.revWhineTarget = revWhineLevel;
      telemetry.carTarget = carBusLevel;

      setParam(engSubOsc.frequency, f0 * 0.5, now, 0.05);
      setParam(engMainOsc.frequency, f0, now, 0.05);
      setParam(engHarmOsc.frequency, f0 * 1.996, now, 0.05);
      setParam(engSnarlOsc.frequency, f0 * 1.498, now, 0.05);
      setParam(engSnarlGain.gain, snarlLevel, now, 0.06);
      setParam(engPreGain.gain, preLevel, now, 0.06);
      setParam(engBodyFilter.frequency, bodyCutoff, now, 0.06);
      setParam(engFormantFilter.frequency, formantFreq, now, 0.06);
      if (engFormantFilter.gain) setParam(engFormantFilter.gain, formantGainDb, now, 0.08);
      setParam(engChugLfo.frequency, 11 + rpm * 20, now, 0.08);
      setParam(engChugDepth.gain, 58 * (1 - speedRatio * 0.58), now, 0.08);
      setParam(engBusGain.gain, engBusLevel, now, 0.06);

      setParam(revWhineOsc.frequency, 260 + speedRatio * 340, now, 0.06);
      setParam(revWhineGain.gain, revWhineLevel, now, 0.06);

      setParam(intakeFilter.frequency, intakeFreq, now, 0.06);
      setParam(intakeNoiseGain.gain, intakeLevel, now, 0.06);
      setParam(roadFilter.frequency, roadFreq, now, 0.07);
      setParam(roadNoiseGain.gain, roadLevel, now, 0.07);
      setParam(scrubFilter.frequency, scrubFreq, now, 0.05);
      setParam(scrubNoiseGain.gain, scrubLevel, now, 0.05);
      setParam(brakeLowGain.gain, brakeLowLevel, now, 0.05);

      setParam(carGain.gain, carBusLevel, now, 0.06);
    } else {
      telemetry.carTarget = 0;
      telemetry.intakeTarget = 0;
      telemetry.roadTarget = 0;
      telemetry.scrubTarget = 0;
      telemetry.brakeLowTarget = 0;
      telemetry.revWhineTarget = 0;
      setParam(carGain.gain, 0, now, 0.1);
      setParam(scrubNoiseGain.gain, 0, now, 0.06);
      setParam(brakeLowGain.gain, 0, now, 0.06);
      setParam(revWhineGain.gain, 0, now, 0.06);
    }

    // -------------------------------------------------------------------------
    // 3. HELICOPTER ROTOR & TURBINE
    // -------------------------------------------------------------------------
    if (isAudible && currentMode === 'helicopter') {
      const hLoad = clamp(safeFinite(heliLoad, 0), 0, 1);
      const rotorHz = 12.6 + hLoad * 3.8;
      const heliBusLevel = 0.78 + hLoad * 0.2;

      telemetry.rotorLfoHz = rotorHz;
      telemetry.heliTarget = heliBusLevel;

      setParam(rotorLfo.frequency, rotorHz, now, 0.12);
      setParam(rotorLowFilter.frequency, 500 + hLoad * 260, now, 0.12);
      setParam(rotorSlapFilter.frequency, 1140 + hLoad * 360, now, 0.12);
      setParam(tailRotorOsc.frequency, 172 + hLoad * 44, now, 0.14);
      setParam(turbineOsc1.frequency, 700 + hLoad * 280, now, 0.2);
      setParam(turbineOsc2.frequency, 1400 + hLoad * 560, now, 0.2);
      setParam(turbineFilter.frequency, 960 + hLoad * 420, now, 0.2);
      setParam(turbineGain.gain, 0.085 + hLoad * 0.055, now, 0.15);
      setParam(heliGain.gain, heliBusLevel, now, 0.12);
    } else {
      telemetry.heliTarget = 0;
      setParam(heliGain.gain, 0, now, 0.14);
    }

    // -------------------------------------------------------------------------
    // 4. GHOOMO FOOTSTEPS & PERIODIC CITY LIFE TRIGGERS
    // -------------------------------------------------------------------------
    if (currentMode === 'ghoomo' && walkSpeed > 0.6) {
      const stride = Math.floor(safeFinite(walkPhase, 0) / Math.PI);
      if (lastWalkStride !== null && stride !== lastWalkStride) {
        triggerFootstep(now, 0.95);
      }
      lastWalkStride = stride;
    } else {
      lastWalkStride = null;
    }

    if (isAudible) {
      if (now >= nextBirdAt) {
        if (currentNightMix < 0.72 && camY < 190) {
          triggerBirdChirp(now, groundFactor);
        }
        nextBirdAt = now + 1.8 + Math.random() * 2.8;
      }

      if (now >= nextCricketAt) {
        if (currentNightMix > 0.3 || currentEveningMix > 0.55) {
          triggerCricket(now, groundFactor);
        }
        nextCricketAt = now + 1.1 + Math.random() * 1.6;
      }

      if (now >= nextHornAt) {
        if (currentNightMix < 0.85 && camY < 185) {
          triggerTrafficHorn(now, 0.55 + groundFactor * 0.45);
        }
        nextHornAt = now + 6.5 + Math.random() * 7.0;
      }

      if (now >= nextPassingCarAt) {
        if ((currentMode === 'orbit' || currentMode === 'ghoomo') && camY < 110 && currentNightMix < 0.85) {
          triggerPassingCar(now, groundFactor);
        }
        nextPassingCarAt = now + 5.2 + Math.random() * 5.8;
      }

      if (now >= nextAmbientStepAt) {
        if (currentMode === 'orbit' && camY < 62 && currentNightMix < 0.72) {
          triggerFootstep(now, 0.38 * groundFactor * (0.6 + plazaProx * 0.4));
        }
        nextAmbientStepAt = now + 0.9 + Math.random() * 1.4;
      }
    }
  }

  function setMuted(nextMuted) {
    muted = Boolean(nextMuted);
    if (!muted) {
      ensureContext();
      resumeIfAllowed();
    }
    syncMasterGain();
    return muted;
  }

  function toggleMute() {
    userExplicitlyToggled = true;
    firstTapHandled = true;
    return setMuted(!muted);
  }

  function unlockOnFirstTap(isSoundButton = false) {
    if (firstTapHandled || userExplicitlyToggled) {
      if (!muted) resumeIfAllowed();
      return muted;
    }
    firstTapHandled = true;
    if (!isSoundButton && !loadingActive) {
      return setMuted(false);
    }
    return muted;
  }

  function getDebugState() {
    return {
      muted,
      loadingActive,
      activeMode: currentMode,
      ready: Boolean(ctx),
      masterChain: ctx ? ['masterGain', 'glueCompressor', 'peakLimiter', 'destination'] : [],
      gains: {
        master: telemetry.masterTarget,
        ambience: telemetry.ambienceTarget,
        car: telemetry.carTarget,
        heli: telemetry.heliTarget,
        engBus: telemetry.engBusTarget,
        intake: telemetry.intakeTarget,
        road: telemetry.roadTarget,
        scrub: telemetry.scrubTarget,
        brakeLow: telemetry.brakeLowTarget,
        revWhine: telemetry.revWhineTarget,
        cityHum: telemetry.cityHumTarget,
        trafficWash: telemetry.trafficWashTarget,
        wind: telemetry.windTarget,
        fountainBody: telemetry.fountainBodyTarget,
        fountainSparkle: telemetry.fountainSparkleTarget,
        river: telemetry.riverTarget,
        murmur: telemetry.murmurTarget,
      },
      freqs: {
        engineFundamental: telemetry.engineFundamentalHz,
        engineFilter: telemetry.engineFilterHz,
        rotorLfo: telemetry.rotorLfoHz,
        scrubFilter: telemetry.scrubFilterHz,
      },
      spatial: {
        fountainProximity: telemetry.fountainProximity,
        riverProximity: telemetry.riverProximity,
      },
      events: { ...telemetry.events },
    };
  }

  return {
    isMuted: () => muted,
    toggleMute,
    setMuted,
    unlockOnFirstTap,
    playClick,
    playFoundChime,
    update,
    getDebugState,
  };
}
