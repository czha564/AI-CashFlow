const dayjs = require('dayjs');
const { getDateRange } = require('./dateRange');
const { fetchPaymentTermsForInsight, fetchPaymentTermsByIds, tryFetchAggregatesViaRpc, fetchArHighRiskOverdueItems } = require('./queries');

function toNumber(x) {
  const n = Number(x);
  return Number.isFinite(n) ? n : 0;
}

function getOutstandingAmount(p) {
  const amount = toNumber(p?.amount);
  const paid = toNumber(p?.paid_amount);
  return Math.max(amount - paid, 0);
}

function groupByContract(items, { today }) {
  const map = new Map();
  for (const it of items || []) {
    const c = it?.contracts || {};
    const contractId = c?.id || null;
    const key = contractId || `${c?.contract_number || ''}||${c?.title || ''}||${c?.customers?.customer_name || ''}`;
    const prev =
      map.get(key) || {
        contractId,
        contractNumber: c?.contract_number || null,
        contractTitle: c?.title || null,
        customerName: c?.customers?.customer_name || null,
        customerId: c?.customers?.id || null,
        projectName: c?.projects?.project_name || null,
        invoices: [],
        invoiceCount: 0,
        totalOutstanding: 0
      };

    const due = it?.due_date ? String(it.due_date) : null;
    const paidDate = it?.paid_date ? String(it.paid_date) : null;
    const invoiceDate = it?.invoice_date ? String(it.invoice_date) : null;
    const outstanding = getOutstandingAmount(it);
    const overdueDays =
      due && today && dayjs(today).isAfter(dayjs(due), 'day') ? dayjs(today).diff(dayjs(due), 'day') : null;
    const daysUntilDue = due && today ? dayjs(due).diff(dayjs(today), 'day') : null;

    prev.invoices.push({
      id: it?.id,
      direction: it?.direction || null,
      status: it?.status || null,
      stageName: it?.stage_name || null,
      invoiceDate,
      dueDate: due,
      paidDate,
      amount: toNumber(it?.amount),
      paidAmount: toNumber(it?.paid_amount),
      outstandingAmount: outstanding,
      overdueDays,
      daysUntilDue
    });
    prev.invoiceCount += 1;
    prev.totalOutstanding += outstanding;
    map.set(key, prev);
  }

  return Array.from(map.values())
    .map((c) => ({
      ...c,
      invoices: c.invoices
        .slice()
        .sort((a, b) => String(a.dueDate || '').localeCompare(String(b.dueDate || '')))
    }))
    .sort((a, b) => b.totalOutstanding - a.totalOutstanding);
}

function pickTop3ArOverdueUnionFromAgg(openOverdueAgg) {
  const ov = openOverdueAgg || {};
  const topItems = Array.isArray(ov?.top_items) ? ov.top_items : [];
  const topByAmount = topItems
    .filter((it) => String(it?.direction || '').toUpperCase() === 'RECEIVABLE')
    .slice()
    .sort((a, b) => Number(b?.outstanding_amount ?? 0) - Number(a?.outstanding_amount ?? 0))
    .slice(0, 3);

  const topByOverdue = (Array.isArray(ov?.top_items_by_overdue_days) ? ov.top_items_by_overdue_days : [])
    .filter((it) => String(it?.direction || '').toUpperCase() === 'RECEIVABLE')
    .slice()
    .sort((a, b) => {
      const da = Number(a?.overdue_days ?? 0);
      const db = Number(b?.overdue_days ?? 0);
      if (db !== da) return db - da;
      return Number(b?.outstanding_amount ?? 0) - Number(a?.outstanding_amount ?? 0);
    })
    .slice(0, 3);

  const ids = [];
  const seen = new Set();
  for (const it of [...topByAmount, ...topByOverdue]) {
    const id = it?.id;
    if (!id) continue;
    if (seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
    if (ids.length >= 6) break;
  }
  return ids;
}

function pickTop3ApNext30UnionFromAgg(upcomingDueAgg) {
  const up = upcomingDueAgg || {};
  const topItems = Array.isArray(up?.top_items) ? up.top_items : [];
  const topByAmount = topItems
    .filter((it) => String(it?.direction || '').toUpperCase() === 'PAYABLE')
    .filter((it) => it?.due_date)
    .slice()
    .sort((a, b) => Number(b?.outstanding_amount ?? 0) - Number(a?.outstanding_amount ?? 0))
    .slice(0, 3);

  const urgentItems = (Array.isArray(up?.top_items_by_due_date) ? up.top_items_by_due_date : topItems)
    .filter((it) => String(it?.direction || '').toUpperCase() === 'PAYABLE')
    .filter((it) => it?.due_date)
    .slice()
    .sort((a, b) => {
      const da = String(a?.due_date || '');
      const db = String(b?.due_date || '');
      const cmp = da.localeCompare(db);
      if (cmp !== 0) return cmp;
      return Number(b?.outstanding_amount ?? 0) - Number(a?.outstanding_amount ?? 0);
    })
    .slice(0, 3);

  const ids = [];
  const seen = new Set();
  for (const it of [...topByAmount, ...urgentItems]) {
    const id = it?.id;
    if (!id) continue;
    if (seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
    if (ids.length >= 6) break;
  }
  return ids;
}

function pickTop3ArNext30UnionFromAgg(upcomingDueAgg) {
  const up = upcomingDueAgg || {};
  const topItems = Array.isArray(up?.top_items) ? up.top_items : [];
  const topByAmount = topItems
    .filter((it) => String(it?.direction || '').toUpperCase() === 'RECEIVABLE')
    .filter((it) => it?.due_date)
    .slice()
    .sort((a, b) => Number(b?.outstanding_amount ?? 0) - Number(a?.outstanding_amount ?? 0))
    .slice(0, 3);

  const urgentItems = (Array.isArray(up?.top_items_by_due_date) ? up.top_items_by_due_date : topItems)
    .filter((it) => String(it?.direction || '').toUpperCase() === 'RECEIVABLE')
    .filter((it) => it?.due_date)
    .slice()
    .sort((a, b) => {
      const da = String(a?.due_date || '');
      const db = String(b?.due_date || '');
      const cmp = da.localeCompare(db);
      if (cmp !== 0) return cmp;
      return Number(b?.outstanding_amount ?? 0) - Number(a?.outstanding_amount ?? 0);
    })
    .slice(0, 3);

  const ids = [];
  const seen = new Set();
  for (const it of [...topByAmount, ...urgentItems]) {
    const id = it?.id;
    if (!id) continue;
    if (seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
    if (ids.length >= 6) break;
  }
  return ids;
}

function pickTop3ArOverdueUnionFromRows(rows, { today }) {
  const openOverdue = (rows || [])
    .filter((p) => String(p?.direction || '').toUpperCase() === 'RECEIVABLE')
    .filter((p) => p?.due_date && dayjs(today).isAfter(dayjs(p.due_date), 'day'));

  const outstanding = (p) => getOutstandingAmount(p);
  const overdueDays = (p) => (p?.due_date ? Math.max(dayjs(today).diff(dayjs(p.due_date), 'day'), 0) : 0);

  const topByAmount = openOverdue
    .slice()
    .sort((a, b) => outstanding(b) - outstanding(a))
    .slice(0, 3);

  const topByOverdue = openOverdue
    .slice()
    .sort((a, b) => {
      const da = overdueDays(a);
      const db = overdueDays(b);
      if (db !== da) return db - da;
      return outstanding(b) - outstanding(a);
    })
    .slice(0, 3);

  const ids = [];
  const seen = new Set();
  for (const it of [...topByAmount, ...topByOverdue]) {
    const id = it?.id;
    if (!id) continue;
    if (seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
    if (ids.length >= 6) break;
  }
  return ids;
}

function pickTop3ApNext30UnionFromRows(rows, { today, upcomingEndDate }) {
  const upcomingPayables = (rows || [])
    .filter((p) => String(p?.direction || '').toUpperCase() === 'PAYABLE')
    .filter((p) => p?.due_date)
    .filter((p) => {
      const d = dayjs(p.due_date);
      // Avoid dayjs plugins (isSameOrAfter/isSameOrBefore). Inclusive range check:
      // today <= due_date <= upcomingEndDate
      const t = dayjs(today);
      const end = dayjs(upcomingEndDate);
      return !d.isBefore(t, 'day') && !d.isAfter(end, 'day');
    });

  const outstanding = (p) => getOutstandingAmount(p);
  const topByAmount = upcomingPayables
    .slice()
    .sort((a, b) => outstanding(b) - outstanding(a))
    .slice(0, 3);

  const urgent = upcomingPayables
    .slice()
    .sort((a, b) => {
      const da = String(a?.due_date || '');
      const db = String(b?.due_date || '');
      const cmp = da.localeCompare(db);
      if (cmp !== 0) return cmp;
      return outstanding(b) - outstanding(a);
    })
    .slice(0, 3);

  const ids = [];
  const seen = new Set();
  for (const it of [...topByAmount, ...urgent]) {
    const id = it?.id;
    if (!id) continue;
    if (seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
    if (ids.length >= 6) break;
  }
  return ids;
}

function pickTop3ArNext30UnionFromRows(rows, { today, upcomingEndDate }) {
  const upcomingReceivables = (rows || [])
    .filter((p) => String(p?.direction || '').toUpperCase() === 'RECEIVABLE')
    .filter((p) => p?.due_date)
    .filter((p) => {
      const d = dayjs(p.due_date);
      // Inclusive range check: today <= due_date <= upcomingEndDate
      const t = dayjs(today);
      const end = dayjs(upcomingEndDate);
      return !d.isBefore(t, 'day') && !d.isAfter(end, 'day');
    });

  const outstanding = (p) => getOutstandingAmount(p);
  const topByAmount = upcomingReceivables
    .slice()
    .sort((a, b) => outstanding(b) - outstanding(a))
    .slice(0, 3);

  const urgent = upcomingReceivables
    .slice()
    .sort((a, b) => {
      const da = String(a?.due_date || '');
      const db = String(b?.due_date || '');
      const cmp = da.localeCompare(db);
      if (cmp !== 0) return cmp;
      return outstanding(b) - outstanding(a);
    })
    .slice(0, 3);

  const ids = [];
  const seen = new Set();
  for (const it of [...topByAmount, ...urgent]) {
    const id = it?.id;
    if (!id) continue;
    if (seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
    if (ids.length >= 6) break;
  }
  return ids;
}

async function getArOverdueTopUnionItems({ orgId, startDate, endDate, today, upcomingEndDate }) {
  // Prefer RPC (accurate top-N over full dataset), then fetch those specific rows by id.
  const rpcRes = await tryFetchAggregatesViaRpc({ orgId, today, upcomingEndDate, startDate, endDate });
  if (rpcRes.ok) {
    const ids = pickTop3ArOverdueUnionFromAgg(rpcRes.data?.open_overdue);
    if (!ids.length) return { today, items: [] };
    const rows = await fetchPaymentTermsByIds(orgId, ids);
    // Keep only RECEIVABLE open overdue rows (defensive)
    const filtered = (rows || []).filter((p) => String(p?.direction || '').toUpperCase() === 'RECEIVABLE');
    return { today, items: filtered };
  }

  // Fallback: use a larger window and compute top-N in memory (may be truncated by limit).
  const payments = await fetchPaymentTermsForInsight(orgId, startDate, endDate, today, upcomingEndDate, { limit: 500 });
  const openOverdueRows = payments.openOverdue || [];
  const ids = pickTop3ArOverdueUnionFromRows(openOverdueRows, { today });
  const idSet = new Set(ids);
  const filtered = (openOverdueRows || []).filter((p) => idSet.has(p?.id));
  return { today, items: filtered };
}

async function getArNext30TopUnionItems({ orgId, startDate, endDate, today, upcomingEndDate }) {
  const rpcRes = await tryFetchAggregatesViaRpc({ orgId, today, upcomingEndDate, startDate, endDate });
  if (rpcRes.ok) {
    const ids = pickTop3ArNext30UnionFromAgg(rpcRes.data?.upcoming_due);
    if (!ids.length) return { today, items: [] };
    const rows = await fetchPaymentTermsByIds(orgId, ids);
    const filtered = (rows || []).filter((p) => String(p?.direction || '').toUpperCase() === 'RECEIVABLE');
    return { today, items: filtered };
  }

  const payments = await fetchPaymentTermsForInsight(orgId, startDate, endDate, today, upcomingEndDate, { limit: 500 });
  const upcomingRows = payments.upcomingDue || [];
  const ids = pickTop3ArNext30UnionFromRows(upcomingRows, { today, upcomingEndDate });
  const idSet = new Set(ids);
  const filtered = (upcomingRows || []).filter((p) => idSet.has(p?.id));
  return { today, items: filtered };
}

async function getApNext30TopUnionItems({ orgId, startDate, endDate, today, upcomingEndDate }) {
  const rpcRes = await tryFetchAggregatesViaRpc({ orgId, today, upcomingEndDate, startDate, endDate });
  if (rpcRes.ok) {
    const ids = pickTop3ApNext30UnionFromAgg(rpcRes.data?.upcoming_due);
    if (!ids.length) return { today, items: [] };
    const rows = await fetchPaymentTermsByIds(orgId, ids);
    const filtered = (rows || []).filter((p) => String(p?.direction || '').toUpperCase() === 'PAYABLE');
    return { today, items: filtered };
  }

  const payments = await fetchPaymentTermsForInsight(orgId, startDate, endDate, today, upcomingEndDate, { limit: 500 });
  const upcomingRows = payments.upcomingDue || [];
  const ids = pickTop3ApNext30UnionFromRows(upcomingRows, { today, upcomingEndDate });
  const idSet = new Set(ids);
  const filtered = (upcomingRows || []).filter((p) => idSet.has(p?.id));
  return { today, items: filtered };
}

async function getCashflowInsightItems({ orgId, timeframe, moduleKey }) {
  const { start, end } = getDateRange(timeframe);
  const startDate = start.format('YYYY-MM-DD');
  const endDate = end.format('YYYY-MM-DD');
  const today = dayjs().format('YYYY-MM-DD');
  const upcomingEndDate = dayjs().add(30, 'day').format('YYYY-MM-DD');

  if (moduleKey === 'ar_overdue') {
    const { items } = await getArOverdueTopUnionItems({ orgId, startDate, endDate, today, upcomingEndDate });
    const contracts = groupByContract(items, { today });
    return {
      moduleKey,
      timeframe,
      today,
      invoiceCount: items.length,
      contractCount: contracts.length,
      contracts
    };
  }

  // Action Plan items should ONLY include what maps to To Collect (AR) and To Pay (AP),
  // not the full evidence pool. Keep it tight: union of Top(by $) and Top(urgency) for each side.
  if (moduleKey === 'action_plan') {
    const arTop = await getArOverdueTopUnionItems({ orgId, startDate, endDate, today, upcomingEndDate });
    const apTop = await getApNext30TopUnionItems({ orgId, startDate, endDate, today, upcomingEndDate });
    const items = [...(arTop.items || []), ...(apTop.items || [])];
    const contracts = groupByContract(items, { today });
    return {
      moduleKey,
      timeframe,
      today,
      invoiceCount: items.length,
      contractCount: contracts.length,
      contracts
    };
  }

  if (moduleKey === 'ap_next30') {
    const { items } = await getApNext30TopUnionItems({ orgId, startDate, endDate, today, upcomingEndDate });
    const contracts = groupByContract(items, { today });
    return {
      moduleKey,
      timeframe,
      today,
      invoiceCount: items.length,
      contractCount: contracts.length,
      contracts
    };
  }

  if (moduleKey === 'ar_next30') {
    const { items } = await getArNext30TopUnionItems({ orgId, startDate, endDate, today, upcomingEndDate });
    const contracts = groupByContract(items, { today });
    return {
      moduleKey,
      timeframe,
      today,
      invoiceCount: items.length,
      contractCount: contracts.length,
      contracts
    };
  }

  if (moduleKey === 'aging_ar') {
    // Show only high-risk aging buckets for AR overdue: 61-90 and 90+ (i.e. overdue_days >= 61)
    const items = await fetchArHighRiskOverdueItems(orgId, today, { limit: 500 });
    const contracts = groupByContract(items, { today });
    return {
      moduleKey,
      timeframe,
      today,
      invoiceCount: items.length,
      contractCount: contracts.length,
      contracts
    };
  }

  // Items panel needs better coverage than the insight prompt (token-limited),
  // so we fetch a larger window of records.
  const payments = await fetchPaymentTermsForInsight(orgId, startDate, endDate, today, upcomingEndDate, { limit: 500 });

  const openOverdue = (payments.openOverdue || []).filter((p) => String(p?.direction || '').toUpperCase() === 'RECEIVABLE');
  const upcomingPayables = (payments.upcomingDue || []).filter((p) => String(p?.direction || '').toUpperCase() === 'PAYABLE');
  const paidPayables = (payments.paidInPeriod || []).filter((p) => String(p?.direction || '').toUpperCase() === 'PAYABLE');

  let items = [];
  if (moduleKey === 'fixed_variable') items = paidPayables;
  else items = [];

  const contracts = groupByContract(items, { today });
  const invoiceCount = (items || []).length;
  const contractCount = contracts.length;

  return {
    moduleKey,
    timeframe,
    today,
    invoiceCount,
    contractCount,
    contracts
  };
}

async function getCashflowInsightItemsSummary({ orgId, timeframe }) {
  const { start, end } = getDateRange(timeframe);
  const startDate = start.format('YYYY-MM-DD');
  const endDate = end.format('YYYY-MM-DD');
  const today = dayjs().format('YYYY-MM-DD');
  const upcomingEndDate = dayjs().add(30, 'day').format('YYYY-MM-DD');

  const arTop = await getArOverdueTopUnionItems({ orgId, startDate, endDate, today, upcomingEndDate });
  const arContractsTop = groupByContract(arTop.items, { today });
  const apTop = await getApNext30TopUnionItems({ orgId, startDate, endDate, today, upcomingEndDate });
  const apContractsTop = groupByContract(apTop.items, { today });
  const arNextTop = await getArNext30TopUnionItems({ orgId, startDate, endDate, today, upcomingEndDate });
  const arNextContractsTop = groupByContract(arNextTop.items, { today });
  const agingHighRisk = await fetchArHighRiskOverdueItems(orgId, today, { limit: 500 });
  const agingContractsHighRisk = groupByContract(agingHighRisk, { today });

  const payments = await fetchPaymentTermsForInsight(orgId, startDate, endDate, today, upcomingEndDate, { limit: 500 });

  const openOverdueAR = (payments.openOverdue || []).filter((p) => String(p?.direction || '').toUpperCase() === 'RECEIVABLE');
  const upcomingPayables = (payments.upcomingDue || []).filter((p) => String(p?.direction || '').toUpperCase() === 'PAYABLE');
  const paidPayables = (payments.paidInPeriod || []).filter((p) => String(p?.direction || '').toUpperCase() === 'PAYABLE');

  const arContracts = groupByContract(openOverdueAR, { today });
  const apContracts = groupByContract(upcomingPayables, { today });
  const paidContracts = groupByContract(paidPayables, { today });
  const actionContractsTop = groupByContract([...(arTop.items || []), ...(apTop.items || [])], { today });

  return {
    timeframe,
    today,
    modules: {
      // AR Overdue: only show union of Top3(by $) and Top3(oldest) in the Items panel
      ar_overdue: { invoiceCount: arTop.items.length, contractCount: arContractsTop.length },
      // AP & Next 30 Days: only show union of Top3(by $) and Top3(earliest due) in the Items panel
      ap_next30: { invoiceCount: apTop.items.length, contractCount: apContractsTop.length },
      // AR & Next 30 Days: only show union of Top3(by $) and Top3(earliest due) in the Items panel
      ar_next30: { invoiceCount: arNextTop.items.length, contractCount: arNextContractsTop.length },
      // Overdue Aging (AR only): only show high-risk buckets (61-90 & 90+)
      aging_ar: { invoiceCount: agingHighRisk.length, contractCount: agingContractsHighRisk.length },
      fixed_variable: { invoiceCount: paidPayables.length, contractCount: paidContracts.length },
      // Action Plan: only show what maps to To Collect/To Pay (top unions), not the full evidence pool
      action_plan: { invoiceCount: (arTop.items || []).length + (apTop.items || []).length, contractCount: actionContractsTop.length }
    }
  };
}

module.exports = {
  getCashflowInsightItems,
  getCashflowInsightItemsSummary
};

