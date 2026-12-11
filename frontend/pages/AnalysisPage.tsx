import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer
} from 'recharts';
import { Sparkles, TrendingUp, BarChart3, Activity, Maximize2, Minimize2 } from 'lucide-react';
import dayjs from 'dayjs';
import advancedFormat from 'dayjs/plugin/advancedFormat'; 
dayjs.extend(advancedFormat); 
import { HomeChatWidget } from '../components/HomeChatWidget';
import { InsightMiniCards } from '../components/InsightMiniCards';
import { InsightItemsPanel } from '../components/InsightItemsPanel';
// import { ActionPlanCarousel } from '../components/ActionPlanCarousel';
import { GrowthIndicator } from '../components/GrowthIndicator';
import { parseInflowBreakdown, parseOutflowBreakdown, parseNetFlowBreakdown } from '../utils/parseInsightBreakdown';
import { Theme } from '../types';


import {
  getCashflowStats,
  ChartDataPoint,
  PeriodSummary,
  AnalysisTimeframe,
} from '../services/analysisChartService';
import {
  getCashflowMonthlyInsight,
  CashflowInsightResponse,
  getCashflowInsightItems,
  getCashflowInsightItemsSummary,
  InsightItemsResponse
} from '../services/cashflowInsightService';
import { sendCashflowChat, ChatMessage } from '../services/chatService';
import {
  clearCooldown,
  getCashflowInsightCooldownKey,
  getCooldownRemainingMs,
  isInCooldown,
  readCashflowInsightFromStorage,
  removeCashflowInsightFromStorage,
  setCooldown,
  writeCashflowInsightToStorage
} from '../utils/cashflowInsightLocalCache';

import { parseInsightModules, type InsightModuleKey } from '../utils/parseInsightModules';
import {
  buildCashflowItemsCachePrefix,
  readSessionJSON,
  removeSessionKeysByPrefix,
  writeSessionJSON,
  type InsightItemsSummaryModules
} from '../utils/cashflowItemsSessionCache';

interface AnalysisPageProps {
  theme?: Theme;
  organizationId?: string;
  userId?: string;
}


const LoadingOverlay = ({ zIndexClass = 'z-20' }: { zIndexClass?: string }) => {
  return (
    <div className={`absolute inset-0 bg-black/50 ${zIndexClass} flex items-center justify-center backdrop-blur-sm`}>
      <div className="w-8 h-8 border-4 border-[#ccff00] border-t-transparent animate-spin"></div>
    </div>
  );
};
export const AnalysisPage: React.FC<AnalysisPageProps> = ({ theme = 'light', organizationId, userId }) => {
  // Bump this when the insight text "module schema" changes so localStorage caches auto-invalidate.
  const INSIGHT_SCHEMA_VERSION = 12;
  // Session-only cache for items panels/counts (avoid re-fetch on navigation within the app).
  const ITEMS_SCHEMA_VERSION = 1;
  // --- State Management ---
  const [timeframe, setTimeframe] = useState<AnalysisTimeframe>('month');
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [isInsightExpanded, setIsInsightExpanded] = useState(false);
  const [itemsSummary, setItemsSummary] = useState<Record<string, { invoiceCount: number; contractCount: number }> | null>(null);
  const [itemsPanel, setItemsPanel] = useState<{ moduleKey: InsightModuleKey; title: string } | null>(null);
  const [itemsLoading, setItemsLoading] = useState(false);
  const [itemsError, setItemsError] = useState<string | null>(null);
  const [itemsByModule, setItemsByModule] = useState<Record<string, InsightItemsResponse>>({});

  const [rawData, setRawData] = useState<ChartDataPoint[]>([]);
  
  const [summary, setSummary] = useState<PeriodSummary & { 
    inflowChange?: number; 
    outflowChange?: number; 
    netChange?: number; 
  }>({ 
    inflow: 0, 
    outflow: 0, 
    net: 0,
    inflowChange: 0, 
    outflowChange: 0, 
    netChange: 0 
  });

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isActionPlanVisible, setIsActionPlanVisible] = useState(true);

  const chartAreaRef = useRef<HTMLDivElement>(null);
  const chartSplitRef = useRef<HTMLDivElement>(null);
  const chartSplitUserResizedRef = useRef(false);
  const [chartHeightPx, setChartHeightPx] = useState<number | null>(null);

  const CHART_MIN_PX = 260;
  const INSIGHT_MIN_PX = 220;
  const SPLIT_DIVIDER_PX = 10;
  const DEFAULT_CHART_SHARE = 3.5 / (3.5 + 1.5); // keep current ~70/30 default

  // AI Insight State
  const [insightLoading, setInsightLoading] = useState(false);
  const [insightError, setInsightError] = useState<string | null>(null);
  const insightStorageKey = useMemo(() => {
    // NOTE: must be scoped by org to avoid cross-org cache leakage after switching accounts.
    // Include userId as an extra guard for shared devices.
    const org = String(organizationId || '').trim();
    const uid = String(userId || '').trim();
    if (!org) return null;
    const month = dayjs().format('YYYY-MM');
    return uid
      ? `aicashflow:user:${uid}:org:${org}:cashflowInsight:month:${month}:schema_v${INSIGHT_SCHEMA_VERSION}`
      : `aicashflow:org:${org}:cashflowInsight:month:${month}:schema_v${INSIGHT_SCHEMA_VERSION}`;
  }, [organizationId, userId, INSIGHT_SCHEMA_VERSION]);

  // Items endpoints are currently tied to a fixed monthly window in this page.
  const itemsTimeframe: AnalysisTimeframe = 'month';
  const itemsCachePrefix = useMemo(() => {
    return buildCashflowItemsCachePrefix({
      orgId: organizationId,
      userId,
      timeframe: itemsTimeframe,
      schemaVersion: ITEMS_SCHEMA_VERSION
    });
  }, [organizationId, userId, itemsTimeframe, ITEMS_SCHEMA_VERSION]);

  const itemsSummaryCacheKey = useMemo(() => {
    return itemsCachePrefix ? `${itemsCachePrefix}summary` : null;
  }, [itemsCachePrefix]);

  const itemsModuleCacheKey = (moduleKey: InsightModuleKey) =>
    itemsCachePrefix ? `${itemsCachePrefix}module:${String(moduleKey)}` : null;
  const insightCooldownKey = useMemo(
    () => (insightStorageKey ? getCashflowInsightCooldownKey(insightStorageKey) : null),
    [insightStorageKey]
  );

  const [insight, setInsight] = useState<CashflowInsightResponse | null>(null);
  const [cooldownNow, setCooldownNow] = useState(() => Date.now());

  // Chat Widget State
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);

  // Theme Helpers
  const isDark = theme === 'dark';
  const bgMain = isDark ? 'bg-[#0a0a0a]' : 'bg-[#f0f0f0]';
  const bgPanel = isDark ? 'bg-[#111]' : 'bg-white';
  const borderMain = isDark ? 'border-[#333]' : 'border-black';
  const textPrimary = isDark ? 'text-white' : 'text-black';
  const textSecondary = isDark ? 'text-[#888]' : 'text-slate-600';
  const shadowStyle = isDark ? '' : 'shadow-[8px_8px_0px_0px_rgba(0,0,0,1)]';

  const cooldownRemainingMs = useMemo(() => {
    if (!insightCooldownKey) return 0;
    return getCooldownRemainingMs(insightCooldownKey, cooldownNow);
  }, [insightCooldownKey, cooldownNow]);

  const refreshTooltip = useMemo(() => {
    if (cooldownRemainingMs > 0) {
      const secs = Math.ceil(cooldownRemainingMs / 1000);
      return `冷却中，请约 ${secs} 秒后再试（为避免频控）`;
    }
    return 'Refresh monthly insight and cache';
  }, [cooldownRemainingMs]);

  // --- Data Fetching ---
  useEffect(() => {
    const fetchData = async () => {
      // Only show loading if we don't have data yet (prevents flash on cached data)
      const showLoading = rawData.length === 0;
      if (showLoading) {
        setLoading(true);
      }
      setErrorMsg(null);
      try {
        const response = await getCashflowStats(timeframe);
        if (!response) throw new Error("Empty response");
        setRawData(Array.isArray(response.chartData) ? response.chartData : []);
        if (response.periodSummary) {
          setSummary(response.periodSummary);
        }
      } catch (error: any) {
        console.error("Failed to fetch analysis data", error);
        setErrorMsg(error.message || "Failed to load data");
        setRawData([]);
      } finally {
        setLoading(false);
      }
    };
    fetchData();
  }, [timeframe]);

  const fetchMonthlyInsight = async () => {
    setInsightLoading(true);
    setInsightError(null);
    try {
      if (insightCooldownKey && isInCooldown(insightCooldownKey)) {
        throw Object.assign(new Error('Rate limited. Please retry shortly.'), { status: 429 });
      }
      const data = await getCashflowMonthlyInsight();
      setInsight(data);
      if (insightStorageKey) writeCashflowInsightToStorage(insightStorageKey, data);
      if (insightCooldownKey) clearCooldown(insightCooldownKey);
    } catch (error: any) {
      console.error('Failed to fetch insight', error);
      const msg = error?.message || 'Failed to load AI insights';
      setInsightError(msg);
      try {
        const status = Number(error?.status || 0);
        if (status === 429) {
          if (insightCooldownKey) setCooldown(insightCooldownKey, 2 * 60 * 1000);
        }
      } catch {} // ignore
    } finally {
      setInsightLoading(false);
    }
  };

  const regenerateMonthlyInsight = async () => {
    setInsightLoading(true);
    setInsightError(null);
    try {
      if (insightCooldownKey && isInCooldown(insightCooldownKey)) {
        throw Object.assign(new Error('Rate limited. Please retry shortly.'), { status: 429 });
      }
      // ✅ 强制重新生成：同时清掉前端 localStorage 缓存，避免读到旧的短内容
      if (insightStorageKey) removeCashflowInsightFromStorage(insightStorageKey);
      // Also clear session-cached items so the panel/counts refresh only on explicit user action.
      if (itemsCachePrefix) {
        removeSessionKeysByPrefix(itemsCachePrefix);
        setItemsSummary(null);
        setItemsByModule({});
      }
      const data = await getCashflowMonthlyInsight({ force: true });
      setInsight(data);
      if (insightStorageKey) writeCashflowInsightToStorage(insightStorageKey, data);
      if (insightCooldownKey) clearCooldown(insightCooldownKey);
    } catch (error: any) {
      console.error('Failed to regenerate insight', error);
      const msg = error?.message || 'Failed to regenerate AI insights';
      setInsightError(msg);
      try {
        const status = Number(error?.status || 0);
        if (status === 429) {
          if (insightCooldownKey) setCooldown(insightCooldownKey, 2 * 60 * 1000);
        }
      } catch {} // ignore
    } finally {
      setInsightLoading(false);
    }
  };

  useEffect(() => {
    // Cleanup legacy (non-org-scoped) keys to avoid accidental reuse.
    try {
      for (let i = localStorage.length - 1; i >= 0; i--) {
        const k = localStorage.key(i);
        if (k && k.startsWith('aicashflow:cashflowInsight:')) {
          localStorage.removeItem(k);
        }
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    // Update countdown tooltip during cooldown.
    if (!insightCooldownKey) return;
    if (!isInCooldown(insightCooldownKey)) return;
    const id = window.setInterval(() => setCooldownNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [insightCooldownKey]);

  useEffect(() => {
    // Re-load from cache whenever org/user changes; if no cache, fetch.
    if (!insightStorageKey) {
      setInsight(null);
      return;
    }
    const cached = readCashflowInsightFromStorage(insightStorageKey);
    setInsight(cached);
    if (!cached) {
      fetchMonthlyInsight();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [insightStorageKey]);

  useEffect(() => {
    // Non-blocking: load item counts for buttons (session-cached while the page/app is open)
    (async () => {
      try {
        // 1) Try session cache first
        if (itemsSummaryCacheKey) {
          const cachedSummary = readSessionJSON<InsightItemsSummaryModules>(itemsSummaryCacheKey);
          if (cachedSummary) {
            setItemsSummary(cachedSummary);
            return;
          }
        }

        // 2) Fetch once per session (unless user explicitly refreshes)
        const s = await getCashflowInsightItemsSummary(itemsTimeframe);
        const modules = (s?.modules || null) as InsightItemsSummaryModules;
        setItemsSummary(modules);
        if (itemsSummaryCacheKey && modules) writeSessionJSON(itemsSummaryCacheKey, modules);
      } catch {
        // ignore
      }
    })();
  }, [itemsSummaryCacheKey, itemsTimeframe]);

  const clampChartHeight = (desired: number, total: number) => {
    const max = Math.max(CHART_MIN_PX, total - SPLIT_DIVIDER_PX - INSIGHT_MIN_PX);
    return Math.min(Math.max(desired, CHART_MIN_PX), max);
  };

  // Initialize the chart/insight vertical split once (no persistence; don't override after user drags).
  useEffect(() => {
    if (isInsightExpanded) return; // when expanded, the split isn't visible/used
    const el = chartSplitRef.current;
    if (!el) return;

    const computeInitial = () => {
      const total = el.clientHeight || 0;
      if (!total) return;
      const desired = Math.round((total - SPLIT_DIVIDER_PX) * DEFAULT_CHART_SHARE);
      const next = clampChartHeight(desired, total);
      setChartHeightPx((prev) => prev ?? next);
    };

    computeInitial();

    // Keep initial split in sync with container resizing (only until user manually resizes).
    const ro = new ResizeObserver(() => {
      if (chartSplitUserResizedRef.current) return;
      computeInitial();
    });
    ro.observe(el);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isInsightExpanded]);

  const handleSplitMouseDown = (e: React.MouseEvent) => {
    if (isInsightExpanded) return;
    const el = chartSplitRef.current;
    if (!el) return;

    e.preventDefault();
    e.stopPropagation();

    chartSplitUserResizedRef.current = true;

    const total = el.clientHeight || 0;
    const startY = e.clientY;
    const startHeight =
      typeof chartHeightPx === 'number'
        ? chartHeightPx
        : clampChartHeight(Math.round((total - SPLIT_DIVIDER_PX) * DEFAULT_CHART_SHARE), total);

    // Ensure we have a concrete starting height.
    setChartHeightPx(startHeight);

    const prevCursor = document.body.style.cursor;
    const prevUserSelect = document.body.style.userSelect as any;
    document.body.style.cursor = 'ns-resize';
    document.body.style.userSelect = 'none';

    const onMove = (ev: MouseEvent) => {
      const delta = ev.clientY - startY; // up = negative => smaller chart (as requested)
      const next = clampChartHeight(startHeight + delta, total);
      setChartHeightPx(next);
    };

    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      document.body.style.cursor = prevCursor;
      document.body.style.userSelect = prevUserSelect || '';
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp, { once: true });
  };

  // --- Data Processing ---
    const chartData = useMemo(() => {
      if (!rawData || !Array.isArray(rawData) || rawData.length === 0) return [];
      
      // 直接返回后端计算好的 netActual 和 netFuture
      return rawData.map(item => {
        if (!item) return null;
        
        return {
          ...item,
          netActual: item.netActual,
          netFuture: item.netFuture
        }; 
      }).filter(Boolean);
    }, [rawData]);

  // --- Helpers ---
  const formatCurrency = (val: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency', currency: 'NZD', maximumFractionDigits: 0,
    }).format(val || 0);
  };


  const insightModules = useMemo(() => parseInsightModules(insight?.text || ''), [insight?.text]);

  const openItemsPanel = async (moduleKey: InsightModuleKey) => {
    const titles: Record<InsightModuleKey, string> = {
      ap_next30: 'Accounts Payable Due in the Next 30 Days',
      ar_next30: 'Accounts Receivable Due in the Next 30 Days',
      ar_overdue: 'Past-Due Accounts Receivable',
      aging_ar: 'Overdue Aging Analysis (Accounts Receivable Only)',
      fixed_variable: 'Fixed vs Variable Expenses Analysis',
      action_plan: 'Action Plan + Risk Watchlist'
    };
    setItemsPanel({ moduleKey, title: titles[moduleKey] });
    setItemsError(null);

    // If we already have cached data for this module, keep the mini-card count in sync immediately.
    if (itemsByModule[moduleKey]) {
      const cached = itemsByModule[moduleKey];
      setItemsSummary((prev) => ({
        ...(prev || {}),
        [moduleKey]: { invoiceCount: cached.invoiceCount, contractCount: cached.contractCount }
      }));
      return;
    }

    // Try session cache (survives navigating away/back to this page within the app session)
    const modKey = itemsModuleCacheKey(moduleKey);
    if (modKey) {
      const cachedModule = readSessionJSON<InsightItemsResponse>(modKey);
      if (cachedModule) {
        setItemsByModule((prev) => ({ ...prev, [moduleKey]: cachedModule }));
        setItemsSummary((prev) => {
          const next: InsightItemsSummaryModules = {
            ...(prev || {}),
            [moduleKey]: { invoiceCount: cachedModule.invoiceCount, contractCount: cachedModule.contractCount }
          };
          if (itemsSummaryCacheKey && next) writeSessionJSON(itemsSummaryCacheKey, next);
          return next;
        });
        return;
      }
    }

    try {
      setItemsLoading(true);
      const data = await getCashflowInsightItems(itemsTimeframe, moduleKey);
      setItemsByModule((prev) => ({ ...prev, [moduleKey]: data }));
      if (modKey) writeSessionJSON(modKey, data);
      // Keep the mini-card "ITEMS N" button count in sync with the actual panel data.
      setItemsSummary((prev) => {
        const next: InsightItemsSummaryModules = {
          ...(prev || {}),
          [moduleKey]: { invoiceCount: data.invoiceCount, contractCount: data.contractCount }
        };
        if (itemsSummaryCacheKey && next) writeSessionJSON(itemsSummaryCacheKey, next);
        return next;
      });
    } catch (e: any) {
      setItemsError(e?.message || 'Failed to load items');
    } finally {
      setItemsLoading(false);
    }
  };

  // Interaction: Hide Carousel when mouse is over Chart
  const handleChartMouseMove = () => {
    if (isActionPlanVisible) setIsActionPlanVisible(false);
  };

  const handleChartMouseLeave = () => {
    if (!isActionPlanVisible) setIsActionPlanVisible(true);
  };

  const [chatWidth, setChatWidth] = useState(350); // 初始宽度
  const minChatWidth = 300;
  const maxChatWidth = 800;
  const handleChatResize = (e: React.MouseEvent) => {
        e.preventDefault();
        const startX = e.clientX;
        const startWidth = chatWidth;

        const onMouseMove = (moveEvent: MouseEvent) => {
          // 往左拉（clientX 变小），宽度应该增加：startWidth + (startX - currentX)
          const newWidth = startWidth + (startX - moveEvent.clientX);
          if (newWidth >= minChatWidth && newWidth <= maxChatWidth) {
            setChatWidth(newWidth);
          }
        };
        const onMouseUp = () => {
          document.removeEventListener('mousemove', onMouseMove);
          document.removeEventListener('mouseup', onMouseUp);
        };
        document.addEventListener('mousemove', onMouseMove);
        document.addEventListener('mouseup', onMouseUp);
    };
  // --- Chat Logic ---
  const handleSendMessage = async (text?: string) => {
    const messageToSend = text || input;
    if (!messageToSend.trim() || chatLoading) return;

    const userMsg: ChatMessage = { role: 'user', content: messageToSend };
    const currentHistory = [...messages];

    setMessages(prev => [...prev, userMsg]);
    setInput('');
    setChatLoading(true);

    try {
      const data = await sendCashflowChat(messageToSend, currentHistory);
      setMessages(prev => [...prev, { role: 'assistant', content: data.text }]);
    } catch (err: any) {
      console.error("Chat Error:", err);
      setMessages(prev => [...prev, { 
        role: 'assistant', 
        content: "SORRY, I'M HAVING TROUBLE CONNECTING TO THE SERVER. PLEASE TRY AGAIN LATER." 
      }]);
      if (err.status === 401 || err.status === 403) {
        setMessages(prev => [...prev, { 
          role: 'assistant', 
          content: "IT SEEMS YOUR SESSION HAS EXPIRED. PLEASE LOG IN AGAIN TO CONTINUE." 
        }]);
    }
    } finally {
      setChatLoading(false);
    }
  };

  // 根据字符串长度返回合适的字体大小 
    const getDynamicFontSize = (text: string) => {
      const len = text.length;
      
      if (len > 14) return 'text-sm md:text-lg';      // 极长数字 (e.g. $100,000,000.00)
      if (len > 11) return 'text-base md:text-xl';    // 很长数字 (e.g. $10,000,000)
      if (len > 8)  return 'text-lg md:text-2xl';     // 中等长度
      return 'text-xl md:text-3xl';                   // 默认短数字
    };

  // --- Render ---
  return (
    <div className={`transition-all duration-300 ${isFullScreen ? 'fixed inset-0 z-50 flex flex-col' : `h-[calc(100vh-80px)] flex flex-col p-4`} ${bgMain} ${textPrimary}`}>

      <div className={`flex flex-col lg:flex-row flex-1 min-h-0 ${isFullScreen ? 'h-full p-6 gap-0 bg-[#0a0a0a]' : 'gap-4'}`}>

        {/* Main Chart Area */}
        <div className={`flex flex-col overflow-hidden transition-all duration-300
            ${isFullScreen
            ? `w-[30%] border-r-2 ${borderMain} z-10 ${bgPanel}`
            : `flex-1 border-2 ${borderMain} ${shadowStyle} ${bgPanel}`
          }`}>

          {/* Header */}
          <div className={`p-4 border-b-2 ${borderMain}`}>
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
              {!isFullScreen && (
                <div>
                  <h2 className="text-2xl font-black uppercase tracking-tighter flex items-center gap-2">
                    <Activity className="w-6 h-6" />
                    Financial Performance
                  </h2>
                </div>
              )}

              <div className={`flex border-2 ${borderMain} p-1 gap-1 ${isDark ? 'bg-[#222]' : 'bg-slate-100'} ${isFullScreen ? 'w-full justify-center' : ''}`}>
                {(['week', 'month', 'quarter', 'year'] as const).map((t) => (
                  <button
                    key={t}
                    onClick={() => setTimeframe(t)}
                    disabled={loading}
                    className={`
                            px-4 py-1.5 text-sm font-black uppercase transition-all
                            ${timeframe === t
                        ? `${isDark ? 'bg-[#ccff00] text-black' : 'bg-black text-white'} border-2 border-transparent`
                        : `text-[#888] hover:text-current border-2 border-transparent hover:border-current`
                      }
                        `}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Chart + Insight (vertical split) */}
          <div ref={chartSplitRef} className="flex-1 min-h-0 flex flex-col">
          {/* Chart Container */}
          <div
            className={`min-h-0 relative gap-4 ${isInsightExpanded ? 'flex-1 flex' : 'flex flex-none'}`}
            style={
              !isInsightExpanded && typeof chartHeightPx === 'number'
                ? { height: chartHeightPx, minHeight: CHART_MIN_PX }
                : undefined
            }
          >

            {/* Expanded AI Insight - In-Place */}
            {isInsightExpanded && (
              <div className={`absolute inset-0 z-30 flex flex-col ${bgPanel} border-2 ${borderMain}`}>
                {insightLoading && <LoadingOverlay zIndexClass="z-40" />}
                {/* Header */}
                <div className={`p-4 border-b-2 ${borderMain} ${isDark ? 'bg-[#151515]' : 'bg-slate-50'}`}>
                  <div className="flex items-start gap-3">
                    <div className={`w-8 h-8 border-2 ${borderMain} flex items-center justify-center ${isDark ? 'bg-[#222] text-[#ccff00]' : 'bg-black text-[#ccff00]'}`}>
                      <Sparkles className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="font-black uppercase tracking-wider text-base">AI Performance Insight</h4>
                        <div className="flex items-center gap-2">
                          <span title={refreshTooltip}>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                regenerateMonthlyInsight();
                              }}
                              disabled={insightLoading || cooldownRemainingMs > 0}
                              className={`px-3 py-1.5 text-xs font-black border-2 ${borderMain} ${isDark ? 'bg-[#222] hover:bg-[#333]' : 'bg-white hover:bg-slate-100'} transition-colors disabled:opacity-60 disabled:cursor-not-allowed`}
                              aria-disabled={insightLoading || cooldownRemainingMs > 0}
                            >
                              Refresh
                            </button>
                          </span>

                          <button
                            onClick={() => setIsInsightExpanded(false)}
                            type="button"
                            className={`w-8 h-8 border-2 ${borderMain} bg-[#ccff00] text-black flex items-center justify-center shrink-0 transition-transform hover:-translate-y-0.5`}
                            aria-label="Minimize"
                            title="Minimize"
                            style={{ boxShadow: '2px 2px 0px 0px rgba(0,0,0,1)' }}
                          >
                            <Minimize2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                      {insight?.meta && (
                        <div className={`font-mono text-[10px] uppercase ${textSecondary}`}>
                          {insight.meta.mode === 'gemini' ? 'MODEL: gemini 2.5 flash' : 'MODEL: MOCK'} · {dayjs(insight.meta.generatedAt).format('YYYY-MM-DD HH:mm')}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Content */}
                <div className={`flex-1 overflow-y-auto p-6 ${isDark ? 'bg-[#0a0a0a]' : 'bg-white'}`}>
                  {insightError && (
                    <div className="flex items-center gap-2 mb-4">
                      <span className={`font-mono text-sm uppercase ${isDark ? 'text-[#ff3366]' : 'text-red-600'}`}>
                        {insightError}
                      </span>
                      <button
                        onClick={() => fetchMonthlyInsight()}
                        disabled={insightLoading}
                        className={`px-2 py-1 text-xs font-black uppercase border-2 ${borderMain} ${isDark ? 'bg-[#222] hover:bg-[#333]' : 'bg-white hover:bg-slate-100'} transition-colors`}
                      >
                        Retry
                      </button>
                    </div>
                  )}
                  <InsightMiniCards
                    modules={insightModules}
                    isDark={isDark}
                    compact={false}
                    itemCounts={{
                      ar_overdue: (itemsSummary?.ar_overdue?.invoiceCount || 0) + (itemsSummary?.ar_overdue?.contractCount || 0),
                      ap_next30: (itemsSummary?.ap_next30?.invoiceCount || 0) + (itemsSummary?.ap_next30?.contractCount || 0),
                      ar_next30: (itemsSummary?.ar_next30?.invoiceCount || 0) + (itemsSummary?.ar_next30?.contractCount || 0),
                      aging_ar: (itemsSummary?.aging_ar?.invoiceCount || 0) + (itemsSummary?.aging_ar?.contractCount || 0),
                      fixed_variable: (itemsSummary?.fixed_variable?.invoiceCount || 0) + (itemsSummary?.fixed_variable?.contractCount || 0),
                      action_plan: (itemsSummary?.action_plan?.invoiceCount || 0) + (itemsSummary?.action_plan?.contractCount || 0)
                    }}
                    onOpenItems={(k) => openItemsPanel(k)}
                  />
                </div>
              </div>
            )}

            {loading && (
              <div className="absolute inset-0 bg-black/50 z-20 flex items-center justify-center backdrop-blur-sm">
                <div className="w-8 h-8 border-4 border-[#ccff00] border-t-transparent animate-spin"></div>
              </div>
            )}

            {errorMsg && (
              <div className="absolute inset-0 bg-black z-20 flex items-center justify-center text-[#ff3366] font-black uppercase">
                {errorMsg}
              </div>
            )}

              {/* Left Metrics */}
              <div className={`w-[25%] flex flex-col gap-0 border-r-2 ${borderMain} relative`}>
                
                {/* 1. Inflows Card (Static) */}
                <div
                  className={`flex-1 flex flex-col items-center justify-center p-3 border-b-2 ${borderMain} ${isDark ? 'bg-[#111]' : 'bg-white'} relative overflow-hidden`}
                >
                  <div className="flex flex-col justify-between w-full h-full py-1">
                    {/* Top Row: Title + Growth */}
                    <div className="flex items-center justify-center w-full mb-2 gap-2">
                      <span className={`text-sm font-bold ${textSecondary}`}>
                        Inflows
                      </span>
                      <GrowthIndicator value={summary.inflowChange} type="inflow" isDark={isDark} />
                    </div>

                    {/* Center: Value */}
                    <div className="flex-1 flex items-center justify-center">
                      <div className={`font-black text-[#10b981] whitespace-nowrap ${getDynamicFontSize(formatCurrency(summary.inflow))}`}>
                        {formatCurrency(summary.inflow)}
                      </div>
                    </div>
                  </div>
                </div>

                {/* 2. Outflows Card (Static) */}
                <div
                  className={`flex-1 flex flex-col items-center justify-center p-3 border-b-2 ${borderMain} ${isDark ? 'bg-[#111]' : 'bg-white'} relative overflow-hidden`}
                >
                  <div className="flex flex-col items-center justify-center w-full h-full py-1">
                    {/* Top Row: Title + Growth */}
                    <div className="flex items-center justify-center gap-2 mb-1">
                      <span className={`text-sm font-bold ${textSecondary}`}>
                        Outflows
                      </span>
                      <GrowthIndicator value={summary.outflowChange} type="outflow" isDark={isDark} />
                    </div>

                    {/* Bottom: Value */}
                    <div className={`font-black text-[#ff3366] whitespace-nowrap ${getDynamicFontSize(formatCurrency(summary.outflow))}`}>
                      {formatCurrency(summary.outflow)}
                    </div>
                  </div>
                </div>

                {/* 3. Net Flow Card (Static) */}
                <div
                  className={`flex-1 flex flex-col items-center justify-center p-3 ${isDark ? 'bg-[#111]' : 'bg-white'} relative overflow-hidden`}
                >
                  <div className="flex flex-col items-center justify-center w-full h-full py-1">
                    {/* Top Row: Title + Growth */}
                    <div className="flex items-center justify-center gap-2 mb-1">
                      <span className={`text-sm font-bold ${textSecondary}`}>
                        Net Flow
                      </span>
                      <GrowthIndicator value={summary.netChange} type="net" isDark={isDark} />
                    </div>

                    {/* Bottom: Value */}
                    <div className={`text-xl md:text-3xl font-black whitespace-nowrap ${getDynamicFontSize(formatCurrency(summary.net))} ${summary.net >= 0 ? 'text-[#3b82f6]' : 'text-orange-500'}`}>
                      {formatCurrency(summary.net)}
                    </div>
                  </div>
                </div>
              </div>

            {/* Chart Area */}
            <div 
              ref={chartAreaRef}
              className={`flex-1 p-2 h-full ${bgPanel} min-w-0 relative`}
              onMouseMove={handleChartMouseMove}
              onMouseLeave={handleChartMouseLeave}
            >
              
              {chartData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart key={`${timeframe}-${rawData.length}`} data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="colorNetActual" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3} />
                        <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                      </linearGradient>
                          <linearGradient id="colorNetFuture" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#0891b2" stopOpacity={0.3} />
                            <stop offset="95%" stopColor="#0891b2" stopOpacity={0} />
                          </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={isDark ? '#333' : '#e2e8f0'} />

                    <XAxis
                      dataKey="label"
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: isDark ? '#888' : '#64748b', fontSize: 10, fontFamily: 'monospace', fontWeight: 'bold' }}
                      interval={0}
                    />

                    <YAxis
                      axisLine={false}
                      tickLine={false}
                      tick={{ fill: isDark ? '#888' : '#64748b', fontSize: 10, fontFamily: 'monospace', fontWeight: 'bold' }}
                      tickFormatter={(val) => `$${val.toLocaleString()}`}
                    />

                    <Tooltip
                      cursor={{ stroke: isDark ? '#555' : '#ccc', strokeWidth: 1, strokeDasharray: '4 4' }}
                      content={({ active, payload }) => {
                        if (!active || !payload || !payload.length) return null;

                        const dataItem = payload.find(p => p.value !== null);
                        if (!dataItem) return null;

                        const { date, transactions } = dataItem.payload;
                        const isActual = dataItem.dataKey === 'netActual';
                        const label = isActual ? 'ACTUAL NET' : 'PROJECTED NET';

                        // --- 样式逻辑修正 ---
                        const bgColor = isActual ? (isDark ? '#000' : '#fff') : '#000';
                        const mainColor = isActual ? '#3b82f6' : '#ccff00'; 
                        const contentTextColor = bgColor === '#000' ? '#e5e7eb' : '#334155'; // Gray-200 (浅) vs Slate-700 (深)

                        // 日期格式化
                        const dateObj = dayjs(date);
                        let dateFormat = 'DD/MM/YYYY'; 
                        if (timeframe === 'year') dateFormat = 'MMM YYYY';
                        else if (timeframe === 'quarter') dateFormat = '[Q]Q YYYY';
                        const formattedDate = dateObj.format(dateFormat);

                        const txList = (transactions || []).slice(0, 8);
                        const hasMore = (transactions || []).length > 8;

                        return (
                          <div style={{
                            backgroundColor: bgColor,
                            border: `2px solid ${mainColor}`,
                            boxShadow: '4px 4px 0px 0px rgba(0,0,0,1)',
                            padding: '12px',
                            fontFamily: 'monospace',
                            minWidth: '260px',
                            maxWidth: '320px',
                            zIndex: 50
                          }}>
                            
                            {/* Header */}
                            <div className="border-b border-opacity-20 border-gray-500 pb-2 mb-2">
                              {/* 日期颜色跟随内容颜色 */}
                              <div style={{ color: contentTextColor, fontWeight: 'bold', fontSize: '12px' }}>
                                {formattedDate}
                              </div>
                              {/* 金额颜色使用主色调 (蓝或绿) */}
                              <div style={{ color: mainColor, fontWeight: '900', fontSize: '16px' }}>
                                {label}: {formatCurrency(dataItem.value as number)}
                              </div>
                            </div>

                            {/* Transaction List */}
                            {txList.length > 0 ? (
                              <div className="flex flex-col gap-2">
                                <div className="text-[10px] font-bold opacity-50 uppercase" style={{ color: contentTextColor }}>
                                  Breakdown ({transactions.length})
                                </div>
                                
                                {txList.map((tx: any, idx: number) => {
                                  const isIncome = tx.direction === 'RECEIVABLE' || tx.direction === 'IN';
                                  const amountColor = isIncome ? '#10b981' : '#ff3366'; 
                                  const sign = isIncome ? '+' : '-';
                                  
                                  const isPaid = tx.type === 'PAID';
                                  const statusIcon = isPaid ? '✅' : '⏳';
                                  const statusText = isPaid ? 'Paid' : 'Due';
                                  // 标签保持原有样式即可，因为它们有自己的背景色
                                  const statusClass = isPaid 
                                    ? 'bg-green-100 text-green-800 border-green-200' 
                                    : 'bg-amber-100 text-amber-800 border-amber-200';

                                  return (
                                    <div key={idx} className="flex justify-between items-start gap-3 text-[10px] leading-tight">
                                      {/* Left: Client & Contract */}
                                      {/* 【修复点】这里直接使用 style 设置颜色，不再依赖 Tailwind 类名 */}
                                      <div className="flex-1 flex flex-col overflow-hidden" style={{ color: contentTextColor }}>
                                        <span className="font-bold truncate" title={tx.client_name}>
                                          {tx.client_name || 'Unknown'}
                                        </span>
                                        <span className="opacity-70 truncate text-[9px]" title={tx.contract_title}>
                                          {tx.contract_title || 'No Title'}
                                        </span>
                                      </div>

                                      {/* Right: Amount & Status */}
                                      <div className="flex flex-col items-end shrink-0">
                                        <span style={{ color: amountColor, fontWeight: 'bold' }}>
                                          {sign}{formatCurrency(tx.amount)}
                                        </span>
                                        <span className={`mt-0.5 px-1 rounded border text-[8px] font-bold uppercase ${statusClass}`}>
                                          {statusIcon} {statusText}
                                        </span>
                                      </div>
                                    </div>
                                  );
                                })}

                                {hasMore && (
                                  <div className="text-[9px] opacity-50 text-center mt-1 italic" style={{ color: contentTextColor }}>
                                    + {(transactions?.length || 0) - 8} more items...
                                  </div>
                                )}
                              </div>
                            ) : (
                              <div className="text-[10px] opacity-50 italic py-1" style={{ color: contentTextColor }}>
                                No transaction details available.
                              </div>
                            )}
                          </div>
                        );
                      }}
                    />

                    {/* 1. Future */}
                    <Area
                      type="monotone"
                      dataKey="netFuture"
                      stroke="#ccff00"
                      strokeWidth={3}
                      strokeDasharray="5 5"
                      fill="url(#colorNetFuture)"
                      animationDuration={1000}
                      dot={{ r: 4, fill: '#fff', stroke: '#ccff00', strokeWidth: 2 }}
                      activeDot={{ r: 6, fill: '#ccff00' }}
                    />

                    {/* 2. Actual */}
                    <Area
                      type="monotone"
                      dataKey="netActual"
                      stroke="#3b82f6"
                      strokeWidth={3}
                      fill="url(#colorNetActual)"
                      animationDuration={1000}
                      dot={{ r: 4, fill: '#fff', stroke: '#3b82f6', strokeWidth: 2 }}
                      activeDot={{ r: 6, fill: '#3b82f6' }}
                    />

                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className={`h-full flex items-center justify-center font-mono text-sm uppercase ${textSecondary}`}>
                  {loading ? "" : "No data available"}
                </div>
              )}
            </div>
          </div>

          {/* Draggable divider (only when not expanded) */}
          {!isInsightExpanded && (
            <div
              role="separator"
              aria-orientation="horizontal"
              onMouseDown={handleSplitMouseDown}
              className={`relative ${borderMain} border-t-2 z-20`}
              style={{ height: SPLIT_DIVIDER_PX, cursor: 'ns-resize' }}
              title="Drag to resize (↕)"
            >
              {/* Larger hit target + subtle hover affordance */}
              <div className={`absolute inset-0 ${isDark ? 'hover:bg-white/5' : 'hover:bg-black/5'}`} />
              {/* Visible handle */}
              <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 z-30">
                <div
                  className={`px-2 py-0.5 border-2 ${borderMain} bg-[#ccff00]`}
                  style={{ boxShadow: '2px 2px 0px 0px rgba(0,0,0,1)' }}
                >
                  <span className="font-black text-[16px] leading-none" style={{ color: '#000' }}>
                    ↕
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* AI Insight Section - Hide when expanded */}
          {!isInsightExpanded && (
            <div
              className={`relative p-4 ${borderMain} flex-1 min-h-0 ${
                // When loading, hide the scrollbar so the overlay visually covers the full right edge.
                insightLoading ? 'overflow-hidden' : 'overflow-y-auto'
              } ${isDark ? 'bg-[#151515]' : 'bg-white'} transition-colors z-0`}
              style={{ minHeight: INSIGHT_MIN_PX }}
            >
              {insightLoading && <LoadingOverlay zIndexClass="z-10" />}
            <div className="flex items-start gap-3">
              <div className={`w-8 h-8 border-2 ${borderMain} flex items-center justify-center shrink-0 ${isDark ? 'bg-[#222] text-[#ccff00]' : 'bg-black text-[#ccff00]'}`}>
                <Sparkles className="w-4 h-4" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1">
                  <h4 className="font-black uppercase tracking-wider text-sm">AI Performance Insight</h4>
                  <span title={refreshTooltip}>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        regenerateMonthlyInsight();
                      }}
                      disabled={insightLoading || cooldownRemainingMs > 0}
                      className={`px-2 py-0.5 text-[10px] font-black border-2 ${borderMain} ${isDark ? 'bg-[#222] hover:bg-[#333]' : 'bg-white hover:bg-slate-100'} transition-colors disabled:opacity-60 disabled:cursor-not-allowed`}
                      aria-disabled={insightLoading || cooldownRemainingMs > 0}
                    >
                      Refresh
                    </button>
                  </span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsInsightExpanded(true);
                    }}
                    className={`w-8 h-8 border-2 ${borderMain} bg-[#ccff00] text-black flex items-center justify-center shrink-0 transition-transform hover:-translate-y-0.5`}
                    title="Maximize"
                    aria-label="Maximize"
                    style={{ boxShadow: '2px 2px 0px 0px rgba(0,0,0,1)' }}
                  >
                    <Maximize2 className="w-4 h-4" />
                  </button>
                </div>
                {insight?.meta && (
                  <div className={`font-mono text-[10px] uppercase mb-1 ${textSecondary}`}>
                    {insight.meta.mode === 'gemini' ? 'MODEL: gemini 2.5 flash' : 'MODEL: MOCK'} · {dayjs(insight.meta.generatedAt).format('YYYY-MM-DD HH:mm')}
                  </div>
                )}
                {insightError && (
                  <div className="flex items-center gap-2 mb-2">
                    <span className={`font-mono text-[10px] uppercase ${isDark ? 'text-[#ff3366]' : 'text-red-600'}`}>
                      {insightError}
                    </span>
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        fetchMonthlyInsight();
                      }}
                      disabled={insightLoading}
                      className={`px-2 py-0.5 text-[10px] font-black uppercase border-2 ${borderMain} ${isDark ? 'bg-[#222] hover:bg-[#333]' : 'bg-white hover:bg-slate-100'} transition-colors`}
                    >
                      Retry
                    </button>
                  </div>
                )}
                <div className="mt-3">
                  <InsightMiniCards
                    modules={insightModules}
                    isDark={isDark}
                    compact
                    itemCounts={{
                      ar_overdue: (itemsSummary?.ar_overdue?.invoiceCount || 0) + (itemsSummary?.ar_overdue?.contractCount || 0),
                      ap_next30: (itemsSummary?.ap_next30?.invoiceCount || 0) + (itemsSummary?.ap_next30?.contractCount || 0),
                      ar_next30: (itemsSummary?.ar_next30?.invoiceCount || 0) + (itemsSummary?.ar_next30?.contractCount || 0),
                      aging_ar: (itemsSummary?.aging_ar?.invoiceCount || 0) + (itemsSummary?.aging_ar?.contractCount || 0),
                      fixed_variable: (itemsSummary?.fixed_variable?.invoiceCount || 0) + (itemsSummary?.fixed_variable?.contractCount || 0),
                      action_plan: (itemsSummary?.action_plan?.invoiceCount || 0) + (itemsSummary?.action_plan?.contractCount || 0)
                    }}
                    onOpenItems={(k) => openItemsPanel(k)}
                  />
                </div>
              </div>
            </div>
          </div>
          )}
          </div>
        </div>

      {/* Right Panel: Chat  */}
      <div 
        className={`
          flex flex-col relative transition-[box-shadow,background-color] duration-300
          ${isFullScreen ? 'w-[70%]' : 'h-full shrink-0'}
          ${isDark ? 'bg-[#0a0a0a]' : 'bg-white'}
        `}
        style={{ 
          // 全屏时使用 70%，平时使用动态拖拽宽度
          width: isFullScreen ? '70%' : `${chatWidth}px`,
          // 确保在大屏幕下不会塌陷
          minWidth: isFullScreen ? 'auto' : `${minChatWidth}px` 
        }}
      >
        {/* 拖拽手柄 (Resizer Handle) - 仅在非全屏模式下显示 */}
        {!isFullScreen && (
          <div
            onMouseDown={handleChatResize}
            className={`
              absolute left-[-4px] top-0 bottom-0 w-2 
              cursor-ew-resize z-50 group
              flex items-center justify-center
            `}
            title="Drag to resize"
          >
            {/* 视觉上的细线，hover时变亮 */}
            <div className={`
              h-full w-[2px] transition-colors
              ${isDark ? 'bg-[#333] group-hover:bg-[#ccff00]' : 'bg-gray-200 group-hover:bg-black'}
            `} />
          </div>
        )}

  {/* 内容区域：ItemsPanel 或 HomeChatWidget */}
          <div className={`flex-1 flex flex-col min-h-0 border-l-2 ${borderMain}`}>
            {itemsPanel ? (
              <div className="h-full overflow-hidden">
                {itemsError ? (
                  <div className={`p-4 border-b-2 ${borderMain}`}>
                    <div className={`font-mono text-xs ${isDark ? 'text-[#ff3366]' : 'text-red-600'}`}>
                      {itemsError}
                    </div>
                    <button
                      type="button"
                      className={`mt-2 px-3 py-1 text-[10px] font-black uppercase border-2 ${borderMain} ${isDark ? 'bg-[#222]' : 'bg-white'}`}
                      onClick={() => openItemsPanel(itemsPanel.moduleKey)}
                      disabled={itemsLoading}
                    >
                      Retry
                    </button>
                  </div>
                ) : itemsLoading && !itemsByModule[itemsPanel.moduleKey] ? (
                  <div className="p-4 flex flex-col items-center justify-center h-full opacity-50">
                    <div className="w-6 h-6 border-2 border-current border-t-transparent animate-spin mb-2" />
                    <div className="font-mono text-xs uppercase font-bold tracking-widest">Loading items…</div>
                  </div>
                ) : itemsByModule[itemsPanel.moduleKey] ? (
                  <InsightItemsPanel
                    title={itemsPanel.title}
                    data={itemsByModule[itemsPanel.moduleKey]}
                    theme={theme}
                    onClose={() => setItemsPanel(null)}
                  />
                ) : null}
              </div>
            ) : (
              <HomeChatWidget
                isFullScreen={isFullScreen}
                onToggleFullScreen={() => setIsFullScreen(!isFullScreen)}
                theme={theme}
                messages={messages.map((m) => ({
                  role: m.role === 'assistant' ? 'ai' : 'user',
                  text: m.content
                }))}
                input={input}
                setInput={setInput}
                onSendMessage={handleSendMessage}
                isLoading={chatLoading}
              />
            )}
          </div>
        </div>

      </div>
    </div>
  );
};