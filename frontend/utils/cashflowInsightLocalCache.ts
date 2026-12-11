import type { CashflowInsightResponse } from '../services/cashflowInsightService';

const INSIGHT_CACHE_TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14 days

type CachedWrapper = {
  data: CashflowInsightResponse;
  expiresAt: number;
  cachedAt: number;
};

function isCashflowInsightResponse(x: any): x is CashflowInsightResponse {
  return Boolean(x && typeof x === 'object' && typeof x.text === 'string' && x.meta && typeof x.meta.generatedAt === 'string');
}

function parseCached(raw: string): CachedWrapper | null {
  try {
    const parsed = JSON.parse(raw);

    // New format: { data, expiresAt, cachedAt }
    if (parsed && typeof parsed === 'object' && parsed.data && typeof parsed.expiresAt === 'number') {
      if (isCashflowInsightResponse(parsed.data)) {
        return {
          data: parsed.data,
          expiresAt: parsed.expiresAt,
          cachedAt: typeof parsed.cachedAt === 'number' ? parsed.cachedAt : Date.now()
        };
      }
      return null;
    }

    // Backward-compat: old format stored the response directly.
    if (isCashflowInsightResponse(parsed)) {
      const generatedAtMs = Date.parse(parsed.meta.generatedAt);
      if (!Number.isFinite(generatedAtMs)) return null;
      return {
        data: parsed,
        cachedAt: generatedAtMs,
        expiresAt: generatedAtMs + INSIGHT_CACHE_TTL_MS
      };
    }

    return null;
  } catch {
    return null;
  }
}

export function getCashflowInsightCooldownKey(storageKey: string) {
  return `${storageKey}:cooldownUntil`;
}

export function readCashflowInsightFromStorage(storageKey: string): CashflowInsightResponse | null {
  try {
    const raw = localStorage.getItem(storageKey);
    if (!raw) return null;
    const cached = parseCached(raw);
    if (!cached) {
      localStorage.removeItem(storageKey);
      return null;
    }
    if (cached.expiresAt <= Date.now()) {
      localStorage.removeItem(storageKey);
      return null;
    }
    return cached.data;
  } catch {
    return null;
  }
}

export function writeCashflowInsightToStorage(storageKey: string, data: CashflowInsightResponse) {
  try {
    const now = Date.now();
    const wrapper: CachedWrapper = {
      data,
      cachedAt: now,
      expiresAt: now + INSIGHT_CACHE_TTL_MS
    };
    localStorage.setItem(storageKey, JSON.stringify(wrapper));
  } catch {
    // ignore
  }
}

export function removeCashflowInsightFromStorage(storageKey: string) {
  try {
    localStorage.removeItem(storageKey);
  } catch {
    // ignore
  }
}

export function isInCooldown(cooldownKey: string) {
  try {
    const cooldownUntilRaw = localStorage.getItem(cooldownKey);
    const cooldownUntil = cooldownUntilRaw ? Number(cooldownUntilRaw) : 0;
    return Boolean(cooldownUntil && Date.now() < cooldownUntil);
  } catch {
    return false;
  }
}

export function getCooldownRemainingMs(cooldownKey: string, now: number = Date.now()) {
  try {
    const cooldownUntilRaw = localStorage.getItem(cooldownKey);
    const cooldownUntil = cooldownUntilRaw ? Number(cooldownUntilRaw) : 0;
    if (!cooldownUntil) return 0;
    return Math.max(0, cooldownUntil - now);
  } catch {
    return 0;
  }
}

export function setCooldown(cooldownKey: string, durationMs: number) {
  try {
    localStorage.setItem(cooldownKey, String(Date.now() + durationMs));
  } catch {
    // ignore
  }
}

export function clearCooldown(cooldownKey: string) {
  try {
    localStorage.removeItem(cooldownKey);
  } catch {
    // ignore
  }
}


