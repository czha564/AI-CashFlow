export type InsightItemsSummaryModules = Record<
  string,
  {
    invoiceCount: number;
    contractCount: number;
  }
> | null;

export function buildCashflowItemsCachePrefix(args: {
  orgId?: string;
  userId?: string;
  timeframe: string; // e.g. 'month'
  schemaVersion: number;
}) {
  const org = String(args.orgId || '').trim();
  const uid = String(args.userId || '').trim();
  const tf = String(args.timeframe || '').trim();
  const v = Number(args.schemaVersion || 0) || 0;
  if (!org || !tf || !v) return null;
  // Keep in sessionStorage: valid only for the current browser session/tab.
  return uid
    ? `aicashflow:user:${uid}:org:${org}:cashflowItems:${tf}:schema_v${v}:`
    : `aicashflow:org:${org}:cashflowItems:${tf}:schema_v${v}:`;
}

export function readSessionJSON<T>(key: string): T | null {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function writeSessionJSON(key: string, value: unknown) {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore (storage full / disabled)
  }
}

export function removeSessionKeysByPrefix(prefix: string) {
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const k = sessionStorage.key(i);
      if (k && k.startsWith(prefix)) sessionStorage.removeItem(k);
    }
  } catch {
    // ignore
  }
}

