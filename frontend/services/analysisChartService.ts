import { getAuthHeaders } from '../lib/auth';

const API_BASE_URL = import.meta.env.VITE_API_URL || '';

export type AnalysisTimeframe = 'week' | 'month' | 'quarter' | 'year';

export interface ChartDataPoint {
  date: string;
  label: string; // e.g., "Mon", "Jan", "1"
  inflow: number;
  outflow: number;
  net: number;
  netActual: number | null;
  netFuture: number | null;
}

export interface PeriodSummary {
  inflow: number;
  outflow: number;
  net: number;

  inflowChange?: number;
  outflowChange?: number;
  netChange?: number;
}

export interface CashflowStatsResponse {
  chartData: ChartDataPoint[];
  periodSummary: PeriodSummary;
}

// In-memory cache for cashflow stats
const cashflowCache: Map<AnalysisTimeframe, { data: CashflowStatsResponse; timestamp: number }> = new Map();
const CACHE_TTL = 5 * 60 * 1000; // 5 minutes TTL

// Clear cache (useful when data changes)
export const clearCashflowCache = (timeframe?: AnalysisTimeframe) => {
  if (timeframe) {
    cashflowCache.delete(timeframe);
  } else {
    cashflowCache.clear();
  }
};

// Service Methods
export const getCashflowStats = async (
  timeframe: AnalysisTimeframe,
  forceRefresh = false
): Promise<CashflowStatsResponse> => {
  // Check cache first (unless force refresh)
  if (!forceRefresh) {
    const cached = cashflowCache.get(timeframe);
    if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
      return cached.data;
    }
  }

  try {
    let url = `${API_BASE_URL}/api/analytics/cashflow`;

    const params = new URLSearchParams();

    // 后端接收的是 "period"
    params.append('period', timeframe);

    // 最终 URL 形如: .../api/analytics/cashflow?period=week
    url += `?${params.toString()}`;

    const response = await fetch(url, {
      method: 'GET',
      headers: await getAuthHeaders(),
      // 发送 Cookie/Session 让后端中间件识别身份
      credentials: 'include',
    });

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }
    const result = await response.json();
    // 后端返回的是 { success: true, data: { chartData: ..., periodSummary: ... } }
    const data = result.data || result;

    // Store in cache
    cashflowCache.set(timeframe, { data, timestamp: Date.now() });

    return data;
  } catch (error) {
    console.error('Error fetching cashflow stats:', error);
    throw error;
  }
};