const dayjs = require('dayjs');
const { getOutstandingAmount, getPaidCashAmount } = require('./numbers');

function summarizeOutstanding(payments) {
  const sumByDirection = (payments || []).reduce(
    (acc, p) => {
      const dir = p?.direction || 'UNKNOWN';
      const amount = getOutstandingAmount(p);
      acc.total += amount;
      acc.byDirection[dir] = (acc.byDirection[dir] || 0) + amount;
      return acc;
    },
    { total: 0, byDirection: {} }
  );
  return sumByDirection;
}

function buildAggregatedListsFromPayments({ openOverdue, upcomingDue, paidInPeriod }) {
  // Fallback：如果 RPC 不可用，用现有明细在后端聚合成“更省 token”的结构
  // 重点：不把 50 条明细直接扔给模型，而是做账龄桶/集中度/TopN/类别汇总。
  const toKey = (x) => String(x || '').toLowerCase();
  const getOverdueDays = (dueDate, today) => {
    if (!dueDate) return null;
    const d = dayjs(dueDate);
    const t = dayjs(today);
    const diff = t.diff(d, 'day');
    return diff >= 0 ? diff : 0;
  };
  const bucketOverdue = (days) => {
    if (days == null) return 'UNKNOWN';
    if (days <= 15) return '0-15';
    if (days <= 30) return '16-30';
    if (days <= 45) return '31-45';
    if (days <= 60) return '46-60';
    if (days <= 90) return '61-90';
    return '90+';
  };
  const bucketUpcoming = (days) => {
    if (days == null) return 'UNKNOWN';
    if (days <= 15) return '0-15';
    if (days <= 30) return '16-30';
    return '30+';
  };
  const categorizePayable = (p) => {
    const s = `${p?.stage_name || ''} ${p?.contracts?.title || ''} ${p?.contracts?.customers?.customer_name || ''}`;
    const t = toKey(s);
    const has = (re) => re.test(t);
    if (has(/(rent|lease)/)) return 'RENT_LEASE';
    if (has(/(salary|wage|payroll)/)) return 'SALARY_WAGES';
    if (has(/(tax|gst|vat|ird)/)) return 'TAX';
    if (has(/(utilit|power|electric|water|gas|internet)/)) return 'UTILITIES';
    if (has(/(marketing|ads|adwords|seo|social)/)) return 'MARKETING';
    if (has(/(material|supply|inventory)/)) return 'MATERIALS';
    if (has(/(subcontract|contractor|labour)/)) return 'SUBCONTRACTORS';
    if (has(/(insurance)/)) return 'INSURANCE';
    if (has(/(loan|interest)/)) return 'LOAN_INTEREST';
    if (has(/(software|subscription|license|licence|saas)/)) return 'SOFTWARE_SUBS';
    if (has(/(travel|flight|hotel|uber|taxi)/)) return 'TRAVEL';
    if (has(/(legal|accounting|consult)/)) return 'PRO_SERVICES';
    return 'OTHER';
  };

  const sumMap = (arr, keyFn, valFn) => {
    const m = new Map();
    for (const x of arr || []) {
      const k = keyFn(x);
      const v = valFn(x);
      m.set(k, (m.get(k) || 0) + v);
    }
    return m;
  };

  const today = dayjs().format('YYYY-MM-DD');
  const counterpartyLabel = (p) =>
    p?.contracts?.customers?.customer_name ||
    p?.contracts?.title ||
    p?.contracts?.contract_number ||
    'UNMAPPED_COUNTERPARTY';

  const openOverdueTopItems = (openOverdue || [])
    .slice()
    .sort((a, b) => getOutstandingAmount(b) - getOutstandingAmount(a))
    .slice(0, 8)
    .map((p) => ({
      id: p?.id || null,
      direction: p?.direction || null,
      status: p?.status || null,
      due_date: p?.due_date || null,
      overdue_days: getOverdueDays(p?.due_date, today),
      outstanding_amount: getOutstandingAmount(p),
      contract_number: p?.contracts?.contract_number || null,
      contract_title: p?.contracts?.title || null,
      customer_name: counterpartyLabel(p),
      stage_name: p?.stage_name || null
    }));

  const openOverdueOldestItems = (openOverdue || [])
    .filter((p) => String(p?.direction || '').toUpperCase() === 'RECEIVABLE')
    .slice()
    .sort((a, b) => {
      const da = getOverdueDays(a?.due_date, today) ?? -1;
      const db = getOverdueDays(b?.due_date, today) ?? -1;
      if (db !== da) return db - da;
      return getOutstandingAmount(b) - getOutstandingAmount(a);
    })
    .slice(0, 8)
    .map((p) => ({
      id: p?.id || null,
      direction: p?.direction || null,
      status: p?.status || null,
      due_date: p?.due_date || null,
      overdue_days: getOverdueDays(p?.due_date, today),
      outstanding_amount: getOutstandingAmount(p),
      contract_number: p?.contracts?.contract_number || null,
      contract_title: p?.contracts?.title || null,
      customer_name: counterpartyLabel(p),
      stage_name: p?.stage_name || null
    }));

  const openOverdueCustomerSums = sumMap(
    openOverdue,
    (p) => `${p?.direction || 'UNKNOWN'}||${counterpartyLabel(p)}`,
    (p) => getOutstandingAmount(p)
  );
  const openOverdueTopCustomers = Array.from(openOverdueCustomerSums.entries())
    .map(([k, v]) => {
      const [direction, customer_name] = k.split('||');
      return { customer_name, direction, outstanding_amount: v };
    })
    .sort((a, b) => b.outstanding_amount - a.outstanding_amount)
    .slice(0, 8);

  const openOverdueBuckets = [];
  {
    const tmp = new Map();
    for (const p of openOverdue || []) {
      const dir = p?.direction || 'UNKNOWN';
      const days = getOverdueDays(p?.due_date, today);
      const bucket = bucketOverdue(days);
      const key = `${dir}||${bucket}`;
      const prev = tmp.get(key) || { direction: dir, bucket, count: 0, amount: 0 };
      prev.count += 1;
      prev.amount += getOutstandingAmount(p);
      tmp.set(key, prev);
    }
    openOverdueBuckets.push(...tmp.values());
  }

  // NOTE: When falling back (RPC unavailable), we must still provide candidate pools for BOTH sides
  // (RECEIVABLE and PAYABLE). If we just take the global top-N, one side can be completely missing,
  // which makes the Insight show "None identified from evidence." even though totals are non-zero.
  const toItem = (p) => ({
    id: p?.id || null,
    direction: p?.direction || null,
    status: p?.status || null,
    due_date: p?.due_date || null,
    days_until_due: p?.due_date ? Math.max(dayjs(p.due_date).diff(dayjs(today), 'day'), 0) : null,
    outstanding_amount: getOutstandingAmount(p),
    contract_number: p?.contracts?.contract_number || null,
    contract_title: p?.contracts?.title || null,
    customer_name: counterpartyLabel(p),
    stage_name: p?.stage_name || null
  });

  const byDir = (arr, dir) => (arr || []).filter((p) => String(p?.direction || '').toUpperCase() === dir);
  const upcomingReceivable = byDir(upcomingDue, 'RECEIVABLE');
  const upcomingPayable = byDir(upcomingDue, 'PAYABLE');

  // Mixed top-N by $: take top-K per direction, then merge.
  const K = 4;
  const upcomingTopItems = [
    ...upcomingReceivable.slice().sort((a, b) => getOutstandingAmount(b) - getOutstandingAmount(a)).slice(0, K),
    ...upcomingPayable.slice().sort((a, b) => getOutstandingAmount(b) - getOutstandingAmount(a)).slice(0, K)
  ]
    .map(toItem)
    .sort((a, b) => Number(b?.outstanding_amount ?? 0) - Number(a?.outstanding_amount ?? 0))
    .slice(0, 8);

  // Mixed top-N by urgency: take earliest due per direction, then merge.
  const cmpDue = (a, b) => String(a?.due_date || '').localeCompare(String(b?.due_date || ''));
  const upcomingTopItemsByDueDate = [
    ...upcomingReceivable
      .slice()
      .sort((a, b) => {
        const cmp = cmpDue(a, b);
        if (cmp !== 0) return cmp;
        return getOutstandingAmount(b) - getOutstandingAmount(a);
      })
      .slice(0, K),
    ...upcomingPayable
      .slice()
      .sort((a, b) => {
        const cmp = cmpDue(a, b);
        if (cmp !== 0) return cmp;
        return getOutstandingAmount(b) - getOutstandingAmount(a);
      })
      .slice(0, K)
  ]
    .map(toItem)
    .sort((a, b) => {
      const cmp = String(a?.due_date || '').localeCompare(String(b?.due_date || ''));
      if (cmp !== 0) return cmp;
      return Number(b?.outstanding_amount ?? 0) - Number(a?.outstanding_amount ?? 0);
    })
    .slice(0, 8);

  const upcomingBuckets = [];
  {
    const tmp = new Map();
    for (const p of upcomingDue || []) {
      const dir = p?.direction || 'UNKNOWN';
      const days = p?.due_date ? Math.max(dayjs(p.due_date).diff(dayjs(today), 'day'), 0) : null;
      const bucket = bucketUpcoming(days);
      const key = `${dir}||${bucket}`;
      const prev = tmp.get(key) || { direction: dir, bucket, count: 0, amount: 0 };
      prev.count += 1;
      prev.amount += getOutstandingAmount(p);
      tmp.set(key, prev);
    }
    upcomingBuckets.push(...tmp.values());
  }

  // 支出类别：只统计 period 内已发生的 PAYABLE
  const payablePaid = (paidInPeriod || []).filter((p) => String(p?.direction || '').toUpperCase() === 'PAYABLE');
  const payableCatSums = sumMap(
    payablePaid,
    (p) => categorizePayable(p),
    (p) => getPaidCashAmount(p)
  );
  const payableTopCats = Array.from(payableCatSums.entries())
    .map(([category, cash_amount]) => ({ category, cash_amount }))
    .sort((a, b) => b.cash_amount - a.cash_amount)
    .slice(0, 10);

  const payableVendorSums = sumMap(
    payablePaid,
    (p) => counterpartyLabel(p),
    (p) => getPaidCashAmount(p)
  );
  const payableTopVendors = Array.from(payableVendorSums.entries())
    .map(([counterparty, cash_amount]) => ({ counterparty, cash_amount }))
    .sort((a, b) => b.cash_amount - a.cash_amount)
    .slice(0, 10);

  // 未来30天应付：分类 & 付款对象（用于 AP & Next 30 Days）
  const payableUpcoming = (upcomingDue || []).filter((p) => String(p?.direction || '').toUpperCase() === 'PAYABLE');
  const payableUpcomingCatSums = sumMap(
    payableUpcoming,
    (p) => categorizePayable(p),
    (p) => getOutstandingAmount(p)
  );
  const payableUpcomingTopCats = Array.from(payableUpcomingCatSums.entries())
    .map(([category, outstanding_amount]) => ({ category, outstanding_amount }))
    .sort((a, b) => b.outstanding_amount - a.outstanding_amount)
    .slice(0, 10);

  const payableUpcomingVendorSums = sumMap(
    payableUpcoming,
    (p) => counterpartyLabel(p),
    (p) => getOutstandingAmount(p)
  );
  const payableUpcomingTopVendors = Array.from(payableUpcomingVendorSums.entries())
    .map(([counterparty, outstanding_amount]) => ({ counterparty, outstanding_amount }))
    .sort((a, b) => b.outstanding_amount - a.outstanding_amount)
    .slice(0, 10);

  return {
    open_overdue: {
      count: openOverdue?.length || 0,
      total_outstanding_amount: summarizeOutstanding(openOverdue).total,
      by_direction: summarizeOutstanding(openOverdue).byDirection,
      aging_buckets: openOverdueBuckets,
      top_customers: openOverdueTopCustomers,
      top_items: openOverdueTopItems,
      top_items_by_overdue_days: openOverdueOldestItems
    },
    upcoming_due: {
      count: upcomingDue?.length || 0,
      total_outstanding_amount: summarizeOutstanding(upcomingDue).total,
      by_direction: summarizeOutstanding(upcomingDue).byDirection,
      aging_buckets: upcomingBuckets,
      top_items: upcomingTopItems,
      top_items_by_due_date: upcomingTopItemsByDueDate,
      payables_category_sums: payableUpcomingTopCats,
      payables_top_counterparties: payableUpcomingTopVendors
    },
    payables_paid_in_period: {
      category_sums: payableTopCats,
      top_counterparties: payableTopVendors
    }
  };
}

module.exports = {
  summarizeOutstanding,
  buildAggregatedListsFromPayments
};

