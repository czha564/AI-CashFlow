/**
 * Verify UI metrics for a seeded org by querying Supabase directly.
 *
 * Usage (PowerShell):
 *   cd backend
 *   $env:SUPABASE_URL="..."
 *   $env:SUPABASE_SERVICE_ROLE_KEY="..."
 *   $env:SEED_MANIFEST="scripts/manifests/leasing_broker_seed_xxxxxx_YYYYMMDD_HHmmss.json"
 *   node scripts/verify_seed_metrics.js
 *
 * Notes:
 * - Prints multiple calculation "interpretations":
 *   - Upcoming next30 (outstanding) -> matches cashflow insight queries
 *   - Period sums by due_date (scheduled cashflow)
 *   - Period sums by paid_date (actual cashflow)
 */

const fs = require('fs');
const path = require('path');
const dayjs = require('dayjs');
const isoWeek = require('dayjs/plugin/isoWeek');
dayjs.extend(isoWeek);

const { createClient } = require('@supabase/supabase-js');

function requireEnv(name) {
  const v = process.env[name];
  if (!v) throw new Error(`Missing env var: ${name}`);
  return v;
}

function parseManifest(p) {
  const abs = path.isAbsolute(p) ? p : path.join(process.cwd(), p);
  const raw = fs.readFileSync(abs, 'utf8');
  return { abs, json: JSON.parse(raw) };
}

function chunk(arr, size) {
  const out = [];
  for (let i = 0; i < (arr || []).length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

function upper(x) {
  return String(x || '').toUpperCase();
}

function outstandingAmount(r) {
  const amount = Number(r.amount || 0);
  const paid = Number(r.paid_amount || 0);
  const status = upper(r.status);
  if (status === 'PAID') return 0;
  if (status === 'PARTIAL') return Math.max(amount - paid, 0);
  return amount;
}

async function fetchAllPaymentTerms(supabase, orgId) {
  const pageSize = 1000;
  let from = 0;
  const all = [];
  while (true) {
    const { data, error } = await supabase
      .from('payment_terms')
      .select('id, contract_id, amount, paid_amount, status, direction, due_date, paid_date, invoice_date, stage_name')
      .eq('organization_id', orgId)
      .range(from, from + pageSize - 1);
    if (error) throw error;
    all.push(...(data || []));
    if (!data || data.length < pageSize) break;
    from += pageSize;
  }
  return all;
}

function sumUpcomingOutstanding(rows, dir, today, end) {
  return rows
    .filter((r) => upper(r.direction) === dir)
    .filter((r) => r.due_date && String(r.due_date) >= today && String(r.due_date) <= end)
    .filter((r) => upper(r.status) !== 'PAID')
    .reduce((s, r) => s + outstandingAmount(r), 0);
}

function sumPeriod(rows, dir, start, end, dateField, amountField) {
  return rows
    .filter((r) => upper(r.direction) === dir)
    .filter((r) => r[dateField] && String(r[dateField]) >= start && String(r[dateField]) <= end)
    .reduce((s, r) => s + Number(r[amountField] || 0), 0);
}

async function main() {
  const url = requireEnv('SUPABASE_URL');
  const serviceKey = requireEnv('SUPABASE_SERVICE_ROLE_KEY');
  const manifestPath = requireEnv('SEED_MANIFEST');

  const { abs, json: manifest } = parseManifest(manifestPath);
  const orgId = manifest?.org?.id;
  if (!orgId) throw new Error('Manifest missing org.id');

  const supabase = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });

  const today = dayjs().format('YYYY-MM-DD');
  const next30 = dayjs().add(30, 'day').format('YYYY-MM-DD');
  const weekStart = dayjs().startOf('isoWeek').format('YYYY-MM-DD');
  const weekEnd = dayjs().endOf('isoWeek').format('YYYY-MM-DD');
  const monthStart = dayjs().startOf('month').format('YYYY-MM-DD');
  const monthEnd = dayjs().endOf('month').format('YYYY-MM-DD');

  const rows = await fetchAllPaymentTerms(supabase, orgId);

  console.log('--- verify_seed_metrics ---');
  console.log('manifest:', abs);
  console.log('orgId:', orgId);
  console.log('rows:', rows.length);
  console.log('today:', today, 'next30:', next30);
  console.log('');

  const upAR = sumUpcomingOutstanding(rows, 'RECEIVABLE', today, next30);
  const upAP = sumUpcomingOutstanding(rows, 'PAYABLE', today, next30);
  console.log('[Next 30 days outstanding (by due_date, PAID excluded, PARTIAL uses remaining)]');
  console.log('Upcoming AR:', upAR.toFixed(2));
  console.log('Upcoming AP:', upAP.toFixed(2));
  console.log('');

  // Scheduled by due_date: sum(amount)
  const wInDue = sumPeriod(rows, 'RECEIVABLE', weekStart, weekEnd, 'due_date', 'amount');
  const wOutDue = sumPeriod(rows, 'PAYABLE', weekStart, weekEnd, 'due_date', 'amount');
  const mInDue = sumPeriod(rows, 'RECEIVABLE', monthStart, monthEnd, 'due_date', 'amount');
  const mOutDue = sumPeriod(rows, 'PAYABLE', monthStart, monthEnd, 'due_date', 'amount');

  console.log('[Scheduled (sum amount by due_date)]');
  console.log('Week:', weekStart, '→', weekEnd, 'In', wInDue.toFixed(2), 'Out', wOutDue.toFixed(2), 'Net', (wInDue - wOutDue).toFixed(2));
  console.log('Month:', monthStart, '→', monthEnd, 'In', mInDue.toFixed(2), 'Out', mOutDue.toFixed(2), 'Net', (mInDue - mOutDue).toFixed(2));
  console.log('');

  // Actual by paid_date: sum(paid_amount) for PAID/PARTIAL
  const paidRows = rows.filter((r) => ['PAID', 'PARTIAL'].includes(upper(r.status)));
  const wInPaid = sumPeriod(paidRows, 'RECEIVABLE', weekStart, weekEnd, 'paid_date', 'paid_amount');
  const wOutPaid = sumPeriod(paidRows, 'PAYABLE', weekStart, weekEnd, 'paid_date', 'paid_amount');
  const mInPaid = sumPeriod(paidRows, 'RECEIVABLE', monthStart, monthEnd, 'paid_date', 'paid_amount');
  const mOutPaid = sumPeriod(paidRows, 'PAYABLE', monthStart, monthEnd, 'paid_date', 'paid_amount');

  console.log('[Actual cash (sum paid_amount by paid_date, only PAID/PARTIAL)]');
  console.log('Week:', weekStart, '→', weekEnd, 'In', wInPaid.toFixed(2), 'Out', wOutPaid.toFixed(2), 'Net', (wInPaid - wOutPaid).toFixed(2));
  console.log('Month:', monthStart, '→', monthEnd, 'In', mInPaid.toFixed(2), 'Out', mOutPaid.toFixed(2), 'Net', (mInPaid - mOutPaid).toFixed(2));
  console.log('');

  // Sanity: list upcoming AP count if it's 0
  const upcomingApItems = rows
    .filter((r) => upper(r.direction) === 'PAYABLE')
    .filter((r) => r.due_date && String(r.due_date) >= today && String(r.due_date) <= next30)
    .filter((r) => upper(r.status) !== 'PAID');
  console.log('Upcoming AP item count:', upcomingApItems.length);
  if (upcomingApItems.length) {
    console.log('Upcoming AP sample (first 5):');
    console.log(
      upcomingApItems.slice(0, 5).map((r) => ({
        due_date: r.due_date,
        status: r.status,
        amount: r.amount,
        paid_amount: r.paid_amount,
        stage_name: r.stage_name
      }))
    );
  }

  // Compare with DB-side aggregate RPC used by insight generation (if installed)
  try {
    const rpc = await supabase.rpc('get_cashflow_insight_agg_v2', {
      p_org_id: orgId,
      p_today: today,
      p_upcoming_end: next30,
      p_paid_start: monthStart,
      p_paid_end: monthEnd
    });
    if (rpc.error) {
      console.log('\n[RPC get_cashflow_insight_agg_v2] error:', rpc.error.message);
    } else {
      const agg = rpc.data || {};
      const up = agg?.upcoming_due || {};
      const by = up?.by_direction || {};
      console.log('\n[RPC get_cashflow_insight_agg_v2 upcoming_due.by_direction]');
      console.log('raw by_direction:', by);
      console.log('PAYABLE:', by?.PAYABLE ?? by?.payable ?? 0);
      console.log('RECEIVABLE:', by?.RECEIVABLE ?? by?.receivable ?? 0);
    }
  } catch (e) {
    console.log('\n[RPC get_cashflow_insight_agg_v2] not available or failed.');
  }
}

main().catch((err) => {
  console.error('[verify] FAILED:', err?.message || err);
  process.exit(1);
});

