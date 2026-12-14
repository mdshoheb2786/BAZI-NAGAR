import * as THREE from '../lib/three.min.js';

/**
 * Bazi Nagar Camera & Gesture Configuration
 *
 * Touch controls (Orbit / city explore mode):
 * - 1-finger drag: Smooth ground-plane pan/move across the city (forward/back/side
 *   relative to camera facing) with damping and release inertia, clamped inside city bounds.
 * - 2-finger pinch: Smooth dolly/zoom toward the ground point under the pinch midpoint.
 * - 2-finger twist: Orbit heading (azimuth) around the camera target.
 * - 2-finger parallel vertical drag: Gently tilt pitch within horizon-safe polar bounds.
 *
 * Mouse controls (Orbit / city explore mode):
 * - Left-drag: Smooth ground-plane pan/move with damping and inertia (matches 1-finger touch).
 * - Mouse wheel: Smooth damped zoom toward the ground point under the cursor.
 * - Right-drag (or Shift/Ctrl/Meta/Alt + Left-drag): Orbit rotate (heading + clamped polar pitch).
 * - Middle-drag: Smooth vertical dolly zoom.
 *
 * Explorer modes (Ghoomo / Gaadi):
 * - Camera target tracks the walker/car (`enablePan = false`), and 1-finger / left-drag
 *   orbits smoothly around the active character/car with polar angle clamped above horizon.
 */
export const CITY_PAN_BOUNDS = {
  minX: -285,
  maxX: 285,
  minZ: -285,
  maxZ: 285,
  minY: 0.5,
  maxY: 60,
};

export const ORBIT_CAMERA_CONFIG = {
  minPolarAngle: 0.22,
  maxPolarAngle: Math.PI / 2 - 0.18,
  minDistance: 14,
  maxDistance: 440,
  dampingFactor: 0.08,
  enableDamping: true,
  rotateSpeed: 0.85,
  zoomSpeed: 1.0,
  panSpeed: 1.15,
  twistRotateSpeed: 1.0,
  twoFingerTiltSpeed: 0.85,
  enablePan: true,
  screenSpacePanning: false,
  maxTargetRadius: 430,
  minCameraY: 4.0,
  minTargetY: 0.5,
  inertiaDamping: 4.2,
  maxPanSpeed: 420,
  minPanStopSpeed: 0.25,
  targetFollowRate: 30,
  zoomSmoothRate: 18,
  rotateSmoothRate: 20,
  defaultPosition: { x: 104, y: 78, z: 126 },
  defaultTarget: { x: 0, y: 12, z: -8 },
};

const _offset = new THREE.Vector3();
const _spherical = new THREE.Spherical();
const _dir = new THREE.Vector3();
const _ndc = new THREE.Vector2();
const _raycaster = new THREE.Raycaster();

function getPointerXY(event) {
  const x = Number.isFinite(event?.clientX)
    ? event.clientX
    : Number.isFinite(event?.pageX)
      ? event.pageX
      : 0;
  const y = Number.isFinite(event?.clientY)
    ? event.clientY
    : Number.isFinite(event?.pageY)
      ? event.pageY
      : 0;
  return { x, y };
}

function getEventTimeMs(event) {
  if (Number.isFinite(event?.timeStamp) && event.timeStamp > 0) {
    return event.timeStamp;
  }
  return typeof performance !== 'undefined' && typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function getViewportRect(domElement) {
  if (domElement && typeof domElement.getBoundingClientRect === 'function') {
    const r = domElement.getBoundingClientRect();
    if (r && r.width > 0 && r.height > 0) return r;
  }
  return {
    left: 0,
    top: 0,
    width: domElement?.clientWidth || 390,
    height: domElement?.clientHeight || 844,
  };
}

/**
 * Clamp a camera target vector within rectangular city bounds and safe Y limits.
 */
export function clampCityTarget(target, bounds = CITY_PAN_BOUNDS) {
  if (!target) return null;
  const minX = bounds.minX ?? CITY_PAN_BOUNDS.minX;
  const maxX = bounds.maxX ?? CITY_PAN_BOUNDS.maxX;
  const minZ = bounds.minZ ?? CITY_PAN_BOUNDS.minZ;
  const maxZ = bounds.maxZ ?? CITY_PAN_BOUNDS.maxZ;
  const minY = bounds.minY ?? CITY_PAN_BOUNDS.minY;
  const maxY = bounds.maxY ?? CITY_PAN_BOUNDS.maxY;

  if (!Number.isFinite(target.x) || !Number.isFinite(target.y) || !Number.isFinite(target.z)) {
    target.x = ORBIT_CAMERA_CONFIG.defaultTarget.x;
    target.y = ORBIT_CAMERA_CONFIG.defaultTarget.y;
    target.z = ORBIT_CAMERA_CONFIG.defaultTarget.z;
  }

  const rawX = target.x;
  const rawY = target.y;
  const rawZ = target.z;
  target.x = THREE.MathUtils.clamp(rawX, minX, maxX);
  target.y = THREE.MathUtils.clamp(rawY, minY, maxY);
  target.z = THREE.MathUtils.clamp(rawZ, minZ, maxZ);

  return {
    x: target.x,
    y: target.y,
    z: target.z,
    clampedX: target.x !== rawX,
    clampedY: target.y !== rawY,
    clampedZ: target.z !== rawZ,
  };
}

/**
 * Compute horizontal ground-plane pan movement (in world XZ) from a screen drag delta (dx, dy).
 * Dragging pulls the city ground plane under the pointer:
 * - Dragging down (+dy) glides the camera forward (+forwardXZ) through streets.
 * - Dragging right (+dx) glides the camera left (-rightXZ).
 */
export function computeGroundPanDelta(dx, dy, camera, target, viewportHeight, options = {}) {
  if (!camera || !target || (!dx && !dy)) {
    return { x: 0, z: 0, forwardX: 0, forwardZ: -1, rightX: 1, rightZ: 0 };
  }

  let fx = target.x - camera.position.x;
  let fz = target.z - camera.position.z;
  let horizLen = Math.hypot(fx, fz);

  if (horizLen < 1e-4) {
    if (typeof camera.getWorldDirection === 'function') {
      camera.getWorldDirection(_dir);
      fx = _dir.x;
      fz = _dir.z;
      horizLen = Math.hypot(fx, fz);
    }
    if (horizLen < 1e-4) {
      fx = 0;
      fz = -1;
      horizLen = 1;
    }
  }

  const forwardX = fx / horizLen;
  const forwardZ = fz / horizLen;
  // Right vector on XZ plane: forwardXZ x (0, 1, 0)
  const rightX = -forwardZ;
  const rightZ = forwardX;

  const actualDist = camera.position.distanceTo(target);
  const safeDist = Number.isFinite(actualDist) ? Math.max(24, actualDist) : 80;
  const cosPhi = actualDist > 1e-4
    ? THREE.MathUtils.clamp((camera.position.y - target.y) / actualDist, 0.30, 1.0)
    : 0.6;

  const fovRad = ((camera.fov || 48) * Math.PI) / 180;
  const heightPx = Math.max(200, viewportHeight || 800);
  const panSpeed = options.panSpeed ?? ORBIT_CAMERA_CONFIG.panSpeed;

  const metersPerPxSide = (2 * safeDist * Math.tan(fovRad * 0.5) * panSpeed) / heightPx;
  const metersPerPxForward = metersPerPxSide / cosPhi;

  const sideStep = -dx * metersPerPxSide;
  const fwdStep = dy * metersPerPxForward;

  return {
    x: rightX * sideStep + forwardX * fwdStep,
    z: rightZ * sideStep + forwardZ * fwdStep,
    forwardX,
    forwardZ,
    rightX,
    rightZ,
  };
}

/**
 * Decay pan inertia velocity exponentially over dt seconds and stop cleanly below threshold.
 */
export function applyPanInertia(
  velocity,
  dt,
  dampingRate = ORBIT_CAMERA_CONFIG.inertiaDamping,
  minStopSpeed = ORBIT_CAMERA_CONFIG.minPanStopSpeed
) {
  if (!velocity) return { x: 0, z: 0, speed: 0, active: false };
  const safeDt = Math.max(0, Math.min(0.1, Number.isFinite(dt) ? dt : 0));
  const decay = Math.exp(-Math.max(0.1, dampingRate) * safeDt);
  let vx = Number.isFinite(velocity.x) ? velocity.x * decay : 0;
  let vz = Number.isFinite(velocity.z) ? velocity.z * decay : 0;
  let speed = Math.hypot(vx, vz);

  if (!Number.isFinite(speed) || speed < minStopSpeed) {
    vx = 0;
    vz = 0;
    speed = 0;
  }

  velocity.x = vx;
  velocity.z = vz;
  return { x: vx, z: vz, speed, active: speed > 0 };
}

/**
 * Compute a smooth, jump-free dolly scale factor from consecutive two-finger pinch distances.
 * Returns < 1 when fingers spread apart (zoom in) and > 1 when pinched together (zoom out).
 */
export function computePinchZoomFactor(
  prevDist,
  currDist,
  zoomSpeed = ORBIT_CAMERA_CONFIG.zoomSpeed,
  minStepScale = 0.72,
  maxStepScale = 1.38
) {
  if (!Number.isFinite(prevDist) || !Number.isFinite(currDist) || prevDist < 6 || currDist < 6) {
    return 1;
  }
  const raw = Math.pow(prevDist / currDist, zoomSpeed);
  if (!Number.isFinite(raw)) return 1;
  return THREE.MathUtils.clamp(raw, minStepScale, maxStepScale);
}

/**
 * Compute shortest signed angle delta (in radians) between two touch-pair angles for twist rotation.
 */
export function computeTwoFingerTwistDelta(prevAngle, currAngle, maxStepRad = 0.35) {
  if (!Number.isFinite(prevAngle) || !Number.isFinite(currAngle)) return 0;
  let diff = currAngle - prevAngle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return THREE.MathUtils.clamp(diff, -maxStepRad, maxStepRad);
}

/**
 * Project a screen coordinate onto the horizontal ground plane at `planeY` for zoom-to-ground dollying.
 * Falls back gracefully to `fallbackTarget` when the ray points near or above the horizon.
 */
export function intersectGroundPointAtScreen(
  camera,
  clientX,
  clientY,
  rect,
  planeY,
  fallbackTarget,
  maxAnchorOffset = 220,
  bounds = CITY_PAN_BOUNDS
) {
  const safeTarget = fallbackTarget || ORBIT_CAMERA_CONFIG.defaultTarget;
  const safeY = Number.isFinite(planeY) ? planeY : safeTarget.y;
  if (!camera || !rect || rect.width <= 0 || rect.height <= 0) {
    return { x: safeTarget.x, y: safeY, z: safeTarget.z, hitGround: false };
  }

  _ndc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
  _ndc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  camera.updateMatrixWorld?.();
  _raycaster.setFromCamera(_ndc, camera);

  const dirY = _raycaster.ray.direction.y;
  if (dirY >= -0.05) {
    return { x: safeTarget.x, y: safeY, z: safeTarget.z, hitGround: false };
  }

  const t = (safeY - _raycaster.ray.origin.y) / dirY;
  if (!Number.isFinite(t) || t <= 0 || t > 1200) {
    return { x: safeTarget.x, y: safeY, z: safeTarget.z, hitGround: false };
  }

  let hx = _raycaster.ray.origin.x + _raycaster.ray.direction.x * t;
  let hz = _raycaster.ray.origin.z + _raycaster.ray.direction.z * t;

  const offX = hx - safeTarget.x;
  const offZ = hz - safeTarget.z;
  const offLen = Math.hypot(offX, offZ);
  if (offLen > maxAnchorOffset && offLen > 1e-4) {
    const s = maxAnchorOffset / offLen;
    hx = safeTarget.x + offX * s;
    hz = safeTarget.z + offZ * s;
  }

  hx = THREE.MathUtils.clamp(hx, bounds.minX, bounds.maxX);
  hz = THREE.MathUtils.clamp(hz, bounds.minZ, bounds.maxZ);
  return { x: hx, y: safeY, z: hz, hitGround: true };
}

/**
 * Configure Three.js OrbitControls for either city-orbit panning (`'orbit'`)
 * or character/car-follow orbiting (`'follow'`).
 */
export function applyOrbitControlsConfig(controls, threeNs = THREE, mode = 'orbit') {
  if (!controls) return;
  const isFollowMode = mode === 'follow';

  controls.enabled = true;
  controls.enableDamping = ORBIT_CAMERA_CONFIG.enableDamping;
  controls.dampingFactor = ORBIT_CAMERA_CONFIG.dampingFactor;
  controls.minPolarAngle = ORBIT_CAMERA_CONFIG.minPolarAngle;
  controls.maxPolarAngle = ORBIT_CAMERA_CONFIG.maxPolarAngle;
  controls.minDistance = ORBIT_CAMERA_CONFIG.minDistance;
  controls.maxDistance = ORBIT_CAMERA_CONFIG.maxDistance;
  controls.rotateSpeed = ORBIT_CAMERA_CONFIG.rotateSpeed;
  controls.zoomSpeed = ORBIT_CAMERA_CONFIG.zoomSpeed;
  controls.panSpeed = ORBIT_CAMERA_CONFIG.panSpeed;
  controls.enablePan = !isFollowMode && ORBIT_CAMERA_CONFIG.enablePan;
  controls.screenSpacePanning = ORBIT_CAMERA_CONFIG.screenSpacePanning;
  if ('maxTargetRadius' in controls) {
    controls.maxTargetRadius = ORBIT_CAMERA_CONFIG.maxTargetRadius;
  }

  if (controls.mouseButtons && threeNs?.MOUSE) {
    controls.mouseButtons = isFollowMode
      ? {
          LEFT: threeNs.MOUSE.ROTATE,
          MIDDLE: threeNs.MOUSE.DOLLY,
          RIGHT: threeNs.MOUSE.ROTATE,
        }
      : {
          LEFT: threeNs.MOUSE.PAN,
          MIDDLE: threeNs.MOUSE.DOLLY,
          RIGHT: threeNs.MOUSE.ROTATE,
        };
  }

  if (controls.touches && threeNs?.TOUCH) {
    controls.touches = isFollowMode
      ? {
          ONE: threeNs.TOUCH.ROTATE,
          TWO: threeNs.TOUCH.DOLLY_ROTATE,
        }
      : {
          ONE: threeNs.TOUCH.PAN,
          TWO: threeNs.TOUCH.DOLLY_ROTATE,
        };
  }
}

/**
 * Enforce polar angle, zoom distance, camera altitude, and target ground bounds
 * so the camera can never flip upside down or dip below the horizon/underground.
 */
export function clampCameraOrbit(camera, controls, options = {}) {
  if (!camera || !controls || !controls.target) return null;

  camera.up.set(0, 1, 0);

  const minTargetY = options.minTargetY ?? ORBIT_CAMERA_CONFIG.minTargetY;
  const minCameraY = options.minCameraY ?? ORBIT_CAMERA_CONFIG.minCameraY;
  const minPhi = Math.max(0.05, options.minPolarAngle ?? controls.minPolarAngle ?? ORBIT_CAMERA_CONFIG.minPolarAngle);
  const rawMaxPhi = options.maxPolarAngle ?? controls.maxPolarAngle ?? ORBIT_CAMERA_CONFIG.maxPolarAngle;
  const maxPhi = Math.min(Math.PI / 2 - 0.12, Math.max(minPhi, rawMaxPhi));

  if (!Number.isFinite(controls.target.x) || !Number.isFinite(controls.target.y) || !Number.isFinite(controls.target.z)) {
    controls.target.set(
      ORBIT_CAMERA_CONFIG.defaultTarget.x,
      ORBIT_CAMERA_CONFIG.defaultTarget.y,
      ORBIT_CAMERA_CONFIG.defaultTarget.z
    );
  }
  if (controls.target.y < minTargetY) {
    controls.target.y = minTargetY;
  }
  if (options.clampBounds) {
    clampCityTarget(controls.target, options.bounds || CITY_PAN_BOUNDS);
  }

  _offset.copy(camera.position).sub(controls.target);
  if (
    !Number.isFinite(_offset.x) ||
    !Number.isFinite(_offset.y) ||
    !Number.isFinite(_offset.z) ||
    _offset.lengthSq() < 1e-6
  ) {
    _offset.set(40, 40, 60);
  }

  _spherical.setFromVector3(_offset);

  const minDist = Math.max(
    2,
    Number.isFinite(controls.minDistance) ? controls.minDistance : ORBIT_CAMERA_CONFIG.minDistance
  );
  const maxDist = Math.max(
    minDist,
    Number.isFinite(controls.maxDistance) ? controls.maxDistance : ORBIT_CAMERA_CONFIG.maxDistance
  );
  _spherical.radius = THREE.MathUtils.clamp(_spherical.radius, minDist, maxDist);
  _spherical.phi = THREE.MathUtils.clamp(_spherical.phi, minPhi, maxPhi);

  // Also ensure camera position itself never drops below minCameraY even when target is low
  const projectedY = controls.target.y + _spherical.radius * Math.cos(_spherical.phi);
  if (projectedY < minCameraY) {
    const reqCos = Math.min(1, Math.max(-1, (minCameraY - controls.target.y) / Math.max(1e-4, _spherical.radius)));
    const safePhi = Math.acos(reqCos);
    _spherical.phi = THREE.MathUtils.clamp(Math.min(_spherical.phi, safePhi), minPhi, maxPhi);
  }

  _offset.setFromSpherical(_spherical);
  camera.position.copy(controls.target).add(_offset);
  if (camera.position.y < minCameraY) {
    camera.position.y = minCameraY;
  }
  camera.lookAt(controls.target);

  return {
    radius: _spherical.radius,
    phi: _spherical.phi,
    theta: _spherical.theta,
    y: camera.position.y,
  };
}

/**
 * Mobile-first city camera gesture controller for `'orbit'` mode:
 * - 1-finger / left-mouse drag: smooth ground-plane pan with inertia & city bounds clamp
 * - 2-finger pinch / mouse wheel: smooth damped zoom toward ground point
 * - 2-finger twist / right-drag / modifier+left-drag: orbit heading & clamped polar tilt
 */
export function createCityOrbitController(camera, controls, domElement, options = {}) {
  const bounds = options.bounds || CITY_PAN_BOUNDS;
  const config = { ...ORBIT_CAMERA_CONFIG, ...(options.config || {}) };
  const onStart = typeof options.onStart === 'function' ? options.onStart : null;

  let active = false;
  let listenersAttached = false;
  let docListenersAttached = false;
  let gestureMode = 'NONE'; // 'NONE' | 'PAN_TOUCH' | 'PAN_MOUSE' | 'PINCH_TWIST' | 'ROTATE_MOUSE' | 'DOLLY_MOUSE'

  const activePointers = new Map();
  const desiredTarget = new THREE.Vector3();
  const panVelocity = { x: 0, z: 0 };
  let zoomAnchor = null;

  let desiredRadius = 180;
  let currentRadius = 180;
  let desiredPhi = 1.1;
  let currentPhi = 1.1;
  let desiredTheta = 0.6;
  let currentTheta = 0.6;

  let lastSingleX = 0;
  let lastSingleY = 0;
  let lastMoveTimeMs = 0;
  let dragDistancePx = 0;

  let prevPinchDist = 0;
  let prevPinchAngle = 0;
  let prevMidX = 0;
  let prevMidY = 0;

  function getDistBounds() {
    const minDist = Math.max(
      2,
      Number.isFinite(controls?.minDistance) ? controls.minDistance : config.minDistance
    );
    const maxDist = Math.max(
      minDist,
      Number.isFinite(controls?.maxDistance) ? controls.maxDistance : config.maxDistance
    );
    return { minDist, maxDist };
  }

  function getPhiBounds() {
    const minPhi = Math.max(
      0.05,
      Number.isFinite(controls?.minPolarAngle) ? controls.minPolarAngle : config.minPolarAngle
    );
    const rawMaxPhi = Number.isFinite(controls?.maxPolarAngle) ? controls.maxPolarAngle : config.maxPolarAngle;
    const maxPhi = Math.min(Math.PI / 2 - 0.12, Math.max(minPhi, rawMaxPhi));
    return { minPhi, maxPhi };
  }

  function syncFromCamera() {
    if (!camera || !controls?.target) return;
    clampCityTarget(controls.target, bounds);
    desiredTarget.copy(controls.target);

    _offset.copy(camera.position).sub(controls.target);
    if (_offset.lengthSq() < 1e-6) {
      _offset.set(40, 40, 60);
    }
    _spherical.setFromVector3(_offset);

    const { minDist, maxDist } = getDistBounds();
    const { minPhi, maxPhi } = getPhiBounds();

    currentRadius = THREE.MathUtils.clamp(_spherical.radius, minDist, maxDist);
    desiredRadius = currentRadius;
    currentPhi = THREE.MathUtils.clamp(_spherical.phi, minPhi, maxPhi);
    desiredPhi = currentPhi;
    currentTheta = _spherical.theta;
    desiredTheta = currentTheta;

    camera.up.set(0, 1, 0);
    camera.lookAt(controls.target);
    camera.updateMatrixWorld?.();

    panVelocity.x = 0;
    panVelocity.z = 0;
    zoomAnchor = null;
  }

  function notifyStart() {
    onStart?.();
    controls?.dispatchEvent?.({ type: 'start' });
  }

  function initTwoFingerState() {
    const pts = [...activePointers.values()];
    if (pts.length < 2) return;
    const [p1, p2] = pts;
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    prevPinchDist = Math.hypot(dx, dy);
    prevPinchAngle = Math.atan2(dy, dx);
    prevMidX = (p1.x + p2.x) * 0.5;
    prevMidY = (p1.y + p2.y) * 0.5;
  }

  function detachDocListeners() {
    const doc = domElement?.ownerDocument;
    if (!docListenersAttached || !doc) return;
    doc.removeEventListener('pointermove', handlePointerMove);
    doc.removeEventListener('pointerup', handlePointerUp);
    doc.removeEventListener('pointercancel', handlePointerUp);
    docListenersAttached = false;
  }

  function attachDocListeners() {
    const doc = domElement?.ownerDocument;
    if (docListenersAttached || !doc) return;
    doc.addEventListener('pointermove', handlePointerMove);
    doc.addEventListener('pointerup', handlePointerUp);
    doc.addEventListener('pointercancel', handlePointerUp);
    docListenersAttached = true;
  }

  function handlePointerDown(event) {
    if (!active) return;

    const pt = getPointerXY(event);
    const pointerType = event.pointerType || 'mouse';
    const pointerId = event.pointerId ?? 1;

    if (activePointers.size === 0) {
      attachDocListeners();
      try {
        domElement.setPointerCapture?.(pointerId);
      } catch {
        // Ignore synthetic pointer ids in tests
      }
    }

    activePointers.set(pointerId, { x: pt.x, y: pt.y, pointerType });
    notifyStart();

    if (pointerType === 'touch') {
      panVelocity.x = 0;
      panVelocity.z = 0;
      zoomAnchor = null;

      if (activePointers.size === 1) {
        gestureMode = 'PAN_TOUCH';
        lastSingleX = pt.x;
        lastSingleY = pt.y;
        lastMoveTimeMs = getEventTimeMs(event);
        dragDistancePx = 0;
      } else if (activePointers.size === 2) {
        gestureMode = 'PINCH_TWIST';
        dragDistancePx = 0;
        initTwoFingerState();
      }
      return;
    }

    const button = event.button ?? 0;
    const hasRotateModifier = Boolean(event.shiftKey || event.ctrlKey || event.metaKey || event.altKey);

    if (button === 2 || (button === 0 && hasRotateModifier)) {
      gestureMode = 'ROTATE_MOUSE';
      panVelocity.x = 0;
      panVelocity.z = 0;
      lastSingleX = pt.x;
      lastSingleY = pt.y;
    } else if (button === 1) {
      gestureMode = 'DOLLY_MOUSE';
      lastSingleX = pt.x;
      lastSingleY = pt.y;
    } else if (button === 0) {
      gestureMode = 'PAN_MOUSE';
      panVelocity.x = 0;
      panVelocity.z = 0;
      zoomAnchor = null;
      lastSingleX = pt.x;
      lastSingleY = pt.y;
      lastMoveTimeMs = getEventTimeMs(event);
      dragDistancePx = 0;
    } else {
      gestureMode = 'NONE';
    }
  }

  function handlePointerMove(event) {
    if (!active) return;
    const pointerId = event.pointerId ?? 1;
    const tracked = activePointers.get(pointerId);
    if (!tracked) return;

    const pt = getPointerXY(event);
    tracked.x = pt.x;
    tracked.y = pt.y;

    const rect = getViewportRect(domElement);
    const nowMs = getEventTimeMs(event);

    if (gestureMode === 'PAN_TOUCH' || gestureMode === 'PAN_MOUSE') {
      const dx = pt.x - lastSingleX;
      const dy = pt.y - lastSingleY;
      lastSingleX = pt.x;
      lastSingleY = pt.y;
      dragDistancePx += Math.hypot(dx, dy);
      if (dragDistancePx > 2) {
        zoomAnchor = null;
      }

      const delta = computeGroundPanDelta(dx, dy, camera, controls.target, rect.height, {
        panSpeed: config.panSpeed,
      });
      desiredTarget.x += delta.x;
      desiredTarget.z += delta.z;
      if (desiredTarget.y > 3.5) {
        const horizMove = Math.hypot(delta.x, delta.z);
        desiredTarget.y = Math.max(3.5, desiredTarget.y - horizMove * 0.14);
      }
      const clamped = clampCityTarget(desiredTarget, bounds);

      const rawDt = (nowMs - lastMoveTimeMs) / 1000;
      const sampleDt = rawDt >= 0.004 ? Math.min(0.06, rawDt) : 0.016;
      lastMoveTimeMs = nowMs;

      const instVx = clamped?.clampedX ? 0 : delta.x / sampleDt;
      const instVz = clamped?.clampedZ ? 0 : delta.z / sampleDt;
      panVelocity.x = THREE.MathUtils.lerp(panVelocity.x, instVx, 0.48);
      panVelocity.z = THREE.MathUtils.lerp(panVelocity.z, instVz, 0.48);

      const speed = Math.hypot(panVelocity.x, panVelocity.z);
      if (speed > config.maxPanSpeed && speed > 1e-4) {
        const s = config.maxPanSpeed / speed;
        panVelocity.x *= s;
        panVelocity.z *= s;
      }
      return;
    }

    if (gestureMode === 'PINCH_TWIST' && activePointers.size >= 2) {
      const pts = [...activePointers.values()];
      const [p1, p2] = pts;
      const dx = p2.x - p1.x;
      const dy = p2.y - p1.y;
      const currDist = Math.hypot(dx, dy);
      const currAngle = Math.atan2(dy, dx);
      const currMidX = (p1.x + p2.x) * 0.5;
      const currMidY = (p1.y + p2.y) * 0.5;

      const { minDist, maxDist } = getDistBounds();
      const { minPhi, maxPhi } = getPhiBounds();

      if (prevPinchDist >= 8 && currDist >= 8) {
        const zoomFactor = computePinchZoomFactor(prevPinchDist, currDist, config.zoomSpeed);
        if (Math.abs(zoomFactor - 1) > 1e-4) {
          desiredRadius = THREE.MathUtils.clamp(desiredRadius * zoomFactor, minDist, maxDist);
          zoomAnchor = intersectGroundPointAtScreen(
            camera,
            currMidX,
            currMidY,
            rect,
            desiredTarget.y,
            desiredTarget,
            220,
            bounds
          );
        }
      }

      const dAngle = prevPinchDist >= 24 && currDist >= 24
        ? computeTwoFingerTwistDelta(prevPinchAngle, currAngle)
        : 0;
      if (dAngle !== 0) {
        desiredTheta += dAngle * config.twistRotateSpeed;
      }

      const dMidY = currMidY - prevMidY;
      const dDist = Math.abs(currDist - prevPinchDist);
      const twistArc = Math.abs(dAngle) * 0.5 * (currDist + prevPinchDist);
      if (Math.abs(dMidY) > 1.4 * dDist && Math.abs(dMidY) > 1.2 * twistArc && Math.abs(dMidY) > 0.5) {
        const phiDelta = (dMidY / Math.max(200, rect.height)) * Math.PI * config.twoFingerTiltSpeed;
        desiredPhi = THREE.MathUtils.clamp(desiredPhi - phiDelta, minPhi, maxPhi);
      }

      prevPinchDist = currDist;
      prevPinchAngle = currAngle;
      prevMidX = currMidX;
      prevMidY = currMidY;
      return;
    }

    if (gestureMode === 'ROTATE_MOUSE') {
      const dx = pt.x - lastSingleX;
      const dy = pt.y - lastSingleY;
      lastSingleX = pt.x;
      lastSingleY = pt.y;

      const { minPhi, maxPhi } = getPhiBounds();
      const rotScale = (2 * Math.PI * config.rotateSpeed) / Math.max(200, rect.height);
      desiredTheta -= dx * rotScale;
      desiredPhi = THREE.MathUtils.clamp(desiredPhi - dy * rotScale, minPhi, maxPhi);
      return;
    }

    if (gestureMode === 'DOLLY_MOUSE') {
      const dy = pt.y - lastSingleY;
      lastSingleY = pt.y;
      const { minDist, maxDist } = getDistBounds();
      const scale = Math.pow(0.994, -dy * config.zoomSpeed);
      desiredRadius = THREE.MathUtils.clamp(desiredRadius * scale, minDist, maxDist);
    }
  }

  function handlePointerUp(event) {
    const pointerId = event.pointerId ?? 1;
    const pointerType = event.pointerType || activePointers.get(pointerId)?.pointerType || 'mouse';
    activePointers.delete(pointerId);

    if (!active) {
      if (activePointers.size === 0) detachDocListeners();
      return;
    }

    if (pointerType === 'touch' && activePointers.size === 2) {
      gestureMode = 'PINCH_TWIST';
      initTwoFingerState();
      return;
    }

    if (pointerType === 'touch' && activePointers.size === 1) {
      const remaining = [...activePointers.values()][0];
      gestureMode = 'PAN_TOUCH';
      lastSingleX = remaining.x;
      lastSingleY = remaining.y;
      lastMoveTimeMs = getEventTimeMs(event);
      dragDistancePx = 0;
      panVelocity.x = 0;
      panVelocity.z = 0;
      return;
    }

    if (activePointers.size === 0) {
      detachDocListeners();
      try {
        domElement.releasePointerCapture?.(pointerId);
      } catch {
        // Ignore synthetic pointer ids in tests
      }

      if ((gestureMode === 'PAN_TOUCH' || gestureMode === 'PAN_MOUSE') && dragDistancePx > 8) {
        const idleMs = Math.max(0, getEventTimeMs(event) - lastMoveTimeMs);
        if (idleMs > 55) {
          const idleDecay = Math.exp(-16 * ((idleMs - 55) / 1000));
          panVelocity.x *= idleDecay;
          panVelocity.z *= idleDecay;
        }
        if (Math.hypot(panVelocity.x, panVelocity.z) < 2.0) {
          panVelocity.x = 0;
          panVelocity.z = 0;
        }
      } else {
        panVelocity.x = 0;
        panVelocity.z = 0;
      }

      dragDistancePx = 0;
      gestureMode = 'NONE';
      controls?.dispatchEvent?.({ type: 'end' });
    }
  }

  function handleWheel(event) {
    if (!active) return;
    event.preventDefault?.();
    notifyStart();

    let deltaY = Number.isFinite(event.deltaY) ? event.deltaY : 0;
    if (event.deltaMode === 1) deltaY *= 16;
    else if (event.deltaMode === 2) deltaY *= 100;
    deltaY = THREE.MathUtils.clamp(deltaY, -280, 280);
    if (Math.abs(deltaY) < 0.01) return;

    const { minDist, maxDist } = getDistBounds();
    const scale = Math.pow(1.0012, deltaY * config.zoomSpeed);
    desiredRadius = THREE.MathUtils.clamp(desiredRadius * scale, minDist, maxDist);

    const rect = getViewportRect(domElement);
    const pt = getPointerXY(event);
    zoomAnchor = intersectGroundPointAtScreen(
      camera,
      pt.x,
      pt.y,
      rect,
      desiredTarget.y,
      desiredTarget,
      220,
      bounds
    );
  }

  function handleContextMenu(event) {
    if (!active) return;
    event.preventDefault?.();
  }

  function attachDomListeners() {
    if (listenersAttached || !domElement) return;
    domElement.addEventListener('pointerdown', handlePointerDown);
    domElement.addEventListener('pointercancel', handlePointerUp);
    domElement.addEventListener('wheel', handleWheel, { passive: false });
    domElement.addEventListener('contextmenu', handleContextMenu);
    if (domElement.style) domElement.style.touchAction = 'none';
    listenersAttached = true;
  }

  function detachDomListeners() {
    detachDocListeners();
    if (!listenersAttached || !domElement) return;
    domElement.removeEventListener('pointerdown', handlePointerDown);
    domElement.removeEventListener('pointercancel', handlePointerUp);
    domElement.removeEventListener('wheel', handleWheel);
    domElement.removeEventListener('contextmenu', handleContextMenu);
    listenersAttached = false;
  }

  function cancelActivePointers() {
    activePointers.clear();
    detachDocListeners();
    gestureMode = 'NONE';
  }

  function resetMotion() {
    cancelActivePointers();
    syncFromCamera();
  }

  function setActive(nextActive) {
    const shouldActivate = Boolean(nextActive);
    if (shouldActivate === active) return;
    active = shouldActivate;

    if (active) {
      if (typeof controls?.disconnect === 'function') {
        controls.disconnect();
      }
      if (domElement?.style) domElement.style.touchAction = 'none';
      applyOrbitControlsConfig(controls, THREE, 'orbit');
      syncFromCamera();
      attachDomListeners();
    } else {
      cancelActivePointers();
      panVelocity.x = 0;
      panVelocity.z = 0;
      zoomAnchor = null;
      detachDomListeners();
      if (typeof controls?.connect === 'function' && domElement) {
        controls.connect(domElement);
      }
    }
  }

  function update(dt = 1 / 60) {
    if (!active || !camera || !controls?.target) return null;
    const safeDt = Math.max(0.001, Math.min(0.05, Number.isFinite(dt) ? dt : 1 / 60));

    // 1. Apply release inertia coasting when user is not actively dragging pan
    if (gestureMode !== 'PAN_TOUCH' && gestureMode !== 'PAN_MOUSE') {
      if (panVelocity.x !== 0 || panVelocity.z !== 0) {
        desiredTarget.x += panVelocity.x * safeDt;
        desiredTarget.z += panVelocity.z * safeDt;
        const clamped = clampCityTarget(desiredTarget, bounds);
        if (clamped?.clampedX) panVelocity.x = 0;
        if (clamped?.clampedZ) panVelocity.z = 0;
        applyPanInertia(panVelocity, safeDt, config.inertiaDamping, config.minPanStopSpeed);
      }
    }

    // 2. Smoothly interpolate zoom radius and dolly target toward ground point under pinch/cursor
    const { minDist, maxDist } = getDistBounds();
    const { minPhi, maxPhi } = getPhiBounds();

    const prevRadius = currentRadius;
    const zoomAlpha = 1 - Math.exp(-config.zoomSmoothRate * safeDt);
    currentRadius = THREE.MathUtils.lerp(currentRadius, desiredRadius, zoomAlpha);
    if (Math.abs(currentRadius - desiredRadius) < 1e-4) currentRadius = desiredRadius;
    currentRadius = THREE.MathUtils.clamp(currentRadius, minDist, maxDist);

    if (zoomAnchor && prevRadius > 1e-4 && Math.abs(currentRadius - prevRadius) > 1e-5) {
      const frameScale = currentRadius / prevRadius;
      const shift = frameScale < 1 ? 1 - frameScale : 0.25 * (1 - frameScale);
      desiredTarget.x += (zoomAnchor.x - desiredTarget.x) * shift;
      desiredTarget.z += (zoomAnchor.z - desiredTarget.z) * shift;
      controls.target.x += (zoomAnchor.x - controls.target.x) * shift;
      controls.target.z += (zoomAnchor.z - controls.target.z) * shift;
      clampCityTarget(desiredTarget, bounds);
    }
    if (currentRadius === desiredRadius) {
      zoomAnchor = null;
    }

    // 3. Smoothly follow desired target within city bounds
    const targetAlpha = 1 - Math.exp(-config.targetFollowRate * safeDt);
    controls.target.x = THREE.MathUtils.lerp(controls.target.x, desiredTarget.x, targetAlpha);
    controls.target.y = THREE.MathUtils.lerp(controls.target.y, desiredTarget.y, targetAlpha);
    controls.target.z = THREE.MathUtils.lerp(controls.target.z, desiredTarget.z, targetAlpha);
    if (Math.abs(controls.target.x - desiredTarget.x) < 1e-4) controls.target.x = desiredTarget.x;
    if (Math.abs(controls.target.y - desiredTarget.y) < 1e-4) controls.target.y = desiredTarget.y;
    if (Math.abs(controls.target.z - desiredTarget.z) < 1e-4) controls.target.z = desiredTarget.z;
    clampCityTarget(controls.target, bounds);

    // 4. Smoothly interpolate heading (theta) & clamped pitch (phi)
    const rotAlpha = 1 - Math.exp(-config.rotateSmoothRate * safeDt);
    currentTheta = THREE.MathUtils.lerp(currentTheta, desiredTheta, rotAlpha);
    if (Math.abs(currentTheta - desiredTheta) < 1e-5) currentTheta = desiredTheta;
    desiredPhi = THREE.MathUtils.clamp(desiredPhi, minPhi, maxPhi);
    currentPhi = THREE.MathUtils.clamp(THREE.MathUtils.lerp(currentPhi, desiredPhi, rotAlpha), minPhi, maxPhi);
    if (Math.abs(currentPhi - desiredPhi) < 1e-5) currentPhi = desiredPhi;

    // 5. Reconstruct camera position & enforce horizon/ground clamp
    _spherical.set(currentRadius, currentPhi, currentTheta);
    _offset.setFromSpherical(_spherical);
    camera.position.copy(controls.target).add(_offset);

    const clampedOrbit = clampCameraOrbit(camera, controls, {
      minPolarAngle: minPhi,
      maxPolarAngle: maxPhi,
      minCameraY: config.minCameraY,
      clampBounds: true,
      bounds,
    });
    if (clampedOrbit && clampedOrbit.phi < currentPhi - 1e-4) {
      currentPhi = clampedOrbit.phi;
      desiredPhi = Math.min(desiredPhi, clampedOrbit.phi);
    }

    // 6. Keep OrbitControls internal spherical metrics synchronized
    if (typeof controls.update === 'function') {
      const prevDamp = controls.enableDamping;
      controls.enableDamping = false;
      controls.update();
      controls.enableDamping = prevDamp;
    }

    return {
      radius: currentRadius,
      phi: currentPhi,
      theta: currentTheta,
      target: { x: controls.target.x, y: controls.target.y, z: controls.target.z },
      velocity: { x: panVelocity.x, z: panVelocity.z },
    };
  }

  function dispose() {
    setActive(false);
    detachDomListeners();
    if (domElement?.style) domElement.style.touchAction = '';
  }

  return {
    setActive,
    syncFromCamera,
    resetMotion,
    cancelActivePointers,
    update,
    dispose,
    isActive: () => active,
    getGestureMode: () => gestureMode,
    getVelocity: () => ({ ...panVelocity }),
    getDesiredTarget: () => ({ x: desiredTarget.x, y: desiredTarget.y, z: desiredTarget.z }),
  };
}
