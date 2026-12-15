// WebAudio sound engine for Bazi Nagar. City/heli/metro are procedural; the
// gaadi engine uses the user's supercar rev recording (assets/car_engine.mp3
// seamless loop + assets/car_rev.mp3 start/accelerate rev), with the
// procedural engine kept as a quiet body layer and full fallback.
// Starts muted per browser autoplay rules and unlocks cleanly on first tap / toggle.
// Iteration 14: awaaz phat rahi thi (car+city+heli sab clip) — master aur har bus
// kaafi neeche, compressor pehle pakadta hai, limiter -3dB par. Saaf pehle, tez baad me.

const FOUNTAIN_SPOTS = [
  { x: 0, z: -82, radius: 136, weight: 1.0 },     // Downtown Grand Central Fountain
  { x: 107, z: 128, radius: 74, weight: 0.72 },   // Bazi Park Pond
];

const PLAZA_SPOTS = [
  { x: 0, z: 0, radius: 112, weight: 1.0 },        // Bazi Tower Plaza
  { x: 0, z: -82, radius: 100, weight: 0.95 },     // Downtown Plaza
  { x: -55, z: -47, radius: 58, weight: 0.78 },    // Chai Nukkad Plaza
  { x: -107, z: -105, radius: 74, weight: 0.72 },  // Case Colony West Park
  { x: 107, z: -105, radius: 74, weight: 0.72 },   // Case Colony East Park
  { x: -107, z: 128, radius: 74, weight: 0.78 },   // Hisaab Heights Plaza (Hisaab Bank)
  { x: 107, z: 128, radius: 74, weight: 0.78 },    // Kahani Chowk Plaza (Bazi Park)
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

function computeSoftDriveCurve(drive = 2.4, samples = 1025) {
  const curve = new Float32Array(samples);
  const norm = Math.tanh(drive) || 1;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    // Slight asymmetry produces natural 2nd-order automotive exhaust warmth
    curve[i] = Math.tanh((x + 0.08 * x * x) * drive) / norm;
  }
  // Ensure exact zero-crossing at center index to prevent idle DC offset
  curve[(samples - 1) >> 1] = 0;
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
      raw[i] = last * 2.6;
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
      raw[i] = pink * 0.2;
    }
  } else {
    for (let i = 0; i < totalLen; i++) {
      raw[i] = (Math.random() * 2 - 1) * 0.78;
    }
  }

  // Equal-power overlap crossfade between buffer tail and start to eliminate loop clicks/dips
  const buffer = ctx.createBuffer(1, len, sampleRate);
  const out = buffer.getChannelData(0);
  // Soft saturation instead of hard clamp: hard-clamped peaks bake harsh
  // gar-gar distortion into the loop itself (iteration 11 fix).
  const soft = (v) => Math.tanh(v * 1.15) * 0.82;
  for (let i = 0; i < len; i++) {
    out[i] = soft(raw[i]);
  }
  for (let i = 0; i < fadeLen; i++) {
    const t = i / fadeLen;
    const head = out[i];
    const tail = soft(raw[len + i]);
    out[i] = head * Math.sin(t * Math.PI * 0.5) + tail * Math.cos(t * Math.PI * 0.5);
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

function computeCarGearInfo(speedAbs, accelEnv) {
  let gear = 1;
  let rpm = 0.1;
  if (speedAbs < 9.5) {
    gear = 1;
    rpm = 0.1 + (speedAbs / 9.5) * 0.78;
  } else if (speedAbs < 18.5) {
    gear = 2;
    rpm = 0.38 + ((speedAbs - 9.5) / 9.0) * 0.54;
  } else if (speedAbs < 27.0) {
    gear = 3;
    rpm = 0.46 + ((speedAbs - 18.5) / 8.5) * 0.5;
  } else {
    gear = 4;
    rpm = 0.54 + Math.min(1, (speedAbs - 27.0) / 7.0) * 0.46;
  }
  return {
    gear,
    rpm: clamp(rpm + accelEnv * 0.24, 0.1, 1.2),
  };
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
  let metroGain = null;
  let metroHumOsc = null;
  let metroRailFilter = null;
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
  let rainBodyGain = null;
  let rainDrizzleGain = null;

  // Car layers
  let engSubOsc = null;
  let engMainOsc = null;
  let engHarmOsc = null;
  let engUpperOsc = null;
  let engUpperGain = null;
  let engSnarlOsc = null;
  let engSnarlGain = null;
  let engChugLfo = null;
  let engChugFilterDepth = null;
  let engChugGainDepth = null;
  let engPreGain = null;
  let engBodyFilter = null;
  let engFormantFilter = null;
  let engPulseGain = null;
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
  // Supercar recording layers (user-sent rev, iteration 13)
  let carSampleGain = null;
  let carSampleSrc = null;
  let carSampleBuffer = null;
  let carRevBuffer = null;
  let carSampleLoading = false;
  let lastRevAt = -100;
  let prevAccelEnv = 0;

  // Helicopter layers
  let rotorLfo = null;
  let rotorLowFilter = null;
  let rotorSlapFilter = null;
  let rotorSubOsc = null;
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
  let prevCarGear = 1;
  let currentNightMix = 0;
  let currentEveningMix = 0;
  let currentRainMix = 0;
  let lastListenerX = 0;
  let lastListenerZ = -24;
  let lastExternalHornAt = -100;
  let lastBuildRiseAt = -100;
  let accelEnv = 0;
  let brakeEnv = 0;
  let turnEnv = 0;
  let lastWalkStride = null;

  let nextBirdAt = 0;
  let nextCricketAt = 0;
  let nextHornAt = 0;
  let nextPassingCarAt = 0;
  let nextAmbientStepAt = 0;
  let nextFountainDropAt = 0;

  // Diagnostic telemetry for verification & gain assertions
  const telemetry = {
    masterTarget: 0,
    ambienceTarget: 0,
    carTarget: 0,
    heliTarget: 0,
    metroTarget: 0,
    engBusTarget: 0,
    carSampleTarget: 0,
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
    rainTarget: 0,
    carGear: 1,
    engineFundamentalHz: 65,
    engineFilterHz: 760,
    rotorLfoHz: 12.6,
    scrubFilterHz: 1400,
    fountainProximity: 0,
    riverProximity: 0,
    compressorThreshold: -18,
    limiterThreshold: -3,
    events: {
      bird: 0,
      cricket: 0,
      horn: 0,
      passingCar: 0,
      footstep: 0,
      fountainDrop: 0,
      click: 0,
      chime: 0,
      carStart: 0,
      gearShift: 0,
      metroArrival: 0,
      metroDoorBeep: 0,
      metroDing: 0,
      atmCash: 0,
      coin: 0,
      buildRise: 0,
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
    // Threshold at -7.5 dB avoids crushing phone-speaker loudness while gluing buses,
    // and peakLimiter (-1.2 dB, 20:1) guarantees zero digital clipping.
    masterGain = ctx.createGain();
    masterGain.gain.value = 0;

    glueCompressor = ctx.createDynamicsCompressor();
    glueCompressor.threshold.value = -18;
    glueCompressor.knee.value = 18;
    glueCompressor.ratio.value = 3.5;
    glueCompressor.attack.value = 0.008;
    glueCompressor.release.value = 0.24;

    peakLimiter = ctx.createDynamicsCompressor();
    peakLimiter.threshold.value = -3;
    peakLimiter.knee.value = 1;
    peakLimiter.ratio.value = 20;
    peakLimiter.attack.value = 0.001;
    peakLimiter.release.value = 0.12;

    masterGain.connect(glueCompressor);
    glueCompressor.connect(peakLimiter);
    peakLimiter.connect(ctx.destination);

    // Seamless noise beds
    whiteBuffer = createSeamlessNoiseBuffer(ctx, 4.0, 'white');
    pinkBuffer = createSeamlessNoiseBuffer(ctx, 4.0, 'pink');
    brownBuffer = createSeamlessNoiseBuffer(ctx, 4.0, 'brown');

    // Dedicated UI bus (clean, punchy, protected by master limiter)
    uiGain = ctx.createGain();
    uiGain.gain.value = 0.55;
    uiGain.connect(masterGain);

    // =========================================================================
    // 1. LIVING CITY AMBIENCE BUS (Hum, Traffic Wash, Wind, Fountains, River, Murmur)
    // =========================================================================
    ambienceGain = ctx.createGain();
    ambienceGain.gain.value = 0;
    ambienceGain.connect(masterGain);

    cityHumGain = connectNoiseChain(
      brownBuffer,
      [makeBiquad('highpass', 75, 0.7), makeBiquad('lowpass', 300, 0.65)],
      0.2,
      ambienceGain
    );

    const trafficBaseGain = ctx.createGain();
    trafficBaseGain.gain.value = 0.88;
    const trafficLfo = ctx.createOscillator();
    trafficLfo.type = 'sine';
    trafficLfo.frequency.value = 0.15;
    const trafficLfoDepth = ctx.createGain();
    trafficLfoDepth.gain.value = 0.09;
    trafficLfo.connect(trafficLfoDepth);
    trafficLfoDepth.connect(trafficBaseGain.gain);
    trafficLfo.start();

    trafficWashGain = connectNoiseChain(
      pinkBuffer,
      [makeBiquad('bandpass', 520, 0.6), makeBiquad('lowpass', 1250, 0.7)],
      0.26,
      trafficBaseGain
    );
    trafficBaseGain.connect(ambienceGain);

    windFilter = makeBiquad('bandpass', 580, 0.55);
    windGain = connectNoiseChain(pinkBuffer, [windFilter], 0.06, ambienceGain);

    // Fountain water body + sparkling droplet shimmer
    fountainBodyGain = connectNoiseChain(
      pinkBuffer,
      [makeBiquad('bandpass', 1150, 0.72), makeBiquad('lowpass', 2800, 0.7)],
      0,
      ambienceGain
    );

    const ftnShimmerMod = ctx.createGain();
    ftnShimmerMod.gain.value = 0.82;
    const ftnLfo = ctx.createOscillator();
    ftnLfo.type = 'sine';
    ftnLfo.frequency.value = 0.6;
    const ftnLfoDepth = ctx.createGain();
    ftnLfoDepth.gain.value = 0.07;
    ftnLfo.connect(ftnLfoDepth);
    ftnLfoDepth.connect(ftnShimmerMod.gain);
    ftnLfo.start();

    fountainSparkleGain = connectNoiseChain(
      whiteBuffer,
      [makeBiquad('bandpass', 3100, 1.05)],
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
    riverLfoDepth.gain.value = 0.1;
    riverLfo.connect(riverLfoDepth);
    riverLfoDepth.connect(riverSwell.gain);
    riverLfo.start();

    riverGain = connectNoiseChain(
      pinkBuffer,
      [makeBiquad('highpass', 180, 0.7), makeBiquad('lowpass', 1150, 0.75)],
      0,
      riverSwell
    );
    riverSwell.connect(ambienceGain);

    // Market / plaza murmur feel (dual modulated vocal-formant bandpass layers)
    murmurGain = ctx.createGain();
    murmurGain.gain.value = 0;
    murmurGain.connect(ambienceGain);

    murmurFilter1 = makeBiquad('bandpass', 560, 0.9);
    murmurFilter2 = makeBiquad('bandpass', 1180, 1.0);
    const murmurLp = makeBiquad('lowpass', 1900, 0.8);
    murmurFilter1.connect(murmurLp);
    murmurFilter2.connect(murmurLp);
    murmurLp.connect(murmurGain);

    const murmurSrc = ctx.createBufferSource();
    murmurSrc.buffer = pinkBuffer;
    murmurSrc.loop = true;
    murmurSrc.loopStart = 0.4;
    const murmurMod1 = ctx.createGain();
    murmurMod1.gain.value = 0.68;
    const murmurMod2 = ctx.createGain();
    murmurMod2.gain.value = 0.54;
    const murmurCadence1 = ctx.createOscillator();
    murmurCadence1.type = 'sine';
    murmurCadence1.frequency.value = 0.7;
    const murmurCadDepth1 = ctx.createGain();
    murmurCadDepth1.gain.value = 0.06;
    murmurCadence1.connect(murmurCadDepth1);
    murmurCadDepth1.connect(murmurMod1.gain);

    const murmurCadence2 = ctx.createOscillator();
    murmurCadence2.type = 'sine';
    murmurCadence2.frequency.value = 0.95;
    const murmurCadDepth2 = ctx.createGain();
    murmurCadDepth2.gain.value = 0.05;
    murmurCadence2.connect(murmurCadDepth2);
    murmurCadDepth2.connect(murmurMod2.gain);

    murmurSrc.connect(murmurMod1);
    murmurSrc.connect(murmurMod2);
    murmurMod1.connect(murmurFilter1);
    murmurMod2.connect(murmurFilter2);
    murmurSrc.start();
    murmurCadence1.start();
    murmurCadence2.start();

    // Gentle light-rain patter & soft puddle drizzle shimmer
    rainBodyGain = connectNoiseChain(
      pinkBuffer,
      [makeBiquad('bandpass', 1450, 0.55), makeBiquad('lowpass', 3400, 0.7)],
      0,
      ambienceGain
    );
    rainDrizzleGain = connectNoiseChain(
      whiteBuffer,
      [makeBiquad('highpass', 2600, 0.65), makeBiquad('lowpass', 6200, 0.7)],
      0,
      ambienceGain
    );

    // =========================================================================
    // 2. GAADI LUXURY SUPERCAR AUDIO ENGINE (Loud, Rich, Phone-Speaker Clear)
    // =========================================================================
    carGain = ctx.createGain();
    carGain.gain.value = 0;
    carGain.connect(masterGain);

    engPreGain = ctx.createGain();
    engPreGain.gain.value = 0.68;

    const engShaper = ctx.createWaveShaper();
    engShaper.curve = computeSoftDriveCurve(2.4, 1025);
    engShaper.oversample = '2x';

    const engDcBlock = makeBiquad('highpass', 30, 0.7);
    engBodyFilter = makeBiquad('lowpass', 760, 1.25);
    engFormantFilter = makeBiquad('peaking', 360, 1.15, 4.2);
    engPulseGain = ctx.createGain();
    engPulseGain.gain.value = 0.88;
    engBusGain = ctx.createGain();
    engBusGain.gain.value = 0.74;

    engSubOsc = ctx.createOscillator();
    engSubOsc.type = 'triangle';
    engSubOsc.frequency.value = 32.5;
    const subGain = ctx.createGain();
    subGain.gain.value = 0.24;

    engMainOsc = ctx.createOscillator();
    engMainOsc.type = 'sawtooth';
    engMainOsc.frequency.value = 65;
    const mainOscGain = ctx.createGain();
    mainOscGain.gain.value = 0.58;

    engSnarlOsc = ctx.createOscillator();
    engSnarlOsc.type = 'sawtooth';
    engSnarlOsc.frequency.value = 97.4;
    engSnarlGain = ctx.createGain();
    engSnarlGain.gain.value = 0.24;

    engHarmOsc = ctx.createOscillator();
    engHarmOsc.type = 'sawtooth';
    engHarmOsc.frequency.value = 129.7;
    const harmOscGain = ctx.createGain();
    harmOscGain.gain.value = 0.50;

    engUpperOsc = ctx.createOscillator();
    engUpperOsc.type = 'triangle';
    engUpperOsc.frequency.value = 194.6;
    engUpperGain = ctx.createGain();
    engUpperGain.gain.value = 0.24;

    engSubOsc.connect(subGain);
    engMainOsc.connect(mainOscGain);
    engSnarlOsc.connect(engSnarlGain);
    engHarmOsc.connect(harmOscGain);
    engUpperOsc.connect(engUpperGain);

    subGain.connect(engPreGain);
    mainOscGain.connect(engPreGain);
    engSnarlGain.connect(engPreGain);
    harmOscGain.connect(engPreGain);
    engUpperGain.connect(engPreGain);

    engPreGain.connect(engShaper);
    engShaper.connect(engDcBlock);
    engDcBlock.connect(engBodyFilter);
    engBodyFilter.connect(engFormantFilter);
    engFormantFilter.connect(engPulseGain);
    engPulseGain.connect(engBusGain);
    engBusGain.connect(carGain);

    // Rhythmic cylinder firing lope LFO at idle/low RPM (filter + amplitude pulse)
    engChugLfo = ctx.createOscillator();
    engChugLfo.type = 'sine';
    engChugLfo.frequency.value = 12.0;
    engChugFilterDepth = ctx.createGain();
    engChugFilterDepth.gain.value = 175;
    engChugGainDepth = ctx.createGain();
    engChugGainDepth.gain.value = 0.14;
    engChugLfo.connect(engChugFilterDepth);
    engChugFilterDepth.connect(engBodyFilter.frequency);
    engChugLfo.connect(engChugGainDepth);
    engChugGainDepth.connect(engPulseGain.gain);

    engSubOsc.start();
    engMainOsc.start();
    engSnarlOsc.start();
    engHarmOsc.start();
    engUpperOsc.start();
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

    // Acceleration intake / exhaust roar (audible mid-band growl on phone speakers)
    intakeFilter = makeBiquad('bandpass', 580, 1.15);
    intakeNoiseGain = connectNoiseChain(
      pinkBuffer,
      [intakeFilter, makeBiquad('lowpass', 2600, 0.7)],
      0,
      carGain
    );

    // Asphalt tire roll
    roadFilter = makeBiquad('bandpass', 440, 0.65);
    roadNoiseGain = connectNoiseChain(pinkBuffer, [roadFilter], 0, carGain);

    // Cornering & braking tire scrub + mid-low brake caliper/chassis bite
    scrubFilter = makeBiquad('bandpass', 1420, 2.4);
    scrubNoiseGain = connectNoiseChain(whiteBuffer, [scrubFilter], 0, carGain);

    brakeLowGain = connectNoiseChain(
      pinkBuffer,
      [makeBiquad('bandpass', 320, 0.9), makeBiquad('lowpass', 680, 0.85)],
      0,
      carGain
    );

    // Supercar recording loop bus (gain driven per-frame in update()).
    // Gentle lowpass keeps phone speakers smooth, no harsh gar-gar.
    carSampleGain = ctx.createGain();
    carSampleGain.gain.value = 0;
    const carSampleFilter = makeBiquad('lowpass', 5200, 0.6);
    carSampleGain.connect(carSampleFilter);
    carSampleFilter.connect(carGain);
    loadCarSamples();

    // =========================================================================
    // 3. HELICOPTER ROTOR & TURBINE (Loud Blade Whop + Air Slap + Turbine)
    // =========================================================================
    heliGain = ctx.createGain();
    heliGain.gain.value = 0;
    heliGain.connect(masterGain);

    rotorLfo = ctx.createOscillator();
    rotorLfo.type = 'sawtooth';
    rotorLfo.frequency.value = 12.6;

    rotorLowFilter = makeBiquad('lowpass', 640, 1.25);
    const rotorThumpGain = ctx.createGain();
    rotorThumpGain.gain.value = 0.64;
    const rotorLfoDepth = ctx.createGain();
    rotorLfoDepth.gain.value = -0.48;
    rotorLfo.connect(rotorLfoDepth);
    rotorLfoDepth.connect(rotorThumpGain.gain);

    const rotorSrc = ctx.createBufferSource();
    rotorSrc.buffer = brownBuffer;
    rotorSrc.loop = true;
    const rotorPinkBlend = ctx.createBufferSource();
    rotorPinkBlend.buffer = pinkBuffer;
    rotorPinkBlend.loop = true;
    rotorPinkBlend.loopStart = 0.7;
    const rotorPinkGain = ctx.createGain();
    rotorPinkGain.gain.value = 0.45;
    rotorSrc.connect(rotorLowFilter);
    rotorPinkBlend.connect(rotorPinkGain);
    rotorPinkGain.connect(rotorLowFilter);
    rotorLowFilter.connect(rotorThumpGain);
    rotorThumpGain.connect(heliGain);

    // Blade air-slap chop (clearly audible on small speakers)
    rotorSlapFilter = makeBiquad('bandpass', 1120, 0.85);
    const rotorSlapGain = ctx.createGain();
    rotorSlapGain.gain.value = 0.56;
    const slapLfoDepth = ctx.createGain();
    slapLfoDepth.gain.value = -0.44;
    rotorLfo.connect(slapLfoDepth);
    slapLfoDepth.connect(rotorSlapGain.gain);

    const slapSrc = ctx.createBufferSource();
    slapSrc.buffer = pinkBuffer;
    slapSrc.loop = true;
    slapSrc.connect(rotorSlapFilter);
    rotorSlapFilter.connect(rotorSlapGain);
    rotorSlapGain.connect(heliGain);

    // Low blade pulse fundamental synced to rotor chop
    rotorSubOsc = ctx.createOscillator();
    rotorSubOsc.type = 'triangle';
    rotorSubOsc.frequency.value = 54;
    const rotorSubGain = ctx.createGain();
    rotorSubGain.gain.value = 0.18;
    const rotorSubDepth = ctx.createGain();
    rotorSubDepth.gain.value = -0.14;
    rotorLfo.connect(rotorSubDepth);
    rotorSubDepth.connect(rotorSubGain.gain);
    rotorSubOsc.connect(rotorSubGain);
    rotorSubGain.connect(heliGain);

    tailRotorOsc = ctx.createOscillator();
    tailRotorOsc.type = 'triangle';
    tailRotorOsc.frequency.value = 188;
    const tailGain = ctx.createGain();
    tailGain.gain.value = 0.13;
    tailRotorOsc.connect(tailGain);
    tailGain.connect(heliGain);

    turbineOsc1 = ctx.createOscillator();
    turbineOsc1.type = 'sawtooth';
    turbineOsc1.frequency.value = 720;
    turbineOsc2 = ctx.createOscillator();
    turbineOsc2.type = 'sine';
    turbineOsc2.frequency.value = 1440;
    turbineFilter = makeBiquad('bandpass', 980, 2.8);
    turbineGain = ctx.createGain();
    turbineGain.gain.value = 0.12;
    turbineOsc1.connect(turbineFilter);
    turbineOsc2.connect(turbineFilter);
    turbineFilter.connect(turbineGain);
    turbineGain.connect(heliGain);

    rotorLfo.start();
    rotorSrc.start();
    rotorPinkBlend.start();
    slapSrc.start();
    rotorSubOsc.start();
    tailRotorOsc.start();
    turbineOsc1.start();
    turbineOsc2.start();

    // =========================================================================
    // 4. METRO INTERIOR RIDE HUM (Smooth electric traction + rail roll)
    // =========================================================================
    metroGain = ctx.createGain();
    metroGain.gain.value = 0;
    metroGain.connect(masterGain);

    metroHumOsc = ctx.createOscillator();
    metroHumOsc.type = 'triangle';
    metroHumOsc.frequency.value = 110;
    const metroHumFilter = makeBiquad('lowpass', 360, 0.8);
    const metroHumLevel = ctx.createGain();
    metroHumLevel.gain.value = 0.22;
    metroHumOsc.connect(metroHumFilter);
    metroHumFilter.connect(metroHumLevel);
    metroHumLevel.connect(metroGain);
    metroHumOsc.start();

    metroRailFilter = makeBiquad('bandpass', 420, 0.85);
    connectNoiseChain(pinkBuffer, [metroRailFilter], 0.34, metroGain);

    const now = ctx.currentTime;
    nextBirdAt = now + 0.7;
    nextCricketAt = now + 1.1;
    nextHornAt = now + 2.4;
    nextPassingCarAt = now + 1.8;
    nextAmbientStepAt = now + 1.2;
    nextFountainDropAt = now + 0.5;
    return true;
  }

  // Load the user's supercar rev recording: seamless engine loop + rev clip.
  // Failure is silent — procedural engine remains as fallback.
  function loadCarSamples() {
    if (!ctx || carSampleLoading || carSampleBuffer) return;
    if (typeof fetch !== 'function' || typeof ctx.decodeAudioData !== 'function') return;
    carSampleLoading = true;
    const load = (name) =>
      fetch(new URL(`../assets/${name}`, import.meta.url))
        .then((r) => {
          if (!r.ok) throw new Error(name);
          return r.arrayBuffer();
        })
        .then((buf) => ctx.decodeAudioData(buf));
    load('car_engine.mp3')
      .then((buffer) => {
        carSampleBuffer = buffer;
        if (ctx && carSampleGain && !carSampleSrc) {
          carSampleSrc = ctx.createBufferSource();
          carSampleSrc.buffer = buffer;
          carSampleSrc.loop = true; // file is pre-crossfaded: click-free loop
          carSampleSrc.playbackRate.value = 0.78;
          carSampleSrc.connect(carSampleGain);
          carSampleSrc.start();
        }
      })
      .catch(() => {});
    load('car_rev.mp3')
      .then((buffer) => {
        carRevBuffer = buffer;
      })
      .catch(() => {})
      .finally(() => {
        carSampleLoading = false;
      });
  }

  function playCarRev(now, level = 0.42) {
    if (!isSoundLive() || !carGain || !carRevBuffer) return false;
    if (now - lastRevAt < 2.6) return false;
    lastRevAt = now;
    const src = ctx.createBufferSource();
    src.buffer = carRevBuffer;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(level, now + 0.06);
    g.gain.setValueAtTime(level, now + 2.4);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 3.35);
    src.connect(g);
    g.connect(carGain);
    src.start(now);
    src.stop(now + 3.45);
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
    const target = !muted && !loadingActive ? 0.38 : 0;
    telemetry.masterTarget = target;
    setParam(masterGain.gain, target, now, 0.05);
  }

  function isSoundLive() {
    return Boolean(ctx && !muted && !loadingActive);
  }

  // ===========================================================================
  // ONE-SHOT SYNTHESIZED LIVING CITY, CAR & UI SOUNDS
  // ===========================================================================
  function triggerBirdChirp(now, intensity = 1) {
    if (!isSoundLive() || !ambienceGain || currentNightMix > 0.72) return;
    const notes = Math.random() > 0.35 ? 3 : 2;
    const baseFreq = 2150 + Math.random() * 1150;
    const dayScale = clamp(1 - currentNightMix * 0.75, 0.2, 1) * clamp(intensity, 0.25, 1.1);

    for (let i = 0; i < notes; i++) {
      const t0 = now + i * (0.095 + Math.random() * 0.045);
      const dur = 0.068 + Math.random() * 0.045;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = i % 2 === 0 ? 'sine' : 'triangle';
      const fStart = baseFreq * (1 + (Math.random() - 0.3) * 0.22);
      const fPeak = fStart * (1.18 + Math.random() * 0.24);
      osc.frequency.setValueAtTime(fStart, t0);
      osc.frequency.exponentialRampToValueAtTime(fPeak, t0 + dur * 0.5);
      osc.frequency.exponentialRampToValueAtTime(Math.max(400, fStart * 0.9), t0 + dur);

      const peakGain = (0.11 + Math.random() * 0.05) * dayScale;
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
    const peak = 0.065 * clamp(nightWeight, 0, 1) * clamp(intensity, 0.3, 1);
    for (let i = 0; i < 3; i++) {
      const t0 = now + i * 0.052;
      const dur = 0.036;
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
    const pips = Math.random() > 0.38 ? 2 : 1;
    const chordChoices = [
      [349, 440],
      [370, 466],
      [392, 494],
    ];
    const intervals = chordChoices[Math.floor(Math.random() * chordChoices.length)];
    const peak = (0.095 + Math.random() * 0.035) * clamp(intensity, 0.35, 1);

    for (let p = 0; p < pips; p++) {
      const t0 = now + p * 0.175;
      const dur = 0.115 + Math.random() * 0.04;
      const filter = makeBiquad('bandpass', 840, 0.85);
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

  function triggerTrafficHornAt(worldX, worldZ, intensity = 1) {
    if (!isSoundLive() || !ambienceGain) return;
    const dist = Math.hypot(safeFinite(worldX, 0) - lastListenerX, safeFinite(worldZ, 0) - lastListenerZ);
    if (dist > 220) return;
    const distScale = clamp(1 - dist / 220, 0.2, 1.0);
    lastExternalHornAt = ctx.currentTime;
    triggerTrafficHorn(ctx.currentTime, clamp(intensity * distScale, 0.22, 1.0));
  }

  function playCarHorn() {
    if (muted || loadingActive || !ensureContext()) return;
    resumeIfAllowed();
    if (!ambienceGain) return;
    lastExternalHornAt = ctx.currentTime;
    triggerTrafficHorn(ctx.currentTime, 0.96);
  }

  function triggerPassingCar(now, intensity = 1) {
    if (!isSoundLive() || !ambienceGain || !pinkBuffer) return;
    const dur = 1.25 + Math.random() * 0.45;
    const s = clamp(intensity, 0.25, 1);

    // Doppler tire swoosh
    const src = ctx.createBufferSource();
    src.buffer = pinkBuffer;
    src.loop = true;
    const filter = makeBiquad('bandpass', 240, 0.9);
    filter.frequency.setValueAtTime(240, now);
    filter.frequency.exponentialRampToValueAtTime(660, now + dur * 0.48);
    filter.frequency.exponentialRampToValueAtTime(210, now + dur);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.28 * s, now + dur * 0.45);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    src.connect(filter);
    filter.connect(g);
    g.connect(ambienceGain);
    src.start(now, Math.random() * 2);
    src.stop(now + dur + 0.04);

    // Subtle passing engine Doppler purr
    const eng = ctx.createOscillator();
    eng.type = 'triangle';
    eng.frequency.setValueAtTime(84, now);
    eng.frequency.exponentialRampToValueAtTime(122, now + dur * 0.46);
    eng.frequency.exponentialRampToValueAtTime(72, now + dur);
    const engLp = makeBiquad('lowpass', 380, 0.7);
    const engG = ctx.createGain();
    engG.gain.setValueAtTime(0.0001, now);
    engG.gain.linearRampToValueAtTime(0.08 * s, now + dur * 0.45);
    engG.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    eng.connect(engLp);
    engLp.connect(engG);
    engG.connect(ambienceGain);
    eng.start(now);
    eng.stop(now + dur + 0.04);

    telemetry.events.passingCar++;
  }

  function triggerFountainDrop(now, proximity) {
    if (!isSoundLive() || !ambienceGain) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    const f = 1550 + Math.random() * 1250;
    osc.type = 'sine';
    osc.frequency.setValueAtTime(f, now);
    osc.frequency.exponentialRampToValueAtTime(f * 1.32, now + 0.032);
    const peak = 0.032 * clamp(proximity, 0.3, 1);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(peak, now + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
    osc.connect(g);
    g.connect(ambienceGain);
    osc.start(now);
    osc.stop(now + 0.06);
    telemetry.events.fountainDrop++;
  }

  function triggerFootstep(now, strength = 1) {
    if (!isSoundLive() || !ambienceGain || !pinkBuffer) return;
    const s = clamp(strength, 0.2, 1.2);
    // Warm mid-low sole thud (audible on phone speakers)
    const thud = ctx.createOscillator();
    const thudGain = ctx.createGain();
    thud.type = 'triangle';
    const basePitch = 148 + Math.random() * 28;
    thud.frequency.setValueAtTime(basePitch, now);
    thud.frequency.exponentialRampToValueAtTime(66, now + 0.055);
    thudGain.gain.setValueAtTime(0.0001, now);
    thudGain.gain.linearRampToValueAtTime(0.22 * s, now + 0.006);
    thudGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);
    thud.connect(thudGain);
    thudGain.connect(ambienceGain);
    thud.start(now);
    thud.stop(now + 0.08);

    // Crisp pavement/gravel scuff
    const scuff = ctx.createBufferSource();
    scuff.buffer = pinkBuffer;
    scuff.loop = true;
    const scuffFilter = makeBiquad('bandpass', 1080 + Math.random() * 340, 1.15);
    const scuffGain = ctx.createGain();
    scuffGain.gain.setValueAtTime(0.0001, now);
    scuffGain.gain.linearRampToValueAtTime(0.24 * s, now + 0.008);
    scuffGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.072);
    scuff.connect(scuffFilter);
    scuffFilter.connect(scuffGain);
    scuffGain.connect(ambienceGain);
    scuff.start(now, Math.random() * 2);
    scuff.stop(now + 0.088);

    telemetry.events.footstep++;
  }

  function triggerCarStartPurr(now) {
    if (!isSoundLive() || !carGain || !engMainOsc) return;
    // Brief throttle flare & exhaust bark to announce Gaadi engine startup loudly
    accelEnv = Math.max(accelEnv, 0.78);
    // User's supercar rev recording announces the start (procedural bark
    // below stays as body, and as fallback until the clip loads).
    playCarRev(now, 0.45);
    if (engBodyFilter) {
      engBodyFilter.frequency.setTargetAtTime(1480, now, 0.045);
    }
    if (pinkBuffer) {
      const bark = ctx.createBufferSource();
      bark.buffer = pinkBuffer;
      bark.loop = true;
      const barkFilter = makeBiquad('bandpass', 540, 1.3);
      const barkGain = ctx.createGain();
      barkGain.gain.setValueAtTime(0.0001, now);
      barkGain.gain.linearRampToValueAtTime(0.32, now + 0.035);
      barkGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
      bark.connect(barkFilter);
      barkFilter.connect(barkGain);
      barkGain.connect(carGain);
      bark.start(now, Math.random() * 1.5);
      bark.stop(now + 0.26);
    }
    telemetry.events.carStart++;
  }

  function triggerShiftPop(now, isUpshift = true) {
    if (!isSoundLive() || !carGain || !pinkBuffer) return;
    const pop = ctx.createBufferSource();
    pop.buffer = pinkBuffer;
    pop.loop = true;
    const popFilter = makeBiquad('bandpass', isUpshift ? 420 : 620, 1.4);
    const popGain = ctx.createGain();
    popGain.gain.setValueAtTime(0.0001, now);
    popGain.gain.linearRampToValueAtTime(isUpshift ? 0.28 : 0.22, now + 0.012);
    popGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
    pop.connect(popFilter);
    popFilter.connect(popGain);
    popGain.connect(carGain);
    pop.start(now, Math.random() * 1.5);
    pop.stop(now + 0.13);
    telemetry.events.gearShift++;
  }

  function playClick() {
    if (muted || loadingActive || !ensureContext()) return;
    resumeIfAllowed();
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(940, now);
    osc.frequency.exponentialRampToValueAtTime(470, now + 0.034);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.28, now + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);
    osc.connect(g);
    g.connect(uiGain);
    osc.start(now);
    osc.stop(now + 0.048);

    if (pinkBuffer) {
      const tick = ctx.createBufferSource();
      tick.buffer = pinkBuffer;
      const tickFilter = makeBiquad('bandpass', 1900, 1.35);
      const tickGain = ctx.createGain();
      tickGain.gain.setValueAtTime(0.0001, now);
      tickGain.gain.linearRampToValueAtTime(0.15, now + 0.002);
      tickGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.018);
      tick.connect(tickFilter);
      tickFilter.connect(tickGain);
      tickGain.connect(uiGain);
      tick.start(now, Math.random() * 1.5);
      tick.stop(now + 0.028);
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
      const dur = idx === notes.length - 1 ? 0.5 : 0.28;
      const osc = ctx.createOscillator();
      const overtone = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t0);
      overtone.type = 'sine';
      overtone.frequency.setValueAtTime(freq * 2, t0);

      const overGain = ctx.createGain();
      overGain.gain.value = 0.28;

      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.26, t0 + 0.012);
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

  function playMetroArrival() {
    if (muted || loadingActive || !ensureContext()) return;
    resumeIfAllowed();
    const now = ctx.currentTime;

    // Electric traction brake hum winding down
    const motor = ctx.createOscillator();
    const motorGain = ctx.createGain();
    motor.type = 'triangle';
    motor.frequency.setValueAtTime(220, now);
    motor.frequency.exponentialRampToValueAtTime(68, now + 0.72);
    motorGain.gain.setValueAtTime(0.0001, now);
    motorGain.gain.linearRampToValueAtTime(0.24, now + 0.08);
    motorGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.76);
    motor.connect(motorGain);
    motorGain.connect(uiGain);
    motor.start(now);
    motor.stop(now + 0.8);

    // Gentle 2-tone arrival chime
    [659.25, 880].forEach((freq, idx) => {
      const t0 = now + 0.14 + idx * 0.14;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.22, t0 + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.36);
      osc.connect(g);
      g.connect(uiGain);
      osc.start(t0);
      osc.stop(t0 + 0.38);
    });

    telemetry.events.metroArrival++;
  }

  function playMetroDoorBeep() {
    if (muted || loadingActive || !ensureContext()) return;
    resumeIfAllowed();
    const now = ctx.currentTime;

    // Dual crisp metro door warning beeps
    for (let i = 0; i < 2; i++) {
      const t0 = now + i * 0.16;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(1280, t0);
      const lp = makeBiquad('lowpass', 2400, 0.7);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.16, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.11);
      osc.connect(lp);
      lp.connect(g);
      g.connect(uiGain);
      osc.start(t0);
      osc.stop(t0 + 0.13);
    }

    // Soft pneumatic door slide hiss
    if (pinkBuffer) {
      const hiss = ctx.createBufferSource();
      hiss.buffer = pinkBuffer;
      const filter = makeBiquad('bandpass', 1550, 0.9);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now + 0.12);
      g.gain.linearRampToValueAtTime(0.14, now + 0.22);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.56);
      hiss.connect(filter);
      filter.connect(g);
      g.connect(uiGain);
      hiss.start(now + 0.12, Math.random());
      hiss.stop(now + 0.6);
    }

    telemetry.events.metroDoorBeep++;
  }

  function playMetroAnnouncementDing() {
    if (muted || loadingActive || !ensureContext()) return;
    resumeIfAllowed();
    const now = ctx.currentTime;
    const notes = [587.33, 783.99, 987.77];
    notes.forEach((freq, idx) => {
      const t0 = now + idx * 0.12;
      const dur = idx === notes.length - 1 ? 0.45 : 0.22;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.24, t0 + 0.014);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g);
      g.connect(uiGain);
      osc.start(t0);
      osc.stop(t0 + dur + 0.03);
    });
    telemetry.events.metroDing++;
  }

  function playAtmCashOut() {
    if (muted || loadingActive || !ensureContext()) return;
    resumeIfAllowed();
    const now = ctx.currentTime;

    // Rapid mechanical note-counting dispenser clicks
    for (let i = 0; i < 6; i++) {
      const t0 = now + i * 0.058;
      if (whiteBuffer) {
        const snap = ctx.createBufferSource();
        snap.buffer = whiteBuffer;
        const bp = makeBiquad('bandpass', 2200 + i * 110, 1.4);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t0);
        g.gain.linearRampToValueAtTime(0.22, t0 + 0.006);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.038);
        snap.connect(bp);
        bp.connect(g);
        g.connect(uiGain);
        snap.start(t0, Math.random());
        snap.stop(t0 + 0.045);
      }
    }

    // Bright celebratory cash-out chord
    [659.25, 783.99, 1046.5, 1318.5].forEach((freq, idx) => {
      const t0 = now + 0.34 + idx * 0.045;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t0);
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.22, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.34);
      osc.connect(g);
      g.connect(uiGain);
      osc.start(t0);
      osc.stop(t0 + 0.36);
    });

    telemetry.events.atmCash++;
  }

  function playCoinSound() {
    if (muted || loadingActive || !ensureContext()) return;
    resumeIfAllowed();
    const now = ctx.currentTime;

    [1174.66, 1567.98].forEach((freq, idx) => {
      const t0 = now + idx * 0.068;
      const dur = idx === 1 ? 0.32 : 0.14;
      const osc = ctx.createOscillator();
      const shimmer = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t0);
      shimmer.type = 'triangle';
      shimmer.frequency.setValueAtTime(freq * 2, t0);
      const sGain = ctx.createGain();
      sGain.gain.value = 0.22;

      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(0.26, t0 + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g);
      shimmer.connect(sGain);
      sGain.connect(g);
      g.connect(uiGain);
      osc.start(t0);
      shimmer.start(t0);
      osc.stop(t0 + dur + 0.025);
      shimmer.stop(t0 + dur + 0.025);
    });

    telemetry.events.coin++;
  }

  function playBuildRise(tier = 'ghar') {
    if (muted || loadingActive || !ensureContext()) return;
    resumeIfAllowed();
    const now = ctx.currentTime;
    if (now - lastBuildRiseAt < 0.28) return;
    lastBuildRiseAt = now;

    // Gentle, clean soft pop + subtle rising air whoosh within iteration 14 levels
    const pop = ctx.createOscillator();
    const popG = ctx.createGain();
    pop.type = 'sine';
    pop.frequency.setValueAtTime(195, now);
    pop.frequency.exponentialRampToValueAtTime(tier === 'burj' ? 280 : 320, now + 0.065);
    popG.gain.setValueAtTime(0.0001, now);
    popG.gain.linearRampToValueAtTime(0.11, now + 0.008);
    popG.gain.exponentialRampToValueAtTime(0.0001, now + 0.08);
    pop.connect(popG);
    popG.connect(uiGain);
    pop.start(now);
    pop.stop(now + 0.09);

    if (pinkBuffer) {
      const dur = tier === 'burj' ? 0.55 : 0.4;
      const whoosh = ctx.createBufferSource();
      whoosh.buffer = pinkBuffer;
      whoosh.loop = true;
      const bp = makeBiquad('bandpass', 260, 0.9);
      bp.frequency.setValueAtTime(260, now);
      bp.frequency.exponentialRampToValueAtTime(tier === 'burj' ? 760 : 880, now + dur);
      const wg = ctx.createGain();
      wg.gain.setValueAtTime(0.0001, now);
      wg.gain.linearRampToValueAtTime(0.13, now + 0.07);
      wg.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      whoosh.connect(bp);
      bp.connect(wg);
      wg.connect(uiGain);
      whoosh.start(now, Math.random() * 1.5);
      whoosh.stop(now + dur + 0.03);
    }

    telemetry.events.buildRise++;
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
    metroSpeed = 0,
    walkPhase = 0,
    walkSpeed = 0,
    cameraY = 48,
    listenerX = 0,
    listenerZ = -24,
    nightMix = 0,
    eveningMix = 0,
    rainMix = 0,
    dt = 0.016,
    isLoading = false,
  } = {}) {
    prevMode = currentMode;
    currentMode = mode;
    currentSpeed = safeFinite(carSpeed, 0);
    currentNightMix = clamp(safeFinite(nightMix, 0), 0, 1);
    currentEveningMix = clamp(safeFinite(eveningMix, 0), 0, 1);
    currentRainMix = clamp(safeFinite(rainMix, 0), 0, 1);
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
    prevAccelEnv = accelEnv;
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
    lastListenerX = lx;
    lastListenerZ = lz;
    const groundFactor = clamp(1 - (camY - 22) / 145, 0.24, 1.0);
    const heightFactor = clamp((camY - 25) / 160, 0, 1);
    const dayTrafficWeight = clamp(1 - currentNightMix * 0.45 - currentEveningMix * 0.12, 0.45, 1);
    const dayBustleWeight = clamp(1 - currentNightMix * 0.68 - currentEveningMix * 0.14, 0.25, 1);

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
        ambTarget = 0.15 - currentNightMix * 0.04;
      } else if (currentMode === 'helicopter') {
        ambTarget = 0.13 - currentNightMix * 0.035;
      } else if (currentMode === 'metro') {
        ambTarget = 0.22 - currentNightMix * 0.05;
      } else {
        ambTarget = 0.38 - currentNightMix * 0.08 - currentEveningMix * 0.02;
      }
      ambTarget = Math.max(0, ambTarget);
    }
    telemetry.ambienceTarget = ambTarget;
    setParam(ambienceGain.gain, ambTarget, now, 0.18);

    const humTarget = isAudible ? (0.15 + 0.08 * groundFactor) * dayTrafficWeight : 0;
    const trafficTarget = isAudible ? (0.17 + 0.12 * groundFactor) * dayTrafficWeight : 0;
    const windTarget = isAudible
      ? 0.05 + heightFactor * 0.24 + (currentMode === 'helicopter' ? 0.1 : 0)
      : 0;
    const ftnBodyTarget = isAudible ? fountainProx * groundFactor * 0.3 : 0;
    const ftnSparkleTarget = isAudible ? fountainProx * groundFactor * 0.14 : 0;
    const rivTarget = isAudible ? riverProx * groundFactor * 0.27 : 0;
    const murTarget = isAudible ? (0.09 + plazaProx * 0.17) * groundFactor * dayBustleWeight * (1 - currentRainMix * 0.35) : 0;
    const rainBodyTarget = isAudible ? currentRainMix * (0.16 + groundFactor * 0.22) : 0;
    const rainDrizzleTarget = isAudible ? currentRainMix * (0.04 + groundFactor * 0.08) : 0;

    telemetry.cityHumTarget = humTarget;
    telemetry.trafficWashTarget = trafficTarget;
    telemetry.windTarget = windTarget;
    telemetry.fountainBodyTarget = ftnBodyTarget;
    telemetry.fountainSparkleTarget = ftnSparkleTarget;
    telemetry.riverTarget = rivTarget;
    telemetry.murmurTarget = murTarget;
    telemetry.rainTarget = rainBodyTarget;

    setParam(cityHumGain.gain, humTarget, now, 0.25);
    setParam(trafficWashGain.gain, trafficTarget, now, 0.25);
    setParam(windGain.gain, windTarget, now, 0.3);
    setParam(windFilter.frequency, 520 + 180 * Math.sin(now * 0.24) + heightFactor * 240, now, 0.3);
    setParam(fountainBodyGain.gain, ftnBodyTarget, now, 0.25);
    setParam(fountainSparkleGain.gain, ftnSparkleTarget, now, 0.25);
    setParam(riverGain.gain, rivTarget, now, 0.25);
    setParam(murmurGain.gain, murTarget, now, 0.28);
    setParam(murmurFilter1.frequency, 560 + 55 * Math.sin(now * 0.5), now, 0.3);
    setParam(murmurFilter2.frequency, 1180 + 80 * Math.cos(now * 0.4), now, 0.3);
    setParam(rainBodyGain.gain, rainBodyTarget, now, 0.28);
    setParam(rainDrizzleGain.gain, rainDrizzleTarget, now, 0.28);

    // -------------------------------------------------------------------------
    // 2. GAADI LUXURY SUPERCAR ENGINE + GROWLS + BRAKING / TURNING FEEL
    // -------------------------------------------------------------------------
    if (isAudible && currentMode === 'gaadi') {
      if (prevMode !== 'gaadi') {
        prevCarGear = 1;
        triggerCarStartPurr(now);
      }
      const speedRatio = clamp(speedAbs / 34, 0, 1);
      const gearInfo = computeCarGearInfo(speedAbs, accelEnv);
      const rpm = gearInfo.rpm;

      if (gearInfo.gear > prevCarGear && accelEnv > 0.2) {
        triggerShiftPop(now, true);
      } else if (gearInfo.gear < prevCarGear && brakeEnv > 0.2) {
        triggerShiftPop(now, false);
      }
      prevCarGear = gearInfo.gear;

      const brakePitchDrop = 1 - brakeEnv * 0.1;
      const f0 = (58 + rpm * 94) * brakePitchDrop;

      const bodyCutoff = 760 + rpm * 1280 + accelEnv * 620;
      const formantFreq = 350 + rpm * 360 + accelEnv * 140;
      const formantGainDb = 1.5 + accelEnv * 1.0;
      const snarlLevel = 0.22 + accelEnv * 0.18 + speedRatio * 0.08;
      const upperLevel = 0.22 + accelEnv * 0.10 + speedRatio * 0.04;
      const preLevel = 0.4 + accelEnv * 0.16 + speedRatio * 0.08;
      // Recording is the main engine voice; procedural layer drops to a
      // quiet body underneath (full level only until the sample loads).
      const sampleReady = Boolean(carSampleBuffer);
      const engBusLevel =
        (0.5 + speedRatio * 0.1 + accelEnv * 0.07) * (sampleReady ? 0.12 : 1);
      const sampleLevel = sampleReady
        ? clamp(0.18 + speedRatio * 0.2 + accelEnv * 0.17, 0, 0.55)
        : 0;
      const sampleRate = 0.72 + rpm * 0.62 + accelEnv * 0.08;
      telemetry.carSampleTarget = sampleLevel;
      if (carSampleGain) setParam(carSampleGain.gain, sampleLevel, now, 0.09);
      if (carSampleSrc) setParam(carSampleSrc.playbackRate, sampleRate, now, 0.12);
      // Strong fresh throttle press = supercar rev clip (cooldown inside).
      if (accelEnv > 0.62 && prevAccelEnv <= 0.62 && speedAbs < 26) {
        playCarRev(now, 0.4);
      }

      const intakeLevel = 0.05 + accelEnv * 0.18 + speedRatio * 0.06;
      const intakeFreq = 500 + rpm * 860 + accelEnv * 260;
      const roadLevel = speedRatio * (0.18 + currentRainMix * 0.05) + turnEnv * 0.06;
      const roadFreq = 340 + speedRatio * 560 + currentRainMix * 240;
      const scrubLevel = brakeEnv * 0.13 + turnEnv * 0.15;
      const scrubFreq = brakeEnv > turnEnv ? 1620 - speedRatio * 220 : 1200 + speedRatio * 520;
      const brakeLowLevel = brakeEnv * 0.2;
      const revWhineLevel = currentSpeed < -0.6 ? clamp(Math.abs(currentSpeed) / 10, 0, 1) * 0.11 : 0;

      const carBusLevel = clamp(0.48 + speedRatio * 0.08 + accelEnv * 0.04, 0, 0.6);

      telemetry.carGear = gearInfo.gear;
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
      setParam(engSnarlOsc.frequency, f0 * 1.498, now, 0.05);
      setParam(engHarmOsc.frequency, f0 * 1.996, now, 0.05);
      setParam(engUpperOsc.frequency, f0 * 2.994, now, 0.05);
      setParam(engSnarlGain.gain, snarlLevel, now, 0.06);
      setParam(engUpperGain.gain, upperLevel, now, 0.06);
      setParam(engPreGain.gain, preLevel, now, 0.06);
      setParam(engBodyFilter.frequency, bodyCutoff, now, 0.06);
      setParam(engFormantFilter.frequency, formantFreq, now, 0.06);
      if (engFormantFilter.gain) setParam(engFormantFilter.gain, formantGainDb, now, 0.08);
      setParam(engChugLfo.frequency, 11.5 + rpm * 19, now, 0.08);
      setParam(engChugFilterDepth.gain, 175 * (1 - speedRatio * 0.7), now, 0.08);
      setParam(engChugGainDepth.gain, 0.14 * (1 - speedRatio * 0.72), now, 0.08);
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
      prevCarGear = 1;
      telemetry.carGear = 1;
      telemetry.carTarget = 0;
      telemetry.intakeTarget = 0;
      telemetry.roadTarget = 0;
      telemetry.scrubTarget = 0;
      telemetry.brakeLowTarget = 0;
      telemetry.revWhineTarget = 0;
      setParam(carGain.gain, 0, now, 0.1);
      telemetry.carSampleTarget = 0;
      if (carSampleGain) setParam(carSampleGain.gain, 0, now, 0.1);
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
      const heliBusLevel = 0.42 + hLoad * 0.1;

      telemetry.rotorLfoHz = rotorHz;
      telemetry.heliTarget = heliBusLevel;

      setParam(rotorLfo.frequency, rotorHz, now, 0.12);
      setParam(rotorLowFilter.frequency, 640 + hLoad * 280, now, 0.12);
      setParam(rotorSlapFilter.frequency, 1120 + hLoad * 340, now, 0.12);
      setParam(rotorSubOsc.frequency, 54 + hLoad * 16, now, 0.12);
      setParam(tailRotorOsc.frequency, 185 + hLoad * 48, now, 0.14);
      setParam(turbineOsc1.frequency, 700 + hLoad * 280, now, 0.2);
      setParam(turbineOsc2.frequency, 1400 + hLoad * 560, now, 0.2);
      setParam(turbineFilter.frequency, 980 + hLoad * 420, now, 0.2);
      setParam(turbineGain.gain, 0.06 + hLoad * 0.03, now, 0.15);
      setParam(heliGain.gain, heliBusLevel, now, 0.12);
    } else {
      telemetry.heliTarget = 0;
      setParam(heliGain.gain, 0, now, 0.14);
    }

    // -------------------------------------------------------------------------
    // 3b. METRO INTERIOR HUM & RAIL ROLL
    // -------------------------------------------------------------------------
    if (metroGain) {
      if (isAudible && currentMode === 'metro') {
        const mRatio = clamp(Math.abs(safeFinite(metroSpeed, 0)) / 24, 0, 1);
        const mTarget = 0.15 + mRatio * 0.22;
        telemetry.metroTarget = mTarget;
        setParam(metroGain.gain, mTarget, now, 0.12);
        setParam(metroHumOsc.frequency, 96 + mRatio * 115, now, 0.12);
        setParam(metroRailFilter.frequency, 320 + mRatio * 420, now, 0.12);
      } else {
        telemetry.metroTarget = 0;
        setParam(metroGain.gain, 0, now, 0.14);
      }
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
        if (currentNightMix < 0.72 && camY < 195 && Math.random() > currentRainMix * 0.68) {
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
        if (currentNightMix < 0.85 && camY < 190 && now - lastExternalHornAt > 9.0) {
          triggerTrafficHorn(now, 0.55 + groundFactor * 0.45);
        }
        nextHornAt = now + 6.0 + Math.random() * 6.5;
      }

      if (now >= nextPassingCarAt) {
        if ((currentMode === 'orbit' || currentMode === 'ghoomo') && camY < 115 && currentNightMix < 0.85) {
          triggerPassingCar(now, groundFactor);
        }
        nextPassingCarAt = now + 4.8 + Math.random() * 5.4;
      }

      if (now >= nextFountainDropAt) {
        if (fountainProx > 0.32 && camY < 95 && currentMode !== 'gaadi' && currentMode !== 'helicopter') {
          triggerFountainDrop(now, fountainProx * groundFactor);
        }
        nextFountainDropAt = now + 0.45 + Math.random() * 0.65;
      }

      if (now >= nextAmbientStepAt) {
        if (currentMode === 'orbit' && camY < 85 && currentNightMix < 0.72) {
          triggerFootstep(now, 0.24 * groundFactor * (0.6 + plazaProx * 0.4));
        }
        nextAmbientStepAt = now + 0.9 + Math.random() * 1.3;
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
    if (loadingActive) {
      return muted;
    }
    firstTapHandled = true;
    if (!isSoundButton) {
      return setMuted(false);
    }
    return muted;
  }

  function setLoading(active) {
    loadingActive = Boolean(active);
    syncMasterGain();
  }

  function getDebugState() {
    return {
      muted,
      loadingActive,
      activeMode: currentMode,
      ready: Boolean(ctx),
      masterChain: ctx ? ['masterGain', 'glueCompressor', 'peakLimiter', 'destination'] : [],
      dsp: {
        compressorThreshold: telemetry.compressorThreshold,
        limiterThreshold: telemetry.limiterThreshold,
      },
      gains: {
        master: telemetry.masterTarget,
        ambience: telemetry.ambienceTarget,
        car: telemetry.carTarget,
        heli: telemetry.heliTarget,
        metro: telemetry.metroTarget,
        engBus: telemetry.engBusTarget,
        carSample: telemetry.carSampleTarget,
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
        rain: telemetry.rainTarget,
      },
      freqs: {
        engineFundamental: telemetry.engineFundamentalHz,
        engineFilter: telemetry.engineFilterHz,
        rotorLfo: telemetry.rotorLfoHz,
        scrubFilter: telemetry.scrubFilterHz,
      },
      carGear: telemetry.carGear,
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
    setLoading,
    unlockOnFirstTap,
    playClick,
    playFoundChime,
    playMetroArrival,
    playMetroDoorBeep,
    playMetroAnnouncementDing,
    playAtmCashOut,
    playCoinSound,
    playBuildRise,
    triggerTrafficHornAt,
    playCarHorn,
    update,
    getDebugState,
  };
}
