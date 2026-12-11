const dayjs = require('dayjs');

const { getCashflowStats } = require('../../cashflowDashboard');
const { getDateRange } = require('./dateRange');
const { toNumber } = require('./numbers');
const {
  fetchOrgSettings,
  fetchPaymentTermsForInsight,
  tryFetchAggregatesViaRpc,
  countMissingDueDatePayables,
  fetchPaidPayablesInRange
} = require('./queries');
const { buildAggregatedListsFromPayments } = require('./aggregation');

async function computeInsightInputs({ orgId, timeframe }) {
  const { start, end, label: timeframeLabel } = getDateRange(timeframe);
  const startDate = start.format('YYYY-MM-DD');
  const endDate = end.format('YYYY-MM-DD');
  const today = dayjs().format('YYYY-MM-DD');
  const upcomingEndDate = dayjs().add(30, 'day').format('YYYY-MM-DD');
  const prevStart = start.subtract(1, timeframe === 'week' ? 'week' : timeframe === 'month' ? 'month' : 'year');
  const prevEnd = end.subtract(1, timeframe === 'week' ? 'week' : timeframe === 'month' ? 'month' : 'year');
  const prevStartDate = prevStart.format('YYYY-MM-DD');
  const prevEndDate = prevEnd.format('YYYY-MM-DD');
  const prePrevStartDate = prevStart.subtract(1, timeframe === 'week' ? 'week' : timeframe === 'month' ? 'month' : 'year').format('YYYY-MM-DD');
  const prePrevEndDate = prevEnd.subtract(1, timeframe === 'week' ? 'week' : timeframe === 'month' ? 'month' : 'year').format('YYYY-MM-DD');

  // 1) 图表汇总（已有 RPC，复用）
  const stats = await getCashflowStats({ org_id: orgId, timeframe });
  const summary = {
    inflow: toNumber(stats?.periodSummary?.inflow),
    outflow: toNumber(stats?.periodSummary?.outflow),
    net: toNumber(stats?.periodSummary?.net),
    inflowChangePct: stats?.periodSummary?.inflowChange ?? null,
    outflowChangePct: stats?.periodSummary?.outflowChange ?? null,
    netChangePct: stats?.periodSummary?.netChange ?? null
  };

  // 2) 组织安全现金线
  const org = await fetchOrgSettings(orgId);
  const missingPayableDueDateCount = await countMissingDueDatePayables(orgId);

  // 3) 聚合输入：优先 RPC（数据库侧聚合），否则回退到明细 + 后端聚合
  let agg = null;
  const rpcRes = await tryFetchAggregatesViaRpc({ orgId, today, upcomingEndDate, startDate, endDate });
  if (rpcRes.ok) {
    agg = rpcRes.data;
  } else {
    // RPC 失败时，fallback 需要足够的样本量，否则可能“前 50 条都是 AR”导致 upcoming AP 被错误聚合为 0。
    // 这里把 limit 提高，优先保证方向分布和金额汇总的正确性（仍只在 RPC 不可用时触发）。
    const payments = await fetchPaymentTermsForInsight(orgId, startDate, endDate, today, upcomingEndDate, { limit: 5000 });
    agg = buildAggregatedListsFromPayments({
      openOverdue: payments.openOverdue,
      upcomingDue: payments.upcomingDue,
      paidInPeriod: payments.paidInPeriod
    });
  }

  const metrics = {
    period_summary: summary,
    cash_safety: {
      base_cash_balance: org.baseCashBalance,
      min_safe_balance: org.minSafeBalance,
      buffer: org.baseCashBalance != null && org.minSafeBalance != null ? (org.baseCashBalance - org.minSafeBalance) : null
    },
    open_overdue: {
      definition: 'open overdue starts when today >= due_date + 1 day (date-based), outstanding amount',
      ...(agg?.open_overdue || {})
    },
    upcoming_due: {
      definition: `not fully paid and due_date within [today, today+30d], upcoming_end=${upcomingEndDate}`,
      ...(agg?.upcoming_due || {}),
      missing_due_date_payables_count: missingPayableDueDateCount
    },
    paid_late_in_period: {
      ...(agg?.paid_late_in_period || {})
    },
    payables_paid_in_period: {
      ...(agg?.payables_paid_in_period || {})
    },
    terms: {
      ...(agg?.terms || {})
    }
  };

  // Fixed vs Variable (paid payables): classify by supplier stability vs prior period (no category mapping)
  const paidCash = (p) => {
    const paid = Number(p?.paid_amount || 0);
    const amt = Number(p?.amount || 0);
    return paid > 0 ? paid : amt;
  };
  const supplierName = (p) => p?.contracts?.customers?.customer_name || 'UNMAPPED_COUNTERPARTY';
  const sumBySupplier = (rows) => {
    const m = new Map();
    for (const r of rows || []) {
      const name = supplierName(r);
      m.set(name, (m.get(name) || 0) + paidCash(r));
    }
    return m;
  };
  const buildStability = (currMap, prevMap, thresholdPct = 20) => {
    const out = [];
    for (const [name, currAmt] of currMap.entries()) {
      const prevAmt = Number(prevMap.get(name) || 0);
      const denom = Math.max(prevAmt, 1);
      const delta = currAmt - prevAmt;
      const deltaPct = prevAmt > 0 ? (delta / denom) : null;
      const isFixed = prevAmt > 0 && Math.abs(delta) / denom <= thresholdPct / 100;
      out.push({ name, currAmt, prevAmt, delta, deltaPct, isFixed, isNew: prevAmt <= 0 });
    }
    return out;
  };

  const fvThresholdPct = 20;
  const paidPayablesCurr = await fetchPaidPayablesInRange(orgId, startDate, endDate, { limit: 5000 });
  const paidPayablesPrev = await fetchPaidPayablesInRange(orgId, prevStartDate, prevEndDate, { limit: 5000 });
  const paidPayablesPrePrev = await fetchPaidPayablesInRange(orgId, prePrevStartDate, prePrevEndDate, { limit: 5000 });

  const currMap = sumBySupplier(paidPayablesCurr);
  const prevMap = sumBySupplier(paidPayablesPrev);
  const prePrevMap = sumBySupplier(paidPayablesPrePrev);

  const currRows = buildStability(currMap, prevMap, fvThresholdPct);
  const prevRows = buildStability(prevMap, prePrevMap, fvThresholdPct);

  const fixedTotal = currRows.filter((r) => r.isFixed).reduce((s, r) => s + r.currAmt, 0);
  const variableTotal = currRows.filter((r) => !r.isFixed).reduce((s, r) => s + r.currAmt, 0);
  const paidTotal = fixedTotal + variableTotal;
  const fixedShare = paidTotal > 0 ? fixedTotal / paidTotal : 0;

  const prevFixedTotal = prevRows.filter((r) => r.isFixed).reduce((s, r) => s + r.currAmt, 0);
  const prevVariableTotal = prevRows.filter((r) => !r.isFixed).reduce((s, r) => s + r.currAmt, 0);
  const prevTotal = prevFixedTotal + prevVariableTotal;
  const prevFixedShare = prevTotal > 0 ? prevFixedTotal / prevTotal : 0;

  const topFixedSuppliers = currRows
    .filter((r) => r.isFixed)
    .slice()
    .sort((a, b) => b.currAmt - a.currAmt)
    .slice(0, 3);
  const topVariableSuppliers = currRows
    .filter((r) => !r.isFixed)
    .slice()
    .sort((a, b) => b.currAmt - a.currAmt)
    .slice(0, 3);

  metrics.payables_paid_in_period = {
    ...(metrics.payables_paid_in_period || {}),
    fixed_variable_by_supplier: {
      definition: `Fixed suppliers are suppliers paid in both current and prior period with <= ${fvThresholdPct}% change in cash paid; Variable includes new suppliers or > ${fvThresholdPct}% change.`,
      threshold_pct: fvThresholdPct,
      period: { startDate, endDate },
      prev_period: { startDate: prevStartDate, endDate: prevEndDate },
      totals: {
        total_cash_paid: paidTotal,
        fixed_cash_paid: fixedTotal,
        variable_cash_paid: variableTotal,
        fixed_share: fixedShare
      },
      prev_totals: {
        total_cash_paid: prevTotal,
        fixed_cash_paid: prevFixedTotal,
        variable_cash_paid: prevVariableTotal,
        fixed_share: prevFixedShare
      },
      top_fixed_suppliers: topFixedSuppliers,
      top_variable_suppliers: topVariableSuppliers
    }
  };

  // lists 字段保留，但不再塞“整段明细”，只放聚合出来的 TopN（更省 token）
  const lists = {
    open_overdue_top_customers: metrics.open_overdue?.top_customers || [],
    open_overdue_top_items: metrics.open_overdue?.top_items || [],
    upcoming_due_top_items: metrics.upcoming_due?.top_items || [],
    upcoming_payables_category_sums: metrics.upcoming_due?.payables_category_sums || [],
    upcoming_payables_top_counterparties: metrics.upcoming_due?.payables_top_counterparties || [],
    paid_late_top_items: metrics.paid_late_in_period?.top_items || [],
    terms_by_direction: metrics.terms?.by_direction || [],
    payables_paid_category_sums: metrics.payables_paid_in_period?.category_sums || [],
    payables_paid_top_counterparties: metrics.payables_paid_in_period?.top_counterparties || []
  };

  const fmtMoney = (n) => {
    const x = Number(n || 0);
    return `$${Math.round(x).toLocaleString('en-US')}`;
  };
  const pct = (x) => {
    const v = Number(x || 0);
    return `${(v * 100).toFixed(1)}%`;
  };

  // Evidence lines are NOT shown in UI; only fed to the model to ground analysis (token-efficient).
  const evidenceLines = (() => {
    const out = [];
    const overdueTotal = metrics?.open_overdue?.total_outstanding_amount ?? 0;
    const overdueByDir = metrics?.open_overdue?.by_direction || {};
    const overdueIn = overdueByDir.RECEIVABLE ?? overdueByDir.receivable ?? 0;
    const overdueOut = overdueByDir.PAYABLE ?? overdueByDir.payable ?? 0;
    const top5 = metrics?.open_overdue?.top5_concentration || {};
    const riskShare = metrics?.open_overdue?.risk_bucket_share_61_90_plus;

    out.push(`E1 Open overdue total (outstanding): ${fmtMoney(overdueTotal)} (AR=${fmtMoney(overdueIn)}, AP=${fmtMoney(overdueOut)}).`);
    if (top5 && (top5.receivable != null || top5.all != null)) {
      out.push(`E2 Top-5 concentration (open overdue): all=${pct(top5.all)}, receivable=${pct(top5.receivable)}, payable=${pct(top5.payable)}.`);
    }
    if (riskShare != null) {
      out.push(`E3 High-risk aging share (61–90 + 90+): ${pct(riskShare)} of open overdue AR.`);
    }

    const topCust = (lists.open_overdue_top_customers || [])[0];
    if (topCust?.customer_name) {
      out.push(`E4 Largest open overdue counterparty: ${topCust.customer_name} (${fmtMoney(topCust.outstanding_amount)}; direction=${topCust.direction}).`);
    }

    const topOverdueItem = (lists.open_overdue_top_items || [])[0];
    if (topOverdueItem?.contract_title || topOverdueItem?.contract_number) {
      out.push(
        `E5 Largest overdue item: ${topOverdueItem.contract_title || topOverdueItem.contract_number} (${fmtMoney(topOverdueItem.outstanding_amount)}; overdue_days=${topOverdueItem.overdue_days}).`
      );
    }

    const terms = (lists.terms_by_direction || []).find((x) => String(x?.direction || '').toUpperCase() === 'RECEIVABLE')
      || (lists.terms_by_direction || [])[0];
    if (terms?.term_days_actual_p90 != null) {
      out.push(`E7 Terms (RECEIVABLE) p90 actual=${Math.round(Number(terms.term_days_actual_p90 || 0))}d, p90 variance=${Math.round(Number(terms.term_variance_p90 || 0))}d.`);
    } else {
      out.push(`E7 Terms: unavailable (missing invoice_date/policy mapping).`);
    }

    const paidLateTop = (lists.paid_late_top_items || [])[0];
    if (paidLateTop?.days_late != null) {
      out.push(
        `E8 Paid-late example: ${paidLateTop.contract_title || paidLateTop.contract_number || paidLateTop.customer_name || 'item'} (late=${paidLateTop.days_late}d; cash=${fmtMoney(paidLateTop.paid_cash_amount)}; direction=${paidLateTop.direction}).`
      );
    }

    const fv = metrics?.payables_paid_in_period?.fixed_variable_by_supplier;
    if (fv?.totals?.total_cash_paid > 0) {
      out.push(
        `E9 Paid payables split (this period, cash; supplier stability <= ${fv.threshold_pct}%): fixed=${fmtMoney(fv.totals.fixed_cash_paid)} (${pct(fv.totals.fixed_share)}), variable=${fmtMoney(fv.totals.variable_cash_paid)}.`
      );
      if (fv?.prev_totals?.total_cash_paid > 0) {
        out.push(`E10 Fixed share trend: current=${pct(fv.totals.fixed_share)}, prior=${pct(fv.prev_totals.fixed_share)}.`);
      }
    } else {
      out.push(`E9 Paid payables split (this period, cash): unavailable (no payables paid in period).`);
    }

    return out.slice(0, 15);
  })();

  return {
    timeframeLabel,
    dateRange: { startDate, endDate, today },
    metrics,
    lists,
    evidenceLines,
    summary,
    org,
    startDate,
    endDate
  };
}

module.exports = {
  computeInsightInputs
};

