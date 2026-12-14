// Pure logic for Bazi Nagar Owner Admin: PIN hashing/verification, input parsing,
// plot assignment, tier-upgrade merging, and preview generation.

// ============================================================================
// OWNER PIN HASH (SHA-256 hex digest of the 12-digit numeric PIN)
// To change the PIN: replace ADMIN_PIN_HASH with the SHA-256 hex digest of
// your new 12-digit PIN. Never store the plain PIN in source code.
// ============================================================================
export const ADMIN_PIN_HASH =
  '3aa5f51fb840c24753f796300d22e84cc07ca2ea37a3851d8d0b24421570cd55';

export const TIER_RANK = {
  ghar: 1,
  bangla: 2,
  burj: 3,
};

export const TIER_LABELS = {
  ghar: 'Ghar',
  bangla: 'Bangla',
  burj: 'Burj Khalifa',
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const PIN_RE = /^\d{12}$/;

const HEADER_USER_TOKENS = new Set([
  'username',
  'user',
  'handle',
  'name',
  'insta',
  'instagram',
  'insta_username',
  'instagram_username',
]);

const HEADER_TIER_TOKENS = new Set([
  'level',
  'tier',
  'type',
  'house',
  'house_type',
  'ghar_type',
  'plan',
]);

export function getTodayDateString(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export async function sha256Hex(text) {
  if (!globalThis.crypto?.subtle) {
    throw new Error('Web Crypto SubtleCrypto is required for PIN verification.');
  }
  const bytes = new TextEncoder().encode(String(text));
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function verifyAdminPin(pinInput, expectedHash = ADMIN_PIN_HASH) {
  const pin = String(pinInput ?? '').trim();
  if (!PIN_RE.test(pin)) {
    return { ok: false, validFormat: false };
  }
  const digest = await sha256Hex(pin);
  return {
    ok: digest === String(expectedHash).toLowerCase(),
    validFormat: true,
  };
}

function stripQuotes(value) {
  const s = String(value ?? '').trim();
  if (s.length >= 2 && ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'")))) {
    return s.slice(1, -1).trim();
  }
  return s;
}

export function normalizeUsername(raw) {
  let s = stripQuotes(raw);
  if (!s) return '';

  // Support pasting an Instagram profile URL gracefully
  const igUrlMatch = s.match(/^(?:https?:\/\/)?(?:www\.)?instagram\.com\/([A-Za-z0-9._]+)\/?(?:\?.*)?$/i);
  if (igUrlMatch) {
    s = igUrlMatch[1];
  }

  s = s.replace(/^@+/, '').trim();
  if (!s || /\s/.test(s)) return '';
  return s;
}

export function normalizeTier(raw, fallback = 'ghar') {
  const cleanFallback = fallback === 'bangla' || fallback === 'burj' ? fallback : 'ghar';
  const token = stripQuotes(raw).toLowerCase().replace(/[\s_-]+/g, '');
  if (!token) return cleanFallback;
  if (token === 'ghar' || token === 'house' || token === '1') return 'ghar';
  if (token === 'bangla' || token === 'bungalow' || token === 'villa' || token === '2') return 'bangla';
  if (token === 'burj' || token === 'burjkhalifa' || token === 'tower' || token === 'skyscraper' || token === '3') {
    return 'burj';
  }
  return cleanFallback;
}

function isRecognizedTierToken(raw) {
  const token = stripQuotes(raw).toLowerCase().replace(/[\s_-]+/g, '');
  return (
    token === 'ghar' ||
    token === 'house' ||
    token === '1' ||
    token === 'bangla' ||
    token === 'bungalow' ||
    token === 'villa' ||
    token === '2' ||
    token === 'burj' ||
    token === 'burjkhalifa' ||
    token === 'tower' ||
    token === 'skyscraper' ||
    token === '3'
  );
}

export function parseExistingResidents(rawInput) {
  let data = rawInput;
  if (typeof rawInput === 'string') {
    const trimmed = rawInput.replace(/^\uFEFF/, '').trim();
    if (!trimmed) return [];
    data = JSON.parse(trimmed);
  }
  const list = Array.isArray(data) ? data : Array.isArray(data?.residents) ? data.residents : [];

  const cleaned = [];
  const byLower = new Map();
  const usedPlots = new Set();

  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    if (!item || typeof item !== 'object') continue;
    const username = normalizeUsername(item.username ?? item.user ?? item.handle ?? item.name);
    if (!username) continue;

    const tier = normalizeTier(item.tier ?? item.level ?? 'ghar', 'ghar');
    const rawDate = typeof item.date === 'string' ? item.date.trim() : '';
    const date = DATE_RE.test(rawDate) ? rawDate : null;
    const key = username.toLowerCase();

    const existing = byLower.get(key);
    if (existing) {
      if (TIER_RANK[tier] > TIER_RANK[existing.tier]) {
        existing.tier = tier;
      }
      continue;
    }

    let plot = Number.isFinite(Number(item.plot)) && Number(item.plot) >= 1 ? Math.floor(Number(item.plot)) : 1;
    while (usedPlots.has(plot)) plot++;
    usedPlots.add(plot);

    const record = date ? { username, tier, plot, date } : { username, tier, plot };
    byLower.set(key, record);
    cleaned.push(record);
  }

  return cleaned.sort((a, b) => a.plot - b.plot);
}

function splitCsvLine(line) {
  const cols = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (!inQuotes && (ch === ',' || ch === ';' || ch === '\t')) {
      cols.push(current.trim());
      current = '';
      continue;
    }
    current += ch;
  }
  cols.push(current.trim());
  return cols;
}

export function parseResidentsInput(rawText, defaultTier = 'ghar') {
  const fallbackTier = normalizeTier(defaultTier, 'ghar');
  const cleanText = String(rawText ?? '').replace(/^\uFEFF/, '').trim();
  if (!cleanText) {
    return { entries: [], format: 'text', invalidCount: 0 };
  }

  // Try JSON input first if text begins like JSON array or object
  if (cleanText.startsWith('[') || cleanText.startsWith('{')) {
    try {
      const parsed = JSON.parse(cleanText);
      const arr = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.residents) ? parsed.residents : null;
      if (arr) {
        const entries = [];
        let invalidCount = 0;
        for (const item of arr) {
          if (typeof item === 'string') {
            const username = normalizeUsername(item);
            if (!username) {
              invalidCount++;
              continue;
            }
            entries.push({ username, tier: fallbackTier, explicitTier: false, date: null });
          } else if (item && typeof item === 'object') {
            const username = normalizeUsername(item.username ?? item.user ?? item.handle ?? item.name);
            if (!username) {
              invalidCount++;
              continue;
            }
            const rawLevel = item.tier ?? item.level ?? item.house ?? item.type;
            const explicitTier = rawLevel !== undefined && rawLevel !== null && String(rawLevel).trim() !== '';
            const tier = normalizeTier(rawLevel, fallbackTier);
            const rawDate = typeof item.date === 'string' ? item.date.trim() : '';
            const date = DATE_RE.test(rawDate) ? rawDate : null;
            entries.push({ username, tier, explicitTier, date });
          } else {
            invalidCount++;
          }
        }
        return { entries, format: 'json', invalidCount };
      }
    } catch {
      // Fall through to line-by-line parsing if malformed JSON
    }
  }

  const lines = cleanText.split(/\r?\n/);
  const entries = [];
  let invalidCount = 0;
  let checkedHeader = false;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || line.startsWith('//')) continue;

    let cols = splitCsvLine(line);
    if (cols.length === 1 && /\s+/.test(cols[0])) {
      const parts = cols[0].split(/\s+/);
      if (parts.length >= 2) {
        const tail = parts.slice(1).join(' ');
        if (isRecognizedTierToken(tail) || HEADER_TIER_TOKENS.has(tail.toLowerCase())) {
          cols = [parts[0], tail];
        }
      }
    }

    const col0 = stripQuotes(cols[0] ?? '');
    const col1 = stripQuotes(cols[1] ?? '');

    if (!checkedHeader) {
      checkedHeader = true;
      const c0Lower = col0.toLowerCase();
      const c1Lower = col1.toLowerCase();
      if (HEADER_USER_TOKENS.has(c0Lower) && (!c1Lower || HEADER_TIER_TOKENS.has(c1Lower))) {
        continue;
      }
    }

    const username = normalizeUsername(col0);
    if (!username) {
      invalidCount++;
      continue;
    }

    const explicitTier = Boolean(col1);
    const tier = explicitTier ? normalizeTier(col1, fallbackTier) : fallbackTier;
    const rawDate = stripQuotes(cols[2] ?? '');
    const date = DATE_RE.test(rawDate) ? rawDate : null;

    entries.push({ username, tier, explicitTier, date });
  }

  return { entries, format: 'text', invalidCount };
}

export function computeMergePreview(existingResidents, incomingEntries, options = {}) {
  const { todayDate = getTodayDateString(), stampDate = true } = options;

  const baseList = parseExistingResidents(existingResidents);
  const mergedMap = new Map();
  const usedPlots = new Set();
  const merged = [];

  for (const r of baseList) {
    const clone = { ...r };
    merged.push(clone);
    mergedMap.set(clone.username.toLowerCase(), clone);
    usedPlots.add(clone.plot);
  }

  let nextPlotCandidate = 1;
  function allocateNextPlot() {
    while (usedPlots.has(nextPlotCandidate)) {
      nextPlotCandidate++;
    }
    usedPlots.add(nextPlotCandidate);
    return nextPlotCandidate;
  }

  const existingKeys = new Set(mergedMap.keys());
  const upgradedExistingKeys = new Set();
  const previewRows = [];

  let newCount = 0;
  let upgradeCount = 0;
  let duplicateCount = 0;

  for (let i = 0; i < incomingEntries.length; i++) {
    const entry = incomingEntries[i];
    const cleanName = normalizeUsername(entry?.username);
    if (!cleanName) continue;

    const requestedTier = normalizeTier(entry.tier, 'ghar');
    const key = cleanName.toLowerCase();
    const current = mergedMap.get(key);

    if (!current) {
      const plot = allocateNextPlot();
      const record = {
        username: cleanName,
        tier: requestedTier,
        plot,
      };
      const dateToUse = entry.date && DATE_RE.test(entry.date) ? entry.date : stampDate && DATE_RE.test(todayDate) ? todayDate : null;
      if (dateToUse) record.date = dateToUse;

      merged.push(record);
      mergedMap.set(key, record);
      newCount++;

      previewRows.push({
        rowIndex: i + 1,
        username: record.username,
        requestedTier,
        existingTier: null,
        finalTier: requestedTier,
        plot,
        status: 'new',
        reason: `Naya ghar (Plot #${plot})`,
      });
      continue;
    }

    const isFromExisting = existingKeys.has(key);
    const prevTier = current.tier;

    if (TIER_RANK[requestedTier] > TIER_RANK[prevTier]) {
      current.tier = requestedTier;

      if (isFromExisting && !upgradedExistingKeys.has(key)) {
        upgradedExistingKeys.add(key);
        upgradeCount++;
        previewRows.push({
          rowIndex: i + 1,
          username: current.username,
          requestedTier,
          existingTier: prevTier,
          finalTier: requestedTier,
          plot: current.plot,
          status: 'upgrade',
          reason: `Upgrade: ${TIER_LABELS[prevTier]} → ${TIER_LABELS[requestedTier]} (Plot #${current.plot} same)`,
        });
      } else {
        duplicateCount++;
        previewRows.push({
          rowIndex: i + 1,
          username: current.username,
          requestedTier,
          existingTier: prevTier,
          finalTier: requestedTier,
          plot: current.plot,
          status: 'duplicate',
          reason: `Same list me dobara — level ${TIER_LABELS[requestedTier]} rakha (Plot #${current.plot})`,
        });
      }
      continue;
    }

    duplicateCount++;
    previewRows.push({
      rowIndex: i + 1,
      username: current.username,
      requestedTier,
      existingTier: prevTier,
      finalTier: current.tier,
      plot: current.plot,
      status: 'duplicate',
      reason:
        TIER_RANK[requestedTier] < TIER_RANK[prevTier]
          ? `Pehle se upar tier (${TIER_LABELS[prevTier]}) hai — skip`
          : `Pehle se list me (${TIER_LABELS[prevTier]}, Plot #${current.plot}) — skip`,
    });
  }

  merged.sort((a, b) => a.plot - b.plot);

  return {
    mergedResidents: merged,
    previewRows,
    summary: {
      existingCount: baseList.length,
      newCount,
      upgradeCount,
      duplicateCount,
      totalCountAfter: merged.length,
    },
  };
}

// ============================================================================
// OPTIONAL DIRECT GITHUB PUBLISH HELPERS (Token lives only in user's browser)
// ============================================================================
export function parseGitHubRepoSlug(input) {
  let s = String(input ?? '').trim();
  if (!s) return null;
  s = s.replace(/^https?:\/\/(?:www\.)?github\.com\//i, '').replace(/\.git$/i, '').replace(/^\/+|\/+$/g, '');
  const parts = s.split('/').filter(Boolean);
  if (parts.length < 2) return null;
  const owner = parts[0];
  const repo = parts[1];
  if (!/^[A-Za-z0-9_.-]+$/.test(owner) || !/^[A-Za-z0-9_.-]+$/.test(repo)) return null;
  return { owner, repo, slug: `${owner}/${repo}` };
}

export function buildRawResidentsUrl({ repo, branch = 'main', path = 'residents.json' }) {
  const parsed = parseGitHubRepoSlug(repo);
  if (!parsed) return '';
  const cleanBranch = String(branch || 'main').trim() || 'main';
  const cleanPath = String(path || 'residents.json').trim().replace(/^\/+/, '') || 'residents.json';
  return `https://raw.githubusercontent.com/${parsed.owner}/${parsed.repo}/${encodeURIComponent(cleanBranch)}/${cleanPath}`;
}

export function encodeBase64Utf8(text) {
  const bytes = new TextEncoder().encode(String(text ?? ''));
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

export async function publishResidentsToGitHub({
  repo,
  branch = 'main',
  path = 'residents.json',
  token,
  contentText,
  message = 'Update residents.json via Bazi Nagar Admin',
  fetchImpl = globalThis.fetch,
}) {
  const parsedRepo = parseGitHubRepoSlug(repo);
  if (!parsedRepo) {
    throw new Error('GitHub repo sahi format me likho (jaise: username/bazi-nagar).');
  }
  const cleanToken = String(token ?? '').trim();
  if (!cleanToken) {
    throw new Error('Pehle apna GitHub token paste karo.');
  }
  if (typeof fetchImpl !== 'function') {
    throw new Error('Network fetch available nahi hai.');
  }

  const cleanBranch = String(branch || 'main').trim() || 'main';
  const cleanPath = String(path || 'residents.json').trim().replace(/^\/+/, '') || 'residents.json';
  const encodedPath = cleanPath
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');
  const baseUrl = `https://api.github.com/repos/${encodeURIComponent(parsedRepo.owner)}/${encodeURIComponent(parsedRepo.repo)}/contents/${encodedPath}`;
  const headers = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${cleanToken}`,
    'X-GitHub-Api-Version': '2022-11-28',
  };

  let currentSha = null;
  const getRes = await fetchImpl(`${baseUrl}?ref=${encodeURIComponent(cleanBranch)}`, {
    method: 'GET',
    headers,
  });

  if (getRes.ok) {
    const meta = await getRes.json();
    if (meta && typeof meta.sha === 'string') {
      currentSha = meta.sha;
    }
  } else if (getRes.status === 401 || getRes.status === 403) {
    throw new Error('GitHub token galat hai ya repo write permission nahi hai.');
  } else if (getRes.status !== 404) {
    throw new Error(`GitHub se file check nahi ho payi (HTTP ${getRes.status}).`);
  }

  const putBody = {
    message,
    content: encodeBase64Utf8(contentText),
    branch: cleanBranch,
    ...(currentSha ? { sha: currentSha } : {}),
  };

  const putRes = await fetchImpl(baseUrl, {
    method: 'PUT',
    headers: {
      ...headers,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(putBody),
  });

  if (!putRes.ok) {
    if (putRes.status === 401 || putRes.status === 403) {
      throw new Error('Token ko "Contents: Read and write" permission chahiye.');
    }
    if (putRes.status === 404) {
      throw new Error('Repo ya branch nahi mila — owner/repo aur branch check karo.');
    }
    if (putRes.status === 409) {
      throw new Error('GitHub par conflict aaya — Reload dabakar dubara try karo.');
    }
    let detail = '';
    try {
      const errJson = await putRes.json();
      if (errJson?.message) detail = `: ${errJson.message}`;
    } catch {
      // Ignore error body parse failure
    }
    throw new Error(`Publish fail hua (HTTP ${putRes.status})${detail}`);
  }

  const out = await putRes.json();
  return {
    ok: true,
    commitUrl: out?.commit?.html_url || '',
    htmlUrl: out?.content?.html_url || '',
    rawUrl: buildRawResidentsUrl({ repo: parsedRepo.slug, branch: cleanBranch, path: cleanPath }),
  };
}
