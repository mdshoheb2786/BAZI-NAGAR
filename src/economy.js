// Pure localStorage-backed in-game coin & metro ticket economy for Bazi Nagar (no server).

export const METRO_TICKET_PRICE = 20;
export const DAILY_VISIT_BONUS = 50;
export const FIND_HOUSE_BONUS = 20;
export const KHAZANA_BONUS = 50;
export const ATM_WITHDRAW_AMOUNTS = [100, 500];

const COINS_KEY = 'bazinagar_coins';
const TICKET_KEY = 'bazinagar_metro_ticket';
const DAILY_BONUS_DATE_KEY = 'bazinagar_daily_bonus_date';
const HOUSE_BONUS_DATE_KEY = 'bazinagar_house_bonus_date';
const KHAZANA_DATE_KEY = 'bazinagar_khazana_date';

function getTodayFallback() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function createEconomyManager(options = {}) {
  const getTodayDateString =
    typeof options.getTodayDateString === 'function' ? options.getTodayDateString : getTodayFallback;

  function resolveStorage() {
    if (options.storage) return options.storage;
    try {
      return typeof localStorage !== 'undefined' ? localStorage : globalThis.localStorage || null;
    } catch {
      return null;
    }
  }

  let balance = 0;
  let ticketActive = false;
  let dailyBonusDate = '';
  let houseBonusDate = '';
  let khazanaDate = '';

  function load() {
    const store = resolveStorage();
    if (!store) return;
    try {
      const rawCoins = Number(store.getItem(COINS_KEY));
      balance = Number.isFinite(rawCoins) && rawCoins >= 0 ? Math.floor(rawCoins) : 0;
      ticketActive = store.getItem(TICKET_KEY) === '1';
      dailyBonusDate = String(store.getItem(DAILY_BONUS_DATE_KEY) || '');
      houseBonusDate = String(store.getItem(HOUSE_BONUS_DATE_KEY) || '');
      khazanaDate = String(store.getItem(KHAZANA_DATE_KEY) || '');
    } catch {
      // Ignore storage access errors in private browsing
    }
  }

  function save() {
    const store = resolveStorage();
    if (!store) return;
    try {
      store.setItem(COINS_KEY, String(balance));
      store.setItem(TICKET_KEY, ticketActive ? '1' : '0');
      if (dailyBonusDate) store.setItem(DAILY_BONUS_DATE_KEY, dailyBonusDate);
      if (houseBonusDate) store.setItem(HOUSE_BONUS_DATE_KEY, houseBonusDate);
      if (khazanaDate) store.setItem(KHAZANA_DATE_KEY, khazanaDate);
    } catch {
      // Ignore storage quota errors
    }
  }

  load();

  function canClaimDailyBonus(todayStr = getTodayDateString()) {
    return dailyBonusDate !== todayStr;
  }

  function claimDailyBonus(todayStr = getTodayDateString()) {
    if (dailyBonusDate === todayStr) {
      return { claimed: false, amount: 0, balance };
    }
    dailyBonusDate = todayStr;
    balance += DAILY_VISIT_BONUS;
    save();
    return { claimed: true, amount: DAILY_VISIT_BONUS, balance };
  }

  function canClaimHouseBonus(todayStr = getTodayDateString()) {
    return houseBonusDate !== todayStr;
  }

  function awardHouseFoundBonus(username, todayStr = getTodayDateString()) {
    if (!username || houseBonusDate === todayStr) {
      return { awarded: false, amount: 0, balance };
    }
    houseBonusDate = todayStr;
    balance += FIND_HOUSE_BONUS;
    save();
    return { awarded: true, amount: FIND_HOUSE_BONUS, balance, username };
  }

  function canClaimKhazana(todayStr = getTodayDateString()) {
    return khazanaDate !== todayStr;
  }

  function claimKhazana(todayStr = getTodayDateString()) {
    if (khazanaDate === todayStr) {
      return { claimed: false, amount: 0, balance };
    }
    khazanaDate = todayStr;
    balance += KHAZANA_BONUS;
    save();
    return { claimed: true, amount: KHAZANA_BONUS, balance };
  }

  function withdrawFromAtm(amount, pinInput) {
    const pin = String(pinInput ?? '').trim();
    if (!/^\d{4}$/.test(pin)) {
      return { ok: false, reason: 'INVALID_PIN', balance };
    }
    const amt = Math.floor(Number(amount));
    if (!ATM_WITHDRAW_AMOUNTS.includes(amt)) {
      return { ok: false, reason: 'INVALID_AMOUNT', balance };
    }
    balance += amt;
    save();
    return { ok: true, amount: amt, balance };
  }

  function buyMetroTicket(price = METRO_TICKET_PRICE) {
    if (ticketActive) {
      return { ok: true, alreadyHasTicket: true, spent: 0, balance };
    }
    if (balance < price) {
      return { ok: false, reason: 'NO_COINS', needed: price, balance };
    }
    balance -= price;
    ticketActive = true;
    save();
    return { ok: true, alreadyHasTicket: false, spent: price, balance };
  }

  function consumeMetroTicket() {
    if (!ticketActive) return false;
    ticketActive = false;
    save();
    return true;
  }

  return {
    getBalance: () => balance,
    hasMetroTicket: () => ticketActive,
    canClaimDailyBonus,
    claimDailyBonus,
    canClaimHouseBonus,
    awardHouseFoundBonus,
    canClaimKhazana,
    claimKhazana,
    withdrawFromAtm,
    buyMetroTicket,
    consumeMetroTicket,
    reload: load,
  };
}
