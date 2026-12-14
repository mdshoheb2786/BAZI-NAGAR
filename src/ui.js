import * as THREE from '../lib/three.min.js';
import { generateStoryCardDataUrl } from './storyGenerator.js';

export function createUIController({
  onSearch,
  onSelectHouse,
  onOverview,
  onToggleDayNight,
  onNavigateDest,
  onToggleMode,
  onShirtColor,
  onJoystick,
  onDriveInput,
  onHeliInput,
  onToggleSound,
  onUiClick,
  capture3DSnapshot,
}) {
  const countPill = document.getElementById('count-pill');
  const houseCountEl = document.getElementById('house-count');
  const btnSound = document.getElementById('btn-sound');
  const gharPaoBtn = document.getElementById('ghar-pao-btn');
  const gharPaoModal = document.getElementById('ghar-pao-modal');
  const gharPaoClose = document.getElementById('ghar-pao-close');

  const searchForm = document.getElementById('search-form');
  const searchWrap = searchForm;
  const searchInput = document.getElementById('search-input');

  const btnPoora = document.getElementById('btn-poora');
  const btnDinRaat = document.getElementById('btn-dinraat');
  const btnKahan = document.getElementById('btn-kahan');
  const btnGhoomo = document.getElementById('btn-ghoomo');
  const btnGaadi = document.getElementById('btn-gaadi');
  const btnHeli = document.getElementById('btn-heli');

  const kahanMenu = document.getElementById('kahan-menu');
  const houseCard = document.getElementById('house-card');
  const houseCardClose = document.getElementById('house-card-close');
  const hcHouseNo = document.getElementById('hc-house-no');
  const hcTier = document.getElementById('hc-tier');
  const hcNaya = document.getElementById('hc-naya');
  const hcUsername = document.getElementById('hc-username');
  const hcNeighbourhood = document.getElementById('hc-neighbourhood');
  const hcNudge = document.getElementById('hc-nudge');
  const hcNudgeText = document.getElementById('hc-nudge-text');
  const hcNudgeIg = document.getElementById('hc-nudge-ig');
  const storyBtn = document.getElementById('story-btn');

  const notFoundCard = document.getElementById('not-found-card');
  const notFoundClose = document.getElementById('not-found-close');

  const ghoomoControls = document.getElementById('ghoomo-controls');
  const gaadiControls = document.getElementById('gaadi-controls');
  const heliControls = document.getElementById('heli-controls');
  const joystickBase = document.getElementById('joystick-base');
  const joystickKnob = document.getElementById('joystick-knob');

  const storyModal = document.getElementById('story-modal');
  const storyClose = document.getElementById('story-close');
  const storyPreviewImg = document.getElementById('story-preview-img');
  const storyShareBtn = document.getElementById('story-share-btn');
  const storyDownloadBtn = document.getElementById('story-download-btn');

  const labelsLayer = document.getElementById('labels-layer');

  let activeHouse = null;
  let lastStoryDataUrl = null;
  const labelEntries = [];

  function setHouseCount(count, newTodayCount = 0) {
    houseCountEl.textContent = String(count);
    countPill?.classList?.toggle('is-pulsing', newTodayCount > 0);
  }

  function closePopovers() {
    kahanMenu.classList.add('hidden');
    btnKahan.classList.remove('active');
  }

  function hideCards() {
    houseCard.classList.add('hidden');
    notFoundCard.classList.add('hidden');
    activeHouse = null;
    for (const entry of labelEntries) {
      entry.el.classList.remove('is-selected');
    }
  }

  function showHouseCard(house) {
    closePopovers();
    notFoundCard.classList.add('hidden');
    activeHouse = house;
    hcHouseNo.textContent = `House #${house.plot}`;
    hcTier.textContent = house.tierLabel;
    hcNaya?.classList?.toggle('hidden', !house.isNewToday);
    hcUsername.textContent = `@${house.username}`;
    hcNeighbourhood.textContent = house.neighbourhoodName;

    if (hcNudge && hcNudgeText && hcNudgeIg) {
      hcNudge.classList.remove('tier-ghar', 'tier-bangla', 'tier-burj');
      hcNudge.classList.add(`tier-${house.tier}`);
      if (house.tier === 'ghar') {
        hcNudgeText.textContent = 'Follow karo — tumhara ghar Bangla ban jayega!';
        hcNudgeIg.classList.remove('hidden');
      } else if (house.tier === 'bangla') {
        hcNudgeText.textContent = 'Share karo — Burj Khalifa ban jayega!';
        hcNudgeIg.classList.add('hidden');
      } else {
        hcNudgeText.textContent = 'Sabse uncha ghar tumhara hai!';
        hcNudgeIg.classList.add('hidden');
      }
    }

    houseCard.classList.remove('hidden');

    for (const entry of labelEntries) {
      entry.el.classList.toggle('is-selected', entry.house === house);
    }
  }

  function showNotFound() {
    closePopovers();
    houseCard.classList.add('hidden');
    activeHouse = null;
    notFoundCard.classList.remove('hidden');
  }

  function focusSearchPrompt() {
    closePopovers();
    hideCards();
    searchInput.focus();
    searchWrap.classList.add('pulse-highlight');
    setTimeout(() => searchWrap.classList.remove('pulse-highlight'), 1400);
  }

  function setSoundMuted(muted) {
    if (!btnSound) return;
    const isMuted = Boolean(muted);
    btnSound.classList.toggle('is-unmuted', !isMuted);
    btnSound.setAttribute?.('aria-pressed', String(!isMuted));
    const svg = btnSound.querySelector('svg');
    if (svg) {
      svg.innerHTML = isMuted
        ? '<path d="M11 5L6 9H3v6h3l5 4V5z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M16 9.5l5 5M21 9.5l-5 5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'
        : '<path d="M11 5L6 9H3v6h3l5 4V5z" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.8a9 9 0 0 1 0 12.4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>';
    }
  }

  function setActiveModeUI(mode, lightingOrIsNight) {
    const lighting =
      lightingOrIsNight === true ? 'night' : lightingOrIsNight === false ? 'day' : (lightingOrIsNight || 'day');

    btnGhoomo.classList.toggle('active', mode === 'ghoomo');
    btnGaadi.classList.toggle('active', mode === 'gaadi');
    btnHeli.classList.toggle('active', mode === 'helicopter');
    btnDinRaat.classList.toggle('active', lighting === 'night');
    btnDinRaat.classList.toggle('is-evening', lighting === 'evening');
    document.body?.classList?.toggle('night', lighting === 'night');
    document.body?.classList?.toggle('evening', lighting === 'evening');

    const drSvg = btnDinRaat.querySelector('svg');
    if (drSvg) {
      if (lighting === 'night') {
        drSvg.innerHTML =
          '<circle cx="12" cy="12" r="4.5" fill="currentColor"/><path d="M12 2v2.5M12 19.5V22M4.93 4.93l1.77 1.77M17.3 17.3l1.77 1.77M2 12h2.5M19.5 12H22M4.93 19.07l1.77-1.77M17.3 6.7l1.77-1.77" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>';
      } else if (lighting === 'evening') {
        drSvg.innerHTML =
          '<path d="M12 3v2M5.6 5.6l1.4 1.4M18.4 5.6l-1.4 1.4M3 16h18M7 16a5 5 0 0 1 10 0" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M6 19.5h12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>';
      } else {
        drSvg.innerHTML =
          '<path d="M21 12.8A8.5 8.5 0 1 1 11.2 3a6.8 6.8 0 0 0 9.8 9.8z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/>';
      }
    }

    ghoomoControls.classList.toggle('hidden', mode !== 'ghoomo');
    gaadiControls.classList.toggle('hidden', mode !== 'gaadi');
    heliControls?.classList?.toggle('hidden', mode !== 'helicopter');
    if (mode !== 'gaadi') {
      driveCtrl.reset();
    }
    if (mode !== 'helicopter') {
      heliCtrl.reset();
    }
  }

  // Sound toggle button
  btnSound?.addEventListener('click', () => {
    onToggleSound?.();
  });

  // Ghar Pao modal
  gharPaoBtn.addEventListener('click', () => {
    onUiClick?.();
    closePopovers();
    gharPaoModal.classList.remove('hidden');
  });
  gharPaoClose.addEventListener('click', () => {
    onUiClick?.();
    gharPaoModal.classList.add('hidden');
  });
  gharPaoModal.addEventListener('click', (e) => {
    if (e.target === gharPaoModal) gharPaoModal.classList.add('hidden');
  });

  // Search form
  searchForm.addEventListener('submit', (e) => {
    e.preventDefault();
    onUiClick?.();
    const val = searchInput.value.trim();
    if (!val) {
      focusSearchPrompt();
      return;
    }
    document.body?.classList?.add('searched');
    searchInput.blur();
    onSearch(val);
  });

  houseCardClose.addEventListener('click', () => {
    onUiClick?.();
    hideCards();
    onSelectHouse(null);
  });
  notFoundClose.addEventListener('click', () => {
    onUiClick?.();
    notFoundCard.classList.add('hidden');
  });

  // 6 bottom buttons
  btnPoora.addEventListener('click', () => {
    onUiClick?.();
    closePopovers();
    hideCards();
    onOverview();
  });

  btnDinRaat.addEventListener('click', () => {
    onUiClick?.();
    closePopovers();
    onToggleDayNight();
  });

  btnKahan.addEventListener('click', () => {
    onUiClick?.();
    const willOpen = kahanMenu.classList.contains('hidden');
    if (willOpen) {
      houseCard.classList.add('hidden');
      notFoundCard.classList.add('hidden');
      kahanMenu.classList.remove('hidden');
      btnKahan.classList.add('active');
    } else {
      closePopovers();
    }
  });

  kahanMenu.querySelectorAll('.menu-item').forEach((item) => {
    item.addEventListener('click', () => {
      onUiClick?.();
      const dest = item.dataset.dest;
      closePopovers();
      onNavigateDest(dest);
    });
  });

  btnGhoomo.addEventListener('click', () => {
    onUiClick?.();
    closePopovers();
    hideCards();
    onToggleMode('ghoomo');
  });
  btnGaadi.addEventListener('click', () => {
    onUiClick?.();
    closePopovers();
    hideCards();
    onToggleMode('gaadi');
  });
  btnHeli.addEventListener('click', () => {
    onUiClick?.();
    closePopovers();
    hideCards();
    onToggleMode('helicopter');
  });

  // Shirt colour swatches
  document.querySelectorAll('.shirt-dot').forEach((dot) => {
    dot.addEventListener('click', () => {
      onUiClick?.();
      document.querySelectorAll('.shirt-dot').forEach((d) => d.classList.remove('active'));
      dot.classList.add('active');
      onShirtColor(dot.dataset.color);
    });
  });

  // Virtual Joystick (Pointer Capture)
  let joyPointerId = null;
  const maxRadius = 32;

  function updateJoystickFromClient(clientX, clientY) {
    const rect = joystickBase.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxRadius) {
      dx = (dx / dist) * maxRadius;
      dy = (dy / dist) * maxRadius;
    }
    joystickKnob.style.transform = `translate3d(${dx}px, ${dy}px, 0)`;
    onJoystick(dx / maxRadius, dy / maxRadius);
  }

  function resetJoystick() {
    joyPointerId = null;
    joystickKnob.style.transform = 'translate3d(0px, 0px, 0)';
    onJoystick(0, 0);
  }

  joystickBase.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    joyPointerId = e.pointerId;
    joystickBase.setPointerCapture(e.pointerId);
    updateJoystickFromClient(e.clientX, e.clientY);
  });
  joystickBase.addEventListener('pointermove', (e) => {
    if (e.pointerId !== joyPointerId) return;
    updateJoystickFromClient(e.clientX, e.clientY);
  });
  joystickBase.addEventListener('pointerup', (e) => {
    if (e.pointerId === joyPointerId) resetJoystick();
  });
  joystickBase.addEventListener('pointercancel', (e) => {
    if (e.pointerId === joyPointerId) resetJoystick();
  });

  // Shared multi-touch hold button controller for Gaadi & Helicopter pill overlays
  function createHoldButtonController(buttonIds, onSync) {
    const state = {};
    const btns = {};
    const ptrSets = [];

    function sync() {
      onSync(state);
    }

    function reset() {
      let hadInput = false;
      for (const ptrs of ptrSets) ptrs.clear();
      for (const key of Object.keys(state)) {
        if (state[key]) hadInput = true;
        state[key] = false;
        btns[key]?.classList?.remove('is-pressed');
      }
      if (hadInput) sync();
    }

    for (const [key, id] of Object.entries(buttonIds)) {
      state[key] = false;
      const el = document.getElementById(id);
      btns[key] = el;
      if (!el) continue;
      const activePtrs = new Set();
      ptrSets.push(activePtrs);
      const setDown = (down) => {
        state[key] = down;
        el.classList.toggle('is-pressed', down);
        sync();
      };
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        activePtrs.add(e.pointerId);
        el.setPointerCapture?.(e.pointerId);
        setDown(true);
      });
      const release = (e) => {
        activePtrs.delete(e.pointerId);
        if (activePtrs.size === 0) setDown(false);
      };
      el.addEventListener('pointerup', release);
      el.addEventListener('pointercancel', release);
      el.addEventListener('lostpointercapture', release);
      el.addEventListener('contextmenu', (e) => e.preventDefault());
    }

    return { reset };
  }

  const driveCtrl = createHoldButtonController(
    { left: 'btn-steer-left', right: 'btn-steer-right', gas: 'btn-gas', brake: 'btn-brake' },
    (s) => onDriveInput((s.left ? 1 : 0) + (s.right ? -1 : 0), (s.gas ? 1 : 0) + (s.brake ? -1 : 0))
  );

  const heliCtrl = createHoldButtonController(
    {
      left: 'btn-heli-left',
      right: 'btn-heli-right',
      forward: 'btn-heli-forward',
      backward: 'btn-heli-backward',
      up: 'btn-heli-up',
      down: 'btn-heli-down',
    },
    (s) =>
      onHeliInput?.(
        (s.forward ? 1 : 0) + (s.backward ? -1 : 0),
        (s.left ? 1 : 0) + (s.right ? -1 : 0),
        (s.up ? 1 : 0) + (s.down ? -1 : 0)
      )
  );

  // Story Card Generator
  storyBtn.addEventListener('click', async () => {
    onUiClick?.();
    if (!activeHouse) return;
    const dataUrl = await generateStoryCardDataUrl(activeHouse, capture3DSnapshot);
    lastStoryDataUrl = dataUrl;
    storyPreviewImg.src = dataUrl;
    storyDownloadBtn.href = dataUrl;
    storyDownloadBtn.download = `bazi-nagar-${activeHouse.username}.png`;
    storyModal.classList.remove('hidden');
  });

  storyShareBtn.addEventListener('click', async () => {
    if (!lastStoryDataUrl) return;
    try {
      const resp = await fetch(lastStoryDataUrl);
      const blob = await resp.blob();
      const file = new File([blob], `bazi-nagar-${activeHouse?.username || 'ghar'}.png`, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: 'Mera ghar Bazi Nagar me hai!',
          text: 'Mera ghar Bazi Nagar me hai! @dimagbazi_',
        });
        return;
      }
    } catch (err) {
      if (err?.name === 'AbortError') return;
    }
    // Fallback download
    storyDownloadBtn.click();
  });

  storyClose.addEventListener('click', () => storyModal.classList.add('hidden'));
  storyModal.addEventListener('click', (e) => {
    if (e.target === storyModal) storyModal.classList.add('hidden');
  });

  // Floating @username plates setup & per-frame projection
  function buildHouseLabels(houses) {
    labelsLayer.innerHTML = '';
    labelEntries.length = 0;

    for (const h of houses) {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = `house-label tier-${h.tier}${h.isNewToday ? ' is-naya' : ''}`;
      el.textContent = `@${h.username}`;
      if (h.isNewToday) {
        const nayaTag = document.createElement('span');
        nayaTag.className = 'label-naya';
        nayaTag.textContent = 'NAYA';
        el.appendChild(nayaTag);
      }
      el.addEventListener('click', (e) => {
        e.stopPropagation();
        onSelectHouse(h);
      });
      labelsLayer.appendChild(el);
      labelEntries.push({
        house: h,
        el,
        worldPos: new THREE.Vector3(h.x, h.labelY, h.z),
      });
    }
  }

  const _proj = new THREE.Vector3();

  function updateHouseLabels(camera, width, height) {
    if (labelEntries.length === 0) return;

    const camPos = camera.position;
    for (let i = 0; i < labelEntries.length; i++) {
      const item = labelEntries[i];
      const maxDist = item.house.tier === 'burj' ? 160 : 88;
      const fadeStart = item.house.tier === 'burj' ? 125 : 64;
      const dist = camPos.distanceTo(item.worldPos);

      if (dist > maxDist) {
        item.el.style.opacity = '0';
        item.el.style.pointerEvents = 'none';
        continue;
      }

      _proj.copy(item.worldPos).project(camera);
      if (_proj.z > 1 || _proj.z < -1 || Math.abs(_proj.x) > 1.08 || Math.abs(_proj.y) > 1.08) {
        item.el.style.opacity = '0';
        item.el.style.pointerEvents = 'none';
        continue;
      }

      const sx = (_proj.x * 0.5 + 0.5) * width;
      const sy = (-_proj.y * 0.5 + 0.5) * height;
      const alpha = dist <= fadeStart ? 1 : Math.max(0, 1 - (dist - fadeStart) / (maxDist - fadeStart));

      item.el.style.opacity = alpha.toFixed(2);
      item.el.style.pointerEvents = alpha > 0.25 ? 'auto' : 'none';
      item.el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
    }
  }

  return {
    setHouseCount,
    setSoundMuted,
    showHouseCard,
    showNotFound,
    hideCards,
    closePopovers,
    focusSearchPrompt,
    setActiveModeUI,
    buildHouseLabels,
    updateHouseLabels,
  };
}
