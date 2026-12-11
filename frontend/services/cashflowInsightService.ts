import { getAuthHeaders } from '../lib/auth';

const API_BASE_URL = import.meta.env.VITE_API_URL || '';

// 复用分析页的 timeframe 类型，避免出现两套定义导致类型不一致
import type { AnalysisTimeframe } from './analysisChartService';

export interface CashflowInsightResponse {
  text: string;
  meta: {
    orgId: string;
    timeframe: AnalysisTimeframe;
    generatedAt: string;
    mode: 'mock' | 'gemini';
  };
}

export interface InsightItemsSummaryResponse {
  timeframe: AnalysisTimeframe;
  today: string;
  modules: Record<
    string,
    {
      invoiceCount: number;
      contractCount: number;
    }
  >;
}

export interface InsightInvoiceItem {
  id: string;
  direction: string | null;
  status: string | null;
  stageName: string | null;
  invoiceDate: string | null;
  dueDate: string | null;
  paidDate: string | null;
  amount: number;
  paidAmount: number;
  outstandingAmount: number;
  overdueDays: number | null;
  daysUntilDue: number | null;
}

export interface InsightContractItem {
  contractId: string | null;
  contractNumber: string | null;
  contractTitle: string | null;
  customerName: string | null;
  customerId: string | null;
  projectName: string | null;
  invoiceCount: number;
  totalOutstanding: number;
  invoices: InsightInvoiceItem[];
}

export interface InsightItemsResponse {
  moduleKey: string;
  timeframe: AnalysisTimeframe;
  today: string;
  invoiceCount: number;
  contractCount: number;
  contracts: InsightContractItem[];
}

export const getCashflowInsight = async (
  timeframe: AnalysisTimeframe,
  options?: { force?: boolean }
): Promise<CashflowInsightResponse> => {
  let url = `${API_BASE_URL}/api/analytics/cashflow/insight`;
  const params = new URLSearchParams();
  params.append('period', timeframe);
  if (options?.force) params.append('force', 'true');
  url += `?${params.toString()}`;

  const response = await fetch(url, {
    method: 'GET',
    headers: await getAuthHeaders(),
    credentials: 'include',
    cache: 'no-store',
  });

  if (!response.ok) {
    let body: any = null;
    try {
      body = await response.json();
    } catch {
      // ignore
    }
    const err: any = new Error(body?.error || body?.message || `HTTP error! status: ${response.status}`);
    err.status = response.status;
    err.code = body?.code;
    throw err;
  }
  const result = await response.json();
  if (result?.data) return result.data;
  return result;
};

export const getCashflowMonthlyInsight = async (
  options?: { force?: boolean }
): Promise<CashflowInsightResponse> => {
  return getCashflowInsight('month', options);
};

export const getCashflowInsightItemsSummary = async (
  timeframe: AnalysisTimeframe
): Promise<InsightItemsSummaryResponse> => {
  const url = `${API_BASE_URL}/api/analytics/cashflow/insight/items/summary?period=${timeframe}`;
  const response = await fetch(url, {
    method: 'GET',
    headers: await getAuthHeaders(),
    credentials: 'include',
    cache: 'no-store'
  });
  if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
  const result = await response.json();
  return result?.data || result;
};

export const getCashflowInsightItems = async (
  timeframe: AnalysisTimeframe,
  moduleKey: string
): Promise<InsightItemsResponse> => {
  const params = new URLSearchParams();
  params.append('period', timeframe);
  params.append('module', moduleKey);
  const url = `${API_BASE_URL}/api/analytics/cashflow/insight/items?${params.toString()}`;
  const response = await fetch(url, {
    method: 'GET',
    headers: await getAuthHeaders(),
    credentials: 'include',
    cache: 'no-store'
  });
  if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
  const result = await response.json();
  return result?.data || result;
};

