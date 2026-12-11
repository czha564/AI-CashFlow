const { supabase } = require('../../../config/supabase');
const dayjs = require('dayjs');
const quarterOfYear = require('dayjs/plugin/quarterOfYear');
dayjs.extend(quarterOfYear);

// ==========================================
// 1. System Date Driven
// ==========================================
const getRollingTimeWindows = () => {
  const now = dayjs(); 
  
  const lastQuarterStart = now.subtract(1, 'quarter').startOf('quarter');
  const lastQuarterEnd = now.subtract(1, 'quarter').endOf('quarter');
  const lastYearQuarterStart = now.subtract(1, 'year').subtract(1, 'quarter').startOf('quarter');
  const lastYearQuarterEnd = now.subtract(1, 'year').subtract(1, 'quarter').endOf('quarter');
  
  return {
    today: now.format('YYYY-MM-DD'),
    past180DaysStart: now.subtract(180, 'day').format('YYYY-MM-DD'),
    future180DaysEnd: now.add(180, 'day').format('YYYY-MM-DD'),
    lastMonthStart: now.subtract(1, 'month').startOf('month').format('YYYY-MM-DD'),
    lastMonthEnd: now.subtract(1, 'month').endOf('month').format('YYYY-MM-DD'),
    lastQuarterStart: lastQuarterStart.format('YYYY-MM-DD'),
    lastQuarterEnd: lastQuarterEnd.format('YYYY-MM-DD'),
    lastYearQuarterStart: lastYearQuarterStart.format('YYYY-MM-DD'),
    lastYearQuarterEnd: lastYearQuarterEnd.format('YYYY-MM-DD'),
    quarterLabel: `${lastQuarterStart.format('MMM')} - ${lastQuarterEnd.format('MMM YYYY')}`,
    lastYearMonthStart: now.subtract(1, 'year').subtract(1, 'month').startOf('month').format('YYYY-MM-DD'),
    lastYearMonthEnd: now.subtract(1, 'year').subtract(1, 'month').endOf('month').format('YYYY-MM-DD'),
  };
};

// ==========================================
// 2. Data Fetchers
// ==========================================
// Fetch baseline stats over past 180 days
async function fetchBaselineStats(orgId, startDate) {
  const { data, error } = await supabase
    .from('payment_terms')
    .select(`amount, contracts!inner ( cashflow_type, direction, customer_id )`)
    .eq('organization_id', orgId)
    .eq('contracts.direction', 'PAYABLE') 
    .gte('due_date', startDate) 
    .lt('due_date', dayjs().format('YYYY-MM-DD'));

  if (error) throw error;

  let total = 0;
  let fixed = 0;
  let variable = 0;

  const activeCustomerIds = new Set();
  const months = Math.max(
    1,
    dayjs().diff(dayjs(startDate), 'month', true)
  );

  data.forEach(item => {
    const amt = Number(item.amount || 0);
    total += amt;

    if (item.contracts?.cashflow_type === 'FIXED') fixed += amt;
    if (item.contracts?.cashflow_type === 'VARIABLE') variable += amt;

    if (item.contracts?.customer_id) {
      activeCustomerIds.add(item.contracts.customer_id);
    }
  });

  return {
    avg_monthly_burn: total / months,
    involved_customer_ids: Array.from(activeCustomerIds),
    cost_structure: {
      fixed_total: fixed,
      variable_total: variable,
      fixed_ratio: total > 0 ? fixed / total : 0,
      variable_ratio: total > 0 ? variable / total : 0
    }
  };
}

// Fetch income, expense, net cash for two periods and calculate YoY growth
async function fetchPeriodComparison(orgId, label, t1Start, t1End, t2Start, t2End) {
  const getSum = async (start, end) => {
    const { data } = await supabase
      .from('payment_terms')
      .select('amount, contracts!inner(direction)')
      .eq('organization_id', orgId)
      .gte('due_date', start)
      .lte('due_date', end)
      .in('contracts.direction', ['RECEIVABLE', 'PAYABLE']);
          
    let income = 0, expense = 0;
    data?.forEach(d => {
      const val = Number(d.amount || 0);
      if (d.contracts.direction === 'RECEIVABLE') income += val;
      else expense += val;
    });
    return { income, expense, net: income - expense };
  };

  const [curr, prev] = await Promise.all([
    getSum(t1Start, t1End), 
    getSum(t2Start, t2End)
  ]);

  const calcGrowth = (c, p) => {
    if (!p || p === 0) return c > 0 ? '+100%' : '0%';
    const growth = ((c - p) / Math.abs(p)) * 100;
    return (growth > 0 ? '+' : '') + growth.toFixed(1) + '%';
  };

  return {
    period: label,
    income: { amount: curr.income, growth_yoy: calcGrowth(curr.income, prev.income) },
    expense: { amount: curr.expense, growth_yoy: calcGrowth(curr.expense, prev.expense) },
    net_cash: { amount: curr.net, growth_yoy: calcGrowth(curr.net, prev.net) }
  };
}

// Fetch active (overdue + upcoming) transactions within futureEnd date
async function fetchActiveTransactions(orgId, futureEnd) {
  const { data, error } = await supabase
    .from('payment_terms')
    .select(`
      id, due_date, amount, status, paid_amount, paid_date,
      contracts ( id, title, customer_id, direction, customers (customer_name) )
    `)
    .eq('organization_id', orgId)
    .or(`status.eq.OVERDUE,and(status.in.(PENDING,PARTIAL),due_date.lte.${futureEnd})`)
    .order('due_date', { ascending: true });

  if (error) throw error;
  return data || [];
}

// Fetch top 5 largest expenses in the past 180 days
async function fetchTopExpenses(orgId, startDate) {
  const { data, error } = await supabase
    .from('payment_terms')
    .select(`
      id, amount, due_date, paid_amount, paid_date,
      contracts!inner ( title, direction, customers (customer_name) )
    `)
    .eq('organization_id', orgId)
    .eq('contracts.direction', 'PAYABLE')
    .gte('due_date', startDate)
    .order('amount', { ascending: false })
    .limit(5);

  if (error) throw error;

  return (data || []).map(item => ({
    vendor: item.contracts?.customers?.customer_name || 'Unknown',
    contract_title: item.contracts?.title || 'No Title',
    paid_amount: Number(item.paid_amount || 0),
    paid_date: item.paid_date,
    remaining_amount: Number(item.amount || 0) - Number(item.paid_amount || 0),
    amount: Number(item.amount || 0),
    due_date: item.due_date,
    payment_id: item.id
  }));
}

// Fetch customer insights
async function fetchCustomerInsights(orgId, customerIds) {
  if (!customerIds.length) return [];
  const { data } = await supabase
    .from('view_customer_behavior_stats')
    .select('customer_id, customer_name, in_avg_overdue_days, in_total_amount')
    .eq('organization_id', orgId)
    .in('customer_id', customerIds);
  return data || [];
}

// Recent Net Cash Flow Trend
async function fetchRecentNetTrend(orgId, days) {
  const start = dayjs().subtract(days, 'day').format('YYYY-MM-DD');
  const { data } = await supabase
    .from('payment_terms')
    .select('amount, contracts!inner(direction)')
    .eq('organization_id', orgId)
    .gte('due_date', start)
    .lte('due_date', dayjs().format('YYYY-MM-DD'));

  let income = 0, expense = 0;
  data?.forEach(d => {
    const val = Number(d.amount || 0);
    if (d.contracts.direction === 'RECEIVABLE') income += val;
    else expense += val;
  });

  return { period_days: days, income, expense, net: income - expense };
}

// Receivables and Payables breakdown
async function fetchARAPBreakdown(orgId, startDate) {
  const { data } = await supabase
    .from('payment_terms')
    .select('amount, contracts!inner(direction)')
    .eq('organization_id', orgId)
    .gte('due_date', startDate);

  let ar = 0, ap = 0;
  data?.forEach(d => {
    const val = Number(d.amount || 0);
    if (d.contracts.direction === 'RECEIVABLE') ar += val;
    else ap += val;
  });

  return { receivable: ar, payable: ap };
}

// Counterparty concentration (top 5)
async function fetchCounterpartyConcentration(orgId, startDate) {
  const { data } = await supabase
    .from('payment_terms')
    .select(`
      amount,
      contracts!inner(direction, customer_id, customers(customer_name))
    `)
    .eq('organization_id', orgId)
    .gte('due_date', startDate);

  const map = {};
  data?.forEach(d => {
    const key = d.contracts?.customer_id || 'UNKNOWN';
    map[key] = (map[key] || 0) + Number(d.amount || 0);
  });

  const sorted = Object.entries(map)
    .sort((a,b) => b[1] - a[1])
    .slice(0, 5)
    .map(([id, total]) => ({ counterparty_id: id, total }));

  return sorted;
}

async function fetchActualCashflow(orgId, start, end) {
  const { data, error } = await supabase
    .from('payment_terms')
    .select(`
      amount, 
      paid_amount, 
      status, 
      paid_date,
      due_date,
      contracts!inner ( title, direction, customers (customer_name) )
    `)
    .eq('organization_id', orgId)
    // Logic: only consider records where paid_amount > 0 and payment occurred within this month
    .gt('paid_amount', 0)
    .gte('paid_date', start)
    .lte('paid_date', end);

  if (error) throw error;
  return data;
}

// ==========================================
// 3. Core Financial Context Assembler
// ==========================================
async function getFinancialContext(orgId, asObject = false) {
try { 
  const t = getRollingTimeWindows();

  const { data: orgData } = await supabase
    .from('organizations')
    .select('base_cash_balance, min_safe_balance')
    .eq('id', orgId)
    .single();
  
  const currentBalance = Number(orgData?.base_cash_balance || 0);
  const minSafeBalance = Number(orgData?.min_safe_balance || 0);

  const [
    baselineStats,
    activeTransactions,
    topExpenses,
    monthStats,
    quarterStats,
    trend30,
    trend90,
    arapStats,
    concentrationStats,
    actualCashflowStats
  ] = await Promise.all([
    fetchBaselineStats(orgId, t.past180DaysStart),
    fetchActiveTransactions(orgId, t.future180DaysEnd),
    fetchTopExpenses(orgId, t.past180DaysStart),
    fetchPeriodComparison(orgId, "Last Month", t.lastMonthStart, t.lastMonthEnd, t.lastYearMonthStart, t.lastYearMonthEnd),
    fetchPeriodComparison(orgId, `Last Quarter (${t.quarterLabel})`, t.lastQuarterStart, t.lastQuarterEnd, t.lastYearQuarterStart, t.lastYearQuarterEnd),
    fetchRecentNetTrend(orgId, 30),
    fetchRecentNetTrend(orgId, 90),
    fetchARAPBreakdown(orgId, t.past180DaysStart),
    fetchCounterpartyConcentration(orgId, t.past180DaysStart),
    fetchActualCashflow(orgId, t.past180DaysStart, t.today)
  ]);

  const futureCustomerIds = activeTransactions
    .filter(txn => txn.contracts?.customer_id)
    .map(txn => txn.contracts.customer_id);
  
  const allCustomerIds = [...new Set([
    ...baselineStats.involved_customer_ids, 
    ...futureCustomerIds
  ])];

  const customerStats = await fetchCustomerInsights(orgId, allCustomerIds);

  const overdueItems = [];
  const upcomingItems = [];
  
  activeTransactions.forEach(txn => {
    const custStat = customerStats.find(c => c.customer_id === txn.contracts?.customer_id);
    const item = {
      client_name: txn.contracts?.customers?.customer_name || 'Unknown',
      title: txn.contracts?.title || 'Unknown',
      amount: Number(txn.amount || 0),
      paid_amount: Number(txn.paid_amount || 0),
      paid_date: txn.paid_date,
      remaining_amount: Number(txn.amount || 0) - Number(txn.paid_amount || 0),
      due_date: txn.due_date,
      direction: txn.contracts?.direction,
      risk_hint: (txn.contracts?.direction === 'RECEIVABLE' && custStat?.in_avg_overdue_days > 10) 
        ? `High Risk: Avg delay ${Math.round(custStat.in_avg_overdue_days)} days` 
        : 'Normal'
    };

    if (txn.status === 'OVERDUE' || dayjs(txn.due_date).isBefore(dayjs())) {
      overdueItems.push(item);
    } else if (txn.status === 'PENDING' || txn.status === 'PARTIAL') {
      upcomingItems.push(item);
    }
  });

      // Use the actual net cash flow of the last 90 days as the primary source for burn
      let avgBurn;

      const netBurn90 = trend90?.net ?? 0; // trend90.net < 0 indicates burning cash

      if (netBurn90 < 0) {
        // Last 3 months actually burning cash
        avgBurn = Math.abs(netBurn90 / 3);
      } else if (baselineStats.avg_monthly_burn > 0) {
        // Fallback: use historical PAYABLE
        avgBurn = baselineStats.avg_monthly_burn;
      } else {
        // Worst fallback: prevent division by zero
        avgBurn = 1;
      }

  const totalRunwayMonths = currentBalance / avgBurn;
  const safeRunwayMonths = (currentBalance - minSafeBalance) / avgBurn;

  let healthStatus = "HEALTHY";
  let healthReason = "";

  if (currentBalance < minSafeBalance) {
    healthStatus = "BREACHED";
    healthReason = `Cash balance is BELOW safety threshold of $${minSafeBalance.toLocaleString()}. Immediate injection needed.`;
  } else if (safeRunwayMonths < 3) {
    healthStatus = "CRITICAL";
    healthReason = `Less than 3 months before hitting safety threshold.`;
  } else if (safeRunwayMonths < 6) {
    healthStatus = "WARNING";
    healthReason = `Less than 6 months before hitting safety threshold.`;
  } else {
    healthStatus = "HEALTHY";
    healthReason = `Strong buffer above safety threshold.`;
  }

  const contextData = {
    system_date: t.today,
    
    expense_analysis: {
      summary: "Top 5 single largest payments in the last 180 days.",
      top_single_payments: topExpenses
    },

    actual_payments_this_period: actualCashflowStats,

    
    health_diagnosis: {
      status: healthStatus,
      summary: healthReason,
      metrics: {
        current_cash: currentBalance,
        safety_threshold: minSafeBalance,
        avg_monthly_burn: Math.round(avgBurn),
        absolute_runway_months: totalRunwayMonths.toFixed(1),
        safe_runway_months: safeRunwayMonths.toFixed(1) 
      }
    },

    growth_trends: {
      monthly_yoy: monthStats,
      quarterly_yoy: quarterStats
    },
    
    urgent_actions: {
      count: overdueItems.length,
      items: overdueItems.slice(0, 7) 
    },
    
    forecast_future: {
      range: "Next 180 Days",
      summary: "Projected cash movements for next 6 months.",
      items: upcomingItems.slice(0, 30)
    },
    
    customer_risk_context: customerStats
      .filter(c => c.in_avg_overdue_days > 15)
      .map(c => ({ 
         name: c.customer_name, 
         avg_delay_days: c.in_avg_overdue_days,
         total_spent_with_us: c.in_total_amount 
      })),
    
    recent_cashflow: {
      last_30d: trend30,
      last_90d: trend90
    },

    cashflow_structure: {
      last_180d: arapStats
    },

    counterparty_concentration: concentrationStats,

    cost_structure: baselineStats.cost_structure
  };

    return asObject 
    ? contextData 
    : JSON.stringify(contextData, null, 2);
}

catch (error) {
    console.error('❌ FINANCIAL CONTEXT FAILURE DETAILS:');
    console.error('Error type:', error.constructor.name);
    console.error('Error message:', error.message);
    console.error('Error stack:', error.stack);
    console.error('Supabase error details:', error?.details || 'N/A');
    
    // 关键：记录哪个 Promise 失败
    if (error.message.includes('Promise.all')) {
      console.error('⚠️ One of the 11 parallel fetches failed!');
    }
    
    throw new Error(`Context fetch failed: ${error.message}`);
  } 
}

module.exports = { getFinancialContext };
