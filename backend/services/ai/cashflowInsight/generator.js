const { geminiConverseText, normalizeGeminiError } = require('../geminiText');
const { computeInsightInputs } = require('./inputs');
const { getDateRange } = require('./dateRange');

const INSIGHT_CACHE_TTL_MS = 14 * 24 * 60 * 60 * 1000; // 14 days

// Bump this when the insight text "module schema" changes so month caches auto-invalidate.
const INSIGHT_SCHEMA_VERSION = 11;

// month 的结果缓存 & 并发去重（降低 Gemini 频控概率，保证“生成后稳定”）
const monthInsightCache = new Map(); // key -> { value, expiresAt }
const monthInsightInflight = new Map(); // key -> Promise

function isIncompleteInsightText(t) {
  const s = String(t || '').trim();
  if (!s) return true;
  if (s === 'ERROR: INCOMPLETE_OUTPUT') return true;
  // For the modular format, require the key sections to exist.
  if (!/Action Plan\b/i.test(s)) return true;
  if (!/To Collect\b/i.test(s)) return true;
  if (!/To Pay\b/i.test(s)) return true;
  // Risk section schema: Cash flow health + Outlook + Risk alerts
  if (!/Cash flow health\b/i.test(s)) return true;
  if (!/Outlook\b/i.test(s)) return true;
  if (!/Risk alerts\b/i.test(s)) return true;
  if (s.length < 220) return true;
  return false;
}

function normalizeInsightText(raw) {
  let s = String(raw || '');
  // Strip simple markdown bold markers which sometimes leak into plain text
  s = s.replace(/\*\*(.+?)\*\*/g, '$1');

  // Drop common preamble lines like "Okay, here's..." to keep UI clean
  s = s.replace(/^\s*(okay|alright)[^\n]*\n+/i, '');
  s = s.replace(/^\s*here'?s[^\\n]*\n+/i, '');

  // Normalize headings (allow fullwidth colon)
  s = s.replace(/^\s*Action Plan\s*[:：]?\s*$/gim, 'Action Plan:');
  s = s.replace(/^\s*To Collect\s*\(?.*?\)?\s*[:：]?\s*$/gim, (m) =>
    m.toLowerCase().includes('collect') ? 'To Collect (AR):' : m
  );
  s = s.replace(/^\s*To Pay\s*\(?.*?\)?\s*[:：]?\s*$/gim, (m) =>
    m.toLowerCase().includes('pay') ? 'To Pay (AP):' : m
  );
  // Legacy: keep but do not enforce in the new schema
  s = s.replace(/^\s*Risk Watchlist\s*[:：]?\s*$/gim, 'Risk Watchlist:');
  // Normalize the new risk section titles too
  s = s.replace(/^\s*Cash flow health\s*[:：]?\s*$/gim, 'Cash flow health:');
  s = s.replace(/^\s*Outlook\s*\(?.*30.*60.*\)?\s*[:：]?\s*$/gim, 'Outlook (next 30–60 days):');
  s = s.replace(/^\s*Risk alerts\s*[:：]?\s*$/gim, 'Risk alerts:');

  // Normalize bullet prefixes without truncating count
  s = s
    .split(/\r?\n/)
    .map((line) => {
      const t = line.trimEnd();
      const trimmed = t.trimStart();
      const m =
        trimmed.match(/^[-–—•*▪▫]\s+(.+)$/) ||
        trimmed.match(/^\d+[.)]\s+(.+)$/);
      if (m && m[1]) return `- ${m[1].trim()}`;
      return t;
    })
    .join('\n')
    .trim();

  return s;
}

function stripDuplicateTitlePrefix(line, titleRe) {
  const s = String(line || '').trim();
  if (!s) return s;
  return s.replace(titleRe, '').trim();
}

function normalizeRiskSectionContent(fullText) {
  const raw = String(fullText || '');
  const lines = raw.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const t = String(lines[i] || '').trim();
    // If the model accidentally repeats the title on the content line, strip it.
    if (/^Cash flow health:\s*$/i.test(t)) {
      const next = lines[i + 1] ?? '';
      lines[i + 1] = stripDuplicateTitlePrefix(next, /^Cash flow health:\s*/i);
    }
    if (/^Outlook\s*\(next\s*30[\s–-]*60\s*days\)\s*:\s*$/i.test(t)) {
      const next = lines[i + 1] ?? '';
      lines[i + 1] = stripDuplicateTitlePrefix(
        next,
        /^Outlook\s*\(next\s*30[\s–-]*60\s*days\)\s*:\s*/i
      );
    }
  }
  return lines.join('\n');
}

function hasEnoughNumericEvidence(text) {
  // Rough heuristic: require multiple numbers to appear in the analysis body
  const head = String(text || '').split(/Action Plan:/i)[0] || '';
  const nums = head.match(/[\d]+(?:[.,][\d]+)*/g) || [];
  return nums.length >= 6;
}

function hasRequiredEvidenceMarkers(text) {
  const head = String(text || '').split(/Action Plan:/i)[0] || '';
  const hasTop5 = /top\s*[- ]?\s*5/i.test(head) || /top5/i.test(head);
  const hasRiskBucket = /(61\s*[-–]\s*90|90\+|61-90\+|risk_bucket)/i.test(head);
  const hasTerms = /\bterm(s)?\b/i.test(head) || /\bp90\b/i.test(head);
  const hasUpcomingPayables = /(upcoming|next)\s+\d+\s+days/i.test(head) || /upcoming_due/i.test(head) || /\bpayable(s)?\b/i.test(head);
  return hasTop5 && hasRiskBucket && hasTerms && hasUpcomingPayables;
}

function fmtMoney(n) {
  return `$${Math.round(Number(n || 0)).toLocaleString('en-US')}`;
}

function fmtMoneySigned(n) {
  const x = Number(n || 0);
  const abs = Math.abs(Math.round(x)).toLocaleString('en-US');
  return x < 0 ? `-$${abs}` : `$${abs}`;
}

function buildArOverdueDeterministic({ metrics }) {
  const ov = metrics?.open_overdue || {};
  const byDir = ov?.by_direction || {};
  const ovAR = byDir.RECEIVABLE ?? byDir.receivable ?? 0;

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

  const fmtItem = (it, idx) => {
    const name = it?.customer_name || it?.contract_title || it?.contract_number || 'UNMAPPED_COUNTERPARTY';
    const money = fmtMoney(it?.outstanding_amount);
    const due = it?.due_date ? String(it.due_date) : 'n/a';
    const days = it?.overdue_days != null ? `${Math.round(Number(it.overdue_days))} days` : 'n/a';
    return `  - ${idx + 1}) ${name} — ${money} (due ${due}, overdue ${days})`;
  };

  const lines = [];
  lines.push(`1. Open overdue: ${fmtMoney(ovAR)}`);

  lines.push(`2. AR overdue top 3 invoices by outstanding:`);
  if (topByAmount.length) lines.push(...topByAmount.map((it, i) => fmtItem(it, i)));
  else lines.push('  - None identified from evidence.');

  lines.push(`3. AR overdue oldest top 3 invoices:`);
  if (topByOverdue.length) lines.push(...topByOverdue.map((it, i) => fmtItem(it, i)));
  else lines.push('  - None identified from evidence.');

  return lines.join('\n');
}

function buildApNext30Deterministic({ metrics }) {
  const up = metrics?.upcoming_due || {};
  const byDir = up?.by_direction || {};
  const upAP = byDir.PAYABLE ?? byDir.payable ?? 0;
  const missingDue = Number(up?.missing_due_date_payables_count || 0) || 0;

  const topItems = Array.isArray(up?.top_items) ? up.top_items : [];
  const topByAmount = topItems
    .filter((it) => String(it?.direction || '').toUpperCase() === 'PAYABLE')
    .filter((it) => it?.due_date) // defensive: missing due_date are excluded from the scope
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

  const fmtItem = (it, idx) => {
    // For AP cards, show only counterparty/company name (do not fall back to contract title/number).
    const name = it?.customer_name || 'UNMAPPED_COUNTERPARTY';
    const money = fmtMoney(it?.outstanding_amount);
    const due = it?.due_date ? String(it.due_date) : 'n/a';
    const days =
      it?.days_until_due != null ? `${Math.round(Number(it.days_until_due))} days` : 'n/a';
    return `  - ${idx + 1}) ${name} — ${money} (due ${due}, due in ${days})`;
  };

  const lines = [];
  const note = missingDue > 0 ? ` (excluded ${missingDue} unpaid AP invoices missing due_date)` : '';
  lines.push(`1. Upcoming AP (next 30 days): ${fmtMoney(upAP)}${note}`);

  lines.push(`2. AP top 3 open items by outstanding:`);
  if (topByAmount.length) lines.push(...topByAmount.map((it, i) => fmtItem(it, i)));
  else lines.push('  - None identified from evidence.');

  lines.push(`3. AP most urgent top 3 open items (earliest due):`);
  if (urgentItems.length) lines.push(...urgentItems.map((it, i) => fmtItem(it, i)));
  else lines.push('  - None identified from evidence.');

  return lines.join('\n');
}

function buildArNext30Deterministic({ metrics }) {
  const up = metrics?.upcoming_due || {};
  const byDir = up?.by_direction || {};
  const upAR = byDir.RECEIVABLE ?? byDir.receivable ?? 0;

  const topItems = Array.isArray(up?.top_items) ? up.top_items : [];
  const upcomingAr = topItems
    .filter((it) => String(it?.direction || '').toUpperCase() === 'RECEIVABLE')
    .filter((it) => it?.due_date);

  const topByAmount = upcomingAr
    .slice()
    .sort((a, b) => Number(b?.outstanding_amount ?? 0) - Number(a?.outstanding_amount ?? 0))
    .slice(0, 3);

  const urgentItems = (Array.isArray(up?.top_items_by_due_date) ? up.top_items_by_due_date : upcomingAr)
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

  const fmtItem = (it, idx) => {
    const name = it?.customer_name || it?.contract_title || it?.contract_number || 'UNMAPPED_COUNTERPARTY';
    const money = fmtMoney(it?.outstanding_amount);
    const due = it?.due_date ? String(it.due_date) : 'n/a';
    const days =
      it?.days_until_due != null ? `${Math.round(Number(it.days_until_due))} days` : 'n/a';
    return `  - ${idx + 1}) ${name} — ${money} (due ${due}, due in ${days})`;
  };

  const lines = [];
  lines.push(`1. Upcoming AR (next 30 days): ${fmtMoney(upAR)}`);

  lines.push(`2. AR top 3 open items by outstanding:`);
  if (topByAmount.length) lines.push(...topByAmount.map((it, i) => fmtItem(it, i)));
  else lines.push('  - None identified from evidence.');

  lines.push(`3. AR most urgent top 3 open items (earliest due):`);
  if (urgentItems.length) lines.push(...urgentItems.map((it, i) => fmtItem(it, i)));
  else lines.push('  - None identified from evidence.');

  return lines.join('\n');
}

function buildArAgingBucketsDeterministic({ metrics }) {
  const ov = metrics?.open_overdue || {};
  const byDir = ov?.by_direction || {};
  const ovAR = Number(byDir.RECEIVABLE ?? byDir.receivable ?? 0) || 0;

  const bucketOrder = ['0-15', '16-30', '31-45', '46-60', '61-90', '90+'];
  const buckets = Array.isArray(ov?.aging_buckets) ? ov.aging_buckets : [];
  const arBucketSums = new Map(bucketOrder.map((b) => [b, 0]));
  for (const b of buckets) {
    if (String(b?.direction || '').toUpperCase() !== 'RECEIVABLE') continue;
    const key = String(b?.bucket || '').trim();
    if (!arBucketSums.has(key)) continue;
    arBucketSums.set(key, Number(arBucketSums.get(key) || 0) + Number(b?.amount ?? b?.amt ?? 0));
  }

  const lines = [];
  lines.push('1. AR overdue aging buckets (amount):');
  for (const k of bucketOrder) {
    const label = k === '90+' ? '90+ days' : `${k} days`;
    lines.push(`- ${label}: ${fmtMoney(arBucketSums.get(k) || 0)}`);
  }

  return {
    text: lines.join('\n'),
    bucketOrder,
    arBucketSums,
    ovAR
  };
}

function buildArAgingRiskPrompt({ bucketOrder, arBucketSums, ovAR, thresholds }) {
  const P = Number(thresholds?.highRiskSharePct ?? 20);
  const Q = Number(thresholds?.largestBucketSharePct ?? 40);

  const total = Math.max(Number(ovAR || 0), 0);
  const amt61_90 = Number(arBucketSums.get('61-90') || 0);
  const amt90 = Number(arBucketSums.get('90+') || 0);
  const highRiskShare = total > 0 ? (amt61_90 + amt90) / total : 0;

  let largestBucket = '0-15';
  let largestAmt = -1;
  for (const b of bucketOrder) {
    const amt = Number(arBucketSums.get(b) || 0);
    if (amt > largestAmt) {
      largestAmt = amt;
      largestBucket = b;
    }
  }
  const largestShare = total > 0 ? largestAmt / total : 0;

  const pct1 = `${(highRiskShare * 100).toFixed(1)}%`;
  const pct2 = `${(largestShare * 100).toFixed(1)}%`;

  const facts = [
    `Total AR open overdue: ${fmtMoney(total)}.`,
    ...bucketOrder.map((b) => `Bucket ${b}: ${fmtMoney(arBucketSums.get(b) || 0)}.`),
    `High-risk share (61-90 + 90+): ${pct1}. Threshold: ${P}%.`,
    `Largest bucket: ${largestBucket} with share ${pct2}. Threshold: ${Q}%.`
  ];

  const prompt = [
    'You are a finance analyst writing for a business user.',
    'Write in clear, professional English.',
    '',
    'Task: Write "Risk reminders" for AR overdue aging buckets.',
    'Output rules (strict):',
    '- 2 to 4 sentences, one short paragraph.',
    '- Cautious / risk-aware tone. No action plan.',
    '- Do NOT mention any company/contract/customer names.',
    '- Do NOT introduce any new numbers. Use only the FACTS values verbatim.',
    '- Must explicitly state whether High-risk share is above or below the 20% threshold, and whether Largest bucket share is above or below the 40% threshold.',
    '',
    'FACTS (copy values exactly; do not change formatting):',
    ...facts.map((l) => `- ${l}`)
  ].join('\n');

  const allowedMoney = new Set(bucketOrder.map((b) => fmtMoney(arBucketSums.get(b) || 0)));
  allowedMoney.add(fmtMoney(total));
  const allowedPct = new Set([pct1, pct2, `${P}%`, `${Q}%`]);

  return {
    prompt,
    facts: { total, highRiskSharePct: pct1, largestBucket, largestBucketSharePct: pct2, P, Q },
    allowedMoney,
    allowedPct
  };
}

function buildArAgingRiskFallback({ facts }) {
  // Deterministic fallback if the model violates numeric constraints (kept short & cautious).
  const hi = String(facts?.highRiskSharePct || 'n/a');
  const lb = String(facts?.largestBucket || 'n/a');
  const lbPct = String(facts?.largestBucketSharePct || 'n/a');
  const P = Number(facts?.P ?? 20);
  const Q = Number(facts?.Q ?? 40);
  return `High-risk aging (61-90 + 90+) is ${hi} versus the ${P}% threshold. The largest bucket is ${lb} at ${lbPct} versus the ${Q}% threshold. This aging profile indicates elevated timing uncertainty in collections relative to the thresholds.`;
}

function buildFixedVariableDeterministic({ metrics, dateRange }) {
  const fv = metrics?.payables_paid_in_period?.fixed_variable_by_supplier || null;
  if (!fv || !fv?.totals) return 'No paid AP expense was recorded for this month, so fixed vs variable cannot be evaluated.';

  const total = Number(fv?.totals?.total_cash_paid || 0);
  const fixed = Number(fv?.totals?.fixed_cash_paid || 0);
  const variable = Number(fv?.totals?.variable_cash_paid || 0);
  const fixedShare = Number(fv?.totals?.fixed_share || 0);
  const threshold = Number(fv?.threshold_pct ?? 20);

  if (total <= 0) return 'No paid AP expense was recorded for this month, so fixed vs variable cannot be evaluated.';

  const fmtPct = (x) => `${(Number(x || 0) * 100).toFixed(1)}%`;

  const monthLabel = (() => {
    const s = String(dateRange?.startDate || '').slice(0, 10);
    // Prefer "January 2026" style; fallback to YYYY-MM.
    try {
      const dayjs = require('dayjs');
      if (s) return dayjs(s).format('MMMM YYYY');
    } catch {}
    return s ? s.slice(0, 7) : 'this month';
  })();

  const fmtDelta = (r) => {
    const prev = Number(r?.prevAmt || 0);
    const curr = Number(r?.currAmt || 0);
    if (prev <= 0) return 'new';
    const pct = ((curr - prev) / Math.max(prev, 1)) * 100;
    const sign = pct >= 0 ? '+' : '';
    return `${sign}${pct.toFixed(0)}% vs prior`;
  };

  const rigidity = (() => {
    if (fixedShare >= 0.6) return 'more rigid';
    if (fixedShare <= 0.4) return 'more flexible';
    return 'mixed';
  })();

  const lines = [];
  lines.push(`1. Paid AP expense (${monthLabel}):`);
  lines.push(`- total: ${fmtMoney(total)}`);
  lines.push(`- fixed: ${fmtMoney(fixed)} (${fmtPct(fixedShare)})`);
  lines.push(`- variable: ${fmtMoney(variable)} (${fmtPct(1 - fixedShare)})`);
  lines.push(`Interpretation: this month's AP spend appears ${rigidity} (fixed vs variable split based on supplier stability, <= ${threshold}% change vs prior).`);

  const topFixed = Array.isArray(fv?.top_fixed_suppliers) ? fv.top_fixed_suppliers : [];
  const topVar = Array.isArray(fv?.top_variable_suppliers) ? fv.top_variable_suppliers : [];

  lines.push('2. Top suppliers (fixed vs variable):');
  lines.push('   Fixed (most stable):');
  if (topFixed.length) {
    topFixed.slice(0, 3).forEach((r, i) => {
      lines.push(`   - ${i + 1}) ${r.name}: ${fmtMoney(r.currAmt)} (${fmtDelta(r)})`);
    });
  } else {
    lines.push('   - None identified (no recurring suppliers within threshold).');
  }
  lines.push('   Variable (least stable):');
  if (topVar.length) {
    topVar.slice(0, 3).forEach((r, i) => {
      lines.push(`   - ${i + 1}) ${r.name}: ${fmtMoney(r.currAmt)} (${fmtDelta(r)})`);
    });
  } else {
    lines.push('   - None identified.');
  }

  return lines.join('\n');
}

async function generateWithModel({ prompt, model, temperature, maxTokens }) {
  return await geminiConverseText({
    prompt,
    model,
    temperature,
    maxTokens
  });
}

async function generateGeminiInsight({ orgId, timeframe }) {
  const { timeframeLabel, metrics, lists, dateRange, evidenceLines } = await computeInsightInputs({ orgId, timeframe });

  try {
    const flashModel = process.env.GEMINI_TEXT_MODEL || 'gemini-1.5-flash';
    const proModel = process.env.GEMINI_INSIGHT_MODEL || 'gemini-1.5-pro';

    const ym = dateRange.startDate.slice(0, 7);
    const dir = (x) => String(x?.direction || '').toUpperCase();

    // ---------- Action Plan (AI-ranked within deterministic candidate sets) ----------
    const fmtLineAr = (it, idx) => {
      const name = it?.customer_name || 'UNMAPPED_COUNTERPARTY';
      const money = fmtMoney(it?.outstanding_amount);
      const due = it?.due_date ? String(it.due_date) : 'n/a';
      const od = it?.overdue_days != null ? Math.round(Number(it.overdue_days)) : null;
      const odText = od != null ? `${od} days` : 'n/a';
      return `[AR${idx}] ${name} — ${money} (due ${due}, overdue ${odText})`;
    };
    const fmtLineAp = (it, idx) => {
      const name = it?.customer_name || 'UNMAPPED_COUNTERPARTY';
      const money = fmtMoney(it?.outstanding_amount);
      const due = it?.due_date ? String(it.due_date) : 'n/a';
      const du = it?.days_until_due != null ? Math.round(Number(it.days_until_due)) : null;
      const duText = du != null ? `${du} days` : 'n/a';
      return `[AP${idx}] ${name} — ${money} (due ${due}, due in ${duText})`;
    };

    const uniqById = (arr) => {
      const out = [];
      const seen = new Set();
      for (const it of arr || []) {
        const id = it?.id || null;
        const key = id ? String(id) : JSON.stringify(it);
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(it);
      }
      return out;
    };

    const ov = metrics?.open_overdue || {};
    const up = metrics?.upcoming_due || {};

    const arCandRaw = uniqById([...(ov?.top_items || []), ...(ov?.top_items_by_overdue_days || []), ...(lists?.open_overdue_top_items || [])])
      .filter((it) => dir(it) === 'RECEIVABLE')
      .filter((it) => it?.due_date)
      .slice(0, 12);

    const apCandRaw = uniqById([...(up?.top_items || []), ...(up?.top_items_by_due_date || []), ...(lists?.upcoming_due_top_items || [])])
      .filter((it) => dir(it) === 'PAYABLE')
      .filter((it) => it?.due_date)
      .slice(0, 12);

    const arCandidates = arCandRaw.map((it, i) => ({ it, line: fmtLineAr(it, i + 1) }));
    const apCandidates = apCandRaw.map((it, i) => ({ it, line: fmtLineAp(it, i + 1) }));

    const cash = metrics?.cash_safety || {};
    // NOTE: base_cash_balance is configured "opening cash" (not real-time). For a better approximation,
    // estimate closing cash using period net flow, then compare against min_safe_balance.
    const baseCash = cash?.base_cash_balance != null ? Number(cash.base_cash_balance) : null;
    const minSafe = cash?.min_safe_balance != null ? Number(cash.min_safe_balance) : null;
    const periodNet = metrics?.period_summary?.net != null ? Number(metrics.period_summary.net) : null;
    const periodInflow = metrics?.period_summary?.inflow != null ? Number(metrics.period_summary.inflow) : null;
    const periodOutflow = metrics?.period_summary?.outflow != null ? Number(metrics.period_summary.outflow) : null;
    const inflowChgPct = metrics?.period_summary?.inflowChangePct;
    const outflowChgPct = metrics?.period_summary?.outflowChangePct;
    const netChgPct = metrics?.period_summary?.netChangePct;
    const estClosingCash = baseCash != null && periodNet != null ? baseCash + periodNet : null;
    const estBufferMoney = estClosingCash != null && minSafe != null ? estClosingCash - minSafe : null;
    const upByDirAction = up?.by_direction || {};
    const upAPAction = Number(upByDirAction.PAYABLE || upByDirAction.payable || 0);
    const upBuckets = Array.isArray(up?.aging_buckets) ? up.aging_buckets : [];
    const ap15 = upBuckets
      .filter((b) => String(b?.direction || '').toUpperCase() === 'PAYABLE')
      .filter((b) => String(b?.bucket || '') === '0-15')
      .reduce((sum, b) => sum + Number(b?.amount ?? b?.amt ?? 0), 0);

    const top5Action = metrics?.open_overdue?.top5_concentration || {};
    const riskShareAction = Number(metrics?.open_overdue?.risk_bucket_share_61_90_plus || 0);

    // Extra FACTS for deeper, forward-looking risks (still verifiable)
    const ovByDirAction = ov?.by_direction || {};
    const ovARAction = Number(ovByDirAction.RECEIVABLE || ovByDirAction.receivable || 0);
    const ovBuckets = Array.isArray(ov?.aging_buckets) ? ov.aging_buckets : [];
    const arBucketAmt = (bucket) =>
      ovBuckets
        .filter((b) => String(b?.direction || '').toUpperCase() === 'RECEIVABLE')
        .filter((b) => String(b?.bucket || '') === bucket)
        .reduce((s, b) => s + Number(b?.amount ?? b?.amt ?? 0), 0);
    const ar90Amt = arBucketAmt('90+');
    const ar61_90Amt = arBucketAmt('61-90');

    const coverage = (due) => {
      if (estBufferMoney == null) return { ratio: null, headroom: null };
      const d = Number(due || 0);
      if (d <= 0) return { ratio: null, headroom: estBufferMoney };
      return { ratio: estBufferMoney / d, headroom: estBufferMoney - d };
    };
    const c15 = coverage(ap15);
    const c30 = coverage(upAPAction);
    const fmtRatio = (x) => (x == null ? 'n/a' : `${Number(x).toFixed(1)}x`);
    const fmtHead = (x) => (x == null ? 'n/a' : fmtMoneySigned(x));
    const fmtPct = (x) => (x == null || !Number.isFinite(Number(x)) ? 'n/a' : `${Number(x).toFixed(1)}%`);
    // Avoid surfacing awkward "(n/a)" in narrative when a % change is missing.
    const fmtPctParen = (x) => {
      const t = fmtPct(x);
      return t === 'n/a' ? '' : ` (${t})`;
    };

    const fv = metrics?.payables_paid_in_period?.fixed_variable_by_supplier;
    const fixedShare = fv?.totals?.fixed_share != null ? `${(Number(fv.totals.fixed_share) * 100).toFixed(1)}%` : 'n/a';

    const missingDue = Number(metrics?.upcoming_due?.missing_due_date_payables_count || 0);
    const terms = Array.isArray(metrics?.terms?.by_direction) ? metrics.terms.by_direction : [];
    const tRec = terms.find((x) => String(x?.direction || '').toUpperCase() === 'RECEIVABLE') || null;
    const p90Actual = tRec?.term_days_actual_p90 != null ? `${Math.round(Number(tRec.term_days_actual_p90))}d` : 'n/a';
    const p90Var = tRec?.term_variance_p90 != null ? `${Math.round(Number(tRec.term_variance_p90))}d` : 'n/a';
    const late = Array.isArray(metrics?.paid_late_in_period?.by_direction) ? metrics.paid_late_in_period.by_direction : [];
    const lateRec = late.find((x) => String(x?.direction || '').toUpperCase() === 'RECEIVABLE') || null;
    const lateMax = lateRec?.max_days_late != null ? `${Math.round(Number(lateRec.max_days_late))}d` : 'n/a';

    // Build FACTS dynamically: avoid forcing awkward "$0" / "n/a" into the narrative.
    const factsAction = [];
    if (periodInflow != null || periodOutflow != null || periodNet != null) {
      factsAction.push(
        `Period totals: inflow ${periodInflow != null ? fmtMoneySigned(periodInflow) : 'n/a'}, outflow ${periodOutflow != null ? fmtMoneySigned(periodOutflow) : 'n/a'}, net ${periodNet != null ? fmtMoneySigned(periodNet) : 'n/a'}.`
      );
    }
    if (inflowChgPct != null || outflowChgPct != null || netChgPct != null) {
      factsAction.push(
        `Period change vs prior: inflow ${fmtPct(inflowChgPct)}, outflow ${fmtPct(outflowChgPct)}, net ${fmtPct(netChgPct)}.`
      );
    }
    if (baseCash != null) factsAction.push(`Opening cash (configured): ${fmtMoneySigned(baseCash)}.`);
    if (minSafe != null) factsAction.push(`Minimum safe balance (configured): ${fmtMoneySigned(minSafe)}.`);
    if (periodNet != null) factsAction.push(`Period net cashflow (from summary): ${fmtMoneySigned(periodNet)}.`);
    if (estClosingCash != null) factsAction.push(`Estimated closing cash (opening + net): ${fmtMoneySigned(estClosingCash)}.`);
    if (estBufferMoney != null) factsAction.push(`Estimated cash above min safe (closing - min safe): ${fmtMoneySigned(estBufferMoney)}.`);

    const ap15Has = Number(ap15 || 0) > 0;
    const ap30Has = Number(upAPAction || 0) > 0;
    if (ap15Has) factsAction.push(`Upcoming AP due (next 15 days): ${fmtMoney(ap15)}.`);
    if (ap30Has) factsAction.push(`Upcoming AP due (next 30 days): ${fmtMoney(upAPAction)}.`);
    if (estBufferMoney != null && (ap15Has || ap30Has)) {
      factsAction.push(
        `AP coverage: 15 days ${fmtRatio(c15.ratio)} (headroom ${fmtHead(c15.headroom)}); 30 days ${fmtRatio(c30.ratio)} (headroom ${fmtHead(c30.headroom)}).`
      );
    }

    if (ovARAction != null && Number(ovARAction || 0) > 0) factsAction.push(`Open overdue AR total: ${fmtMoney(ovARAction)}.`);
    if (Number(ar90Amt || 0) > 0 || Number(ar61_90Amt || 0) > 0) {
      factsAction.push(`AR 90+ amount: ${fmtMoney(ar90Amt)}. AR 61-90 amount: ${fmtMoney(ar61_90Amt)}.`);
    }
    if (top5Action?.receivable != null) factsAction.push(`AR Top-5 concentration share: ${Math.round(Number(top5Action.receivable) * 100)}%.`);
    if (riskShareAction != null) factsAction.push(`AR high-risk aging share (61-90 + 90+): ${(riskShareAction * 100).toFixed(1)}%.`);
    if (missingDue > 0) factsAction.push(`Data quality: missing due_date on unpaid AP invoices: ${missingDue}.`);
    if (p90Actual !== 'n/a' || p90Var !== 'n/a') factsAction.push(`Terms (RECEIVABLE): p90 actual=${p90Actual}, p90 variance=${p90Var}.`);
    if (lateMax !== 'n/a') factsAction.push(`Paid-late signal (RECEIVABLE): max days late=${lateMax}.`);
    if (fixedShare !== 'n/a') factsAction.push(`Fixed vs Variable (supplier stability): fixed share=${fixedShare}.`);

    const buildActionPlanPrompt = () => {
      const arLines = arCandidates.map((x) => `- ${x.line}`).join('\n') || '- (none)';
      const apLines = apCandidates.map((x) => `- ${x.line}`).join('\n') || '- (none)';
      const divider = '--------------------------------------------------';

      return [
        'You are a finance analyst writing for a business user.',
        'Write in clear, professional English. Full sentences.',
        '',
        'Task: Produce an "Action Plan" and a "Risk Watchlist".',
        'You must choose which items matter most for (A) short-term cash coverage vs the minimum safe balance and (B) forecast volatility/uncertainty.',
        '',
        'Guidelines (aim to follow; do not force content if evidence is missing):',
        '- Prefer to pick up to 3 AR lines from AR CANDIDATES, and up to 3 AP lines from AP CANDIDATES.',
        '- If there are fewer than 3 candidates available for a section, list all available candidates (1–2). If none are available, output exactly one bullet: "- None identified in evidence."',
        '- For each selected line, copy the candidate line EXACTLY (verbatim) as a single bullet line. Do NOT add ":" or any extra text on the bullet line.',
        '- After the 3 bullets under To Collect, add a blank line, then a title line "Collection rationale:", then put ONE paragraph (at least 3 sentences) on the next line.',
        '- After the 3 bullets under To Pay, add a blank line, then a title line "Payables rationale:", then put ONE paragraph (at least 3 sentences) on the next line.',
        '- In Payables rationale, FIRST explain why delaying payment can be costly (e.g., late fees, service disruption, supplier relationship / credit impact), THEN quantify the impact on cash safety vs the minimum safe balance using FACTS numbers (estimated cash above min safe, upcoming AP due 15/30 days, coverage/headroom).',
        '- Make the rationale easy to understand: include one plain-English sentence explaining what the 15/30 day headroom means (e.g., "After covering AP due in the next 15/30 days, the remaining buffer above the minimum safe balance would be ...").',
        '- If the selected bullets contain aging/due phrasing (e.g., "overdue X days", "due in X days", or "due YYYY-MM-DD"), you should reference it briefly in the rationale. If not available, do NOT force it.',
        '- The paragraph lines must NOT start with "-" and must be written on a single line (no extra line breaks).',
        '- Do NOT invent any new dates, amounts, or percentages. Only use numbers present in FACTS and copied candidate lines.',
        '- Do NOT mention categories.',
        '- Risk section must be structured into three blocks: "Cash flow health", "Outlook (next 30–60 days)", and "Risk alerts".',
        '- Do NOT output a title line "Risk Watchlist:". Only output the three titles listed above.',
        '- Each title must be on its own line, and its content must be on the next line.',
        `- Immediately before "Cash flow health:", output a divider line exactly as: "${divider}"`,
        '- Insert ONE blank line before "Outlook (next 30–60 days):" and ONE blank line before "Risk alerts:"',
        '- Cash flow health content: professional finance tone (e.g., liquidity / timing pressure / cushion / predictability). Do NOT explain what the minimum safe balance is. Use FACTS numbers when they are meaningful; if a metric is n/a or clearly not informative, skip it and keep the wording qualitative rather than forcing awkward numbers. At least 3 sentences, single line.',
        '- Outlook content (next 30–60 days): focus on aging deterioration risk (roll-forward into older buckets, 90+ exposure, collectability uncertainty) and how it can tighten liquidity / reduce predictability. Do NOT discuss data completeness here. Use FACTS numbers when available; otherwise keep it qualitative. At least 3 sentences, single line.',
        '- Risk alerts: output the title "Risk alerts:" and then exactly 3 bullets. Put any data completeness / missing due_date risk here (not in Outlook). Each bullet: cautious/risk-aware tone, forward-looking (next 30–60 days), no action plan steps.',
        '- Where meaningful, reference FACTS numbers to ground the narrative. If a metric is missing or uninformative (e.g., n/a or zero-only), do NOT force it—keep the language qualitative and professional.',
        '',
        'Output format (strict):',
        'Action Plan:',
        'To Collect (AR):',
        '- <copy one AR candidate line verbatim>',
        '- <...>',
        '- <...>',
        '',
        'Collection rationale:',
        '<One paragraph (single line, no leading "-", at least 3 sentences) explaining quantified rationale/impact on coverage vs min safe>',
        'To Pay (AP):',
        '- <copy one AP candidate line verbatim>',
        '- <...>',
        '- <...>',
        '',
        'Payables rationale:',
        '<One paragraph (single line, no leading "-", at least 3 sentences) explaining quantified rationale/impact on coverage vs min safe>',
        divider,
        'Cash flow health:',
        '<One paragraph (single line, at least 3 sentences) summarizing current cash flow health using FACTS numbers>',
        '',
        'Outlook (next 30–60 days):',
        '<One paragraph (single line, at least 3 sentences) focusing on aging deterioration risk using FACTS numbers>',
        '',
        'Risk alerts:',
        '- <Risk>: <Trigger sentence>. <Impact sentence>.',
        '- <...>',
        '- <...>',
        '',
        'FACTS (copy values exactly; do not change formatting):',
        ...factsAction.map((l) => `- ${l}`),
        '',
        'AR CANDIDATES (copy lines exactly; pick 3):',
        arLines,
        '',
        'AP CANDIDATES (copy lines exactly; pick 3):',
        apLines
      ].join('\n');
    };

    const addActionPlanDividers = (text) => {
      const divider = '--------------------------------------------------';
      let s = String(text || '');
      // Insert divider between To Collect and To Pay
      s = s.replace(/\n(To Pay\b)/i, `\n${divider}\n$1`);
      // Insert divider between To Pay and Risk Watchlist
      s = s.replace(/\n(Risk Watchlist\b)/i, `\n${divider}\n$1`);
      return s;
    };

    const safeCall = async (p, model, maxTokens) => {
      try {
        const t = await generateWithModel({ prompt: p, model, temperature: 0.1, maxTokens });
        return normalizeInsightText(t);
      } catch {
        return '';
      }
    };

    const looksComplete = (s) => {
      const t = String(s || '').trim();
      if (!t) return false;
      // Sections are intentionally concise now.
      if (t.length < 80) return false;
      if (/unavailable|n\/a/i.test(t)) return false;
      if (!/[.!?]["')\]]?\s*$/.test(t)) return false;
      return true;
    };

    const stripLeadingSectionTitle = (text, title) => {
      const s = String(text || '').trim();
      if (!s) return s;
      const lines = s.split(/\r?\n/);
      const cleaned = [];
      let started = false;
      for (const line of lines) {
        const t = String(line || '').trim();
        if (!started) {
          if (!t) continue;
          // Drop common mini-preambles inside sections
          if (/^here\s+(is|are)\b/i.test(t) || /^here['’]?s\b/i.test(t)) continue;
          const normalized = t.replace(/[:：]+$/, '').trim().toLowerCase();
          const titleNorm = String(title || '').trim().toLowerCase();
          if (normalized === titleNorm) continue;
          started = true;
        }
        cleaned.push(line);
      }
      return cleaned.join('\n').trim();
    };

    const withFacts = (prompt, factsLines) => {
      const facts = (factsLines || []).filter(Boolean);
      if (!facts.length) return prompt;
      return (
        `${prompt}\n\n` +
        `FACTS (use these numbers only; if anything conflicts, trust FACTS):\n` +
        `${facts.map((l) => `- ${l}`).join('\n')}\n\n` +
        `Hard rules:\n` +
        `- Do not mix AR and AP numbers across sections.\n` +
        `- Use only these aging buckets if you mention buckets: 0-15, 16-30, 31-45, 46-60, 61-90, 90+.\n`
      ).trim();
    };

    const buildArOverdueFallback = () => {
      const ovTotal = metrics?.open_overdue?.total_outstanding_amount || 0;
      const ovByDir = metrics?.open_overdue?.by_direction || {};
      const ovAR = ovByDir.RECEIVABLE || 0;
      const riskShare = Number(metrics?.open_overdue?.risk_bucket_share_61_90_plus || 0);
      const top5 = metrics?.open_overdue?.top5_concentration || {};
      const names = (lists?.open_overdue_top_customers || [])
        .filter((x) => String(x?.direction || '').toUpperCase() === 'RECEIVABLE')
        .slice(0, 3)
        .map((x) => `${x.customer_name} (${fmtMoney(x.outstanding_amount)})`);
      return [
        `Open overdue totals ${fmtMoney(ovTotal)}, with AR at ${fmtMoney(ovAR)}.`,
        `High-risk AR aging (61–90 + 90+) accounts for ${(riskShare * 100).toFixed(1)}% of open overdue AR.`,
        `Receivable concentration (Top-5 share) is ${top5?.receivable != null ? `${Math.round(Number(top5.receivable) * 100)}%` : 'not available from evidence'}.`,
        names.length ? `Largest overdue counterparties include ${names.join(', ')}.` : 'Top overdue counterparties were not available from the evidence.',
        'Priority is to prevent roll-forward into 90+ by escalating follow-ups on the largest balances first.'
      ].join(' ');
    };

    const buildApNext30Fallback = () => {
      const upTotal = metrics?.upcoming_due?.total_outstanding_amount || 0;
      const upByDir = metrics?.upcoming_due?.by_direction || {};
      const upAP = upByDir.PAYABLE || 0;
      const pays = (lists?.upcoming_payables_top_counterparties || []).slice(0, 3).map((x) => `${x.counterparty} (${fmtMoney(x.outstanding_amount)})`);
      const out = [];
      out.push(`Upcoming due in the next 30 days totals ${fmtMoney(upTotal)}, with AP at ${fmtMoney(upAP)}.`);
      if (pays.length) out.push(`Largest payables are to ${pays.join(', ')}.`);
      if (!pays.length) out.push('No top pay counterparties were identified from the available evidence.');
      out.push('Sequence payments against the AR collection plan to avoid liquidity shocks.');
      return out.join(' ');
    };

    const buildAgingFallback = () => {
      const riskShare = Number(metrics?.open_overdue?.risk_bucket_share_61_90_plus || 0);
      const agingBuckets = metrics?.open_overdue?.aging_buckets || [];
      const arBuckets = Array.isArray(agingBuckets)
        ? agingBuckets
            .filter((b) => String(b?.direction || '').toUpperCase() === 'RECEIVABLE')
            .sort((a, b) => Number(b?.amount || b?.amt || 0) - Number(a?.amount || a?.amt || 0))
            .slice(0, 3)
            .map((b) => `${b.bucket}: ${fmtMoney(b.amount ?? b.amt)} (${b.count ?? b.cnt} items)`)
        : [];
      return [
        arBuckets.length ? `Largest AR overdue aging buckets are ${arBuckets.join(', ')}.` : 'AR aging buckets were not available from the evidence.',
        `High-risk AR (61–90 + 90+) represents ${(riskShare * 100).toFixed(1)}% of open overdue AR.`,
        'A heavier mix in older buckets increases cash timing uncertainty and typically requires tighter follow-up cadence and escalation.'
      ].join(' ');
    };

    const buildFixedVariableFallback = () => {
      const paidCats = lists?.payables_paid_category_sums || [];
      const fixedSet = new Set(['RENT_LEASE', 'SALARY_WAGES', 'TAX', 'UTILITIES', 'INSURANCE', 'LOAN_INTEREST', 'SOFTWARE_SUBS']);
      const paidFixed = paidCats.filter((x) => fixedSet.has(String(x?.category || '').toUpperCase())).reduce((s, x) => s + Number(x?.cash_amount || 0), 0);
      const paidVar = paidCats.filter((x) => !fixedSet.has(String(x?.category || '').toUpperCase())).reduce((s, x) => s + Number(x?.cash_amount || 0), 0);
      const paidTot = paidFixed + paidVar;
      if (paidTot <= 0) return 'No payables were paid in this period, so fixed vs variable spend cannot be evaluated from cash payments.';
      return [
        `Paid payables split into Fixed ${fmtMoney(paidFixed)} (${((paidFixed / paidTot) * 100).toFixed(1)}%) and Variable ${fmtMoney(paidVar)} (${((paidVar / paidTot) * 100).toFixed(1)}%).`,
        'A higher fixed share reduces short-term controllability, while variable spend typically offers faster levers for cash preservation and forecasting improvement.'
      ].join(' ');
    };

    const buildDeterministicActionAndRisk = () => {
      // Rule-based fallback: use the same candidate sets and pick top-3 by amount for AR,
      // and top-3 earliest due for AP (ties: larger amount first).
      const arPicked = arCandidates
        .slice()
        .sort((a, b) => Number(b?.it?.outstanding_amount ?? 0) - Number(a?.it?.outstanding_amount ?? 0))
        .slice(0, 3);
      const apPicked = apCandidates
        .slice()
        .sort((a, b) => {
          const da = String(a?.it?.due_date || '');
          const db = String(b?.it?.due_date || '');
          const cmp = da.localeCompare(db);
          if (cmp !== 0) return cmp;
          return Number(b?.it?.outstanding_amount ?? 0) - Number(a?.it?.outstanding_amount ?? 0);
        })
        .slice(0, 3);

      const arLines = arPicked.length
        ? arPicked.map((x) => `- ${x.line.replace(/^\[AR\d+\]\s*/, '')}`)
        : ['- None identified in evidence.'];

      const apLines = apPicked.length
        ? apPicked.map((x) => `- ${x.line.replace(/^\[AP\d+\]\s*/, '')}`)
        : ['- None identified in evidence.'];

      const ovTotal = metrics?.open_overdue?.total_outstanding_amount || 0;
      const riskShare = Number(metrics?.open_overdue?.risk_bucket_share_61_90_plus || 0);
      const top5 = metrics?.open_overdue?.top5_concentration || {};
      // Categories are intentionally not surfaced in Insight UI.
      // const upCats = (lists?.upcoming_payables_category_sums || []).slice(0, 1)[0];

      const pickRiskBullets = () => {
        const out = [];
        const apHas = Number(ap15 || 0) > 0 || Number(upAPAction || 0) > 0;
        if (apHas) {
          out.push(
            `- Liquidity coverage: Trigger is AP due ${fmtMoney(ap15)} (next 15 days) and ${fmtMoney(upAPAction)} (next 30 days) versus estimated cash above min safe ${estBufferMoney != null ? fmtMoneySigned(estBufferMoney) : 'n/a'}. Impact is tighter cash timing and higher short-term shortfall risk if inflows arrive later than expected.`
          );
        } else {
          out.push(
            `- Liquidity coverage: Near-term AP due appears light in the next 30 days based on available records. Impact is that liquidity risk may be driven more by delayed collections or unexpected outflows than scheduled payables.`
          );
        }

        const hasAging = Number(ar90Amt || 0) > 0 || (riskShareAction != null && riskShareAction > 0);
        if (hasAging) {
          out.push(
            `- AR roll-forward risk: Trigger is 90+ exposure ${Number(ar90Amt || 0) > 0 ? fmtMoney(ar90Amt) : 'elevated aging share'} and high-risk aging share ${(riskShareAction * 100).toFixed(1)}%. Impact is lower collectability and higher forecast uncertainty if large balances slip further in the next 30–60 days.`
          );
        } else if (top5Action?.receivable != null) {
          out.push(
            `- Concentration risk: Trigger is Top-5 AR concentration share ${Math.round(Number(top5Action.receivable) * 100)}%. Impact is higher volatility if one or two large counterparties delay payment, tightening cash timing over the next 30–60 days.`
          );
        } else {
          out.push(
            `- Collections timing risk: Trigger is limited collection timing visibility for outstanding receivables. Impact is wider cash timing variance and lower forecast confidence over the next 30–60 days.`
          );
        }

        if (missingDue > 0) {
          out.push(
            `- Data completeness: Trigger is missing due_date on unpaid AP invoices ${missingDue}. Impact is less reliable near-term cash timing until due dates are mapped, increasing planning uncertainty.`
          );
        } else if (lateMax !== 'n/a') {
          out.push(
            `- Payment discipline signal: Trigger is paid-late max days late=${lateMax}. Impact is a higher likelihood of timing slippage and reforecast churn over the next 30–60 days.`
          );
        } else if (p90Var !== 'n/a') {
          out.push(
            `- Terms volatility: Trigger is receivable term variance p90=${p90Var}. Impact is greater uncertainty in cash arrival timing, widening the planning range over the next 30–60 days.`
          );
        } else {
          out.push(
            `- Forecast confidence: Trigger is limited historical evidence for payment timing patterns. Impact is a need for a more conservative cash buffer and wider scenario ranges over the next 30–60 days.`
          );
        }
        return out.slice(0, 3);
      };

      const risks = pickRiskBullets();

      const netChgText = fmtPct(netChgPct);
      const netChgClause = netChgText === 'n/a' ? '' : ` with change vs prior net ${netChgText}`;
      const inflowChgParen = fmtPctParen(inflowChgPct);
      const outflowChgParen = fmtPctParen(outflowChgPct);

      const healthSummaryBody =
        estBufferMoney != null
          ? `Overall liquidity is shaped by current cash flow generation and near-term timing pressure. Period net is ${periodNet != null ? fmtMoneySigned(periodNet) : 'n/a'}${netChgClause}, alongside inflow ${periodInflow != null ? fmtMoneySigned(periodInflow) : 'n/a'}${inflowChgParen} and outflow ${periodOutflow != null ? fmtMoneySigned(periodOutflow) : 'n/a'}${outflowChgParen}. Near-term payables remain the main timing constraint (AP due ${fmtMoney(ap15)} next 15 days; ${fmtMoney(upAPAction)} next 30 days) against an estimated liquidity cushion of ${fmtMoneySigned(estBufferMoney)}. This mix suggests cash timing is manageable but sensitive to slippage in the next 15–30 days.`
          : `Overall liquidity is shaped by current cash flow generation and near-term timing pressure. Period net is ${periodNet != null ? fmtMoneySigned(periodNet) : 'n/a'}${netChgClause}, alongside inflow ${periodInflow != null ? fmtMoneySigned(periodInflow) : 'n/a'}${inflowChgParen} and outflow ${periodOutflow != null ? fmtMoneySigned(periodOutflow) : 'n/a'}${outflowChgParen}. Near-term payables remain the main timing constraint (AP due ${fmtMoney(ap15)} next 15 days; ${fmtMoney(upAPAction)} next 30 days), but the liquidity cushion versus policy settings is n/a from the available configuration. This makes the current picture more conservative and increases reliance on on-time collections.`;

      const outlookBody =
        estBufferMoney != null
          ? `The key risk is aging deterioration—once balances roll from 61–90 into 90+, collectability typically weakens and forecast error widens. Current exposure is anchored by a 90+ amount of ${fmtMoney(ar90Amt)} and a high-risk aging share (61–90 + 90+) of ${(riskShareAction * 100).toFixed(1)}%, which can change quickly if follow-ups slip. If larger overdue items roll forward, liquidity can tighten even if period totals look stable, because cash arrival becomes less predictable.`
          : `The key risk is aging deterioration—once balances roll from 61–90 into 90+, collectability typically weakens and forecast error widens. Current exposure is anchored by a 90+ amount of ${fmtMoney(ar90Amt)} and a high-risk aging share (61–90 + 90+) of ${(riskShareAction * 100).toFixed(1)}%, which can change quickly if follow-ups slip. Without a verified liquidity cushion, any roll-forward can translate into sharper timing pressure and reduced predictability.`;


      const anyAr = arPicked.length > 0;
      const anyAp = apPicked.length > 0;
      const hasOverduePhrase = arPicked.some((x) => /overdue\s+\d+\s+days/i.test(String(x?.line || '')));
      const hasDueInPhrase = apPicked.some((x) => /due\s+in\s+\d+\s+days/i.test(String(x?.line || '')));

      const collectRationaleBody =
        estBufferMoney != null
          ? `Collections are highlighted because delayed receivables can tighten liquidity even when period totals look stable${hasOverduePhrase ? ' (especially items already "overdue … days")' : ''}. Estimated cash above the minimum safe balance is ${fmtMoneySigned(estBufferMoney)}. If upcoming payables are material (next 15/30 days ${fmtMoney(ap15)} / ${fmtMoney(upAPAction)}), the remaining headroom above the safety line after those windows is ${fmtHead(c15.headroom)} / ${fmtHead(c30.headroom)}; if payables are light, the main benefit of faster collections is reducing forecast uncertainty. Where evidence is limited${anyAr ? '' : ' (no AR candidates identified)'}, keep the focus on improving cash timing predictability over the next 30–60 days.`
          : `Collections are highlighted because receivable timing is a major driver of near-term liquidity and forecast predictability${hasOverduePhrase ? ' (especially items already "overdue … days")' : ''}. Cash safety versus policy settings is n/a from the available configuration, so avoid over-quantifying the cushion and focus on directional risk: later collections increase short-term cash shortfall likelihood and widen the 30–60 day planning range. Where evidence is limited${anyAr ? '' : ' (no AR candidates identified)'}, keep the commentary high-level rather than forcing metrics.`;

      const divider = '--------------------------------------------------';

      const payablesRationaleBody =
        estBufferMoney != null
          ? `Payables are included because near-term due items can be relatively rigid and delaying can be costly (late fees, service disruption, supplier relationship / credit impact)${hasDueInPhrase ? ', especially when the "due in … days" window is short' : ''}. Estimated cash above the minimum safe balance is ${fmtMoneySigned(estBufferMoney)}. If near-term AP due is meaningful (next 15/30 days ${fmtMoney(ap15)} / ${fmtMoney(upAPAction)}), the headroom after covering those windows is ${fmtHead(c15.headroom)} / ${fmtHead(c30.headroom)}; if AP due is minimal, the main risk shifts to unexpected outflows or delayed collections. Where evidence is limited${anyAp ? '' : ' (no AP candidates identified)'}, keep the rationale general rather than forcing timing specifics.`
          : `Payables are included because delaying can be costly (late fees, service disruption, supplier relationship / credit impact)${hasDueInPhrase ? ', especially when the "due in … days" window is short' : ''}. Cash safety versus policy settings is n/a from the available configuration, so avoid over-quantifying the cushion. Where evidence is limited${anyAp ? '' : ' (no AP candidates identified)'}, keep the message focused on timing discipline and forecast conservatism over the next 30–60 days.`;

      return (
        `Action Plan:\n` +
        `To Collect (AR):\n${arLines.join('\n')}\n\nCollection rationale:\n${collectRationaleBody}\n` +
        `To Pay (AP):\n${apLines.join('\n')}\n\nPayables rationale:\n${payablesRationaleBody}\n\n` +
        `${divider}\n` +
        `Cash flow health:\n${healthSummaryBody}\n\n` +
        `Outlook (next 30–60 days):\n${outlookBody}\n\n` +
        `Risk alerts:\n${risks.join('\n')}`
      );
    };

    const ovTotal = metrics?.open_overdue?.total_outstanding_amount || 0;
    const ovByDir = metrics?.open_overdue?.by_direction || {};
    const ovAR = ovByDir.RECEIVABLE || 0;
    const ovAP = ovByDir.PAYABLE || 0;
    const upTotal = metrics?.upcoming_due?.total_outstanding_amount || 0;
    const upByDir = metrics?.upcoming_due?.by_direction || {};
    const upAP = upByDir.PAYABLE || 0;
    const riskShare = Number(metrics?.open_overdue?.risk_bucket_share_61_90_plus || 0);
    const top5 = metrics?.open_overdue?.top5_concentration || {};
    // Categories are intentionally not surfaced in Insight UI.
    // const topApCat = (lists?.upcoming_payables_category_sums || [])[0] || null;

    const factsAr = [
      `Open overdue total (all): ${fmtMoney(ovTotal)}.`,
      `Open overdue AR: ${fmtMoney(ovAR)}.`,
      `High-risk AR share (61–90 + 90+): ${(riskShare * 100).toFixed(1)}%.`,
      `Top-5 AR concentration share: ${top5?.receivable != null ? `${Math.round(Number(top5.receivable) * 100)}%` : 'n/a'}.`
    ];

    const factsAp = [
      `Upcoming due next 30 days total (all): ${fmtMoney(upTotal)}.`,
      `Upcoming AP (next 30 days): ${fmtMoney(upAP)}.`
    ];

    const agingBuckets = metrics?.open_overdue?.aging_buckets || [];
    const arBuckets = Array.isArray(agingBuckets)
      ? agingBuckets
          .filter((b) => String(b?.direction || '').toUpperCase() === 'RECEIVABLE')
          .slice()
          .sort((a, b) => Number(b?.amount || b?.amt || 0) - Number(a?.amount || a?.amt || 0))
          .slice(0, 3)
      : [];
    const factsAging = [
      `Open overdue AR total: ${fmtMoney(ovARAction)}.`,
      `High-risk AR share (61–90 + 90+): ${(riskShare * 100).toFixed(1)}%.`,
      arBuckets.length
        ? `Largest AR aging buckets: ${arBuckets.map((b) => `${b.bucket} ${fmtMoney(b.amount ?? b.amt)}`).join(', ')}.`
        : 'AR aging buckets: none identified.'
    ];

    const paidCats = lists?.payables_paid_category_sums || [];
    const fixedSet = new Set(['RENT_LEASE', 'SALARY_WAGES', 'TAX', 'UTILITIES', 'INSURANCE', 'LOAN_INTEREST', 'SOFTWARE_SUBS']);
    const paidFixed = paidCats.filter((x) => fixedSet.has(String(x?.category || '').toUpperCase())).reduce((s, x) => s + Number(x?.cash_amount || 0), 0);
    const paidVar = paidCats.filter((x) => !fixedSet.has(String(x?.category || '').toUpperCase())).reduce((s, x) => s + Number(x?.cash_amount || 0), 0);
    const paidTot = paidFixed + paidVar;
    const factsFv = [
      `Paid payables (cash) fixed: ${fmtMoney(paidFixed)}.`,
      `Paid payables (cash) variable: ${fmtMoney(paidVar)}.`,
      paidTot > 0 ? `Fixed share: ${((paidFixed / paidTot) * 100).toFixed(1)}%. Variable share: ${((paidVar / paidTot) * 100).toFixed(1)}%.` : 'No paid payables recorded in period.'
    ];

    // AR Overdue: deterministic 1/2/3/4 checklist (AR-only, verifiable)
    let arText = buildArOverdueDeterministic({ metrics });

    // AP & Next 30 Days: deterministic 1/2/3/4 checklist (AP-only, verifiable)
    let apText = buildApNext30Deterministic({ metrics });

    // AR & Next 30 Days: deterministic 1/2/3/4 checklist (AR-only, verifiable)
    let arNextText = buildArNext30Deterministic({ metrics });

    // Overdue Aging (AR only): deterministic buckets + AI-generated (constrained) risk reminders
    const agingDet = buildArAgingBucketsDeterministic({ metrics });
    const riskCtx = buildArAgingRiskPrompt({
      bucketOrder: agingDet.bucketOrder,
      arBucketSums: agingDet.arBucketSums,
      ovAR: agingDet.ovAR,
      thresholds: { highRiskSharePct: 20, largestBucketSharePct: 40 }
    });

    const violatesAllowedMoneySet = (text, allowed) => {
      const s = String(text || '');
      const monies = s.match(/-?\$\d{1,3}(?:,\d{3})*(?:\.\d{2})?/g) || [];
      return monies.some((m) => !allowed.has(m));
    };
    const violatesAllowedPctSet = (text, allowed) => {
      const s = String(text || '');
      // Validate both percentage-style signals and ratio-style signals (e.g. "1.2x").
      const pcts = s.match(/\b\d+(?:\.\d+)?%/g) || [];
      const ratios = s.match(/\b\d+(?:\.\d+)?x\b/g) || [];
      return [...pcts, ...ratios].some((p) => !allowed.has(p));
    };

    let riskText = await safeCall(riskCtx.prompt, proModel, 260);
    // Validate: no new numbers, and must include both computed shares + thresholds.
    if (
      !riskText ||
      violatesAllowedMoneySet(riskText, riskCtx.allowedMoney) ||
      violatesAllowedPctSet(riskText, riskCtx.allowedPct) ||
      !String(riskText).includes(String(riskCtx.facts.highRiskSharePct)) ||
      !String(riskText).includes(String(riskCtx.facts.largestBucketSharePct)) ||
      !String(riskText).includes(`${riskCtx.facts.P}%`) ||
      !String(riskText).includes(`${riskCtx.facts.Q}%`)
    ) {
      riskText = buildArAgingRiskFallback({ facts: riskCtx.facts });
    }

    let agingText = [agingDet.text, '', '2. Risk reminders:', riskText.trim()].join('\n');
    agingText = stripLeadingSectionTitle(agingText, 'Overdue Aging');

    // Fixed vs Variable: deterministic (supplier stability) to avoid category assumptions
    let fvText = buildFixedVariableDeterministic({ metrics, dateRange });
    fvText = stripLeadingSectionTitle(fvText, 'Fixed vs Variable');

    // Action Plan + Risk Watchlist: Gemini must choose ONLY from deterministic candidate sets.
    const normMoney = (x) => fmtMoney(Number(x || 0));
    const allowedDates = new Set();
    const allowedMoney = new Set();
    const allowedNames = new Set();
    const allowedLinesAr = new Set(arCandidates.map((x) => x.line));
    const allowedLinesAp = new Set(apCandidates.map((x) => x.line));
    for (const it of [...arCandidates.map((x) => x.it), ...apCandidates.map((x) => x.it)]) {
      if (it?.due_date) allowedDates.add(String(it.due_date));
      if (it?.outstanding_amount != null) allowedMoney.add(normMoney(it.outstanding_amount));
      if (it?.customer_name) allowedNames.add(String(it.customer_name));
    }
    // Also allow FACT numbers used in the prompt
    if (baseCash != null) allowedMoney.add(fmtMoneySigned(baseCash));
    if (minSafe != null) allowedMoney.add(fmtMoneySigned(minSafe));
    if (periodNet != null) allowedMoney.add(fmtMoneySigned(periodNet));
    if (periodInflow != null) allowedMoney.add(fmtMoneySigned(periodInflow));
    if (periodOutflow != null) allowedMoney.add(fmtMoneySigned(periodOutflow));
    if (estClosingCash != null) allowedMoney.add(fmtMoneySigned(estClosingCash));
    if (estBufferMoney != null) allowedMoney.add(fmtMoneySigned(estBufferMoney));
    if (c15.headroom != null) allowedMoney.add(fmtMoneySigned(c15.headroom));
    if (c30.headroom != null) allowedMoney.add(fmtMoneySigned(c30.headroom));
    allowedMoney.add(normMoney(ap15));
    allowedMoney.add(normMoney(upAPAction));

    const allowedPct = new Set();
    if (top5Action?.receivable != null) allowedPct.add(`${Math.round(Number(top5Action.receivable) * 100)}%`);
    allowedPct.add(`${(riskShareAction * 100).toFixed(1)}%`);
    if (estBufferMoney != null) {
      if (c15.ratio != null) allowedPct.add(`${Number(c15.ratio).toFixed(1)}x`);
      if (c30.ratio != null) allowedPct.add(`${Number(c30.ratio).toFixed(1)}x`);
    }
    if (inflowChgPct != null && Number.isFinite(Number(inflowChgPct))) allowedPct.add(`${Number(inflowChgPct).toFixed(1)}%`);
    if (outflowChgPct != null && Number.isFinite(Number(outflowChgPct))) allowedPct.add(`${Number(outflowChgPct).toFixed(1)}%`);
    if (netChgPct != null && Number.isFinite(Number(netChgPct))) allowedPct.add(`${Number(netChgPct).toFixed(1)}%`);

    const violatesAllowedDates = (text) => {
      const s = String(text || '');
      const dates = s.match(/\b\d{4}-\d{2}-\d{2}\b/g) || [];
      // If the model outputs any date not present in the DB-driven lists, treat as invalid.
      return dates.some((d) => !allowedDates.has(d));
    };

    const violatesAllowedMoney = (text) => {
      const s = String(text || '');
      const monies = s.match(/-?\$\d{1,3}(?:,\d{3})*(?:\.\d{2})?/g) || [];
      // We intentionally keep Action Plan numeric-light; any money should come from DB lists.
      return monies.some((m) => !allowedMoney.has(m));
    };

    const violatesAllowedPct = (text) => {
      const s = String(text || '');
      const pcts = s.match(/\b\d+(?:\.\d+)?%/g) || [];
      const ratios = s.match(/\b\d+(?:\.\d+)?x\b/g) || [];
      return [...pcts, ...ratios].some((p) => !allowedPct.has(p));
    };

    const parsePicked = (blockLines, allowedSet) => {
      const picked = [];
      for (const raw of blockLines) {
        const line = String(raw || '').trim();
        if (!line.startsWith('-')) continue;
        const body = line.replace(/^\-\s+/, '');
        // New schema: bullet line must be EXACTLY the candidate line, with no ":" suffix.
        if (body.includes(':')) return { ok: false, picked: [] };
        const candidate = body.trim();
        if (!allowedSet.has(candidate)) return { ok: false, picked: [] };
        picked.push(candidate);
      }
      // de-dup while preserving order
      const seen = new Set();
      const uniq = [];
      for (const p of picked) {
        if (seen.has(p)) continue;
        seen.add(p);
        uniq.push(p);
      }
      return { ok: true, picked: uniq };
    };

    const violatesRequiredEntities = (text, required) => {
      const s = String(text || '');
      return (required || []).some((r) => {
        if (r?.name && !s.includes(r.name)) return true;
        if (r?.money && !s.includes(r.money)) return true;
        if (r?.due && r.due !== 'UNKNOWN_DUE_DATE' && !s.includes(r.due)) return true;
        return false;
      });
    };

    let actionText = await safeCall(buildActionPlanPrompt(), proModel, 1200);

    const stripMarkers = (s) =>
      String(s || '')
        .replace(/-\s*\[AR\d+\]\s*/g, '- ')
        .replace(/-\s*\[AP\d+\]\s*/g, '- ')
        .trim();

    const validatePicks = (fullText) => {
      const s = String(fullText || '');
      if (!/Action Plan\b/i.test(s) || !/To Collect\b/i.test(s) || !/To Pay\b/i.test(s) || !/Cash flow health\b/i.test(s) || !/Outlook\b/i.test(s) || !/Risk alerts\b/i.test(s)) return false;
      if (violatesAllowedDates(s) || violatesAllowedMoney(s) || violatesAllowedPct(s)) return false;
      // Allow n/a in narrative when evidence is missing; do not hard-fail.

      const lines = s.split(/\r?\n/);
      const idxCollect = lines.findIndex((l) => /To Collect\b/i.test(l));
      const idxPay = lines.findIndex((l) => /To Pay\b/i.test(l));
      // Risk section titles are independent now; find the first one.
      const idxRisk = lines.findIndex((l) => /Cash flow health\b/i.test(l));
      if (idxCollect < 0 || idxPay < 0 || idxRisk < 0) return false;

      const collectBlock = lines.slice(idxCollect + 1, idxPay);
      const payBlock = lines.slice(idxPay + 1, idxRisk);

      const c = parsePicked(collectBlock, allowedLinesAr);
      const p = parsePicked(payBlock, allowedLinesAp);
      if (!c.ok || !p.ok) return false;
      if (c.picked.length !== 3 || p.picked.length !== 3) return false;

      // Require one short paragraph (non-bullet, non-empty) after each section's 3 bullets.
      const titleEq = (line, title) =>
        String(line || '').trim().toLowerCase() === String(title || '').trim().toLowerCase();

      const isNoneIdentifiedOnly = (bullets) =>
        bullets.length === 1 && /^-\s*None identified in evidence\.\s*$/i.test(bullets[0]);

      const hasRationaleBlock = (blockLines, titleLine) => {
        const rows = (blockLines || []).map((x, i) => ({ i, raw: String(x ?? ''), t: String(x ?? '').trim() }));
        const bulletIdx = rows.filter((r) => r.t.startsWith('-')).map((r) => r.i);
        // Allow 1–3 bullets, or the special case "- None identified in evidence."
        const bullets = bulletIdx.map((i) => rows[i]?.t).filter(Boolean);
        const bulletCountOk = bulletIdx.length >= 1 && bulletIdx.length <= 3;
        if (!bulletCountOk) return false;
        if (!isNoneIdentifiedOnly(bullets) && bulletIdx.length > 0 && bulletIdx.length < 1) return false;

      const lastBullet = bulletIdx[bulletIdx.length - 1];
        let j = lastBullet + 1;
        let sawBlank = false;
        while (j < rows.length && !rows[j].t) {
          sawBlank = true;
          j++;
        }
        if (!sawBlank) return false; // require an empty line before the title
        if (j >= rows.length) return false;
        if (!titleEq(rows[j].raw, titleLine)) return false;
        const titleIdx = j;

        const paraIdx = titleIdx + 1;
        if (paraIdx >= rows.length) return false;
        const para = rows[paraIdx].t;
        if (!para) return false;
        if (para.startsWith('-')) return false;
        if (/^\d+[.)]\s+/.test(para)) return false;

        // After the paragraph line, allow only blank lines until the next section.
        for (let k = paraIdx + 1; k < rows.length; k++) {
          if (rows[k].t) return false;
        }
        return true;
      };
      if (!hasRationaleBlock(collectBlock, 'Collection rationale:')) return false;
      if (!hasRationaleBlock(payBlock, 'Payables rationale:')) return false;

      // Risk watchlist must have 3 bullets and reference multiple FACTS (at least 2 different money values and 1 percent/ratio)
      // Risk section format:
      // Cash flow health:
      // <paragraph line>
      // Outlook (next 30–60 days):
      // <paragraph line>
      // Risk alerts:
      // - ...
      // - ...
      // - ...
      const afterRisk = lines.slice(idxRisk + 1);
      // Disallow legacy header
      if (afterRisk.some((l) => /^\s*Risk Watchlist:\s*$/i.test(String(l || '').trim()))) return false;

      // Find title positions in the raw lines (so we can enforce blank lines / divider).
      const findIdx = (re) => afterRisk.findIndex((l) => re.test(String(l || '').trim()));
      const idxDivider = findIdx(/^\-{20,}$/);
      const idxHealthTitle = findIdx(/^Cash flow health:\s*$/i);
      const idxOutlookTitle = findIdx(/^Outlook\s*\(next\s*30[\s–-]*60\s*days\)\s*:\s*$/i);
      const idxAlertsTitle = findIdx(/^Risk alerts:\s*$/i);
      if (idxDivider < 0 || idxHealthTitle < 0 || idxOutlookTitle < 0 || idxAlertsTitle < 0) return false;
      if (!(idxDivider < idxHealthTitle && idxHealthTitle < idxOutlookTitle && idxOutlookTitle < idxAlertsTitle)) return false;

      // Enforce divider immediately before Cash flow health (allow only blanks between).
      for (let k = idxDivider + 1; k < idxHealthTitle; k++) {
        if (String(afterRisk[k] || '').trim()) return false;
      }
      // Enforce one blank line before Outlook and Risk alerts (at least one blank line).
      if (idxOutlookTitle - 1 < 0 || String(afterRisk[idxOutlookTitle - 1] || '').trim()) return false;
      if (idxAlertsTitle - 1 < 0 || String(afterRisk[idxAlertsTitle - 1] || '').trim()) return false;

      const healthPara = String(afterRisk[idxHealthTitle + 1] || '').trim();
      const outlookPara = String(afterRisk[idxOutlookTitle + 1] || '').trim();
      if (!healthPara || !outlookPara) return false;
      if (healthPara.startsWith('-') || outlookPara.startsWith('-')) return false;
      if (/^\d+[.)]\s+/.test(healthPara) || /^\d+[.)]\s+/.test(outlookPara)) return false;

      const riskLines = afterRisk
        .slice(idxAlertsTitle + 1)
        .filter((l) => /^\s*-\s+/.test(String(l || '')));
      if (riskLines.length !== 3) return false;
      return true;
    };

    if (!validatePicks(actionText)) {
      actionText = buildDeterministicActionAndRisk();
    } else {
      actionText = stripMarkers(actionText);
    }

    actionText = addActionPlanDividers(actionText);
    actionText = normalizeRiskSectionContent(actionText);

    const text = [
      `Cash Flow Performance Insight (${ym}):`,
      '',
      `AR Overdue:\n${String(arText || '').trim()}`,
      '',
      `AP & Next 30 Days:\n${String(apText || '').trim()}`,
      '',
      `AR & Next 30 Days:\n${String(arNextText || '').trim()}`,
      '',
      `Overdue Aging (AR only):\n${String(agingText || '').trim()}`,
      '',
      `Fixed vs Variable (Paid Payables):\n${String(fvText || '').trim()}`,
      '',
      actionText.trim()
    ].join('\n');

    return {
      text,
      meta: {
        orgId,
        timeframe,
        generatedAt: new Date().toISOString(),
        mode: 'gemini'
      }
    };
  } catch (err) {
    throw normalizeGeminiError(err);
  }
}

async function getCashflowInsight({ orgId, timeframe, force = false }) {
  const { start } = getDateRange(timeframe);
  const startDate = start.format('YYYY-MM-DD');

  // month：优先返回缓存/复用并发请求，避免多次击穿模型
  if (timeframe === 'month') {
    const cacheKey = `${orgId}:month:${startDate}:schema_v${INSIGHT_SCHEMA_VERSION}`;
    if (!force) {
      const cached = monthInsightCache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        // Avoid serving a corrupted/incomplete cached output
        if (isIncompleteInsightText(cached.value?.text)) {
          monthInsightCache.delete(cacheKey);
        } else {
        return cached.value;
        }
      }
      const inflight = monthInsightInflight.get(cacheKey);
      if (inflight) {
        return await inflight;
      }
    }

    const promise = (async () => {
      try {
        const result = await generateGeminiInsight({ orgId, timeframe });
        const expiresAt = Date.now() + INSIGHT_CACHE_TTL_MS; // 统一 14 天缓存
        monthInsightCache.set(cacheKey, { value: result, expiresAt });
        return result;
      } finally {
        // 避免并发覆盖时，旧 promise 把新 inflight 删掉
        if (monthInsightInflight.get(cacheKey) === promise) {
          monthInsightInflight.delete(cacheKey);
        }
      }
    })();

    monthInsightInflight.set(cacheKey, promise);
    return await promise;
  }

  // 其他 timeframe：不做缓存，但仍只走真实模型
  return await generateGeminiInsight({ orgId, timeframe });
}

module.exports = {
  getCashflowInsight
};

