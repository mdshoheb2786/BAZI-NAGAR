import * as THREE from '../lib/three.min.js';
import { generateStoryCardDataUrl } from './storyGenerator.js';
import { getTodayDateString } from './houseBuilder.js';

const INSTALL_DISMISSED_DATE_KEY = 'bazinagar_install_dismissed_date';
const PWA_INSTALLED_KEY = 'bazinagar_pwa_installed';
export const INSTALL_AUTO_PROMPT_DELAY_MS = 60000;

export function createUIController({
  onSearch,
  getSearchSuggestions,
  onSelectHouse,
  onHouseColor,
  onDriveNearHouse,
  onWalkNearHouse,
  onOverview,
  onToggleDayNight,
  onToggleWeather,
  onNavigateDest,
  onToggleMode,
  onExitVehicle,
  onShirtColor,
  onJoystick,
  onDriveInput,
  onHeliInput,
  onToggleSound,
  onUiClick,
  capture3DSnapshot,
  onClaimDailyBonus,
  onCoinPillClick,
  onGotoMetro,
  onBuyMetroTicket,
  onBoardMetro,
  onGotoNearestAtm,
  onAlightMetro,
  onAtmWithdraw,
  onDriveNearPlace,
  onWalkNearPlace,
  onReturnToHouse,
}) {
  const countPill = document.getElementById('count-pill');
  const houseCountEl = document.getElementById('house-count');
  const coinPill = document.getElementById('coin-pill');
  const coinBalanceEl = document.getElementById('coin-balance');
  const dailyBonusChip = document.getElementById('daily-bonus-chip');
  const cityToast = document.getElementById('city-toast');
  const cityToastText = document.getElementById('city-toast-text');
  const cityToastAction = document.getElementById('city-toast-action');
  const btnInstall = document.getElementById('btn-install');
  const btnSound = document.getElementById('btn-sound');
  const gharPaoBtn = document.getElementById('ghar-pao-btn');
  const gharPaoModal = document.getElementById('ghar-pao-modal');
  const gharPaoClose = document.getElementById('ghar-pao-close');

  const searchForm = document.getElementById('search-form');
  const searchWrap = searchForm;
  const searchInput = document.getElementById('search-input');
  const searchSuggestions = document.getElementById('search-suggestions');

  const btnPoora = document.getElementById('btn-poora');
  const btnDinRaat = document.getElementById('btn-dinraat');
  const btnWeather = document.getElementById('btn-weather');
  const btnKahan = document.getElementById('btn-kahan');
  const btnGhoomo = document.getElementById('btn-ghoomo');
  const btnGaadi = document.getElementById('btn-gaadi');
  const btnHeli = document.getElementById('btn-heli');
  const btnMetro = document.getElementById('btn-metro');

  const metroRideHud = document.getElementById('metro-ride-hud');
  const metroNextStationPill = document.getElementById('metro-next-station-pill');
  const btnMetroAlight = document.getElementById('btn-metro-alight');

  const metroStationCard = document.getElementById('metro-station-card');
  const metroStationClose = document.getElementById('metro-station-close');
  const msStationName = document.getElementById('ms-station-name');
  const msTrainStatus = document.getElementById('ms-train-status');
  const msTicketBadge = document.getElementById('ms-ticket-badge');
  const msAtmNudge = document.getElementById('ms-atm-nudge');
  const msAtmNudgeText = document.getElementById('ms-atm-nudge-text');
  const msGotoAtmBtn = document.getElementById('ms-goto-atm-btn');
  const msBuyTicketBtn = document.getElementById('ms-buy-ticket-btn');
  const msBoardBtn = document.getElementById('ms-board-btn');

  const placeCard = document.getElementById('place-card');
  const placeCardClose = document.getElementById('place-card-close');
  const pcBadge = document.getElementById('pc-badge');
  const pcTitle = document.getElementById('pc-title');
  const pcDesc = document.getElementById('pc-desc');
  const pcBoardText = document.getElementById('pc-board-text');
  const pcAnswerText = document.getElementById('pc-answer-text');
  const pcRevealBtn = document.getElementById('pc-reveal-btn');
  const pcDriveBtn = document.getElementById('pc-drive-btn');
  const pcWalkBtn = document.getElementById('pc-walk-btn');

  const atmModal = document.getElementById('atm-modal');
  const atmClose = document.getElementById('atm-close');
  const atmLocationLabel = document.getElementById('atm-location-label');
  const atmStageCard = document.getElementById('atm-stage-card');
  const atmDebitCard = document.getElementById('atm-debit-card');
  const atmStagePin = document.getElementById('atm-stage-pin');
  const atmPinDots = document.getElementById('atm-pin-dots');
  const atmKeypad = document.getElementById('atm-keypad');
  const atmStageWithdraw = document.getElementById('atm-stage-withdraw');
  const atmBalanceDisplay = document.getElementById('atm-balance-display');
  const atmWithdraw100 = document.getElementById('atm-withdraw-100');
  const atmWithdraw500 = document.getElementById('atm-withdraw-500');
  const atmNotesStage = document.getElementById('atm-notes-stage');
  const atmCashMsg = document.getElementById('atm-cash-msg');
  const atmDoneBtn = document.getElementById('atm-done-btn');

  const kahanMenu = document.getElementById('kahan-menu');
  const houseCard = document.getElementById('house-card');
  const houseCardClose = document.getElementById('house-card-close');
  const hcColorToggle = document.getElementById('hc-color-toggle');
  const hcColorSection = document.getElementById('hc-color-section');
  const hcHouseNo = document.getElementById('hc-house-no');
  const hcTier = document.getElementById('hc-tier');
  const hcNaya = document.getElementById('hc-naya');
  const hcUsername = document.getElementById('hc-username');
  const hcNeighbourhood = document.getElementById('hc-neighbourhood');
  const hcNudge = document.getElementById('hc-nudge');
  const hcNudgeText = document.getElementById('hc-nudge-text');
  const hcNudgeIg = document.getElementById('hc-nudge-ig');
  const houseColorDots = [...(document.querySelectorAll?.('.house-color-dot') || [])];
  const hcIgBtn = document.getElementById('hc-ig-btn');
  const storyBtn = document.getElementById('story-btn');
  const hcDriveBtn = document.getElementById('hc-drive-btn');
  const hcWalkBtn = document.getElementById('hc-walk-btn');

  const installCard = document.getElementById('install-card');
  const installClose = document.getElementById('install-close');
  const installLaterBtn = document.getElementById('install-later-btn');
  const installNowBtn = document.getElementById('install-now-btn');
  const installIosSteps = document.getElementById('install-ios-steps');
  const installBrowserHint = document.getElementById('install-browser-hint');

  const notFoundCard = document.getElementById('not-found-card');
  const notFoundClose = document.getElementById('not-found-close');

  const ghoomoControls = document.getElementById('ghoomo-controls');
  const gaadiControls = document.getElementById('gaadi-controls');
  const heliControls = document.getElementById('heli-controls');
  const btnGaadiExit = document.getElementById('btn-gaadi-exit');
  const btnHeliExit = document.getElementById('btn-heli-exit');
  const joystickBase = document.getElementById('joystick-base');
  const joystickKnob = document.getElementById('joystick-knob');

  const storyModal = document.getElementById('story-modal');
  const storyClose = document.getElementById('story-close');
  const storyPreviewImg = document.getElementById('story-preview-img');
  const storyShareBtn = document.getElementById('story-share-btn');
  const storyDownloadBtn = document.getElementById('story-download-btn');

  const labelsLayer = document.getElementById('labels-layer');

  let activeHouse = null;
  let activePlace = null;
  let activeStationId = null;
  let toastTimer = null;
  let toastActionHandler = null;
  let atmPinBuffer = '';
  let atmCardTimer = null;
  let lastStoryDataUrl = null;
  let deferredInstallPrompt = null;
  let installPromptTimer = null;
  const labelEntries = [];

  function getStorage() {
    try {
      return typeof localStorage !== 'undefined' ? localStorage : globalThis.localStorage || null;
    } catch {
      return null;
    }
  }

  function isStandaloneMode() {
    try {
      const win = typeof window !== 'undefined' ? window : globalThis;
      const nav = typeof navigator !== 'undefined' ? navigator : globalThis.navigator;
      return Boolean(win?.matchMedia?.('(display-mode: standalone)')?.matches || nav?.standalone === true);
    } catch {
      return false;
    }
  }

  function isIosDevice() {
    try {
      const nav = typeof navigator !== 'undefined' ? navigator : globalThis.navigator;
      const ua = String(nav?.userAgent || '');
      const platform = String(nav?.platform || '');
      const maxTouch = Number(nav?.maxTouchPoints || 0);
      return /iphone|ipad|ipod/i.test(ua) || (platform === 'MacIntel' && maxTouch > 1);
    } catch {
      return false;
    }
  }

  function isInstallDismissedToday() {
    const store = getStorage();
    if (!store) return false;
    try {
      return store.getItem(INSTALL_DISMISSED_DATE_KEY) === getTodayDateString();
    } catch {
      return false;
    }
  }

  function markInstallDismissedToday() {
    const store = getStorage();
    if (!store) return;
    try {
      store.setItem(INSTALL_DISMISSED_DATE_KEY, getTodayDateString());
    } catch {
      // Ignore private browsing storage error
    }
  }

  function markAppInstalled() {
    const store = getStorage();
    if (!store) return;
    try {
      store.setItem(PWA_INSTALLED_KEY, '1');
    } catch {
      // Ignore storage error
    }
  }

  function isAppInstalled() {
    if (isStandaloneMode()) return true;
    const store = getStorage();
    if (!store) return false;
    try {
      return store.getItem(PWA_INSTALLED_KEY) === '1';
    } catch {
      return false;
    }
  }

  function hideSearchSuggestions() {
    if (!searchSuggestions) return;
    searchSuggestions.classList.add('hidden');
    searchSuggestions.innerHTML = '';
    if (Array.isArray(searchSuggestions.children)) {
      searchSuggestions.children.length = 0;
    }
  }

  function renderSearchSuggestions(query) {
    if (!searchSuggestions) return [];
    const clean = String(query || '').trim().replace(/^@+/, '');
    if (!clean) {
      hideSearchSuggestions();
      return [];
    }
    const items = typeof getSearchSuggestions === 'function' ? getSearchSuggestions(clean, 20) : [];
    if (!items || items.length === 0) {
      hideSearchSuggestions();
      return [];
    }

    searchSuggestions.innerHTML = '';
    if (Array.isArray(searchSuggestions.children)) {
      searchSuggestions.children.length = 0;
    }

    for (let i = 0; i < items.length; i++) {
      const h = items[i];
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'suggestion-item';
      row.setAttribute?.('role', 'option');

      const top = document.createElement('div');
      top.className = 'suggestion-top';
      const userEl = document.createElement('strong');
      userEl.className = 'suggestion-username';
      userEl.textContent = `@${h.username}`;
      top.appendChild(userEl);

      if (h.isNewToday) {
        const nayaTag = document.createElement('span');
        nayaTag.className = 'label-naya';
        nayaTag.textContent = 'NAYA';
        top.appendChild(nayaTag);
      }

      const sub = document.createElement('div');
      sub.className = 'suggestion-sub';
      sub.textContent = `House No. ${h.plot} · ${h.tierLabel}`;

      row.appendChild(top);
      row.appendChild(sub);

      row.addEventListener('pointerdown', (e) => {
        e.preventDefault();
      });
      row.addEventListener('click', () => {
        hideSearchSuggestions();
        searchInput.value = h.username;
        document.body?.classList?.add('searched');
        searchInput.blur();
        onSelectHouse?.(h);
      });

      searchSuggestions.appendChild(row);
    }

    searchSuggestions.classList.remove('hidden');
    return items;
  }

  function clearInstallPromptTimer() {
    if (installPromptTimer) {
      clearTimeout(installPromptTimer);
      installPromptTimer = null;
    }
  }

  function hideInstallCard() {
    installCard?.classList?.add('hidden');
  }

  function showInstallCard({ force = false } = {}) {
    if (!installCard) return false;
    if (!force) {
      if (isAppInstalled() || isInstallDismissedToday()) return false;
      const busyModal =
        (houseCard && !houseCard.classList.contains('hidden')) ||
        (gharPaoModal && !gharPaoModal.classList.contains('hidden')) ||
        (storyModal && !storyModal.classList.contains('hidden')) ||
        (atmModal && !atmModal.classList.contains('hidden')) ||
        (metroStationCard && !metroStationCard.classList.contains('hidden')) ||
        (placeCard && !placeCard.classList.contains('hidden'));
      if (busyModal) return false;
    }

    clearInstallPromptTimer();
    closePopovers();
    hideSearchSuggestions();

    const showIos = isIosDevice() && !deferredInstallPrompt;
    installIosSteps?.classList?.toggle('hidden', !showIos);
    installBrowserHint?.classList?.add('hidden');
    installCard.classList.remove('hidden');
    return true;
  }

  function dismissInstallForToday() {
    clearInstallPromptTimer();
    markInstallDismissedToday();
    hideInstallCard();
  }

  function scheduleInstallPrompt(delayMs = INSTALL_AUTO_PROMPT_DELAY_MS) {
    clearInstallPromptTimer();
    if (isAppInstalled() || isInstallDismissedToday()) return null;
    const waitMs = Math.max(0, Number(delayMs) || INSTALL_AUTO_PROMPT_DELAY_MS);
    installPromptTimer = setTimeout(() => {
      installPromptTimer = null;
      showInstallCard({ force: false });
    }, waitMs);
    return installPromptTimer;
  }

  function handleBeforeInstallPrompt(event) {
    event?.preventDefault?.();
    deferredInstallPrompt = event || null;
  }

  function setHouseCount(count, newTodayCount = 0) {
    houseCountEl.textContent = String(count);
    countPill?.classList?.toggle('is-pulsing', newTodayCount > 0);
  }

  function setCoinBalance(balance, animate = false) {
    const val = String(Math.max(0, Math.floor(Number(balance) || 0)));
    if (coinBalanceEl) coinBalanceEl.textContent = val;
    if (atmBalanceDisplay) atmBalanceDisplay.textContent = `🪙 ${val}`;
    if (animate && coinPill) {
      coinPill.classList.remove('is-popping');
      void coinPill.offsetWidth;
      coinPill.classList.add('is-popping');
    }
  }

  function setDailyBonusVisible(visible) {
    dailyBonusChip?.classList?.toggle('hidden', !visible);
  }

  function hideToast() {
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    toastActionHandler = null;
    cityToast?.classList?.add('hidden');
    cityToastAction?.classList?.add('hidden');
  }

  function showToast(text, { actionLabel = '', onAction = null, durationMs = 4500 } = {}) {
    if (!cityToast || !cityToastText) return;
    if (toastTimer) {
      clearTimeout(toastTimer);
      toastTimer = null;
    }
    cityToastText.textContent = String(text || '');
    if (actionLabel && typeof onAction === 'function' && cityToastAction) {
      toastActionHandler = onAction;
      cityToastAction.textContent = actionLabel;
      cityToastAction.classList.remove('hidden');
    } else {
      toastActionHandler = null;
      cityToastAction?.classList?.add('hidden');
    }
    cityToast.classList.remove('hidden');
    if (durationMs > 0) {
      toastTimer = setTimeout(() => {
        hideToast();
      }, durationMs);
    }
  }

  function hideMetroStationCard() {
    metroStationCard?.classList?.add('hidden');
    msAtmNudge?.classList?.add('hidden');
    activeStationId = null;
  }

  function showMetroStationCard({
    station,
    etaSec = 0,
    isStopped = false,
    hasTicket = false,
    coins = 0,
    waitingForTrain = false,
    showNeedAtm = false,
  }) {
    if (!metroStationCard || !station) return;
    closePopovers();
    houseCard.classList.add('hidden');
    setColorPickerOpen(false);
    notFoundCard.classList.add('hidden');
    placeCard?.classList?.add('hidden');
    activeHouse = null;
    activePlace = null;
    activeStationId = station.id;

    if (msStationName) msStationName.textContent = `${station.nameHi} · ${station.nameEn}`;
    if (msTrainStatus) {
      if (waitingForTrain) {
        msTrainStatus.textContent = isStopped
          ? '🟢 Train aa gayi! Baith rahe hain...'
          : `⏳ Train ka intezaar (${etaSec}s me pahuchegi)`;
      } else {
        msTrainStatus.textContent = isStopped
          ? '🟢 Train platform par khadi hai (Darwaze khule hain)'
          : `🚇 Agli train ~${etaSec}s me aayegi`;
      }
    }
    if (msTicketBadge) {
      msTicketBadge.textContent = hasTicket ? '🎟️ Ticket: Active' : `🎟️ Ticket: 20 🪙 (Tumhare paas: ${coins} 🪙)`;
    }
    if (msBuyTicketBtn) {
      msBuyTicketBtn.classList.toggle('hidden', hasTicket);
    }
    if (msBoardBtn) {
      msBoardBtn.textContent = waitingForTrain ? '✖️ Intezaar radd karo' : '🚇 Metro me baitho';
    }
    if (msAtmNudge) {
      msAtmNudge.classList.toggle('hidden', !showNeedAtm);
      if (showNeedAtm && msAtmNudgeText) {
        msAtmNudgeText.textContent = 'Pehle ATM se paise nikalo! Metro ticket 20 🪙 ka hai.';
      }
    }

    metroStationCard.classList.remove('hidden');
  }

  function updateMetroRideHUD({ nextStationLabel = '', doorsOpen = false, alightArmed = false } = {}) {
    if (metroNextStationPill) {
      metroNextStationPill.textContent = `Agla station: ${nextStationLabel}`;
    }
    if (btnMetroAlight) {
      btnMetroAlight.classList.toggle('is-armed', Boolean(alightArmed));
      if (doorsOpen) {
        btnMetroAlight.textContent = '🚪 Abhi station par utro';
      } else if (alightArmed) {
        btnMetroAlight.textContent = '✅ Agle station par utrenge!';
      } else {
        btnMetroAlight.textContent = '🚪 Agle station par utro';
      }
    }
  }

  function hidePlaceCard() {
    placeCard?.classList?.add('hidden');
    activePlace = null;
  }

  function showPlaceCard(place) {
    if (!placeCard || !place) return;
    closePopovers();
    hideCards();
    activePlace = place;
    if (pcBadge) pcBadge.textContent = place.nameEn;
    if (pcTitle) pcTitle.textContent = `${place.nameHi} · ${place.nameEn}`;
    if (pcDesc) pcDesc.textContent = place.description || '';
    if (pcBoardText) pcBoardText.textContent = place.boardText || '';
    if (pcAnswerText) {
      pcAnswerText.textContent = place.answerText || '';
      pcAnswerText.classList.add('hidden');
    }
    if (pcRevealBtn) {
      pcRevealBtn.classList.toggle('hidden', !place.answerText);
    }
    placeCard.classList.remove('hidden');
  }

  function updateAtmPinDots() {
    if (!atmPinDots) return;
    const spans = atmPinDots.children || [];
    for (let i = 0; i < spans.length; i++) {
      spans[i]?.classList?.toggle('filled', i < atmPinBuffer.length);
    }
  }

  function setAtmStage(stage) {
    atmStageCard?.classList?.toggle('hidden', stage !== 'card');
    atmStagePin?.classList?.toggle('hidden', stage !== 'pin');
    atmStageWithdraw?.classList?.toggle('hidden', stage !== 'withdraw');
  }

  function spawnAtmNotesAnimation(amount) {
    if (!atmNotesStage) return;
    atmNotesStage.innerHTML = '';
    if (Array.isArray(atmNotesStage.children)) atmNotesStage.children.length = 0;
    const count = amount >= 500 ? 6 : 4;
    for (let i = 0; i < count; i++) {
      const note = document.createElement('span');
      note.className = 'atm-note-fly';
      note.textContent = i % 2 === 0 ? `💵 +${amount >= 500 ? 100 : 25}` : '🪙';
      if (note.style) {
        note.style.left = `${18 + (i * 62) / Math.max(1, count - 1)}%`;
        note.style.animationDelay = `${i * 0.08}s`;
      }
      atmNotesStage.appendChild(note);
    }
  }

  function openAtmModal({ label = 'Bazi Nagar ATM', balance = 0, skipCardAnim = false } = {}) {
    if (!atmModal) return;
    closePopovers();
    hideCards();
    if (atmCardTimer) {
      clearTimeout(atmCardTimer);
      atmCardTimer = null;
    }
    atmPinBuffer = '';
    updateAtmPinDots();
    if (atmLocationLabel) atmLocationLabel.textContent = label;
    setCoinBalance(balance, false);
    atmCashMsg?.classList?.add('hidden');
    if (atmNotesStage) {
      atmNotesStage.innerHTML = '';
      if (Array.isArray(atmNotesStage.children)) atmNotesStage.children.length = 0;
    }

    atmModal.classList.remove('hidden');
    if (skipCardAnim) {
      setAtmStage('pin');
      return;
    }

    setAtmStage('card');
    if (atmDebitCard) {
      atmDebitCard.classList.remove('is-inserting');
      void atmDebitCard.offsetWidth;
      atmDebitCard.classList.add('is-inserting');
    }
    atmCardTimer = setTimeout(() => {
      atmCardTimer = null;
      setAtmStage('pin');
    }, 880);
  }

  function closeAtmModal() {
    if (atmCardTimer) {
      clearTimeout(atmCardTimer);
      atmCardTimer = null;
    }
    atmModal?.classList?.add('hidden');
  }

  function closePopovers() {
    kahanMenu.classList.add('hidden');
    btnKahan.classList.remove('active');
    hideSearchSuggestions();
  }

  function setColorPickerOpen(open) {
    const isOpen = Boolean(open);
    hcColorSection?.classList?.toggle('hidden', !isOpen);
    hcColorToggle?.classList?.toggle('active', isOpen);
    hcColorToggle?.setAttribute?.('aria-expanded', String(isOpen));
  }

  function syncColorToggleAccent(hex) {
    if (!hcColorToggle) return;
    const clean = String(hex || '').trim().toUpperCase();
    hcColorToggle.classList?.toggle('has-custom', Boolean(clean));
    if (hcColorToggle.style) {
      hcColorToggle.style.borderColor = clean || '';
    }
  }

  function hideCards() {
    houseCard.classList.add('hidden');
    setColorPickerOpen(false);
    notFoundCard.classList.add('hidden');
    metroStationCard?.classList?.add('hidden');
    placeCard?.classList?.add('hidden');
    hideSearchSuggestions();
    activeHouse = null;
    activePlace = null;
    activeStationId = null;
    for (const entry of labelEntries) {
      entry.el.classList.remove('is-selected');
    }
  }

  function showHouseCard(house) {
    closePopovers();
    notFoundCard.classList.add('hidden');
    metroStationCard?.classList?.add('hidden');
    placeCard?.classList?.add('hidden');
    activePlace = null;
    activeStationId = null;
    activeHouse = house;
    setColorPickerOpen(false);
    hcHouseNo.textContent = `House No. ${house.plot}`;
    hcTier.textContent = house.tierLabel;
    hcNaya?.classList?.toggle('hidden', !house.isNewToday);
    hcUsername.textContent = `@${house.username}`;
    hcNeighbourhood.textContent = house.neighbourhoodName;
    if (hcIgBtn) {
      hcIgBtn.href = `https://www.instagram.com/${encodeURIComponent(house.username)}`;
    }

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

    const activeHex = String(house.customColor || '').toUpperCase();
    syncColorToggleAccent(activeHex);
    for (const dot of houseColorDots) {
      const dotHex = String(dot.dataset?.color || '').toUpperCase();
      dot.classList.toggle('active', dotHex === activeHex);
    }

    houseCard.classList.remove('hidden');

    for (const entry of labelEntries) {
      entry.el.classList.toggle('is-selected', entry.house === house);
    }
  }

  function syncSelectedHouse(house) {
    if (!house) return;
    if (houseCard && !houseCard.classList.contains('hidden')) {
      activeHouse = house;
    }
    for (const entry of labelEntries) {
      entry.el.classList.toggle('is-selected', entry.house === house);
    }
  }

  function showNotFound() {
    closePopovers();
    houseCard.classList.add('hidden');
    setColorPickerOpen(false);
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
    btnMetro?.classList?.toggle('active', mode === 'metro');
    btnDinRaat.classList.toggle('active', lighting === 'night');
    btnDinRaat.classList.toggle('is-evening', lighting === 'evening');
    document.body?.classList?.toggle('night', lighting === 'night');
    document.body?.classList?.toggle('heli-mode', mode === 'helicopter');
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
    metroRideHud?.classList?.toggle('hidden', mode !== 'metro');
    if (mode !== 'gaadi') {
      driveCtrl.reset();
    }
    if (mode !== 'helicopter') {
      heliCtrl.reset();
    }
  }

  // Iteration 14: exit button sirf rukne/hover par (main loop har frame batata hai)
  function setExitButtonsVisible({ gaadi = false, helicopter = false } = {}) {
    btnGaadiExit?.classList?.toggle('exit-hidden', !gaadi);
    btnHeliExit?.classList?.toggle('exit-hidden', !helicopter);
  }

  function setWeatherUI(weatherMode) {
    const isRain = weatherMode === 'rain';
    btnWeather?.classList?.toggle('is-rain', isRain);
    btnWeather?.setAttribute?.('aria-pressed', String(isRain));
    if (btnWeather) {
      btnWeather.title = isRain ? 'Mausam: Baarish' : 'Mausam: Dhoop';
      const wSvg = btnWeather.querySelector('svg');
      if (wSvg) {
        wSvg.innerHTML = isRain
          ? '<path d="M7 15.5a4 4 0 0 1-.4-7.98A5.5 5.5 0 0 1 17.3 9a3.5 3.5 0 0 1-.3 6.5H7z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M8.5 18.5l-1 2.5M12.5 18.5l-1 2.5M16.5 18.5l-1 2.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'
          : '<circle cx="12" cy="12" r="4.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M12 2.5v2M12 19.5v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2.5 12h2M19.5 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>';
      }
    }
    document.body?.classList?.toggle('rain', isRain);
  }

  // Header PWA install button & Install card events
  if (isStandaloneMode()) {
    btnInstall?.classList?.add('hidden');
  }

  btnInstall?.addEventListener('click', () => {
    onUiClick?.();
    showInstallCard({ force: true });
  });

  installClose?.addEventListener('click', () => {
    onUiClick?.();
    dismissInstallForToday();
  });

  installLaterBtn?.addEventListener('click', () => {
    onUiClick?.();
    dismissInstallForToday();
  });

  installNowBtn?.addEventListener('click', async () => {
    onUiClick?.();
    if (deferredInstallPrompt) {
      const promptEvent = deferredInstallPrompt;
      deferredInstallPrompt = null;
      try {
        await promptEvent.prompt();
        const choice = await promptEvent.userChoice;
        if (choice?.outcome === 'accepted') {
          markAppInstalled();
          hideInstallCard();
        }
      } catch {
        hideInstallCard();
      }
      return;
    }

    if (isIosDevice()) {
      installIosSteps?.classList?.remove('hidden');
      installBrowserHint?.classList?.add('hidden');
      return;
    }

    installIosSteps?.classList?.add('hidden');
    installBrowserHint?.classList?.remove('hidden');
  });

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', () => {
      deferredInstallPrompt = null;
      markAppInstalled();
      hideInstallCard();
      btnInstall?.classList?.add('hidden');
    });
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

  // Search form + instant live type-ahead suggestions
  searchInput.addEventListener('input', () => {
    notFoundCard.classList.add('hidden');
    kahanMenu.classList.add('hidden');
    btnKahan.classList.remove('active');
    renderSearchSuggestions(searchInput.value);
  });

  searchInput.addEventListener('focus', () => {
    if (searchInput.value.trim()) {
      renderSearchSuggestions(searchInput.value);
    }
  });

  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      hideSearchSuggestions();
      searchInput.blur();
    }
  });

  searchForm.addEventListener('submit', (e) => {
    e.preventDefault();
    onUiClick?.();
    const val = searchInput.value.trim();
    if (!val) {
      hideSearchSuggestions();
      focusSearchPrompt();
      return;
    }
    hideSearchSuggestions();
    document.body?.classList?.add('searched');
    searchInput.blur();
    onSearch(val);
  });

  hcDriveBtn?.addEventListener('click', () => {
    onUiClick?.();
    const house = activeHouse;
    if (!house) return;
    hideCards();
    onDriveNearHouse?.(house);
  });

  hcWalkBtn?.addEventListener('click', () => {
    onUiClick?.();
    const house = activeHouse;
    if (!house) return;
    hideCards();
    onWalkNearHouse?.(house);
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

  btnWeather?.addEventListener('click', () => {
    onUiClick?.();
    closePopovers();
    onToggleWeather?.();
  });

  btnKahan.addEventListener('click', () => {
    onUiClick?.();
    const willOpen = kahanMenu.classList.contains('hidden');
    if (willOpen) {
      houseCard.classList.add('hidden');
      setColorPickerOpen(false);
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
  btnGaadiExit?.addEventListener('click', () => {
    onUiClick?.();
    closePopovers();
    hideCards();
    if (onExitVehicle) onExitVehicle('gaadi');
    else onToggleMode('gaadi');
  });
  btnHeliExit?.addEventListener('click', () => {
    onUiClick?.();
    closePopovers();
    hideCards();
    if (onExitVehicle) onExitVehicle('helicopter');
    else onToggleMode('helicopter');
  });

  btnMetro?.addEventListener('click', () => {
    onUiClick?.();
    closePopovers();
    hideCards();
    onGotoMetro?.();
  });

  coinPill?.addEventListener('click', () => {
    onUiClick?.();
    onCoinPillClick?.();
  });

  dailyBonusChip?.addEventListener('click', () => {
    onClaimDailyBonus?.();
  });

  cityToastAction?.addEventListener('click', () => {
    onUiClick?.();
    const fn = toastActionHandler;
    hideToast();
    fn?.();
  });

  metroStationClose?.addEventListener('click', () => {
    onUiClick?.();
    hideMetroStationCard();
  });
  msBuyTicketBtn?.addEventListener('click', () => {
    onUiClick?.();
    onBuyMetroTicket?.(activeStationId);
  });
  msBoardBtn?.addEventListener('click', () => {
    onUiClick?.();
    onBoardMetro?.(activeStationId);
  });
  msGotoAtmBtn?.addEventListener('click', () => {
    onUiClick?.();
    hideMetroStationCard();
    onGotoNearestAtm?.(activeStationId);
  });
  btnMetroAlight?.addEventListener('click', () => {
    onUiClick?.();
    onAlightMetro?.();
  });

  placeCardClose?.addEventListener('click', () => {
    onUiClick?.();
    hidePlaceCard();
  });
  pcRevealBtn?.addEventListener('click', () => {
    onUiClick?.();
    pcAnswerText?.classList?.remove('hidden');
  });
  pcDriveBtn?.addEventListener('click', () => {
    onUiClick?.();
    const pl = activePlace;
    if (!pl) return;
    hidePlaceCard();
    onDriveNearPlace?.(pl);
  });
  pcWalkBtn?.addEventListener('click', () => {
    onUiClick?.();
    const pl = activePlace;
    if (!pl) return;
    hidePlaceCard();
    onWalkNearPlace?.(pl);
  });

  // ATM Interactive Modal Listeners
  atmClose?.addEventListener('click', () => {
    onUiClick?.();
    closeAtmModal();
  });
  atmDoneBtn?.addEventListener('click', () => {
    onUiClick?.();
    closeAtmModal();
  });
  atmModal?.addEventListener('click', (e) => {
    if (e.target === atmModal) closeAtmModal();
  });

  function handleAtmPinKey(key) {
    if (key === 'clear') {
      atmPinBuffer = atmPinBuffer.slice(0, -1);
      updateAtmPinDots();
      return;
    }
    if (key === 'ok') {
      if (atmPinBuffer.length === 4) {
        setAtmStage('withdraw');
      }
      return;
    }
    if (/^\d$/.test(key) && atmPinBuffer.length < 4) {
      atmPinBuffer += key;
      updateAtmPinDots();
      if (atmPinBuffer.length === 4) {
        setTimeout(() => {
          if (atmPinBuffer.length === 4 && atmModal && !atmModal.classList.contains('hidden')) {
            setAtmStage('withdraw');
          }
        }, 180);
      }
    }
  }

  atmKeypad?.addEventListener('click', (e) => {
    const keyBtn = e.target?.closest ? e.target.closest('.atm-key') : e.target;
    const key = keyBtn?.dataset?.key;
    if (!key) return;
    onUiClick?.();
    handleAtmPinKey(key);
  });

  function handleAtmCashPress(amount) {
    const pin = atmPinBuffer.length === 4 ? atmPinBuffer : '1234';
    const res = onAtmWithdraw?.(amount, pin);
    if (res && res.ok) {
      setCoinBalance(res.balance, true);
      spawnAtmNotesAnimation(amount);
      if (atmCashMsg) {
        atmCashMsg.textContent = `✅ +${amount} 🪙 Sikke mil gaye! Balance: ${res.balance} 🪙`;
        atmCashMsg.classList.remove('hidden');
      }
    }
  }

  atmWithdraw100?.addEventListener('click', () => handleAtmCashPress(100));
  atmWithdraw500?.addEventListener('click', () => handleAtmCashPress(500));

  // House colour picker toggle & swatches ("Apna ghar sajao")
  hcColorToggle?.addEventListener('click', () => {
    onUiClick?.();
    if (!hcColorSection) return;
    const isHidden = hcColorSection.classList.contains('hidden');
    setColorPickerOpen(isHidden);
  });

  for (const dot of houseColorDots) {
    dot.addEventListener('click', () => {
      onUiClick?.();
      if (!activeHouse) return;
      const chosenHex = dot.dataset?.color || '';
      const chosenUpper = chosenHex.toUpperCase();
      for (const d of houseColorDots) {
        d.classList.toggle('active', String(d.dataset?.color || '').toUpperCase() === chosenUpper);
      }
      syncColorToggleAccent(chosenUpper);
      onHouseColor?.(activeHouse, chosenHex);
    });
  }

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
    onUiClick?.();
    if (!lastStoryDataUrl) return;
    try {
      const resp = await fetch(lastStoryDataUrl);
      const blob = await resp.blob();
      const file = new File([blob], `bazi-nagar-${activeHouse?.username || 'ghar'}.png`, { type: 'image/png' });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: 'Mera ghar Bazi Nagar me hai!',
          text: 'Mera ghar Bazi Nagar me hai! @_dimagbazi',
        });
        return;
      }
    } catch (err) {
      if (err?.name === 'AbortError') return;
    }
    // Fallback download
    storyDownloadBtn.click();
  });

  function closeStoryModal() {
    if (storyModal.classList.contains('hidden')) return;
    storyModal.classList.add('hidden');
    if (activeHouse) {
      onReturnToHouse?.(activeHouse);
    }
  }

  storyClose.addEventListener('click', () => {
    onUiClick?.();
    closeStoryModal();
  });
  storyModal.addEventListener('click', (e) => {
    if (e.target === storyModal) closeStoryModal();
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
      const maxDist = item.house.tier === 'burj' ? 130 : 88;
      const fadeStart = item.house.tier === 'burj' ? 98 : 64;
      const dist = camPos.distanceTo(item.worldPos);

      if (dist > maxDist) {
        item.el.style.opacity = '0';
        item.el.style.pointerEvents = 'none';
        continue;
      }

      const labelReveal = item.house.labelReveal ?? 1;
      if (labelReveal <= 0.01) {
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
      const baseAlpha = dist <= fadeStart ? 1 : Math.max(0, 1 - (dist - fadeStart) / (maxDist - fadeStart));
      const alpha = baseAlpha * labelReveal;

      item.el.style.opacity = alpha.toFixed(2);
      item.el.style.pointerEvents = alpha > 0.25 ? 'auto' : 'none';
      item.el.style.transform = `translate3d(${sx.toFixed(1)}px, ${sy.toFixed(1)}px, 0) translate(-50%, -100%)`;
    }
  }

  return {
    setHouseCount,
    setCoinBalance,
    setDailyBonusVisible,
    showToast,
    hideToast,
    showMetroStationCard,
    hideMetroStationCard,
    getActiveStationId: () => activeStationId,
    updateMetroRideHUD,
    showPlaceCard,
    hidePlaceCard,
    openAtmModal,
    closeAtmModal,
    handleAtmPinKey,
    setSoundMuted,
    showHouseCard,
    syncSelectedHouse,
    showNotFound,
    hideCards,
    closePopovers,
    focusSearchPrompt,
    setActiveModeUI,
    setExitButtonsVisible,
    setWeatherUI,
    buildHouseLabels,
    updateHouseLabels,
    updateSearchSuggestions: renderSearchSuggestions,
    hideSearchSuggestions,
    showInstallCard,
    hideInstallCard,
    scheduleInstallPrompt,
    handleBeforeInstallPrompt,
    isInstallDismissedToday,
  };
}
