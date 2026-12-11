const dayjs = require('dayjs');
const { supabase } = require('../../../config/supabase');
const { toNullableNumber } = require('./numbers');

async function fetchOrgSettings(orgId) {
  const { data, error } = await supabase
    .from('organizations')
    .select('base_cash_balance, min_safe_balance, organization_name')
    .eq('id', orgId)
    .single();

  if (error) throw error;
  const baseCashBalance = toNullableNumber(data?.base_cash_balance);
  const minSafeBalance = toNullableNumber(data?.min_safe_balance);
  return {
    organizationName: data?.organization_name || null,
    baseCashBalance,
    minSafeBalance
  };
}

async function fetchPaymentTermsForInsight(orgId, startDate, endDate, today, upcomingEndDate, opts = {}) {
  const limit = Number(opts?.limit || 50);
  // 1) Open overdue：未结算 + 已过 due_date（今天 > due_date）
  const { data: openOverdue, error: openOverdueError } = await supabase
    .from('payment_terms')
    .select(
      `
      id,
      due_date,
      paid_date,
      amount,
      paid_amount,
      status,
      direction,
      stage_name,
      invoice_date,
      contracts(
        id,
        contract_number,
        title,
        customers(id, customer_name),
        projects(project_name)
      )
    `
    )
    .eq('organization_id', orgId)
    .neq('status', 'PAID') // 包含 NULL/PENDING/PARTIAL/OVERDUE
    .not('due_date', 'is', null)
    .lt('due_date', today)
    .order('due_date', { ascending: true })
    .limit(limit);

  if (openOverdueError) throw openOverdueError;

  // 2) Upcoming due：未来 30 天内（含）即将到期且未结算
  const { data: upcomingDue, error: upcomingDueError } = await supabase
    .from('payment_terms')
    .select(
      `
      id,
      due_date,
      paid_date,
      amount,
      paid_amount,
      status,
      direction,
      stage_name,
      invoice_date,
      contracts(
        id,
        contract_number,
        title,
        customers(id, customer_name),
        projects(project_name)
      )
    `
    )
    .eq('organization_id', orgId)
    .neq('status', 'PAID')
    .not('due_date', 'is', null)
    .gte('due_date', today)
    .lte('due_date', upcomingEndDate)
    .order('due_date', { ascending: true })
    .limit(limit);

  if (upcomingDueError) throw upcomingDueError;

  // 3) Paid/Partial within period：用于解释本周期现金流（实际发生的收/付）
  const { data: paidInPeriod, error: paidError } = await supabase
    .from('payment_terms')
    .select(
      `
      id,
      due_date,
      paid_date,
      amount,
      paid_amount,
      status,
      direction,
      stage_name,
      invoice_date,
      contracts(
        id,
        contract_number,
        title,
        customers(id, customer_name),
        projects(project_name)
      )
    `
    )
    .eq('organization_id', orgId)
    .not('paid_date', 'is', null)
    .gte('paid_date', startDate)
    .lte('paid_date', endDate)
    .in('status', ['PAID', 'PARTIAL'])
    .order('paid_date', { ascending: true })
    .limit(limit);

  if (paidError) throw paidError;

  // 4) Paid late：paid_date > due_date（已付款但晚付，属于履约/回款管理信号）
  const paidLateInPeriod = (paidInPeriod || []).filter((p) => {
    if (!p?.due_date || !p?.paid_date) return false;
    return dayjs(p.paid_date).isAfter(dayjs(p.due_date), 'day');
  });

  return {
    openOverdue: openOverdue || [],
    upcomingDue: upcomingDue || [],
    paidInPeriod: paidInPeriod || [],
    paidLateInPeriod
  };
}

async function fetchPaymentTermsByIds(orgId, ids) {
  const safeIds = Array.from(new Set((ids || []).filter(Boolean)));
  if (!safeIds.length) return [];

  const { data, error } = await supabase
    .from('payment_terms')
    .select(
      `
      id,
      due_date,
      paid_date,
      amount,
      paid_amount,
      status,
      direction,
      stage_name,
      invoice_date,
      contracts(
        id,
        contract_number,
        title,
        customers(id, customer_name),
        projects(project_name)
      )
    `
    )
    .eq('organization_id', orgId)
    .in('id', safeIds);

  if (error) throw error;
  return data || [];
}

async function fetchPaidPayablesInRange(orgId, startDate, endDate, opts = {}) {
  const limit = Number(opts?.limit || 2000);
  const { data, error } = await supabase
    .from('payment_terms')
    .select(
      `
      id,
      due_date,
      paid_date,
      amount,
      paid_amount,
      status,
      direction,
      stage_name,
      invoice_date,
      contracts(
        id,
        contract_number,
        title,
        customers(id, customer_name),
        projects(project_name)
      )
    `
    )
    .eq('organization_id', orgId)
    .eq('direction', 'PAYABLE')
    .not('paid_date', 'is', null)
    .gte('paid_date', startDate)
    .lte('paid_date', endDate)
    .in('status', ['PAID', 'PARTIAL'])
    .order('paid_date', { ascending: true })
    .limit(limit);

  if (error) throw error;
  return data || [];
}

async function countMissingDueDatePayables(orgId) {
  const { count, error } = await supabase
    .from('payment_terms')
    .select('id', { count: 'exact', head: true })
    .eq('organization_id', orgId)
    .eq('direction', 'PAYABLE')
    .neq('status', 'PAID')
    .is('due_date', null);

  if (error) throw error;
  return Number(count || 0) || 0;
}

async function fetchArHighRiskOverdueItems(orgId, today, opts = {}) {
  const limit = Number(opts?.limit || 500);
  const cutoff = dayjs(today).subtract(61, 'day').format('YYYY-MM-DD'); // overdue_days >= 61

  const { data, error } = await supabase
    .from('payment_terms')
    .select(
      `
      id,
      due_date,
      paid_date,
      amount,
      paid_amount,
      status,
      direction,
      stage_name,
      invoice_date,
      contracts(
        id,
        contract_number,
        title,
        customers(id, customer_name),
        projects(project_name)
      )
    `
    )
    .eq('organization_id', orgId)
    .eq('direction', 'RECEIVABLE')
    .neq('status', 'PAID')
    .not('due_date', 'is', null)
    .lt('due_date', today)
    .lte('due_date', cutoff)
    .order('due_date', { ascending: true })
    .limit(limit);

  if (error) throw error;
  return data || [];
}

async function tryFetchAggregatesViaRpc({ orgId, today, upcomingEndDate, startDate, endDate }) {
  // 优先走 DB 聚合：显著减少“取明细 -> stringify -> 塞 prompt”的 token 成本
  const { data, error } = await supabase.rpc('get_cashflow_insight_agg_v2', {
    p_org_id: orgId,
    p_today: today,
    p_upcoming_end: upcomingEndDate,
    p_paid_start: startDate,
    p_paid_end: endDate
  });

  if (error) return { ok: false, error };
  if (!data) return { ok: false, error: new Error('RPC returned empty data') };
  return { ok: true, data };
}

module.exports = {
  fetchOrgSettings,
  fetchPaymentTermsForInsight,
  fetchPaymentTermsByIds,
  fetchPaidPayablesInRange,
  countMissingDueDatePayables,
  fetchArHighRiskOverdueItems,
  tryFetchAggregatesViaRpc
};

